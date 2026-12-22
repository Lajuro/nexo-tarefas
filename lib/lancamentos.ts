// Lançamentos (4.1): o que falta lançar no ponto, a hora de sair antes de entrar e o preenchimento de vários dias
// de uma vez. Tudo puro, por cima de lib/jornada.ts: nada daqui é gravado, a não ser o que as funções "com..."
// devolvem, sempre dentro de salvarDia ou salvarJornada.
//
// Um dia está "faltando" quando era dia de trabalho, já passou, não é folga nem feriado e não tem entrada. A conta
// começa no primeiro dia com entrada (quem começou a usar ontem não deve nada) ou em config.lancarDesde. Dia
// faltando continua fora do banco de horas, como sempre: o app avisa, não desconta.

import {
  type Jornada, DIA_CURTO, blocosDoDia, comBloco, comDia, comEntrada, comPlanoProprio, contarPonto, diaDaSemana, emHora, emMinutos, esperadoNoDia, feriadoDoDia, linhaDoDia,
  mesDe, minutosCobertos, novoBloco, semanaDe, somarDiasA, textoDoBanco,
} from "./jornada";
import { agoraISO, dataReal, horaValida, normalizarDiaDaJornada, normalizarPonto } from "./tipos";
import type { BlocoDaJornada, ConfigDaJornada, DiaDaJornada, ItemDaJornada } from "./tipos";

// ---------- a situação de cada dia ----------

export type SituacaoDoDia =
  | "lancado" // entrada e saída
  | "andamento" // hoje, com entrada
  | "sem-saida" // passou, com entrada e sem saída
  | "faltando" // passou, era dia de trabalho e não tem nada
  | "hoje" // hoje, dia de trabalho, ainda sem entrada
  | "folga"
  | "feriado"
  | "livre" // sem expediente (fim de semana)
  | "futuro"
  | "antes"; // antes de o usuário começar a lançar

/** Desde quando o app cobra os lançamentos: o dia escolhido, ou o primeiro com entrada. null = nunca lançou nada. */
export function desdeQuando(j: Jornada): string | null {
  if (j.config.lancarDesde) return j.config.lancarDesde;
  let primeiro: string | null = null;
  for (const [data, dia] of j.dias) if (dia.ponto.entrada && (!primeiro || data < primeiro)) primeiro = data;
  return primeiro;
}

export function situacaoDoDia(j: Jornada, data: string, hoje: string, desde = desdeQuando(j)): SituacaoDoDia {
  const dia = j.dias.get(data);
  if (dia?.ponto.entrada) return dia.ponto.saida ? "lancado" : data < hoje ? "sem-saida" : "andamento";
  if (dia?.folga) return "folga";
  if (esperadoNoDia(j.config, dia, data) === 0) return feriadoDoDia(j.config, data) ? "feriado" : "livre";
  if (data === hoje) return "hoje";
  if (data > hoje) return "futuro";
  return desde && data >= desde ? "faltando" : "antes";
}

export interface DiaParaLancar {
  data: string;
  situacao: "faltando" | "sem-saida";
}

const MAX_DIAS = 800;

/** Os dias que pedem um lançamento, do mais antigo para o mais novo, até ontem. */
export function diasParaLancar(j: Jornada, hoje: string, periodo: { de?: string; ate?: string } = {}): DiaParaLancar[] {
  const desde = desdeQuando(j);
  if (!desde) return [];
  const out: DiaParaLancar[] = [];
  let data = periodo.de && periodo.de > desde ? periodo.de : desde;
  // uma data de início muito antiga não pode travar a tela: olha no máximo os últimos dois anos e pouco
  const limite = somarDiasA(hoje, -MAX_DIAS);
  if (data < limite) data = limite;
  for (; data < hoje && !(periodo.ate && data > periodo.ate); data = somarDiasA(data, 1)) {
    const situacao = situacaoDoDia(j, data, hoje, desde);
    if (situacao === "faltando" || situacao === "sem-saida") out.push({ data, situacao });
  }
  return out;
}

// ---------- o horário de sempre ----------

