// O que o Assistente guarda na pasta de dados (3.44, assistente.json): o plano de hoje, o fechamento do dia e a
// revisão da semana. Tudo puro.
//
// Até a 3.43 os três eram preferência do navegador. Viraram dado por dois motivos: valer em qualquer PC e poder
// ser gravados por um agente de IA (a porta do agente não alcança o navegador). A preferência continua sendo
// gravada pela tela, como espelho deste navegador: é ela que mostra o plano na hora, antes de a gravação na pasta
// voltar, e é o que sobra se a pasta não puder ser gravada. Entre os dois, vale o mais novo.

import { type ItemDoAssistente, type TipoDoAssistente, agoraISO, nomeDoAgente } from "./tipos";

export interface Guardado {
  /** null = foi tirado (o dia foi reaberto, o plano foi limpo). */
  valor: Record<string, unknown> | null;
  /** Quando foi gravado na pasta. */
  em: string;
  /** "" = a tela; senão, o nome do agente de IA. */
  por: string;
}

const CARIMBO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
/** Um carimbo ISO de verdade, ou "" (o que vem do navegador pode ser qualquer coisa). */
export const carimboValido = (v: unknown): string => (typeof v === "string" && CARIMBO.test(v) ? v : "");

/** O item de um tipo, se a pasta tem. */
export function guardadoDe(items: readonly ItemDoAssistente[] | null | undefined, tipo: TipoDoAssistente): Guardado | null {
  const item = (Array.isArray(items) ? items : []).find((i) => i && typeof i === "object" && i.id === tipo);
  return item ? { valor: item.valor ?? null, em: carimboValido(item.atualizadoEm), por: nomeDoAgente(item.por) } : null;
}

/** A lista com o valor de um tipo trocado (ou criado). `null` tira o valor e deixa o item, com a data de quando saiu. */
export function comGuardado(items: readonly ItemDoAssistente[], tipo: TipoDoAssistente, valor: object | null, por = "", agora = agoraISO()): ItemDoAssistente[] {
  const quem = nomeDoAgente(por);
  const antes = items.find((i) => i.id === tipo);
  if (!antes && valor === null) return [...items];
  // `por` vai sempre, mesmo vazio: o servidor mescla o que recebe com o que está no disco, e sem o campo a
  // assinatura de um agente continuaria num plano que o dono refez pela tela. Na gravação, o vazio some.
  const novo: ItemDoAssistente = { ...(antes ?? {}), id: tipo, tipo, valor: valor as Record<string, unknown> | null, por: quem, atualizadoEm: agora };
  return antes ? items.map((i) => (i.id === tipo ? novo : i)) : [...items, novo];
}

/**
 * Entre o que está na pasta e o que está neste navegador, o que vale. Sem nada na pasta, vale o do navegador
 * (quem vem de uma versão antiga não perde o plano do dia). Com os dois, vale o mais novo: o do navegador só
 * ganha se foi feito DEPOIS da última gravação na pasta (a tela acabou de guardar e a gravação ainda não voltou,
 * ou a pasta não pôde ser gravada). Empate fica com a pasta.
 */
export function maisNovo<T>(naPasta: Guardado | null, ler: (v: unknown) => T | null, doNavegador: T | null, carimboDoNavegador: unknown): T | null {
  if (!naPasta) return doNavegador;
  if (doNavegador && carimboValido(carimboDoNavegador) > naPasta.em) return doNavegador;
  return naPasta.valor ? ler(naPasta.valor) : null;
}
