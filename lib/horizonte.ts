// Horizonte do dia (4.0): as contas do topo da tela Hoje, em que o céu acompanha a hora e a rotina aparece como
// um fio correndo pela crista do morro. Tudo puro: quem desenha é components/hoje/Horizonte.tsx, e as cores de
// cada céu estão em app/globals.css ([data-ceu="..."]).

import { emMinutos } from "./jornada";

export type PeriodoDoCeu = "madrugada" | "alvorada" | "manha" | "tarde" | "entardecer" | "noite";

/** Que céu está lá fora neste minuto do dia (0 a 1439). */
export function periodoDoCeu(min: number): PeriodoDoCeu {
  if (min < 5 * 60) return "madrugada";
  if (min < 6 * 60 + 45) return "alvorada";
  if (min < 12 * 60) return "manha";
  if (min < 16 * 60 + 45) return "tarde";
  if (min < 18 * 60 + 45) return "entardecer";
  return "noite";
}

/** O céu pede letra clara? No tema escuro, sempre; no claro, só de noite e antes de o sol nascer. */
export const ceuPedeLetraClara = (p: PeriodoDoCeu, temaEscuro: boolean) => temaEscuro || p === "madrugada" || p === "alvorada" || p === "noite";

/** O que aparece no céu e a que altura: 0 encostado no morro, 1 no ponto mais alto. */
export function astroNoCeu(min: number): { astro: "sol" | "lua"; altura: number } {
  const NASCE = 5 * 60 + 30;
  const SE_POE = 18 * 60 + 30;
  if (min >= NASCE && min <= SE_POE) return { astro: "sol", altura: Math.sin(((min - NASCE) / (SE_POE - NASCE)) * Math.PI) };
  const noite = 1440 - SE_POE + NASCE;
  const passou = min > SE_POE ? min - SE_POE : min + 1440 - SE_POE;
  return { astro: "lua", altura: Math.sin((passou / noite) * Math.PI) };
}

export interface Janela {
  inicio: number;
  fim: number;
}

const BASE: Janela = { inicio: 7 * 60, fim: 19 * 60 };
/** Quanto a hora de agora pode esticar o fio, além do expediente. Mais que isso, ela fica presa na ponta. */
const FOLGA_DE_AGORA = 120;

/**
 * O pedaço do dia que o fio mostra, em horas cheias: das 7 às 19, ou mais se a rotina começa antes ou acaba
 * depois. A hora de agora também estica um pouco; de madrugada ela fica na ponta, senão o expediente encolheria.
 */
export function janelaDoDia(blocos: readonly { inicio: string; fim: string }[], agora: number, extras: readonly (number | null | undefined)[] = []): Janela {
  let { inicio, fim } = BASE;
  for (const b of blocos) {
    inicio = Math.min(inicio, emMinutos(b.inicio));
    fim = Math.max(fim, emMinutos(b.fim));
  }
  for (const m of extras) {
    if (m == null || m < 0 || m > 1440) continue;
    inicio = Math.min(inicio, m);
    fim = Math.max(fim, m);
  }
  if (agora < inicio && inicio - agora <= FOLGA_DE_AGORA) inicio = agora;
  if (agora > fim && agora - fim <= FOLGA_DE_AGORA) fim = agora;
  return { inicio: Math.floor(inicio / 60) * 60, fim: Math.min(1440, Math.ceil(fim / 60) * 60) };
}

/** Onde um minuto cai no fio, de 0 (começo) a 1 (fim). Fora da janela, fica na ponta. */
export const posicaoNoFio = (min: number, j: Janela) => Math.min(1, Math.max(0, (min - j.inicio) / Math.max(1, j.fim - j.inicio)));

/** As horas escritas embaixo do fio, de 1 em 1, 2 em 2, 3 em 3 ou 4 em 4, conforme cabem na largura (em px). */
export function horasDaRegua(j: Janela, largura: number, minimo = 64): number[] {
  const horas = (j.fim - j.inicio) / 60;
  if (horas <= 0 || !(largura > 0)) return [];
  const passo = [1, 2, 3, 4].find((p) => (largura / horas) * p >= minimo) ?? 6;
  const saida: number[] = [];
  for (let h = j.inicio; h <= j.fim; h += passo * 60) saida.push(h);
  return saida;
}

// ---------- a crista do morro ----------

export interface Crista {
  /** Altura média, em px a partir do topo. */
  base: number;
  /** As ondas: quanto sobem (px), quantas cabem na largura e onde começam. */
  ondas: readonly { altura: number; voltas: number; fase: number }[];
}

export function alturaDaCrista(c: Crista, x: number, largura: number): number {
  const parte = largura > 0 ? x / largura : 0;
  return c.base + c.ondas.reduce((s, o) => s + o.altura * Math.sin((parte * o.voltas + o.fase) * 2 * Math.PI), 0);
}

const n1 = (n: number) => Math.round(n * 10) / 10;

/** O caminho (SVG) da crista entre dois pontos, em trechos curtos o bastante para a curva parecer contínua. */
export function caminhoDaCrista(c: Crista, largura: number, de = 0, ate = largura): string {
  const comprimento = Math.max(0, ate - de);
  const partes = Math.max(1, Math.ceil(comprimento / 12));
  return Array.from({ length: partes + 1 }, (_, i) => {
    const x = de + (comprimento * i) / partes;
    return `${i ? "L" : "M"}${n1(x)} ${n1(alturaDaCrista(c, x, largura))}`;
  }).join("");
}

/** O morro inteiro: a crista e tudo embaixo dela, até `fundo`. */
export const caminhoDoMorro = (c: Crista, largura: number, fundo: number) => `${caminhoDaCrista(c, largura)}L${n1(largura)} ${fundo}L0 ${fundo}Z`;
