"use client";

// O campo de perguntar (3.33). Enter pergunta, Shift Enter quebra a linha. Embaixo do texto, o resumo do que vai
// para o Copilot (as fontes novas e o tamanho), que abre a lista para tirar uma fonte ou ver o prompt inteiro, e
// "Mandar tudo de novo" para quando o Copilot perdeu a conversa. Quem monta o prompt é montarTurno() (lib/conversa.ts).

import Link from "next/link";
import { forwardRef, useDeferredValue, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, ArrowUpRight, ChevronDown, Layers, RotateCcw, SearchX, Sparkles, X } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { useTranscricoes } from "@/components/useTranscricoes";
import { Button } from "@/components/ui/button";
import { Checkbox, Segmentado } from "@/components/ui/controles";
import { Collapsible, CollapsibleContent, CollapsibleTrigger, Kbd } from "@/components/ui/diversos";
import { Textarea } from "@/components/ui/input";
import { Dica, Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { type Turno, fontesMandadas, montarTurno, procuraNoNexo, tamanhoEmTexto } from "@/lib/conversa";
import { type Conversa, type TamanhoDoContexto, MAX_PERGUNTA_DA_CONVERSA, dataCurta } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { ICONE_DA_FONTE, SeloDaFonte } from "./pecas";

const OPCOES_TAMANHO: { valor: TamanhoDoContexto; rotulo: string }[] = [
  { valor: "curto", rotulo: "Curto" },
  { valor: "medio", rotulo: "Médio" },
  { valor: "longo", rotulo: "Longo" },
];

export interface Envio {
  texto: string;
  turno: Turno;
  recomecar: boolean;
}

export const Compositor = forwardRef<HTMLTextAreaElement, {
  conversa: Conversa;
  texto: string;
  aoMudarTexto: (t: string) => void;
  aoEnviar: (e: Envio) => void;
  aoMudarTamanho: (t: TamanhoDoContexto) => void;
  /** Há uma pergunta esperando a resposta: não dá para perguntar outra. */
  esperando: boolean;
  desabilitado: boolean;
  ocupado: boolean;
}>(function Compositor({ conversa, texto, aoMudarTexto, aoEnviar, aoMudarTamanho, esperando, desabilitado, ocupado }, ref) {
  const { dados } = useNexo();
  const transcricoes = useTranscricoes();
  const [fora, setFora] = useState<Set<string>>(() => new Set());
  const [recomecar, setRecomecar] = useState(false);
  const adiado = useDeferredValue(texto);
  useEffect(() => { setFora(new Set()); setRecomecar(false); }, [conversa.id]);

  const turno = useMemo(
    () => (dados ? montarTurno(conversa, adiado, dados, { fora, recomecar, transcricoes: transcricoes ?? undefined }) : null),
    [dados, conversa, adiado, fora, recomecar, transcricoes],
  );
  const temTexto = !!texto.trim();
  const podeEnviar = temTexto && !esperando && !desabilitado && !ocupado && !!dados;
  const jaConversou = conversa.mensagens.length > 0;
  const tarefas = conversa.tarefaIds.length;

  const enviar = () => {
    if (!podeEnviar || !dados) return;
    // o turno é montado de novo com o texto de agora (o da prévia pode estar um passo atrás)
    const t = montarTurno(conversa, texto, dados, { fora, recomecar, transcricoes: transcricoes ?? undefined });
    aoEnviar({ texto, turno: t, recomecar: recomecar || !jaConversou });
    setFora(new Set());
    setRecomecar(false);
  };

  const placeholder = esperando
    ? "Traga a resposta do Copilot antes de perguntar outra coisa"
    : jaConversou
      ? "Pergunte mais alguma coisa..."
      : tarefas === 1
        ? "Pergunte sobre esta tarefa..."
        : tarefas > 1
          ? "Pergunte sobre estas tarefas..."
          : "Pergunte qualquer coisa sobre o seu trabalho...";

  return (
    <div data-slot="compositor"
      className={cn(
        "rounded-2xl border bg-card shadow-md transition-[border-color,box-shadow] duration-200 focus-within:border-ring/60 focus-within:ring-[3px] focus-within:ring-ring/15",
        esperando && "opacity-70",
      )}>
      <AnimatePresence initial={false}>
        {recomecar && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div data-slot="aviso-recomecar" className="mx-2 mt-2 flex items-start gap-2 rounded-xl bg-primary/8 px-3 py-2 text-xs leading-snug">
              <RotateCcw className="mt-px size-3.5 shrink-0 text-primary-texto" />
              <span className="min-w-0 flex-1">
                A próxima pergunta leva tudo de novo: as regras, o formato, {fontesMandadas(conversa).length} {fontesMandadas(conversa).length === 1 ? "fonte" : "fontes"} de antes (com os mesmos números) e um resumo do que já foi conversado.
                Use numa conversa nova do Copilot.
              </span>
              <Dica texto="Mandar só o que é novo">
                <Button variant="ghost" size="icon-sm" className="-my-1 -mr-1.5" aria-label="Não mandar tudo de novo" onClick={() => setRecomecar(false)}><X /></Button>
              </Dica>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <Textarea
        ref={ref}
        data-slot="pergunta"
        value={texto}
        onChange={(e) => aoMudarTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            enviar();
          }
        }}
        disabled={desabilitado}
        maxLength={MAX_PERGUNTA_DA_CONVERSA}
        rows={1}
        placeholder={placeholder}
        aria-label="Sua pergunta"
        className="max-h-[min(14rem,35vh)] border-0 bg-transparent px-4 pt-3 pb-1 text-sm shadow-none hover:border-0 focus-visible:ring-0 dark:bg-transparent"
      />
      <div className="flex flex-wrap items-center gap-1 px-2 pb-2">
        {turno && <OQueVai turno={turno} conversa={conversa} fora={fora} setFora={setFora} temTexto={temTexto} aoMudarTamanho={aoMudarTamanho} />}
        {jaConversou && !recomecar && !esperando && (
          <Dica texto="O Copilot perdeu a conversa (janela nova, conversa apagada)? A próxima pergunta leva tudo de novo.">
            <Button variant="ghost" size="sm" className="text-muted-foreground" data-slot="mandar-tudo" onClick={() => setRecomecar(true)}><RotateCcw /> Mandar tudo de novo</Button>
          </Dica>
        )}
        <span className="ml-auto hidden items-center gap-1 text-xs text-muted-foreground sem-selecao @3xl/conversa:inline-flex">
          <Kbd>Enter</Kbd> pergunta · <Kbd>Shift Enter</Kbd> quebra a linha
        </span>
        <Dica texto={esperando ? "Traga a resposta do Copilot primeiro" : "Copia o prompt para colar no Copilot"} atalho="Enter">
          <span className="ml-auto @3xl/conversa:ml-1">
            <Button data-slot="perguntar-enviar" disabled={!podeEnviar} onClick={enviar} className="rounded-xl">
              <motion.span key={String(podeEnviar)} initial={{ y: 3, opacity: 0.6 }} animate={{ y: 0, opacity: 1 }} className="inline-flex"><ArrowUp /></motion.span>
              Perguntar
            </Button>
          </span>
        </Dica>
      </div>
    </div>
  );
});

