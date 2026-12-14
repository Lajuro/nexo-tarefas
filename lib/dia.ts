// Começar o dia com o Copilot (3.36): a lógica da tela Assistente.
//
// O Copilot só sabe o que está no app; o que aconteceu ontem está na cabeça do usuário. Por isso o trabalho é
// dividido em três:
//   1. O APP PERGUNTA (sem IA): oQueConferir() lista as tarefas que parecem desatualizadas, com o motivo.
//   2. O USUÁRIO RESPONDE solto: "nada mudou" e "concluí" são gravados na hora, com um clique; uma frase vai
//      para o prompt.
//   3. O COPILOT ORGANIZA: uma resposta só traz as ATUALIZAÇÕES (um registro por tarefa, com passos concluídos,
//      passos novos e, se for o caso, uma mudança de status) e o PLANO DE HOJE (em que tarefas mexer, em que
//      ordem, o que fazer em cada uma e por quê, com um horário sugerido).
//
// O que é gravado: um registro "atividade" em cada tarefa atualizada (as anotações são a frase do usuário, como
// ele escreveu: o que ele contou nunca depende da IA para sobreviver), e o foco de hoje (`tarefa.focoEm`, o
// mesmo campo de sempre) nas tarefas do plano. O texto do plano fica no navegador (preferência `planoDoDia`),
// como o plano da semana: perder não desfaz o foco, que está nas tarefas.
//
// É o único assistente que PROPÕE mudança de status de tarefa existente. Vem sempre desmarcada na prévia, como
// concluir um passo: quem decide é o usuário.
// O contrato está em FORMATO; se mudar, mude o prompt, o leitor e testes/dia.test.mjs juntos.

import { aplicarStatus, comEspera, comFocoEm, comPassoAlternado } from "./acoes";
import { type Objeto, campo, codigo, linha, lista, lerRaiz, obj, paragrafo, refDosIds, vazio } from "./assistente";
import { type Jornada, emHora, emMinutos } from "./jornada";
import { type Gravidade, type Lembrete, type TipoLembrete, ultimaAtividade } from "./lembretes";
import { apelidosDasTarefas } from "./notas";
import { abertosEmOrdem, nomeDoResponsavel, separarPassosNovos, textoDePasso } from "./passos";
import { quemSouEu, semImagens } from "./prompts";
import { diaNoPrompt, nomeDoDia, tarefaNoPrompt, urgencia } from "./semana";
import { paraTextoPlano } from "./texto-rico";
import {
  type Categoria, ID_VALIDO, type Pessoa, type Registro, STATUS_ABERTOS, type Status, type Tarefa, agoraISO, dataCurta, dataDoPanorama, dataReal, diasAte,
  formatarData, hojeISO, horaValida, nomeStatus, normalizarPasso, normalizarRegistro, novoId, tipoInfo,
} from "./tipos";

// ---------- 1. o que conferir (sem IA) ----------

/** Os avisos que querem dizer "o app não sabe como esta tarefa está". Prazo de hoje ou chegando é assunto do plano, não de atualização. */
const TIPOS_DE_CONFERIR: ReadonlySet<TipoLembrete> = new Set<TipoLembrete>([
  "prazo_vencido", "passo_vencido", "followup", "bloqueada", "aguardando", "parada", "passos_antigos", "sem_proximo_passo", "destravou", "chamado_parado",
]);

/** Foco de um dia que passou sem nenhum registro: vale perguntar por até tantos dias. */
export const DIAS_DE_FOCO_ESQUECIDO = 7;

export interface ItemParaConferir {
  tarefa: Tarefa;
  gravidade: Gravidade;
  /** Por que o app pergunta por ela, do mais grave para o menos. */
  motivos: string[];
}

const PESO: Record<Gravidade, number> = { critico: 0, atencao: 1, info: 2 };
const curto = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/**
 * As tarefas abertas que parecem desatualizadas, da mais grave para a menos. Entra o que os lembretes já sabem
 * (prazo estourado, passo atrasado, parada, sem retorno...) e o foco de um dia que passou sem registro.
 * Sai o que já foi olhado hoje: tarefa com registro ou passo concluído hoje, e a que o usuário disse que não mudou.
 */
