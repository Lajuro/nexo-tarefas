"use client";

// Destravar (3.35): "não sei como seguir". O usuário diz onde travou e o que já tentou; o prompt leva isso com a
// tarefa inteira; a resposta volta como um caminho em etapas pequenas. Na prévia: as etapas entram no checklist
// (o "como fazer", só seu), o que depende de alguém vira passo (com responsável e prazo) e as perguntas com
// destinatário viram assunto para falar com a pessoa. Tudo fica também num registro da linha do tempo.

import { useEffect, useMemo, useRef, useState } from "react";
import { CircleHelp, Compass, LifeBuoy, ListChecks, MessageCircleQuestion, Route, Sparkles, UserRound } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/diversos";
import { Textarea } from "@/components/ui/input";
import { enumerar, plural } from "@/lib/assistente";
import {
  type EscolhasDoDestravar, MAX_TEXTO_DO_PEDIDO, MOTIVOS_DE_TRAVAR, type PessoaNoPrompt,
  assuntosDoDestravar, comDestravado, escolhasIniciais, etapasQueJaEstao, lerDestravar, passosQueJaEstao, promptDestravar,
} from "@/lib/destravar";
import { acharPessoa, chaveNome, nomeEhMeu, pessoasDaCategoria } from "@/lib/pessoas";
import { apagarDestravarPendente, gravarDestravarPendente, lerDestravarPendente } from "@/lib/rascunhos";
import { type Dados, type Tarefa, dataCurta } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { GrupoDaPrevia, ItemDaPrevia, JanelaDoAssistente, useMarcadas } from "./Janela";

/** Quem aparece na tarefa (participantes, responsáveis, esperas) e quem está ligado à categoria dela, com o papel de cada um. */
export function pessoasParaOPrompt(dados: Dados, t: Tarefa): PessoaNoPrompt[] {
  const cadastro = dados.pessoas?.items ?? [];
  const vistos = new Set<string>();
  const out: PessoaNoPrompt[] = [];
  const entrar = (nome: string, extra = "") => {
    const limpo = nome.trim();
    const k = chaveNome(limpo);
    if (!k || vistos.has(k) || nomeEhMeu(limpo)) return;
    vistos.add(k);
    const p = acharPessoa(cadastro, limpo);
    if (p) for (const c of [p.nome, ...p.apelidos]) vistos.add(chaveNome(c));
    const papel = [p?.cargo, p?.area, p?.ajudaCom ? `ajuda com: ${p.ajudaCom}` : "", extra].map((x) => (x ?? "").replace(/\s+/g, " ").trim()).filter(Boolean).join("; ");
    out.push({ nome: p?.nome ?? limpo, papel: papel.slice(0, 200) });
  };
  for (const r of t.registros) {
    for (const n of r.participantes) entrar(n);
    for (const p of r.proximosPassos) if (p.responsavel) entrar(p.responsavel);
  }
  for (const e of t.esperas ?? (t.esperando ? [t.esperando] : [])) if (e?.quem) entrar(e.quem);
  if (t.categoriaId)
    for (const x of pessoasDaCategoria(dados, t.categoriaId)) {
      const motivo = x.motivos.find((m) => m.tipo === "direto" || m.tipo === "time");
      if (motivo) entrar(x.entrada.nome, motivo.descricao.toLowerCase());
    }
  return out.slice(0, 25);
}

