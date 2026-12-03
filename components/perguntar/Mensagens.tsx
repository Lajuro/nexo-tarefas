"use client";

// As mensagens da conversa (3.33): a pergunta (minha, à direita), a resposta do Copilot (à esquerda, com as fontes
// citadas, a confiança, o que faltou e o que dá para levar para a tarefa) e a pergunta que ainda espera a resposta
// colada, com os três passos (copiar o prompt, esperar, colar de volta).

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight, BookText, Check, ChevronDown, CircleHelp, ClipboardCheck, ClipboardPaste, Code, Copy, CornerDownRight, FileWarning, History, ListTodo, RotateCcw, Save, Undo2,
} from "lucide-react";
import { useNexo } from "@/components/Provider";
import { copiarTexto } from "@/components/comum";
import { TextoRico } from "@/components/tarefa/Texto";
import { ColarDoCopilot, CopiarPrompt } from "@/components/tarefa/CopiarPrompt";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger, Kbd } from "@/components/ui/diversos";
import { Textarea } from "@/components/ui/input";
import { Dica, Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { type LeituraDaResposta, PEDIR_O_FORMATO, citacoesSemFonte, respostaLigada } from "@/lib/conversa";
import { fontesCitadas, type FonteCitada } from "@/lib/perguntar";
import { type Conversa, type MensagemDaConversa, type Tarefa, dataCurta, dataLocal, formatarDataHora, hojeISO } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { AvatarCopilot, FonteCitadaChip, ICONE_DA_FONTE, PontosEsperando, SeloConfianca, SeloDaFonte } from "./pecas";

const quando = (em: string) => (dataLocal(em) === hojeISO() ? formatarDataHora(em).split(" ").at(-1) ?? "" : formatarDataHora(em));

const entrar = {
  initial: { opacity: 0, y: 14, scale: 0.985 },
  animate: { opacity: 1, y: 0, scale: 1 },
  transition: { type: "spring", stiffness: 380, damping: 32, mass: 0.8 },
} as const;

// ---------- a pergunta ----------

export function BolhaDaPergunta({ m, fontes }: { m: MensagemDaConversa; fontes: FonteCitada[] }) {
  return (
    <motion.div {...entrar} data-slot="mensagem" data-papel="eu" data-id={m.id} className="flex flex-col items-end gap-1 pl-10">
      <div className="max-w-full rounded-2xl rounded-br-md bg-primary/10 px-3.5 py-2.5 text-sm leading-relaxed text-foreground texto-pre dark:bg-primary/15">
        {m.texto}
      </div>
      <div className="flex items-center gap-2 pr-1 text-xs text-muted-foreground sem-selecao">
        {m.recomecou && (
          <Dica texto="Esta pergunta levou o prompt completo de novo, com as fontes de antes e um resumo da conversa.">
            <span className="inline-flex items-center gap-1"><RotateCcw className="size-3" /> Mandou tudo de novo</span>
          </Dica>
        )}
        {fontes.length > 0 && <FontesDaPergunta fontes={fontes} />}
        <span className="tabular-nums">{quando(m.em)}</span>
      </div>
    </motion.div>
  );
}

function FontesDaPergunta({ fontes }: { fontes: FonteCitada[] }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" data-slot="fontes-da-pergunta" className="inline-flex items-center gap-1 rounded-md px-1 py-0.5 outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40">
          {fontes.length} {fontes.length === 1 ? "fonte nova" : "fontes novas"} <ChevronDown className="size-3 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 max-w-[calc(100vw-2rem)] p-1.5">
        <p className="px-2 pt-1 pb-1.5 text-xs text-muted-foreground">O que esta pergunta mandou para o Copilot, além do que ele já tinha:</p>
        <ul className="flex max-h-72 flex-col overflow-y-auto">
          {fontes.map((f) => {
            const Icone = ICONE_DA_FONTE[f.tipo];
            const linha = (
              <>
                <SeloDaFonte rotulo={f.rotulo} />
                <Icone className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{f.titulo}</span>
                {f.data && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{dataCurta(f.data)}</span>}
              </>
            );
            return (
              <li key={f.chave}>
                {f.rota ? (
                  <Link href={f.rota} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] outline-none hover:bg-accent focus-visible:bg-accent">{linha}</Link>
                ) : (
                  <span className="flex items-center gap-2 px-2 py-1.5 text-[13px] text-muted-foreground">{linha}</span>
                )}
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

// ---------- a resposta ----------

export function BolhaDaResposta({
  m, conversa, pergunta, citaveis, tarefas, revelar, aoLevar, aoGuardarPagina, aoSeguinte, somenteLeitura,
}: {
  m: MensagemDaConversa;
  conversa: Conversa;
  pergunta: MensagemDaConversa | null;
  citaveis: FonteCitada[];
  tarefas: Tarefa[];
  /** A resposta acabou de chegar: entra se revelando. */
  revelar: boolean;
  aoLevar: (m: MensagemDaConversa) => void;
  aoGuardarPagina: (m: MensagemDaConversa) => void;
  aoSeguinte: (texto: string) => void;
  somenteLeitura: boolean;
}) {
  const { toast } = useNexo();
  const corpo = useRef<HTMLDivElement>(null);
  const [realce, setRealce] = useState<string | null>(null);
  const [copiou, setCopiou] = useState(false);
  const texto = useMemo(() => respostaLigada(m.texto, citaveis), [m.texto, citaveis]);
  const citadas = useMemo(() => {
    const rotulos = new Set(fontesCitadas(m.texto));
    return citaveis.filter((f) => rotulos.has(f.rotulo));
  }, [m.texto, citaveis]);
  const semFonte = useMemo(() => citacoesSemFonte(m.texto, conversa), [m.texto, conversa]);
  const sugestao = m.paraATarefa;
  const quantoSugere = sugestao ? sugestao.decisoes.length + sugestao.passos.length + sugestao.impedimentos.length : 0;
  const porId = useMemo(() => new Map(tarefas.map((t) => [t.id, t])), [tarefas]);

  // as citações viram pílulas (data-citacao) e a que está sob o mouse acende a fonte, e vice-versa
  useEffect(() => {
    const el = corpo.current;
    if (!el) return;
    for (const a of el.querySelectorAll<HTMLAnchorElement>("a[data-slot=link-interno]")) {
      const r = a.textContent?.trim() ?? "";
      if (/^F\d{1,2}$/.test(r)) {
        a.dataset.citacao = r;
        a.toggleAttribute("data-realcada", r === realce);
      }
    }
  }, [texto, realce]);

  const copiar = async () => {
    if (!(await copiarTexto(m.texto.replace(/\s*\[F\d{1,2}(?:\s*[,;]\s*F\d{1,2})*\]/g, "")))) return toast("Não consegui copiar.", "erro");
    setCopiou(true);
    setTimeout(() => setCopiou(false), 1600);
  };

  return (
    <motion.div {...entrar} data-slot="mensagem" data-papel="copilot" data-id={m.id} className="flex gap-3 pr-4">
      <AvatarCopilot className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground sem-selecao">
          <span className="text-[13px] font-semibold text-foreground">Copilot</span>
          <span className="tabular-nums">{quando(m.em)}</span>
          {m.confianca && <SeloConfianca confianca={m.confianca} />}
          {m.formato === "livre" && (
            <Dica texto="A resposta veio em texto, não no formato combinado: sem sugestões para a tarefa.">
              <span className="inline-flex h-5 items-center gap-1 rounded-md bg-muted px-1.5 font-medium text-foreground"><FileWarning className="size-3" /> Texto livre</span>
            </Dica>
          )}
        </div>

        <div
          ref={corpo}
          data-slot="resposta-da-conversa"
          data-revelar={revelar || undefined}
          className="rounded-2xl rounded-tl-md border bg-card px-4 py-3 shadow-xs"
          onMouseOver={(e) => setRealce((e.target as HTMLElement).closest<HTMLElement>("a[data-citacao]")?.dataset.citacao ?? null)}
          onMouseLeave={() => setRealce(null)}
        >
          <TextoRico texto={texto} className="text-sm leading-relaxed" />
        </div>

        {(m.faltou || semFonte.length > 0) && (
          <div className="mt-2 flex flex-col gap-1.5">
            {m.faltou && (
              <div data-slot="faltou" className="flex gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs leading-snug">
                <CircleHelp className="mt-px size-3.5 shrink-0 text-muted-foreground" />
                <div><span className="font-medium">O que as fontes não dizem: </span><span className="texto-pre text-muted-foreground">{m.faltou}</span></div>
              </div>
            )}
            {semFonte.length > 0 && (
              <p role="status" className="flex gap-2 rounded-lg bg-alerta/10 px-3 py-2 text-xs leading-snug text-alerta">
                <FileWarning className="mt-px size-3.5 shrink-0" />
                A resposta cita {semFonte.join(", ")}, que não {semFonte.length === 1 ? "foi mandada" : "foram mandadas"} nesta conversa. Confira esse trecho: o Copilot pode ter inventado.
              </p>
            )}
          </div>
        )}

        {citadas.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap gap-1.5" data-slot="fontes-citadas">
            {citadas.map((f) => <FonteCitadaChip key={f.rotulo} f={f} realcada={realce === f.rotulo} aoRealcar={setRealce} />)}
          </div>
        ) : (
          <p className="mt-2 text-xs leading-snug text-muted-foreground">Sem fonte citada: não dá para saber de onde veio cada afirmação. Confira com cuidado.</p>
        )}

        {(m.levadoPara?.length || m.paginaId) ? (
          <div data-slot="levado" className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {(m.levadoPara ?? []).map((l) => {
              const t = porId.get(l.tarefaId);
              return (
                <span key={`${l.tarefaId}:${l.registroId}`} className="inline-flex min-w-0 items-center gap-1">
                  <ClipboardCheck className="size-3.5 shrink-0 text-sucesso" />
                  Guardado em
                  {t ? <Link href={`/tarefas/${t.id}?r=${l.registroId}`} className="truncate font-medium text-foreground underline-offset-2 hover:underline">{t.titulo}</Link> : <span>uma tarefa que não existe mais</span>}
                </span>
              );
            })}
            {m.paginaId && (
              <span className="inline-flex items-center gap-1">
                <BookText className="size-3.5 text-sucesso" />
                <Link href={`/paginas?p=${m.paginaId}`} className="font-medium text-foreground underline-offset-2 hover:underline">Guardada como página</Link>
              </span>
            )}
          </div>
        ) : null}

        <div className="mt-2 flex flex-wrap items-center gap-1">
          <Dica texto={somenteLeitura ? "O app está em somente leitura" : sugestao ? `O Copilot sugere: ${[sugestao.decisoes.length && `${sugestao.decisoes.length} ${sugestao.decisoes.length === 1 ? "decisão" : "decisões"}`, sugestao.passos.length && `${sugestao.passos.length} ${sugestao.passos.length === 1 ? "passo" : "passos"}`, sugestao.impedimentos.length && `${sugestao.impedimentos.length} ${sugestao.impedimentos.length === 1 ? "impedimento" : "impedimentos"}`].filter(Boolean).join(", ") || "um resumo"}` : "Vira um registro na linha do tempo, com a resposta e as fontes"}>
            <Button data-slot="levar-para-tarefa" size="sm" variant={m.levadoPara?.length ? "ghost" : "outline"} disabled={somenteLeitura} onClick={() => aoLevar(m)}>
              <ListTodo /> Levar para a tarefa
              {quantoSugere > 0 && !m.levadoPara?.length && <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary-solido px-1 text-[11px] font-semibold text-primary-foreground tabular-nums">{quantoSugere}</span>}
            </Button>
          </Dica>
          {!m.paginaId && (
            <Dica texto={somenteLeitura ? "O app está em somente leitura" : "Vira uma página de conhecimento, com as fontes ligadas"}>
              <Button data-slot="guardar-resposta" size="sm" variant="ghost" disabled={somenteLeitura} onClick={() => aoGuardarPagina(m)}><Save /> Guardar como página</Button>
            </Dica>
          )}
          <Dica texto="Copiar a resposta, sem as citações">
            <Button size="icon-sm" variant="ghost" aria-label="Copiar a resposta" onClick={copiar}>{copiou ? <Check /> : <Copy />}</Button>
          </Dica>
          <VerOQueVeio m={m} pergunta={pergunta} />
        </div>

        {m.seguintes && m.seguintes.length > 0 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: revelar ? 0.9 : 0, duration: 0.3 }}
            data-slot="seguintes" className="mt-3 flex flex-col items-start gap-1">
            <span className="text-xs text-muted-foreground sem-selecao">Para continuar:</span>
            {m.seguintes.map((s) => (
              <button key={s} type="button" data-slot="seguinte" onClick={() => aoSeguinte(s)}
                className="group/seg inline-flex max-w-full items-center gap-1.5 rounded-lg border border-dashed px-2.5 py-1 text-left text-[13px] text-foreground outline-none transition-colors hover:border-solid hover:border-primary/40 hover:bg-primary/6 focus-visible:ring-2 focus-visible:ring-ring/40">
                <CornerDownRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover/seg:translate-x-0.5" />
                <span className="min-w-0">{s}</span>
              </button>
            ))}
          </motion.div>
        )}
      </div>
    </motion.div>
  );
}

/** O que foi colado, como veio, e o prompt da pergunta (enquanto existir): para conferir. */
function VerOQueVeio({ m, pergunta }: { m: MensagemDaConversa; pergunta: MensagemDaConversa | null }) {
  return (
    <Popover>
      <Dica texto="Ver o que foi colado, como veio do Copilot">
        <PopoverTrigger asChild>
          <Button size="icon-sm" variant="ghost" aria-label="Ver o que veio do Copilot"><Code /></Button>
        </PopoverTrigger>
      </Dica>
      <PopoverContent align="start" className="w-[36rem] max-w-[calc(100vw-2rem)] p-3">
        <p className="mb-1.5 text-xs text-muted-foreground">
          O que foi colado{pergunta ? ` em resposta a “${pergunta.texto.slice(0, 80)}${pergunta.texto.length > 80 ? "..." : ""}”` : ""}:
        </p>
        <pre className="max-h-80 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">{m.bruta || m.texto}</pre>
      </PopoverContent>
    </Popover>
  );
}

// ---------- a pergunta que espera a resposta ----------

export function BolhaPendente({
  m, prompt, emPartes, copiado, rascunho, leitura, aoMudarRascunho, aoReceber, aoUsarLivre, aoDesistir, aoCopiou, ocupado,
}: {
  m: MensagemDaConversa;
  prompt: string;
  emPartes: boolean;
  /** O prompt já foi copiado (ao perguntar, ou por um clique aqui). */
  copiado: boolean;
  rascunho: string;
  /** A última leitura do que foi colado, quando não deu para pôr na conversa direto. */
  leitura: LeituraDaResposta | null;
  aoMudarRascunho: (t: string) => void;
  aoReceber: (t: string) => void;
  aoUsarLivre: () => void;
  aoDesistir: () => void;
  aoCopiou: () => void;
  ocupado: boolean;
}) {
  const { toast } = useNexo();
  const [verCampo, setVerCampo] = useState(!!rascunho);
  const erro = leitura && !leitura.ok ? leitura.erro : "";
  const livre = leitura?.ok && leitura.formato === "livre" ? leitura : null;
  const passo = !copiado ? 1 : 3;

  const pedirFormato = async () => {
    if (await copiarTexto(PEDIR_O_FORMATO)) toast("Pedido copiado. Cole no Copilot e traga a resposta nova.");
  };

  return (
    <motion.div {...entrar} className="flex gap-3 pr-4" data-slot="mensagem" data-papel="esperando">
      <AvatarCopilot vivo className="mt-0.5" />
      <div data-slot="pergunta-pendente" data-passo={passo} className="relative min-w-0 flex-1 rounded-2xl rounded-tl-md border bg-card px-4 py-3.5 shadow-sm">
        <div className="mb-3 flex items-center gap-2 sem-selecao">
          <span className="text-[13px] font-semibold">Esperando o Copilot</span>
          <PontosEsperando className="text-primary-texto" />
          <Dica texto="A pergunta sai da conversa e volta para o campo">
            <Button variant="ghost" size="sm" className="ml-auto -mr-2 text-muted-foreground" onClick={aoDesistir} disabled={ocupado}><Undo2 /> Desistir</Button>
          </Dica>
        </div>

        <ol className="flex flex-col gap-3">
          <Passo n={1} feito={copiado} titulo={copiado ? "Prompt copiado" : "Copie o prompt"} texto={copiado ? "Cole no Copilot do navegador (Ctrl V) e mande." : emPartes ? "O prompt vai em partes: cole uma de cada vez, na ordem." : "Depois cole no Copilot do navegador e mande."}>
            <CopiarPrompt prompt={prompt} slot="copiar-prompt-conversa" rotulo={copiado ? "Copiar de novo" : "Copiar prompt"} variante={copiado ? "outline" : "default"} mostrarTamanho={false}
              avisar={!copiado} aoCopiar={(i, total) => { if (i === total - 1 || total === 1) aoCopiou(); }} className="mt-1.5" />
          </Passo>
          <Passo n={2} ativo={copiado} titulo="Quando ele responder, copie a resposta" texto="Use o botão de copiar do bloco de código, para vir o JSON inteiro." />
          <Passo n={3} titulo="Traga de volta" texto={<>Cole aqui com <Kbd>Ctrl</Kbd> <Kbd>V</Kbd>, em qualquer lugar da tela, ou com o botão.</>}>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <ColarDoCopilot prompt={prompt} aoColar={aoReceber} className="h-8 border border-input bg-card px-3 text-[13px] text-foreground shadow-xs hover:bg-accent" />
              {!verCampo && (
                <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setVerCampo(true)}><ClipboardPaste /> Colar num campo</Button>
              )}
            </div>
            <AnimatePresence initial={false}>
              {verCampo && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                  <Textarea
                    data-slot="resposta-colada"
                    value={rascunho}
                    autoFocus
                    onChange={(e) => aoMudarRascunho(e.target.value)}
                    onPaste={(e) => {
                      const t = e.clipboardData.getData("text");
                      if (!t.trim()) return;
                      e.preventDefault();
                      aoReceber(t);
                    }}
                    onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); aoReceber(rascunho); } }}
                    rows={3}
                    maxLength={60000}
                    placeholder="Cole aqui o que o Copilot respondeu"
                    aria-label="Resposta do Copilot"
                    className="mt-2 font-mono text-xs"
                  />
                  {rascunho.trim() && (
                    <div className="mt-1.5 flex justify-end">
                      <Button size="sm" onClick={() => aoReceber(rascunho)} disabled={ocupado}>Ler a resposta <Kbd className="border-white/25 bg-black/12 text-white">Ctrl Enter</Kbd></Button>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </Passo>
        </ol>

        <AnimatePresence>
          {erro && (
            <motion.div key="erro" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              role="alert" data-slot="erro-da-resposta" className="mt-3 flex flex-wrap items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs leading-snug text-destructive">
              <FileWarning className="mt-px size-3.5 shrink-0" />
              <span className="min-w-0 flex-1">{erro}</span>
              {/cortado|"resposta"/.test(erro) && <Button size="sm" variant="outline" className="h-6 text-foreground" onClick={pedirFormato}><Copy /> Pedir de novo no formato</Button>}
            </motion.div>
          )}
          {livre && (
            <motion.div key="livre" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              data-slot="resposta-livre" className="mt-3 rounded-lg border border-alerta/30 bg-alerta/8 p-3">
              <p className="flex gap-1.5 text-xs leading-snug"><FileWarning className="mt-px size-3.5 shrink-0 text-alerta" /> O Copilot respondeu em texto, não no formato pedido. Dá para usar assim, sem as sugestões para a tarefa, ou pedir de novo no formato.</p>
              <div className="mt-2 max-h-28 overflow-hidden rounded-md bg-card px-3 py-2 text-[13px] [mask-image:linear-gradient(to_bottom,#000_70%,transparent)]">
                <TextoRico texto={livre.texto.slice(0, 1200)} />
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" onClick={aoUsarLivre} disabled={ocupado}><ArrowRight /> Usar assim mesmo</Button>
                <Button size="sm" variant="outline" onClick={pedirFormato}><Copy /> Pedir de novo no formato</Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

function Passo({ n, feito, ativo, titulo, texto, children }: { n: number; feito?: boolean; ativo?: boolean; titulo: string; texto: React.ReactNode; children?: React.ReactNode }) {
  return (
    <li className="flex gap-2.5" data-feito={feito || undefined}>
      <span className={cn(
        "mt-px inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums transition-colors duration-300 sem-selecao",
        feito ? "bg-sucesso text-background" : ativo ? "bg-primary-solido text-primary-foreground" : "bg-muted text-muted-foreground",
      )}>
        <AnimatePresence mode="wait" initial={false}>
          {feito ? (
            <motion.span key="f" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}><Check className="size-3" /></motion.span>
          ) : (
            <motion.span key="n" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{n}</motion.span>
          )}
        </AnimatePresence>
      </span>
      <div className="min-w-0 flex-1">
        <div className={cn("text-[13px] leading-5 font-medium", feito && "text-muted-foreground")}>{titulo}</div>
        <div className="text-xs leading-snug text-muted-foreground">{texto}</div>
        {children}
      </div>
    </li>
  );
}

/** A linha que separa o começo de uma conversa: com quem e sobre o quê. */
export function InicioDaConversa({ c, tarefas }: { c: Conversa; tarefas: Tarefa[] }) {
  return (
    <div className="flex items-center gap-3 py-1 text-xs text-muted-foreground sem-selecao">
      <span className="h-px flex-1 bg-border" />
      <span className="inline-flex items-center gap-1.5">
        <History className="size-3.5" />
        Começou {dataCurta(c.criadaEm) === dataCurta(hojeISO()) ? "hoje" : `em ${dataCurta(c.criadaEm)}`}
        {tarefas.length > 0 && <> · sobre {tarefas.length === 1 ? `“${tarefas[0].titulo}”` : `${tarefas.length} tarefas`}</>}
      </span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