export function oQueConferir(tarefas: Tarefa[], lembretes: readonly Lembrete[], hoje = hojeISO()): ItemParaConferir[] {
  const porId = new Map<string, ItemParaConferir>();
  const abertas = new Map(tarefas.filter((t) => STATUS_ABERTOS.includes(t.status)).map((t) => [t.id, t]));
  const jaOlhada = (t: Tarefa) => t.conferidaEm === hoje || ultimaAtividade(t) >= hoje;
  const por = (t: Tarefa, gravidade: Gravidade, motivo: string, naFrente = false) => {
    const item = porId.get(t.id) ?? { tarefa: t, gravidade, motivos: [] };
    if (PESO[gravidade] < PESO[item.gravidade]) item.gravidade = gravidade;
    if (!item.motivos.includes(motivo)) {
      if (naFrente) item.motivos.unshift(motivo);
      else item.motivos.push(motivo);
    }
    porId.set(t.id, item);
  };
  for (const l of lembretes) {
    const t = abertas.get(l.tarefaId);
    if (!t || !TIPOS_DE_CONFERIR.has(l.tipo) || jaOlhada(t)) continue;
    por(t, l.gravidade, l.tipo === "passo_vencido" && l.detalhe ? `${l.titulo}: ${curto(l.detalhe, 80)}` : l.titulo);
  }
  const esquecidas = new Set<string>();
  for (const t of abertas.values()) {
    if (!t.focoEm || !dataReal(t.focoEm) || t.focoEm >= hoje || jaOlhada(t)) continue;
    const ha = -(diasAte(t.focoEm) ?? 0);
    if (ha > DIAS_DE_FOCO_ESQUECIDO || ultimaAtividade(t) >= t.focoEm || (t.conferidaEm ?? "") >= t.focoEm) continue;
    esquecidas.add(t.id);
    por(t, "atencao", `Foi seu foco ${ha === 1 ? "ontem" : `em ${dataCurta(t.focoEm)}`} e não tem registro desde então`, true);
  }
  return [...porId.values()].sort(
    (a, b) => PESO[a.gravidade] - PESO[b.gravidade] || Number(esquecidas.has(b.tarefa.id)) - Number(esquecidas.has(a.tarefa.id)) || b.tarefa.prioridade - a.tarefa.prioridade
      || a.tarefa.criadaEm.localeCompare(b.tarefa.criadaEm),
  );
}

// ---------- 2. o que o usuário contou ----------

export const MAX_CONTEI = 1500;
export const MAX_OUTRAS_COISAS = 4000;

/** O que o usuário escreveu, como texto de várias linhas, sem espaço sobrando e com teto. */
export const textoContado = (v: unknown, max = MAX_CONTEI) => (typeof v === "string" ? v : "").replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);

// ---------- 3. o prompt ----------

export const MAX_TAREFAS_NO_DIA = 20;
/** Quantas tarefas o plano de hoje pode ter. */
export const MAX_ITENS_NO_PLANO = 4;
/** Os status que o Copilot pode propor. "A fazer" e "cancelada" ficam de fora: voltar atrás e desistir são decisões do usuário. */
export const STATUS_QUE_O_COPILOT_PROPOE = ["em_andamento", "aguardando", "bloqueada", "concluida"] as const satisfies readonly Status[];

export interface PassoDoDia { codigo: string; tarefaId: string; registroId: string; passoId: string; texto: string }

/** A foto do que foi para o prompt. A resposta é conferida contra ela. */
export interface BaseDoDia {
  hoje: string;
  tarefas: { apelido: string; tarefa: Tarefa }[];
  /** Os passos em aberto das tarefas sobre as quais o usuário contou algo, com o código de cada um. */
  passos: PassoDoDia[];
  /** O que o usuário contou de cada tarefa, como escreveu: é o que vai para as anotações do registro. */
  contei: Record<string, string>;
  /** O que ele contou sem dizer de que tarefa. */
  outras: string;
  ref: string;
  /** Tarefas abertas que ficaram de fora do prompt para caber (as menos urgentes). */
  omitidas: number;
}

const FORMATO = `Responda SÓ com um bloco de código json, sem texto antes nem depois, assim:
\`\`\`json
{
  "nexo": "dia",
  "ref": "REF",
  "atualizacoes": [
    {
      "tarefa": "T3",
      "titulo": "o que aconteceu, em poucas palavras",
      "resumo": "o que eu contei, organizado, sem perder nada e sem acrescentar",
      "decisoes": ["o que ficou decidido"],
      "passos_concluidos": ["P2"],
      "proximos_passos": [{ "texto": "ação nova que sai do que eu contei", "responsavel": "quem faz, ou vazio se sou eu", "prazo": "AAAA-MM-DD ou null" }],
      "impedimentos": ["o que está travando"],
      "status": "em_andamento | aguardando | bloqueada | concluida | null",
      "esperando": { "quem": "de quem espero retorno", "o_que": "o que espero" }
    }
  ],
  "plano": [
    { "tarefa": "T1", "o_que_fazer": "o que fazer nela hoje, em uma frase", "por_que": "por que hoje e nesta ordem", "inicio": "HH:MM ou null", "fim": "HH:MM ou null" }
  ],
  "fica_para_depois": [{ "tarefa": "T7", "motivo": "por que pode esperar" }],
  "resumo": "o dia em até 3 frases: o que não pode escapar",
  "avisos": ["o que pode atrapalhar o dia, em uma frase"]
}
\`\`\`
Lista sem nada = []. "esperando" só existe quando "status" é "aguardando". Copie o valor de "ref" exatamente como está.`;

