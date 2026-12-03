// Conversar com o Copilot (3.33): o Perguntar virou uma conversa. Cada pergunta vira um prompt com as fontes (as
// tarefas escolhidas, o que está ligado a elas e, se for o caso, o que a busca acha no resto do Nexo), o Copilot
// responde num bloco JSON, a resposta volta colada e pode ir para a linha do tempo da tarefa depois de uma prévia.
//
// Não há API: a conversa do lado do Copilot é a janela dele, e a daqui é conversas.json. Por isso:
//   - a primeira pergunta leva o prompt completo (regras, formato e fontes); as seguintes levam só o que é novo,
//     porque o Copilot ainda tem o resto na mesma conversa. Se ele perdeu a conversa, "Mandar tudo de novo"
//     refaz o prompt completo com as fontes de antes (mesmos rótulos) e um resumo do que já foi conversado;
//   - as fontes são numeradas para a conversa inteira (F1, F2... até F99): uma resposta da terceira pergunta pode
//     citar uma fonte da primeira, e a citação continua levando ao lugar certo;
//   - a resposta colada é entrada não confiável: o JSON é conferido campo a campo, os tamanhos são limitados, os
//     destinos das citações vêm das fontes do app (nunca do texto) e nada vai para a tarefa sem a prévia.
// Tudo aqui é função pura. A tela (components/perguntar) só desenha e grava.

import { type Fonte, type FonteCitada, TAMANHOS, buscarFontes, destinoDaChave, fontesCitadas, fontesDasTarefas, fontesDeNovo, ligarFontes, paginaDaResposta, semHtml, type Consulta, type TipoFonte } from "./perguntar";
import { quemSouEu } from "./prompts";
import { paraTextoPlano } from "./texto-rico";
import type { Fala } from "./transcricao";
import {
  type ConfiancaDaResposta, type Conversa, type Dados, type FonteDaConversa, type MensagemDaConversa, type ParaATarefa, type PassoProposto, type Registro, type Tarefa,
  MAX_BRUTA_DA_CONVERSA, MAX_FONTES_DA_CONVERSA, MAX_PERGUNTA_DA_CONVERSA, MAX_RESPOSTA_DA_CONVERSA, ROTULO_DE_FONTE,
  agoraISO, dataLocal, formatarData, hojeISO, nomeStatus, normalizarConversa, normalizarMensagemDaConversa, normalizarParaATarefa, normalizarPasso, normalizarRegistro, novoId, semAcento, vazioDoPanorama,
} from "./tipos";

// ---------- a conversa ----------

/** Uma conversa nova, ainda não gravada (ela só vai para a pasta de dados quando a primeira pergunta sai). */
export function conversaNova(x: { tarefaIds?: string[]; noNexo?: boolean; categoriaId?: string | null; tamanho?: Conversa["tamanho"] } = {}, agora = agoraISO()): Conversa {
  return normalizarConversa({ id: novoId("cv"), titulo: "", tarefaIds: x.tarefaIds ?? [], noNexo: x.noNexo ?? false, categoriaId: x.categoriaId ?? null, tamanho: x.tamanho ?? "medio", mensagens: [], criadaEm: agora, atualizadaEm: agora });
}

/** O título que a conversa ganha da primeira pergunta: a primeira linha, sem espaço sobrando, até 80 caracteres. */
export function tituloDaConversa(pergunta: string): string {
  const l = (pergunta || "").split("\n").map((x) => x.trim()).find(Boolean)?.replace(/\s+/g, " ") ?? "";
  if (!l) return "Conversa";
  return l.length > 80 ? `${l.slice(0, 77).replace(/\s+\S*$/, "")}...` : l;
}

/** As fontes que a conversa já mandou ao Copilot, na ordem em que foram mandadas (a primeira vez de cada uma vale). */
export function fontesMandadas(c: Conversa): FonteDaConversa[] {
  const out = new Map<string, FonteDaConversa>();
  for (const m of c.mensagens) if (m.papel === "eu") for (const f of m.fontes ?? []) if (!out.has(f.chave)) out.set(f.chave, f);
  return [...out.values()];
}

const numeroDo = (rotulo: string) => Number(ROTULO_DE_FONTE.exec(rotulo)?.[1] ?? 0);

/** O número da próxima fonte nova ("F7" depois de F1 a F6). */
export function proximoNumero(c: Conversa): number {
  return fontesMandadas(c).reduce((n, f) => Math.max(n, numeroDo(f.rotulo)), 0) + 1;
}

/** A pergunta que ainda espera a resposta do Copilot (a última mensagem é minha), ou null. */
export function perguntaPendente(c: Conversa): MensagemDaConversa | null {
  const u = c.mensagens.at(-1);
  return u && u.papel === "eu" ? u : null;
}

/** A pergunta a que uma resposta responde (a mensagem minha logo antes dela). */
export function perguntaDa(c: Conversa, respostaId: string): MensagemDaConversa | null {
  const i = c.mensagens.findIndex((m) => m.id === respostaId);
  for (let j = i - 1; j >= 0; j--) if (c.mensagens[j].papel === "eu") return c.mensagens[j];
  return null;
}

/** As fontes que as respostas da conversa podem citar, com o destino recalculado dos dados de agora. */
export function citaveisDaConversa(c: Conversa, dados: Dados): FonteCitada[] {
  return fontesMandadas(c).map((f) => {
    const d = destinoDaChave(f.chave, dados);
    return { ...f, tipo: d?.tipo ?? (f.chave.split(":")[0] as TipoFonte), rota: d?.rota ?? "", interno: d?.interno ?? null };
  });
}

