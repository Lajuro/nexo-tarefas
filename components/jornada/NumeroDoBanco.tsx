"use client";

import type { ReactNode } from "react";
import { motion } from "motion/react";
import { itemLista } from "@/lib/animacoes";
import { cn } from "@/lib/utils";

/** Um número do topo do banco de horas. `acao` fica no lugar do ícone, à direita. */
export function NumeroDoBanco({ rotulo, valor, detalhe, tom, icone, slot, acao }: { rotulo: string; valor: string; detalhe: string; tom: string; icone: ReactNode; slot: string; acao?: ReactNode }) {
  return (
    <motion.div variants={itemLista} className="relative rounded-xl border bg-card px-4 py-3.5 elevado">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="truncate">{rotulo}</span>
        {!acao && <span aria-hidden className="[&_svg]:size-3.5">{icone}</span>}
      </div>
      {acao && <div className="absolute top-2.5 right-3">{acao}</div>}
      <p data-slot={slot} className={cn("mt-1.5 text-[28px] leading-none numero-grande", tom)}>{valor}</p>
      <p className="mt-1.5 truncate text-xs text-muted-foreground">{detalhe}</p>
    </motion.div>
  );
}
