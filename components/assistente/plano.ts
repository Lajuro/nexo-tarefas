"use client";

// O que a tela Assistente guarda (3.36): o plano de hoje e o que está sendo escrito no "Começar o dia"
// (`nexo:assistente-dia`, cópia de segurança do que ainda não virou registro). Desde a 3.37, também o fechamento
// do dia (o resumo, a daily e o que foi levado para o próximo dia de trabalho) e o pedido de abrir a tela num
// momento do dia, vindo de outra tela.
// Desde a 3.44 o plano e o fechamento são DADO (assistente.json): valem em qualquer PC e um agente de IA pode
// gravá-los. A preferência do navegador (`planoDoDia`, `fechamentoDoDia`) continua sendo gravada, como espelho:
// vale o mais novo dos dois (lib/guardado.ts). O foco de cada tarefa sempre foi dado (`tarefa.focoEm`).

import { useCallback, useMemo, useRef, useState } from "react";
import { useNexo } from "@/components/Provider";
import { useHoje } from "@/components/useHoje";
import { type MomentoDoDia, type PlanoDoDia, normalizarPlanoDoDia, planoDoDiaVale } from "@/lib/dia";
import { type FechamentoDoDia, normalizarFechamentoDoDia } from "@/lib/fechar-dia";
import { carimboValido, comGuardado, guardadoDe, maisNovo } from "@/lib/guardado";
import { usePref } from "@/lib/preferencias";
import type { TipoDoAssistente } from "@/lib/tipos";
import { type DiaPendente, gravarDiaPendente, lerDiaPendente } from "@/lib/rascunhos";

/**
 * Um valor que o Assistente guarda na pasta de dados (assistente.json) com espelho na preferência deste navegador.
 * Lê o mais novo dos dois; guardar grava os dois (a preferência na hora, a pasta pela gravação normal das coleções).
 * `ler` é o normalizador do tipo e `carimbo` diz quando o valor foi feito.
 */
export function useGuardado<T extends object>(tipo: TipoDoAssistente, preferencia: string, ler: (v: unknown) => T | null, carimbo: (v: T) => string) {
  const { dados, dadosAtuais, salvarAssistente } = useNexo();
  const [bruto, definir] = usePref<unknown>(preferencia, null);
  const items = dados?.assistente?.items;
  const [valor, por] = useMemo(() => {
    const doNavegador = ler(bruto);
    const naPasta = guardadoDe(items, tipo);
    const quando = doNavegador ? carimbo(doNavegador) : "";
    const vale = maisNovo(naPasta, ler, doNavegador, quando);
    // quem fez: o agente que assinou o item da pasta, se é o da pasta que está valendo
    const daPasta = !!vale && !!naPasta?.valor && !(doNavegador && carimboValido(quando) > naPasta.em);
    return [vale, daPasta ? naPasta!.por : ""] as const;
  }, [items, bruto, tipo, ler, carimbo]);
  const guardar = useCallback(
    (v: T | null) => {
      definir(v);
      const d = dadosAtuais();
      // nada na pasta e nada para guardar: não há o que gravar
      if (!d || (v === null && !guardadoDe(d.assistente?.items, tipo)?.valor)) return;
      if ((d.assistente?.rev ?? 0) < 0) return; // assistente.json ilegível: fica só o espelho deste navegador
      void salvarAssistente((its) => comGuardado(its, tipo, v));
    },
    [definir, dadosAtuais, salvarAssistente, tipo],
  );
  return [valor, guardar, por] as const;
}

const carimboDoPlano = (p: PlanoDoDia) => p.refeitoEm || p.feitoEm;
const carimboDoFechamento = (f: FechamentoDoDia) => f.feitoEm;

/** O plano de hoje (da pasta de dados ou deste navegador, o mais novo). No dia seguinte deixa de valer sozinho. */
export function usePlanoDoDia() {
  const [plano, guardar, por] = useGuardado<PlanoDoDia>("plano", "planoDoDia", normalizarPlanoDoDia, carimboDoPlano);
  const hoje = useHoje();
  /** `por`: o nome do agente de IA que guardou este plano ("" = foi a tela). */
  return { plano: planoDoDiaVale(plano, hoje) ? plano : null, guardar, por };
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

/** O último fechamento do dia guardado (de hoje ou de um dia anterior: quem usa confere a data). */
export function useFechamentoDoDia() {
  const [fechamento, guardar, por] = useGuardado<FechamentoDoDia>("fechamento", "fechamentoDoDia", normalizarFechamentoDoDia, carimboDoFechamento);
  return { fechamento, guardar, por };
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
