// Abrir as duas janelas do dia de qualquer lugar (o Shell as monta). Desde a 4.5 cada uma é a única porta do seu
// momento: quem quer começar ou fechar o dia, com ou sem o Copilot, passa por ela.

import type { Jeito } from "@/lib/preferencias";

export interface ComoAbrir {
  /** O jeito já escolhido ao abrir (o Assistente abre com o Copilot). Sem ele, vale o da última vez. */
  jeito?: Jeito;
  /** Começar o dia: em que etapa abrir (0 = o que ficou para trás, 1 = o plano de hoje). */
  etapa?: 0 | 1;
}

/** Abre "Começar o dia" (ou "Rever o plano", se o dia já foi começado). */
export const abrirComecarDia = (como: ComoAbrir = {}) => void window.dispatchEvent(new CustomEvent<ComoAbrir>("nexo:planejar-dia", { detail: como }));

/** Abre "Fechar o dia": o que saiu, o que fica para o próximo dia de trabalho e a daily. */
export const abrirFecharDia = (como: ComoAbrir = {}) => void window.dispatchEvent(new CustomEvent<ComoAbrir>("nexo:fechar-dia", { detail: como }));
