"use client";

// "Começar o dia" (3.36): o fluxo da tela Assistente, em três etapas numa tela só.
//   1. O que mudou: o app lista as tarefas que parecem desatualizadas; "nada mudou" e "concluí" gravam na hora,
//      uma frase vai para o Copilot.
//   2. Copilot: copiar o prompt, colar a resposta.
//   3. Conferir e aplicar: as atualizações (um registro por tarefa) e o plano de hoje, lado a lado.
// A lógica é de lib/dia.ts. Nada do que o Copilot propõe é gravado antes do botão da etapa 3; concluir um passo
// e mudar o status vêm desmarcados. O que é escrito fica guardado no navegador até virar registro.

import Link from "next/link";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, CircleCheck, Clock3, Eye, ListOrdered, NotebookPen, Sunrise, TriangleAlert } from "lucide-react";
import { GrupoDaPrevia, ItemDaPrevia, MotivoDoCopilot, PassosDoCopilot, PreviaDoAssistente, useAplicarEmTarefas, useMarcadas } from "@/components/assistentes/Janela";
import { BotaoMenuTarefa, useAcoesTarefa } from "@/components/MenuTarefa";
import { useNexo } from "@/components/Provider";
import { abrirPlanejarDia } from "@/components/Shell";
import { PontoCor, PrazoTag, StatusBadge } from "@/components/comum";
import { tarefasParaEscolher } from "@/components/links/SeletorDeTarefas";
import { SeloCopilot } from "@/components/tarefa/Copilot";
import { useHoje } from "@/components/useHoje";
import { useLembretes } from "@/components/useLembretes";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/command";
import { Checkbox } from "@/components/ui/controles";
import { Badge } from "@/components/ui/diversos";
import { Textarea } from "@/components/ui/input";
import { itemRemovivel } from "@/lib/animacoes";
import { enumerar, plural } from "@/lib/assistente";
import {
  type AtualizacaoDoDia, type ItemParaConferir, type PromptDoDia, comAtualizacaoDoDia, comFocoDoPlano, lerDia, oQueConferir, passosQueJaEstao, planoAplicado, promptDia,
  tituloDaAtualizacao,
} from "@/lib/dia";
import { lerJornada } from "@/lib/jornada";
import type { Gravidade } from "@/lib/lembretes";
import { ROTINA_PADRAO, useRotina } from "@/lib/preferencias";
import { type Tarefa, STATUS_ABERTOS, dataCurta, nomeStatus } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { usePlanoDoDia, useRascunhoDoDia } from "./plano";

/** Quantas tarefas a lista de conferir mostra de início; o resto abre com "Mostrar mais". */
const MAX_LINHAS = 6;

type NumeroDaEtapa = 1 | 2 | 3;

const PONTO: Record<Gravidade, string> = { critico: "bg-destructive", atencao: "bg-alerta", info: "bg-muted-foreground/50" };

// ---------- a moldura de uma etapa ----------

function Etapa({
  n, titulo, resumo, estado, aoAbrir, children,
}: {
  n: NumeroDaEtapa; titulo: string; resumo?: ReactNode; estado: "atual" | "feita" | "depois"; aoAbrir?: () => void; children: ReactNode;
}) {
  const atual = estado === "atual";
  // ao passar de uma etapa para outra, a que abriu vem para o alto da tela (na primeira vez a tela já abre nela)
  const ref = useRef<HTMLElement>(null);
  const jaEstava = useRef(atual);
  useEffect(() => {
    if (atual && !jaEstava.current) ref.current?.scrollIntoView({ block: "start" });
    jaEstava.current = atual;
  }, [atual]);
  return (
    <section ref={ref} data-slot="etapa" data-etapa={n} data-estado={estado} className={cn("scroll-mt-3 rounded-xl border bg-card shadow-xs", estado === "depois" && "bg-card/50 shadow-none")}>
      <header className="flex min-h-12 items-center gap-3 px-4 py-2.5">
        <span aria-hidden
          className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums sem-selecao",
            estado === "feita" ? "bg-sucesso/15 text-sucesso" : atual ? "bg-primary-solido text-primary-foreground" : "bg-muted text-muted-foreground")}>
          {estado === "feita" ? <Check className="size-3.5" strokeWidth={2.6} /> : n}
        </span>
        <h2 className={cn("shrink-0 text-sm font-semibold tracking-tight sem-selecao", estado === "depois" && "text-muted-foreground")}>{titulo}</h2>
        {!atual && resumo && <span data-slot="resumo-da-etapa" className="min-w-0 truncate text-xs text-muted-foreground">{resumo}</span>}
        {estado === "feita" && aoAbrir && <Button variant="ghost" size="sm" className="ml-auto" onClick={aoAbrir}>Alterar</Button>}
      </header>
      {atual && <div className="border-t px-4 py-4">{children}</div>}
    </section>
  );
}

