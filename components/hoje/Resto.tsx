"use client";

// O resto da tela Hoje (4.4), recolhido numa linha: o que se consulta de vez em quando não ocupa a tela, mas o nome e o
// número ficam à vista. Um clique abre embaixo; abrir outro fecha o primeiro. O que ficou aberto é lembrado.

import Link from "next/link";
import { type ReactNode, useId } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, CircleCheck, type LucideIcon, Wrench } from "lucide-react";
import { MenuContextoTarefa } from "@/components/MenuTarefa";
import { Contador } from "@/components/comum";
import { suave } from "@/lib/animacoes";
import type { FeitoNoDia } from "@/lib/lista-do-dia";
import { usePref } from "@/lib/preferencias";
import { cn } from "@/lib/utils";

export interface ParteDoResto { id: string; nome: string; icone: LucideIcon; contagem: number; conteudo: () => ReactNode }

export function Resto({ partes }: { partes: ParteDoResto[] }) {
  const [guardado, setAberto] = usePref<unknown>("hojeResto", null);
  const base = useId();
  const aberta = partes.find((p) => p.id === guardado);
  if (!partes.length) return null;
  return (
    <div data-slot="resto-do-dia">
      <div role="group" aria-label="O resto do dia, recolhido" className="flex flex-wrap gap-1 rounded-xl border bg-card p-1 elevado">
        {partes.map((p) => {
          const abertaAqui = p === aberta;
          return (
            <button key={p.id} type="button" data-bloco={p.id} aria-expanded={abertaAqui} aria-controls={abertaAqui ? `${base}-${p.id}` : undefined} onClick={() => setAberto(abertaAqui ? null : p.id)}
              className={cn(
                "relative inline-flex h-8 min-w-0 flex-auto items-center justify-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium whitespace-nowrap outline-none transition-colors duration-150 sem-selecao focus-visible:ring-[3px] focus-visible:ring-ring/35",
                abertaAqui ? "text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
              )}>
              {abertaAqui && <motion.span layoutId={`${base}-pilula`} transition={suave} className="absolute inset-0 rounded-lg bg-muted" />}
              <p.icone aria-hidden className="relative size-3.5 shrink-0" />
              <span className="relative">{p.nome}</span>
              {p.contagem > 0 && <Contador n={p.contagem} className={cn("relative", abertaAqui && "bg-card")} />}
              <ChevronDown aria-hidden className={cn("relative size-3 opacity-50 transition-transform duration-200", abertaAqui && "rotate-180")} />
            </button>
          );
        })}
      </div>
      <AnimatePresence initial={false} mode="popLayout">
        {aberta && (
          <motion.div key={aberta.id} id={`${base}-${aberta.id}`} role="region" aria-label={aberta.nome} data-slot="resto-aberto" data-parte={aberta.id}
            initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0, transition: { duration: 0.16 } }} transition={suave} className="-mx-1 overflow-hidden px-1">
            <div className="pt-2.5 pb-1">{aberta.conteudo()}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** O que já saiu hoje, uma linha por tarefa. */
export function FeitoHoje({ itens }: { itens: FeitoNoDia[] }) {
  return (
    <ul data-slot="feito-hoje" className="rounded-xl border bg-card p-1.5 elevado">
      {itens.map((i) => {
        const linha = (
          <>
            {i.tarefa ? <CircleCheck aria-hidden className={cn("size-4 shrink-0", i.concluida ? "text-sucesso" : "text-muted-foreground")} /> : <Wrench aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
            <span className="min-w-0 flex-1 truncate font-medium">{i.titulo}</span>
            <span className={cn("shrink-0 text-xs tabular-nums", i.concluida ? "text-sucesso" : "text-muted-foreground")}>{i.partes.join(", ")}</span>
          </>
        );
        const classe = "flex min-h-8 items-center gap-2.5 rounded-lg px-2 py-1 text-[13px]";
        return (
          <li key={i.chave}>
            {i.tarefa ? (
              <MenuContextoTarefa tarefa={i.tarefa}>
                <Link href={`/tarefas/${i.tarefa.id}`} className={cn(classe, "outline-none transition-colors hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/35")}>{linha}</Link>
              </MenuContextoTarefa>
            ) : <div className={classe}>{linha}</div>}
          </li>
        );
      })}
    </ul>
  );
}
