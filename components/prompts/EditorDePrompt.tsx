"use client";

// Um prompt da biblioteca (3.29): o texto à esquerda, e à direita o que se faz com ele (Usar: preencher as
// variáveis e copiar; Conferência: o que falta pelas boas práticas). Grava sozinho depois de uma pausa na
// digitação, como a folha do bloco de notas: até lá o texto fica no navegador (lib/rascunhos.ts), então F5 ou
// janela fechada não perdem nada.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, CircleAlert, CircleCheck, CopyPlus, History, Pin, PinOff, Plus, RotateCcw, Trash2, WandSparkles } from "lucide-react";
import { Modal, Painel } from "@/components/comum";
import { useNexo } from "@/components/Provider";
import { useConfirmar } from "@/components/Raiz";
import { Comparacao } from "@/components/paginas/Historico";
import { PromptModal } from "@/components/PromptModal";
import { CopiarPrompt, useLimiteDoCopilot } from "@/components/tarefa/CopiarPrompt";
import { useNomesDasTags } from "@/components/tags/useTags";
import { Button } from "@/components/ui/button";
import { CampoChips } from "@/components/ui/chips";
import { CampoSwitch } from "@/components/ui/controles";
import { Progress } from "@/components/ui/diversos";
import { Input, Textarea } from "@/components/ui/input";
import { Dica } from "@/components/ui/popover";
import {
  NOME_DO_NIVEL, comTextoNovo, comTrecho, comUso, conferirPrompt, lerMelhoria, preencherPrompt, promptMelhorar, variaveisDoPrompt, variaveisFaltando,
} from "@/lib/biblioteca-prompts";
import { apagarPromptPendente, gravarPromptPendente, lerPromptPendente } from "@/lib/rascunhos";
import { type PromptGuardado, agoraISO, formatarDataHora, hojeISO, novoId, normalizarPromptGuardado } from "@/lib/tipos";
import { cn } from "@/lib/utils";

const ESPERA_MS = 1200;
type Situacao = "salvo" | "pendente" | "salvando" | "erro";
type Campos = { titulo: string; quando: string; texto: string };

