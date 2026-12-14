import { type Reuniao, normalizarReuniao } from "./reuniao";
import { type DefinicaoDeVariavel, Registro, STATUS, Status, agoraISO, normalizarDefinicoes, normalizarRegistro } from "./tipos";

// Rascunhos do editor de registro (só no cliente).
// Tudo o que é digitado no editor e ainda não foi salvo fica guardado aqui a cada mudança,
// para sobreviver a F5, janela fechada, navegador travado ou PC reiniciado.
// É uma cópia de segurança, não o dado: o registro só passa a existir quando é salvo na
// pasta de dados. Mora no localStorage de propósito, porque gravar em disco a cada tecla
// faria o OneDrive sincronizar sem parar. Some quando o registro é salvo ou descartado.
// Uma chave por tarefa + registro ("novo" para registro ainda não criado).

export interface Rascunho {
  tarefaId: string;
  registroId: string | null; // null = registro novo
  r: Registro;
  colado: string;
  // Só entram se o usuário mexeu em "atualizar a tarefa junto". Assim um rascunho antigo
  // não desfaz uma mudança de status feita depois dele.
  status?: Status;
  prioridade?: number;
  prazo?: string;
  concluir: string[];
  baseAtualizadoEm: string | null; // atualizadoEm do registro quando o rascunho começou
  salvoEm: string;
}

const PREFIXO = "nexo:rascunho:";

const chave = (tarefaId: string, registroId: string | null) => `${PREFIXO}${tarefaId}:${registroId ?? "novo"}`;

function interpretar(bruto: string | null): Rascunho | null {
  if (!bruto) return null;
  try {
    const x = JSON.parse(bruto) as Partial<Rascunho>;
    if (!x || typeof x !== "object" || typeof x.tarefaId !== "string" || !x.r || typeof x.r !== "object") return null;
    return {
      tarefaId: x.tarefaId,
      registroId: typeof x.registroId === "string" ? x.registroId : null,
      r: normalizarRegistro(x.r),
      colado: typeof x.colado === "string" ? x.colado : "",
      status: STATUS.some((s) => s.id === x.status) ? x.status : undefined,
      prioridade: typeof x.prioridade === "number" ? x.prioridade : undefined,
      prazo: typeof x.prazo === "string" ? x.prazo : undefined,
      concluir: Array.isArray(x.concluir) ? x.concluir.filter((c) => typeof c === "string") : [],
      baseAtualizadoEm: typeof x.baseAtualizadoEm === "string" ? x.baseAtualizadoEm : null,
      salvoEm: typeof x.salvoEm === "string" ? x.salvoEm : agoraISO(),
    };
  } catch {
    return null;
  }
}

export function lerRascunho(tarefaId: string, registroId: string | null): Rascunho | null {
  try {
    return interpretar(localStorage.getItem(chave(tarefaId, registroId)));
  } catch {
    return null;
  }
}

// Devolve false se o navegador não deixou gravar (armazenamento cheio ou bloqueado).
// Quem chama precisa saber, para não prometer um rascunho que não existe.
export function gravarRascunho(x: Omit<Rascunho, "salvoEm">): boolean {
  try {
    localStorage.setItem(chave(x.tarefaId, x.registroId), JSON.stringify({ ...x, salvoEm: agoraISO() }));
    return true;
  } catch {
    return false;
  }
}

export function apagarRascunho(tarefaId: string, registroId: string | null) {
  try {
    localStorage.removeItem(chave(tarefaId, registroId));
  } catch {}
}

// ---------- bloco de notas ----------
// A folha é gravada na pasta de dados alguns instantes depois de o usuário parar de digitar.
// Nesse intervalo (ou se a gravação falhar) o texto fica aqui, para não se perder com F5,
// janela fechada ou travamento. Some assim que a gravação de verdade dá certo.

const PREFIXO_NOTA = "nexo:nota-pendente:";

export interface NotaPendente {
  titulo: string;
  texto: string;
  em: string;
}

export function lerNotaPendente(id: string): NotaPendente | null {
  try {
    const x = JSON.parse(localStorage.getItem(PREFIXO_NOTA + id) || "null") as Partial<NotaPendente> | null;
    if (!x || typeof x.texto !== "string") return null;
    return { titulo: typeof x.titulo === "string" ? x.titulo : "", texto: x.texto, em: typeof x.em === "string" ? x.em : agoraISO() };
  } catch {
    return null;
  }
}