/** "6 fontes novas · cerca de 7 mil caracteres": abre a lista do que vai, para tirar alguma ou ver o prompt. */
function OQueVai({ turno, conversa, fora, setFora, temTexto, aoMudarTamanho }: {
  turno: Turno; conversa: Conversa; fora: Set<string>; setFora: (f: Set<string>) => void; temTexto: boolean; aoMudarTamanho: (t: TamanhoDoContexto) => void;
}) {
  const n = turno.novas.length;
  const resumo = !temTexto && !conversa.tarefaIds.length
    ? "Fontes"
    : n === 0 && !turno.deNovo.length
      ? "Sem fontes novas"
      : `${turno.deNovo.length ? `${turno.deNovo.length + n} fontes` : `${n} ${n === 1 ? "fonte nova" : "fontes novas"}`}`;
  const procura = procuraNoNexo(conversa);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" data-slot="o-que-vai" data-fontes={n}
          className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs text-muted-foreground outline-none transition-colors sem-selecao hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 data-[state=open]:bg-accent data-[state=open]:text-foreground">
          <Sparkles className="size-3.5 text-primary-texto" />
          <span data-slot="resumo-fontes">{resumo}</span>
          {temTexto && <span className="hidden tabular-nums sm:inline">· {tamanhoEmTexto(turno.prompt.length)}</span>}
          {turno.deFora > 0 && <span className="text-alerta">· {turno.deFora} de fora</span>}
          <ChevronDown className="size-3 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" side="top" className="flex w-[30rem] max-w-[calc(100vw-2rem)] flex-col p-0">
        <div className="border-b px-3.5 py-2.5">
          <div className="text-[13px] font-semibold">O que vai para o Copilot</div>
          <p className="text-xs leading-snug text-muted-foreground">
            {turno.completo
              ? "As regras, o formato da resposta e os trechos abaixo. Só o que tem a ver com a pergunta."
              : "Só o que é novo: o Copilot já tem as fontes de antes nesta conversa."}
            {!procura && " Só o que está ligado às tarefas escolhidas."}
          </p>
        </div>
        {turno.candidatas.length === 0 && !turno.deNovo.length ? (
          <div className="flex items-start gap-2 px-3.5 py-4 text-xs leading-snug text-muted-foreground">
            <SearchX className="mt-px size-4 shrink-0" />
            {temTexto || conversa.tarefaIds.length
              ? conversa.mensagens.length
                ? "Nada de novo tem a ver com esta pergunta. O Copilot responde com o que já recebeu."
                : "Nada no Nexo tem as palavras desta pergunta. Tente o nome da ferramenta, do squad ou da pessoa."
              : "Escreva a pergunta para ver o que vai junto."}
          </div>
        ) : (
          <ul className="max-h-[min(22rem,50vh)] divide-y overflow-y-auto">
            {turno.deNovo.length > 0 && (
              <li className="flex items-center gap-2 bg-muted/40 px-3.5 py-2 text-xs text-muted-foreground">
                <Layers className="size-3.5 shrink-0" /> E de novo as {turno.deNovo.length} fontes de antes, com os mesmos números.
              </li>
            )}
            {turno.candidatas.map(({ fonte: f, dentro }) => {
              const Icone = ICONE_DA_FONTE[f.tipo];
              return (
                <li key={f.chave} data-slot="fonte" data-chave={f.chave} data-rotulo={f.rotulo || undefined} data-fora={!dentro || undefined}
                  className={cn("flex items-start gap-2.5 px-3.5 py-2 transition-opacity", !dentro && "opacity-55")}>
                  <Checkbox checked={dentro} className="mt-0.5" aria-label={dentro ? `Tirar ${f.titulo} do prompt` : `Pôr ${f.titulo} no prompt`}
                    onCheckedChange={(v) => { const novo = new Set(fora); if (v === true) novo.delete(f.chave); else novo.add(f.chave); setFora(novo); }} />
                  <SeloDaFonte rotulo={f.rotulo} className={cn(!dentro && "bg-muted text-muted-foreground")} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[13px] leading-snug font-medium">
                      <Icone className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate">{f.titulo}</span>
                      {f.data && <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">{dataCurta(f.data)}</span>}
                    </div>
                    {f.contexto && <div className="truncate text-xs text-muted-foreground">{f.contexto}</div>}
                    <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted-foreground">{f.trecho.replace(/\n+/g, " · ")}</p>
                  </div>
                  {f.rota && (
                    <Dica texto="Abrir a fonte">
                      <Button asChild variant="ghost" size="icon-sm" className="shrink-0"><Link href={f.rota} aria-label={`Abrir ${f.titulo}`}><ArrowUpRight /></Link></Button>
                    </Dica>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex flex-col gap-2 border-t px-3.5 py-2.5 text-xs text-muted-foreground">
          {turno.cheia && <p className="text-alerta">Esta conversa já mandou 99 fontes, o máximo. Para assunto novo, comece outra conversa.</p>}
          {turno.deFora > 0 && !turno.cheia && <p className="text-alerta">{turno.deFora} {turno.deFora === 1 ? "trecho ficou" : "trechos ficaram"} de fora por tamanho. Use um tamanho maior{procura ? " ou escolha uma categoria" : ""}.</p>}
          <div className="flex flex-wrap items-center gap-2 sem-selecao">
            Tamanho do prompt
            <Segmentado aria-label="Tamanho do prompt" tamanho="sm" valor={conversa.tamanho} aoMudar={aoMudarTamanho} opcoes={OPCOES_TAMANHO} />
            {temTexto && <span className="ml-auto font-mono tabular-nums">{turno.prompt.length.toLocaleString("pt-BR")} caracteres</span>}
          </div>
          {temTexto && (
            <Collapsible>
              <CollapsibleTrigger asChild>
                <Button variant="ghost" size="sm" className="-ml-2 text-muted-foreground"><ChevronDown /> Ver o prompt</Button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <pre data-slot="prompt-pergunta" className="mt-1 max-h-60 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-foreground">{turno.prompt}</pre>
              </CollapsibleContent>
            </Collapsible>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