export interface HorarioHabitual {
  entrada: string;
  saida: string;
  pausaMin: number;
  /** Veio dos últimos dias lançados (true) ou da configuração (false, enquanto há menos de 3 dias). */
  doHistorico: boolean;
}

const mediana = (l: number[]) => {
  const o = [...l].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};
const de5em5 = (n: number) => Math.round(n / 5) * 5;

/** A que horas o usuário costuma entrar e sair: a mediana dos últimos 20 dias de trabalho lançados. */
export function horarioHabitual(j: Jornada, hoje: string): HorarioHabitual {
  const dias = [...j.dias.values()]
    .filter((d) => d.data < hoje && d.ponto.entrada && d.ponto.saida && esperadoNoDia(j.config, d, d.data) > 0)
    .sort((a, b) => b.data.localeCompare(a.data))
    .slice(0, 20);
  if (dias.length >= 3) {
    const entrada = de5em5(mediana(dias.map((d) => emMinutos(d.ponto.entrada))));
    const saida = de5em5(mediana(dias.map((d) => emMinutos(d.ponto.saida))));
    const pausaMin = de5em5(mediana(dias.map((d) => contarPonto(j.config, d, d.data, null).pausas)));
    if (saida > entrada + pausaMin) return { entrada: emHora(entrada), saida: emHora(saida), pausaMin, doHistorico: true };
  }
  const trabalho = Object.values(j.config.padrao).flatMap((l) => l.filter((b) => b.tipo !== "pausa").slice(0, 1)).map((b) => emMinutos(b.inicio));
  const entrada = trabalho.length ? Math.min(...trabalho) : 8 * 60;
  return { entrada: emHora(entrada), saida: emHora(Math.min(1439, entrada + j.config.jornadaMin + j.config.pausaMin)), pausaMin: j.config.pausaMin, doHistorico: false };
}

// ---------- a hora de sair, antes e depois de entrar ----------

/** Entrando às X, a que horas a jornada se completa. Pode passar de 1439 (depois da meia-noite). */
export const saidaPara = (entrada: number, esperado: number, pausa: number) => entrada + esperado + pausa;
/** O caminho de volta: para sair às X com a jornada completa, a que horas entrar. Negativo = não cabe no dia. */
export const entradaPara = (saida: number, esperado: number, pausa: number) => saida - esperado - pausa;

/** O saldo da semana da data, sem contar o próprio dia: o que já está ganho ou devido ao chegar nele. */
export function saldoDaSemanaSem(j: Jornada, data: string, hoje: string): number {
  return semanaDe(data).filter((d) => d !== data).reduce((n, d) => n + (linhaDoDia(j, d, hoje, null).saldo ?? 0), 0);
}

export interface Cenario {
  chave: "plano" | "semana";
  /** Minuto do dia da saída. */
  saida: number;
  /** Diferença para a saída da jornada (0 quando o dia não tem jornada). */
  diferenca: number;
  /** O que faz a saída ser essa: minutos de trabalho do plano, ou o saldo da semana. */
  valor: number;
}

/**
 * As outras horas de sair que ajudam a decidir, para uma entrada (registrada ou só simulada):
 *   plano  = cumprir todos os blocos de trabalho do dia, quando passam da jornada (ou quando não há jornada);
 *   semana = zerar o saldo da semana, compensando o que os outros dias deixaram.
 */
export function cenariosDeSaida(e: { entrada: number; esperado: number; pausa: number; pausaDoPlano?: number; trabalhoNoPlano: number; saldoDaSemana: number }): Cenario[] {
  const base = e.esperado > 0 ? saidaPara(e.entrada, e.esperado, e.pausa) : null;
  const out: Cenario[] = [];
  if (e.trabalhoNoPlano > e.esperado) {
    const saida = saidaPara(e.entrada, e.trabalhoNoPlano, base == null ? e.pausaDoPlano ?? 0 : Math.max(e.pausa, e.pausaDoPlano ?? 0));
    if (saida < 1440) out.push({ chave: "plano", saida, diferenca: base == null ? 0 : saida - base, valor: e.trabalhoNoPlano });
  }
  if (base != null && e.saldoDaSemana !== 0) {
    const saida = base - e.saldoDaSemana;
    // saldo grande demais para um dia só não vira conselho
    if (saida > e.entrada + 30 && saida < 1440) out.push({ chave: "semana", saida, diferenca: -e.saldoDaSemana, valor: e.saldoDaSemana });
  }
  return out;
}