export function gravarNotaPendente(id: string, titulo: string, texto: string): boolean {
  try {
    localStorage.setItem(PREFIXO_NOTA + id, JSON.stringify({ titulo, texto, em: agoraISO() }));
    return true;
  } catch {
    return false;
  }
}

export function apagarNotaPendente(id: string) {
  try {
    localStorage.removeItem(PREFIXO_NOTA + id);
  } catch {}
}

// ---------- prompt da biblioteca ainda não gravado (3.29) ----------
// Como a folha do bloco de notas: o editor de prompt grava sozinho depois de uma pausa na digitação, e até lá o
// texto fica aqui. Some assim que a gravação de verdade dá certo.

const PREFIXO_PROMPT = "nexo:prompt-pendente:";

export interface PromptPendente {
  titulo: string;
  quando: string;
  texto: string;
  /** Os campos (3.30). Ausente = o rascunho é de antes da 3.30, e valem os campos gravados. */
  variaveis?: DefinicaoDeVariavel[];
  em: string;
}

export function lerPromptPendente(id: string): PromptPendente | null {
  try {
    const x = JSON.parse(localStorage.getItem(PREFIXO_PROMPT + id) || "null") as Partial<PromptPendente> | null;
    if (!x || typeof x.texto !== "string") return null;
    const s = (v: unknown) => (typeof v === "string" ? v : "");
    const variaveis = Array.isArray(x.variaveis) ? normalizarDefinicoes(x.variaveis) : undefined;
    return { titulo: s(x.titulo), quando: s(x.quando), texto: x.texto, ...(variaveis ? { variaveis } : {}), em: s(x.em) || agoraISO() };
  } catch {
    return null;
  }
}

export function gravarPromptPendente(id: string, v: { titulo: string; quando: string; texto: string; variaveis?: DefinicaoDeVariavel[] }): boolean {
  try {
    localStorage.setItem(PREFIXO_PROMPT + id, JSON.stringify({ ...v, em: agoraISO() }));
    return true;
  } catch {
    return false;
  }
}

export function apagarPromptPendente(id: string) {
  try {
    localStorage.removeItem(PREFIXO_PROMPT + id);
  } catch {}
}

// O que foi preenchido nos campos de um prompt (3.30), para voltar na próxima vez que o prompt for usado. Pode ter
// material colado (um e-mail, um código), então não fica para sempre: some depois de 14 dias sem uso, e o botão
// "Limpar campos" apaga na hora. É cópia de conveniência, não dado: perder não estraga nada.
const PREFIXO_VALORES = "nexo:prompt-valores:";
const VALORES_VALEM_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_VALORES = 400_000;

export type ValoresGuardados = Record<string, string | string[] | boolean>;

export function lerValoresDoPrompt(id: string): ValoresGuardados {
  try {
    const x = JSON.parse(localStorage.getItem(PREFIXO_VALORES + id) || "null") as { em?: unknown; valores?: unknown } | null;
    if (!x || typeof x !== "object" || !x.valores || typeof x.valores !== "object" || Array.isArray(x.valores)) return {};
    const em = typeof x.em === "string" ? Date.parse(x.em) : NaN;
    if (!Number.isFinite(em) || Date.now() - em > VALORES_VALEM_MS) {
      localStorage.removeItem(PREFIXO_VALORES + id);
      return {};
    }
    const out: ValoresGuardados = {};
    for (const [k, v] of Object.entries(x.valores as Record<string, unknown>)) {
      // o localStorage é entrada não confiável: "__proto__" atribuído a um objeto comum trocaria o protótipo dele
      if (!Object.prototype.hasOwnProperty.call(x.valores, k) || k.length > 60 || k === "__proto__" || k === "constructor" || k === "prototype") continue;
      if (typeof v === "string" || typeof v === "boolean") out[k] = v;
      else if (Array.isArray(v)) out[k] = v.filter((i): i is string => typeof i === "string").slice(0, 100);
    }
    return out;
  } catch {
    return {};
  }
}

export function gravarValoresDoPrompt(id: string, valores: ValoresGuardados): boolean {
  try {
    const texto = JSON.stringify({ em: agoraISO(), valores });
    if (texto.length > MAX_VALORES) return false;
    localStorage.setItem(PREFIXO_VALORES + id, texto);
    return true;
  } catch {
    return false;
  }
}

export function apagarValoresDoPrompt(id: string) {
  try {
    localStorage.removeItem(PREFIXO_VALORES + id);
  } catch {}
}