function ultimoRegistroNoPrompt(t: Tarefa): string {
  const r = [...t.registros].filter((x) => x.tipo !== "marco").sort((a, b) => a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm)).at(-1);
  if (!r) return "nenhum registro ainda";
  const corpo = paraTextoPlano(r.resumoIA || semImagens(r.anotacoes)).replace(/\s+/g, " ").trim();
  return `[${formatarData(r.data)}] ${tipoInfo(r.tipo).nome}${r.titulo ? `: ${r.titulo}` : ""}${corpo ? `. ${curto(corpo, 280)}` : ""}`;
}

export interface EntradaDoDia {
  tarefas: Tarefa[];
  categorias: Categoria[];
  jornada: Jornada;
  /** O que o usuário escreveu em cada tarefa da lista de conferir (id da tarefa → texto). */
  contei: Record<string, string>;
  outras?: string;
  /** Por que o app perguntou por cada tarefa (id → motivos), para o Copilot entender o contexto. */
  motivos?: Record<string, readonly string[]>;
  hoje?: string;
  /** Minuto do dia em que o prompt foi montado, para o plano começar de agora. */
  agoraMin?: number | null;
}

export interface PromptDoDia { prompt: string; base: BaseDoDia }

export function promptDia(e: EntradaDoDia): PromptDoDia {
  const hoje = e.hoje ?? hojeISO();
  const todas = apelidosDasTarefas(e.tarefas);
  const contei: Record<string, string> = {};
  for (const { tarefa } of todas) {
    const texto = textoContado(e.contei[tarefa.id]);
    if (texto) contei[tarefa.id] = texto;
  }
  const outras = textoContado(e.outras, MAX_OUTRAS_COISAS);
  // se há tarefa demais, vão as de que o usuário falou e as mais urgentes; os apelidos são dados depois do corte
  const ordenadas = [...todas].sort((a, b) => Number(!!contei[b.tarefa.id]) - Number(!!contei[a.tarefa.id]) || urgencia(a.tarefa) - urgencia(b.tarefa));
  const ids = new Set(ordenadas.slice(0, Math.max(MAX_TAREFAS_NO_DIA, Object.keys(contei).length)).map((x) => x.tarefa.id));
  const comApelido = todas.filter((x) => ids.has(x.tarefa.id)).map((x, i) => ({ apelido: `T${i + 1}`, tarefa: x.tarefa }));
  const apelidoDe = (id: string | null | undefined) => comApelido.find((x) => x.tarefa.id === id)?.apelido ?? "";
  const passos: PassoDoDia[] = [];
  for (const { tarefa } of comApelido)
    if (contei[tarefa.id])
      for (const x of abertosEmOrdem(tarefa)) passos.push({ codigo: `P${passos.length + 1}`, tarefaId: tarefa.id, registroId: x.registro.id, passoId: x.passo.id, texto: x.passo.texto });
  const base: BaseDoDia = {
    hoje, tarefas: comApelido, passos, contei, outras,
    ref: refDosIds([hoje, ...comApelido.map((x) => x.tarefa.id), ...passos.map((p) => `${p.tarefaId}/${p.registroId}/${p.passoId}`)]),
    omitidas: todas.length - comApelido.length,
  };

  const contadas = comApelido.filter((x) => contei[x.tarefa.id]);
  const blocoContado = contadas.map(({ apelido, tarefa }) => {
    const dela = passos.filter((p) => p.tarefaId === tarefa.id);
    const porQue = e.motivos?.[tarefa.id]?.length ? `\nPor que o app perguntou: ${e.motivos[tarefa.id].join("; ")}` : "";
    const abertos = dela.length
      ? dela.map((p) => {
          const passo = abertosEmOrdem(tarefa).find((x) => x.passo.id === p.passoId)?.passo;
          const extras = [passo?.responsavel ? `responsável: ${passo.responsavel}` : "", passo?.prazo ? `prazo ${formatarData(passo.prazo)}` : ""].filter(Boolean).join("; ");
          return `\n  [${p.codigo}] ${curto(p.texto, 200)}${extras ? ` (${extras})` : ""}`;
        }).join("")
      : " nenhum";
    return `[${apelido}] ${tarefa.titulo}${porQue}\nÚltimo registro: ${ultimoRegistroNoPrompt(tarefa)}\nPassos em aberto:${abertos}\nO que aconteceu: ${contei[tarefa.id]}`;
  });
  const temOQueAtualizar = contadas.length > 0 || !!outras;
  const agora = typeof e.agoraMin === "number" && e.agoraMin >= 0 && e.agoraMin < 24 * 60 ? ` Agora são ${emHora(e.agoraMin)}.` : "";

  const prompt = `Você é meu assistente de organização de trabalho. Estou começando o dia e quero duas coisas de você:
1. ATUALIZAR: transformar o que eu conto abaixo em atualizações organizadas das minhas tarefas.
2. PLANEJAR: dizer em que tarefas eu devo mexer hoje, em que ordem, o que fazer em cada uma e por quê.
Você só PROPÕE: eu confiro tudo antes de valer.
${quemSouEu()}Hoje é ${formatarData(hoje)} (${nomeDoDia(hoje)}).${agora}

=== MEU DIA ===
${diaNoPrompt(e.jornada, hoje, hoje, apelidoDe)}

=== TAREFAS ABERTAS (${comApelido.length}${base.omitidas ? `; outras ${base.omitidas}, menos urgentes, ficaram de fora para caber` : ""}) ===
${comApelido.map(({ apelido, tarefa }) => tarefaNoPrompt(apelido, tarefa, e.categorias.find((c) => c.id === tarefa.categoriaId), e.tarefas, apelidoDe, hoje)).join("\n") || "Nenhuma"}

=== O QUE EU CONTEI ===
${blocoContado.join("\n\n") || "Nada sobre uma tarefa em particular."}${outras ? `\n\n=== OUTRAS COISAS QUE ACONTECERAM ===\n${outras}` : ""}

=== COMO ATUALIZAR ===
${temOQueAtualizar
    ? `- Uma atualização para cada tarefa de "O QUE EU CONTEI". O que estiver em "OUTRAS COISAS QUE ACONTECERAM" vai para a tarefa de que fala; se não der para saber qual é, deixe de fora.
- "resumo" organiza o que eu contei: nada some e nada é acrescentado. Em tópicos quando for mais de um assunto.
- "passos_concluidos": só os códigos [P...] dos passos que o que eu contei mostra que foram feitos. Na dúvida, não ponha.
- "proximos_passos": só ações NOVAS que saem do que eu contei. Nunca repita um passo que já está em aberto.
- "status": só quando o que eu contei mostra que mudou. Na dúvida, null.`
    : `- Eu não contei nada desta vez: "atualizacoes" fica [].`}

=== COMO PLANEJAR ===
- No máximo ${MAX_ITENS_NO_PLANO} tarefas, na ordem em que devo fazer. Em dia com pouco tempo livre, 1 ou 2. Dia possível é melhor do que dia cheio.
- Conte com o que eu acabei de contar: tarefa que terminou sai; tarefa que passou a esperar alguém só entra se houver o que eu faça hoje (cobrar, preparar o que vem depois).
- Prazo manda: o que vence hoje ou já venceu vem antes. Depois, prioridade (10 é a mais urgente).
- "o_que_fazer" é concreto e cabe no dia: parta dos meus passos em aberto quando houver.
- "inicio" e "fim": um horário sugerido dentro da jornada, de agora em diante, sem bater com compromisso. Bloco "reservado para [T...]" é o horário que eu já separei para a tarefa: use. Sem como sugerir, null.
- Tarefa que "já é foco de hoje" continua no plano, a não ser que haja motivo para sair (diga qual em "fica_para_depois").
- O que alguém esperaria ver hoje e não coube vai para "fica_para_depois", com o motivo. Não precisa citar todas.

Regras:
- Responda em português do Brasil.
- Use SOMENTE as tarefas e os passos acima, com os códigos exatamente como estão. Não invente tarefa, passo, pessoa, prazo nem compromisso.

=== FORMATO DA RESPOSTA ===
${FORMATO.replace("REF", base.ref)}`;
  return { prompt, base };
}