/** `aoCriar` abre um prompt novo e o grava (duplicar); `aoAbrir` abre um que já foi gravado; `aoExcluir` volta para a lista. */
export function EditorDePrompt({ prompt, aoCriar, aoAbrir, aoExcluir }: {
  prompt: PromptGuardado; aoCriar: (novo: PromptGuardado) => Promise<void>; aoAbrir: (id: string) => void; aoExcluir: () => void;
}) {
  const { salvarPrompts, estado, toast } = useNexo();
  const confirmar = useConfirmar();
  const sugestoesDeTag = useNomesDasTags();
  const [limite] = useLimiteDoCopilot();
  const somenteLeitura = !!estado?.somenteLeitura;
  const id = prompt.id;

  // o que ficou no navegador sem chegar à pasta de dados vale mais que o que está salvo
  const [inicio] = useState(() => {
    const salvo: Campos = { titulo: prompt.titulo, quando: prompt.quando, texto: prompt.texto };
    const p = lerPromptPendente(id);
    const pendente = p && (p.titulo !== salvo.titulo || p.quando !== salvo.quando || p.texto !== salvo.texto) ? p : null;
    return { salvo, pendente };
  });
  const [campos, setCampos] = useState<Campos>(inicio.pendente ? { titulo: inicio.pendente.titulo, quando: inicio.pendente.quando, texto: inicio.pendente.texto } : inicio.salvo);
  const [situacao, setSituacao] = useState<Situacao>(inicio.pendente ? "pendente" : "salvo");
  const atual = useRef(campos);
  atual.current = campos;
  const salvo = useRef(inicio.salvo);
  const relogio = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gravando = useRef<Promise<boolean> | null>(null);

  const gravar = useCallback(async (): Promise<boolean> => {
    if (relogio.current) clearTimeout(relogio.current);
    relogio.current = null;
    if (gravando.current) await gravando.current;
    const v = { ...atual.current };
    if (v.titulo === salvo.current.titulo && v.quando === salvo.current.quando && v.texto === salvo.current.texto) return true;
    setSituacao("salvando");
    const agora = agoraISO();
    const tarefa = salvarPrompts((items) => items.map((p) => (p.id === id ? { ...p, ...v, atualizadoEm: agora } : p)));
    gravando.current = tarefa;
    const ok = await tarefa;
    gravando.current = null;
    if (!ok) {
      setSituacao("erro");
      return false;
    }
    salvo.current = v;
    const a = atual.current;
    if (a.titulo === v.titulo && a.quando === v.quando && a.texto === v.texto) {
      apagarPromptPendente(id);
      setSituacao("salvo");
    } else setSituacao("pendente");
    return true;
  }, [id, salvarPrompts]);

  const agendar = useCallback(() => {
    if (relogio.current) clearTimeout(relogio.current);
    relogio.current = setTimeout(() => void gravar(), ESPERA_MS);
  }, [gravar]);

  const mudar = (parte: Partial<Campos>) => {
    const prox = { ...atual.current, ...parte };
    atual.current = prox;
    setCampos(prox);
    gravarPromptPendente(id, prox);
    setSituacao("pendente");
    agendar();
  };

  useEffect(() => {
    if (inicio.pendente) void gravar();
    const aoEsconder = () => { if (document.visibilityState === "hidden") void gravar(); };
    document.addEventListener("visibilitychange", aoEsconder);
    return () => {
      document.removeEventListener("visibilitychange", aoEsconder);
      void gravar();
    };
  }, [gravar, inicio.pendente]);

  useEffect(() => {
    if (situacao === "pendente" && !relogio.current) agendar();
  }, [situacao, agendar]);

  /** Troca o texto inteiro (melhorar, restaurar), guardando o de antes em Versões anteriores. */
  const trocarTexto = async (novo: string, motivo: string) => {
    if (!(await gravar())) return false;
    const agora = agoraISO();
    const ok = await salvarPrompts((items) => items.map((p) => (p.id === id ? comTextoNovo(p, novo, motivo, agora) : p)));
    if (!ok) return false;
    const v = { ...atual.current, texto: novo };
    atual.current = v;
    salvo.current = v;
    setCampos(v);
    apagarPromptPendente(id);
    setSituacao("salvo");
    return true;
  };

  const mudarNaHora = (fn: (p: PromptGuardado) => PromptGuardado) => salvarPrompts((items) => items.map((p) => (p.id === id ? fn(p) : p)));

  const duplicar = async () => {
    await gravar();
    const agora = agoraISO();
    const novo = normalizarPromptGuardado({
      ...prompt, ...atual.current, id: novoId("pr"), titulo: `${atual.current.titulo || "Prompt"} (cópia)`, fixado: false, usos: 0, usadoEm: null, anteriores: [], criadoEm: agora, atualizadoEm: agora,
    });
    await aoCriar(novo);
  };

  const excluir = async () => {
    const ok = await confirmar({
      titulo: "Excluir este prompt?",
      descricao: `“${campos.titulo || "Prompt sem nome"}” vai para a lixeira da pasta de dados.`,
      confirmar: "Excluir",
      perigo: true,
    });
    if (!ok) return;
    if (relogio.current) clearTimeout(relogio.current);
    if (await salvarPrompts((items) => items.filter((p) => p.id !== id))) {
      apagarPromptPendente(id);
      toast("Prompt excluído. Ele fica na lixeira da pasta de dados.");
      aoExcluir();
    }
  };

  const [melhorar, setMelhorar] = useState(false);
  const [comoNovo, setComoNovo] = useState(false);
  const [versoes, setVersoes] = useState(false);

  return (
    <div data-slot="editor-prompt" className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="flex min-h-0 flex-col overflow-y-auto px-6 pt-4 pb-6">
        <div className="mb-3 flex items-center gap-1.5">
          <span data-slot="situacao-prompt" data-situacao={situacao} className={cn("mr-auto text-xs", situacao === "erro" ? "text-destructive" : "text-muted-foreground")}>
            {situacao === "salvo" ? <span className="inline-flex items-center gap-1"><Check className="size-3.5 text-sucesso" /> Salvo</span>
              : situacao === "salvando" ? "Salvando..." : situacao === "erro" ? "Não salvou. O texto continua guardado neste navegador." : "Alterações a salvar"}
          </span>
          <Dica texto={prompt.fixado ? "Tirar do topo da lista" : "Prender no topo da lista"}>
            <Button variant="ghost" size="icon-sm" aria-label={prompt.fixado ? "Tirar do topo" : "Prender no topo"} disabled={somenteLeitura}
              onClick={() => void mudarNaHora((p) => ({ ...p, fixado: !p.fixado }))}>
              {prompt.fixado ? <PinOff /> : <Pin />}
            </Button>
          </Dica>
          <Dica texto="Versões anteriores">
            <Button variant="ghost" size="icon-sm" aria-label="Versões anteriores" onClick={() => setVersoes(true)} data-slot="versoes-do-prompt">
              <History />
            </Button>
          </Dica>
          <Dica texto="Duplicar">
            <Button variant="ghost" size="icon-sm" aria-label="Duplicar o prompt" disabled={somenteLeitura} onClick={() => void duplicar()}><CopyPlus /></Button>
          </Dica>
          <Dica texto="Excluir">
            <Button variant="ghost" size="icon-sm" aria-label="Excluir o prompt" disabled={somenteLeitura} onClick={() => void excluir()}><Trash2 /></Button>
          </Dica>
        </div>
        <Input value={campos.titulo} onChange={(e) => mudar({ titulo: e.target.value })} disabled={somenteLeitura} placeholder="Nome do prompt. Ex.: Resumir e-mail longo"
          aria-label="Nome do prompt" className="h-9 text-sm font-medium" data-foco-inicial />
        <Input value={campos.quando} onChange={(e) => mudar({ quando: e.target.value })} disabled={somenteLeitura} placeholder="Para que serve (aparece na lista)"
          aria-label="Para que serve" className="mt-2" />
        <div className="mt-2">
          <CampoChips valor={prompt.tags} aoMudar={(tags) => void mudarNaHora((p) => ({ ...p, tags }))} sugestoes={sugestoesDeTag} placeholder="Tags" />
        </div>
        <Textarea
          data-slot="texto-do-prompt"
          value={campos.texto}
          onChange={(e) => mudar({ texto: e.target.value })}
          disabled={somenteLeitura}
          spellCheck
          rows={16}
          placeholder={"Escreva o prompt. Partes que mudam a cada uso vão entre chaves duplas, como {{nome do squad}}.\n\nDica: comece pelo papel (Aja como...), depois o contexto, a tarefa e o formato da resposta."}
          aria-label="Texto do prompt"
          className="mt-3 max-h-none min-h-[22rem] flex-1 font-mono text-[12.5px] leading-relaxed"
        />
        <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
          {campos.texto.length.toLocaleString("pt-BR")} caracteres{(prompt.usos ?? 0) > 0 && ` · usado ${prompt.usos === 1 ? "1 vez" : `${prompt.usos} vezes`}`}
          {prompt.usadoEm && `, a última em ${formatarDataHora(prompt.usadoEm)}`}
        </p>
      </div>

      <aside className="flex min-h-0 flex-col gap-4 overflow-y-auto border-t px-4 py-4 lg:border-t-0 lg:border-l">
        <PainelUsar texto={campos.texto} limite={limite} aoCopiar={() => void mudarNaHora((p) => comUso(p))} aoMelhorar={() => { setComoNovo(false); setMelhorar(true); }} podeMelhorar={!!campos.texto.trim() && !somenteLeitura} />
        <PainelConferencia texto={campos.texto} limite={limite} aoAcrescentar={(t) => mudar({ texto: t })} somenteLeitura={somenteLeitura} />
      </aside>

      <PromptModal
        aberto={melhorar}
        fechar={() => setMelhorar(false)}
        titulo="Melhorar com o Copilot"
        explicacao="O Copilot reescreve o prompt seguindo as boas práticas e explica o que mudou. Você vê a diferença antes de trocar."
        prompt={melhorar ? promptMelhorar(campos.texto, campos.quando) : ""}
        rotuloSalvar={comoNovo ? "Guardar como novo prompt" : "Usar o melhorado"}
        placeholder="Cole a resposta do Copilot (inteira, ou só o prompt do bloco de código)..."
        analisar={(resposta) => {
          const m = lerMelhoria(resposta, campos.texto);
          const igual = m.texto === campos.texto;
          return {
            podeSalvar: !!m.texto && !igual,
            conteudo: <PreviaDaMelhoria antes={campos.texto} m={m} igual={igual} comoNovo={comoNovo} aoMudarComoNovo={setComoNovo} />,
          };
        }}
        aoSalvarResposta={async (resposta) => {
          const m = lerMelhoria(resposta, campos.texto);
          if (!m.texto) return false;
          if (comoNovo) {
            const agora = agoraISO();
            const novo = normalizarPromptGuardado({
              id: novoId("pr"), titulo: `${campos.titulo || "Prompt"} (melhorado)`, quando: campos.quando, texto: m.texto, tags: prompt.tags, criadoEm: agora, atualizadoEm: agora,
            });
            const ok = await salvarPrompts((items) => [novo, ...items]);
            if (ok) {
              toast("Guardado como um prompt novo. Este ficou como estava.");
              aoAbrir(novo.id);
            }
            return ok;
          }
          const ok = await trocarTexto(m.texto, "Melhorado com o Copilot");
          if (ok) toast("Prompt melhorado. O texto de antes está em Versões anteriores.");
          return ok;
        }}
        className="max-w-[860px]"
      />

      <JanelaVersoes aberta={versoes} fechar={() => setVersoes(false)} prompt={prompt} textoAtual={campos.texto} somenteLeitura={somenteLeitura}
        aoRestaurar={async (texto) => {
          const ok = await trocarTexto(texto, "Antes de restaurar uma versão");
          if (ok) {
            toast("Versão restaurada. O texto que estava antes também ficou guardado.");
            setVersoes(false);
          }
        }} />
    </div>
  );
}