export function listarRascunhos(tarefaId: string): Rascunho[] {
  const out: Rascunho[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(`${PREFIXO}${tarefaId}:`)) continue;
      const x = interpretar(localStorage.getItem(k));
      if (x) out.push(x);
    }
  } catch {}
  return out.sort((a, b) => b.salvoEm.localeCompare(a.salvoEm));
}

// ---------- modo reunião ----------
// O que está sendo capturado numa reunião (anotações, decisões, passos) fica aqui a cada mudança,
// até virar registro na pasta de dados. Uma reunião por tarefa.

const PREFIXO_REUNIAO = "nexo:reuniao:";

export function lerReuniao(tarefaId: string): Reuniao | null {
  try {
    return normalizarReuniao(JSON.parse(localStorage.getItem(PREFIXO_REUNIAO + tarefaId) || "null"));
  } catch {
    return null;
  }
}

export function gravarReuniao(tarefaId: string, r: Reuniao): boolean {
  try {
    localStorage.setItem(PREFIXO_REUNIAO + tarefaId, JSON.stringify(r));
    return true;
  } catch {
    return false;
  }
}

export function apagarReuniao(tarefaId: string) {
  try {
    localStorage.removeItem(PREFIXO_REUNIAO + tarefaId);
  } catch {}
}

// O que foi escrito no Destravar (3.35): onde travou, o que já tentou e a resposta colada. O usuário escreve,
// vai ao Copilot e volta; se a aba fechar no meio, o texto volta ao reabrir o Destravar da mesma tarefa.
// Some ao aplicar, ao limpar, ou depois de 14 dias. Entrada não confiável: só texto, com teto.
const PREFIXO_DESTRAVAR = "nexo:destravar:";
const MAX_TEXTO_DO_DESTRAVAR = 4000;
const MAX_RESPOSTA_GUARDADA = 200_000;

export interface DestravarPendente { onde: string; tentei: string; resposta: string }

export function lerDestravarPendente(tarefaId: string): DestravarPendente | null {
  try {
    const x = JSON.parse(localStorage.getItem(PREFIXO_DESTRAVAR + tarefaId) || "null") as Record<string, unknown> | null;
    if (!x || typeof x !== "object" || Array.isArray(x)) return null;
    const em = typeof x.em === "string" ? Date.parse(x.em) : NaN;
    if (!Number.isFinite(em) || Date.now() - em > VALORES_VALEM_MS) {
      localStorage.removeItem(PREFIXO_DESTRAVAR + tarefaId);
      return null;
    }
    const texto = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
    const r = { onde: texto(x.onde, MAX_TEXTO_DO_DESTRAVAR), tentei: texto(x.tentei, MAX_TEXTO_DO_DESTRAVAR), resposta: texto(x.resposta, MAX_RESPOSTA_GUARDADA) };
    return r.onde.trim() || r.tentei.trim() || r.resposta.trim() ? r : null;
  } catch {
    return null;
  }
}

export function gravarDestravarPendente(tarefaId: string, v: DestravarPendente): boolean {
  try {
    if (!v.onde.trim() && !v.tentei.trim() && !v.resposta.trim()) {
      localStorage.removeItem(PREFIXO_DESTRAVAR + tarefaId);
      return true;
    }
    localStorage.setItem(PREFIXO_DESTRAVAR + tarefaId, JSON.stringify({
      em: agoraISO(), onde: v.onde.slice(0, MAX_TEXTO_DO_DESTRAVAR), tentei: v.tentei.slice(0, MAX_TEXTO_DO_DESTRAVAR), resposta: v.resposta.slice(0, MAX_RESPOSTA_GUARDADA),
    }));
    return true;
  } catch {
    return false;
  }
}

export function apagarDestravarPendente(tarefaId: string) {
  try {
    localStorage.removeItem(PREFIXO_DESTRAVAR + tarefaId);
  } catch {}
}