/** As tarefas da conversa que ainda existem, na ordem escolhida. */
export function tarefasDaConversa(c: Pick<Conversa, "tarefaIds">, dados: Dados): Tarefa[] {
  const porId = new Map(dados.tarefas.map((t) => [t.id, t]));
  return c.tarefaIds.map((id) => porId.get(id)).filter((t): t is Tarefa => !!t);
}

/** A conversa procura no resto do Nexo? Sem tarefa, sempre. */
export const procuraNoNexo = (c: Pick<Conversa, "tarefaIds" | "noNexo">) => !c.tarefaIds.length || c.noNexo;

// ---------- o turno: as fontes novas e o prompt de uma pergunta ----------

export interface CandidataDoTurno {
  fonte: Fonte;
  /** false: o usuário tirou esta fonte do prompt (ela volta a ser oferecida na próxima pergunta). */
  dentro: boolean;
}

export interface Turno {
  /** O que tinha a ver com a pergunta, na ordem do prompt, com o que o usuário tirou marcado. */
  candidatas: CandidataDoTurno[];
  /** As fontes que vão neste prompt, com os rótulos da conversa (as novas; ao recomeçar, as de antes também). */
  novas: Fonte[];
  /** Ao recomeçar: as fontes de antes, mandadas de novo com os mesmos rótulos. */
  deNovo: Fonte[];
  prompt: string;
  /** Fontes que tinham a ver mas não couberam no tamanho escolhido. */
  deFora: number;
  /** A conversa chegou a 99 fontes: nada de novo cabe mais nela. */
  cheia: boolean;
  /** Prompt completo (primeira pergunta ou recomeço) ou só a continuação. */
  completo: boolean;
}

export interface OpcoesDoTurno {
  /** O Copilot perdeu a conversa: manda tudo de novo. */
  recomecar?: boolean;
  /** Chaves das fontes que o usuário tirou deste prompt. */
  fora?: ReadonlySet<string>;
  transcricoes?: { paginaId: string; falas: Fala[] }[];
  hoje?: string;
}

/** Monta o que vai para o Copilot nesta pergunta. Não grava nada. */
export function montarTurno(c: Conversa, pergunta: string, dados: Dados, opcoes: OpcoesDoTurno = {}): Turno {
  const hoje = opcoes.hoje ?? hojeISO();
  const limite = TAMANHOS[c.tamanho] ?? TAMANHOS.medio;
  const mandadas = fontesMandadas(c);
  const excluir = new Set(mandadas.map((f) => f.chave));
  // o que nasceu desta conversa (o registro levado para a tarefa, a página guardada) é a própria resposta: não volta como fonte
  for (const k of nascidoDaConversa(c, dados)) excluir.add(k);
  const tarefas = tarefasDaConversa(c, dados);
  const procurar = procuraNoNexo(c);

  // as tarefas primeiro; quando também se procura no resto do Nexo, elas ficam com dois terços do espaço
  const daTarefa = tarefas.length
    ? fontesDasTarefas(pergunta, dados, tarefas.map((t) => t.id), { limite: procurar ? Math.round(limite * 0.65) : limite, excluir, hoje })
    : { fontes: [] as Fonte[], deFora: 0 };
  const usado = daTarefa.fontes.reduce((n, f) => n + f.trecho.length + f.titulo.length + 40, 0);
  for (const f of daTarefa.fontes) excluir.add(f.chave);
  const doNexo = procurar && pergunta.trim()
    ? buscarFontes(pergunta, dados, { categoriaId: c.categoriaId, limite: Math.max(Math.round(limite * 0.35), limite - usado), excluir, transcricoes: opcoes.transcricoes, hoje })
    : { fontes: [] as Fonte[], deFora: 0 };

  let n = proximoNumero(c);
  let deFora = daTarefa.deFora + doNexo.deFora;
  let cheia = false;
  const candidatas: CandidataDoTurno[] = [];
  const novas: Fonte[] = [];
  for (const f of [...daTarefa.fontes, ...doNexo.fontes]) {
    const dentro = !opcoes.fora?.has(f.chave);
    if (dentro && n > MAX_FONTES_DA_CONVERSA) { cheia = true; deFora++; continue; }
    const fonte = dentro ? { ...f, rotulo: `F${n++}` } : { ...f, rotulo: "" };
    candidatas.push({ fonte, dentro });
    if (dentro) novas.push(fonte);
  }

  const completo = !!opcoes.recomecar || !c.mensagens.length;
  const deNovo = opcoes.recomecar && mandadas.length ? fontesDeNovo(dados, mandadas, { pergunta, limite, transcricoes: opcoes.transcricoes }) : [];
  const prompt = completo
    ? promptCompleto(c, pergunta, [...deNovo, ...novas], tarefas, { hoje, recomecar: !!opcoes.recomecar, dados })
    : promptDeContinuacao(pergunta, novas);
  return { candidatas, novas, deNovo, prompt, deFora, cheia, completo };
}

/** As chaves de fonte do que foi guardado a partir desta conversa: os registros com o conversaId dela e as páginas. */
export function nascidoDaConversa(c: Conversa, dados: Dados): string[] {
  const out: string[] = [];
  for (const t of dados.tarefas) for (const r of t.registros) if (r.conversaId === c.id) out.push(`registro:${t.id}:${r.id}`);
  for (const m of c.mensagens) if (m.paginaId) out.push(`pagina:${m.paginaId}`);
  return out;
}

