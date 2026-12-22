// O dia numa lista só (4.4): "Agora", "Depois" e "Se sobrar tempo".
//
// Até a 4.3 a tela Hoje respondia "o que eu faço?" em quatro blocos que não se conheciam: a Próxima ação, "Precisa de
// você", o Foco e a rotina. A mesma tarefa aparecia em todos, e o que a pessoa escolheu ficava embaixo do que gritava.
// Aqui os quatro viram uma sequência, e a regra é uma: CADA TAREFA APARECE UMA VEZ, no primeiro lugar que a pede.
//
//   Agora            a próxima ação (lib/proxima-acao.ts). O que está nela sai do resto.
//   Depois           o que foi marcado ou escolhido para hoje, pela hora: blocos da rotina, reuniões e focos. O bloco de
//                    um foco É a linha do foco; foco sem bloco entra na hora em que caberia (`sugerido`). O que vence
//                    hoje e o que não tem hora fica no fim, sem horário.
//   Se sobrar tempo  o que pede atenção e não está no dia. Com pouco ali, sugestões para adiantar.
//
// Função pura: só organiza o que recebe. Testada em testes/lista-do-dia.test.mjs.

import { type CargaDoDia, type CargaDoFoco, encaixarFocos } from "./carga-do-dia";
import { type Jornada, type ReuniaoDoDia, duracao, emHora, emMinutos, reunioesDoDia, tarefaDaReuniao } from "./jornada";
import { type GrupoDeLembretes, type SugestaoFoco, aberta, passoEhMeu, sugestoesDeFoco } from "./lembretes";
import { ehNotaDosAvulsos } from "./passos";
import type { Acao } from "./proxima-acao";
import { type BlocoDaJornada, type Tarefa, dataLocal } from "./tipos";

/** tarefa: um foco ou um bloco de tarefa · prazo: vence hoje e não é foco · repete: outro horário de uma tarefa que já está na lista */
export type TipoDaLinha = "tarefa" | "reuniao" | "atividade" | "pausa" | "prazo" | "repete";

export interface LinhaDoDia {
  /** Estável entre um desenho e outro: a linha desliza em vez de sumir e voltar. */
  chave: string;
  tipo: TipoDaLinha;
  /** "HH:MM", ou null para o que não tem hora. */
  inicio: string | null;
  fim: string | null;
  /** A hora não está na rotina: é onde o foco caberia. */
  sugerido: boolean;
  /** Onde ele caberia, na hora exata e inteiro: é o que o clique na hora sugerida reserva. */
  pedacos?: BlocoDaJornada[];
  /** O bloco é o de agora (e o topo da tela mostra outra coisa). */
  emAndamento: boolean;
  bloco?: BlocoDaJornada;
  tarefa?: Tarefa;
  /** Presente quando a tarefa é foco de hoje. */
  foco?: CargaDoFoco;
  reuniao?: ReuniaoDoDia;
  /** Os lembretes da tarefa, para a linha dizer o que pesa sem repetir a tarefa em outro bloco. */
  grupo?: GrupoDeLembretes;
  /** O foco não achou lugar no que resta do dia. */
  naoCoube: boolean;
}

export interface FeitoNoDia {
  chave: string;
  titulo: string;
  tarefa?: Tarefa;
  /** "concluída", "2 passos", "1 registro", "das 08:00 às 10:00" */
  partes: string[];
  concluida: boolean;
}

export interface ListaDoDia {
  depois: LinhaDoDia[];
  /** O que pede atenção e não está no dia. */
  sobrar: GrupoDeLembretes[];
  /** Tarefas para adiantar, quando há pouco pedindo atenção e o dia tem folga. */
  adiantar: SugestaoFoco[];
  /** O que é só "bom saber", e não está no dia. */
  deOlho: GrupoDeLembretes[];
  feito: FeitoNoDia[];
  /** Quantas coisas ainda há para fazer hoje: a de agora e as de depois, sem pausa nem horário repetido. */
  pelaFrente: number;
}

export interface EntradaDaLista {
  hoje: string;
  agoraMin: number;
  tarefas: readonly Tarefa[];
  jornada: Jornada;
  /** Os blocos do plano de hoje. */
  blocos: readonly BlocoDaJornada[];
  carga: CargaDoDia;
  /** Os lembretes de agora, por tarefa, já sem os adiados. */
  grupos: readonly GrupoDeLembretes[];
  /** O que está no topo da tela, ou null (nada, ou bloco escondido). */
  agora: Acao | null;
  /** A pausa de agora aparece junto de "Agora". */
  pausaNoTopo: boolean;
}

/** Abaixo disto em "Se sobrar tempo", entram sugestões para adiantar. */
export const MINIMO_EM_SOBRAR = 3;
const QUINZE = 15;
/** O que se faz com o app, não com uma tarefa. */
const DO_APP = ["planejar", "fechar", "sugestao"];

