// Revisar a semana com o Copilot (3.38).
//
// A Revisão semanal de sempre (app/revisao) é uma passada tarefa por tarefa. Esta é a outra metade: olhar a
// semana de cima. O prompt leva só fatos que estão nos dados (o que foi concluído, o que andou, o que está
// travado, o que ficou sem movimento, as decisões, o ritmo dos dias planejados e fechados, o que tinha sido
// planejado e o que a revisão passada combinou mudar). O Copilot devolve três listas: o que ANDOU, o que
// EMPERROU (com uma ação pequena para destravar) e o que MUDAR na próxima semana.
//
// O que é gravado: só o que o usuário marcar na prévia. A ação sugerida para uma tarefa que emperrou vira um
// passo dela (desmarcada por padrão: é ideia do Copilot, não decisão). A revisão inteira pode ser guardada como
// página (dado, para comparar semanas). O texto da última revisão fica no navegador (preferência
// `revisaoDaSemana`): é ele que abre a tela de Revisão e que vai no prompt da semana seguinte como "o que eu
// combinei mudar". Nenhum campo novo, e nenhum status, prazo ou prioridade muda por aqui.
// O contrato está em FORMATO; se mudar, mude o prompt, o leitor e testes/revisao-semana.test.mjs juntos.

import { type Objeto, campo, codigo, linha, lista, lerRaiz, obj, paragrafo, plural, refDosIds, vazio } from "./assistente";
import { type EmDia } from "./dia";
import { contarNoPeriodo } from "./habito";
import { type Jornada, somarDiasA } from "./jornada";
import { dataLocal, diasSemAtividade } from "./lembretes";
import { type PlanoDaSemana, nomeDoDia, tarefaNoPrompt, urgencia } from "./semana";
import { comPassoAvulso, separarPassosNovos } from "./passos";
import { quemSouEu } from "./prompts";
import { resumoDoPeriodo } from "./resumo-periodo";
import { type Categoria, ID_VALIDO, type Pagina, type Pessoa, STATUS_ABERTOS, type Tarefa, agoraISO, dataReal, formatarData, hojeISO, normalizarPagina } from "./tipos";

/** A revisão olha os últimos sete dias, contando hoje. */
export const DIAS_DA_REVISAO = 7;
export const MAX_TAREFAS_NA_REVISAO = 30;
export const MAX_ANDOU = 12;
export const MAX_EMPERROU = 8;
export const MAX_MUDAR = 5;

export const periodoDaRevisao = (hoje: string) => ({ de: somarDiasA(hoje, -(DIAS_DA_REVISAO - 1)), ate: hoje });

const aberta = (t: Tarefa) => STATUS_ABERTOS.includes(t.status);
const curto = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

// ---------- o prompt ----------

/** A foto do que foi para o prompt: o período e as tarefas, com o código de cada uma. */
export interface BaseDaRevisao {
  de: string;
  ate: string;
  tarefas: { apelido: string; tarefa: Tarefa }[];
  ref: string;
  /** Tarefas abertas que ficaram de fora do prompt para caber. */
  omitidas: number;
}

export interface EntradaDaRevisao {
  tarefas: Tarefa[];
  categorias: Categoria[];
  jornada: Jornada;
  /** O indicador "em dia" de agora (lib/dia.ts). */
  emDia: EmDia;
  /** A revisão anterior guardada neste navegador: o que foi combinado mudar entra no prompt. */
  anterior?: RevisaoDaSemana | null;
  /** O plano da semana guardado neste navegador (3.35), para comparar o planejado com o que aconteceu. */
  plano?: PlanoDaSemana | null;
  hoje?: string;
}

