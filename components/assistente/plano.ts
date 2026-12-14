"use client";

// O que a tela Assistente guarda no navegador (3.36): o plano de hoje (preferência `planoDoDia`) e o que está
// sendo escrito no "Começar o dia" (`nexo:assistente-dia`, cópia de segurança do que ainda não virou registro).
// O foco de cada tarefa é dado e está em `tarefa.focoEm`; perder o plano perde só o texto dele.

import { useCallback, useMemo, useRef, useState } from "react";
import { useHoje } from "@/components/useHoje";
import { type PlanoDoDia, normalizarPlanoDoDia, planoDoDiaVale } from "@/lib/dia";
import { usePref } from "@/lib/preferencias";
import { type DiaPendente, gravarDiaPendente, lerDiaPendente } from "@/lib/rascunhos";

/** O plano de hoje guardado neste navegador. No dia seguinte deixa de valer sozinho. */
export function usePlanoDoDia() {
  const [bruto, definir] = usePref<unknown>("planoDoDia", null);
  const hoje = useHoje();
  const plano = useMemo(() => normalizarPlanoDoDia(bruto), [bruto]);
  const guardar = useCallback((p: PlanoDoDia | null) => definir(p), [definir]);
  return { plano: planoDoDiaVale(plano, hoje) ? plano : null, guardar };
}

/**
 * O que o usuário escreveu no "Começar o dia", guardado a cada mudança. Já nasce com o que estava guardado
 * (a tela só é desenhada no navegador, depois de os dados chegarem). `falhou` avisa que o navegador não deixou gravar.
 */
export function useRascunhoDoDia() {
  const [rascunho, setRascunho] = useState<DiaPendente>(lerDiaPendente);
  const [falhou, setFalhou] = useState(false);
  const ref = useRef(rascunho);
  const mudar = useCallback((fn: (r: DiaPendente) => DiaPendente) => {
    const novo = fn(ref.current);
    ref.current = novo;
    setRascunho(novo);
    setFalhou(!gravarDiaPendente(novo));
  }, []);
  return { rascunho, mudar, falhou };
}

/** Quantas tarefas têm algo escrito que ainda não virou registro (mais um, se há "outras coisas"). */
export const quantasPendentes = (r: DiaPendente) => Object.values(r.textos).filter((t) => t.trim()).length + (r.outras.trim() ? 1 : 0);
