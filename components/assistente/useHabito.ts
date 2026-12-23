"use client";

// Manter o hábito (3.38), a ponte entre a conta (lib/habito.ts, lib/dia.ts, lib/revisao-semana.ts) e os dados:
// marcar o dia como começado ou fechado (dado, no dia da jornada), o indicador "em dia", as sequências e a
// última revisão da semana (desde a 3.44 é dado, em assistente.json, com espelho na preferência `revisaoDaSemana`).

import { useCallback, useMemo } from "react";
import { useJornada } from "@/components/jornada/pecas";
import { useGuardado, usePlanoDoDia } from "@/components/assistente/plano";
import { useNexo } from "@/components/Provider";
import { useHoje } from "@/components/useHoje";
import { useLembretes } from "@/components/useLembretes";
import { emDia } from "@/lib/dia";
import { type MarcaDoDia, comDiaMarcado, habitoDosDias } from "@/lib/habito";
import { lerJornada } from "@/lib/jornada";
import { type RevisaoDaSemana, diasDesdeARevisao, normalizarRevisaoDaSemana, revisaoVale } from "@/lib/revisao-semana";
import { hojeISO } from "@/lib/tipos";

/**
 * Marca hoje como dia começado ("planejou") ou fechado ("fechou"). Quem chama é quem começa ou fecha o dia, com
 * ou sem o Copilot. É uma gravação comum na jornada; com o arquivo ilegível, não tenta. Dia já começado não é
 * gravado de novo (vale a primeira hora); fechar de novo guarda a hora mais recente.
 */
export function useMarcarDia() {
  const { dadosAtuais } = useNexo();
  const { salvarDia } = useJornada();
  return useCallback(
    (qual: MarcaDoDia) => {
      const d = dadosAtuais();
      if (!d || (d.jornada?.rev ?? 0) < 0) return;
      const hoje = hojeISO();
      if (qual === "planejou" && lerJornada(d.jornada).dias.get(hoje)?.planejouEm) return;
      void salvarDia(hoje, (dia) => comDiaMarcado(dia, qual));
    },
    [dadosAtuais, salvarDia],
  );
}

/**
 * O dia de hoje já foi começado, por qualquer jeito (4.5): há um plano de hoje, ou a pessoa foi até o fim do
 * "Começar o dia" sem escolher foco. É o que faz o mesmo botão virar "Rever o plano" em todas as telas.
 */
export function useDiaComecado() {
  const { plano } = usePlanoDoDia();
  const { jornada } = useJornada();
  const hoje = useHoje();
  return !!plano || !!jornada.dias.get(hoje)?.planejouEm;
}

/** Quantas tarefas abertas estão em dia: as que o Assistente não tem por que perguntar. */
export function useEmDia() {
  const { dados } = useNexo();
  const hoje = useHoje();
  const { lembretes } = useLembretes();
  return useMemo(() => emDia(dados?.tarefas ?? [], lembretes, hoje), [dados?.tarefas, lembretes, hoje]);
}

/** Os últimos dias (começou, fechou) e as sequências. */
export function useHabito() {
  const { jornada } = useJornada();
  const hoje = useHoje();
  return useMemo(() => habitoDosDias(jornada, hoje), [jornada, hoje]);
}

const carimboDaRevisao = (r: RevisaoDaSemana) => r.feitaEm;

/** A última revisão da semana guardada, da pasta de dados ou deste navegador (só enquanto vale), e há quantos dias foi. */
export function useRevisaoDaSemana() {
  const [lida, guardar, por] = useGuardado<RevisaoDaSemana>("revisao", "revisaoDaSemana", normalizarRevisaoDaSemana, carimboDaRevisao);
  const hoje = useHoje();
  const revisao = revisaoVale(lida, hoje) ? lida : null;
  return { revisao, haDias: diasDesdeARevisao(revisao, hoje), guardar, por };
}
