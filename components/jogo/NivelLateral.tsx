"use client";

// O placar sempre à vista, no pé da barra lateral: nível, XP e a meta do dia. Um clique leva às conquistas.

import Link from "next/link";
import { Check, Trophy } from "lucide-react";
import { NumeroAnimado } from "@/components/comum";
import { Anel } from "@/components/ui/graficos";
import { Dica } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useJogo } from "./useJogo";

export function NivelLateral({ recolhida }: { recolhida: boolean }) {
  const { estado } = useJogo();
  if (!estado) return null;
  const { nivel, hoje } = estado;
  const { alvo } = hoje;
  const anel = (
    <Anel parte={alvo.feitos / alvo.total} tamanho={recolhida ? 30 : 34} espessura={3.5} partes={alvo.total <= 6 ? alvo.total : undefined}>
      {/* aberta, o número fica escrito ao lado ("meta 0/3"): sozinho no anel, "0/3" se confundia com os passos do Foco (3.28) */}
      {hoje.bateu ? <Check className="size-3.5 text-sucesso" strokeWidth={3} />
        : recolhida ? <span className="text-[11px] font-semibold tabular-nums">{alvo.feitos}/{alvo.total}</span>
        : <Trophy className="size-3.5 text-muted-foreground" />}
    </Anel>
  );
  const dica = `Meta do dia: ${alvo.feitos} de ${alvo.total} ${alvo.tipo === "focos" ? (alvo.total === 1 ? "foco andou" : "focos andaram") : "avanços"}. Nível ${nivel.n} (${nivel.nome}), ${estado.xp} XP: faltam ${nivel.falta} para o próximo.`;
  if (recolhida)
    return (
      <Dica texto={dica} side="right">
        <Link href="/conquistas" data-slot="nivel-lateral" aria-label="Conquistas"
          className="mx-auto mb-1 flex w-fit rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35">
          {anel}
        </Link>
      </Dica>
    );
  return (
    <Dica texto={dica} side="right">
      <Link href="/conquistas" data-slot="nivel-lateral"
        className="group/nivel @container/nivel mx-2.5 mb-2 flex items-center gap-2.5 rounded-xl border border-sidebar-border bg-background/45 px-3 py-2.5 transition-colors outline-none sem-selecao hover:border-primary/40 hover:bg-sidebar-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/35">
        {anel}
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-xs font-semibold text-foreground">Nível {nivel.n} <span className="font-normal text-muted-foreground">· {nivel.nome}</span></span>
            <span className="hidden shrink-0 text-[11px] text-muted-foreground tabular-nums @[17rem]/nivel:inline"><NumeroAnimado valor={estado.xp} /> XP</span>
          </span>
          <span className="mt-1 flex items-center gap-2">
            <span className="block h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-foreground/10">
              <span className={cn("block h-full rounded-full bg-primary transition-[width] duration-700 ease-out")} style={{ width: `${Math.max(3, nivel.parte * 100)}%` }} />
            </span>
            <span data-slot="meta-lateral" className={cn("shrink-0 text-[11px] tabular-nums", hoje.bateu ? "text-sucesso" : "text-muted-foreground")}>{alvo.tipo === "focos" ? "focos" : "meta"} {alvo.feitos}/{alvo.total}</span>
          </span>
        </span>
      </Link>
    </Dica>
  );
}