// O que foi escrito no "Começar o dia" da tela Assistente (3.36): a frase de cada tarefa, as outras coisas que
// aconteceram, as tarefas que o usuário escolheu contar e a resposta colada. O usuário escreve, vai ao Copilot
// e volta; se a aba fechar no meio, o texto volta ao reabrir a tela. Cada frase some quando vira registro (ou
// quando é apagada); o resto fica até 14 dias. Entrada não confiável: só texto, com teto, e ids no formato do app.
// Desde a 3.37 o mesmo rascunho serve aos três momentos do dia (manhã, durante, fim): as frases valem em qualquer
// um, mas a resposta colada é de um prompt só, e por isso o rascunho diz de que momento ela é.
const CHAVE_DO_DIA = "nexo:assistente-dia";
const MOMENTOS_DO_RASCUNHO = ["manha", "durante", "fim"] as const;
export type MomentoDoRascunho = (typeof MOMENTOS_DO_RASCUNHO)[number];
const MAX_FRASE_DO_DIA = 1500;
const MAX_OUTRAS_DO_DIA = 4000;
const MAX_TAREFAS_NO_RASCUNHO = 60;
const ID_DE_TAREFA = /^[a-zA-Z0-9_-]{1,80}$/;

export interface DiaPendente {
  /** O que foi escrito em cada tarefa (id da tarefa → texto). */
  textos: Record<string, string>;
  /** Tarefas que não estavam na lista de conferir e o usuário escolheu contar. */
  escolhidas: string[];
  outras: string;
  resposta: string;
  /** De que momento do dia é a resposta colada (lista fechada; qualquer outra coisa lida do navegador vira "manha"). */
  momento: MomentoDoRascunho;
}

export const DIA_PENDENTE_VAZIO: DiaPendente = { textos: {}, escolhidas: [], outras: "", resposta: "", momento: "manha" };

const diaTemAlgo = (v: DiaPendente) => !!v.outras.trim() || !!v.resposta.trim() || v.escolhidas.length > 0 || Object.values(v.textos).some((t) => t.trim());

export function lerDiaPendente(): DiaPendente {
  try {
    const x = JSON.parse(localStorage.getItem(CHAVE_DO_DIA) || "null") as Record<string, unknown> | null;
    if (!x || typeof x !== "object" || Array.isArray(x)) return DIA_PENDENTE_VAZIO;
    const em = typeof x.em === "string" ? Date.parse(x.em) : NaN;
    if (!Number.isFinite(em) || Date.now() - em > VALORES_VALEM_MS) {
      localStorage.removeItem(CHAVE_DO_DIA);
      return DIA_PENDENTE_VAZIO;
    }
    const texto = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
    // Object.create(null): um id como "__proto__" vira uma chave comum, não mexe no protótipo
    const textos: Record<string, string> = Object.create(null);
    const brutos = x.textos && typeof x.textos === "object" && !Array.isArray(x.textos) ? (x.textos as Record<string, unknown>) : {};
    for (const id of Object.keys(brutos).slice(0, MAX_TAREFAS_NO_RASCUNHO)) {
      const t = texto(brutos[id], MAX_FRASE_DO_DIA);
      if (ID_DE_TAREFA.test(id) && t.trim()) textos[id] = t;
    }
    const escolhidas = (Array.isArray(x.escolhidas) ? x.escolhidas : []).filter((id): id is string => typeof id === "string" && ID_DE_TAREFA.test(id)).slice(0, MAX_TAREFAS_NO_RASCUNHO);
    const momento = (MOMENTOS_DO_RASCUNHO as readonly unknown[]).includes(x.momento) ? (x.momento as MomentoDoRascunho) : "manha";
    return { textos: { ...textos }, escolhidas: [...new Set(escolhidas)], outras: texto(x.outras, MAX_OUTRAS_DO_DIA), resposta: texto(x.resposta, MAX_RESPOSTA_GUARDADA), momento };
  } catch {
    return DIA_PENDENTE_VAZIO;
  }
}

export function gravarDiaPendente(v: DiaPendente): boolean {
  try {
    if (!diaTemAlgo(v)) {
      localStorage.removeItem(CHAVE_DO_DIA);
      return true;
    }
    const textos: Record<string, string> = {};
    for (const [id, t] of Object.entries(v.textos).slice(0, MAX_TAREFAS_NO_RASCUNHO)) if (ID_DE_TAREFA.test(id) && t.trim()) textos[id] = t.slice(0, MAX_FRASE_DO_DIA);
    localStorage.setItem(CHAVE_DO_DIA, JSON.stringify({
      em: agoraISO(), textos, escolhidas: v.escolhidas.slice(0, MAX_TAREFAS_NO_RASCUNHO), outras: v.outras.slice(0, MAX_OUTRAS_DO_DIA), resposta: v.resposta.slice(0, MAX_RESPOSTA_GUARDADA),
      momento: (MOMENTOS_DO_RASCUNHO as readonly unknown[]).includes(v.momento) ? v.momento : "manha",
    }));
    return true;
  } catch {
    return false;
  }
}
