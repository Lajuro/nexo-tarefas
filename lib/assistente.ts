// Peças comuns dos assistentes do Copilot da 3.35: limpar pendências (lib/limpeza.ts), destravar
// (lib/destravar.ts), planejar a semana (lib/semana.ts) e quebrar uma tarefa (lib/quebrar.ts). Desde a 3.36,
// também do "Começar o dia" da tela Assistente (lib/dia.ts), desde a 3.37 do "Fechar o dia" ("nexo": "fechar") e,
// desde a 3.38, do "Revisar a semana" (lib/revisao-semana.ts).
//
// Os quatro funcionam do mesmo jeito: o app monta um prompt, o usuário cola no Copilot do navegador e traz de
// volta um JSON num bloco de código. O que volta é entrada não confiável: cada leitor confere campo a campo
// (listas fechadas, datas de calendário de verdade, tetos de tamanho e de quantidade) e só devolve PROPOSTAS.
// Nada é gravado sem a prévia e a confirmação do usuário, e os ids são sempre os do app, nunca os da resposta.

import { lerJsonTolerante } from "./conversa";
import { dataReal } from "./tipos";

export const MAX_RESPOSTA_DO_ASSISTENTE = 200_000;

export type Objeto = Record<string, unknown>;
export const obj = (v: unknown): Objeto | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Objeto) : null);

/** Texto de uma linha só, sem espaço sobrando, com teto. Qualquer coisa que não seja texto ou número vira "". */
export const linha = (v: unknown, max = 500) => (typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : "").replace(/\s+/g, " ").trim().slice(0, max);

/** Texto que pode ter várias linhas, com teto. Aceita lista de textos (a IA costuma mandar lista). */
export const paragrafo = (v: unknown, max = 4000) =>
  (Array.isArray(v) ? v.map((x) => linha(x, 1000)).filter(Boolean).join("\n") : typeof v === "string" ? v : "").replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);

/** "Nenhum", "n/a", "-" e afins: a IA escreve isso quando não tem o que dizer. */
export const vazio = (s: string) => !s || /^(nenhum|nenhuma|ningu[eé]m|n\/a|nada|null|-)\.?$/i.test(s.trim());

export const lista = (v: unknown, max = 100): unknown[] => (Array.isArray(v) ? v.slice(0, max) : v == null || v === "" ? [] : [v]);

/** Data de calendário de verdade (AAAA-MM-DD), ou null. */
export const dataValida = (v: unknown): string | null => {
  const s = linha(v, 10);
  return dataReal(s) ? s : null;
};

/** O primeiro campo que existe no objeto, entre nomes parecidos (a IA troca "proximos_passos" por "passos"). */
export function campo(o: Objeto, nomes: readonly string[]): unknown {
  for (const n of nomes) if (o[n] !== undefined && o[n] !== null) return o[n];
  return undefined;
}

/**
 * Um código do prompt como o app escreve: "P3", "T12", "N2". Aceita "[P3]", "p3", "P 3" e o número sozinho.
 * Qualquer outra coisa (ou outra letra) dá "".
 */
export function codigo(v: unknown, letra: "P" | "T" | "N"): string {
  const m = new RegExp(`^\\s*\\[?\\s*${letra}?\\s*(\\d{1,3})\\s*\\]?\\s*$`, "i").exec(linha(v, 12));
  return m && Number(m[1]) > 0 ? `${letra}${Number(m[1])}` : "";
}

/**
 * A conferência dos códigos: um resumo curto de uma lista de ids, na ordem. Vai no prompt e volta na resposta.
 * Se a lista mudou entre copiar o prompt e colar a resposta, "P3" já não é a mesma coisa: o resumo muda e os
 * códigos deixam de valer. É o mesmo desenho do panorama (refDosPassos, 3.34).
 */
export function refDosIds(ids: readonly string[]): string {
  const s = ids.join("|");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `n${(h >>> 0).toString(36)}`;
}

export type RaizLida = { ok: true; raiz: Objeto } | { ok: false; erro: string };

/** Nome de cada assistente, para avisar quando a resposta colada é de outro pedido. */
const PEDIDOS: Record<string, string> = {
  limpeza: "limpar pendências", destravar: "destravar", semana: "planejar a semana", quebrar: "quebrar a tarefa", dia: "começar o dia ou replanejar", fechar: "fechar o dia", revisao: "revisar a semana", panorama: "panorama", conversa: "conversa do Perguntar",
};

/**
 * Acha o JSON na resposta colada e confere que é a resposta deste pedido (`nexo`). Devolve o objeto de dentro,
 * ou o erro a mostrar: campo vazio, o próprio prompt colado de volta, JSON cortado, resposta de outro assistente.
 */
export function lerRaiz(colado: string, nexo: string, prompt?: string): RaizLida {
  const texto = (colado || "").replace(/\r/g, "").trim();
  if (!texto) return { ok: false, erro: "Cole a resposta do Copilot." };
  if (texto.length > MAX_RESPOSTA_DO_ASSISTENTE) return { ok: false, erro: "A resposta colada é grande demais. No Copilot, copie só o bloco de código da resposta." };
  if (/^(Vou mandar um pedido em \d+ partes|Parte \d+ de \d+)/.test(texto) || (prompt && prompt.trim().startsWith(texto.slice(0, 200))))
    return { ok: false, erro: "Isto é o prompt, não a resposta. No Copilot, copie a resposta dele (o botão de copiar do bloco de código) e cole aqui." };
  const json = lerJsonTolerante(texto);
  const raiz = obj(json);
  if (!raiz)
    return {
      ok: false,
      erro: texto.includes("{")
        ? "Não consegui ler o JSON: parece cortado ou incompleto. No Copilot, use o botão de copiar do bloco de código e cole de novo; se a resposta parou no meio, peça para ele continuar."
        : "Não achei o JSON na resposta. O Copilot precisa responder com o bloco de código pedido no prompt: peça para ele repetir no formato e cole de novo.",
    };
  const dito = linha(raiz.nexo, 30).toLowerCase();
  if (dito && dito !== nexo && PEDIDOS[dito])
    return { ok: false, erro: `Esta resposta é de outro pedido (${PEDIDOS[dito]}). Cole a resposta do prompt desta janela.` };
  return { ok: true, raiz: obj(raiz[nexo]) ?? raiz };
}

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** "a, b e c" */
export const enumerar = (partes: readonly string[]) => (partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}` : partes[0] ?? "");
