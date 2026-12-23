"use client";

// O lote de atrasados de hoje (4.5): quais são os cinco, guardados na preferência `atrasadosDoDia` para continuarem
// os mesmos ao abrir a janela de novo. A regra é de lib/atrasados.ts.

import { useCallback, useEffect, useMemo, useState } from "react";
import { type LoteDoDia, comMaisNoLote, contarAtrasados, loteDoDia, normalizarLote } from "@/lib/atrasados";
import { usePref } from "@/lib/preferencias";
import type { Tarefa } from "@/lib/tipos";

/** `vendo`: a lista está na tela. Só o que apareceu conta como visto (e descansa se ficar sem decisão). */
export function useLoteDeHoje(tarefas: Tarefa[], hoje: string, vendo: boolean) {
  const [bruto, guardar] = usePref<unknown>("atrasadosDoDia", null);
  // escolhido uma vez, ao abrir: nada troca de lugar enquanto a pessoa decide
  const [lote, setLote] = useState<LoteDoDia>(() => loteDoDia(normalizarLote(bruto), tarefas, hoje));
  useEffect(() => {
    if (vendo && lote.itens.length) guardar(lote);
  }, [vendo, lote, guardar]);
  const mais = useCallback(() => setLote((l) => comMaisNoLote(l, tarefas, hoje)), [tarefas, hoje]);
  const contagem = useMemo(() => contarAtrasados(lote, tarefas, hoje), [lote, tarefas, hoje]);
  return { lote, contagem, mais };
}
