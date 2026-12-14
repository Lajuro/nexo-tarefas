"use client";

// As peças das etapas do fluxo do dia (3.36; separadas na 3.37): a moldura numerada de cada etapa, a escolha
// dentro de uma proposta (passo novo, passo a concluir, mudança de status) e a lista curta de decisões e impedimentos.

import { type ReactNode, useEffect, useRef } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controles";
import { cn } from "@/lib/utils";

export type NumeroDaEtapa = 1 | 2 | 3;

export function Etapa({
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
export function Opcao({ marcado, aoMarcar, desligado, slot, children }: { marcado: boolean; aoMarcar: (v: boolean) => void; desligado?: boolean; slot: string; children: ReactNode }) {
  return (
    <label data-slot={slot} data-marcado={marcado || undefined} className={cn("flex items-start gap-2 text-[13px] leading-snug", desligado && "text-muted-foreground")}>
      <Checkbox checked={marcado} disabled={desligado} onCheckedChange={(v) => aoMarcar(v === true)} className="mt-px" />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

export function ListaCurta({ titulo, itens }: { titulo: string; itens: string[] }) {
  if (!itens.length) return null;
  return (
    <div className="mt-1.5 text-[13px] leading-snug">
      <span className="text-xs font-medium text-muted-foreground">{titulo}</span>
      <ul className="mt-0.5 flex list-disc flex-col gap-0.5 pl-4">{itens.map((x, i) => <li key={i}>{x}</li>)}</ul>
    </div>
  );
}