/** Preencher as variáveis e copiar. */
function PainelUsar({ texto, limite, aoCopiar, aoMelhorar, podeMelhorar }: { texto: string; limite: number; aoCopiar: () => void; aoMelhorar: () => void; podeMelhorar: boolean }) {
  const variaveis = useMemo(() => variaveisDoPrompt(texto).filter((v) => !v.automatica), [texto]);
  const [valores, setValores] = useState<Record<string, string>>({});
  const pronto = useMemo(() => preencherPrompt(texto, valores, hojeISO()), [texto, valores]);
  const faltando = useMemo(() => variaveisFaltando(texto, valores), [texto, valores]);
  return (
    <Painel titulo="Usar" icone={<Check />} corpoClassName="flex flex-col gap-3 px-3.5 py-3">
      {variaveis.length > 0 ? (
        <div data-slot="variaveis-do-prompt" className="flex flex-col gap-2">
          {variaveis.map((v) => {
            const longo = /texto|cole|anota|c[oó]digo|material|descri|justificativa|pedido|hist[oó]rico|detalhe/i.test(v.nome);
            const comum = { value: valores[v.chave] ?? "", "aria-label": v.nome, placeholder: v.nome, onChange: (e: { target: { value: string } }) => setValores((x) => ({ ...x, [v.chave]: e.target.value })) };
            return (
              <label key={v.chave} className="grid gap-1 text-xs text-muted-foreground" data-variavel={v.chave}>
                <span className="truncate">{v.nome}</span>
                {longo ? <Textarea rows={2} {...comum} className="text-[13px]" /> : <Input {...comum} className="h-8" />}
              </label>
            );
          })}
          {faltando.length > 0 && (
            <p className="text-xs text-muted-foreground">{faltando.length === 1 ? "Falta 1 variável" : `Faltam ${faltando.length} variáveis`}: o que ficar vazio vai como está, entre chaves.</p>
          )}
        </div>
      ) : (
        <p className="text-xs leading-relaxed text-muted-foreground">Sem variáveis: o prompt vai como está. Partes que mudam a cada uso podem ir entre chaves duplas, como {"{{assunto}}"}.</p>
      )}
      <CopiarPrompt prompt={pronto} rotulo="Copiar para o Copilot" slot="copiar-prompt-guardado" aoCopiar={(i, n) => i === n - 1 && aoCopiar()} className="w-full" />
      <Button variant="outline" onClick={aoMelhorar} disabled={!podeMelhorar} data-slot="melhorar-prompt">
        <WandSparkles /> Melhorar com o Copilot
      </Button>
      {limite > 0 && pronto.length > limite && <p className="text-xs text-muted-foreground">Passa do limite do seu Copilot: vai em partes.</p>}
    </Painel>
  );
}