const FORMATO = `Responda SÓ com um bloco de código json, sem texto antes nem depois, assim:
\`\`\`json
{
  "nexo": "revisao",
  "ref": "REF",
  "resumo": "a semana em até 3 frases: o que mais andou, o que mais pesa e o tom geral",
  "andou": [{ "tarefa": "T1", "o_que": "o que avançou nela, em uma frase" }],
  "emperrou": [{ "tarefa": "T2", "por_que": "por que emperrou, pelo que está nos dados", "sugestao": "uma ação pequena e concreta para destravar" }],
  "mudar": [{ "o_que": "uma coisa para eu fazer diferente na próxima semana", "por_que": "o que na semana mostra isso" }],
  "sobre_o_combinado": "se havia combinados da revisão passada: o que foi cumprido e o que não foi. Sem combinados, \\"\\""
}
\`\`\`
Lista sem nada = []. Copie o valor de "ref" exatamente como está.`;

export interface PromptDaRevisao { prompt: string; base: BaseDaRevisao }

export function promptRevisao(e: EntradaDaRevisao): PromptDaRevisao {
  const hoje = e.hoje ?? hojeISO();
  const { de, ate } = periodoDaRevisao(hoje);
  const r = resumoDoPeriodo(e.tarefas, de, ate, new Date(`${hoje}T12:00:00`));

  // entram as abertas e as que foram concluídas no período; se há tarefa demais, ficam as que se mexeram e as mais urgentes
  const mexeu = new Set([...r.concluidas, ...r.andou.map((a) => a.tarefa), ...r.travou.map((x) => x.tarefa)].map((t) => t.id));
  const candidatas = e.tarefas.filter((t) => aberta(t) || mexeu.has(t.id)).sort((a, b) => a.criadaEm.localeCompare(b.criadaEm) || a.id.localeCompare(b.id));
  const escolhidas = candidatas.length > MAX_TAREFAS_NA_REVISAO
    ? [...candidatas].sort((a, b) => Number(mexeu.has(b.id)) - Number(mexeu.has(a.id)) || urgencia(a) - urgencia(b)).slice(0, MAX_TAREFAS_NA_REVISAO)
    : candidatas;
  const ids = new Set(escolhidas.map((t) => t.id));
  const comApelido = candidatas.filter((t) => ids.has(t.id)).map((tarefa, i) => ({ apelido: `T${i + 1}`, tarefa }));
  const apelidoDe = (id: string | null | undefined) => comApelido.find((x) => x.tarefa.id === id)?.apelido ?? "";
  const cod = (t: Tarefa) => (apelidoDe(t.id) ? `[${apelidoDe(t.id)}] ` : "");
  const base: BaseDaRevisao = {
    de, ate, tarefas: comApelido, ref: refDosIds([de, ate, ...comApelido.map((x) => x.tarefa.id)]),
    omitidas: candidatas.length - comApelido.length,
  };

  const paradas = comApelido.filter(({ tarefa: t }) => aberta(t) && !mexeu.has(t.id) && (t.status === "a_fazer" || t.status === "em_andamento"));
  const ritmo = contarNoPeriodo(e.jornada, de, ate);
  const secoes: string[] = [];
  const secao = (titulo: string, linhas: string[], vazia = "Nada.") => secoes.push(`=== ${titulo} ===\n${linhas.length ? linhas.join("\n") : vazia}`);

  secao("NÚMEROS DO PERÍODO", [
    `${plural(r.numeros.registros, "registro", "registros")} (${plural(r.numeros.reunioes, "reunião", "reuniões")}), ${plural(r.numeros.passos, "passo concluído", "passos concluídos")}, ${plural(r.numeros.concluidas, "tarefa concluída", "tarefas concluídas")}.`,
  ]);
  secao("O QUE FOI CONCLUÍDO", r.concluidas.slice(0, 15).map((t) => `${cod(t)}${t.titulo}`), "Nenhuma tarefa concluída.");
  secao("O QUE TEVE MOVIMENTO", r.andou.slice(0, 20).map((a) => {
    const partes = [a.registros ? plural(a.registros, "registro", "registros") : "", a.passosFeitos ? plural(a.passosFeitos, "passo concluído", "passos concluídos") : ""].filter(Boolean).join(", ");
    return `${cod(a.tarefa)}${a.tarefa.titulo}: ${partes}.${a.ultimo ? ` Último registro: ${curto(a.ultimo, 160)}` : ""}`;
  }), "Nenhuma tarefa teve registro ou passo concluído.");
  secao("O QUE ESTÁ TRAVADO AGORA", r.travou.slice(0, 15).map((x) => `${cod(x.tarefa)}${x.tarefa.titulo}: ${curto(x.motivo, 220)}`), "Nada bloqueado nem aguardando.");
  secao("ABERTAS SEM MOVIMENTO NO PERÍODO", paradas.slice(0, 15).map(({ apelido, tarefa: t }) => `[${apelido}] ${t.titulo} (sem atividade há ${plural(diasSemAtividade(t), "dia", "dias")}; prioridade ${t.prioridade}/10)`), "Nenhuma.");
  if (r.decisoes.length) secao("DECISÕES DO PERÍODO", r.decisoes.slice(0, 12).map((d) => `- ${curto(d.texto, 200)} (${apelidoDe(d.tarefaId) ? `[${apelidoDe(d.tarefaId)}]` : d.tarefaTitulo})`));
  if (r.precisaDeDecisao.length) secao("IMPEDIMENTOS ESCRITOS NO PERÍODO", r.precisaDeDecisao.slice(0, 10).map((x) => `- ${cod(x.tarefa)}${curto(x.texto, 200)}`));

  const itensDoPlano = (e.plano?.itens ?? []).filter((i) => i.data >= de && i.data <= ate);
  if (itensDoPlano.length)
    secao("O QUE EU TINHA PLANEJADO PARA ESTES DIAS", itensDoPlano.slice(0, 15).map((i) => {
      const t = e.tarefas.find((x) => x.id === i.tarefaId);
      if (!t) return "";
      const mexi = t.registros.some((x) => x.tipo !== "marco" && x.data === i.data) || t.registros.some((x) => x.proximosPassos.some((p) => p.feito && dataLocal(p.feitoEm) === i.data));
      return `${formatarData(i.data, false)} (${nomeDoDia(i.data)}): ${cod(t)}${t.titulo}${i.oQue ? `: ${curto(i.oQue, 120)}` : ""} → ${!aberta(t) ? "tarefa fechada" : mexi ? "teve registro nesse dia" : "sem registro nesse dia"}`;
    }).filter(Boolean));

  secao("MEU RITMO", [
    ritmo.deTrabalho
      ? `Dos ${plural(ritmo.deTrabalho, "dia de trabalho", "dias de trabalho")} do período, comecei o dia planejando em ${ritmo.planejou} e fechei o dia em ${ritmo.fechou}.`
      : "Não houve dia de trabalho no período.",
    e.emDia.abertas ? `Hoje, ${e.emDia.emDia} de ${plural(e.emDia.abertas, "tarefa aberta está", "tarefas abertas estão")} em dia (sem nada que o app precise me perguntar).` : "",
  ].filter(Boolean));

  const combinados = e.anterior?.mudar ?? [];
  if (e.anterior && combinados.length)
    secao(`O QUE EU COMBINEI MUDAR NA REVISÃO PASSADA (${formatarData(e.anterior.ate)})`, combinados.map((m) => `- ${curto(m.oQue, 240)}`));

  const abertas = comApelido.filter((x) => aberta(x.tarefa));
  secao(`TAREFAS ABERTAS (${abertas.length}${base.omitidas ? `; outras ${base.omitidas} ficaram de fora para caber` : ""})`,
    abertas.map(({ apelido, tarefa }) => tarefaNoPrompt(apelido, tarefa, e.categorias.find((c) => c.id === tarefa.categoriaId), e.tarefas, (id) => apelidoDe(id), hoje)), "Nenhuma");

  const prompt = `Você é meu assistente de organização de trabalho. Quero revisar a minha semana: o que andou, o que emperrou e o que eu devo mudar na próxima. Você só PROPÕE: eu confiro antes de guardar.
${quemSouEu()}
Hoje é ${formatarData(hoje)} (${nomeDoDia(hoje)}). O período é de ${formatarData(de)} a ${formatarData(ate)}.

${secoes.join("\n\n")}

=== COMO REVISAR ===
- "andou": as tarefas em que houve avanço de verdade, da mais importante para a menos. Diga o avanço, não a quantidade de registros.
- "emperrou": o que está travado há tempo, o que ficou sem movimento e importa, e o que eu planejei e não fiz. Em "por_que", diga o que os dados mostram. Em "sugestao", UMA ação pequena que eu consiga fazer no começo da semana (cobrar alguém pelo nome, quebrar em um primeiro passo, decidir e fechar). Sem sugestão útil, deixe "".
- "mudar": no máximo ${MAX_MUDAR} coisas sobre o MEU jeito de trabalhar, tiradas do que aconteceu (por exemplo: tarefa demais em paralelo, dias sem fechar, a mesma tarefa adiada várias vezes). Nada de conselho genérico.
- "sobre_o_combinado": só se houver a seção de combinados da revisão passada. Diga, para cada um, se os dados mostram que aconteceu.
- "resumo" é honesto: semana ruim é dita como semana ruim, sem enfeite.

Regras:
- Responda em português do Brasil.
- Use SOMENTE o que está acima, com os códigos das tarefas exatamente como estão. Não invente tarefa, prazo, pessoa nem acontecimento.

=== FORMATO DA RESPOSTA ===
${FORMATO.replace("REF", base.ref)}`;
  return { prompt, base };
}

