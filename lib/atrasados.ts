// O que ficou para trás, aos poucos (4.5): os atrasados vêm CINCO POR DIA, os que mais importam primeiro, e o que
// falta se decide em lote. Só regras puras: nada aqui grava nem lê do disco.
//
// Um atraso é uma decisão a tomar: o prazo de uma tarefa que venceu, um lembrete de voltar que chegou, ou um passo
// com prazo vencido. A lista inteira já existe em Pendências; mostrá-la de uma vez de manhã vira uma parede (com um
// ano de uso, "0 de 219"), e é aí que a pessoa larga o hábito. Então o dia recebe um LOTE:
//   - os vivos antes dos esquecidos: atraso de até 30 dias ainda é trabalho; o de meses costuma já ter passado, e
//     se resolve melhor de uma vez, em Pendências;
//   - entre os vivos, a prioridade da tarefa manda; depois o tipo (o prazo da tarefa, o lembrete, o passo do
//     usuário, o passo que está com outra pessoa) e o que venceu há menos tempo;
//   - o que já apareceu e ficou sem decisão descansa três dias: vai para o fim da fila, nunca some dela. Assim uma
//     coisa difícil não esconde as outras para sempre. O mesmo vale para o passo de quem foi cobrado há pouco.
// O lote do dia é fixo (abrir a janela de novo mostra os mesmos, com os resolvidos marcados) e fica na preferência
// `atrasadosDoDia`: perder só refaz a escolha dos cinco.

import { comFocoEm, comLembrete, comPassoAlternado, comPrazoDoPasso } from "./acoes";
import { type Objeto, lista, obj } from "./assistente";
import { proximoDiaDeTrabalho } from "./fechamento";
import { aberta, passoEhMeu } from "./lembretes";
import { comPassoDescartado, comPassoEditado } from "./passos";
import { ID_VALIDO, type Passo, type Tarefa, agoraISO, dataReal } from "./tipos";

/** Quantos atrasados o dia recebe. */
export const LOTE = 5;
/** Com mais dias que isto, o atraso é antigo: não disputa o lote do dia com o que ainda está vivo. */
export const DIAS_ANTIGO = 30;
/** Por quantos dias o que apareceu sem decisão (ou foi cobrado) vai para o fim da fila. */
export const DIAS_DE_DESCANSO = 3;

export const TIPOS_DE_ATRASO = ["prazo", "lembrete", "passo"] as const;
export type TipoDeAtraso = (typeof TIPOS_DE_ATRASO)[number];

/** O que estava atrasado, e desde quando. É o que fica guardado no lote do dia. */
export interface Atrasado {
  tipo: TipoDeAtraso;
  tarefaId: string;
  registroId?: string;
  passoId?: string;
  /** A data que passou (AAAA-MM-DD): "Era para 20/12". */
  era: string;
}

export interface ItemAtrasado extends Atrasado {
  dias: number;
  antigo: boolean;
  /** Não depende de outra pessoa. Prazo e lembrete são sempre do usuário. */
  meu: boolean;
}

export const chaveDoAtraso = (a: Pick<Atrasado, "tipo" | "tarefaId" | "registroId" | "passoId">) =>
  a.tipo === "passo" ? `passo:${a.tarefaId}:${a.registroId}:${a.passoId}` : `${a.tipo}:${a.tarefaId}`;

const diasEntre = (de: string, ate: string) => Math.round((new Date(ate + "T00:00:00").getTime() - new Date(de + "T00:00:00").getTime()) / 86400000);

const acharPasso = (t: Tarefa | undefined, a: Pick<Atrasado, "registroId" | "passoId">): Passo | undefined =>
  t?.registros.find((r) => r.id === a.registroId)?.proximosPassos.find((p) => p.id === a.passoId);

const PESO: Record<TipoDeAtraso, number> = { prazo: 0, lembrete: 1, passo: 2 };