/** Uma escolha dentro de uma atualização: passo novo, passo a concluir, mudança de status. */
function Opcao({ marcado, aoMarcar, desligado, slot, children }: { marcado: boolean; aoMarcar: (v: boolean) => void; desligado?: boolean; slot: string; children: ReactNode }) {
  return (
    <label data-slot={slot} data-marcado={marcado || undefined} className={cn("flex items-start gap-2 text-[13px] leading-snug", desligado && "text-muted-foreground")}>
      <Checkbox checked={marcado} disabled={desligado} onCheckedChange={(v) => aoMarcar(v === true)} className="mt-px" />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

function ListaCurta({ titulo, itens }: { titulo: string; itens: string[] }) {
  if (!itens.length) return null;
  return (
    <div className="mt-1.5 text-[13px] leading-snug">
      <span className="text-xs font-medium text-muted-foreground">{titulo}</span>
      <ul className="mt-0.5 flex list-disc flex-col gap-0.5 pl-4">{itens.map((x, i) => <li key={i}>{x}</li>)}</ul>
    </div>
  );
}

// ---------- o fluxo ----------

export function ComecarODia({ aoTerminar }: { aoTerminar: (comPlano: boolean) => void }) {
  const { dados, dadosAtuais, atualizarComVolta, toast } = useNexo();
  const hoje = useHoje();
  const { lembretes } = useLembretes();
  const acoes = useAcoesTarefa();
  const aplicarEmTarefas = useAplicarEmTarefas();
  const { guardar } = usePlanoDoDia();
  const { setRotina } = useRotina();
  const { rascunho, mudar, falhou } = useRascunhoDoDia();
  const marc = useMarcadas();
  const [etapa, setEtapa] = useState<NumeroDaEtapa>(1);
  const [base, setBase] = useState<PromptDoDia | null>(null);
  const [verTodas, setVerTodas] = useState(false);
  const [aplicando, setAplicando] = useState(false);

  const tarefas = useMemo(() => dados?.tarefas ?? [], [dados?.tarefas]);
  const categorias = dados?.categorias.items ?? [];
  const pessoas = dados?.pessoas?.items ?? [];
  const cor = (t?: Tarefa) => categorias.find((c) => c.id === t?.categoriaId)?.cor;
  const tarefa = (id: string) => tarefas.find((t) => t.id === id);

  // ---- etapa 1: o que conferir ----
  const doApp = useMemo(() => oQueConferir(tarefas, lembretes, hoje), [tarefas, lembretes, hoje]);
  const linhas = useMemo(() => {
    const ids = new Set(doApp.map((i) => i.tarefa.id));
    // o que o usuário escolheu contar, ou já tinha escrito, continua na lista mesmo que o app não pergunte mais
    const extras: ItemParaConferir[] = [...new Set([...rascunho.escolhidas, ...Object.keys(rascunho.textos)])]
      .filter((id) => !ids.has(id))
      .map((id) => tarefas.find((t) => t.id === id))
      .filter((t): t is Tarefa => !!t && STATUS_ABERTOS.includes(t.status))
      .map((t) => ({ tarefa: t, gravidade: "info" as const, motivos: ["Você escolheu contar sobre esta tarefa"] }));
    return [...doApp, ...extras];
  }, [doApp, rascunho.escolhidas, rascunho.textos, tarefas]);
  const textoDe = (id: string) => rascunho.textos[id] ?? "";
  const respondidas = linhas.filter((l) => textoDe(l.tarefa.id).trim());
  const visiveis = verTodas ? linhas : linhas.filter((l, i) => i < MAX_LINHAS || textoDe(l.tarefa.id).trim() || rascunho.escolhidas.includes(l.tarefa.id));
  const escondidas = linhas.length - visiveis.length;
  const temOQueContar = respondidas.length > 0 || !!rascunho.outras.trim();
  const outrasTarefas = useMemo(
    () => tarefasParaEscolher(tarefas).filter((t) => STATUS_ABERTOS.includes(t.status) && !linhas.some((l) => l.tarefa.id === t.id)).map((t) => ({ valor: t.id, rotulo: t.titulo })),
    [tarefas, linhas],
  );

  const escrever = (id: string, texto: string) => mudar((r) => ({ ...r, textos: { ...r.textos, [id]: texto } }));
  const esquecer = (id: string) =>
    mudar((r) => {
      const { [id]: _fora, ...textos } = r.textos;
      return { ...r, textos, escolhidas: r.escolhidas.filter((x) => x !== id) };
    });
  const nadaMudou = async (t: Tarefa) => {
    if (await acoes.conferir(t)) esquecer(t.id);
  };
  const conclui = async (t: Tarefa) => {
    if (await acoes.mudarStatus(t, "concluida")) esquecer(t.id);
  };

  // ---- etapa 2: a foto do prompt ----
  function montar(): PromptDoDia | null {
    const d = dadosAtuais();
    if (!d) return null;
    const agora = new Date();
    const motivos: Record<string, readonly string[]> = {};
    for (const l of linhas) motivos[l.tarefa.id] = l.motivos;
    return promptDia({
      tarefas: d.tarefas, categorias: d.categorias.items, jornada: lerJornada(d.jornada), contei: rascunho.textos, outras: rascunho.outras, motivos, hoje,
      agoraMin: agora.getHours() * 60 + agora.getMinutes(),
    });
  }
  const contado = (p: PromptDoDia | null) => (p ? JSON.stringify([p.base.contei, p.base.outras, p.base.ref]) : "");
  function irAoCopilot() {
    const novo = montar();
    if (!novo) return;
    // se o que foi contado mudou, a resposta colada antes já não vale
    if (base && contado(base) !== contado(novo) && rascunho.resposta) {
      mudar((r) => ({ ...r, resposta: "" }));
      marc.definir([]);
    }
    setBase(novo);
    setEtapa(2);
  }
  // voltou à tela com uma resposta já colada (F5, troca de tela): retoma de onde estava
  useEffect(() => {
    if (base || !rascunho.resposta.trim() || !dados) return;
    const novo = montar();
    if (!novo) return;
    setBase(novo);
    const l = lerDia(rascunho.resposta, novo.base, dados.tarefas, novo.prompt);
    marcarDeInicio(l.ok ? l : null);
    setEtapa(l.ok ? 3 : 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados]);

  // ---- etapa 3: a leitura ----
  const leitura = useMemo(
    () => (base && rascunho.resposta.trim() ? lerDia(rascunho.resposta, base.base, tarefas, base.prompt) : null),
    [base, rascunho.resposta, tarefas],
  );
  function marcarDeInicio(l: ReturnType<typeof lerDia> | null) {
    if (!l?.ok) { marc.definir([]); return; }
    const d = dadosAtuais();
    marc.definir([
      ...l.atualizacoes.map((a) => a.chave),
      ...l.atualizacoes.flatMap((a) => {
        const t = d?.tarefas.find((x) => x.id === a.tarefaId);
        const ja = t ? passosQueJaEstao(t, a, d?.pessoas?.items ?? []) : [];
        return a.passos.map((p) => p.chave).filter((c) => !ja.includes(c));
      }),
      ...l.plano.map((p) => p.chave),
    ]);
  }
  function mudarResposta(texto: string) {
    mudar((r) => ({ ...r, resposta: texto }));
    const l = base && texto.trim() ? lerDia(texto, base.base, dadosAtuais()?.tarefas ?? [], base.prompt) : null;
    marcarDeInicio(l);
    if (l?.ok) setEtapa(3);
  }

  const atualizacoes = leitura?.ok ? leitura.atualizacoes : [];
  const plano = leitura?.ok ? leitura.plano : [];
  const atualizacoesMarcadas = atualizacoes.filter((a) => marc.tem(a.chave));
  const planoMarcado = plano.filter((p) => marc.tem(p.chave));
  const chaveDoStatus = (a: AtualizacaoDoDia) => `s:${a.tarefaId}`;
  const concluidosMarcados = atualizacoesMarcadas.reduce((n, a) => n + a.concluidos.filter((c) => marc.tem(c.chave)).length, 0);
  const statusMarcados = atualizacoesMarcadas.filter((a) => a.status && marc.tem(chaveDoStatus(a))).length;
  const nadaMarcado = !atualizacoesMarcadas.length && !planoMarcado.length;

  async function aplicar() {
    if (!leitura?.ok || !base || nadaMarcado || aplicando) return;
    setAplicando(true);
    const porTarefa = new Map<string, ((t: Tarefa) => Tarefa)[]>();
    const por = (id: string, fn: (t: Tarefa) => Tarefa) => porTarefa.set(id, [...(porTarefa.get(id) ?? []), fn]);
    for (const a of atualizacoesMarcadas) {
      const escolhas = {
        passos: a.passos.filter((p) => marc.tem(p.chave)).map((p) => p.chave),
        concluidos: a.concluidos.filter((c) => marc.tem(c.chave)).map((c) => c.chave),
        status: marc.tem(chaveDoStatus(a)),
      };
      // as anotações do registro são o que o usuário escreveu, como escreveu
      const escrito = a.deOutras ? base.base.outras : base.base.contei[a.tarefaId] ?? "";
      por(a.tarefaId, (t) => comAtualizacaoDoDia(t, a, escolhas, escrito, pessoas, hoje));
    }
    for (const p of planoMarcado) por(p.tarefaId, (t) => comFocoDoPlano(t, hoje));
    const partes = [
      atualizacoesMarcadas.length ? plural(atualizacoesMarcadas.length, "atualização", "atualizações") : "",
      planoMarcado.length ? `plano com ${plural(planoMarcado.length, "tarefa", "tarefas")}` : "",
    ].filter(Boolean);
    const r = await aplicarEmTarefas([...porTarefa].map(([id, fns]) => ({ id, fn: (t: Tarefa) => fns.reduce((x, f) => f(x), t) })), `Dia começado: ${enumerar(partes)}.`);
    setAplicando(false);
    if (r.falhas) {
      toast(r.falhas === 1 ? "Uma tarefa não pôde ser gravada. Tente aplicar de novo." : `${r.falhas} tarefas não puderam ser gravadas. Tente aplicar de novo.`, "erro");
      return;
    }
    if (planoMarcado.length) {
      guardar(planoAplicado(leitura, base.base, planoMarcado));
      setRotina((x) => ({ ...ROTINA_PADRAO, ...x, ultimoPlanejamento: hoje }));
    }
    // o que virou registro sai do rascunho; o que não virou continua guardado na tela
    const viraram = new Set(atualizacoesMarcadas.filter((a) => !a.deOutras).map((a) => a.tarefaId));
    const outrasVirou = atualizacoesMarcadas.some((a) => a.deOutras);
    mudar((x) => ({
      textos: Object.fromEntries(Object.entries(x.textos).filter(([id]) => !viraram.has(id))),
      escolhidas: x.escolhidas.filter((id) => !viraram.has(id)),
      outras: outrasVirou ? "" : x.outras,
      resposta: "",
    }));
    setBase(null);
    setEtapa(1);
    marc.definir([]);
    if (!planoMarcado.length) toast("Atualizações guardadas nas tarefas.", "ok");
    aoTerminar(planoMarcado.length > 0);
  }

  const estado = (n: NumeroDaEtapa) => (n === etapa ? "atual" : n < etapa ? "feita" : "depois");
  const resumoDa1 = temOQueContar
    ? `${plural(respondidas.length, "tarefa com novidade", "tarefas com novidade")}${rascunho.outras.trim() ? " e outras coisas" : ""}`
    : "Nada para contar: só o plano de hoje";

  return (
    <div data-slot="comecar-o-dia" className="flex flex-col gap-3">
      <Etapa n={1} titulo="O que mudou?" estado={estado(1)} resumo={resumoDa1} aoAbrir={() => setEtapa(1)}>
        <p className="mb-3 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
          O Nexo só sabe o que está escrito nele. Diga em uma frase o que mudou em cada tarefa: o Copilot organiza isso em registros e monta o plano de hoje
          já com as novidades.
        </p>

        {linhas.length === 0 ? (
          <p data-slot="tudo-atualizado" className="flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2.5 text-[13px]">
            <CircleCheck className="size-4 shrink-0 text-sucesso" /> Nenhuma tarefa parece desatualizada. Se aconteceu algo, conte abaixo.
          </p>
        ) : (
          <ul data-slot="conferir" className="flex flex-col">
            <AnimatePresence initial={false}>
              {visiveis.map(({ tarefa: t, gravidade, motivos }) => (
                <motion.li key={t.id} {...itemRemovivel} data-slot="conferir-item" data-tarefa={t.id} data-respondida={textoDe(t.id).trim() ? "" : undefined} className="overflow-hidden">
                  <div className="border-b py-3">
                    <div className="flex items-center gap-2">
                      <PontoCor cor={cor(t)} />
                      <Link href={`/tarefas/${t.id}`} className="min-w-0 truncate text-sm font-semibold underline-offset-2 hover:underline">{t.titulo}</Link>
                      <StatusBadge status={t.status} />
                      <PrazoTag prazo={t.prazo} className="hidden @2xl:inline-flex" />
                      <BotaoMenuTarefa tarefa={t} className="ml-auto" />
                    </div>
                    <p className="mt-0.5 flex items-start gap-1.5 text-xs leading-snug text-muted-foreground">
                      <span aria-hidden className={cn("mt-[5px] size-1.5 shrink-0 rounded-full", PONTO[gravidade])} />
                      <span className="min-w-0">{motivos.join(" · ")}</span>
                    </p>
                    <div className="mt-2 flex flex-wrap items-start gap-2">
                      <Textarea rows={1} value={textoDe(t.id)} placeholder="O que aconteceu? Uma frase basta." aria-label={`O que aconteceu em ${t.titulo}`}
                        data-slot="conferir-texto" className="min-w-56 flex-1" onChange={(e) => escrever(t.id, e.target.value)} />
                      <Button variant="outline" data-acao="nada-mudou" onClick={() => nadaMudou(t)}><Eye /> Nada mudou</Button>
                      <Button variant="ghost" data-acao="concluida" onClick={() => conclui(t)}><CircleCheck /> Concluí</Button>
                    </div>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
        {escondidas > 0 && (
          <Button variant="ghost" size="sm" className="mt-2" data-acao="mostrar-mais" onClick={() => setVerTodas(true)}>
            Mostrar mais {plural(escondidas, "tarefa", "tarefas")}
          </Button>
        )}

        <div className="mt-4 grid gap-3 @3xl:grid-cols-[minmax(0,1fr)_16rem]">
          <div>
            <label htmlFor="outras-coisas" className="mb-1 block text-xs font-medium text-muted-foreground">Mais alguma coisa que aconteceu?</label>
            <Textarea id="outras-coisas" rows={2} value={rascunho.outras} data-slot="outras-coisas"
              placeholder="Uma conversa de corredor, um pedido novo, algo de uma tarefa que não está na lista..."
              onChange={(e) => mudar((r) => ({ ...r, outras: e.target.value }))} />
          </div>
          {outrasTarefas.length > 0 && (
            <div>
              <span className="mb-1 block text-xs font-medium text-muted-foreground">Contar sobre outra tarefa</span>
              <Combobox valor="" aoMudar={(id) => id && mudar((r) => ({ ...r, escolhidas: [...new Set([...r.escolhidas, id])] }))} opcoes={outrasTarefas}
                placeholder="Escolher a tarefa" buscaPlaceholder="Buscar tarefa..." permitirLimpar={false} aria-label="Contar sobre outra tarefa" data-slot="contar-outra" />
            </div>
          )}
        </div>

        <div data-slot="rodape-da-etapa" className="sticky bottom-0 z-10 -mx-4 mt-4 -mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-b-xl border-t bg-card px-4 py-3">
          <p className="mr-auto text-xs text-muted-foreground" role="status">
            {falhou
              ? <span className="inline-flex items-center gap-1.5 text-alerta"><TriangleAlert className="size-3.5" /> O navegador não deixou guardar o que você escreveu. Não feche a tela antes de aplicar.</span>
              : temOQueContar ? "O que você escreve fica guardado neste navegador até virar registro." : "Sem nada para contar, o Copilot só monta o plano de hoje."}
          </p>
          <Button variant="ghost" data-acao="planejar-sem-copilot" onClick={() => abrirPlanejarDia()}><Sunrise /> Planejar sem o Copilot</Button>
          <Button data-acao="ir-ao-copilot" onClick={irAoCopilot}>{temOQueContar ? "Levar ao Copilot" : "Só planejar o dia"} <ArrowRight /></Button>
        </div>
      </Etapa>

      <Etapa n={2} titulo="Copilot" estado={estado(2)} resumo={etapa > 2 ? "Resposta colada e lida" : "Copiar o prompt, colar a resposta"} aoAbrir={() => setEtapa(2)}>
        {base && (
          <div className="grid gap-5 @4xl:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
            <div className="flex min-w-0 flex-col gap-3">
              <PassosDoCopilot prompt={base.prompt} resposta={rascunho.resposta} aoMudarResposta={mudarResposta} erro={leitura && !leitura.ok ? leitura.erro : undefined}
                sobreOPrompt={`${plural(base.base.tarefas.length, "tarefa", "tarefas")} e a agenda de hoje`}
                depoisDeColar="Assim que a resposta é colada, a prévia abre na etapa 3." />
              <PreviaDoAssistente temResposta={!!rascunho.resposta.trim()} erro={leitura && !leitura.ok ? leitura.erro : undefined} />
            </div>
            <div data-slot="o-que-vai" className="self-start rounded-lg bg-muted/60 px-3.5 py-3 text-[13px] leading-relaxed">
              <p className="font-semibold">O que o prompt leva</p>
              <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4 text-muted-foreground">
                <li>A sua jornada de hoje, com os compromissos da rotina e o tempo livre.</li>
                <li>
                  {plural(base.base.tarefas.length, "tarefa aberta", "tarefas abertas")}, com prazo, prioridade e o que cada uma espera
                  {base.base.omitidas ? ` (outras ${base.base.omitidas}, menos urgentes, ficaram de fora para caber)` : ""}.
                </li>
                <li>
                  {Object.keys(base.base.contei).length
                    ? `O que você contou de ${plural(Object.keys(base.base.contei).length, "tarefa", "tarefas")}, com os passos em aberto de cada uma.`
                    : "Nenhuma novidade de tarefa: o Copilot só planeja."}
                  {base.base.outras ? " E as outras coisas que aconteceram." : ""}
                </li>
              </ul>
              <p className="mt-2.5 font-semibold">O que volta</p>
              <p className="mt-0.5 text-muted-foreground">As atualizações de cada tarefa e o plano de hoje, para você conferir antes de valer.</p>
            </div>
          </div>
        )}
        <div className="mt-4 flex items-center justify-between gap-3">
          <Button variant="ghost" onClick={() => setEtapa(1)}>Voltar para o que mudou</Button>
          {leitura?.ok && <Button data-acao="ver-a-previa" onClick={() => setEtapa(3)}>Conferir a prévia <ArrowRight /></Button>}
        </div>
      </Etapa>

      <Etapa n={3} titulo="Conferir e aplicar" estado={estado(3)} resumo="As atualizações e o plano de hoje, antes de valer">
        {leitura?.ok && base && (
          <div data-slot="previa-do-dia">
            {leitura.resumo && (
              <p data-slot="resumo-do-dia" className="mb-4 flex items-start gap-2.5 rounded-lg bg-primary/[0.05] px-3.5 py-3 text-[13px] leading-relaxed dark:bg-primary/[0.09]">
                <SeloCopilot className="mt-px" /> <span className="min-w-0 texto-pre">{leitura.resumo}</span>
              </p>
            )}
            <div className="grid gap-x-6 gap-y-5 @4xl:grid-cols-2">
              <GrupoDaPrevia slot="atualizacoes" titulo="Atualizações" icone={<NotebookPen />} total={atualizacoes.length} marcadas={atualizacoesMarcadas.length}
                aoMarcarTodas={(v) => marc.varias(atualizacoes.map((a) => a.chave), v)}
                explicacao={atualizacoes.length ? "Cada uma vira um registro de hoje na tarefa. Concluir um passo e mudar o status, só o que você marcar." : undefined}>
                {atualizacoes.length === 0 && (
                  <p className="rounded-lg bg-muted/60 px-3 py-2.5 text-[13px] text-muted-foreground">
                    {Object.keys(base.base.contei).length || base.base.outras ? "O Copilot não devolveu nenhuma atualização." : "Você não contou nada desta vez, então não há o que atualizar."}
                  </p>
                )}
                {atualizacoes.map((a) => {
                  const t = tarefa(a.tarefaId);
                  if (!t) return null;
                  const ligada = marc.tem(a.chave);
                  const ja = passosQueJaEstao(t, a, pessoas);
                  const escrito = a.deOutras ? "" : base.base.contei[a.tarefaId] ?? "";
                  const temOpcoes = a.passos.length > 0 || a.concluidos.length > 0 || !!a.status;
                  return (
                    <ItemDaPrevia key={a.chave} slot="atualizacao" data-tarefa={t.id} marcado={ligada} aoMarcar={(v) => marc.alternar(a.chave, v)} rotulo={`Guardar a atualização de ${t.titulo}`}>
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <PontoCor cor={cor(t)} /> <span className="min-w-0 truncate">{t.titulo}</span>
                        {a.deOutras && <Badge variant="outline" className="ml-auto">de “outras coisas”</Badge>}
                      </p>
                      <p className="mt-0.5 text-[13px] font-semibold">{tituloDaAtualizacao(a)}</p>
                      {a.resumo && <p className="mt-1 text-[13px] leading-snug texto-pre">{a.resumo}</p>}
                      <ListaCurta titulo="Decisões" itens={a.decisoes} />
                      <ListaCurta titulo="Impedimentos" itens={a.impedimentos} />
                      {temOpcoes && (
                        <div className={cn("mt-2 flex flex-col gap-1.5 rounded-lg bg-muted/60 px-2.5 py-2", !ligada && "pointer-events-none")}>
                          {a.passos.map((p) => {
                            const repetido = ja.includes(p.chave);
                            return (
                              <Opcao key={p.chave} slot="passo-novo" marcado={!repetido && marc.tem(p.chave)} desligado={!ligada || repetido} aoMarcar={(v) => marc.alternar(p.chave, v)}>
                                <span className="text-xs text-muted-foreground">Passo novo: </span>{p.texto}
                                {(p.responsavel || p.prazo) && <span className="text-xs text-muted-foreground"> ({[p.responsavel, p.prazo ? `até ${dataCurta(p.prazo)}` : ""].filter(Boolean).join(" · ")})</span>}
                                {repetido && <span className="text-xs"> · já está em aberto na tarefa</span>}
                              </Opcao>
                            );
                          })}
                          {a.concluidos.map((c) => (
                            <Opcao key={c.chave} slot="concluir-passo" marcado={marc.tem(c.chave)} desligado={!ligada} aoMarcar={(v) => marc.alternar(c.chave, v)}>
                              <span className="text-xs text-muted-foreground">Concluir o passo: </span>{c.texto}
                            </Opcao>
                          ))}
                          {a.status && (
                            <Opcao slot="mudar-status" marcado={marc.tem(chaveDoStatus(a))} desligado={!ligada} aoMarcar={(v) => marc.alternar(chaveDoStatus(a), v)}>
                              <span className="inline-flex flex-wrap items-center gap-1.5">
                                <span className="text-xs text-muted-foreground">Passar de {nomeStatus(t.status)} para</span> <StatusBadge status={a.status} />
                                {a.esperando && <span className="text-xs text-muted-foreground">esperando {[a.esperando.quem, a.esperando.oQue].filter(Boolean).join(": ")}</span>}
                              </span>
                            </Opcao>
                          )}
                        </div>
                      )}
                      {escrito && <p data-slot="voce-escreveu" className="mt-2 border-l-2 pl-2 text-xs leading-snug text-muted-foreground texto-pre">Você escreveu: {escrito}</p>}
                    </ItemDaPrevia>
                  );
                })}
              </GrupoDaPrevia>

              <GrupoDaPrevia slot="plano-proposto" titulo="Plano de hoje" icone={<ListOrdered />} total={plano.length} marcadas={planoMarcado.length}
                aoMarcarTodas={(v) => marc.varias(plano.map((p) => p.chave), v)}
                explicacao={plano.length ? "Na ordem em que o Copilot sugere fazer. As marcadas viram o seu foco de hoje." : undefined}>
                {plano.length === 0 && <p className="rounded-lg bg-muted/60 px-3 py-2.5 text-[13px] text-muted-foreground">O Copilot não devolveu um plano para hoje.</p>}
                {plano.map((p, i) => {
                  const t = tarefa(p.tarefaId);
                  if (!t) return null;
                  return (
                    <ItemDaPrevia key={p.chave} slot="item-proposto" data-tarefa={t.id} marcado={marc.tem(p.chave)} aoMarcar={(v) => marc.alternar(p.chave, v)} rotulo={`Pôr no plano de hoje: ${t.titulo}`}>
                      <div className="flex items-center gap-2">
                        <span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums">{i + 1}</span>
                        <PontoCor cor={cor(t)} />
                        <span className="min-w-0 truncate text-[13px] font-semibold">{t.titulo}</span>
                        {p.inicio && p.fim && (
                          <span data-slot="horario" className="ml-auto inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground tabular-nums"><Clock3 className="size-3.5" /> {p.inicio} às {p.fim}</span>
                        )}
                      </div>
                      {p.oQue && <p className="mt-1 text-[13px] leading-snug">{p.oQue}</p>}
                      <MotivoDoCopilot>{p.porQue}</MotivoDoCopilot>
                      {t.prazo && <PrazoTag prazo={t.prazo} className="mt-1.5" />}
                    </ItemDaPrevia>
                  );
                })}
                {leitura.depois.length > 0 && (
                  <div data-slot="fica-para-depois" className="mt-1 rounded-lg bg-muted/60 px-3 py-2.5">
                    <p className="text-xs font-medium text-muted-foreground">Fica para depois</p>
                    <ul className="mt-1 flex flex-col gap-1 text-[13px] leading-snug">
                      {leitura.depois.map((x) => (
                        <li key={x.tarefaId}><span className="font-medium">{tarefa(x.tarefaId)?.titulo}</span>{x.motivo && <span className="text-muted-foreground">: {x.motivo}</span>}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {leitura.alertas.length > 0 && (
                  <ul data-slot="alertas-do-dia" className="flex flex-col gap-1 text-[13px] leading-snug">
                    {leitura.alertas.map((a, i) => <li key={i} className="flex gap-1.5"><TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-alerta" /> {a}</li>)}
                  </ul>
                )}
              </GrupoDaPrevia>
            </div>

            {leitura.avisos.length > 0 && (
              <ul data-slot="avisos-leitura" className="mt-4 flex flex-col gap-1 text-xs leading-snug text-muted-foreground">
                {leitura.avisos.map((a, i) => <li key={i} className="flex gap-1.5"><TriangleAlert className="mt-px size-3 shrink-0 text-alerta" /> {a}</li>)}
              </ul>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-4">
              <p className="mr-auto text-xs text-muted-foreground" data-slot="o-que-muda">
                {nadaMarcado
                  ? "Marque o que quer aplicar."
                  : enumerar([
                      atualizacoesMarcadas.length ? plural(atualizacoesMarcadas.length, "registro novo", "registros novos") : "",
                      concluidosMarcados ? plural(concluidosMarcados, "passo concluído", "passos concluídos") : "",
                      statusMarcados ? plural(statusMarcados, "mudança de status", "mudanças de status") : "",
                      planoMarcado.length ? plural(planoMarcado.length, "tarefa no foco de hoje", "tarefas no foco de hoje") : "",
                    ].filter(Boolean)) + ". Nada muda antes de você aplicar."}
              </p>
              <Button variant="ghost" onClick={() => setEtapa(2)}>Voltar ao Copilot</Button>
              <Button data-acao="aplicar-o-dia" disabled={nadaMarcado || aplicando} onClick={aplicar}>
                <Check /> {planoMarcado.length ? "Aplicar e começar o dia" : `Guardar ${plural(atualizacoesMarcadas.length, "atualização", "atualizações")}`}
              </Button>
            </div>
          </div>
        )}
      </Etapa>
    </div>
  );
}
