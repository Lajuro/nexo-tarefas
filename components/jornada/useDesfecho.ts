"use client";

// Responder como foi um bloco (4.2), de qualquer tela: "Fiz", "Continuar" e "Não deu". A conta é de lib/desfecho.ts;
// aqui ficam a gravação (com Desfazer, inclusive quando a cópia foi para outro dia) e o aviso.

import { useCallback, useRef } from "react";
import { toast as sonner } from "sonner";
import { useHoje } from "@/components/useHoje";
import { type Desfecho, destinoDoContinuar, destinoDoNaoDeu, planoDoDesfecho, quandoEh } from "@/lib/desfecho";
import type { BlocoDaJornada } from "@/lib/tipos";
import { minutoDeAgora, useJornada } from "./pecas";
import { useRegistrarBloco } from "./useRegistrarBloco";

/** O aviso de um bloco que terminou: respondido em qualquer lugar, ele sai da tela. */
export const idDoAvisoDeFim = (data: string, blocoId: string) => `como-foi:${data}:${blocoId}`;

export function useDesfecho(data: string) {
  const hoje = useHoje();
  const { jornada, salvarDias } = useJornada();
  const { registrar, jaRegistrado, tarefaDoBloco } = useRegistrarBloco(data);
  const gravando = useRef(false);

  const responder = useCallback(
    async (bloco: BlocoDaJornada, desfecho: Desfecho, opcoes: { remarcar?: boolean } = {}): Promise<boolean> => {
      // dois cliques seguidos fariam duas cópias do bloco
      if (gravando.current) return false;
      gravando.current = true;
      try {
        const plano = planoDoDesfecho(jornada, { data, bloco, hoje, agora: minutoDeAgora(), desfecho, ...opcoes });
        sonner.dismiss(idDoAvisoDeFim(data, bloco.id));
        // o que foi feito numa tarefa pode ir direto para a linha do tempo dela (3.46)
        const vira = desfecho === "fiz" && !!tarefaDoBloco(bloco) && !jaRegistrado(bloco);
        return await salvarDias(plano.datas, plano.aplicar, plano.texto, vira ? { outra: { label: "Virar registro", onClick: () => void registrar({ ...bloco, feito: true }) } } : undefined);
      } finally {
        gravando.current = false;
      }
    },
    [data, hoje, jornada, jaRegistrado, registrar, salvarDias, tarefaDoBloco],
  );

  /** O que cada resposta vai fazer, para a dica do botão e o texto do menu. */
  const oQueFaz = useCallback(
    (bloco: BlocoDaJornada) => {
      const p = { data, bloco, hoje, agora: minutoDeAgora() };
      const c = destinoDoContinuar(jornada, p);
      const n = destinoDoNaoDeu(jornada, p);
      return {
        continuar: !c ? "Sem horário livre nos próximos dias" : c.estica ? `Este bloco vai até as ${c.fim}` : `Continua ${quandoEh(c, hoje)}${c.jaTinha ? ", no bloco já marcado" : ", por 30 min"}`,
        naoDeu: bloco.reuniao ? "Fica anotado que não aconteceu" : !n ? "Fica anotado, sem outro horário" : n.jaTinha ? `Já tem outro marcado ${quandoEh(n, hoje)}` : `Vai para ${n.data === hoje ? "hoje " : ""}${quandoEh(n, hoje)}`,
        remarca: !!n && !n.jaTinha,
      };
    },
    [data, hoje, jornada],
  );

  return { responder, oQueFaz };
}