// ---------- 4. a resposta colada ----------

export interface PassoNovoDoDia { chave: string; texto: string; responsavel: string; prazo: string | null }
export interface PassoConcluidoDoDia { chave: string; registroId: string; passoId: string; texto: string }

export interface AtualizacaoDoDia {
  chave: string;
  tarefaId: string;
  titulo: string;
  resumo: string;
  decisoes: string[];
  impedimentos: string[];
  /** Passos em aberto que o Copilot entendeu que foram feitos. Vêm desmarcados na prévia. */
  concluidos: PassoConcluidoDoDia[];
  passos: PassoNovoDoDia[];
  /** A mudança de status que o Copilot propõe (nunca igual ao status de agora). Vem desmarcada na prévia. */
  status: Status | null;
  esperando: { quem: string; oQue: string } | null;
  /** A atualização veio de "outras coisas", não de uma resposta dada na tarefa: vale conferir se é mesmo dela. */
  deOutras: boolean;
}

export interface ItemDoPlanoLido { chave: string; tarefaId: string; oQue: string; porQue: string; inicio: string | null; fim: string | null }

export interface LeituraDoDia {
  ok: boolean;
  erro: string;
  resumo: string;
  atualizacoes: AtualizacaoDoDia[];
  plano: ItemDoPlanoLido[];
  depois: { tarefaId: string; motivo: string }[];
  /** O que o Copilot avisou sobre o dia. */
  alertas: string[];
  /** O que o leitor deixou de fora ou não conseguiu conferir. */
  avisos: string[];
}