const cabecalhoDaFonte = (f: Pick<Fonte, "rotulo" | "titulo" | "contexto" | "data">) =>
  `[${f.rotulo}] ${f.titulo}${f.data ? ` (${formatarData(f.data)})` : ""}${f.contexto ? `, ${f.contexto}` : ""}`;

const blocoDeFontes = (fontes: Fonte[]) => fontes.flatMap((f) => [cabecalhoDaFonte(f), f.trecho || "(sem texto)", ""]);

/** O formato da resposta, com o porquê de cada campo. A tela lê com lerRespostaDaConversa(). */
export const FORMATO_DA_RESPOSTA = `Formato da resposta: responda SÓ com um bloco de código json, sem texto antes nem depois, assim:

\`\`\`json
{
  "nexo": "conversa",
  "resposta": "A resposta em Markdown, com as citações [F1] depois de cada afirmação.",
  "confianca": "alta",
  "faltou": "",
  "para_a_tarefa": {
    "titulo": "",
    "resumo": "",
    "decisoes": [],
    "proximos_passos": [{ "texto": "", "responsavel": "", "prazo": "" }],
    "impedimentos": []
  },
  "perguntas_seguintes": []
}
\`\`\`

Como preencher:
- "resposta": a resposta inteira, em Markdown (pode ter **negrito**, listas e tabelas). As quebras de linha vão como \\n dentro do texto.
- "confianca": "alta" quando as fontes respondem com clareza, "media" quando respondem em parte, "baixa" quando quase não respondem.
- "faltou": o que as fontes não responderam. Vazio se nada faltou.
- "para_a_tarefa": o que vale anotar na linha do tempo da tarefa a partir desta resposta: um título curto, um resumo de uma ou duas frases, as decisões, os próximos passos (responsável e prazo AAAA-MM-DD só quando as fontes disserem) e os impedimentos. O que não houver fica vazio ("" ou []).
- "perguntas_seguintes": até 3 perguntas curtas que eu poderia fazer em seguida e que as fontes ajudam a responder.`;

const LEMBRETE_DO_FORMATO = 'Responda SÓ com o bloco ```json do mesmo formato de antes ("nexo": "conversa", "resposta", "confianca", "faltou", "para_a_tarefa", "perguntas_seguintes").';

/** O que copiar para o Copilot quando a resposta veio sem o formato ou cortada: ele repete a mesma resposta no formato. */
export const PEDIR_O_FORMATO = `A sua última resposta não veio no formato que combinamos, ou veio cortada. Repita a mesma resposta, sem mudar o conteúdo. ${LEMBRETE_DO_FORMATO}`;

function sobreAsTarefas(tarefas: Tarefa[], dados: Dados): string {
  if (!tarefas.length) return "";
  const nome = (t: Tarefa) => {
    const cat = dados.categorias.items.find((c) => c.id === t.categoriaId)?.nome;
    return `"${t.titulo}" (${[nomeStatus(t.status), cat ? `categoria ${cat}` : "", t.prazo ? `prazo ${formatarData(t.prazo)}` : ""].filter(Boolean).join(", ")})`;
  };
  return tarefas.length === 1 ? `A conversa é sobre a tarefa ${nome(tarefas[0])}.` : `A conversa é sobre estas tarefas: ${tarefas.map(nome).join("; ")}.`;
}

/** O que já foi conversado, para o Copilot que perdeu a conversa: as perguntas inteiras e as respostas encurtadas. */
export function resumoDaConversa(c: Conversa, maxTurnos = 8): string {
  const pares: string[] = [];
  for (const m of c.mensagens) {
    if (m.papel === "eu") pares.push(`Eu perguntei: ${m.texto.replace(/\s+/g, " ").trim()}`);
    else {
      const t = paraTextoPlano(m.texto).replace(/\s+/g, " ").trim();
      pares.push(`Você respondeu: ${t.length > 1200 ? `${t.slice(0, 1200).trimEnd()} [...]` : t}`);
    }
  }
  const ultimos = pares.slice(-maxTurnos * 2);
  return [pares.length > ultimos.length ? "(o começo da conversa ficou de fora)" : "", ...ultimos].filter(Boolean).join("\n\n");
}