// ---------- a resposta colada ----------

export interface ItemQueAndou { chave: string; tarefaId: string; oQue: string }
export interface ItemQueEmperrou { chave: string; tarefaId: string; porQue: string; sugestao: string }
export interface ItemParaMudar { oQue: string; porQue: string }

export interface LeituraDaRevisao {
  ok: boolean;
  erro: string;
  resumo: string;
  andou: ItemQueAndou[];
  emperrou: ItemQueEmperrou[];
  mudar: ItemParaMudar[];
  sobreOCombinado: string;
  avisos: string[];
}

/** Lê a resposta da revisão. `base` é a foto do prompt; nada é gravado aqui. */
export function lerRevisao(resposta: string, base: BaseDaRevisao, prompt?: string): LeituraDaRevisao {
  const falha = (erro: string): LeituraDaRevisao => ({ ok: false, erro, resumo: "", andou: [], emperrou: [], mudar: [], sobreOCombinado: "", avisos: [] });
  const lido = lerRaiz(resposta, "revisao", prompt);
  if (!lido.ok) return falha(lido.erro);
  const r = lido.raiz;
  const ref = linha(r.ref, 40);
  if (ref && ref !== base.ref)
    return falha("Esta resposta foi feita para outro período ou outra lista de tarefas. Copie o prompt de novo, cole no Copilot e traga a resposta nova.");

  const porApelido = new Map(base.tarefas.map((x) => [x.apelido, x.tarefa.id]));
  const idDe = (v: unknown) => porApelido.get(codigo(v, "T")) ?? "";
  const objetos = (v: unknown, max: number) => lista(v, max).map((x) => (typeof x === "string" ? ({ texto: x } as Objeto) : obj(x))).filter((x): x is Objeto => !!x);
  const avisos: string[] = [];
  if (!ref) avisos.push("A resposta veio sem a conferência da lista. Confira se cada tarefa mostrada é mesmo a que o Copilot quis dizer.");
  let semTarefa = 0;

  const andou: ItemQueAndou[] = [];
  for (const o of objetos(campo(r, ["andou", "o_que_andou", "avancou"]), 40)) {
    const tarefaId = idDe(campo(o, ["tarefa", "codigo", "id"]));
    const oQue = linha(campo(o, ["o_que", "oQue", "texto", "avanco"]), 300);
    if (!tarefaId) { semTarefa++; continue; }
    if (vazio(oQue) || andou.some((x) => x.tarefaId === tarefaId) || andou.length >= MAX_ANDOU) continue;
    andou.push({ chave: `a:${tarefaId}`, tarefaId, oQue });
  }
  const emperrou: ItemQueEmperrou[] = [];
  for (const o of objetos(campo(r, ["emperrou", "o_que_emperrou", "travou"]), 40)) {
    const tarefaId = idDe(campo(o, ["tarefa", "codigo", "id"]));
    if (!tarefaId) { semTarefa++; continue; }
    if (emperrou.some((x) => x.tarefaId === tarefaId) || emperrou.length >= MAX_EMPERROU) continue;
    const sugestao = linha(campo(o, ["sugestao", "sugestão", "acao", "ação"]), 300);
    emperrou.push({ chave: `e:${tarefaId}`, tarefaId, porQue: linha(campo(o, ["por_que", "porque", "motivo", "texto"]), 300), sugestao: vazio(sugestao) ? "" : sugestao });
  }
  const mudar: ItemParaMudar[] = [];
  for (const o of objetos(campo(r, ["mudar", "o_que_mudar", "mudancas"]), 20)) {
    const oQue = linha(campo(o, ["o_que", "oQue", "texto"]), 300);
    if (vazio(oQue) || mudar.length >= MAX_MUDAR) continue;
    mudar.push({ oQue, porQue: linha(campo(o, ["por_que", "porque", "motivo"]), 300) });
  }
  const combinado = paragrafo(campo(r, ["sobre_o_combinado", "combinado"]), 900);
  if (semTarefa) avisos.push(semTarefa === 1 ? "1 item citava uma tarefa que não está na lista do prompt: ficou de fora." : `${semTarefa} itens citavam tarefas que não estão na lista do prompt: ficaram de fora.`);
  const resumo = paragrafo(r.resumo, 900);
  if (!resumo && !andou.length && !emperrou.length && !mudar.length)
    return falha(avisos.length > 1 ? `Não sobrou nada da revisão para mostrar. ${avisos.slice(1).join(" ")}` : "A resposta não trouxe nada da revisão. Peça ao Copilot para seguir o formato do prompt e cole de novo.");
  return { ok: true, erro: "", resumo, andou, emperrou, mudar, sobreOCombinado: vazio(combinado) ? "" : combinado, avisos };
}

