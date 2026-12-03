"use client";

// Peças pequenas da conversa com o Copilot (3.33): o selo de uma fonte (F2), a fonte citada, o selo da confiança,
// o avatar do Copilot e os pontinhos de quem espera. A tela está em components/perguntar/TelaPerguntar.tsx.

import Link from "next/link";
import {
  BookText, Clapperboard, Link2, ListTodo, type LucideIcon, MessageSquareText, NotebookPen, ShieldAlert, ShieldCheck, ShieldHalf, Sparkles, User,
} from "lucide-react";
import { Dica } from "@/components/ui/popover";
import type { FonteCitada, TipoFonte } from "@/lib/perguntar";
import { CONFIANCAS, type ConfiancaDaResposta, dataCurta } from "@/lib/tipos";
import { cn } from "@/lib/utils";

export const ICONE_DA_FONTE: Record<TipoFonte, LucideIcon> = {
  registro: MessageSquareText, tarefa: ListTodo, pagina: BookText, nota: NotebookPen, link: Link2, pessoa: User, video: Clapperboard,
};

export const NOME_DO_TIPO: Record<TipoFonte, string> = {
  registro: "Registro", tarefa: "Tarefa", pagina: "Página", nota: "Folha", link: "Link", pessoa: "Pessoa", video: "Vídeo",
};

/** O rótulo de uma fonte ("F2"), no tamanho de um contador. */
export function SeloDaFonte({ rotulo, className }: { rotulo: string; className?: string }) {
  return (
    <span className={cn("inline-flex h-5 min-w-7 shrink-0 items-center justify-center rounded-md bg-primary/12 px-1 text-xs font-semibold tabular-nums text-primary-texto sem-selecao", className)}>
      {rotulo || "fora"}
    </span>
  );
}

/** Uma fonte citada pela resposta: leva até ela. Acende quando a citação dela está sob o mouse. */
export function FonteCitadaChip({ f, realcada, aoRealcar }: { f: FonteCitada; realcada?: boolean; aoRealcar?: (rotulo: string | null) => void }) {
  const Icone = ICONE_DA_FONTE[f.tipo] ?? MessageSquareText;
  const miolo = (
    <>
      <SeloDaFonte rotulo={f.rotulo} />
      <Icone className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate">{f.titulo}</span>
      {f.data && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{dataCurta(f.data)}</span>}
    </>
  );
  const classe = cn(
    "flex max-w-full min-w-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-[13px] transition-[background-color,border-color,box-shadow] duration-150",
    realcada ? "border-primary/40 bg-primary/8 shadow-[0_0_0_3px] shadow-primary/10" : "bg-card",
  );
  const eventos = { onMouseEnter: () => aoRealcar?.(f.rotulo), onMouseLeave: () => aoRealcar?.(null), onFocus: () => aoRealcar?.(f.rotulo), onBlur: () => aoRealcar?.(null) };
  return f.rota ? (
    <Dica texto={f.contexto ? `${NOME_DO_TIPO[f.tipo]}: ${f.contexto}` : `Abrir ${NOME_DO_TIPO[f.tipo].toLowerCase()}`}>
      <Link href={f.rota} data-slot="citada" data-rotulo={f.rotulo} className={cn(classe, "outline-none hover:border-ring/40 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40")} {...eventos}>
        {miolo}
      </Link>
    </Dica>
  ) : (
    <span data-slot="citada" data-rotulo={f.rotulo} className={cn(classe, "text-muted-foreground")} {...eventos}>
      {miolo}
      <span className="shrink-0 text-xs">(não existe mais)</span>
    </span>
  );
}

const VISUAL_DA_CONFIANCA: Record<ConfiancaDaResposta, { icone: LucideIcon; classe: string; dica: string }> = {
  alta: { icone: ShieldCheck, classe: "bg-muted text-foreground", dica: "As fontes respondem com clareza." },
  media: { icone: ShieldHalf, classe: "bg-muted text-foreground", dica: "As fontes respondem só em parte. Confira o que faltou." },
  baixa: { icone: ShieldAlert, classe: "bg-alerta/12 text-alerta", dica: "As fontes quase não respondem. Confira antes de usar." },
};

/** Quanto o Copilot confia na resposta. Cada nível tem a sua silhueta; só "baixa" pede atenção pela cor. */
export function SeloConfianca({ confianca }: { confianca: ConfiancaDaResposta }) {
  const v = VISUAL_DA_CONFIANCA[confianca];
  const nome = CONFIANCAS.find((c) => c.id === confianca)?.nome ?? confianca;
  return (
    <Dica texto={v.dica}>
      <span data-slot="confianca" data-confianca={confianca} className={cn("inline-flex h-5 items-center gap-1 rounded-md px-1.5 text-xs font-medium sem-selecao", v.classe)}>
        <v.icone className="size-3" />
        {nome}
      </span>
    </Dica>
  );
}

/** O Copilot, numa bolinha com a cor de destaque. `vivo` faz a bolinha respirar (esperando a resposta). */
export function AvatarCopilot({ vivo, className }: { vivo?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cn("relative inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-solido text-primary-foreground shadow-sm", className)}>
      {vivo && <span className="absolute inset-0 animate-ping rounded-full bg-primary/40 [animation-duration:2s]" />}
      <Sparkles className="relative size-3.5" />
    </span>
  );
}

/** Três pontinhos que sobem e descem: alguém está escrevendo. */
export function PontosEsperando({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("nexo-pontos inline-flex items-end gap-0.5", className)}>
      <span className="size-1 rounded-full bg-current" />
      <span className="size-1 rounded-full bg-current" />
      <span className="size-1 rounded-full bg-current" />
    </span>
  );
}