function promptCompleto(c: Conversa, pergunta: string, fontes: Fonte[], tarefas: Tarefa[], o: { hoje: string; recomecar: boolean; dados: Dados }): string {
  const sobre = sobreAsTarefas(tarefas, o.dados);
  return [
    o.recomecar
      ? "Vamos retomar uma conversa sobre o meu trabalho que você perdeu. Abaixo estão as fontes que eu já tinha mandado (com os mesmos números), as novas e o que já conversamos."
      : "Vamos conversar sobre o meu trabalho. Responda usando SOMENTE as fontes abaixo, tiradas do meu organizador de tarefas (o Nexo), e o que eu disser nesta conversa.",
    quemSouEu().trim(),
    sobre,
    "",
    "Regras:",
    "- Responda em português do Brasil, direto ao ponto: comece pela resposta e, se ajudar, detalhe em tópicos curtos.",
    "- Use SOMENTE o que está nas fontes e nesta conversa. Não invente nomes, datas, números nem conclusões.",
    "- Depois de cada afirmação, cite de onde ela veio entre colchetes, assim: [F2]. Se veio de mais de uma fonte: [F1][F4].",
    "- Se as fontes não responderem, ou responderem só em parte, diga isso com clareza e conte o que faltou.",
    "- Se duas fontes disserem coisas diferentes, mostre as duas com as datas e diga qual é a mais recente.",
    "- Eu vou continuar a conversa com outras perguntas: as fontes valem para a conversa inteira, e as que eu mandar depois continuam a numeração.",
    `- Hoje é ${formatarData(o.hoje)}.`,
    "",
    FORMATO_DA_RESPOSTA,
    "",
    "Fontes:",
    "",
    ...(fontes.length ? blocoDeFontes(fontes) : ["(nenhuma fonte achada: diga que o Nexo não tem nada sobre isso)", ""]),
    ...(o.recomecar && c.mensagens.length ? ["O que já conversamos:", "", resumoDaConversa(c), ""] : []),
    `Minha pergunta: ${pergunta.trim()}`,
  ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n").trim() + "\n";
}

function promptDeContinuacao(pergunta: string, novas: Fonte[]): string {
  return [
    "Continuando a nossa conversa sobre o meu trabalho (Nexo). As mesmas regras: só as fontes desta conversa, a citação [F1] depois de cada afirmação e nada inventado.",
    "",
    ...(novas.length ? ["Fontes novas para esta pergunta (a numeração continua):", "", ...blocoDeFontes(novas)] : ["Não há fontes novas: use as que já mandei nesta conversa.", ""]),
    `Minha pergunta: ${pergunta.trim()}`,
    "",
    LEMBRETE_DO_FORMATO,
  ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n").trim() + "\n";
}

// ---------- a resposta colada ----------

/**
 * Conserta o que costuma vir errado num JSON escrito à mão por uma IA: quebra de linha crua dentro de um texto,
 * barra invertida que não é escape de JSON (o Markdown escreve "\*"), vírgula sobrando antes de fechar uma lista.
 * Só mexe no que impede a leitura; o que já é JSON válido sai igual.
 */
export function repararJson(s: string): string {
  let out = "";
  let dentro = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (dentro) {
      if (ch === "\\") {
        const prox = s[i + 1] ?? "";
        if (/["\\/bfnrtu]/.test(prox)) { out += ch + prox; i++; }
        else out += "\\\\";
        continue;
      }
      if (ch === '"') { dentro = false; out += ch; continue; }
      if (ch === "\n") { out += "\\n"; continue; }
      if (ch === "\t") { out += "\\t"; continue; }
      if (ch < " ") continue;
      out += ch;
      continue;
    }
    if (ch === '"') { dentro = true; out += ch; continue; }
    if (ch === ",") {
      let j = i + 1;
      while (j < s.length && /\s/.test(s[j])) j++;
      if (s[j] === "}" || s[j] === "]") continue;
    }
    out += ch;
  }
  return out;
}

/** Acha o JSON no que foi colado: puro, dentro de ```cercas``` (a primeira que ler), ou com conversa em volta. */
export function lerJsonTolerante(texto: string): unknown {
  const t = (texto || "").replace(/\r/g, "").replace(/^﻿/, "").trim();
  const tentativas = [t];
  for (const m of t.matchAll(/```[ \t]*(?:json)?[ \t]*\n?([\s\S]*?)```/gi)) tentativas.push(m[1].trim());
  const ini = t.indexOf("{");
  const fim = t.lastIndexOf("}");
  if (ini >= 0 && fim > ini) tentativas.push(t.slice(ini, fim + 1));
  for (const s of tentativas) {
    if (!s.startsWith("{") && !s.startsWith("[")) continue;
    for (const v of [s, repararJson(s)]) {
      try {
        return JSON.parse(v);
      } catch {}
    }
  }
  return undefined;
}

export interface LeituraDaResposta {
  /** false: não dá para pôr na conversa (vazio, grande demais, o próprio prompt, JSON cortado ou sem a resposta). */
  ok: boolean;
  erro: string;
  formato: "json" | "livre" | null;
  texto: string;
  confianca: ConfiancaDaResposta | null;
  faltou: string;
  paraATarefa: ParaATarefa | null;
  seguintes: string[];
  /** O que foi deixado de fora ou não bateu, para o usuário saber. */
  avisos: string[];
}

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const primeiro = (o: Record<string, unknown>, chaves: string[]) => chaves.map((k) => o[k]).find((v) => v !== undefined && v !== null);

/** Um texto que veio como lista ("- a\n- b") ou como lista de verdade (["a", "b"]) vira lista. */
function emLista(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  if (typeof v !== "string") return [];
  return v.split("\n").map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter((l) => l && !vazioDoPanorama(l));
}

export function confiancaDoTexto(v: unknown): ConfiancaDaResposta | null {
  const s = semAcento(typeof v === "string" ? v : "").trim();
  if (/^(alta|alto|high|grande)\b/.test(s)) return "alta";
  if (/^(media|medio|medium|parcial|moderada)\b/.test(s)) return "media";
  if (/^(baixa|baixo|low|pequena)\b/.test(s)) return "baixa";
  return null;
}

/** Um bloco ```json ou chaves do formato entre aspas: o que foi colado queria ser o JSON do formato. */
const pareceJson = (t: string) => /```\s*json/i.test(t) || /^\s*\{/.test(t) || /"(nexo|resposta|confianca|para_a_tarefa|perguntas_seguintes)"\s*:/.test(t);

/** Lê a resposta colada do Copilot. Não grava nada: quem grava é a tela, com comResposta(). */
export function lerRespostaDaConversa(colado: string, prompt?: string): LeituraDaResposta {
  const falha = (erro: string): LeituraDaResposta => ({ ok: false, erro, formato: null, texto: "", confianca: null, faltou: "", paraATarefa: null, seguintes: [], avisos: [] });
  const texto = (colado || "").replace(/\r/g, "").trim();
  if (!texto) return falha("Cole a resposta do Copilot.");
  if (texto.length > MAX_BRUTA_DA_CONVERSA) return falha("A resposta colada é grande demais. No Copilot, copie só o bloco de código da resposta.");
  if (prompt && (/^(Vou mandar um pedido em \d+ partes|Parte \d+ de \d+)/.test(texto) || prompt.trim().startsWith(texto.slice(0, 200))))
    return falha("Isto é o prompt, não a resposta. No Copilot, copie a resposta dele (o botão de copiar do bloco de código) e cole aqui.");

  const json = lerJsonTolerante(texto);
  if (json !== undefined) {
    const raiz = obj(json);
    const dentro = raiz ? (obj(raiz.conversa) ?? raiz) : null;
    let resposta = dentro ? primeiro(dentro, ["resposta", "answer", "response", "texto"]) : undefined;
    if (Array.isArray(resposta)) resposta = resposta.filter((x) => typeof x === "string").join("\n\n");
    if (typeof resposta !== "string" || !resposta.trim())
      return falha('O JSON não tem o campo "resposta". Peça ao Copilot para seguir o formato do prompt e cole de novo.');
    // resposta com "\n" escrito (escape duplo) e nenhuma quebra de verdade: o Copilot escapou duas vezes
    let t = resposta.trim();
    if (!t.includes("\n") && t.includes("\\n")) t = t.replace(/\\n/g, "\n");
    const avisos: string[] = [];
    if (t.length > MAX_RESPOSTA_DA_CONVERSA) {
      t = t.slice(0, MAX_RESPOSTA_DA_CONVERSA);
      avisos.push("A resposta era longa demais e foi cortada no fim.");
    }
    const bruto = obj(primeiro(dentro!, ["para_a_tarefa", "paraATarefa", "para_tarefa", "tarefa", "registro"]));
    const paraATarefa = bruto
      ? normalizarParaATarefa({
          titulo: primeiro(bruto, ["titulo", "título", "title"]),
          resumo: primeiro(bruto, ["resumo", "summary"]),
          decisoes: emLista(primeiro(bruto, ["decisoes", "decisões", "decisions"])),
          passos: emLista(primeiro(bruto, ["proximos_passos", "proximosPassos", "passos", "proximos", "next_steps"])).map((p) => {
            const o = obj(p);
            return o ? { texto: primeiro(o, ["texto", "acao", "ação", "passo", "descricao", "o_que"]), responsavel: primeiro(o, ["responsavel", "responsável", "quem", "dono"]), prazo: primeiro(o, ["prazo", "data", "ate", "até"]) } : p;
          }),
          impedimentos: emLista(primeiro(bruto, ["impedimentos", "bloqueios", "riscos"])),
        })
      : null;
    const seguintes = emLista(primeiro(dentro!, ["perguntas_seguintes", "seguintes", "perguntas", "sugestoes", "follow_up"]))
      .filter((x): x is string => typeof x === "string")
      .map((x) => x.replace(/\s+/g, " ").trim().slice(0, 300))
      .filter(Boolean)
      .slice(0, 3);
    const faltouBruto = primeiro(dentro!, ["faltou", "lacunas", "o_que_faltou"]);
    const faltou = (Array.isArray(faltouBruto) ? faltouBruto.filter((x) => typeof x === "string").join("\n") : typeof faltouBruto === "string" ? faltouBruto : "").trim().slice(0, 2000);
    const conf = primeiro(dentro!, ["confianca", "confiança", "confidence"]);
    const confianca = confiancaDoTexto(conf);
    if (conf !== undefined && !confianca && !vazioDoPanorama(String(conf ?? ""))) avisos.push(`Não reconheci a confiança "${String(conf).slice(0, 40)}".`);
    return { ok: true, erro: "", formato: "json", texto: t, confianca, faltou: vazioDoPanorama(faltou) ? "" : faltou, paraATarefa, seguintes, avisos };
  }
  if (pareceJson(texto))
    return falha("O JSON parece ter vindo cortado. No Copilot, use o botão de copiar do bloco de código, ou peça para ele repetir só o JSON.");
  return {
    ok: true, erro: "", formato: "livre", texto: texto.slice(0, MAX_RESPOSTA_DA_CONVERSA), confianca: null, faltou: "", paraATarefa: null, seguintes: [],
    avisos: ["O Copilot respondeu em texto, não no formato pedido. A resposta aparece como veio, sem as sugestões para a tarefa."],
  };
}

/** Citações da resposta a fontes que a conversa nunca mandou (o Copilot inventou um número). */
export function citacoesSemFonte(texto: string, c: Conversa): string[] {
  const mandadas = new Set(fontesMandadas(c).map((f) => f.rotulo));
  return fontesCitadas(texto).filter((r) => !mandadas.has(r));
}

// ---------- mudar a conversa (sempre devolvem uma conversa nova) ----------

const comAgora = (c: Conversa, mensagens: MensagemDaConversa[], agora: string, extra: Partial<Conversa> = {}): Conversa =>
  normalizarConversa({ ...c, ...extra, mensagens, atualizadaEm: agora });

/** A pergunta sai: entra na conversa com as fontes novas e o prompt (que fica só até a resposta chegar). */
export function comPergunta(c: Conversa, texto: string, turno: Pick<Turno, "novas" | "prompt">, opcoes: { recomecou?: boolean; agora?: string } = {}): Conversa {
  const agora = opcoes.agora ?? agoraISO();
  const msg = normalizarMensagemDaConversa({
    id: novoId("m"), papel: "eu", texto: texto.trim().slice(0, MAX_PERGUNTA_DA_CONVERSA), em: agora,
    fontes: turno.novas.map(({ rotulo, chave, titulo, contexto, data }) => ({ rotulo, chave, titulo, contexto, data })),
    recomecou: opcoes.recomecou === true, prompt: turno.prompt,
  });
  return comAgora(c, [...c.mensagens, msg], agora, { titulo: c.mensagens.length && c.titulo ? c.titulo : tituloDaConversa(texto) });
}

/** A resposta lida entra na conversa, e o prompt da pergunta pendente sai (já serviu). */
export function comResposta(c: Conversa, leitura: LeituraDaResposta, bruta: string, agora = agoraISO()): { conversa: Conversa; id: string } {
  const pendente = perguntaPendente(c);
  const id = novoId("m");
  const msg = normalizarMensagemDaConversa({
    id, papel: "copilot", texto: leitura.texto, em: agora, bruta: bruta.trim(), formato: leitura.formato ?? "livre",
    confianca: leitura.confianca, faltou: leitura.faltou, paraATarefa: leitura.paraATarefa, seguintes: leitura.seguintes,
  });
  const mensagens = c.mensagens.map((m) => (m === pendente ? normalizarMensagemDaConversa({ ...m, prompt: undefined }) : m));
  return { conversa: comAgora(c, [...mensagens, msg], agora), id };
}

/** Desistir da pergunta que espera a resposta: ela sai da conversa e o texto volta para o campo. */
export function semPerguntaPendente(c: Conversa, agora = agoraISO()): { conversa: Conversa; texto: string } {
  const p = perguntaPendente(c);
  if (!p) return { conversa: c, texto: "" };
  return { conversa: comAgora(c, c.mensagens.slice(0, -1), agora), texto: p.texto };
}

/** Uma mensagem mudada (marcar onde a resposta foi guardada, por exemplo). */
export function comMensagem(c: Conversa, id: string, fn: (m: MensagemDaConversa) => MensagemDaConversa, agora = agoraISO()): Conversa {
  return comAgora(c, c.mensagens.map((m) => (m.id === id ? normalizarMensagemDaConversa(fn(m)) : m)), agora);
}

/** A resposta foi guardada na linha do tempo de uma tarefa. */
export const comLevado = (c: Conversa, id: string, tarefaId: string, registroId: string, agora = agoraISO()) =>
  comMensagem(c, id, (m) => ({ ...m, levadoPara: [...(m.levadoPara ?? []), { tarefaId, registroId, em: agora }] }), agora);

// ---------- levar para a tarefa ----------

export type TipoDoRegistroDaConversa = "nota" | "decisao" | "atividade";

export interface EscolhasDoRegistro {
  tipo: TipoDoRegistroDaConversa;
  titulo: string;
  resumo: string;
  /** A resposta inteira vai nas anotações, com as citações ligadas e a lista das fontes. */
  comResposta: boolean;
  decisoes: string[];
  passos: PassoProposto[];
  impedimentos: string[];
  /** Vale para o assunto todo (aparece em "Referência do assunto" na categoria). */
  referencia: boolean;
}

/** O primeiro parágrafo de verdade da resposta, em texto, para o resumo quando o Copilot não mandou um. */
export function primeiroParagrafo(md: string, max = 600): string {
  const p = (md || "").split(/\n\s*\n/).map((x) => paraTextoPlano(x).replace(/\s*\[F\d{1,2}\]/g, "").replace(/\s+/g, " ").trim()).find((x) => x.length > 0) ?? "";
  return p.length > max ? `${p.slice(0, max - 3).replace(/\s+\S*$/, "")}...` : p;
}

/**
 * A tarefa que a janela "Levar para a tarefa" já traz escolhida: a primeira da conversa ou, numa conversa sobre o
 * Nexo inteiro, a mais citada na resposta (pela chave das fontes: a própria tarefa, um registro ou um passo dela).
 * Empate fica com a citada primeiro. Só tarefas que existem; nenhuma, "".
 */
export function tarefaSugeridaParaLevar(c: Pick<Conversa, "tarefaIds">, resposta: string, citaveis: FonteCitada[], existe: (id: string) => boolean): string {
  const daConversa = c.tarefaIds.find(existe);
  if (daConversa) return daConversa;
  const porRotulo = new Map(citaveis.map((f) => [f.rotulo, f]));
  const conta = new Map<string, number>();
  for (const r of fontesCitadas(resposta)) {
    const m = /^(?:tarefa|registro|passo):([a-zA-Z0-9_-]{1,80})(?::|$)/.exec(porRotulo.get(r)?.chave ?? "");
    if (m && existe(m[1])) conta.set(m[1], (conta.get(m[1]) ?? 0) + 1);
  }
  let melhor = "";
  for (const [id, n] of conta) if (!melhor || n > (conta.get(melhor) ?? 0)) melhor = id;
  return melhor;
}

/** O que a prévia de "Levar para a tarefa" começa marcando: tudo o que o Copilot sugeriu. */
export function escolhasIniciais(pergunta: string, resposta: MensagemDaConversa): EscolhasDoRegistro {
  const p = resposta.paraATarefa;
  return {
    tipo: p?.decisoes.length && !p.passos.length ? "decisao" : "nota",
    titulo: p?.titulo || tituloDaConversa(pergunta),
    resumo: p?.resumo || primeiroParagrafo(resposta.texto),
    comResposta: true,
    decisoes: [...(p?.decisoes ?? [])],
    passos: (p?.passos ?? []).map((x) => ({ ...x })),
    impedimentos: [...(p?.impedimentos ?? [])],
    referencia: false,
  };
}

/** As anotações do registro: a pergunta, a resposta com as citações ligadas às fontes e a lista das fontes. */
export function anotacoesDaResposta(pergunta: string, resposta: string, fontes: FonteCitada[], hoje = hojeISO()): string {
  const { texto } = paginaDaResposta(pergunta, resposta, fontes, hoje);
  return `**Pergunta ao Copilot:** ${semHtml(pergunta.replace(/\s+/g, " ").trim())}\n\n${texto}`;
}

/** O registro que nasce da resposta, para entrar na tarefa com comRegistroRecebido() (dentro de atualizarTarefa). */
export function registroDaResposta(
  c: Conversa, pergunta: string, resposta: MensagemDaConversa, e: EscolhasDoRegistro, fontes: FonteCitada[], hoje = hojeISO(), agora = agoraISO(),
): Registro {
  const lista = (xs: string[]) => xs.map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
  return normalizarRegistro({
    id: novoId("r"),
    tipo: e.tipo,
    data: hoje,
    titulo: e.titulo.replace(/\s+/g, " ").trim().slice(0, 200) || tituloDaConversa(pergunta),
    participantes: [],
    anotacoes: e.comResposta ? anotacoesDaResposta(pergunta, resposta.texto, fontes, hoje) : `**Pergunta ao Copilot:** ${semHtml(pergunta.replace(/\s+/g, " ").trim())}`,
    resumoIA: e.resumo.trim().slice(0, 3000),
    decisoes: lista(e.decisoes).map((x) => `- ${x}`).join("\n"),
    proximosPassos: e.passos
      .filter((x) => x.texto.trim())
      .map((x) => normalizarPasso({ id: novoId("p"), texto: x.texto.replace(/\s+/g, " ").trim(), feito: false, ...(x.responsavel.trim() ? { responsavel: x.responsavel.trim() } : {}), prazo: x.prazo })),
    impedimentos: lista(e.impedimentos).join("\n"),
    respostaIABruta: resposta.bruta ?? "",
    referencia: e.referencia,
    conversaId: c.id,
    criadoEm: agora,
    atualizadoEm: agora,
  });
}

// ---------- o resto ----------

/** Perguntas para começar, conforme o que está escolhido. */
export function sugestoesParaComecar(quantasTarefas: number): string[] {
  if (quantasTarefas === 1)
    return [
      "Qual é a situação desta tarefa e o que vem agora?",
      "O que está pendente e com quem?",
      "O que já foi decidido até aqui?",
      "Que riscos ou impedimentos eu devia olhar?",
      "Escreva uma mensagem de status curta para o meu gestor.",
    ];
  if (quantasTarefas > 1)
    return [
      "Como cada uma destas tarefas está?",
      "O que está pendente em cada uma e com quem?",
      "Onde uma tarefa depende da outra?",
      "Escreva um status curto das tarefas para o meu gestor.",
    ];
  return ["O que ficou decidido sobre ", "O que está pendente com ", "Como funciona o processo de ", "Quem pode ajudar com ", "O que está travando "];
}

/** A conversa em texto, para copiar: as perguntas, as respostas e as fontes citadas. */
export function textoDaConversa(c: Conversa, fontes: FonteCitada[]): string {
  const L = [`# ${c.titulo}`, ""];
  for (const m of c.mensagens) {
    if (m.papel === "eu") L.push(`**Eu:** ${m.texto.trim()}`, "");
    else L.push(`**Copilot:**`, "", m.texto.trim(), "");
  }
  const citadas = new Set(c.mensagens.filter((m) => m.papel === "copilot").flatMap((m) => fontesCitadas(m.texto)));
  const usadas = fontes.filter((f) => citadas.has(f.rotulo));
  if (usadas.length) L.push("Fontes:", ...usadas.map((f) => `- ${f.rotulo}: ${f.titulo}${f.data ? ` (${formatarData(f.data)})` : ""}${f.contexto ? `, ${f.contexto}` : ""}`));
  return L.join("\n").trim() + "\n";
}

/** A resposta com as citações ligadas, para mostrar (a mesma regra da página: destino calculado, nunca lido). */
export const respostaLigada = (texto: string, fontes: FonteCitada[]) => ligarFontes(texto, fontes);

/**
 * A consulta do Perguntar de antes da 3.33 (nexo:pergunta, no navegador) vira uma conversa, para a pergunta e a
 * resposta que estavam lá não sumirem da tela. Só quando há uma resposta colada para uma pergunta copiada.
 */
export function conversaDaConsulta(q: Consulta, agora = agoraISO()): Conversa | null {
  if (!q.perguntaCopiada.trim() || !q.resposta.trim()) return null;
  const c = conversaNova({ noNexo: true, categoriaId: q.categoriaId || null, tamanho: q.tamanho }, agora);
  const pergunta = normalizarMensagemDaConversa({ id: novoId("m"), papel: "eu", texto: q.perguntaCopiada, em: agora, fontes: q.copiadas });
  const resposta = normalizarMensagemDaConversa({ id: novoId("m"), papel: "copilot", texto: q.resposta, em: agora, bruta: q.resposta, formato: "livre" });
  return normalizarConversa({ ...c, titulo: tituloDaConversa(q.perguntaCopiada), mensagens: [pergunta, resposta] });
}

/** Quantos caracteres, para mostrar ("cerca de 7 mil caracteres"). */
export function tamanhoEmTexto(n: number): string {
  if (n < 1000) return `${n} caracteres`;
  return `cerca de ${Math.max(1, Math.round(n / 1000)).toLocaleString("pt-BR")} mil caracteres`;
}

// ---------- a lista de conversas ----------

const diaEmMs = 86_400_000;
const diasAte = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / diaEmMs);

export interface GrupoDeConversas {
  chave: "fixadas" | "hoje" | "ontem" | "semana" | "mes" | "antes";
  rotulo: string;
  conversas: Conversa[];
}

const ROTULOS_DOS_GRUPOS: Record<GrupoDeConversas["chave"], string> = {
  fixadas: "Fixadas", hoje: "Hoje", ontem: "Ontem", semana: "Nos últimos 7 dias", mes: "Nos últimos 30 dias", antes: "Antes",
};

/** As conversas da lista lateral: fixadas primeiro, depois por quando mudaram, em grupos de data. */
export function gruposDeConversas(conversas: Conversa[], hoje = hojeISO()): GrupoDeConversas[] {
  const ordem = [...conversas].sort((a, b) => b.atualizadaEm.localeCompare(a.atualizadaEm) || a.id.localeCompare(b.id));
  const grupos = new Map<GrupoDeConversas["chave"], Conversa[]>();
  for (const c of ordem) {
    const d = diasAte(dataLocal(c.atualizadaEm) || hoje, hoje);
    const chave: GrupoDeConversas["chave"] = c.fixada ? "fixadas" : d <= 0 ? "hoje" : d === 1 ? "ontem" : d <= 7 ? "semana" : d <= 30 ? "mes" : "antes";
    grupos.set(chave, [...(grupos.get(chave) ?? []), c]);
  }
  return (["fixadas", "hoje", "ontem", "semana", "mes", "antes"] as const)
    .filter((k) => grupos.has(k))
    .map((k) => ({ chave: k, rotulo: ROTULOS_DOS_GRUPOS[k], conversas: grupos.get(k)! }));
}

/** Procura na lista: título, perguntas e respostas, sem acento e com todas as palavras. */
export function filtrarConversas(conversas: Conversa[], busca: string): Conversa[] {
  const palavras = semAcento(busca).split(/\s+/).filter(Boolean);
  if (!palavras.length) return conversas;
  return conversas.filter((c) => {
    const tudo = semAcento([c.titulo, ...c.mensagens.map((m) => m.texto)].join(" "));
    return palavras.every((p) => tudo.includes(p));
  });
}

/** A última coisa dita na conversa, em uma linha, para a lista. */
export function ultimaFala(c: Conversa): string {
  const m = c.mensagens.at(-1);
  if (!m) return "";
  const t = paraTextoPlano(m.texto).replace(/\s*\[F\d{1,2}\]/g, "").replace(/\s+/g, " ").trim();
  return m.papel === "eu" ? `Você: ${t}` : t;
}

// ---------- o rascunho da tela (no navegador, não é dado) ----------

/**
 * O que a tela guarda no navegador (nexo:conversa-rascunhos) enquanto não vira dado: o contexto da conversa que
 * ainda não começou e o que está escrito em cada campo. É cópia de segurança do que ainda não foi gravado:
 * a pergunta só entra em conversas.json quando sai, e a resposta colada, quando é lida.
 */
export interface RascunhosDaConversa {
  nova: { tarefaIds: string[]; noNexo: boolean; categoriaId: string | null; tamanho: Conversa["tamanho"] };
  /** "nova" (a conversa que ainda não começou), o id de uma conversa (o campo de pergunta) e "resposta:<id>" (a resposta colada). */
  textos: Record<string, string>;
}

export const RASCUNHOS_VAZIOS: RascunhosDaConversa = { nova: { tarefaIds: [], noNexo: false, categoriaId: null, tamanho: "medio" }, textos: {} };

const CHAVE_DE_RASCUNHO = /^(?:nova|(?:resposta:)?[a-zA-Z0-9_-]{1,80})$/;
const NOMES_PROIBIDOS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_RASCUNHOS = 40;

export function normalizarRascunhosDaConversa(v: unknown): RascunhosDaConversa {
  const o = obj(v) ?? {};
  const n = obj(o.nova) ?? {};
  const base = conversaNova({
    tarefaIds: Array.isArray(n.tarefaIds) ? (n.tarefaIds as string[]) : [],
    noNexo: n.noNexo === true,
    categoriaId: typeof n.categoriaId === "string" ? n.categoriaId : null,
    tamanho: n.tamanho as Conversa["tamanho"],
  }, "2000-01-01T00:00:00.000Z");
  const textos: Record<string, string> = {};
  const brutos = obj(o.textos) ?? {};
  for (const k of Object.keys(brutos).slice(0, 200)) {
    if (Object.keys(textos).length >= MAX_RASCUNHOS) break;
    const t = brutos[k];
    const nome = k.startsWith("resposta:") ? k.slice(9) : k;
    if (!CHAVE_DE_RASCUNHO.test(k) || NOMES_PROIBIDOS.has(nome) || typeof t !== "string" || !t) continue;
    textos[k] = t.slice(0, k.startsWith("resposta:") ? MAX_BRUTA_DA_CONVERSA : MAX_PERGUNTA_DA_CONVERSA);
  }
  return { nova: { tarefaIds: base.tarefaIds, noNexo: base.noNexo, categoriaId: base.categoriaId, tamanho: base.tamanho }, textos };
}

/** Muda um texto do rascunho (vazio apaga a entrada). */
export function comTextoDoRascunho(r: RascunhosDaConversa, chave: string, texto: string): RascunhosDaConversa {
  const textos = { ...r.textos };
  if (texto) textos[chave] = texto;
  else delete textos[chave];
  return normalizarRascunhosDaConversa({ ...r, textos });
}