/** O saldo do dia se a saída fosse nesta hora, com o que já está registrado. null quando a hora não serve. */
export function saldoSaindoAs(config: ConfigDaJornada, dia: DiaDaJornada, saida: string): number | null {
  const p = dia.ponto;
  if (!p.entrada || !horaValida(saida) || saida <= p.entrada) return null;
  const pausas = p.pausas.filter((q) => q.inicio < saida).map((q) => (q.fim && q.fim <= saida ? q : { ...q, fim: saida }));
  return contarPonto(config, { ...dia, ponto: { ...p, saida, pausas } }, dia.data, null).saldo;
}

/** A pausa que a previsão usa quando o usuário a informa pela duração. */
export const comPausaPlanejada = (dia: DiaDaJornada, minutos: number): DiaDaJornada => ({ ...dia, pausaMin: Math.min(240, Math.max(0, Math.round(minutos))), atualizadoEm: agoraISO() });

// ---------- lançar um dia que passou ----------

export interface Lancamento {
  entrada: string;
  saida: string;
  /** Duração da pausa. Ignorada se o dia já tem pausas com horário. */
  pausaMin: number;
}

/** O que está errado num lançamento, ou "" se dá para gravar. */
export function erroDoLancamento(l: Lancamento): string {
  if (!horaValida(l.entrada) || !horaValida(l.saida)) return "Falta a entrada ou a saída.";
  if (l.saida <= l.entrada) return "A saída tem que ser depois da entrada.";
  if (l.pausaMin >= emMinutos(l.saida) - emMinutos(l.entrada)) return "A pausa não cabe entre a entrada e a saída.";
  return "";
}

/** O dia com entrada, saída e a pausa pela duração. Pausas que já tinham horário ficam. */
export function comLancamento(dia: DiaDaJornada, config: ConfigDaJornada, l: Lancamento): DiaDaJornada {
  if (erroDoLancamento(l)) return dia;
  const pausas = dia.ponto.pausas.map((q) => (q.fim ? q : { ...q, fim: l.saida })).filter((q) => q.inicio >= l.entrada && (q.fim as string) <= l.saida && q.inicio < (q.fim as string));
  const base = {
    ...dia,
    folga: false,
    ...(pausas.length ? {} : { pausaMin: l.pausaMin }),
    pausaInformada: !pausas.length,
    ponto: normalizarPonto({ ...dia.ponto, entrada: l.entrada, saida: l.saida, pausas }),
  };
  return comEntrada(base, l.entrada, config);
}

export const comFolga = (dia: DiaDaJornada, folga: boolean, obs?: string): DiaDaJornada => ({ ...dia, folga, ...(obs?.trim() ? { obs: obs.trim() } : {}), atualizadoEm: agoraISO() });

/** O que um lançamento daria: trabalhado e saldo. null enquanto não fecha. */
export function contaDoLancamento(config: ConfigDaJornada, dia: DiaDaJornada, l: Lancamento) {
  if (erroDoLancamento(l)) return null;
  return contarPonto(config, comLancamento(dia, config, l), dia.data, null);
}

export const MAX_DIAS_DE_FOLGA = 120;

/** Os dias de trabalho sem entrada de um período, que virariam folga (férias, feriado da cidade, recesso). */
export function diasParaFolga(j: Jornada, de: string, ate: string): string[] {
  if (!dataReal(de) || !dataReal(ate) || ate < de) return [];
  const out: string[] = [];
  for (let d = de, n = 0; d <= ate && n < MAX_DIAS_DE_FOLGA * 2 && out.length < MAX_DIAS_DE_FOLGA; d = somarDiasA(d, 1), n++) {
    const dia = j.dias.get(d);
    if (!dia?.folga && !dia?.ponto.entrada && esperadoNoDia(j.config, dia, d) > 0) out.push(d);
  }
  return out;
}