const hora = (v: unknown): string | null => {
  const s = linha(v, 5);
  const m = /^(\d{1,2})[:h](\d{2})$/.exec(s);
  const h = m ? `${m[1].padStart(2, "0")}:${m[2]}` : s;
  return horaValida(h) ? h : null;
};

/** Lê a resposta do dia. `base` é a foto do prompt; `agora` são as tarefas como estão: o que fechou ou mudou nesse meio tempo sai. */
export function lerDia(resposta: string, base: BaseDoDia, agora: Tarefa[], prompt?: string): LeituraDoDia {
  const falha = (erro: string): LeituraDoDia => ({ ok: false, erro, resumo: "", atualizacoes: [], plano: [], depois: [], alertas: [], avisos: [] });
  const lido = lerRaiz(resposta, "dia", prompt);
  if (!lido.ok) return falha(lido.erro);
  const r = lido.raiz;
  const ref = linha(r.ref, 40);
  if (ref && ref !== base.ref)
    return falha("Esta resposta foi feita para outra lista de tarefas ou para outro dia. Copie o prompt de novo, cole no Copilot e traga a resposta nova.");

  const porApelido = new Map(base.tarefas.map((x) => [x.apelido, x.tarefa.id]));
  const deAgora = new Map(agora.filter((t) => STATUS_ABERTOS.includes(t.status)).map((t) => [t.id, t]));
  const idDe = (v: unknown) => {
    const id = porApelido.get(codigo(v, "T"));
    return id && deAgora.has(id) ? id : "";
  };
  const avisos: string[] = [];
  if (!ref) avisos.push("A resposta veio sem a conferência da lista. Confira se cada tarefa mostrada é mesmo a que o Copilot quis dizer.");
  const objetos = (v: unknown, max: number) => lista(v, max).map((x) => (typeof x === "string" ? ({ tarefa: x } as Objeto) : obj(x))).filter((x): x is Objeto => !!x);
  const textos = (v: unknown, max: number, tamanho: number) =>
    lista(v, max).map((x) => linha(obj(x) ? campo(obj(x)!, ["texto", "decisao", "impedimento", "aviso"]) : x, tamanho)).filter((s) => !vazio(s));

  // --- atualizações ---
  const temOQueAtualizar = Object.keys(base.contei).length > 0 || !!base.outras;
  const atualizacoes: AtualizacaoDoDia[] = [];
  let semTarefa = 0;
  let inventadas = 0;
  let passosDeOutra = 0;
  const comAtualizacao = new Set<string>();
  for (const o of objetos(campo(r, ["atualizacoes", "atualizações", "updates"]), 40)) {
    const tarefaId = idDe(campo(o, ["tarefa", "codigo", "id"]));
    if (!tarefaId) { semTarefa++; continue; }
    const deOutras = !base.contei[tarefaId];
    // sem nada contado, uma atualização só pode ter sido inventada; a de uma tarefa de que o usuário não falou só vale se ele escreveu "outras coisas"
    if (!temOQueAtualizar || (deOutras && !base.outras) || comAtualizacao.has(tarefaId)) { inventadas++; continue; }
    const t = deAgora.get(tarefaId)!;
    const abertos = new Map(abertosEmOrdem(t).map((x) => [`${x.registro.id}/${x.passo.id}`, x]));
    const concluidos: PassoConcluidoDoDia[] = [];
    for (const c of lista(campo(o, ["passos_concluidos", "concluidos", "passosConcluidos"]), 40)) {
      const p = base.passos.find((x) => x.codigo === codigo(obj(c) ? campo(obj(c)!, ["passo", "codigo"]) : c, "P"));
      if (!p) continue;
      if (p.tarefaId !== tarefaId) { passosDeOutra++; continue; }
      const x = abertos.get(`${p.registroId}/${p.passoId}`);
      // o código só vale com a conferência; sem ela, um passo pode ter mudado de número
      if (!x || !ref || concluidos.some((y) => y.passoId === p.passoId)) continue;
      concluidos.push({ chave: `c:${tarefaId}:${p.passoId}`, registroId: p.registroId, passoId: p.passoId, texto: x.passo.texto });
    }
    const passos = lista(campo(o, ["proximos_passos", "proximosPassos", "passos", "passos_novos"]), 15)
      .map((x) => (typeof x === "string" ? ({ texto: x } as Objeto) : obj(x)))
      .filter((x): x is Objeto => !!x)
      .map((x) => {
        const responsavel = nomeDoResponsavel(campo(x, ["responsavel", "responsável", "quem"]));
        return { texto: textoDePasso(campo(x, ["texto", "acao", "passo"])), responsavel: vazio(responsavel) || /^eu( mesm[oa])?$/i.test(responsavel) ? "" : responsavel, prazo: dataDoPanorama(campo(x, ["prazo", "ate", "data"])) };
      })
      .filter((x) => !vazio(x.texto))
      .map((x, i) => ({ chave: `n:${tarefaId}:${i}`, ...x }));
    const dito = linha(campo(o, ["status", "novo_status"]), 20).toLowerCase().replace(/\s+/g, "_");
    const status = (STATUS_QUE_O_COPILOT_PROPOE as readonly string[]).includes(dito) && dito !== t.status ? (dito as Status) : null;
    const e = obj(campo(o, ["esperando", "espera"]));
    const quem = e ? nomeDoResponsavel(campo(e, ["quem", "pessoa"])) : "";
    const oQue = e ? linha(campo(e, ["o_que", "oQue", "o que", "assunto"]), 300) : "";
    const a: AtualizacaoDoDia = {
      chave: `a:${tarefaId}`, tarefaId, deOutras,
      titulo: linha(campo(o, ["titulo", "título"]), 160),
      resumo: paragrafo(campo(o, ["resumo", "o_que_aconteceu"]), 4000),
      decisoes: textos(campo(o, ["decisoes", "decisões"]), 15, 400),
      impedimentos: textos(campo(o, ["impedimentos", "bloqueios"]), 10, 400),
      concluidos, passos, status,
      esperando: status === "aguardando" && (!vazio(quem) || !vazio(oQue)) ? { quem: vazio(quem) ? "" : quem, oQue: vazio(oQue) ? "" : oQue } : null,
    };
    // uma atualização sem nada dentro não vira registro
    if (!a.resumo && !a.decisoes.length && !a.impedimentos.length && !a.concluidos.length && !a.passos.length && !a.status) continue;
    comAtualizacao.add(tarefaId);
    atualizacoes.push(a);
  }

  // --- plano ---
  const plano: ItemDoPlanoLido[] = [];
  let foraDoPlano = 0;
  let demais = 0;
  const noPlano = new Set<string>();
  for (const o of objetos(campo(r, ["plano", "plano_de_hoje", "foco", "hoje"]), 20)) {
    const tarefaId = idDe(campo(o, ["tarefa", "codigo", "id"]));
    if (!tarefaId) { foraDoPlano++; continue; }
    if (noPlano.has(tarefaId)) continue;
    if (plano.length >= MAX_ITENS_NO_PLANO) { demais++; continue; }
    noPlano.add(tarefaId);
    let inicio = hora(campo(o, ["inicio", "início", "de"]));
    let fim = hora(campo(o, ["fim", "ate", "até"]));
    if (!inicio || !fim || emMinutos(fim) <= emMinutos(inicio)) { inicio = null; fim = null; }
    plano.push({ chave: `p:${tarefaId}`, tarefaId, oQue: linha(campo(o, ["o_que_fazer", "oQueFazer", "acao", "fazer"]), 400), porQue: linha(campo(o, ["por_que", "porque", "motivo"]), 300), inicio, fim });
  }
  const depois = objetos(campo(r, ["fica_para_depois", "depois", "adiar"]), 40)
    .map((o) => ({ tarefaId: idDe(campo(o, ["tarefa", "codigo", "id"])), motivo: linha(campo(o, ["motivo", "por_que", "porque"]), 300) }))
    .filter((x) => x.tarefaId && !noPlano.has(x.tarefaId))
    .filter((x, i, a) => a.findIndex((y) => y.tarefaId === x.tarefaId) === i);

  const n = (q: number, um: string, varios: string) => (q === 1 ? um : varios.replace("N", String(q)));
  if (semTarefa) avisos.push(n(semTarefa, "1 atualização citava uma tarefa que não está na lista ou que já foi fechada: ficou de fora.", "N atualizações citavam tarefas que não estão na lista ou que já foram fechadas: ficaram de fora."));
  if (inventadas) avisos.push(n(inventadas, "1 atualização era de uma tarefa de que você não contou nada: ficou de fora.", "N atualizações eram de tarefas de que você não contou nada ou vieram repetidas: ficaram de fora."));
  if (passosDeOutra) avisos.push(n(passosDeOutra, "1 passo marcado como concluído era de outra tarefa: ficou de fora.", "N passos marcados como concluídos eram de outras tarefas: ficaram de fora."));
  if (foraDoPlano) avisos.push(n(foraDoPlano, "1 item do plano citava uma tarefa que não está na lista ou que já foi fechada: ficou de fora.", "N itens do plano citavam tarefas que não estão na lista ou que já foram fechadas: ficaram de fora."));
  if (demais) avisos.push(`O plano veio com mais de ${MAX_ITENS_NO_PLANO} tarefas: ficaram as ${MAX_ITENS_NO_PLANO} primeiras.`);
  const faltaram = Object.keys(base.contei).filter((id) => deAgora.has(id) && !comAtualizacao.has(id)).length;
  if (faltaram) avisos.push(n(faltaram, "O Copilot não devolveu a atualização de 1 tarefa de que você contou algo. O que você escreveu continua guardado na tela.", "O Copilot não devolveu a atualização de N tarefas de que você contou algo. O que você escreveu continua guardado na tela."));
  if (!atualizacoes.length && !plano.length)
    return falha(avisos.length ? `Não sobrou nada para aplicar. ${avisos.join(" ")}` : "A resposta não trouxe nem atualização nem plano. Peça ao Copilot para seguir o formato do prompt e cole de novo.");
  return { ok: true, erro: "", resumo: paragrafo(r.resumo, 900), atualizacoes, plano, depois, alertas: textos(campo(r, ["avisos", "riscos", "alertas"]), 8, 300), avisos };
}

