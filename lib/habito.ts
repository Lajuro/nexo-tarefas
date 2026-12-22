// Manter o hábito (3.38): os dias planejados e fechados, e as sequências que saem deles.
//
// O que é dado: `planejouEm` e `fechouEm` no dia da jornada (jornada.json, o item do dia), gravados quando o
// dia é começado e quando é fechado, com ou sem o Copilot. São fatos do dia, como a entrada e a saída do ponto.
// O que é conta: as sequências, os números da semana e a faixa dos últimos dias. Nada disso é gravado, então
// vale em qualquer PC e não tem como dessincronizar (a mesma regra do placar, lib/jogo.ts).
//
// O indicador "em dia" (quantas tarefas abertas o app não tem por que perguntar) está em lib/dia.ts (emDia),
// ao lado de oQueConferir(), que é a lista que ele conta.

import { type Jornada, diaDaSemana, feriadoDoDia, semanaDe, somarDiasA } from "./jornada";
import { type DiaDaJornada, agoraISO, dataReal } from "./tipos";

export type MarcaDoDia = "planejou" | "fechou";

/**
 * O dia com a marca. "Planejou" guarda a primeira vez (a hora em que o dia começou); "fechou" guarda a última
 * (fechar de novo depois de reabrir vale o mais recente). Sem mudança, devolve o mesmo objeto.
 */
export function comDiaMarcado(dia: DiaDaJornada, qual: MarcaDoDia, agora = agoraISO()): DiaDaJornada {
  if (qual === "planejou") return dia.planejouEm ? dia : { ...dia, planejouEm: agora, atualizadoEm: agora };
  return dia.fechouEm === agora ? dia : { ...dia, fechouEm: agora, atualizadoEm: agora };
}

export const marcasDoDia = (dia: DiaDaJornada | undefined) => ({ planejou: !!dia?.planejouEm, fechou: !!dia?.fechouEm });

/** Dia em que se espera trabalho: está nos dias de trabalho da jornada e não é folga. Só esses quebram uma sequência. */
export const diaDeTrabalho = (j: Jornada, data: string) => !j.dias.get(data)?.folga && !feriadoDoDia(j.config, data) && j.config.diasDeTrabalho.includes(diaDaSemana(data));

/** O que conta numa sequência: dias planejados, dias fechados, ou dias inteiros (planejados e fechados). */
export type QualSequencia = MarcaDoDia | "inteiro";

const tem = (j: Jornada, data: string, qual: QualSequencia) => {
  const m = marcasDoDia(j.dias.get(data));
  return qual === "planejou" ? m.planejou : qual === "fechou" ? m.fechou : m.planejou && m.fechou;
};

/**
 * Dias de trabalho seguidos com a marca. Dia que não é de trabalho (fim de semana, folga) não quebra, e conta
 * se tiver a marca. Hoje ainda sem a marca também não quebra: o dia não acabou.
 */
export function sequenciaDoHabito(j: Jornada, hoje: string, qual: QualSequencia): { atual: number; melhor: number } {
  let atual = 0;
  let d = tem(j, hoje, qual) ? hoje : somarDiasA(hoje, -1);
  for (let i = 0; i < 800; i++, d = somarDiasA(d, -1)) {
    if (tem(j, d, qual)) atual++;
    else if (diaDeTrabalho(j, d)) break;
  }
  // a melhor da história: do primeiro dia marcado até hoje
  const marcados = [...j.dias.keys()].filter((x) => dataReal(x) && x <= hoje && tem(j, x, qual)).sort();
  let melhor = 0;
  if (marcados.length) {
    let corrente = 0;
    for (let x = marcados[0], i = 0; x <= hoje && i < 4000; x = somarDiasA(x, 1), i++) {
      if (tem(j, x, qual)) corrente++;
      else if (diaDeTrabalho(j, x) && x !== hoje) corrente = 0;
      if (corrente > melhor) melhor = corrente;
    }
  }
  return { atual, melhor: Math.max(melhor, atual) };
}

export interface DiaDoRitmo { data: string; planejou: boolean; fechou: boolean; hoje: boolean; deTrabalho: boolean }

/** Os últimos dias de trabalho até hoje (e os de folga em que houve marca), do mais antigo para hoje. */
export function ritmoDosDias(j: Jornada, hoje: string, quantos = 10): DiaDoRitmo[] {
  const out: DiaDoRitmo[] = [];
  for (let d = hoje, i = 0; out.length < quantos && i < 60; d = somarDiasA(d, -1), i++) {
    const m = marcasDoDia(j.dias.get(d));
    const deTrabalho = diaDeTrabalho(j, d);
    if (deTrabalho || m.planejou || m.fechou || d === hoje) out.push({ data: d, ...m, hoje: d === hoje, deTrabalho });
  }
  return out.reverse();
}

