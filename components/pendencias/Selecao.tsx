"use client";

// Escolher vários passos em Pendências (4.5) para decidir de uma vez: a linha vira de marcar (nada nela conclui nem
// edita), o cabeçalho escolhe o grupo inteiro, e a barra embaixo diz quantos são e o que dá para fazer com eles.
// A decisão é a mesma do Começar o dia (components/atrasados/DecidirEmLote.tsx), com um desfazer só.

import { useCallback, useMemo, useState } from "react";
import { motion } from "motion/react";
import { X } from "lucide-react";
import { AcoesEmLote } from "@/components/atrasados/DecidirEmLote";
import { Destaque, PontoCor } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controles";
import { Dica } from "@/components/ui/popover";
import { itemRemovivel } from "@/lib/animacoes";
import { plural } from "@/lib/assistente";
import { dataRelativa } from "@/lib/lembretes";
import { type Categoria, dataComRelativo } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { type Agrupamento, type Pendencia, alvoDe, chaveDaPendencia, estaAtrasado } from "./agrupar";

export interface SelecaoDePendencias {
  tem: (p: Pendencia) => boolean;
  alternar: (itens: readonly Pendencia[], marcar: boolean) => void;
  limpar: () => void;
}

/** O que está escolhido. Guarda chaves, não passos: o que sai da lista (concluído, filtrado) deixa de contar sozinho. */
export function useSelecaoDePendencias(): SelecaoDePendencias {
  const [chaves, setChaves] = useState<ReadonlySet<string>>(() => new Set());
  const alternar = useCallback((itens: readonly Pendencia[], marcar: boolean) => setChaves((s) => {
    const n = new Set(s);
    for (const p of itens) if (marcar) n.add(chaveDaPendencia(p)); else n.delete(chaveDaPendencia(p));
    return n;
  }), []);
  const limpar = useCallback(() => setChaves(new Set()), []);
  return useMemo(() => ({ tem: (p) => chaves.has(chaveDaPendencia(p)), alternar, limpar }), [chaves, alternar, limpar]);
}

/** A linha com a seleção ligada: a linha inteira marca, e o que nela se edita fica só para ler. */
export function LinhaDeEscolher({ p, cat, modo, termo, marcada, aoAlternar }: { p: Pendencia; cat?: Categoria; modo: Agrupamento; termo: string; marcada: boolean; aoAlternar: (v: boolean) => void }) {
  const { passo, registro, tarefa } = p;
  return (
    <motion.li {...itemRemovivel} data-slot="pendencia" data-passo={passo.id} data-escolhida={marcada || undefined} className="overflow-hidden">
      <label className={cn("flex cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 transition-colors duration-150 sem-selecao hover:bg-accent/50", marcada && "bg-primary/[0.07] hover:bg-primary/[0.1] dark:bg-primary/[0.14]")}>
        <Checkbox checked={marcada} onCheckedChange={(v) => aoAlternar(v === true)} aria-label={`Selecionar o passo: ${passo.texto}`} data-slot="escolher-pendencia" className="mt-0.5" />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] leading-snug [overflow-wrap:anywhere]"><Destaque texto={passo.texto} termo={termo} /></span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            {modo !== "tarefa" && <span className="inline-flex min-w-0 items-center gap-1.5"><PontoCor cor={cat?.cor} className="size-1.5" /> <span className="truncate">{tarefa.titulo}</span></span>}
            <span>{passo.responsavel?.trim() && !p.meu ? `com ${passo.responsavel} · ` : ""}aberto {dataRelativa(registro.data)}</span>
          </span>
        </span>
        <span className={cn("shrink-0 text-xs tabular-nums", passo.prazo && estaAtrasado(passo) ? "text-destructive" : "text-muted-foreground")}>{passo.prazo ? dataComRelativo(passo.prazo, { prazo: true, ate: Infinity }) : "Sem prazo"}</span>
      </label>
    </motion.li>
  );
}

export function BarraDaSelecao({ visiveis, selecao, sair }: { visiveis: readonly Pendencia[]; selecao: SelecaoDePendencias; sair: () => void }) {
  const escolhidas = visiveis.filter((p) => selecao.tem(p));
  const itens = escolhidas.map(alvoDe);
  return (
    // entra por CSS e sai na hora: com a saída do motion, numa máquina lenta, sair antes de ela acabar de entrar a deixava presa na tela (4.6)
    <div data-slot="barra-da-selecao" className="animate-in fade-in-0 slide-in-from-bottom-4 duration-200 pointer-events-none sticky bottom-4 z-30 mt-4 flex justify-center">
      <div role="toolbar" aria-label="Ações para os passos selecionados" className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-xl border bg-popover px-2 py-1.5 text-[13px] shadow-lg">
        <span data-slot="contagem-lote" data-n={escolhidas.length} role="status" className="px-2 font-medium tabular-nums sem-selecao">{escolhidas.length ? plural(escolhidas.length, "passo", "passos") : "Escolha os passos"}</span>
        {escolhidas.length < visiveis.length && (
          <Button variant="ghost" size="sm" data-acao="selecionar-todos" className="text-muted-foreground" onClick={() => selecao.alternar(visiveis, true)}>Todos os {visiveis.length}</Button>
        )}
        {escolhidas.length > 0 && (
          <>
            <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />
            <AcoesEmLote itens={itens} emBarra aoDecidir={selecao.limpar} />
          </>
        )}
        <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />
        <Dica texto="Sair da seleção" atalho="Esc">
          <Button variant="ghost" size="icon-sm" aria-label="Sair da seleção" onClick={sair}><X /></Button>
        </Dica>
      </div>
    </div>
  );
}