// ---------- 5. aplicar ----------

export interface EscolhasDaAtualizacao {
  /** Chaves dos passos novos que entram. */
  passos: readonly string[];
  /** Chaves dos passos em aberto a marcar como feitos. */
  concluidos: readonly string[];
  /** Aplicar a mudança de status proposta. */
  status: boolean;
}

/** O que vem marcado na prévia: o registro e os passos novos. Concluir passo e mudar status, o usuário é quem marca. */
export const escolhasIniciais = (a: AtualizacaoDoDia): EscolhasDaAtualizacao => ({ passos: a.passos.map((p) => p.chave), concluidos: [], status: false });

/** Os passos novos que já estão em aberto na tarefa (texto igual e mesmo dono): não entram de novo. */
export function passosQueJaEstao(t: Tarefa, a: AtualizacaoDoDia, pessoas: Pessoa[] = []): string[] {
  return separarPassosNovos(t, a.passos, pessoas).jaExistiam.map((p) => p.chave);
}

export const tituloDaAtualizacao = (a: AtualizacaoDoDia) => a.titulo || "Atualização ao começar o dia";

/**
 * A tarefa com a atualização: um registro "atividade" de hoje (as anotações são o que o usuário escreveu, o resumo
 * é o do Copilot), os passos novos sem repetir os que já existem, os passos marcados como feitos e, se o usuário
 * marcou, a mudança de status (com de quem se espera, quando é "aguardando").
 */