/** Quantos dias de trabalho houve entre duas datas (as duas contam) e em quantos o dia foi planejado e fechado. */
export function contarNoPeriodo(j: Jornada, de: string, ate: string): { deTrabalho: number; planejou: number; fechou: number } {
  const r = { deTrabalho: 0, planejou: 0, fechou: 0 };
  if (!dataReal(de) || !dataReal(ate)) return r;
  for (let d = de, i = 0; d <= ate && i < 400; d = somarDiasA(d, 1), i++) {
    const m = marcasDoDia(j.dias.get(d));
    if (!diaDeTrabalho(j, d) && !m.planejou && !m.fechou) continue;
    r.deTrabalho++;
    if (m.planejou) r.planejou++;
    if (m.fechou) r.fechou++;
  }
  return r;
}

export interface DiaDoMapa extends DiaDoRitmo {
  /** Depois de hoje: o lugar existe na grade, mas ainda não há o que mostrar. */
  futuro: boolean;
  /** Antes do primeiro dia marcado da história: o hábito ainda não tinha começado, então o dia não conta como falha. */
  antes: boolean;
}

export interface MapaDoHabito {
  /** Os dias da semana que viram linha, de segunda a domingo (0 = domingo ... 6 = sábado). */
  linhas: number[];
  /** Uma coluna por semana, da mais antiga para a atual; em cada uma, um dia por linha, na ordem de `linhas`. */
  semanas: { inicio: string; dias: DiaDoMapa[] }[];
  /** Do começo do mapa (ou do primeiro dia marcado, se veio depois) até hoje: os dias em que se esperava trabalho (ou houve marca) e o que se fez neles. */
  deTrabalho: number;
  planejou: number;
  fechou: number;
  inteiros: number;
}

export const SEMANAS_DO_MAPA = 10;

/**
 * As últimas semanas como um mapa (3.40): colunas de semana, linhas de dia da semana. As linhas são os dias de
 * trabalho da jornada, mais o dia da semana de hoje e os de fim de semana ou folga em que houve marca no período
 * (um sábado trabalhado aparece; sábado nenhum, a linha não existe).
 */
export function mapaDoHabito(j: Jornada, hoje: string, semanas = SEMANAS_DO_MAPA): MapaDoHabito {
  const n = Math.min(26, Math.max(1, Math.floor(semanas) || SEMANAS_DO_MAPA));
  const segundaDeHoje = semanaDe(hoje)[0];
  const inicios = Array.from({ length: n }, (_, i) => somarDiasA(segundaDeHoje, -7 * (n - 1 - i)));
  // o primeiro dia marcado de toda a história (não só do mapa): antes dele não havia hábito para falhar
  let primeiro = "";
  for (const [data, d] of j.dias) if (dataReal(data) && (d.planejouEm || d.fechouEm) && (!primeiro || data < primeiro)) primeiro = data;
  const dia = (data: string): DiaDoMapa => ({
    data, ...marcasDoDia(j.dias.get(data)), hoje: data === hoje, deTrabalho: diaDeTrabalho(j, data), futuro: data > hoje, antes: !primeiro || data < primeiro,
  });
  const todas = inicios.map((inicio) => ({ inicio, dias: semanaDe(inicio).map(dia) }));

  const comLinha = new Set<number>([...j.config.diasDeTrabalho, diaDaSemana(hoje)]);
  const r = { deTrabalho: 0, planejou: 0, fechou: 0, inteiros: 0 };
  for (const s of todas)
    for (const d of s.dias) {
      if (d.futuro || d.antes || (!d.deTrabalho && !d.planejou && !d.fechou)) continue;
      comLinha.add(diaDaSemana(d.data));
      r.deTrabalho++;
      if (d.planejou) r.planejou++;
      if (d.fechou) r.fechou++;
      if (d.planejou && d.fechou) r.inteiros++;
    }
  // de segunda a domingo: (dia + 6) % 7 põe a segunda em 0 e o domingo em 6
  const linhas = [...comLinha].filter((x) => x >= 0 && x <= 6).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  return { linhas, semanas: todas.map((s) => ({ inicio: s.inicio, dias: linhas.map((l) => s.dias[(l + 6) % 7]) })), ...r };
}

export interface Habito {
  dias: DiaDoRitmo[];
  /** As últimas semanas, dia a dia, para o mapa (3.40). */
  mapa: MapaDoHabito;
  planejou: { atual: number; melhor: number };
  fechou: { atual: number; melhor: number };
  inteiro: { atual: number; melhor: number };
  /** Desta semana (segunda a hoje): os dias de trabalho e em quantos o dia foi planejado e fechado. */
  naSemana: { deTrabalho: number; planejou: number; fechou: number };
  /** Já houve algum dia marcado: antes disso não há o que mostrar. */
  comecou: boolean;
}

export function habitoDosDias(j: Jornada, hoje: string): Habito {
  const planejou = sequenciaDoHabito(j, hoje, "planejou");
  const fechou = sequenciaDoHabito(j, hoje, "fechou");
  return {
    dias: ritmoDosDias(j, hoje),
    mapa: mapaDoHabito(j, hoje),
    planejou, fechou,
    inteiro: sequenciaDoHabito(j, hoje, "inteiro"),
    naSemana: contarNoPeriodo(j, semanaDe(hoje)[0], hoje),
    comecou: planejou.melhor > 0 || fechou.melhor > 0,
  };
}
