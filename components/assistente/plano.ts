"use client";

// O que a tela Assistente guarda no navegador (3.36): o plano de hoje (preferência `planoDoDia`) e o que está
// sendo escrito no "Começar o dia" (`nexo:assistente-dia`, cópia de segurança do que ainda não virou registro).
// O foco de cada tarefa é dado e está em `tarefa.focoEm`; perder o plano perde só o texto dele.
// Desde a 3.37, também o fechamento do dia (preferência `fechamentoDoDia`: o resumo, a daily e o que foi levado
// para o próximo dia de trabalho) e o pedido de abrir a tela num momento do dia, vindo de outra tela.

import { useCallback, useMemo, useRef, useState } from "react";
import { useHoje } from "@/components/useHoje";
import { type MomentoDoDia, type PlanoDoDia, normalizarPlanoDoDia, planoDoDiaVale } from "@/lib/dia";
import { type FechamentoDoDia, normalizarFechamentoDoDia } from "@/lib/fechar-dia";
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

/** O último fechamento do dia guardado neste navegador (de hoje ou de um dia anterior: quem usa confere a data). */
export function useFechamentoDoDia() {
  const [bruto, definir] = usePref<unknown>("fechamentoDoDia", null);
  const fechamento = useMemo(() => normalizarFechamentoDoDia(bruto), [bruto]);
  const guardar = useCallback((f: FechamentoDoDia | null) => definir(f), [definir]);
  return { fechamento, guardar };
}

// ---------- abrir o Assistente num momento do dia, a partir de outra tela ----------

export interface PedidoDeMomento {
  momento: MomentoDoDia;
  /** A tarefa de que o usuário quer contar: entra na lista, na frente, com o campo pronto para escrever. */
  tarefaId?: string;
  /** Já há o que contar (escrito no campo rápido): vai direto ao Copilot. */
  direto?: boolean;
}

const EVENTO_DO_MOMENTO = "nexo:momento-do-dia";
let pedidoPendente: PedidoDeMomento | null = null;

/** Pede à tela Assistente para abrir num momento do dia ("fechar o dia" pela paleta, pelo ritual). Quem chama navega para /assistente. */
export function pedirMomentoDoDia(p: PedidoDeMomento) {
  pedidoPendente = p;
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENTO_DO_MOMENTO));
}

/** O pedido que estava esperando a tela abrir (e ele deixa de esperar). */
export function tomarPedidoDeMomento(): PedidoDeMomento | null {
  const p = pedidoPendente;
  pedidoPendente = null;
  return p;
}

/** Com a tela já aberta, chama `aoPedir` a cada pedido novo. Devolve como parar de ouvir. */
export function ouvirPedidoDeMomento(aoPedir: (p: PedidoDeMomento) => void): () => void {
  const ouvir = () => {
    const p = tomarPedidoDeMomento();
    if (p) aoPedir(p);
  };
  window.addEventListener(EVENTO_DO_MOMENTO, ouvir);
  return () => window.removeEventListener(EVENTO_DO_MOMENTO, ouvir);
}
