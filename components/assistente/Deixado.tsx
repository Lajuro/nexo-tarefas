"use client";

// De manhã, o que foi deixado ao fechar o dia anterior com o Copilot (3.37): as tarefas levadas para hoje, na
// ordem, com o que fazer em cada uma. Um clique começa o dia por elas, sem passar pelo Copilot; quem tem
// novidade para contar segue pelo fluxo de sempre, e o prompt leva o que foi deixado como combinado.

import Link from "next/link";
import { ClipboardCopy, MoonStar, Play } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { copiarTexto } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { tituloDoDia } from "@/lib/diario";
import { type FechamentoDoDia, type ItemParaAmanha, textoDaDailyDoCopilot } from "@/lib/fechar-dia";
import type { Tarefa } from "@/lib/tipos";

/** Copia a daily escrita no fechamento. Devolve a função, ou null quando o Copilot não escreveu a daily. */
export function useCopiarDailyDoFechamento(f: FechamentoDoDia | null) {
  const { toast } = useNexo();
  const texto = f ? textoDaDailyDoCopilot(f) : "";
  if (!texto) return null;
  return async () => {
    if (await copiarTexto(texto)) toast("Daily copiada.");
    else toast("Não consegui copiar automaticamente.", "erro");
  };
}

export function DeixadoNoFechamento({
  fechamento, itens, tarefas, aoUsar, ocupado,
}: {
  fechamento: FechamentoDoDia; itens: ItemParaAmanha[]; tarefas: Tarefa[]; aoUsar: () => void; ocupado?: boolean;
}) {
  const copiarDaily = useCopiarDailyDoFechamento(fechamento);
  if (!itens.length && !copiarDaily) return null;
  return (
    <section data-slot="deixado-no-fechamento" className="mb-4 rounded-lg bg-primary/[0.05] px-3.5 py-3 dark:bg-primary/[0.09]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <MoonStar className="size-4 shrink-0 text-primary" aria-hidden />
        <div className="mr-auto min-w-0">
          <h3 className="text-[13px] font-semibold tracking-tight">{itens.length ? "Você deixou para hoje" : "A daily já está escrita"}</h3>
          <p className="text-xs text-muted-foreground">Ao fechar o dia de {tituloDoDia(fechamento.data)}</p>
        </div>
        {copiarDaily && <Button variant="ghost" data-acao="copiar-daily-deixada" onClick={copiarDaily}><ClipboardCopy /> Copiar daily</Button>}
        {itens.length > 0 && <Button variant="outline" data-acao="usar-o-deixado" disabled={ocupado} onClick={aoUsar}><Play /> Começar com este plano</Button>}
      </div>
      {itens.length > 0 && (
        <>
          <ol className="mt-2.5 flex flex-col gap-1.5 text-[13px] leading-snug">
            {itens.map((i, n) => (
              <li key={i.tarefaId} className="flex gap-2">
                <span aria-hidden className="mt-px flex size-5 shrink-0 items-center justify-center rounded-full bg-background text-xs font-semibold tabular-nums">{n + 1}</span>
                <span className="min-w-0">
                  <Link href={`/tarefas/${i.tarefaId}`} className="font-medium underline-offset-4 outline-none hover:underline focus-visible:underline">{tarefas.find((t) => t.id === i.tarefaId)?.titulo}</Link>
                  {i.oQue && <span className="text-muted-foreground">: {i.oQue}</span>}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-2.5 text-xs leading-snug text-muted-foreground">Se algo mudou de ontem para hoje, conte abaixo e leve ao Copilot: ele refaz o plano já contando com o que você deixou.</p>
        </>
      )}
    </section>
  );
}
