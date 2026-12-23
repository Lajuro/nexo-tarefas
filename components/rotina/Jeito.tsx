"use client";

// Os dois jeitos de começar e de fechar o dia (4.5), lado a lado na mesma janela: escolher por conta própria, ou
// contar o que mudou e deixar o Copilot montar. É a mesma escolha nas duas pontas do dia, e o jeito usado fica
// lembrado (preferência `rotina`), então quem sempre faz igual não escolhe de novo.

import { type ReactNode, useId, useRef } from "react";
import { motion } from "motion/react";
import { MousePointerClick, Sparkles } from "lucide-react";
import { mola } from "@/lib/animacoes";
import type { Jeito } from "@/lib/preferencias";
import { cn } from "@/lib/utils";

const ORDEM: Jeito[] = ["eu", "copilot"];
const ICONES: Record<Jeito, ReactNode> = { eu: <MousePointerClick />, copilot: <Sparkles /> };

export function EscolherJeito({
  valor, aoMudar, rotulo, textos, className,
}: {
  valor: Jeito;
  aoMudar: (j: Jeito) => void;
  /** Nome do grupo para quem não vê ("Como começar o dia"). */
  rotulo: string;
  textos: Record<Jeito, { nome: string; explica: string }>;
  className?: string;
}) {
  const id = useId();
  const caixa = useRef<HTMLDivElement>(null);
  return (
    <div ref={caixa} role="radiogroup" aria-label={rotulo} data-slot="jeito" data-valor={valor} className={cn("grid grid-cols-2 gap-1 rounded-xl bg-muted/70 p-1 sem-selecao", className)}
      onKeyDown={(e) => {
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
        e.preventDefault();
        const outro = ORDEM[(ORDEM.indexOf(valor) + 1) % 2];
        aoMudar(outro);
        caixa.current?.querySelector<HTMLElement>(`[data-jeito=${outro}]`)?.focus();
      }}>
      {ORDEM.map((j) => {
        const escolhido = j === valor;
        return (
          <button key={j} type="button" role="radio" aria-checked={escolhido} tabIndex={escolhido ? 0 : -1} data-jeito={j} onClick={() => aoMudar(j)}
            className={cn("group/jeito relative flex items-start gap-2.5 rounded-lg px-3 py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35", !escolhido && "hover:bg-foreground/4")}>
            {/* a pastilha desliza de um jeito para o outro */}
            {escolhido && <motion.span layoutId={`jeito-${id}`} transition={mola} aria-hidden className="absolute inset-0 rounded-lg border border-primary/40 bg-card shadow-xs" />}
            <span aria-hidden className={cn("relative mt-px inline-flex size-6 shrink-0 items-center justify-center rounded-full transition-colors duration-200 [&_svg]:size-3.5",
              escolhido ? "bg-primary-solido text-primary-foreground" : "bg-foreground/8 text-muted-foreground group-hover/jeito:text-foreground")}>
              {ICONES[j]}
            </span>
            <span className="relative min-w-0">
              <span className={cn("block text-[13px] leading-tight font-semibold transition-colors", !escolhido && "text-muted-foreground group-hover/jeito:text-foreground")}>{textos[j].nome}</span>
              <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{textos[j].explica}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Os passos do caminho com o Copilot, em uma linha cada, para ninguém ir ao Assistente sem saber o que vem. */
export function ComoFuncionaComOCopilot({ passos, children }: { passos: readonly { titulo: string; texto: string }[]; children?: ReactNode }) {
  return (
    <div data-slot="com-o-copilot" className="flex flex-col gap-4">
      <ol className="grid gap-2 sm:grid-cols-3">
        {passos.map((p, i) => (
          <li key={p.titulo} className="rounded-lg bg-muted/60 px-3 py-2.5">
            <p className="flex items-center gap-2 text-[13px] font-semibold">
              <span aria-hidden className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/12 text-xs text-primary-texto tabular-nums">{i + 1}</span>
              {p.titulo}
            </p>
            <p className="mt-1 text-xs leading-snug text-muted-foreground">{p.texto}</p>
          </li>
        ))}
      </ol>
      {children}
    </div>
  );
}