// ---------- aplicar ----------

/** As sugestões que podem virar passo: a tarefa continua aberta e ainda não tem um passo igual em aberto. */
export function sugestoesQueViramPasso(l: LeituraDaRevisao, tarefas: Tarefa[], pessoas: Pessoa[] = []): Set<string> {
  const out = new Set<string>();
  for (const e of l.emperrou) {
    const t = tarefas.find((x) => x.id === e.tarefaId);
    if (!e.sugestao || !t || !aberta(t)) continue;
    if (separarPassosNovos(t, [{ texto: e.sugestao }], pessoas).entram.length) out.add(e.chave);
  }
  return out;
}

/** A tarefa com a ação sugerida como um passo em aberto (passo solto, na nota do dia). Passo igual já em aberto não entra de novo. */
export function comSugestaoDaRevisao(t: Tarefa, e: ItemQueEmperrou, pessoas: Pessoa[] = [], hoje = hojeISO(), agora = agoraISO()): Tarefa {
  if (!e.sugestao || !aberta(t) || !separarPassosNovos(t, [{ texto: e.sugestao }], pessoas).entram.length) return t;
  return comPassoAvulso(t, { texto: e.sugestao }, hoje, agora);
}

// ---------- a revisão guardada no navegador ----------

export interface RevisaoDaSemana {
  v: 1;
  de: string;
  ate: string;
  feitaEm: string;
  resumo: string;
  andou: { tarefaId: string; oQue: string }[];
  emperrou: { tarefaId: string; porQue: string; sugestao: string }[];
  mudar: ItemParaMudar[];
  sobreOCombinado: string;
  /** A página em que esta revisão foi guardada, quando foi. Só aponta: o texto da página é dado e mora em paginas.json. */
  paginaId?: string;
}