/** Muda vários dias de uma vez, numa gravação só. */
export function comVariosDias(items: ItemDaJornada[], datas: readonly string[], fn: (dia: DiaDaJornada) => DiaDaJornada): ItemDaJornada[] {
  return datas.reduce((l, data) => comDia(l, data, fn), items);
}

/**
 * Devolve dias ao que eram, para o desfazer: quem existia volta como estava, quem nasceu na mudança volta a ser um
 * dia em branco. O item não sai da lista (sairia para a lixeira a cada desfazer) e pausaInformada vai sempre
 * escrita, porque o servidor mescla com o que está no disco.
 */
export function comDiasDeAntes(items: ItemDaJornada[], antes: ReadonlyMap<string, DiaDaJornada | undefined>): ItemDaJornada[] {
  return items.map((x) => {
    if (!antes.has(x.id)) return x;
    const velho = antes.get(x.id);
    const base = velho ?? normalizarDiaDaJornada({ id: x.id });
    return { ...base, pausaInformada: base.pausaInformada === true, atualizadoEm: agoraISO() };
  });
}

// ---------- o plano ----------

/** O primeiro minuto de trabalho que ainda dá para mover: sem contar pausa, reunião (tem hora marcada) e bloco cumprido. */
export function inicioDoPlano(blocos: readonly BlocoDaJornada[]): number | null {
  const l = blocos.filter((b) => b.tipo !== "pausa" && !b.reuniao && !b.feito && !b.naoDeu).map((b) => emMinutos(b.inicio));
  return l.length ? Math.min(...l) : null;
}

/** Empurra (ou puxa) os blocos do dia. Reunião tem hora marcada e bloco cumprido já aconteceu: os dois ficam. null = não cabe no dia. */
export function comPlanoDeslocado(dia: DiaDaJornada, config: ConfigDaJornada, minutos: number): DiaDaJornada | null {
  const d = comPlanoProprio(dia, config);
  const andam = d.blocos.filter((b) => !b.reuniao && !b.feito && !b.naoDeu);
  if (!minutos || !andam.length || andam.some((b) => emMinutos(b.inicio) + minutos < 0 || emMinutos(b.fim) + minutos > 1439)) return null;
  return andam.reduce((x, b) => comBloco(x, config, { ...b, inicio: emHora(emMinutos(b.inicio) + minutos), fim: emHora(emMinutos(b.fim) + minutos) }), d);
}

/** Os mesmos blocos num outro dia: ids novos, nada cumprido e nenhum registro apontado. */
export function comPlanoCopiado(dia: DiaDaJornada, blocos: readonly BlocoDaJornada[]): DiaDaJornada {
  return { ...dia, planejado: true, blocos: blocos.map((b) => { const { registroId: _r, naoDeu: _n, ...resto } = b; return novoBloco({ ...resto, feito: false }); }), atualizadoEm: agoraISO() };
}

/** O próximo dia com expediente depois deste (pula fim de semana, folga e feriado). */
export function proximoDiaComExpediente(j: Jornada, data: string): string {
  for (let n = 1; n <= 60; n++) {
    const d = somarDiasA(data, n);
    if (esperadoNoDia(j.config, j.dias.get(d), d) > 0) return d;
  }
  return somarDiasA(data, 1);
}

export interface Vago {
  inicio: number;
  fim: number;
}

/** Os horários livres entre dois minutos, de pelo menos `minimo` minutos. */
export function horariosVagos(blocos: readonly BlocoDaJornada[], de: number, ate: number, minimo = 15): Vago[] {
  const out: Vago[] = [];
  let cursor = de;
  for (const b of blocos.filter((x) => !x.naoDeu).sort((a, c) => a.inicio.localeCompare(c.inicio))) {
    const ini = Math.min(ate, emMinutos(b.inicio));
    if (ini - cursor >= minimo) out.push({ inicio: cursor, fim: ini });
    cursor = Math.max(cursor, emMinutos(b.fim));
    if (cursor >= ate) break;
  }
  if (ate - cursor >= minimo) out.push({ inicio: cursor, fim: ate });
  return out;
}

// ---------- a semana e o mês ----------

