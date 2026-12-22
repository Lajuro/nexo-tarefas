// Planejar a semana com o Copilot (3.35).
//
// O prompt leva os dias de trabalho que vêm pela frente (com os compromissos da rotina e quanto sobra livre em
// cada um) e as tarefas abertas (prioridade, prazo, o que cada uma espera, passos do usuário). O Copilot devolve
// uma proposta de FOCO POR DIA: em que tarefa mexer em cada dia, o que fazer nela e por quê.
//
// O que é gravado é o foco: `tarefa.focoEm` do dia escolhido (o mesmo campo do "foco de hoje" e do "levar para
// amanhã" do fechamento do dia). No dia, a tarefa aparece sozinha no foco de hoje e na Próxima ação. Nenhum
// campo novo. O texto do plano ("o que fazer", "por quê") fica no navegador (preferência `planoDaSemana`): é
// apoio para a semana, e perder não desfaz o foco, que está nas tarefas.
// O contrato está em FORMATO; se mudar, mude o prompt, o leitor e testes/assistentes.test.mjs juntos.

import { comFocoEm } from "./acoes";
import { tamanhoDosPassos, tempoDoFocoNoDia } from "./carga-do-dia";
import { type Objeto, campo, codigo, linha, lista, lerRaiz, obj, paragrafo, refDosIds, vazio } from "./assistente";
import { dependenciasDe } from "./dependencias";
import { esperasAtivas } from "./espera";
import { type Jornada, NOME_DO_DIA, blocosDoDia, diaDaSemana, duracao, esperadoNoDia, minutosCobertos, semanaDe, somarDiasA } from "./jornada";
import { diasSemAtividade, passoEhMeu } from "./lembretes";
import { apelidosDasTarefas } from "./notas";
import { quemSouEu } from "./prompts";
import {
  type Categoria, ID_VALIDO, STATUS_ABERTOS, type Tarefa, agoraISO, dataDoPanorama, dataReal, diasAte, formatarData, hojeISO, nomeStatus, passosAbertos,
} from "./tipos";

// ---------- os dias ----------

export type QualSemana = "esta" | "proxima";

const diaDeTrabalho = (j: Jornada, data: string) => esperadoNoDia(j.config, j.dias.get(data), data) > 0;

/** Os dias de trabalho a planejar: de hoje até o fim desta semana, ou a semana que vem inteira. Folga e dia sem jornada ficam de fora. */
export function diasParaPlanejar(hoje: string, j: Jornada, qual: QualSemana): string[] {
  const dias = qual === "esta" ? semanaDe(hoje).filter((d) => d >= hoje) : semanaDe(somarDiasA(hoje, 7));
  return dias.filter((d) => diaDeTrabalho(j, d));
}

/** Esta semana, enquanto houver pelo menos dois dias de trabalho pela frente (contando hoje); senão, a que vem. */
export const semanaSugerida = (hoje: string, j: Jornada): QualSemana => (diasParaPlanejar(hoje, j, "esta").length >= 2 ? "esta" : "proxima");

/** "quarta-feira" a partir da data. */
export const nomeDoDia = (data: string) => {
  const n = NOME_DO_DIA[diaDaSemana(data)].toLowerCase();
  return /^(s[áa]bado|domingo)$/.test(n) ? n : `${n}-feira`;
};

// ---------- o prompt ----------

export const MAX_TAREFAS_NO_PLANO = 60;
/** Quantas tarefas de foco o prompt pede por dia, no máximo. */
export const MAX_FOCOS_POR_DIA = 3;

/** A foto do que foi para o prompt: os dias oferecidos e as tarefas, com o apelido de cada uma. */
export interface BaseDoPlano {
  dias: string[];
  tarefas: { apelido: string; tarefa: Tarefa }[];
  ref: string;
  /** Tarefas abertas que ficaram de fora do prompt para caber (as menos urgentes). */
  omitidas: number;
}

/** Um dia de trabalho numa linha do prompt: a jornada, os compromissos da rotina e quanto sobra livre. */
export function diaNoPrompt(j: Jornada, data: string, hoje: string, apelidoDe: (id: string | null | undefined) => string): string {
  const esperado = esperadoNoDia(j.config, j.dias.get(data), data);
  const blocos = blocosDoDia(j, data).blocos.filter((b) => b.tipo !== "pausa");
  const ocupado = minutosCobertos(blocos.filter((b) => !b.naoDeu));
  const compromissos = blocos.map((b) => {
    const dela = b.tipo === "tarefa" ? apelidoDe(b.tarefaId) : "";
    return `${b.inicio}-${b.fim} ${b.reuniao ? "reunião: " : ""}${b.titulo || (dela ? "bloco de tarefa" : "compromisso")}${dela ? ` (reservado para [${dela}])` : ""}${b.feito ? " (feito)" : b.naoDeu ? " (não deu para fazer)" : ""}`;
  });
  return `${data} (${nomeDoDia(data)}${data === hoje ? ", hoje" : ""}): jornada de ${duracao(esperado)}; ${compromissos.length ? `compromissos: ${compromissos.join("; ")}; ` : "sem compromisso marcado; "}livre: cerca de ${duracao(Math.max(0, esperado - ocupado))}`;
}

