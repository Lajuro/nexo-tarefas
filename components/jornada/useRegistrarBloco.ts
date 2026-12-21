"use client";

// O bloco cumprido da rotina vira um registro da tarefa dele (3.46): a mesma ação no formulário do bloco
// e no aviso que aparece ao marcar o bloco como cumprido.

import { useCallback } from "react";
import { useNexo } from "@/components/Provider";
import { blocoRegistrado, comRegistroDoBloco } from "@/lib/acoes";
import { comBloco } from "@/lib/jornada";
import { type BlocoDaJornada, novoId } from "@/lib/tipos";
import { useJornada } from "./pecas";

export function useRegistrarBloco(data: string) {
  const { dados, atualizarTarefa, toast } = useNexo();
  const { salvarDia } = useJornada();

  /** A tarefa do bloco, se ele é de tarefa e ela existe. */
  const tarefaDoBloco = useCallback(
    (b: BlocoDaJornada) => (b.tipo === "tarefa" && b.tarefaId ? (dados?.tarefas ?? []).find((t) => t.id === b.tarefaId) ?? null : null),
    [dados?.tarefas],
  );
  const jaRegistrado = useCallback((b: BlocoDaJornada) => blocoRegistrado(b, tarefaDoBloco(b)), [tarefaDoBloco]);

  /**
   * Cria o registro na tarefa e, só depois, guarda no bloco o id dele (e marca o bloco como cumprido).
   * Se a segunda gravação falhar, o registro existe e o bloco só não aponta para ele: nada se perde.
   */
  const registrar = useCallback(
    async (b: BlocoDaJornada): Promise<boolean> => {
      const tarefa = tarefaDoBloco(b);
      if (!tarefa) {
        toast("A tarefa deste bloco não existe mais.", "erro");
        return false;
      }
      if (blocoRegistrado(b, tarefa)) {
        toast("Este bloco já está na linha do tempo da tarefa.", "info");
        return false;
      }
      const registroId = novoId("r");
      if (!(await atualizarTarefa(tarefa.id, (t) => comRegistroDoBloco(t, b, data, registroId)))) return false;
      await salvarDia(data, (d, c) => comBloco(d, c, { ...b, feito: true, registroId }));
      toast(`O bloco virou um registro em “${tarefa.titulo}”.`);
      return true;
    },
    [atualizarTarefa, data, salvarDia, tarefaDoBloco, toast],
  );

  return { registrar, jaRegistrado, tarefaDoBloco };
}