export interface ResumoDeDias {
  /** Dias com entrada e saída. */
  lancados: number;
  /** Dias de trabalho do período, passados ou não (sem folga e sem feriado). */
  uteis: number;
  trabalhado: number;
  /** Jornada esperada de todos os dias do período. */
  esperado: number;
  saldo: number;
  /** Minutos de trabalho planejados em blocos. */
  planejado: number;
  paraLancar: number;
}

export function resumoDeDias(j: Jornada, dias: readonly string[], hoje: string, agora: number | null = null): ResumoDeDias {
  const desde = desdeQuando(j);
  const r: ResumoDeDias = { lancados: 0, uteis: 0, trabalhado: 0, esperado: 0, saldo: 0, planejado: 0, paraLancar: 0 };
  for (const data of dias) {
    const l = linhaDoDia(j, data, hoje, agora);
    if (l.esperado > 0) r.uteis++;
    r.esperado += l.esperado;
    if (l.estado !== "sem-saida") r.trabalhado += l.trabalhado;
    if (l.saldo != null) {
      r.lancados++;
      r.saldo += l.saldo;
    }
    const dia = j.dias.get(data);
    // o dia padrão de uma folga ou de um feriado não é plano de verdade
    if (l.esperado > 0 || dia?.planejado) r.planejado += minutosCobertos(blocosDoDia(j, data).blocos.filter((b) => b.tipo !== "pausa"));
    const s = situacaoDoDia(j, data, hoje, desde);
    if (s === "faltando" || s === "sem-saida") r.paraLancar++;
  }
  return r;
}

/** O mês em semanas de segunda a domingo; os dias de fora do mês vêm como null. */
export function semanasDoMes(data: string): (string | null)[][] {
  const dias = mesDe(data);
  const mes = dias[0].slice(0, 7);
  const semanas: (string | null)[][] = [];
  for (let seg = semanaDe(dias[0])[0]; seg <= dias[dias.length - 1]; seg = somarDiasA(seg, 7)) semanas.push(semanaDe(seg).map((d) => (d.startsWith(mes) ? d : null)));
  return semanas;
}

const curta = (data: string) => `${data.slice(8)}/${data.slice(5, 7)}`;

/** O mês em texto (lib/jornada.ts) com o que ainda falta lançar nele. */
export function textoDoMes(j: Jornada, referencia: string, hoje: string): string {
  const dias = mesDe(referencia);
  const faltando = diasParaLancar(j, hoje, { de: dias[0], ate: dias[dias.length - 1] }).filter((d) => d.situacao === "faltando");
  const texto = textoDoBanco(j, referencia, hoje);
  return faltando.length ? `${texto}\nDias sem lançar: ${faltando.map((d) => `${curta(d.data)} (${DIA_CURTO[diaDaSemana(d.data)]})`).join(", ")}` : texto;
}

const decimal = (min: number) => (min / 60).toFixed(2).replace(".", ",");
/** Um texto do usuário numa célula: entre aspas, e sem deixar a planilha ler como fórmula. */
const celula = (t: string) => `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replace(/"/g, '""').replace(/[\r\n]+/g, " ")}"`;

const NOME_DA_SITUACAO: Record<SituacaoDoDia, string> = {
  lancado: "Lançado", andamento: "Em andamento", "sem-saida": "Sem saída", faltando: "Não lançado", hoje: "Sem entrada", folga: "Folga", feriado: "Feriado", livre: "Sem expediente", futuro: "", antes: "",
};

/** O mês em CSV, do jeito que o Excel em português abre: ponto e vírgula, vírgula decimal e BOM. Horas em decimal, para somar. */
export function csvDoMes(j: Jornada, referencia: string, hoje: string): string {
  const desde = desdeQuando(j);
  const linhas = mesDe(referencia).map((data) => {
    const l = linhaDoDia(j, data, hoje, null);
    const s = situacaoDoDia(j, data, hoje, desde);
    const fechou = l.saldo != null;
    return [
      `${curta(data)}/${data.slice(0, 4)}`, DIA_CURTO[l.diaSemana], (s === "feriado" ? feriadoDoDia(j.config, data) : null) ?? NOME_DA_SITUACAO[s], l.entrada ?? "", l.saida ?? "",
      fechou ? decimal(l.pausas) : "", fechou ? decimal(l.trabalhado) : "", l.esperado ? decimal(l.esperado) : "", fechou ? decimal(l.saldo as number) : "", l.obs ? celula(l.obs) : "",
    ].join(";");
  });
  return `\ufeff${["Data;Dia;Situação;Entrada;Saída;Pausa (h);Trabalhado (h);Esperado (h);Saldo (h);Observação", ...linhas].join("\r\n")}\r\n`;
}