/** Tudo o que está atrasado nas tarefas abertas, na ordem em que vale decidir. */
export function atrasadosDe(tarefas: readonly Tarefa[], hoje: string): ItemAtrasado[] {
  const itens: { item: ItemAtrasado; prioridade: number; foco: boolean }[] = [];
  for (const t of tarefas) {
    if (!aberta(t)) continue;
    const por = (a: Omit<Atrasado, "tarefaId">, meu = true) => {
      const dias = diasEntre(a.era, hoje);
      itens.push({ item: { ...a, tarefaId: t.id, dias, antigo: dias > DIAS_ANTIGO, meu }, prioridade: t.prioridade, foco: t.focoEm === hoje });
    };
    if (t.prazo && t.prazo < hoje) por({ tipo: "prazo", era: t.prazo });
    // o lembrete que é para hoje já chegou: é hoje que ele pede a decisão. Com a tarefa no plano de hoje, já se vai voltar nela
    if (t.lembrarEm && t.lembrarEm <= hoje && t.focoEm !== hoje) por({ tipo: "lembrete", era: t.lembrarEm });
    for (const r of t.registros)
      for (const p of r.proximosPassos) if (!p.feito && p.prazo && p.prazo < hoje) por({ tipo: "passo", registroId: r.id, passoId: p.id, era: p.prazo }, passoEhMeu(p));
  }
  return itens
    .sort((a, b) =>
      Number(a.item.antigo) - Number(b.item.antigo) || Number(b.foco) - Number(a.foco) || b.prioridade - a.prioridade || a.item.tarefaId.localeCompare(b.item.tarefaId) ||
      PESO[a.item.tipo] - PESO[b.item.tipo] || Number(b.item.meu) - Number(a.item.meu) || a.item.dias - b.item.dias)
    .map((x) => x.item);
}

// ---------- o que já foi decidido ----------

export type SituacaoDoAtraso = "pendente" | "para_hoje" | "fechada" | "feito" | "remarcado" | "sem_data" | "cobrado" | "saiu";

/** Como está agora algo que estava atrasado. Tudo o que não é "pendente" já foi decidido. */
export function situacaoDoAtraso(a: Atrasado, t: Tarefa | undefined, hoje: string): SituacaoDoAtraso {
  if (!t) return "saiu";
  if (!aberta(t)) return "fechada";
  // está no plano de hoje: a data é hoje e a tarefa é foco (4.6)
  const noPlano = t.focoEm === hoje;
  if (a.tipo === "prazo") return !t.prazo ? "sem_data" : noPlano && t.prazo === hoje ? "para_hoje" : t.prazo >= hoje ? "remarcado" : "pendente";
  if (a.tipo === "lembrete") return !t.lembrarEm ? "feito" : t.lembrarEm > hoje ? "remarcado" : noPlano ? "para_hoje" : "pendente";
  const p = acharPasso(t, a);
  if (!p) return "saiu"; // descartado, juntado com outro ou levado para outra tarefa
  if (p.feito) return "feito";
  if (!p.prazo) return "sem_data";
  if (noPlano && p.prazo === hoje) return "para_hoje";
  if (p.prazo >= hoje) return "remarcado";
  return p.cobradoEm && p.cobradoEm >= hoje ? "cobrado" : "pendente";
}

export const estaDecidido = (a: Atrasado, tarefas: readonly Tarefa[], hoje: string) => situacaoDoAtraso(a, tarefas.find((t) => t.id === a.tarefaId), hoje) !== "pendente";

/** As tarefas que estavam para trás e entraram no plano de hoje, na ordem do lote. */
export const trazidasParaHoje = (l: LoteDoDia, tarefas: readonly Tarefa[], hoje: string): string[] =>
  [...new Set(l.itens.filter((a) => situacaoDoAtraso(a, tarefas.find((t) => t.id === a.tarefaId), hoje) === "para_hoje").map((a) => a.tarefaId))];

/**
 * Desfaz o "Fazer hoje" de um item: a data volta a ser a que era. `soltar`: a tarefa também sai do plano de hoje (quem
 * chama sabe se ela já estava nele antes, ou se outro item dela ainda está).
 */
export function semFazerHoje(t: Tarefa, a: Atrasado, soltar: boolean): Tarefa {
  const x = a.tipo === "prazo" ? { ...t, prazo: a.era } : a.tipo === "passo" ? comPrazoDoPasso(t, a.registroId ?? "", a.passoId ?? "", a.era) : t;
  return soltar ? comFocoEm(x, null) : x;
}

// ---------- o lote do dia ----------

export interface LoteDoDia {
  v: 1;
  /** O dia deste lote. No dia seguinte nasce outro. */
  data: string;
  itens: Atrasado[];
  /** O que apareceu em dias anteriores, e quando: quem ficou sem decisão descansa um pouco. */
  vistos: { chave: string; data: string }[];
}

const soOAtraso = ({ tipo, tarefaId, registroId, passoId, era }: Atrasado): Atrasado => ({ tipo, tarefaId, ...(tipo === "passo" ? { registroId, passoId } : {}), era });