/** O que falta pelas boas práticas, com o porquê de cada item e o trecho pronto para acrescentar. */
function PainelConferencia({ texto, limite, aoAcrescentar, somenteLeitura }: { texto: string; limite: number; aoAcrescentar: (t: string) => void; somenteLeitura: boolean }) {
  const c = useMemo(() => conferirPrompt(texto, limite), [texto, limite]);
  const [aberto, setAberto] = useState<string | null>(null);
  if (!texto.trim()) {
    return (
      <Painel titulo="Conferência" icone={<CircleCheck />} corpoClassName="px-3.5 py-3">
        <p className="text-xs leading-relaxed text-muted-foreground">Escreva o prompt e a conferência mostra o que ajudaria a resposta a sair melhor: papel, contexto, tarefa, formato, limites e o que fazer na dúvida.</p>
      </Painel>
    );
  }
  return (
    <Painel titulo="Conferência" icone={<CircleCheck />} corpoClassName="flex flex-col gap-2.5 px-3.5 py-3">
      <div data-slot="nota-do-prompt" data-nivel={c.nivel} className="flex items-center gap-2.5">
        <Progress valor={c.nota} className="h-1.5 flex-1" />
        <span className="text-xs font-medium tabular-nums">{NOME_DO_NIVEL[c.nivel]}</span>
      </div>
      {c.avisos.map((a) => <p key={a} className="text-xs leading-snug text-alerta">{a}</p>)}
      <ul className="flex flex-col">
        {c.itens.map((i) => (
          <li key={i.id} data-slot="item-conferencia" data-ok={i.ok || undefined} data-item={i.id} className="border-b py-1.5 last:border-b-0">
            <button type="button" onClick={() => setAberto(aberto === i.id ? null : i.id)} aria-expanded={aberto === i.id}
              className="flex w-full items-center gap-2 rounded-md text-left text-[13px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35">
              {i.ok ? <CircleCheck className="size-4 shrink-0 text-sucesso" aria-label="Tem" /> : <CircleAlert className="size-4 shrink-0 text-muted-foreground" aria-label="Falta" />}
              <span className={cn("min-w-0 flex-1", i.ok && "text-muted-foreground")}>{i.titulo}</span>
            </button>
            {aberto === i.id && (
              <div className="mt-1 ml-6 flex flex-col gap-1.5">
                <p className="text-xs leading-relaxed text-muted-foreground">{i.porque}</p>
                {!i.ok && !somenteLeitura && (
                  <Button size="sm" variant="outline" className="self-start" onClick={() => aoAcrescentar(comTrecho(texto, i))} data-slot="acrescentar-trecho">
                    <Plus /> Acrescentar {i.onde === "inicio" ? "no começo" : "no fim"}
                  </Button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs leading-snug text-muted-foreground">É um guia, não uma regra: um prompt curto e certeiro pode não precisar de tudo.</p>
    </Painel>
  );
}

function PreviaDaMelhoria({ antes, m, igual, comoNovo, aoMudarComoNovo }: {
  antes: string; m: ReturnType<typeof lerMelhoria>; igual: boolean; comoNovo: boolean; aoMudarComoNovo: (v: boolean) => void;
}) {
  if (!m.texto) return <p role="alert" className="text-xs text-destructive">Não achei o prompt na resposta. Cole a resposta inteira do Copilot, ou só o texto do bloco de código.</p>;
  if (igual) return <p className="text-xs text-muted-foreground">O prompt da resposta é igual ao de agora.</p>;
  return (
    <div data-slot="previa-melhoria" className="flex flex-col gap-2.5">
      {m.variaveisPerdidas.length > 0 && (
        <p role="alert" className="text-xs text-alerta">
          O Copilot tirou {m.variaveisPerdidas.length === 1 ? "a variável" : "as variáveis"} {m.variaveisPerdidas.map((v) => `{{${v}}}`).join(", ")}. Confira antes de usar.
        </p>
      )}
      {m.mudancas.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-medium">O que mudou</p>
          <ul className="list-disc pl-5 text-xs leading-relaxed text-muted-foreground">{m.mudancas.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </div>
      )}
      {m.perguntas.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-medium">O Copilot perguntou</p>
          <ul className="list-disc pl-5 text-xs leading-relaxed text-muted-foreground">{m.perguntas.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </div>
      )}
      <div className="max-h-[30vh] overflow-y-auto">
        <Comparacao antes={{ titulo: "", texto: antes }} depois={{ titulo: "", texto: m.texto }} rotulo="no melhorado" />
      </div>
      <CampoSwitch marcado={comoNovo} aoMudar={aoMudarComoNovo}>Guardar como um prompt novo, sem mexer neste</CampoSwitch>
    </div>
  );
}

function JanelaVersoes({ aberta, fechar, prompt, textoAtual, aoRestaurar, somenteLeitura }: {
  aberta: boolean; fechar: () => void; prompt: PromptGuardado; textoAtual: string; aoRestaurar: (texto: string) => void; somenteLeitura: boolean;
}) {
  const versoes = prompt.anteriores ?? [];
  const [i, setI] = useState(0);
  useEffect(() => { if (aberta) setI(0); }, [aberta]);
  const v = versoes[i];
  return (
    <Modal titulo="Versões anteriores" descricao="Como o texto estava antes de cada troca grande (melhorar com o Copilot, restaurar). Ficam as 10 mais recentes." aberto={aberta} fechar={fechar} largo
      rodape={<>
        <Button variant="ghost" onClick={fechar}>Fechar</Button>
        {v && <Button onClick={() => aoRestaurar(v.texto)} disabled={somenteLeitura || v.texto === textoAtual} data-slot="restaurar-versao-prompt"><RotateCcw /> Restaurar esta versão</Button>}
      </>}>
      {!versoes.length ? (
        <p className="text-[13px] text-muted-foreground">Ainda não há versões. Quando você troca o texto pelo Melhorar com o Copilot, o de antes fica guardado aqui.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-[14rem_minmax(0,1fr)]">
          <ul className="flex flex-col gap-0.5">
            {versoes.map((x, k) => (
              <li key={k}>
                <button type="button" onClick={() => setI(k)} data-ativo={k === i || undefined}
                  className={cn("w-full rounded-md px-2.5 py-1.5 text-left text-[13px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35", k === i ? "bg-accent" : "hover:bg-accent/60")}>
                  <span className="block tabular-nums">{formatarDataHora(x.em)}</span>
                  <span className="block truncate text-xs text-muted-foreground">{x.motivo || "Troca do texto"}</span>
                </button>
              </li>
            ))}
          </ul>
          {v && <div className="min-w-0"><Comparacao antes={{ titulo: "", texto: v.texto }} depois={{ titulo: "", texto: textoAtual }} rotulo="de lá para cá" /></div>}
        </div>
      )}
    </Modal>
  );
}