// ---------- a régua da jornada ----------

export type TipoDeTrecho = "trabalho" | "pausa" | "falta" | "pausa-prevista" | "extra";
export interface Trecho {
  tipo: TipoDeTrecho;
  de: number;
  ate: number;
}

/**
 * O expediente em trechos, da entrada até o fim (a saída, a prevista ou agora, o que vier depois): o que já foi
 * trabalhado, as pausas, o que ainda falta e o que passou da jornada. `feitoAte` separa o que aconteceu do que é
 * previsão (igual à entrada quando é só simulação). Sem pausa registrada, a prevista aparece no horário do plano,
 * ou no meio do expediente.
 */
export function trechosDaJornada(e: {
  entrada: number; ate: number; feitoAte: number; pausas: readonly { inicio: string; fim: string | null }[]; pausaPrevista: number; inicioDaPausa?: number | null; fimDaJornada: number | null;
}): Trecho[] {
  if (e.ate <= e.entrada) return [];
  const pausas: Trecho[] = e.pausas.map((p) => ({ tipo: "pausa", de: Math.max(e.entrada, emMinutos(p.inicio)), ate: Math.min(e.ate, p.fim ? emMinutos(p.fim) : e.feitoAte) }));
  if (!pausas.length && e.pausaPrevista > 0 && e.pausaPrevista < e.ate - e.entrada) {
    const meio = (e.entrada + (e.fimDaJornada ?? e.ate) - e.pausaPrevista) / 2;
    const quer = e.inicioDaPausa != null && e.inicioDaPausa > e.entrada && e.inicioDaPausa + e.pausaPrevista < e.ate ? e.inicioDaPausa : meio;
    pausas.push({ tipo: "pausa-prevista", de: quer, ate: quer + e.pausaPrevista });
  }
  const cortes = [...new Set([e.entrada, e.ate, e.feitoAte, e.fimDaJornada ?? e.ate, ...pausas.flatMap((p) => [p.de, p.ate])])].filter((m) => m >= e.entrada && m <= e.ate).sort((a, b) => a - b);
  const out: Trecho[] = [];
  for (let i = 1; i < cortes.length; i++) {
    const [de, ate] = [cortes[i - 1], cortes[i]];
    const meio = (de + ate) / 2;
    const tipo = pausas.find((p) => p.de <= meio && meio < p.ate)?.tipo ?? (e.fimDaJornada != null && meio >= e.fimDaJornada ? "extra" : meio < e.feitoAte ? "trabalho" : "falta");
    const ultimo = out[out.length - 1];
    if (ultimo?.tipo === tipo) ultimo.ate = ate;
    else out.push({ tipo, de, ate });
  }
  return out;
}

/** Lê uma duração digitada: "1h30", "1:30", "90", "90 min", "1h", "45min". Só o número: até 4 são horas, acima são minutos. null = não entendi. */
export function lerDuracao(texto: string): number | null {
  const t = texto.trim().toLowerCase().replace(/\s+/g, "").replace(",", ".");
  let m = /^(\d{1,2})(?:h|:)(\d{1,2})?(?:m|min)?$/.exec(t);
  if (m) return Number(m[2] ?? 0) < 60 ? Number(m[1]) * 60 + Number(m[2] ?? 0) : null;
  m = /^(\d{1,3})(?:m|min)$/.exec(t);
  if (m) return Number(m[1]);
  m = /^(\d{1,3})$/.exec(t);
  if (m) return Number(m[1]) <= 4 ? Number(m[1]) * 60 : Number(m[1]);
  return null;
}