/** A fila com quem está descansando no fim. Ninguém sai dela. */
function comDescanso(fila: readonly ItemAtrasado[], tarefas: readonly Tarefa[], vistos: LoteDoDia["vistos"], hoje: string): ItemAtrasado[] {
  const visto = new Map(vistos.map((v) => [v.chave, v.data]));
  const recente = (data: string | null | undefined) => !!data && diasEntre(data, hoje) < DIAS_DE_DESCANSO;
  const descansa = (a: ItemAtrasado) => recente(visto.get(chaveDoAtraso(a))) || (a.tipo === "passo" && recente(acharPasso(tarefas.find((t) => t.id === a.tarefaId), a)?.cobradoEm));
  return [...fila.filter((a) => !descansa(a)), ...fila.filter(descansa)];
}

/**
 * O lote de hoje. O que já foi escolhido hoje continua (com o que foi decidido); num dia novo, os cinco primeiros
 * da fila. Se o lote tinha menos de cinco e apareceu mais alguma coisa, ele completa.
 */
export function loteDoDia(guardado: LoteDoDia | null, tarefas: readonly Tarefa[], hoje: string): LoteDoDia {
  const deHoje = guardado?.data === hoje ? guardado : null;
  // só o de antes de hoje conta como visto: o lote de hoje ainda está sendo decidido
  const vistos = deHoje ? deHoje.vistos : [
    ...(guardado?.itens ?? []).map((a) => ({ chave: chaveDoAtraso(a), data: guardado!.data })),
    ...(guardado?.vistos ?? []),
  ].filter((v, i, a) => diasEntre(v.data, hoje) < DIAS_DE_DESCANSO && a.findIndex((x) => x.chave === v.chave) === i);
  const itens = deHoje ? deHoje.itens.filter((a) => tarefas.some((t) => t.id === a.tarefaId)) : [];
  if (itens.length < LOTE) {
    const ja = new Set(itens.map(chaveDoAtraso));
    itens.push(...comDescanso(atrasadosDe(tarefas, hoje), tarefas, vistos, hoje).filter((a) => !ja.has(chaveDoAtraso(a))).slice(0, LOTE - itens.length).map(soOAtraso));
  }
  return { v: 1, data: hoje, itens, vistos };
}

/** Mais cinco, para quem quer continuar depois dos do dia. */
export function comMaisNoLote(l: LoteDoDia, tarefas: readonly Tarefa[], hoje: string, quantos = LOTE): LoteDoDia {
  const ja = new Set(l.itens.map(chaveDoAtraso));
  const novos = comDescanso(atrasadosDe(tarefas, hoje), tarefas, l.vistos, hoje).filter((a) => !ja.has(chaveDoAtraso(a))).slice(0, quantos).map(soOAtraso);
  return novos.length ? { ...l, itens: [...l.itens, ...novos] } : l;
}

export interface ContagemDosAtrasados {
  /** Do lote: quantos são e quantos já foram decididos. */
  total: number;
  decididos: number;
  /** Dos decididos, quantos entraram no plano de hoje. */
  paraHoje: number;
  /** Fora do lote: quantos ainda estão atrasados, e quantos são passos vencidos há mais de 30 dias (os de Pendências). */
  fora: number;
  passosAntigos: number;
}

export function contarAtrasados(l: LoteDoDia, tarefas: readonly Tarefa[], hoje: string): ContagemDosAtrasados {
  const noLote = new Set(l.itens.map(chaveDoAtraso));
  const fora = atrasadosDe(tarefas, hoje).filter((a) => !noLote.has(chaveDoAtraso(a)));
  return { total: l.itens.length, decididos: l.itens.filter((a) => estaDecidido(a, tarefas, hoje)).length, paraHoje: l.itens.filter((a) => situacaoDoAtraso(a, tarefas.find((t) => t.id === a.tarefaId), hoje) === "para_hoje").length, fora: fora.length, passosAntigos: fora.filter((a) => a.antigo && a.tipo === "passo").length };
}

/** O que foi lido do navegador é entrada não confiável: tipos em lista fechada, ids e datas conferidos, tetos. */
export function normalizarLote(v: unknown): LoteDoDia | null {
  const o = obj(v);
  if (!o || o.v !== 1 || !dataReal(o.data)) return null;
  const id = (x: unknown) => (typeof x === "string" && ID_VALIDO.test(x) ? x : "");
  const itens = lista(o.itens, 60).map(obj).filter((x): x is Objeto => !!x).flatMap((x): Atrasado[] => {
    const tipo = TIPOS_DE_ATRASO.find((t) => t === x.tipo);
    const tarefaId = id(x.tarefaId);
    if (!tipo || !tarefaId || !dataReal(x.era)) return [];
    if (tipo !== "passo") return [{ tipo, tarefaId, era: x.era }];
    const registroId = id(x.registroId);
    const passoId = id(x.passoId);
    return registroId && passoId ? [{ tipo, tarefaId, registroId, passoId, era: x.era }] : [];
  });
  return {
    v: 1, data: o.data,
    itens: itens.filter((x, i, a) => a.findIndex((y) => chaveDoAtraso(y) === chaveDoAtraso(x)) === i),
    vistos: lista(o.vistos, 300).map(obj).filter((x): x is Objeto => !!x).flatMap((x) => (typeof x.chave === "string" && x.chave.length <= 300 && dataReal(x.data) ? [{ chave: x.chave, data: x.data }] : [])),
  };
}