/** A hora sugerida vai em quartos de hora: a conta exata mudaria a cada minuto e daria uma precisão que não existe. */
const emQuartos = (inicio: number, fim: number) => {
  const q = Math.ceil(inicio / QUINZE) * QUINZE;
  return q < fim ? q : inicio;
};

export function listaDoDia(e: EntradaDaLista): ListaDoDia {
  const { hoje, agoraMin, carga, agora } = e;
  const porId = new Map(e.tarefas.map((t) => [t.id, t]));
  const grupoDe = new Map(e.grupos.filter((g) => g.tarefaId).map((g) => [g.tarefaId, g]));
  const focoDe = new Map(carga.focos.map((f) => [f.tarefa.id, f]));
  const reuniaoDe = new Map(reunioesDoDia([...e.blocos], agoraMin).map((r) => [r.bloco.id, r]));
  // a reunião fala DE uma tarefa, mas não é o trabalho nela: a tarefa continua tendo a linha dela
  const noTopo = agora?.tarefaId && !agora.tipo.startsWith("reuniao") ? agora.tarefaId : null;
  const jaEsta = new Set<string>(noTopo ? [noTopo] : []);
  const comHora: (LinhaDoDia & { min: number })[] = [];
  const linha = (l: Partial<LinhaDoDia> & Pick<LinhaDoDia, "chave" | "tipo">): LinhaDoDia => ({ inicio: null, fim: null, sugerido: false, emAndamento: false, naoCoube: false, ...l });
  const daTarefa = (t: Tarefa) => ({ tarefa: t, foco: focoDe.get(t.id), grupo: grupoDe.get(t.id) });

  // 1. o que tem hora na rotina e ainda não passou
  const porVir = e.blocos
    .filter((b) => !b.feito && !b.naoDeu && emMinutos(b.fim) > agoraMin && b.id !== agora?.blocoId)
    .sort((a, b) => a.inicio.localeCompare(b.inicio) || a.fim.localeCompare(b.fim));
  for (const b of porVir) {
    const min = emMinutos(b.inicio);
    const emAndamento = min <= agoraMin;
    if (b.tipo === "pausa" && emAndamento && e.pausaNoTopo) continue;
    const base = { inicio: b.inicio, fim: b.fim, emAndamento, bloco: b, min };
    const reuniao = reuniaoDe.get(b.id);
    if (reuniao) {
      comHora.push({ ...linha({ chave: `bloco:${b.id}`, tipo: "reuniao", reuniao, tarefa: porId.get(tarefaDaReuniao(b) ?? "") }), ...base });
      continue;
    }
    const t = b.tipo === "tarefa" && b.tarefaId ? porId.get(b.tarefaId) : undefined;
    if (!t || !aberta(t)) comHora.push({ ...linha({ chave: `bloco:${b.id}`, tipo: b.tipo === "pausa" ? "pausa" : "atividade" }), ...base });
    else if (jaEsta.has(t.id)) comHora.push({ ...linha({ chave: `bloco:${b.id}`, tipo: "repete", tarefa: t }), ...base });
    else {
      jaEsta.add(t.id);
      comHora.push({ ...linha({ chave: `tarefa:${t.id}`, tipo: "tarefa", ...daTarefa(t) }), ...base });
    }
  }

  // 2. os focos sem hora entram onde caberiam. O de agora é encaixado primeiro, porque é ele que ocupa o próximo horário
  const emOrdem = [...carga.focos].sort((a, b) => Number(b.tarefa.id === noTopo) - Number(a.tarefa.id === noTopo));
  const encaixe = encaixarFocos({ ...carga, focos: emOrdem }, e.jornada, undefined, noTopo ?? undefined);
  const semHora: LinhaDoDia[] = [];
  for (const f of carga.focos) {
    if (jaEsta.has(f.tarefa.id)) continue;
    jaEsta.add(f.tarefa.id);
    const base = { chave: `tarefa:${f.tarefa.id}`, tipo: "tarefa" as const, ...daTarefa(f.tarefa) };
    const pedacos = encaixe.blocos.filter((b) => b.tarefaId === f.tarefa.id);
    const lugar = pedacos[0];
    if (!lugar) {
      semHora.push(linha({ ...base, naoCoube: !!carga.janela && f.semHorario > 0 }));
      continue;
    }
    const min = emQuartos(emMinutos(lugar.inicio), emMinutos(lugar.fim));
    comHora.push({ ...linha({ ...base, inicio: emHora(min), fim: lugar.fim, sugerido: true, pedacos }), min: emMinutos(lugar.inicio) });
  }

  // 3. o que vence hoje e não é foco: não dá para deixar para "se sobrar tempo"
  const venceHoje = e.grupos
    .filter((g) => !g.modeloId && !jaEsta.has(g.tarefaId) && porId.has(g.tarefaId) && g.lembretes.some((l) => l.tipo === "prazo_hoje" || (l.tipo === "passo_hoje" && passoDoLembreteEhMeu(porId.get(g.tarefaId)!, l))))
    .map((g) => {
      jaEsta.add(g.tarefaId);
      return linha({ chave: `tarefa:${g.tarefaId}`, tipo: "prazo", tarefa: porId.get(g.tarefaId), grupo: g });
    });

  comHora.sort((a, b) => a.min - b.min || Number(a.sugerido) - Number(b.sugerido));
  const depois = [
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    ...comHora.map(({ min, ...l }): LinhaDoDia => l),
    ...venceHoje,
    // o que já andou hoje vem por último: é o que menos precisa ser visto
    ...semHora.sort((a, b) => Number(!!a.foco?.andou) - Number(!!b.foco?.andou)),
  ];

  // 4. o resto do que pede atenção
  const foraDoDia = e.grupos.filter((g) => !g.tarefaId || !jaEsta.has(g.tarefaId));
  const sobrar = foraDoDia.filter((g) => g.gravidade !== "info");
  const temFolga = !["nao-cabe", "justo", "sem-expediente"].includes(carga.estado);
  const faltam = MINIMO_EM_SOBRAR - sobrar.length;
  const pedindo = new Set(sobrar.map((g) => g.tarefaId));
  const adiantar = temFolga && faltam > 0
    ? sugestoesDeFoco(e.tarefas.filter((t) => !jaEsta.has(t.id) && !pedindo.has(t.id) && (t.status === "a_fazer" || t.status === "em_andamento") && !(t.focoEm && t.focoEm > hoje)), faltam)
    : [];
  const adiantadas = new Set(adiantar.map((s) => s.tarefa.id));
  const deOlho = foraDoDia.filter((g) => g.gravidade === "info" && !adiantadas.has(g.tarefaId));

  return {
    depois, sobrar, adiantar, deOlho, feito: feitoNoDia(e.tarefas, e.blocos, hoje),
    pelaFrente: depois.filter((l) => l.tipo !== "pausa" && l.tipo !== "repete" && !(l.foco?.andou && !l.foco.semHorario && !l.bloco)).length + (agora && !DO_APP.includes(agora.tipo) ? 1 : 0),
  };
}