export function revisaoAplicada(l: LeituraDaRevisao, base: BaseDaRevisao, agora = agoraISO()): RevisaoDaSemana {
  return {
    v: 1, de: base.de, ate: base.ate, feitaEm: agora, resumo: l.resumo,
    andou: l.andou.map((a) => ({ tarefaId: a.tarefaId, oQue: a.oQue })),
    emperrou: l.emperrou.map((x) => ({ tarefaId: x.tarefaId, porQue: x.porQue, sugestao: x.sugestao })),
    mudar: l.mudar, sobreOCombinado: l.sobreOCombinado,
  };
}

/** O que foi lido do navegador é entrada não confiável: datas de verdade, ids no formato do app, tetos. Forma torta = sem revisão. */
export function normalizarRevisaoDaSemana(v: unknown): RevisaoDaSemana | null {
  const o = obj(v);
  if (!o || o.v !== 1 || !dataReal(o.de) || !dataReal(o.ate) || o.de > o.ate) return null;
  const id = (x: unknown) => (typeof x === "string" && ID_VALIDO.test(x) ? x : "");
  const objetos = (x: unknown, max: number) => lista(x, max).map(obj).filter((y): y is Objeto => !!y);
  const r: RevisaoDaSemana = {
    v: 1, de: o.de, ate: o.ate, feitaEm: linha(o.feitaEm, 40), resumo: paragrafo(o.resumo, 900),
    andou: objetos(o.andou, MAX_ANDOU).map((x) => ({ tarefaId: id(x.tarefaId), oQue: linha(x.oQue, 300) })).filter((x) => x.tarefaId && x.oQue),
    emperrou: objetos(o.emperrou, MAX_EMPERROU).map((x) => ({ tarefaId: id(x.tarefaId), porQue: linha(x.porQue, 300), sugestao: linha(x.sugestao, 300) })).filter((x) => x.tarefaId),
    mudar: objetos(o.mudar, MAX_MUDAR).map((x) => ({ oQue: linha(x.oQue, 300), porQue: linha(x.porQue, 300) })).filter((x) => x.oQue),
    sobreOCombinado: paragrafo(o.sobreOCombinado, 900),
    ...(id(o.paginaId) ? { paginaId: id(o.paginaId) } : {}),
  };
  return r.resumo || r.andou.length || r.emperrou.length || r.mudar.length ? r : null;
}

