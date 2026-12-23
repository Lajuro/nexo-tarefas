// Fechar o dia com o Copilot (3.37): o que fica guardado do fechamento e o que ele deixa para a manhã seguinte.
//
// O prompt, o leitor da resposta e as atualizações das tarefas são os de lib/dia.ts (momento "fim"). Aqui está
// o resto: o FECHAMENTO, que é o texto do dia fechado (o resumo, a daily e o que foi levado para o próximo dia
// de trabalho, com o que fazer e o porquê).
//
// O que é dado e o que não é: o foco do próximo dia é dado (`tarefa.focoEm`, o mesmo "levar para amanhã" de
// sempre) e os registros são dado. O texto do fechamento é preferência deste navegador (`fechamentoDoDia`),
// como o plano de hoje e o plano da semana: perder não desfaz nada do que foi gravado nas tarefas, e a daily
// sem IA continua na tela Hoje.
//
// Na manhã seguinte, o que foi deixado vira o plano de hoje com um clique, sem passar pelo Copilot
// (planoDoFechamento), ou entra no prompt do "Começar o dia" como o que estava combinado (itensDeixados).

import { type Objeto, linha, lista, obj, paragrafo } from "./assistente";
import { type BaseDoDia, type DailyDoCopilot, type ItemDoPlanoLido, type LeituraDoDia, type PlanoDoDia, dailyTemAlgo } from "./dia";
import { tituloDoDia } from "./diario";
import { ID_VALIDO, STATUS_ABERTOS, type Tarefa, agoraISO, dataReal, formatarData } from "./tipos";

export interface ItemParaAmanha { tarefaId: string; oQue: string; porQue: string }

export interface FechamentoDoDia {
  v: 1;
  /** O dia que foi fechado (AAAA-MM-DD). */
  data: string;
  /** O próximo dia de trabalho, para onde foi o que ficou. */
  proximo: string;
  feitoEm: string;
  resumo: string;
  daily: DailyDoCopilot;
  /** O que foi levado para o próximo dia de trabalho, na ordem. */
  amanha: ItemParaAmanha[];
  depois: { tarefaId: string; motivo: string }[];
}

/** Por quantos dias o que foi deixado num fechamento ainda é oferecido de manhã (um fim de semana, um feriado emendado). */
export const DIAS_DO_FECHAMENTO = 7;

/** O fechamento como fica guardado: o que o usuário deixou marcado para o próximo dia, na ordem do Copilot. */
export function fechamentoAplicado(l: LeituraDoDia, base: BaseDoDia, levados: readonly ItemDoPlanoLido[], agora = agoraISO()): FechamentoDoDia {
  const foram = new Set(levados.map((i) => i.tarefaId));
  return {
    v: 1, data: base.hoje, proximo: base.proximo, feitoEm: agora, resumo: l.resumo,
    daily: l.daily ?? { fiz: [], vouFazer: [], impedimentos: [] },
    amanha: levados.map((i) => ({ tarefaId: i.tarefaId, oQue: i.oQue, porQue: i.porQue })),
    depois: l.depois.filter((d) => !foram.has(d.tarefaId)),
  };
}

/**
 * O fechamento de quem fechou o dia sem o Copilot (4.5): o mesmo registro, só com o que foi levado. Assim o dia fica
 * fechado em todas as telas e a manhã seguinte sabe o que foi deixado. Se o Copilot já tinha fechado este dia, o que
 * ele escreveu (o resumo, a daily, o combinado de cada tarefa) continua: muda só a lista do que vai.
 */
export function fechamentoAMao(antes: FechamentoDoDia | null, levados: readonly Pick<Tarefa, "id">[], hoje: string, proximo: string, agora = agoraISO()): FechamentoDoDia {
  const deHoje = antes?.data === hoje ? antes : null;
  const vao = new Set(levados.map((t) => t.id));
  const ficam = (deHoje?.amanha ?? []).filter((i) => vao.has(i.tarefaId));
  const ja = new Set(ficam.map((i) => i.tarefaId));
  return {
    v: 1, data: hoje, proximo, feitoEm: agora, resumo: deHoje?.resumo ?? "", daily: deHoje?.daily ?? { fiz: [], vouFazer: [], impedimentos: [] },
    amanha: [...ficam, ...levados.filter((t) => !ja.has(t.id)).map((t) => ({ tarefaId: t.id, oQue: "", porQue: "" }))].slice(0, 12),
    depois: (deHoje?.depois ?? []).filter((d) => !vao.has(d.tarefaId)),
  };
}