/** Quanto menor, mais urgente: o prazo manda, a prioridade desempata. */
export const urgencia = (t: Tarefa) => (t.prazo ? diasAte(t.prazo) ?? 999 : 999) * 10 - t.prioridade;

/** Uma tarefa aberta numa linha do prompt, com o que decide se ela entra no plano. */
export function tarefaNoPrompt(apelido: string, t: Tarefa, cat: Categoria | undefined, tarefas: Tarefa[], apelidoDe: (id: string) => string, hoje: string): string {
  // os dias contam a partir do "hoje" do prompt, não do relógio (o teste e a virada do dia dependem disso)
  const d = t.prazo && dataReal(t.prazo) ? Math.round((new Date(t.prazo + "T00:00:00").getTime() - new Date(hoje + "T00:00:00").getTime()) / 86400000) : null;
  const prazo = t.prazo ? `prazo ${formatarData(t.prazo)}${d == null ? "" : d < 0 ? ` (vencido há ${-d} ${d === -1 ? "dia" : "dias"})` : d === 0 ? " (hoje)" : ` (em ${d} ${d === 1 ? "dia" : "dias"})`}` : "sem prazo";
  const esperas = esperasAtivas(t);
  const dep = dependenciasDe(t, tarefas).abertas;
  const meus = passosAbertos(t).filter((x) => passoEhMeu(x.passo));
  const deOutros = passosAbertos(t).length - meus.length;
  const comPrazo = meus.filter((x) => x.passo.prazo).sort((a, b) => (a.passo.prazo! < b.passo.prazo! ? -1 : 1))[0];
  const parada = diasSemAtividade(t);
  const tamanho = tamanhoDosPassos(t);
  const extras = [
    cat?.nome || "sem categoria",
    nomeStatus(t.status),
    `prioridade ${t.prioridade}/10`,
    prazo,
    esperas.length ? `esperando ${esperas.map((e) => [e.quem, e.oQue].filter(Boolean).join(": ") || "retorno").join(" e ")} desde ${formatarData(esperas[0].desde)}` : "",
    dep.length ? `depende de ${dep.map((x) => (apelidoDe(x.id) ? `[${apelidoDe(x.id)}]` : `"${x.titulo}"`)).join(", ")}` : "",
    meus.length ? `${meus.length} ${meus.length === 1 ? "passo meu em aberto" : "passos meus em aberto"}${comPrazo ? ` (o mais próximo: "${comPrazo.passo.texto.slice(0, 90)}" até ${formatarData(comPrazo.passo.prazo)})` : `: "${meus[0].passo.texto.slice(0, 90)}"`}` : "nenhum passo meu em aberto",
    tamanho.com ? `os meus passos somam ${duracao(tamanho.minutos)}${tamanho.sem ? ` (${tamanho.sem} sem tamanho)` : ""}` : "",
    tempoDoFocoNoDia(t, hoje) ? `quero dar ${duracao(tempoDoFocoNoDia(t, hoje)!)} a ela hoje` : "",
    deOutros > 0 ? `${deOutros} com outras pessoas` : "",
    t.lembrarEm ? `lembrete de voltar em ${formatarData(t.lembrarEm)}` : "",
    parada >= 7 ? `sem atividade há ${parada} dias` : "",
    t.focoEm && t.focoEm >= hoje ? `já é foco de ${t.focoEm === hoje ? "hoje" : formatarData(t.focoEm)}` : "",
  ].filter(Boolean);
  return `[${apelido}] ${t.titulo} (${extras.join("; ")})`;
}

const FORMATO = `Responda SÓ com um bloco de código json, sem texto antes nem depois, assim:
\`\`\`json
{
  "nexo": "semana",
  "ref": "REF",
  "resumo": "a ideia da semana em até 3 frases: o que não pode escapar e o que fica para depois",
  "dias": [
    { "data": "AAAA-MM-DD", "foco": [{ "tarefa": "T3", "o_que_fazer": "o que fazer nela nesse dia, em uma frase", "por_que": "por que nesse dia" }] }
  ],
  "fica_para_depois": [{ "tarefa": "T7", "motivo": "por que pode esperar" }],
  "riscos": ["o que pode dar errado na semana, em uma frase"]
}
\`\`\`
Lista sem nada = []. Copie o valor de "ref" exatamente como está.`;

