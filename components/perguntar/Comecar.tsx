"use client";

// O começo de uma conversa nova (3.33): como funciona em três passos, as tarefas mais à mão para escolher (as
// escolhidas, fixadas, foco de hoje e as abertas por último) e perguntas para começar.

import { useMemo } from "react";
import { motion } from "motion/react";
import { ArrowRight, Check, ClipboardPaste, Copy, MessageSquarePlus } from "lucide-react";
import { CatTag, IconeStatus } from "@/components/comum";
import { sugestoesParaComecar } from "@/lib/conversa";
import { useRecentes } from "@/lib/moldura";
import { type Categoria, type Conversa, MAX_TAREFAS_DA_CONVERSA, STATUS_ABERTOS, type Tarefa, hojeISO } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { AvatarCopilot } from "./pecas";

const PASSOS = [
  { icone: MessageSquarePlus, titulo: "Pergunte aqui", texto: "O Nexo junta as fontes e monta o prompt." },
  { icone: Copy, titulo: "Cole no Copilot", texto: "Ele responde só com o que recebeu, em JSON." },
  { icone: ClipboardPaste, titulo: "Traga a resposta", texto: "Com as fontes ligadas, para guardar na tarefa." },
];

export function ComecarConversa({ c, tarefas, categorias, aoAlternarTarefa, aoSugestao }: {
  c: Conversa; tarefas: Tarefa[]; categorias: Categoria[]; aoAlternarTarefa: (id: string) => void; aoSugestao: (texto: string) => void;
}) {
  const recentes = useRecentes();
  const hoje = hojeISO();
  const sugeridas = useMemo(() => {
    const abertas = tarefas.filter((t) => STATUS_ABERTOS.includes(t.status));
    const porId = new Map(tarefas.map((t) => [t.id, t]));
    const ordem: Tarefa[] = [];
    const por = (t: Tarefa | undefined) => { if (t && !ordem.includes(t)) ordem.push(t); };
    c.tarefaIds.forEach((id) => por(porId.get(id)));
    abertas.filter((t) => t.focoEm === hoje).forEach(por);
    abertas.filter((t) => t.fixada).forEach(por);
    recentes.forEach((id) => { const t = porId.get(id); if (t && STATUS_ABERTOS.includes(t.status)) por(t); });
    [...abertas].sort((a, b) => b.atualizadaEm.localeCompare(a.atualizadaEm)).forEach(por);
    return ordem.slice(0, Math.max(6, c.tarefaIds.length));
  }, [tarefas, c.tarefaIds, recentes, hoje]);
  const catPorId = useMemo(() => new Map(categorias.map((x) => [x.id, x])), [categorias]);
  const sugestoes = sugestoesParaComecar(c.tarefaIds.length);
  const cheio = c.tarefaIds.length >= MAX_TAREFAS_DA_CONVERSA;

  return (
    <div data-slot="comecar-conversa" className="relative isolate flex flex-col items-center px-2 pt-3 pb-2 text-center">
      {/* o brilho atrás: duas manchas na cor de destaque que flutuam devagar */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-72 overflow-hidden">
        <div className="nexo-orbe absolute top-4 left-1/2 size-64 -translate-x-[70%] rounded-full bg-primary/20 blur-3xl" />
        <div className="nexo-orbe-2 absolute top-10 left-1/2 size-56 -translate-x-[10%] rounded-full bg-primary/12 blur-3xl" />
      </div>
      <motion.div initial={{ scale: 0.6, opacity: 0, rotate: -20 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 18 }}>
        <AvatarCopilot className="size-12 shadow-lg ring-8 ring-primary/10 [&_svg]:size-5" />
      </motion.div>
      <motion.h2 initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08, duration: 0.3 }}
        className="mt-3 text-[22px] leading-tight font-semibold tracking-[-0.02em]">
        Converse com o Copilot sobre o seu trabalho
      </motion.h2>
      <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.14, duration: 0.3 }}
        className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
        Escolha as tarefas e pergunte. O Nexo manda os trechos que têm a ver, o Copilot responde só com eles e a resposta volta para cá, pronta para ir para a linha do tempo.
      </motion.p>

      <motion.ol initial="escondido" animate="visivel" variants={{ visivel: { transition: { staggerChildren: 0.08, delayChildren: 0.2 } } }}
        className="mt-5 flex w-full max-w-2xl flex-col items-stretch gap-2 sm:flex-row sm:items-start">
        {PASSOS.map((p, i) => (
          <motion.li key={p.titulo} variants={{ escondido: { opacity: 0, y: 10 }, visivel: { opacity: 1, y: 0 } }} className="flex flex-1 items-start gap-2 text-left">
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary-texto"><p.icone className="size-4" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold">{i + 1}. {p.titulo}</span>
              <span className="block text-xs leading-snug text-muted-foreground">{p.texto}</span>
            </span>
            {i < PASSOS.length - 1 && <ArrowRight className="mt-2 hidden size-3.5 shrink-0 text-muted-foreground/80 sm:block" />}
          </motion.li>
        ))}
      </motion.ol>

      {sugeridas.length > 0 && (
        <section className="mt-6 w-full max-w-2xl text-left">
          <h3 className="mb-2 text-xs font-medium text-muted-foreground sem-selecao">
            Sobre qual tarefa? <span className="font-normal">Escolha uma ou mais, ou pergunte sobre tudo.</span>
          </h3>
          <motion.ul initial="escondido" animate="visivel" variants={{ visivel: { transition: { staggerChildren: 0.035, delayChildren: 0.3 } } }}
            className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {sugeridas.map((t) => {
              const marcada = c.tarefaIds.includes(t.id);
              return (
                <motion.li key={t.id} variants={{ escondido: { opacity: 0, y: 8 }, visivel: { opacity: 1, y: 0 } }}>
                  <button type="button" data-slot="tarefa-sugerida" data-id={t.id} aria-pressed={marcada} disabled={!marcada && cheio}
                    onClick={() => aoAlternarTarefa(t.id)}
                    className={cn(
                      "group/t relative flex h-full w-full flex-col gap-1.5 rounded-xl border bg-card px-3 py-2.5 text-left elevado outline-none transition-[border-color,box-shadow,background-color,transform] duration-200 hover:-translate-y-px hover:border-ring/40 hover:elevado-alto focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:opacity-50",
                      marcada && "border-primary/50 bg-primary/6 shadow-[0_0_0_3px] shadow-primary/12",
                    )}>
                    <span className="flex items-start gap-1.5 pr-5">
                      <IconeStatus status={t.status} className="mt-0.5" />
                      <span className="line-clamp-2 text-[13px] leading-snug font-medium">{t.titulo}</span>
                    </span>
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      <CatTag cat={t.categoriaId ? catPorId.get(t.categoriaId) : null} />
                      <span className="ml-auto shrink-0 tabular-nums">{t.registros.length} {t.registros.length === 1 ? "registro" : "registros"}</span>
                    </span>
                    <span className={cn(
                      "absolute top-2 right-2 inline-flex size-4 items-center justify-center rounded-full border transition-all duration-200",
                      marcada ? "scale-100 border-primary-solido bg-primary-solido text-primary-foreground" : "scale-90 border-input bg-card opacity-0 group-hover/t:opacity-100 group-focus-visible/t:opacity-100",
                    )}>
                      {marcada && <Check className="size-2.5" strokeWidth={3} />}
                    </span>
                  </button>
                </motion.li>
              );
            })}
          </motion.ul>
        </section>
      )}

      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.45 }} className="mt-5 flex w-full max-w-2xl flex-wrap justify-center gap-1.5">
        {sugestoes.map((s) => (
          <button key={s} type="button" data-slot="sugestao" onClick={() => aoSugestao(s)}
            className="inline-flex h-7 items-center rounded-full border bg-card px-3 text-xs text-muted-foreground shadow-xs outline-none transition-colors hover:border-ring/40 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40">
            {s.endsWith(" ") ? `${s.trim()}...` : s}
          </button>
        ))}
      </motion.div>
    </div>
  );
}