/** O que foi lido do navegador é entrada não confiável: datas de verdade, ids no formato do app, tetos. Forma torta = sem fechamento. */
export function normalizarFechamentoDoDia(v: unknown): FechamentoDoDia | null {
  const o = obj(v);
  if (!o || o.v !== 1 || !dataReal(o.data)) return null;
  const id = (x: unknown) => (typeof x === "string" && ID_VALIDO.test(x) ? x : "");
  const frases = (x: unknown, max: number) => lista(x, max).map((f) => linha(f, 300)).filter(Boolean);
  const d = obj(o.daily) ?? {};
  const objetos = (x: unknown, max: number) => lista(x, max).map(obj).filter((y): y is Objeto => !!y);
  return {
    v: 1, data: o.data, proximo: dataReal(o.proximo) && o.proximo > o.data ? o.proximo : "", feitoEm: linha(o.feitoEm, 40), resumo: paragrafo(o.resumo, 900),
    daily: { fiz: frases(d.fiz, 12), vouFazer: frases(d.vouFazer, 12), impedimentos: frases(d.impedimentos, 8) },
    amanha: objetos(o.amanha, 12)
      .map((x) => ({ tarefaId: id(x.tarefaId), oQue: linha(x.oQue, 400), porQue: linha(x.porQue, 300) }))
      .filter((x) => x.tarefaId)
      .filter((x, i, a) => a.findIndex((y) => y.tarefaId === x.tarefaId) === i),
    depois: objetos(o.depois, 40).map((x) => ({ tarefaId: id(x.tarefaId), motivo: linha(x.motivo, 300) })).filter((x) => x.tarefaId),
  };
}

/** O dia de hoje já foi fechado. */
export const diaFechado = (f: FechamentoDoDia | null, hoje: string): f is FechamentoDoDia => !!f && f.data === hoje;

const diasEntre = (de: string, ate: string) => Math.round((new Date(ate + "T00:00:00").getTime() - new Date(de + "T00:00:00").getTime()) / 86400000);

/** O fechamento de um dia anterior que ainda vale oferecer hoje de manhã (até DIAS_DO_FECHAMENTO dias atrás). */
export function fechamentoDeAntes(f: FechamentoDoDia | null, hoje: string): FechamentoDoDia | null {
  if (!f || f.data >= hoje) return null;
  const ha = diasEntre(f.data, hoje);
  return ha >= 1 && ha <= DIAS_DO_FECHAMENTO ? f : null;
}

/** Do que foi deixado, o que ainda dá para fazer: a tarefa existe e continua aberta. Na ordem em que foi deixado. */
export function itensDeixados(f: FechamentoDoDia | null, tarefas: Tarefa[]): ItemParaAmanha[] {
  if (!f) return [];
  return f.amanha.filter((i) => {
    const t = tarefas.find((x) => x.id === i.tarefaId);
    return !!t && STATUS_ABERTOS.includes(t.status);
  });
}

/** O plano de hoje feito do que foi deixado no fechamento, sem passar pelo Copilot. Sem nada que ainda valha, null. */
export function planoDoFechamento(f: FechamentoDoDia | null, tarefas: Tarefa[], hoje: string, agora = agoraISO()): PlanoDoDia | null {
  const itens = itensDeixados(fechamentoDeAntes(f, hoje), tarefas);
  if (!f || !itens.length) return null;
  return {
    v: 1, data: hoje, feitoEm: agora, resumo: `Plano deixado ao fechar o dia de ${formatarData(f.data)}.`, alertas: [],
    itens: itens.map((i) => ({ tarefaId: i.tarefaId, oQue: i.oQue, porQue: i.porQue, inicio: null, fim: null })),
    depois: f.depois.filter((d) => tarefas.some((t) => t.id === d.tarefaId && STATUS_ABERTOS.includes(t.status)) && !itens.some((i) => i.tarefaId === d.tarefaId)),
  };
}

/**
 * A daily em texto simples, no mesmo formato da daily sem IA (lib/fechamento.ts): o que fiz, o que vou fazer e
 * os impedimentos. Sem nada escrito pelo Copilot, devolve "" e quem chama usa a daily sem IA.
 */
export function textoDaDailyDoCopilot(f: Pick<FechamentoDoDia, "data" | "daily">): string {
  if (!dailyTemAlgo(f.daily)) return "";
  const itens = (xs: string[], vazio: string) => (xs.length ? xs.map((x) => `- ${x}`) : [`- ${vazio}`]);
  const titulo = `O que fiz (${tituloDoDia(f.data)}):`;
  return [
    titulo.charAt(0).toUpperCase() + titulo.slice(1),
    ...itens(f.daily.fiz, "Nada registrado no Nexo."),
    "",
    "O que vou fazer:",
    ...itens(f.daily.vouFazer, "Ainda vou definir."),
    "",
    "Impedimentos:",
    ...itens(f.daily.impedimentos, "Nenhum."),
  ].join("\n") + "\n";
}