// ---------- decidir em lote ----------

/** O que se pode decidir de vários de uma vez. Nada disto apaga: descartar guarda o passo no registro. */
export type DecisaoEmLote =
  /** Entra no plano de hoje: a data passa a ser hoje e a tarefa vira foco. O lembrete fica como está: se hoje não der, ele volta amanhã. */
  | { tipo: "hoje"; data: string }
  | { tipo: "remarcar"; data: string }
  /** Um pouco por dia: cada item vai para um dos próximos dias de trabalho. */
  | { tipo: "espalhar"; dias: readonly string[] }
  | { tipo: "sem_data" }
  | { tipo: "feito" }
  | { tipo: "descartar" }
  | { tipo: "responsavel"; nome: string };

type Alvo = Pick<Atrasado, "tipo" | "tarefaId" | "registroId" | "passoId">;

/**
 * A decisão vale para este item? O prazo de uma tarefa não vira "feito" em lote: concluir uma tarefa é uma decisão
 * própria. Descartar e passar para alguém só existem para passo.
 */
export const decisaoVale = (a: Pick<Alvo, "tipo">, d: Pick<DecisaoEmLote, "tipo">) =>
  d.tipo === "feito" ? a.tipo !== "prazo" : d.tipo === "descartar" || d.tipo === "responsavel" ? a.tipo === "passo" : true;

function comDecisao(t: Tarefa, a: Alvo, d: DecisaoEmLote, n: number, agora: string): Tarefa {
  if (!decisaoVale(a, d) || !aberta(t)) return t;
  const passo = a.tipo === "passo" ? acharPasso(t, a) : undefined;
  if (a.tipo === "passo" && (!passo || passo.feito)) return t;
  const [r, p] = [a.registroId ?? "", a.passoId ?? ""];
  const comData = (data: string | null) => (a.tipo === "prazo" ? { ...t, prazo: data } : a.tipo === "lembrete" ? comLembrete(t, data) : comPrazoDoPasso(t, r, p, data));
  switch (d.tipo) {
    case "hoje": return comFocoEm(a.tipo === "lembrete" ? t : comData(d.data), d.data);
    case "remarcar": return comData(d.data);
    case "espalhar": return d.dias.length ? comData(d.dias[n % d.dias.length]) : t;
    case "sem_data": return comData(null);
    case "feito": return a.tipo === "lembrete" ? comLembrete(t, null) : comPassoAlternado(t, r, p, true);
    case "descartar": return comPassoDescartado(t, r, p, agora);
    case "responsavel": return comPassoEditado(t, r, p, { responsavel: d.nome });
  }
}

/** As mudanças a gravar, uma por tarefa (quem grava é a tela, com um desfazer só). */
export function mudancasEmLote(itens: readonly Alvo[], d: DecisaoEmLote, agora = agoraISO()): { id: string; fn: (t: Tarefa) => Tarefa }[] {
  const valem = itens.filter((a) => decisaoVale(a, d));
  const porTarefa = new Map<string, { a: Alvo; n: number }[]>();
  // o número de cada item é o da lista inteira: espalhar não recomeça a cada tarefa
  valem.forEach((a, n) => porTarefa.set(a.tarefaId, [...(porTarefa.get(a.tarefaId) ?? []), { a, n }]));
  return [...porTarefa].map(([id, seus]) => ({ id, fn: (t: Tarefa) => seus.reduce((x, { a, n }) => comDecisao(x, a, d, n, agora), t) }));
}

/** Os próximos dias de trabalho depois de hoje, para espalhar. */
export function proximosDiasDeTrabalho(hoje: string, quantos: number, diasDeTrabalho: number[], feriados: boolean): string[] {
  const dias: string[] = [];
  for (let d = hoje; dias.length < quantos; ) dias.push((d = proximoDiaDeTrabalho(d, diasDeTrabalho, feriados)));
  return dias;
}

/** Em quantos dias espalhar: um por dia até cinco itens; daí em diante, até cinco por dia. No máximo quatro semanas de trabalho. */
export const diasParaEspalhar = (quantos: number) => Math.min(20, Math.max(Math.min(LOTE, quantos), Math.ceil(quantos / LOTE)));