function passoDoLembreteEhMeu(t: Tarefa, l: { registroId?: string; passoId?: string }): boolean {
  const p = t.registros.find((r) => r.id === l.registroId)?.proximosPassos.find((x) => x.id === l.passoId);
  return !!p && passoEhMeu(p);
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** O que já saiu hoje, uma linha por tarefa (e uma por atividade da rotina cumprida). */
export function feitoNoDia(tarefas: readonly Tarefa[], blocos: readonly BlocoDaJornada[], hoje: string): FeitoNoDia[] {
  const out: FeitoNoDia[] = [];
  const cumpridos = blocos.filter((b) => b.feito && b.tipo !== "pausa");
  const minutos = (l: readonly BlocoDaJornada[]) => l.reduce((n, b) => n + emMinutos(b.fim) - emMinutos(b.inicio), 0);
  for (const t of tarefas) {
    const concluida = t.status === "concluida" && !!t.concluidaEm && dataLocal(t.concluidaEm) === hoje;
    let passos = 0, registros = 0;
    for (const r of t.registros) {
      // a nota que só guarda passos anotados direto não é coisa feita
      if (r.tipo !== "marco" && r.data === hoje && !ehNotaDosAvulsos(r)) registros++;
      for (const p of r.proximosPassos) if (p.feito && p.feitoEm && dataLocal(p.feitoEm) === hoje) passos++;
    }
    const naRotina = minutos(cumpridos.filter((b) => b.tarefaId === t.id));
    if (!concluida && !passos && !registros && !naRotina) continue;
    out.push({
      chave: t.id, titulo: t.titulo, tarefa: t, concluida,
      partes: [concluida ? "concluída" : "", passos ? plural(passos, "passo", "passos") : "", registros ? plural(registros, "registro", "registros") : "", naRotina ? `${duracao(naRotina)} na rotina` : ""].filter(Boolean),
    });
  }
  out.sort((a, b) => Number(b.concluida) - Number(a.concluida));
  for (const b of cumpridos)
    if (!b.tarefaId || !tarefas.some((t) => t.id === b.tarefaId))
      out.push({ chave: `bloco:${b.id}`, titulo: b.titulo || "Atividade", partes: [`das ${b.inicio} às ${b.fim}`], concluida: false });
  return out;
}