export interface PromptDaSemana { prompt: string; base: BaseDoPlano }

export function promptSemana(tarefas: Tarefa[], categorias: Categoria[], j: Jornada, dias: string[], hoje = hojeISO()): PromptDaSemana {
  const todas = apelidosDasTarefas(tarefas);
  // se há tarefa demais, vão as mais urgentes; os apelidos são dados depois do corte, para a lista do prompt ser contínua
  const escolhidas = todas.length > MAX_TAREFAS_NO_PLANO ? [...todas].sort((a, b) => urgencia(a.tarefa) - urgencia(b.tarefa)).slice(0, MAX_TAREFAS_NO_PLANO) : todas;
  const ids = new Set(escolhidas.map((x) => x.tarefa.id));
  const comApelido = todas.filter((x) => ids.has(x.tarefa.id)).map((x, i) => ({ apelido: `T${i + 1}`, tarefa: x.tarefa }));
  const apelidoDe = (id: string | null | undefined) => comApelido.find((x) => x.tarefa.id === id)?.apelido ?? "";
  const base: BaseDoPlano = { dias, tarefas: comApelido, ref: refDosIds([...dias, ...comApelido.map((x) => x.tarefa.id)]), omitidas: todas.length - comApelido.length };

  const prompt = `Você é meu assistente de organização de trabalho. Quero planejar os próximos dias de trabalho: em que tarefa eu devo focar em cada dia, o que fazer nela e por quê. Você só PROPÕE: eu confiro e ajusto antes de valer.
${quemSouEu()}
Hoje é ${formatarData(hoje)} (${nomeDoDia(hoje)}).

=== DIAS A PLANEJAR ===
${dias.map((d) => diaNoPrompt(j, d, hoje, apelidoDe)).join("\n")}

=== TAREFAS ABERTAS (${comApelido.length}${base.omitidas ? `; outras ${base.omitidas}, menos urgentes, ficaram de fora para caber` : ""}) ===
${comApelido.map(({ apelido, tarefa }) => tarefaNoPrompt(apelido, tarefa, categorias.find((c) => c.id === tarefa.categoriaId), tarefas, apelidoDe, hoje)).join("\n") || "Nenhuma"}

=== COMO PLANEJAR ===
- No máximo ${MAX_FOCOS_POR_DIA} tarefas de foco por dia; em dia com pouco tempo livre, 1 ou 2. Dia sem nada é melhor do que dia impossível.
- Conte o tempo: quando a tarefa diz quanto os meus passos somam, ou quanto quero dar a ela, use isso; sem dizer, conte 1h. A soma do dia não passa do tempo livre dele.
- Cada tarefa aparece em UM dia só: o dia em que eu devo mexer nela. Se ela pede mais de um dia, ponha no primeiro e diga isso em "o_que_fazer".
- Prazo manda: o que vence ou já venceu vem antes. Depois, prioridade (10 é a mais urgente).
- Tarefa que espera alguém ou depende de outra só entra se houver o que eu faça: cobrar, preparar o que vem depois. Diga qual é a ação.
- Tarefa que depende de outra aberta vem depois dela.
- Bloco "reservado para [T...]" quer dizer que eu já separei aquele horário para a tarefa: aproveite.
- "o_que_fazer" é concreto: parta dos passos meus em aberto quando houver.
- O que não cabe na semana vai para "fica_para_depois", com o motivo. Não precisa citar todas: só as que alguém esperaria ver na semana.

Regras:
- Responda em português do Brasil.
- Use SOMENTE os dias e as tarefas acima, com os códigos exatamente como estão. Não invente tarefa, prazo nem compromisso.

=== FORMATO DA RESPOSTA ===
${FORMATO.replace("REF", base.ref)}`;
  return { prompt, base };
}

// ---------- a resposta colada ----------

export interface FocoPlanejado {
  chave: string;
  tarefaId: string;
  /** O dia proposto (um dos dias oferecidos no prompt). */
  data: string;
  oQue: string;
  porQue: string;
}

export interface LeituraDaSemana {
  ok: boolean;
  erro: string;
  resumo: string;
  focos: FocoPlanejado[];
  depois: { tarefaId: string; motivo: string }[];
  riscos: string[];
  avisos: string[];
}

