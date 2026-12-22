"use client";

// A lista do dia (4.4) com os dados vivos: junta a próxima ação, a rotina, a carga e os lembretes na conta de
// lib/lista-do-dia.ts. `semTopo` e `semDepois` são os blocos que o usuário escondeu: o que estaria neles volta para a
// lista de baixo, para esconder um bloco nunca esconder uma tarefa.

import { useMemo } from "react";
import { useCargaDoDia } from "@/components/carga/CargaDoDia";
import { useRotinaDeHoje } from "@/components/jornada/Ferramenta";
import { useJornada } from "@/components/jornada/pecas";
import { useNexo } from "@/components/Provider";
import { useLembretes } from "@/components/useLembretes";
import { type ListaDoDia, listaDoDia } from "@/lib/lista-do-dia";
import { useProximaAcao } from "./ProximaAcao";

export function useListaDoDia({ semTopo, semDepois }: { semTopo: boolean; semDepois: boolean }) {
  const { dados } = useNexo();
  const { jornada } = useJornada();
  const { hoje, agora: agoraMin, blocos } = useRotinaDeHoje();
  const { agora: acao, pausa } = useProximaAcao();
  const { grupos } = useLembretes();
  const carga = useCargaDoDia();
  const tarefas = dados?.tarefas;
  const agora = semTopo ? null : acao;
  const lista = useMemo((): ListaDoDia => {
    const entrada = { hoje, agoraMin, tarefas: tarefas ?? [], jornada, blocos, carga, grupos, agora, pausaNoTopo: !!pausa && !semTopo };
    const l = listaDoDia(entrada);
    if (!semDepois) return l;
    const doTopo = agora?.tarefaId;
    const fora = grupos.filter((g) => !g.tarefaId || g.tarefaId !== doTopo);
    return { ...l, depois: [], sobrar: fora.filter((g) => g.gravidade !== "info"), deOlho: fora.filter((g) => g.gravidade === "info"), adiantar: [] };
  }, [hoje, agoraMin, tarefas, jornada, blocos, carga, grupos, agora, pausa, semTopo, semDepois]);
  return { ...lista, agora, carga, blocos, grupos };
}