/** Por quantos dias a revisão guardada ainda aparece na tela e entra no prompt seguinte como "o que eu combinei". */
export const DIAS_QUE_A_REVISAO_VALE = 21;

export function revisaoVale(r: RevisaoDaSemana | null, hoje: string): r is RevisaoDaSemana {
  return !!r && r.ate <= hoje && somarDiasA(r.ate, DIAS_QUE_A_REVISAO_VALE) >= hoje;
}

/** Há quantos dias foi a última revisão com o Copilot (0 = hoje); null sem revisão que valha. */
export function diasDesdeARevisao(r: RevisaoDaSemana | null, hoje: string): number | null {
  if (!revisaoVale(r, hoje)) return null;
  return Math.round((new Date(`${hoje}T00:00:00`).getTime() - new Date(`${r.ate}T00:00:00`).getTime()) / 86400000);
}

export const tituloDaRevisao = (r: Pick<RevisaoDaSemana, "de" | "ate">) => `Revisão da semana de ${formatarData(r.de, false)} a ${formatarData(r.ate)}`;

/**
 * A revisão em Markdown simples: serve para copiar e é o texto da página guardada. Título de tarefa é texto de
 * usuário e vai sem marcação; com `comLinks` (a página), cada tarefa que existe vira um link interno para ela.
 */