/** Lê a resposta do plano. `base` é a foto do prompt; `agora` são as tarefas como estão: tarefa que fechou nesse meio tempo sai. */
export function lerSemana(resposta: string, base: BaseDoPlano, agora: Tarefa[], prompt?: string): LeituraDaSemana {
  const falha = (erro: string): LeituraDaSemana => ({ ok: false, erro, resumo: "", focos: [], depois: [], riscos: [], avisos: [] });
  const lido = lerRaiz(resposta, "semana", prompt);
  if (!lido.ok) return falha(lido.erro);
  const r = lido.raiz;
  const ref = linha(r.ref, 40);
  if (ref && ref !== base.ref)
    return falha("Esta resposta foi feita para outra lista de dias ou de tarefas. Copie o prompt de novo, cole no Copilot e traga a resposta nova.");

  const porApelido = new Map(base.tarefas.map((x) => [x.apelido, x.tarefa.id]));
  const abertas = new Set(agora.filter((t) => STATUS_ABERTOS.includes(t.status)).map((t) => t.id));
  const idDe = (v: unknown) => {
    const id = porApelido.get(codigo(v, "T"));
    return id && abertas.has(id) ? id : "";
  };
  const avisos: string[] = [];
  if (!ref) avisos.push("A resposta veio sem a conferência da lista. Confira se cada tarefa mostrada é mesmo a que o Copilot quis dizer.");
  let semDia = 0;
  let semTarefa = 0;
  let repetidas = 0;
  const vistas = new Set<string>();
  const focos: FocoPlanejado[] = [];
  for (const d of lista(campo(r, ["dias", "plano", "semana"]), 14).map(obj).filter((x): x is Objeto => !!x)) {
    const data = dataDoPanorama(campo(d, ["data", "dia"]));
    const itens = lista(campo(d, ["foco", "focos", "tarefas"]), 8).map((x) => (typeof x === "string" ? ({ tarefa: x } as Objeto) : obj(x))).filter((x): x is Objeto => !!x);
    if (!data || !base.dias.includes(data)) { semDia += itens.length; continue; }
    for (const o of itens) {
      const tarefaId = idDe(campo(o, ["tarefa", "codigo", "id"]));
      if (!tarefaId) { semTarefa++; continue; }
      if (vistas.has(tarefaId)) { repetidas++; continue; }
      vistas.add(tarefaId);
      focos.push({ chave: `f:${tarefaId}`, tarefaId, data, oQue: linha(campo(o, ["o_que_fazer", "oQueFazer", "acao", "fazer"]), 400), porQue: linha(campo(o, ["por_que", "porque", "motivo"]), 300) });
    }
  }
  const depois = lista(campo(r, ["fica_para_depois", "depois", "adiar"]), 60)
    .map((x) => (typeof x === "string" ? ({ tarefa: x } as Objeto) : obj(x)))
    .filter((x): x is Objeto => !!x)
    .map((o) => ({ tarefaId: idDe(campo(o, ["tarefa", "codigo", "id"])), motivo: linha(campo(o, ["motivo", "por_que", "porque"]), 300) }))
    .filter((x) => x.tarefaId && !vistas.has(x.tarefaId))
    .filter((x, i, a) => a.findIndex((y) => y.tarefaId === x.tarefaId) === i);
  const riscos = lista(r.riscos, 10).map((x) => linha(obj(x) ? campo(obj(x)!, ["texto", "risco"]) : x, 300)).filter((s) => !vazio(s));
  if (semDia) avisos.push(semDia === 1 ? "1 item veio num dia que não estava entre os dias a planejar: ficou de fora." : `${semDia} itens vieram em dias que não estavam entre os dias a planejar: ficaram de fora.`);
  if (semTarefa) avisos.push(semTarefa === 1 ? "1 item citava uma tarefa que não existe na lista ou que já foi fechada: ficou de fora." : `${semTarefa} itens citavam tarefas que não existem na lista ou que já foram fechadas: ficaram de fora.`);
  if (repetidas) avisos.push(repetidas === 1 ? "1 tarefa apareceu em mais de um dia: vale o primeiro." : `${repetidas} repetições: tarefa que apareceu em mais de um dia vale no primeiro.`);
  if (!focos.length) return falha(avisos.length ? `Não sobrou nenhum foco para planejar. ${avisos.join(" ")}` : "A resposta não trouxe nenhum foco em nenhum dia. Peça ao Copilot para seguir o formato do prompt e cole de novo.");
  return { ok: true, erro: "", resumo: paragrafo(r.resumo, 900), focos, depois, riscos, avisos };
}

// ---------- aplicar ----------