export function comAtualizacaoDoDia(
  t: Tarefa, a: AtualizacaoDoDia, escolhas: EscolhasDaAtualizacao, contei: string, pessoas: Pessoa[] = [], hoje = hojeISO(), agora = agoraISO(),
): Tarefa {
  const { entram } = separarPassosNovos(t, a.passos.filter((p) => escolhas.passos.includes(p.chave)), pessoas);
  const registro: Registro = normalizarRegistro({
    id: novoId("r"), tipo: "atividade", data: hoje, titulo: tituloDaAtualizacao(a),
    anotacoes: textoContado(contei, MAX_OUTRAS_COISAS), resumoIA: a.resumo,
    decisoes: a.decisoes.map((x) => `- ${x}`).join("\n"), impedimentos: a.impedimentos.join("\n"),
    proximosPassos: entram.map((p) => normalizarPasso({ id: novoId("p"), texto: p.texto, feito: false, ...(p.responsavel ? { responsavel: p.responsavel } : {}), prazo: p.prazo })),
    criadoEm: agora, atualizadoEm: agora,
  });
  let nova: Tarefa = { ...t, registros: [...t.registros, registro] };
  for (const c of a.concluidos) if (escolhas.concluidos.includes(c.chave)) nova = comPassoAlternado(nova, c.registroId, c.passoId, true);
  if (escolhas.status && a.status && a.status !== t.status) {
    nova = aplicarStatus(nova, a.status, t, "Atualizado ao começar o dia, pelo que você contou.");
    if (a.status === "aguardando" && a.esperando) nova = comEspera(nova, a.esperando);
  }
  return nova;
}

/** A tarefa como foco de hoje. Tarefa fechada (o usuário acabou de concluir pela atualização) não vira foco. */
export const comFocoDoPlano = (t: Tarefa, hoje = hojeISO()): Tarefa => (STATUS_ABERTOS.includes(t.status) && t.focoEm !== hoje ? comFocoEm(t, hoje) : t);