export function textoDaRevisao(r: RevisaoDaSemana, tarefas: Tarefa[], comLinks = false): string {
  const titulo = (id: string) => {
    const t = tarefas.find((x) => x.id === id);
    if (!t) return "(tarefa que não existe mais)";
    const limpo = t.titulo.replace(/\s+/g, " ");
    return comLinks ? `[${limpo.replace(/[[\]]/g, "")}](nexo:tarefa/${t.id})` : limpo;
  };
  const L: string[] = [];
  if (r.resumo) L.push(r.resumo, "");
  L.push("## O que andou");
  L.push(...(r.andou.length ? r.andou.map((a) => `- ${titulo(a.tarefaId)}: ${a.oQue}`) : ["- Nada apontado."]));
  L.push("", "## O que emperrou");
  L.push(...(r.emperrou.length ? r.emperrou.map((x) => `- ${titulo(x.tarefaId)}${x.porQue ? `: ${x.porQue}` : ""}${x.sugestao ? ` Para destravar: ${x.sugestao}` : ""}`) : ["- Nada apontado."]));
  L.push("", "## O que mudar");
  L.push(...(r.mudar.length ? r.mudar.map((m) => `- ${m.oQue}${m.porQue ? ` (${m.porQue})` : ""}`) : ["- Nada apontado."]));
  if (r.sobreOCombinado) L.push("", "## Sobre o que eu tinha combinado", r.sobreOCombinado);
  return L.join("\n");
}

// ---------- a revisão como página (para ficar como dado, em qualquer PC) ----------

/** A página mãe das revisões guardadas: achada pelo título, entre as páginas da raiz que não estão arquivadas. */
export const PAGINA_DAS_REVISOES = "Revisões da semana";
const mesmoTitulo = (a: string, b: string) => a.trim().toLocaleLowerCase("pt-BR") === b.trim().toLocaleLowerCase("pt-BR");

/**
 * A lista de páginas com a revisão guardada: uma página por semana, dentro de "Revisões da semana" (criada na
 * primeira vez). Revisar de novo o mesmo período atualiza a página dele em vez de criar outra (o texto de antes
 * fica no histórico de versões da página). Os ids novos vêm de quem chama, gerados pelo app; nada vem da resposta.
 * Devolve também o id da página da revisão.
 */
export function paginasComARevisao(
  items: Pagina[], r: RevisaoDaSemana, tarefas: Tarefa[], ids: { mae: string; pagina: string }, agora = agoraISO(),
): { items: Pagina[]; paginaId: string } {
  const titulo = tituloDaRevisao(r);
  const texto = textoDaRevisao(r, tarefas, true);
  const mae = items.find((p) => !p.arquivadaEm && !p.paiId && mesmoTitulo(p.titulo, PAGINA_DAS_REVISOES));
  const existente = mae && items.find((p) => !p.arquivadaEm && p.paiId === mae.id && mesmoTitulo(p.titulo, titulo));
  if (existente)
    return { paginaId: existente.id, items: items.map((p) => (p.id === existente.id ? normalizarPagina({ ...p, texto, atualizadaEm: agora }) : p)) };
  const novaMae = mae ? [] : [normalizarPagina({
    id: ids.mae, titulo: PAGINA_DAS_REVISOES, estado: "publicada", criadaEm: agora, atualizadaEm: agora,
    texto: "As revisões da semana feitas com o Copilot, uma página por semana: o que andou, o que emperrou e o que mudar.",
  })];
  const pagina = normalizarPagina({ id: ids.pagina, titulo, texto, paiId: mae?.id ?? ids.mae, estado: "publicada", criadaEm: agora, atualizadaEm: agora });
  return { paginaId: pagina.id, items: [pagina, ...novaMae, ...items] };
}