/** A tarefa com o foco no dia planejado. É o mesmo campo do foco de hoje: no dia, ela aparece sozinha no foco. */
export const comFocoPlanejado = (t: Tarefa, data: string): Tarefa => (dataReal(data) && t.focoEm !== data ? comFocoEm(t, data) : t);

// ---------- o plano guardado no navegador ----------

export interface ItemDoPlano { tarefaId: string; data: string; oQue: string; porQue: string }

export interface PlanoDaSemana {
  v: 1;
  feitoEm: string;
  dias: string[];
  resumo: string;
  riscos: string[];
  itens: ItemDoPlano[];
  depois: { tarefaId: string; motivo: string }[];
}

/** O plano como fica guardado: os focos aplicados (com o dia que o usuário deixou na prévia) e o resto da resposta. */
export function planoAplicado(l: LeituraDaSemana, base: BaseDoPlano, aplicados: readonly { foco: FocoPlanejado; data: string }[], agora = agoraISO()): PlanoDaSemana {
  return {
    v: 1, feitoEm: agora, dias: base.dias, resumo: l.resumo, riscos: l.riscos,
    itens: aplicados.map(({ foco, data }) => ({ tarefaId: foco.tarefaId, data, oQue: foco.oQue, porQue: foco.porQue })),
    depois: l.depois,
  };
}

/** O que foi lido do navegador é entrada não confiável: datas de verdade, ids no formato do app, tetos de tamanho. Forma torta = sem plano. */
export function normalizarPlanoDaSemana(v: unknown): PlanoDaSemana | null {
  const o = obj(v);
  if (!o || o.v !== 1) return null;
  const dias = lista(o.dias, 14).filter(dataReal).sort();
  const id = (x: unknown) => (typeof x === "string" && ID_VALIDO.test(x) ? x : "");
  const itens = lista(o.itens, 80)
    .map(obj)
    .filter((x): x is Objeto => !!x)
    .map((x) => ({ tarefaId: id(x.tarefaId), data: dataReal(x.data) ? x.data : "", oQue: linha(x.oQue, 400), porQue: linha(x.porQue, 300) }))
    .filter((x) => x.tarefaId && x.data);
  if (!dias.length || !itens.length) return null;
  return {
    v: 1,
    feitoEm: linha(o.feitoEm, 40),
    dias,
    resumo: paragrafo(o.resumo, 900),
    riscos: lista(o.riscos, 10).map((x) => linha(x, 300)).filter(Boolean),
    itens,
    depois: lista(o.depois, 60).map(obj).filter((x): x is Objeto => !!x).map((x) => ({ tarefaId: id(x.tarefaId), motivo: linha(x.motivo, 300) })).filter((x) => x.tarefaId),
  };
}

/** O plano ainda fala de dias que não passaram. */
export const planoVale = (p: PlanoDaSemana | null, hoje: string): p is PlanoDaSemana => !!p && p.dias[p.dias.length - 1] >= hoje;

/** O que o plano diz para fazer numa tarefa, se ela continua como foco do dia planejado (o usuário pode ter mudado o foco depois). */
export function doPlano(p: PlanoDaSemana | null, t: Pick<Tarefa, "id" | "focoEm">, hoje: string): ItemDoPlano | null {
  if (!planoVale(p, hoje)) return null;
  return p.itens.find((i) => i.tarefaId === t.id && i.data === t.focoEm) ?? null;
}

/** O plano em texto simples, para copiar (para o gestor, para um bloco de notas). */
export function textoDoPlano(p: PlanoDaSemana, tarefas: Tarefa[]): string {
  const titulo = (id: string) => tarefas.find((t) => t.id === id)?.titulo ?? "(tarefa que não existe mais)";
  const L = [`Plano de ${formatarData(p.dias[0])} a ${formatarData(p.dias[p.dias.length - 1])}`];
  if (p.resumo) L.push("", p.resumo);
  for (const d of p.dias) {
    const itens = p.itens.filter((i) => i.data === d);
    L.push("", `${nomeDoDia(d)}, ${formatarData(d, false)}`);
    if (!itens.length) L.push("- sem foco planejado");
    for (const i of itens) L.push(`- ${titulo(i.tarefaId)}${i.oQue ? `: ${i.oQue}` : ""}`);
  }
  if (p.depois.length) L.push("", "Fica para depois:", ...p.depois.map((x) => `- ${titulo(x.tarefaId)}${x.motivo ? ` (${x.motivo})` : ""}`));
  if (p.riscos.length) L.push("", "Riscos da semana:", ...p.riscos.map((r) => `- ${r}`));
  return L.join("\n");
}