export function JanelaDestravar({ aberto, fechar, tarefaId }: { aberto: boolean; fechar: () => void; tarefaId: string }) {
  const { dados, atualizarComVolta, salvarAssuntos, toast } = useNexo();
  const tarefa = dados?.tarefas.find((t) => t.id === tarefaId);
  const [onde, setOnde] = useState("");
  const [tentei, setTentei] = useState("");
  const [resposta, setResposta] = useState("");
  const [aplicando, setAplicando] = useState(false);
  const etapas = useMarcadas();
  const passos = useMarcadas();
  const perguntas = useMarcadas();
  const pronto = useRef(false);

  const prompt = useMemo(() => {
    if (!dados || !tarefa) return "";
    return promptDestravar(tarefa, dados.categorias.items.find((c) => c.id === tarefa.categoriaId), { onde, tentei }, {
      tarefas: dados.tarefas, links: dados.links.items, pessoas: pessoasParaOPrompt(dados, tarefa),
    });
  }, [dados, tarefa, onde, tentei]);

  const leitura = useMemo(() => (resposta.trim() ? lerDestravar(resposta, prompt) : null), [resposta, prompt]);
  const jaNoChecklist = useMemo(() => (tarefa && leitura?.ok ? new Set(etapasQueJaEstao(tarefa, leitura)) : new Set<string>()), [tarefa, leitura]);
  const jaSaoPassos = useMemo(
    () => (tarefa && leitura?.ok ? new Set(passosQueJaEstao(tarefa, leitura, dados?.pessoas?.items ?? [])) : new Set<string>()),
    [tarefa, leitura, dados?.pessoas],
  );

  function marcarDoInicio(texto: string) {
    const l = texto.trim() ? lerDestravar(texto, prompt) : null;
    const e = l?.ok ? escolhasIniciais(l) : { etapas: [], passos: [], perguntas: [] };
    etapas.definir(e.etapas);
    passos.definir(e.passos);
    perguntas.definir(e.perguntas);
  }
  function mudarResposta(texto: string) {
    setResposta(texto);
    marcarDoInicio(texto);
  }

  // ao abrir: o que ficou escrito da última vez nesta tarefa volta
  useEffect(() => {
    if (!aberto) {
      pronto.current = false;
      return;
    }
    const r = lerDestravarPendente(tarefaId);
    setOnde(r?.onde ?? "");
    setTentei(r?.tentei ?? "");
    setResposta(r?.resposta ?? "");
    marcarDoInicio(r?.resposta ?? "");
    pronto.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, tarefaId]);
  // a cada mudança: guarda no navegador, para F5 ou fechar a aba no meio não perder o que foi escrito
  useEffect(() => {
    if (aberto && pronto.current) gravarDestravarPendente(tarefaId, { onde, tentei, resposta });
  }, [aberto, tarefaId, onde, tentei, resposta]);

  const escolhas: EscolhasDoDestravar = {
    etapas: leitura?.ok ? leitura.etapas.filter((e) => etapas.tem(e.chave) && !jaNoChecklist.has(e.chave)).map((e) => e.chave) : [],
    passos: leitura?.ok ? leitura.passos.filter((p) => passos.tem(p.chave) && !jaSaoPassos.has(p.chave)).map((p) => p.chave) : [],
    perguntas: leitura?.ok ? leitura.perguntas.filter((p) => p.paraQuem && perguntas.tem(p.chave)).map((p) => p.chave) : [],
  };
  const partes = [
    escolhas.etapas.length ? plural(escolhas.etapas.length, "etapa no checklist", "etapas no checklist") : "",
    escolhas.passos.length ? plural(escolhas.passos.length, "passo", "passos") : "",
    escolhas.perguntas.length ? plural(escolhas.perguntas.length, "assunto para falar", "assuntos para falar") : "",
  ].filter(Boolean);

  async function aplicar() {
    if (!tarefa || !leitura?.ok || aplicando) return;
    setAplicando(true);
    const pedido = { onde, tentei };
    const pessoas = dados?.pessoas?.items ?? [];
    const salva = await atualizarComVolta(tarefa.id, (t) => comDestravado(t, leitura, pedido, escolhas, pessoas).tarefa,
      `Caminho guardado na tarefa${partes.length ? `: ${enumerar(partes)}` : ""}.`);
    if (!salva) {
      setAplicando(false);
      return;
    }
    const assuntos = assuntosDoDestravar(leitura, escolhas, tarefa.id);
    if (assuntos.length && !(await salvarAssuntos((itens) => [...itens, ...assuntos])))
      toast("O caminho foi guardado, mas as perguntas não entraram em \"Para falar com\". Elas estão no registro da linha do tempo.", "erro");
    apagarDestravarPendente(tarefa.id);
    setAplicando(false);
    fechar();
  }

  function limpar() {
    setOnde("");
    setTentei("");
    mudarResposta("");
  }

  if (!tarefa) return null;
  const temAlgo = !!(onde.trim() || tentei.trim() || resposta.trim());

  return (
    <JanelaDoAssistente
      aberto={aberto} fechar={fechar} slot="destravar" semPerguntarAoFechar
      titulo="Destravar com o Copilot"
      descricao={<>Para quando você não sabe como seguir em <b className="font-medium text-foreground">{tarefa.titulo}</b>. O Copilot devolve um caminho em etapas pequenas.</>}
      antes={[
        {
          titulo: "Onde travou?",
          feito: !!onde.trim(),
          conteudo: (
            <>
              <Textarea rows={2} value={onde} maxLength={MAX_TEXTO_DO_PEDIDO} data-foco-inicial data-slot="onde-travou" aria-label="Onde travou"
                placeholder="Com as suas palavras. Pode ser curto." onChange={(e) => setOnde(e.target.value)} />
              <div className="mt-1.5 flex flex-wrap gap-1" data-slot="motivos-de-travar">
                {MOTIVOS_DE_TRAVAR.map((m) => {
                  const ligado = onde.includes(m);
                  return (
                    <button key={m} type="button" aria-pressed={ligado}
                      onClick={() => setOnde((x) => (ligado ? x.replace(m, "").replace(/\s{2,}/g, " ").trim() : `${x.trim()}${x.trim() ? " " : ""}${m}`))}
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-xs leading-5 transition-colors outline-none sem-selecao focus-visible:ring-[3px] focus-visible:ring-ring/30",
                        ligado ? "border-primary/40 bg-primary/12 text-primary-texto" : "bg-card text-muted-foreground hover:bg-accent hover:text-foreground dark:bg-input/20",
                      )}>
                      {m.replace(/\.$/, "")}
                    </button>
                  );
                })}
              </div>
            </>
          ),
        },
        {
          titulo: <>O que já tentou? <span className="font-normal text-muted-foreground">(se tentou)</span></>,
          feito: !!tentei.trim(),
          conteudo: (
            <Textarea rows={2} value={tentei} maxLength={MAX_TEXTO_DO_PEDIDO} data-slot="ja-tentei" aria-label="O que já tentou"
              placeholder="Assim o Copilot não sugere o que você já fez." onChange={(e) => setTentei(e.target.value)} />
          ),
        },
      ]}
      prompt={prompt}
      sobreOPrompt="Leva a tarefa inteira, os passos em aberto e as pessoas"
      resposta={resposta} aoMudarResposta={mudarResposta}
      tituloDaPrevia="O caminho que o Copilot sugere"
      vazio={<>Conte onde travou (ou escolha um dos atalhos), copie o prompt e cole a resposta. O caminho aparece aqui em etapas, e você escolhe o que entra na tarefa.</>}
      erro={leitura && !leitura.ok ? leitura.erro : undefined}
      avisos={leitura?.avisos}
      rodape={
        <>
          {temAlgo && <Button variant="ghost" onClick={limpar}>Limpar</Button>}
          <Button data-slot="aplicar-destravar" disabled={!leitura?.ok || aplicando} onClick={aplicar}>
            <Sparkles /> Guardar na tarefa
          </Button>
        </>
      }
    >
      {leitura?.ok && (
        <>
          {leitura.diagnostico && (
            <div data-slot="diagnostico" className="flex gap-2.5 rounded-xl bg-primary/8 px-3.5 py-3">
              <Compass className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <p className="text-[13px] leading-relaxed texto-pre">{leitura.diagnostico}</p>
            </div>
          )}

          {!!leitura.etapas.length && (
            <GrupoDaPrevia slot="etapas-do-caminho" titulo="Etapas para você" icone={<Route />}
              explicacao={<>Entram no <b className="font-medium text-foreground">checklist</b> da tarefa: é o seu "como fazer", sem responsável nem prazo. A primeira é a menor de todas, para começar hoje.</>}
              total={leitura.etapas.length} marcadas={leitura.etapas.filter((e) => etapas.tem(e.chave) && !jaNoChecklist.has(e.chave)).length}
              aoMarcarTodas={(v) => etapas.varias(leitura.etapas.map((e) => e.chave), v)}>
              {leitura.etapas.map((e, i) => {
                const ja = jaNoChecklist.has(e.chave);
                return (
                  <ItemDaPrevia key={e.chave} slot="etapa" marcado={!ja && etapas.tem(e.chave)} desligado={ja} aoMarcar={(v) => etapas.alternar(e.chave, v)}
                    rotulo={`Pôr no checklist: ${e.texto}`} className={cn(i === 0 && "border-primary/35")}>
                    <p className="flex items-baseline gap-2 text-[13px] leading-snug font-medium">
                      <span className="shrink-0 text-xs font-semibold text-muted-foreground tabular-nums">{i + 1}</span>
                      <span className="min-w-0">{e.texto}</span>
                      {i === 0 && !ja && <Badge variant="default" className="ml-auto shrink-0">Comece por aqui</Badge>}
                      {ja && <Badge variant="outline" className="ml-auto shrink-0">Já está no checklist</Badge>}
                    </p>
                    {e.detalhe && <p className="mt-1 pl-[1.125rem] text-xs leading-relaxed text-muted-foreground texto-pre">{e.detalhe}</p>}
                  </ItemDaPrevia>
                );
              })}
            </GrupoDaPrevia>
          )}

          {!!leitura.passos.length && (
            <GrupoDaPrevia slot="depende-de-alguem" titulo="Depende de alguém" icone={<UserRound />}
              explicacao={<>Viram <b className="font-medium text-foreground">passos</b> da tarefa, com responsável e prazo: aparecem em Pendências e dão para cobrar.</>}
              total={leitura.passos.length} marcadas={leitura.passos.filter((p) => passos.tem(p.chave) && !jaSaoPassos.has(p.chave)).length}
              aoMarcarTodas={(v) => passos.varias(leitura.passos.map((p) => p.chave), v)}>
              {leitura.passos.map((p) => {
                const ja = jaSaoPassos.has(p.chave);
                return (
                  <ItemDaPrevia key={p.chave} slot="pedido" marcado={!ja && passos.tem(p.chave)} desligado={ja} aoMarcar={(v) => passos.alternar(p.chave, v)} rotulo={`Criar o passo: ${p.texto}`}>
                    <p className="text-[13px] leading-snug font-medium">{p.texto}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                      <span>{p.responsavel || "Sem responsável"}</span>
                      {p.prazo && <><span aria-hidden className="text-muted-foreground/80">·</span><span>até {dataCurta(p.prazo)}</span></>}
                      {ja && <Badge variant="outline" className="ml-auto">Já é um passo em aberto</Badge>}
                    </p>
                  </ItemDaPrevia>
                );
              })}
            </GrupoDaPrevia>
          )}

          {!!leitura.perguntas.length && (
            <GrupoDaPrevia slot="perguntas-do-caminho" titulo="Perguntas a fazer" icone={<MessageCircleQuestion />}
              explicacao={<>As que dizem para quem entram em <b className="font-medium text-foreground">Para falar com</b> a pessoa. As outras ficam só no registro.</>}
              total={leitura.perguntas.length}>
              {leitura.perguntas.map((p) =>
                p.paraQuem ? (
                  <ItemDaPrevia key={p.chave} slot="pergunta" marcado={perguntas.tem(p.chave)} aoMarcar={(v) => perguntas.alternar(p.chave, v)} rotulo={`Guardar para falar com ${p.paraQuem}: ${p.pergunta}`}>
                    <p className="text-[13px] leading-snug">{p.pergunta}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">Para {p.paraQuem}</p>
                  </ItemDaPrevia>
                ) : (
                  <div key={p.chave} data-slot="pergunta" className="flex gap-2.5 rounded-lg bg-muted/60 px-3 py-2.5">
                    <CircleHelp className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <p className="text-[13px] leading-snug">{p.pergunta}</p>
                  </div>
                ),
              )}
            </GrupoDaPrevia>
          )}

          {leitura.planoB && (
            <div data-slot="plano-b" className="flex gap-2.5 rounded-lg bg-muted/60 px-3 py-2.5">
              <LifeBuoy className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <p className="text-[13px] leading-snug"><span className="font-medium">Se não der: </span>{leitura.planoB}</p>
            </div>
          )}

          <p className="flex items-start gap-1.5 text-xs leading-snug text-muted-foreground">
            <ListChecks className="mt-px size-3.5 shrink-0" aria-hidden />
            O caminho inteiro, com o que você escreveu, fica guardado num registro da linha do tempo, marcado ou não.
          </p>
        </>
      )}
    </JanelaDoAssistente>
  );
}