// ---------- 6. o plano guardado no navegador ----------

export interface ItemDoPlanoDoDia { tarefaId: string; oQue: string; porQue: string; inicio: string | null; fim: string | null }

export interface PlanoDoDia {
  v: 1;
  /** O dia do plano (AAAA-MM-DD). No dia seguinte ele deixa de valer. */
  data: string;
  feitoEm: string;
  resumo: string;
  alertas: string[];
  itens: ItemDoPlanoDoDia[];
  depois: { tarefaId: string; motivo: string }[];
}

/** O plano como fica guardado: os itens que o usuário deixou marcados, na ordem do Copilot. */
export function planoAplicado(l: LeituraDoDia, base: BaseDoDia, aplicados: readonly ItemDoPlanoLido[], agora = agoraISO()): PlanoDoDia {
  return {
    v: 1, data: base.hoje, feitoEm: agora, resumo: l.resumo, alertas: l.alertas,
    itens: aplicados.map((i) => ({ tarefaId: i.tarefaId, oQue: i.oQue, porQue: i.porQue, inicio: i.inicio, fim: i.fim })),
    depois: l.depois,
  };
}

/** O que foi lido do navegador é entrada não confiável: data de verdade, ids no formato do app, horas válidas, tetos. Forma torta = sem plano. */
export function normalizarPlanoDoDia(v: unknown): PlanoDoDia | null {
  const o = obj(v);
  if (!o || o.v !== 1 || !dataReal(o.data)) return null;
  const id = (x: unknown) => (typeof x === "string" && ID_VALIDO.test(x) ? x : "");
  const itens = lista(o.itens, 12)
    .map(obj)
    .filter((x): x is Objeto => !!x)
    .map((x) => {
      const inicio = horaValida(x.inicio) ? x.inicio : null;
      const fim = horaValida(x.fim) ? x.fim : null;
      const vale = !!inicio && !!fim && emMinutos(fim) > emMinutos(inicio);
      return { tarefaId: id(x.tarefaId), oQue: linha(x.oQue, 400), porQue: linha(x.porQue, 300), inicio: vale ? inicio : null, fim: vale ? fim : null };
    })
    .filter((x) => x.tarefaId)
    .filter((x, i, a) => a.findIndex((y) => y.tarefaId === x.tarefaId) === i);
  if (!itens.length) return null;
  return {
    v: 1, data: o.data, feitoEm: linha(o.feitoEm, 40), resumo: paragrafo(o.resumo, 900),
    alertas: lista(o.alertas, 8).map((x) => linha(x, 300)).filter(Boolean),
    itens,
    depois: lista(o.depois, 40).map(obj).filter((x): x is Objeto => !!x).map((x) => ({ tarefaId: id(x.tarefaId), motivo: linha(x.motivo, 300) })).filter((x) => x.tarefaId),
  };
}

/** O plano é de hoje. */
export const planoDoDiaVale = (p: PlanoDoDia | null, hoje: string): p is PlanoDoDia => !!p && p.data === hoje;

export type SituacaoNoPlano = "a_fazer" | "feita" | "saiu";

/** Como está uma tarefa do plano agora: fechada é "feita"; aberta que deixou de ser foco de hoje "saiu" do plano. */
export function situacaoNoPlano(t: Tarefa | undefined, hoje: string): SituacaoNoPlano {
  if (!t) return "saiu";
  if (!STATUS_ABERTOS.includes(t.status)) return t.status === "concluida" ? "feita" : "saiu";
  return t.focoEm === hoje ? "a_fazer" : "saiu";
}

/** O plano em texto simples, para copiar (para o gestor, para a daily). */
export function textoDoPlanoDoDia(p: PlanoDoDia, tarefas: Tarefa[]): string {
  const titulo = (id: string) => tarefas.find((t) => t.id === id)?.titulo ?? "(tarefa que não existe mais)";
  const L = [`Plano de ${nomeDoDia(p.data)}, ${formatarData(p.data)}`];
  if (p.resumo) L.push("", p.resumo);
  L.push("");
  p.itens.forEach((i, n) => L.push(`${n + 1}. ${i.inicio && i.fim ? `${i.inicio} às ${i.fim}: ` : ""}${titulo(i.tarefaId)}${i.oQue ? `. ${i.oQue}` : ""}`));
  if (p.depois.length) L.push("", "Fica para depois:", ...p.depois.map((x) => `- ${titulo(x.tarefaId)}${x.motivo ? ` (${x.motivo})` : ""}`));
  if (p.alertas.length) L.push("", "Atenção hoje:", ...p.alertas.map((a) => `- ${a}`));
  return L.join("\n");
}

/** Nome do status proposto, para a prévia ("Passar para Aguardando"). */
export const nomeDoStatusProposto = (s: Status) => nomeStatus(s);
