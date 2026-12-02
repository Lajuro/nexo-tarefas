// Estúdio de prompts (3.29, refeito na 3.30): os prompts do dia a dia guardados no app, com campos {{assim}} que a
// tela pede antes de copiar, modelos prontos que seguem as boas práticas, uma conferência que explica o que falta
// num prompt, o "Melhorar com o Copilot" e o "Criar com o Copilot" (sem API, como tudo no app: copiar um pedido,
// colar a resposta).
//
// Cada {{variável}} do texto é um campo do formulário de Usar. O tipo do campo (texto, texto longo, escolha, várias
// opções, número, data, sim ou não, tarefa, página) fica em PromptGuardado.variaveis, ligado ao texto pela chave do
// nome; variável sem definição tem o tipo adivinhado pelo nome (inferirVariavel). Opções também podem vir escritas
// no próprio nome, {{tom: direto | cordial | formal}}, que é o jeito do Copilot (e de quem escreve à mão) dizer
// que ali é uma escolha.
//
// Tudo aqui é puro (sem tela e sem disco). A tela é app/prompts/page.tsx e components/prompts/; o dado é
// PromptGuardado (lib/tipos.ts), gravado em prompts.json.
//
// A resposta do Copilot e o arquivo importado são entrada não confiável: lerMelhoria(), lerPromptCriado() e
// lerArquivoDePrompts() só devolvem o que a tela mostra numa prévia, nada é gravado sem o usuário confirmar, e o
// texto continua sendo só texto (nunca vira caminho, id ou código; os ids são sempre gerados aqui).

import { chaveDaTag } from "./tags";
import {
  type DefinicaoDeVariavel, MAX_TEXTO_DO_PROMPT, MAX_VERSOES_DO_PROMPT, type PromptGuardado, type TipoDeVariavel, agoraISO, chaveDaVariavel,
  formatarData, normalizarDefinicoes, novoId, normalizarPromptGuardado, semAcento,
} from "./tipos";

// ---------- variáveis ----------

/** {{nome}}: até 60 caracteres, sem chaves nem quebra de linha dentro. */
const VARIAVEL = /\{\{\s*([^{}\n]{1,60}?)\s*\}\}/g;
const chaveDe = chaveDaVariavel;
const sem = semAcento;

const DIAS_DA_SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
function diaDaSemana(hoje: string) {
  const [a, m, d] = hoje.split("-").map(Number);
  const dt = new Date(a, (m || 1) - 1, d || 1);
  return Number.isNaN(dt.getTime()) ? "" : DIAS_DA_SEMANA[dt.getDay()];
}

/** As variáveis preenchidas sozinhas (quando o prompt não tem uma definição própria para elas). */
export const VARIAVEIS_AUTOMATICAS: Record<string, { nome: string; descricao: string; valor: (hoje: string) => string }> = {
  hoje: { nome: "hoje", descricao: "a data de hoje", valor: (hoje) => formatarData(hoje) },
  data: { nome: "data", descricao: "a data de hoje", valor: (hoje) => formatarData(hoje) },
  "dia da semana": { nome: "dia da semana", descricao: "o dia da semana de hoje", valor: diaDaSemana },
};

export interface VariavelDoPrompt {
  /** Como está escrita no texto (a primeira vez). */
  nome: string;
  /** Sem acento e sem maiúscula: "{{Squad}}" e "{{squad}}" são a mesma. */
  chave: string;
  /** Preenchida sozinha ({{hoje}}). */
  automatica: boolean;
  /** Quantas vezes aparece no texto. */
  vezes: number;
}

/** As variáveis do texto, na ordem em que aparecem, sem repetir. Uma definição guardada tira o "automática". */
export function variaveisDoPrompt(texto: string, definicoes: DefinicaoDeVariavel[] = []): VariavelDoPrompt[] {
  const out = new Map<string, VariavelDoPrompt>();
  const definidas = new Set(definicoes.map((d) => d.chave));
  for (const m of (texto || "").matchAll(VARIAVEL)) {
    const nome = m[1].trim();
    const chave = chaveDe(nome);
    if (!chave) continue;
    const ja = out.get(chave);
    if (ja) { ja.vezes++; continue; }
    out.set(chave, { nome, chave, automatica: chave in VARIAVEIS_AUTOMATICAS && !definidas.has(chave), vezes: 1 });
  }
  return [...out.values()];
}

// ---------- o tipo de cada campo ----------

/** O que cada tipo é, para a tela (nome, uma linha de explicação) e para o pedido ao Copilot. */
export const TIPOS_DE_CAMPO: Record<TipoDeVariavel, { nome: string; explicacao: string }> = {
  texto: { nome: "Texto curto", explicacao: "Uma linha: um nome, um assunto, uma palavra." },
  longo: { nome: "Texto longo", explicacao: "Várias linhas: o material a analisar, o contexto, um e-mail colado." },
  escolha: { nome: "Escolha", explicacao: "Uma opção de uma lista: o tom, o formato, o tipo do diagrama." },
  varias: { nome: "Várias opções", explicacao: "Marcar quantas quiser de uma lista: os critérios, as fontes dos dados." },
  numero: { nome: "Número", explicacao: "Uma quantidade: palavras, minutos, itens." },
  data: { nome: "Data", explicacao: "Um dia no calendário. Entra no texto como 20/11/26." },
  sim_nao: { nome: "Sim ou não", explicacao: "Liga e desliga um trecho do prompt, como \"incluir exemplos\"." },
  tarefa: { nome: "Tarefa do Nexo", explicacao: "Escolher uma tarefa: entra o cabeçalho, os passos em aberto e os últimos registros." },
  pagina: { nome: "Página do Nexo", explicacao: "Escolher uma página da Documentação: entra o texto dela." },
};

const SINGULARES_EM_S = new Set(["status", "mes", "pais", "gas", "bonus", "virus", "campus", "lapis", "atlas", "cais", "onibus", "tenis"]);

const comMaiuscula = (t: string) => t.charAt(0).toLocaleUpperCase("pt-BR") + t.slice(1);

/** Opções escritas no próprio nome: {{tom: direto | cordial | formal}} ou {{tom: direto, cordial, formal}}. */
export function opcoesNoNome(nome: string): { rotulo: string; opcoes: string[]; outro: boolean } | null {
  const m = /^([^:]{1,40}?)\s*:\s*(.+)$/.exec((nome || "").trim());
  if (!m) return null;
  const sep = m[2].includes("|") ? "|" : ",";
  let outro = false;
  const fim = /\s*(?:\.\.\.|…|\betc\.?)$/i;
  const opcoes = m[2]
    .split(sep)
    .map((o) => {
      const t = o.trim();
      if (fim.test(t)) { outro = true; return t.replace(fim, "").trim(); }
      return t;
    })
    .filter(Boolean);
  if (opcoes.length < 2 || opcoes.some((o) => o.length > 60)) return null;
  return { rotulo: m[1].trim(), opcoes, outro };
}

const PARECE_DATA = /(^|\s)(prazo|vencimento|ate quando|data)(\s|$)/;
const PARECE_NUMERO = /^(quantos|quantas|quantidade|numero de|duracao|minutos|limite de|maximo de|total de)(\s|$)|(em minutos|em horas|em dias)$/;
const PARECE_LONGO =
  /^(cole|colar|descreva|escreva|detalhe|liste)(\s|$)|(^|\s)(texto|anotacoes|anotacao|codigo|material|descricao|justificativa|historico|transcricao|conteudo|logs?|trecho|relato|contexto|situacao atual)(\s|$)/;

/** O tipo adivinhado pelo nome, para variável sem definição guardada. */
export function inferirVariavel(nome: string): DefinicaoDeVariavel {
  const chave = chaveDe(nome);
  const op = opcoesNoNome(nome);
  if (op) {
    const ultima = chaveDe(op.rotulo).split(" ").pop() ?? "";
    const plural = /s$/.test(ultima) && !SINGULARES_EM_S.has(ultima);
    return { chave, tipo: plural ? "varias" : "escolha", rotulo: comMaiuscula(op.rotulo), opcoes: op.opcoes, ...(op.outro ? { outro: true } : {}) };
  }
  if (PARECE_DATA.test(chave)) return { chave, tipo: "data" };
  if (PARECE_NUMERO.test(chave)) return { chave, tipo: "numero" };
  if (PARECE_LONGO.test(chave)) return { chave, tipo: "longo" };
  return { chave, tipo: "texto" };
}

/** A definição que vale para uma variável: a guardada no prompt, ou a adivinhada pelo nome. */
export function definicaoDa(nome: string, definicoes: DefinicaoDeVariavel[] = []): DefinicaoDeVariavel {
  const chave = chaveDe(nome);
  return definicoes.find((d) => d.chave === chave) ?? inferirVariavel(nome);
}

export interface CampoDoPrompt {
  nome: string;
  chave: string;
  /** O nome que o formulário mostra. */
  rotulo: string;
  def: DefinicaoDeVariavel;
  /** A definição está guardada no prompt (senão, foi adivinhada). */
  guardada: boolean;
  vezes: number;
}

/** O nome de um campo para a tela: o rótulo, ou a parte antes dos dois pontos ({{tom: a | b}} vira "tom"). */
/** O nome no formulário: o que foi dado em "Nome no formulário" ou, sem ele, o nome do texto com a primeira letra maiúscula ("idioma" vira "Idioma"). */
export function rotuloDoCampo(nome: string, def?: DefinicaoDeVariavel) {
  return def?.rotulo || comMaiuscula(opcoesNoNome(nome)?.rotulo || nome);
}

/**
 * Os campos do formulário (as variáveis que não são automáticas), as automáticas e as definições que sobraram
 * (guardadas, mas a variável saiu do texto: a tela oferece pôr de volta ou esquecer).
 */
export function camposDoPrompt(texto: string, definicoes: DefinicaoDeVariavel[] = []) {
  const vars = variaveisDoPrompt(texto, definicoes);
  const porChave = new Map(definicoes.map((d) => [d.chave, d]));
  const campos: CampoDoPrompt[] = vars
    .filter((v) => !v.automatica)
    .map((v) => {
      const guardada = porChave.get(v.chave);
      const def = guardada ?? inferirVariavel(v.nome);
      return { nome: v.nome, chave: v.chave, rotulo: rotuloDoCampo(v.nome, def), def, guardada: !!guardada, vezes: v.vezes };
    });
  const noTexto = new Set(vars.map((v) => v.chave));
  return { campos, automaticas: vars.filter((v) => v.automatica), sobrando: definicoes.filter((d) => !noTexto.has(d.chave)) };
}

// ---------- valores ----------

/** O valor de um campo no formulário: texto, lista (várias opções) ou ligado/desligado (sim ou não). */
export type ValorDaVariavel = string | string[] | boolean;
export type ValoresDoPrompt = Record<string, ValorDaVariavel>;

export interface ContextoDoPreenchimento {
  /** AAAA-MM-DD. */
  hoje: string;
  /** O texto de uma tarefa ou página escolhida num campo desse tipo (quem monta é a tela; null = não existe mais). */
  resolver?: (tipo: "tarefa" | "pagina", id: string, def: DefinicaoDeVariavel) => string | null;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** As opções marcadas de um campo de várias opções (aceita a lista ou o texto com uma por linha). */
export function listaDoValor(v: ValorDaVariavel | undefined): string[] {
  const l = Array.isArray(v) ? v : typeof v === "string" ? v.split("\n") : [];
  return l.map((x) => String(x).trim()).filter(Boolean);
}

/** Com que valor o campo começa (o "valor inicial" da definição). */
export function valorInicial(def: DefinicaoDeVariavel, hoje: string): ValorDaVariavel {
  const p = def.padrao ?? "";
  switch (def.tipo) {
    case "varias": return listaDoValor(p);
    case "sim_nao": return sem(p).trim() === "sim";
    case "data": return p === "hoje" ? hoje : ISO.test(p) ? p : "";
    default: return p;
  }
}

/** "a, b e c". */
export function juntarComE(itens: string[]) {
  if (itens.length <= 1) return itens.join("");
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

/** O que entra no texto no lugar da variável ("" = vazio). */
export function valorEmTexto(def: DefinicaoDeVariavel, v: ValorDaVariavel | undefined, ctx: ContextoDoPreenchimento): string {
  switch (def.tipo) {
    case "varias": {
      const l = listaDoValor(v);
      return def.juntar === "lista" ? l.map((x) => `- ${x}`).join("\n") : juntarComE(l);
    }
    case "sim_nao": {
      const ligado = v === true || (typeof v === "string" && sem(v).trim() === "sim");
      return ligado ? def.seSim ?? "Sim" : def.seNao ?? "Não";
    }
    case "data": {
      const s = typeof v === "string" ? v.trim() : "";
      if (s === "hoje") return formatarData(ctx.hoje);
      return ISO.test(s) ? formatarData(s) : s;
    }
    case "tarefa":
    case "pagina": {
      const id = typeof v === "string" ? v.trim() : "";
      return id ? (ctx.resolver?.(def.tipo, id, def) ?? "").trim() : "";
    }
    case "longo":
      return typeof v === "string" ? v.replace(/^\s*\n/, "").replace(/\s+$/, "") : "";
    default:
      return typeof v === "string" ? v.trim() : Array.isArray(v) ? juntarComE(listaDoValor(v)) : "";
  }
}

/** O campo está vazio? (Sim ou não nunca está: desligado também é uma resposta.) */
export function valorVazio(def: DefinicaoDeVariavel, v: ValorDaVariavel | undefined, ctx: ContextoDoPreenchimento) {
  if (def.tipo === "sim_nao") return false;
  return !valorEmTexto(def, v, ctx);
}

/** Um pedaço do prompt preenchido: texto fixo ou o lugar de uma variável (a prévia pinta cada um de um jeito). */
export type PedacoDoPrompt =
  | { t: "texto"; v: string }
  | { t: "variavel"; nome: string; chave: string; original: string; v: string; vazio: boolean; automatica: boolean; tipo: TipoDeVariavel };

/** O texto em pedaços, com cada variável já trocada pelo valor (ou marcada como vazia). */
export function pedacosDoPrompt(texto: string, valores: ValoresDoPrompt, ctx: ContextoDoPreenchimento, definicoes: DefinicaoDeVariavel[] = []): PedacoDoPrompt[] {
  const out: PedacoDoPrompt[] = [];
  const t = texto || "";
  const definidas = new Map(definicoes.map((d) => [d.chave, d]));
  let ultimo = 0;
  for (const m of t.matchAll(VARIAVEL)) {
    const i = m.index ?? 0;
    if (i > ultimo) out.push({ t: "texto", v: t.slice(ultimo, i) });
    ultimo = i + m[0].length;
    const nome = m[1].trim();
    const chave = chaveDe(nome);
    const def = definidas.get(chave);
    const auto = !def ? VARIAVEIS_AUTOMATICAS[chave] : undefined;
    if (auto) {
      out.push({ t: "variavel", nome, chave, original: m[0], v: auto.valor(ctx.hoje), vazio: false, automatica: true, tipo: "texto" });
      continue;
    }
    const efetiva = def ?? inferirVariavel(nome);
    const v = valorEmTexto(efetiva, valores[chave], ctx);
    out.push({ t: "variavel", nome, chave, original: m[0], v, vazio: efetiva.tipo === "sim_nao" ? false : !v, automatica: false, tipo: efetiva.tipo });
  }
  if (ultimo < t.length) out.push({ t: "texto", v: t.slice(ultimo) });
  return out;
}

// Marca o lugar de um "sim ou não" que não põe nada: a linha que só tem ele some inteira, sem deixar um buraco.
const SOME = "\u0000";

/**
 * O texto com as variáveis trocadas pelos valores (por chave). Variável sem valor fica como está ({{nome}}), para
 * a tela avisar e o Copilot pelo menos ver que ali faltou algo. `hoje` pode ser só a data (AAAA-MM-DD) ou o
 * contexto inteiro (com quem resolve tarefas e páginas).
 */
export function preencherPrompt(texto: string, valores: ValoresDoPrompt, hoje: string | ContextoDoPreenchimento, definicoes: DefinicaoDeVariavel[] = []): string {
  const ctx = typeof hoje === "string" ? { hoje } : hoje;
  const junto = pedacosDoPrompt(texto, valores, ctx, definicoes)
    .map((p) => (p.t === "texto" ? p.v : p.vazio ? p.original : p.tipo === "sim_nao" && !p.v ? SOME : p.v))
    .join("");
  return junto.replace(/^[ \t]*\u0000[ \t\u0000]*(\n|$)/gm, "").replace(/\u0000/g, "");
}

/** As variáveis que ainda não têm valor (as automáticas e as de sim ou não nunca faltam). */
export function variaveisFaltando(texto: string, valores: ValoresDoPrompt, definicoes: DefinicaoDeVariavel[] = [], ctx?: ContextoDoPreenchimento): CampoDoPrompt[] {
  const c = ctx ?? { hoje: "2000-01-01" };
  return camposDoPrompt(texto, definicoes).campos.filter((f) => valorVazio(f.def, valores[f.chave], c));
}

/** Os campos obrigatórios que estão vazios. */
export function obrigatoriasFaltando(texto: string, valores: ValoresDoPrompt, definicoes: DefinicaoDeVariavel[] = [], ctx?: ContextoDoPreenchimento) {
  return variaveisFaltando(texto, valores, definicoes, ctx).filter((f) => f.def.obrigatoria);
}

/** Os valores com que o formulário começa: os guardados da última vez (se ainda servem) por cima dos iniciais. */
export function valoresIniciais(campos: CampoDoPrompt[], hoje: string, guardados: ValoresDoPrompt = {}): ValoresDoPrompt {
  const out: ValoresDoPrompt = {};
  for (const c of campos) {
    const g = guardados[c.chave];
    const serve =
      g !== undefined &&
      (c.def.tipo === "sim_nao" ? typeof g === "boolean" : c.def.tipo === "varias" ? Array.isArray(g) : typeof g === "string");
    out[c.chave] = serve ? g : valorInicial(c.def, hoje);
  }
  return out;
}

// ---------- mexer nas variáveis ----------

/** Nome que serve para uma variável: sem chaves nem quebra de linha, até 60 caracteres. */
export const nomeDeVariavel = (nome: string) => (nome || "").replace(/[{}\n\r]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);

/** Troca o nome de uma variável em todo o texto (todas as vezes que ela aparece). */
export function renomearVariavel(texto: string, chave: string, novoNome: string): string {
  const nome = nomeDeVariavel(novoNome);
  if (!nome) return texto;
  return (texto || "").replace(VARIAVEL, (todo, bruto: string) => (chaveDe(bruto) === chave ? `{{${nome}}}` : todo));
}

/** As definições com esta trocada (ou acrescentada). */
export function comDefinicao(definicoes: DefinicaoDeVariavel[] = [], def: DefinicaoDeVariavel): DefinicaoDeVariavel[] {
  const i = definicoes.findIndex((d) => d.chave === def.chave);
  const nova = i >= 0 ? definicoes.map((d, k) => (k === i ? def : d)) : [...definicoes, def];
  return normalizarDefinicoes(nova);
}

/** As definições sem esta. */
export const semDefinicao = (definicoes: DefinicaoDeVariavel[] = [], chave: string) => definicoes.filter((d) => d.chave !== chave);

/** As definições depois de renomear a variável (a definição acompanha o nome novo). */
export function definicoesRenomeadas(definicoes: DefinicaoDeVariavel[] = [], chave: string, novoNome: string): DefinicaoDeVariavel[] {
  const nova = chaveDe(nomeDeVariavel(novoNome));
  if (!nova || nova === chave) return definicoes;
  const def = definicoes.find((d) => d.chave === chave);
  if (!def) return definicoes;
  return normalizarDefinicoes([...definicoes.filter((d) => d.chave !== chave && d.chave !== nova), { ...def, chave: nova }]);
}

/** A definição de um campo com o tipo trocado: guarda o que serve no tipo novo e põe os padrões do tipo. */
export function comTipo(def: DefinicaoDeVariavel, tipo: TipoDeVariavel): DefinicaoDeVariavel {
  const d: DefinicaoDeVariavel = { ...def, tipo };
  if (tipo !== def.tipo) delete d.padrao;
  if (tipo === "sim_nao") {
    if (d.seSim === undefined) d.seSim = "Sim";
    if (d.seNao === undefined) d.seNao = "Não";
  }
  return d;
}

/**
 * Tira do texto as opções escritas no nome ({{tom: direto | cordial}} vira {{tom}}) e guarda cada uma como
 * definição de escolha. Usado quando o prompt vem do Copilot e para "Organizar os campos". Não mexe no que já tem
 * definição, nem quando o nome curto já é de outra variável.
 */
export function extrairOpcoesDoTexto(texto: string, definicoes: DefinicaoDeVariavel[] = []): { texto: string; variaveis: DefinicaoDeVariavel[] } {
  let t = texto || "";
  let defs = [...definicoes];
  for (const v of variaveisDoPrompt(t, defs)) {
    if (v.automatica || defs.some((d) => d.chave === v.chave)) continue;
    const op = opcoesNoNome(v.nome);
    if (!op) continue;
    const curta = chaveDe(op.rotulo);
    if (!curta || variaveisDoPrompt(t).some((x) => x.chave === curta) || defs.some((d) => d.chave === curta)) continue;
    const inferida = inferirVariavel(v.nome);
    t = renomearVariavel(t, v.chave, op.rotulo);
    defs = [...defs, { ...inferida, chave: curta, rotulo: undefined }];
  }
  return { texto: t, variaveis: normalizarDefinicoes(defs) };
}

/** Avisos sobre os campos (não entram na nota da conferência). */
export function conferirVariaveis(texto: string, definicoes: DefinicaoDeVariavel[] = []): string[] {
  const t = texto || "";
  const avisos: string[] = [];
  const abertas = (t.match(/\{\{/g) ?? []).length;
  const certas = [...t.matchAll(VARIAVEL)].length;
  if (abertas > certas) avisos.push("Tem {{ sem fechar, ou com mais de 60 caracteres dentro: essa parte não vira campo. Confira as chaves duplas.");
  for (const c of camposDoPrompt(t, definicoes).campos) {
    const { def } = c;
    if ((def.tipo === "escolha" || def.tipo === "varias") && (def.opcoes?.length ?? 0) < 2 && !def.outro)
      avisos.push(`O campo “${c.rotulo}” é de ${def.tipo === "escolha" ? "escolha" : "várias opções"}, mas tem menos de duas opções. Acrescente as opções em Campos.`);
    if (def.tipo === "sim_nao" && !(def.seSim ?? "Sim").trim() && !(def.seNao ?? "Não").trim())
      avisos.push(`O campo “${c.rotulo}” é sim ou não, mas não põe nada no texto em nenhum dos dois casos.`);
  }
  return avisos;
}

/** Um trecho do texto no editor de Escrever: texto comum, um campo, uma automática ou um {{ que não fechou. */
export type MarcaDoTexto = { t: "texto" | "aberta"; v: string } | { t: "campo" | "automatica"; v: string; chave: string };

/** O texto em trechos, para o editor pintar os campos por trás do que se digita (o texto não muda). */
export function marcasDoTexto(texto: string, definicoes: DefinicaoDeVariavel[] = []): MarcaDoTexto[] {
  const t = texto || "";
  const definidas = new Set(definicoes.map((d) => d.chave));
  const out: MarcaDoTexto[] = [];
  const solto = (v: string) => {
    let i = 0;
    for (const m of v.matchAll(/\{\{/g)) {
      const k = m.index ?? 0;
      if (k > i) out.push({ t: "texto", v: v.slice(i, k) });
      out.push({ t: "aberta", v: "{{" });
      i = k + 2;
    }
    if (i < v.length) out.push({ t: "texto", v: v.slice(i) });
  };
  let ultimo = 0;
  for (const m of t.matchAll(VARIAVEL)) {
    const i = m.index ?? 0;
    if (i > ultimo) solto(t.slice(ultimo, i));
    const chave = chaveDe(m[1]);
    out.push({ t: chave in VARIAVEIS_AUTOMATICAS && !definidas.has(chave) ? "automatica" : "campo", v: m[0], chave });
    ultimo = i + m[0].length;
  }
  if (ultimo < t.length) solto(t.slice(ultimo));
  return out;
}

/** O {{ que está sendo digitado antes do cursor (para abrir a lista de campos): onde começa e o que já foi escrito. */
export function campoSendoDigitado(antesDoCursor: string): { inicio: number; busca: string } | null {
  const m = /\{\{([^{}\n]{0,40})$/.exec(antesDoCursor);
  return m ? { inicio: antesDoCursor.length - m[0].length, busca: m[1].trim() } : null;
}

/** Onde pôr um trecho no texto: no cursor, com linhas em branco em volta quando é um bloco (seção com título). */
export function inserirNoTexto(texto: string, inicio: number, fim: number, trecho: string, bloco = false): { texto: string; cursor: number } {
  const t = texto || "";
  const a = Math.max(0, Math.min(inicio, t.length));
  const b = Math.max(a, Math.min(fim, t.length));
  let antes = t.slice(0, a);
  let depois = t.slice(b);
  let meio = trecho;
  if (bloco) {
    meio = trecho.replace(/^\n+|\n+$/g, "");
    if (antes.trim()) antes = antes.replace(/[ \t]*\n*$/, "") + "\n\n";
    else antes = "";
    if (depois.trim()) depois = "\n\n" + depois.replace(/^\n+/, "");
    else depois = "";
  }
  return { texto: antes + meio + depois, cursor: (antes + meio).length };
}

// ---------- blocos prontos ----------

export interface BlocoDePrompt {
  id: string;
  nome: string;
  descricao: string;
  trecho: string;
  /** Os campos que o bloco traz, já com o tipo. */
  variaveis?: DefinicaoDeVariavel[];
  /** Um pedaço de seção (entra com linha em branco em volta) ou uma frase solta (entra no cursor). */
  bloco: boolean;
}

/** Os blocos do menu "Inserir bloco" do editor: as partes de um bom prompt, prontas, com os campos tipados. */
export const BLOCOS_DE_PROMPT: BlocoDePrompt[] = [
  { id: "papel", nome: "Papel", descricao: "Quem a IA deve ser: puxa o vocabulário da área.", bloco: true, trecho: "Aja como {{especialista em quê}} experiente." },
  {
    id: "contexto", nome: "Contexto", descricao: "O que está acontecendo, para quem é e para que serve.", bloco: true, trecho: "## Contexto\n{{contexto}}",
    variaveis: [{ chave: "contexto", tipo: "longo", ajuda: "O que está acontecendo, para quem é a resposta e para que ela vai servir." }],
  },
  { id: "tarefa", nome: "Tarefa", descricao: "O que fazer, com um verbo claro.", bloco: true, trecho: "## Tarefa\n{{o que você quer que ele faça}}" },
  {
    id: "publico", nome: "Público", descricao: "Para quem a resposta é escrita.", bloco: false, trecho: "Escreva para {{público}}.",
    variaveis: [{ chave: "publico", tipo: "escolha", rotulo: "Público", opcoes: ["o time técnico", "a liderança", "quem não é da área", "um cliente interno"], outro: true }],
  },
  {
    id: "tom", nome: "Tom", descricao: "Direto, cordial, formal, didático.", bloco: false, trecho: "Tom: {{tom}}.",
    variaveis: [{ chave: "tom", tipo: "escolha", rotulo: "Tom", opcoes: ["direto", "cordial", "formal", "didático", "firme e educado"], padrao: "direto", outro: true }],
  },
  {
    id: "formato", nome: "Formato da resposta", descricao: "Tópicos, tabela, passo a passo, e-mail.", bloco: true, trecho: "## Formato da resposta\n{{formato da resposta}}",
    variaveis: [{
      chave: "formato da resposta", tipo: "escolha", rotulo: "Formato da resposta", outro: true, padrao: "Tópicos curtos, com um título por parte.",
      opcoes: ["Tópicos curtos, com um título por parte.", "Uma tabela.", "Um parágrafo curto.", "Passo a passo numerado.", "Um e-mail pronto para enviar.", "Um bloco de código."],
    }],
  },
  {
    id: "tamanho", nome: "Tamanho", descricao: "Um teto de palavras.", bloco: false, trecho: "No máximo {{limite de palavras}} palavras.",
    variaveis: [{ chave: "limite de palavras", tipo: "numero", rotulo: "Limite de palavras", padrao: "200" }],
  },
  { id: "regras", nome: "Regras", descricao: "Idioma, tom, o que não fazer.", bloco: true, trecho: "## Regras\n- Responda em português do Brasil, em tom direto.\n- Não use jargão sem explicar." },
  { id: "incerteza", nome: "Na dúvida, pergunte", descricao: "Reduz a chance de a IA inventar.", bloco: false, trecho: "Se faltar informação, pergunte antes de responder. Não invente dados; deixe claro o que for suposição." },
  {
    id: "material", nome: "Material", descricao: "O texto a analisar, separado das instruções.", bloco: true, trecho: "## Material\n\"\"\"\n{{material}}\n\"\"\"",
    variaveis: [{ chave: "material", tipo: "longo", rotulo: "Material", ajuda: "Cole aqui o texto, o e-mail, o código ou as anotações.", obrigatoria: true }],
  },
  {
    id: "exemplo", nome: "Exemplo", descricao: "Um exemplo curto do que você espera.", bloco: true, trecho: "## Exemplo do que espero\n{{exemplo}}",
    variaveis: [{ chave: "exemplo", tipo: "longo", rotulo: "Exemplo do que espero" }],
  },
  { id: "perguntas", nome: "Perguntas antes", descricao: "A IA pergunta o que falta antes de começar.", bloco: false, trecho: "Antes de começar, se faltar algo importante, faça até 3 perguntas e espere as minhas respostas." },
  { id: "revisar", nome: "Revisão final", descricao: "A IA confere a própria resposta.", bloco: false, trecho: "Antes de entregar, revise: confira se respondeu tudo o que foi pedido, se não inventou dados e se o formato está certo." },
  {
    id: "exemplos", nome: "Trecho opcional", descricao: "Um sim ou não que liga e desliga um pedido.", bloco: false, trecho: "{{incluir exemplos}}",
    variaveis: [{ chave: "incluir exemplos", tipo: "sim_nao", rotulo: "Incluir exemplos práticos", seSim: "Inclua um exemplo prático para cada ponto.", seNao: "" }],
  },
  {
    id: "tarefa-nexo", nome: "Tarefa do Nexo", descricao: "Escolher uma tarefa ao usar: entra o resumo dela.", bloco: true, trecho: "## A tarefa\n{{tarefa}}",
    variaveis: [{ chave: "tarefa", tipo: "tarefa", rotulo: "Tarefa", obrigatoria: true }],
  },
  {
    id: "pagina-nexo", nome: "Página do Nexo", descricao: "Escolher uma página ao usar: entra o texto dela.", bloco: true, trecho: "## Documento de referência\n\"\"\"\n{{página de referência}}\n\"\"\"",
    variaveis: [{ chave: "pagina de referencia", tipo: "pagina", rotulo: "Página de referência" }],
  },
];

/** O texto e as definições depois de pôr um bloco no cursor (as definições do bloco não passam por cima das que já existem). */
export function comBloco(texto: string, definicoes: DefinicaoDeVariavel[] = [], bloco: BlocoDePrompt, inicio: number, fim: number) {
  const r = inserirNoTexto(texto, inicio, fim, bloco.trecho, bloco.bloco);
  let defs = definicoes;
  for (const d of bloco.variaveis ?? []) if (!defs.some((x) => x.chave === d.chave)) defs = [...defs, d];
  return { texto: r.texto, cursor: r.cursor, variaveis: normalizarDefinicoes(defs) };
}

// ---------- conferência (boas práticas) ----------

export type IdDaConferencia = "tarefa" | "contexto" | "formato" | "papel" | "regras" | "incerteza" | "material" | "exemplo";

export interface ItemDaConferencia {
  id: IdDaConferencia;
  ok: boolean;
  /** O que a conferência procura ("Diz o que é para fazer"). */
  titulo: string;
  /** Por que isso melhora a resposta, em uma ou duas frases. */
  porque: string;
  /** Um trecho pronto para acrescentar ao prompt quando falta. */
  trecho: string;
  /** Onde o trecho entra. */
  onde: "inicio" | "fim";
  /** Quanto vale na nota (a soma dá 100). */
  peso: number;
}

export interface ConferenciaDoPrompt {
  itens: ItemDaConferencia[];
  /** 0 a 100. */
  nota: number;
  nivel: "comecando" | "bom" | "muito-bom";
  /** Avisos que não entram na nota (curto demais, passa do limite do Copilot). */
  avisos: string[];
}

const PROCURA: Record<IdDaConferencia, RegExp> = {
  tarefa: /\b(escreva|resuma|liste|crie|analise|revise|explique|compare|gere|monte|traduza|classifique|extraia|reescreva|sugira|avalie|identifique|organize|prepare|redija|elabore|transforme|corrija|melhore|responda|calcule|planeje|descreva|proponha|aponte|encontre|desenhe|converta|faca|quero que voce|preciso que voce|me ajude a)\b/,
  contexto: /(\bcontexto\b|\bcenario\b|\bsituacao\b|\bobjetivo\b|\bpublico\b|\bpara quem\b|\bo leitor\b|\bestou\b|\btrabalho (com|em|na|no)\b|\bsou (um|uma|o|a|responsavel)\b|\bnosso\b|\bnossa\b)/,
  formato: /(\bformato\b|\bem topicos\b|\btabela\b|\blista\b|\bjson\b|\bmarkdown\b|\bparagrafo|\bate \d+ (palavras|linhas|itens|frases|topicos|paragrafos)|\bno maximo \d+|\bresponda (em|com)\b|\bestrutura\b|\bsecoes\b|\btitulos?\b|\bbullet|\bpasso a passo\b|\bcodigo\b|\bmermaid\b)/,
  papel: /(\bvoce e (um|uma)\b|\baja como\b|\batue como\b|\bseu papel\b|\bcomo (um|uma) (especialista|analista|engenheir|consultor|revisor|professor|redator|gerente|arquitet))/,
  regras: /(\bnao (use|inclua|cite|mencione|repita|mude|altere|resuma)\b|\bevite\b|\bapenas\b|\bsomente\b|\bo tom\b|\btom\b|\bportugues\b|\blinguagem\b|\bregras?\b|\brestric)/,
  incerteza: /(\bnao invente\b|\bsem inventar\b|\bse (nao souber|faltar|houver duvida|algo nao estiver claro|precisar de mais)\b|\bpergunte\b|\bdiga que nao sabe\b|\bdeixe claro o que (e|for) suposicao\b|\bnao tenho certeza\b)/,
  material: /(```|"""|<\/?[a-z_]+>|^-{3,}\s*$|^#{1,3} |\{\{[^}]+\}\}|\[cole|\bsegue o texto\b|\babaixo\b:?)/m,
  exemplo: /(\bexemplo\b|\bpor exemplo\b|\bex\.:|\bmodelo de resposta\b|\bsiga este formato\b|\bassim:)/,
};

const BASE: Omit<ItemDaConferencia, "ok">[] = [
  {
    id: "tarefa", peso: 20, onde: "fim",
    titulo: "Diz o que é para fazer",
    porque: "Um verbo claro (resuma, liste, compare, revise) é a parte mais importante: sem ele a IA adivinha o que você quer.",
    trecho: "\n\n## Tarefa\n{{o que você quer que ele faça}}",
  },
  {
    id: "contexto", peso: 15, onde: "fim",
    titulo: "Dá o contexto",
    porque: "Quem você é, para quem é a resposta e por que precisa dela. A mesma pergunta tem respostas boas diferentes em situações diferentes.",
    trecho: "\n\n## Contexto\n{{o que está acontecendo, para quem é e para que vai servir}}",
  },
  {
    id: "formato", peso: 15, onde: "fim",
    titulo: "Pede um formato de resposta",
    porque: "Dizer o formato (tópicos, tabela, um parágrafo, até N linhas) poupa você de reescrever a resposta depois.",
    trecho: "\n\n## Formato da resposta\nResponda em tópicos curtos, com um título por parte. No máximo 15 linhas.",
  },
  {
    id: "papel", peso: 10, onde: "inicio",
    titulo: "Dá um papel",
    porque: "\"Aja como especialista em...\" puxa o vocabulário e o nível de detalhe daquela área.",
    trecho: "Aja como {{especialista em quê}} experiente.\n\n",
  },
  {
    id: "regras", peso: 10, onde: "fim",
    titulo: "Põe limites e tom",
    porque: "O que não fazer e o tom esperado (direto, formal, para leigo) evitam a resposta genérica e longa demais.",
    trecho: "\n\n## Regras\n- Responda em português do Brasil, em tom direto.\n- Não use jargão sem explicar.",
  },
  {
    id: "incerteza", peso: 10, onde: "fim",
    titulo: "Diz o que fazer na dúvida",
    porque: "Pedir para perguntar ou avisar quando falta informação reduz a chance de a IA inventar dados com cara de verdade.",
    trecho: "\n- Se faltar informação, pergunte antes de responder. Não invente dados; deixe claro o que for suposição.",
  },
  {
    id: "material", peso: 10, onde: "fim",
    titulo: "Separa o material do pedido",
    porque: "Pôr o texto a analisar entre marcas (\"\"\" ou uma seção própria) deixa claro onde acaba a instrução e começa o conteúdo.",
    trecho: "\n\n## Material\n\"\"\"\n{{cole aqui o texto}}\n\"\"\"",
  },
  {
    id: "exemplo", peso: 10, onde: "fim",
    titulo: "Mostra um exemplo",
    porque: "Um exemplo curto do que você espera vale mais que um parágrafo explicando. Opcional, mas ajuda muito em formatos fixos.",
    trecho: "\n\n## Exemplo do que espero\n{{um exemplo curto da resposta}}",
  },
];

/** Os itens da conferência, para a tela de ajuda explicar sem um prompt na mão. */
export const ITENS_DA_CONFERENCIA = BASE;

/** Confere o prompt contra as boas práticas. É um guia, não uma regra: um prompt curto e certeiro pode não precisar de tudo. */
export function conferirPrompt(texto: string, limiteDoCopilot = 0): ConferenciaDoPrompt {
  const t = sem(texto || "");
  const itens = BASE.map((b) => ({ ...b, ok: PROCURA[b.id].test(t) }));
  const nota = itens.reduce((s, i) => s + (i.ok ? i.peso : 0), 0);
  const avisos: string[] = [];
  const tamanho = (texto || "").trim().length;
  if (tamanho > 0 && tamanho < 60) avisos.push("Curto demais: com poucas palavras, a IA preenche o resto com o que ela acha. Diga mais sobre o que você quer.");
  if (limiteDoCopilot > 0 && tamanho > limiteDoCopilot) avisos.push(`Passa do limite do seu Copilot (${limiteDoCopilot.toLocaleString("pt-BR")} caracteres): o app copia em partes.`);
  return { itens, nota, nivel: nota >= 75 ? "muito-bom" : nota >= 40 ? "bom" : "comecando", avisos };
}

/** O texto com o trecho do item acrescentado (no começo ou no fim). */
export function comTrecho(texto: string, item: Pick<ItemDaConferencia, "trecho" | "onde">): string {
  const t = (texto || "").replace(/\s+$/, "");
  if (item.onde === "inicio") return item.trecho + (texto || "").replace(/^\s+/, "");
  return t ? t + item.trecho : item.trecho.replace(/^\n+/, "");
}

export const NOME_DO_NIVEL: Record<ConferenciaDoPrompt["nivel"], string> = { comecando: "Começando", bom: "Bom", "muito-bom": "Muito bom" };

// ---------- conversar com o Copilot ----------

/** Os campos do prompt descritos para o Copilot manter (nome, tipo, opções). */
function camposParaOCopilot(texto: string, definicoes: DefinicaoDeVariavel[]): string[] {
  return camposDoPrompt(texto, definicoes).campos.map((c) => {
    const d = c.def;
    const op = d.opcoes?.length ? `: ${d.tipo === "varias" ? "uma ou mais entre" : "uma entre"} ${d.opcoes.join(" | ")}` : "";
    return `- {{${c.nome}}} (${TIPOS_DE_CAMPO[d.tipo].nome.toLowerCase()}${op})`;
  });
}

const REGRAS_DE_VARIAVEL = [
  "- Partes que mudam a cada uso vão entre chaves duplas, como {{nome do squad}}. Use nomes curtos e claros.",
  "- Quando a parte for uma escolha entre opções fixas, escreva as opções no nome, separadas por |, como {{tom: direto | cordial | formal}}.",
  "- O texto a analisar (e-mail, código, anotações) vai numa seção própria, entre aspas triplas \"\"\".",
];

/** Os focos do "Melhorar com o Copilot" (o que pedir além das boas práticas de sempre). */
export const FOCOS_DA_MELHORIA = [
  { valor: "", rotulo: "Boas práticas em geral" },
  { valor: "Deixe mais curto e direto, sem perder nada importante.", rotulo: "Mais curto" },
  { valor: "Deixe mais claro para quem lê pela primeira vez: frases simples e uma instrução por linha.", rotulo: "Mais claro" },
  { valor: "Organize em seções com títulos (papel, contexto, tarefa, formato, regras, material).", rotulo: "Mais organizado" },
  { valor: "Deixe a resposta esperada menos genérica: peça exemplos, números e próximos passos concretos.", rotulo: "Resposta menos genérica" },
  { valor: "Transforme as partes que mudam a cada uso em campos {{assim}}, com opções onde houver escolha.", rotulo: "Mais campos para preencher" },
] as const;

/**
 * O pedido para o Copilot melhorar um prompt. Pede o prompt novo num bloco de código (que o Copilot mostra com um
 * botão de copiar) e, fora dele, o que mudou e as perguntas, para o usuário entender e aprender com a mudança.
 */
export function promptMelhorar(texto: string, objetivo = "", definicoes: DefinicaoDeVariavel[] = [], foco = ""): string {
  const campos = camposParaOCopilot(texto, definicoes);
  return [
    "Você é especialista em escrever prompts para assistentes de IA.",
    "",
    "## Tarefa",
    "Melhore o prompt abaixo seguindo as boas práticas: papel claro, contexto, tarefa com verbo direto, formato de resposta, limites e tom, o que fazer quando faltar informação e o material separado das instruções.",
    objetivo.trim() ? `Para que o prompt serve: ${objetivo.trim()}` : "",
    foco.trim() ? `Foco desta melhoria: ${foco.trim()}` : "",
    "",
    "## Regras",
    "- Mantenha a intenção original. Não acrescente assunto novo nem invente fatos.",
    campos.length
      ? `- Mantenha exatamente estes campos, com as chaves duplas e o mesmo nome (eles são preenchidos depois):\n${campos.join("\n")}`
      : "",
    ...REGRAS_DE_VARIAVEL,
    "- Escreva o prompt em português do Brasil, em seções curtas com títulos.",
    "- Se algo importante não estiver claro, faça as perguntas no fim, sem travar a resposta.",
    "",
    "## Formato da resposta",
    "Responda exatamente nestas três partes, nesta ordem:",
    "## PROMPT MELHORADO",
    "(o prompt inteiro, dentro de um bloco de código ```text)",
    "## O QUE MUDOU",
    "(de 3 a 6 tópicos curtos, cada um dizendo o que mudou e por que ajuda)",
    "## PERGUNTAS",
    "(o que você precisaria saber para deixar o prompt ainda melhor; escreva Nenhuma se não houver)",
    "",
    "## Prompt para melhorar",
    '"""',
    texto.trim(),
    '"""',
  ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
}

/** Que linhas estão dentro de um bloco de código (``` ou ~~~): um título ali dentro é do prompt, não da resposta. */
function dentroDeCerca(linhas: string[]): boolean[] {
  const out: boolean[] = [];
  let aberta: string | null = null;
  for (const l of linhas) {
    const m = /^\s*(```|~~~)/.exec(l);
    if (aberta) {
      out.push(true);
      if (m && m[1] === aberta) aberta = null;
    } else if (m) {
      out.push(true);
      aberta = m[1];
    } else out.push(false);
  }
  return out;
}

const titulo = (nome: string) => new RegExp(`^\\s*(?:#{1,6}\\s*)?(?:\\*\\*)?\\s*(?:\\d+[.)]\\s*)?${nome}\\s*(?:\\*\\*)?\\s*:?\\s*(?:\\*\\*)?\\s*$`, "i");

const TITULOS = {
  prompt: titulo("prompt\\s+melhorado"),
  mudou: titulo("o\\s+que\\s+mudou"),
  perguntas: titulo("perguntas"),
  nome: titulo("nome(?:\\s+do\\s+prompt)?"),
  serve: titulo("para\\s+que\\s+serve"),
  criado: titulo("prompt"),
};

const itensDeLista = (linhas: string[]) =>
  linhas
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").replace(/\*\*/g, "").trim())
    .filter((l) => l && !/^(nenhuma?|nada)\.?$/i.test(l));

/** As seções de uma resposta: onde cada título está (ignorando o que está dentro de blocos de código). */
function secoesDaResposta(bruto: string, titulos: Record<string, RegExp>) {
  const linhas = bruto.split("\n");
  const cerca = dentroDeCerca(linhas);
  const onde: Record<string, number> = {};
  for (const [k, re] of Object.entries(titulos)) onde[k] = linhas.findIndex((l, i) => !cerca[i] && re.test(l));
  const ate = (de: number) => {
    const fins = Object.values(onde).filter((x) => x > de);
    return fins.length ? Math.min(...fins) : linhas.length;
  };
  return { linhas, onde, ate };
}

/** O texto de um prompt dentro de uma resposta: o bloco de código (de preferência depois do título) ou a seção. */
function promptDaResposta(bruto: string, linhas: string[], iTitulo: number, ate: (de: number) => number, semTitulos: boolean, antesDe: number): string | null {
  let texto: string | null = null;
  const cercas = [...bruto.matchAll(/(^|\n)(```|~~~)[^\n]*\n([\s\S]*?)\n\2[ \t]*(?=\n|$)/g)];
  const depoisDoTitulo = iTitulo >= 0 ? linhas.slice(0, iTitulo + 1).join("\n").length : 0;
  const cerca = cercas.find((m) => (m.index ?? 0) >= depoisDoTitulo - 1) ?? cercas[0];
  if (cerca) texto = cerca[3];
  else if (iTitulo >= 0) texto = linhas.slice(iTitulo + 1, ate(iTitulo)).join("\n");
  else if (semTitulos) texto = bruto;
  else texto = linhas.slice(0, antesDe).join("\n");
  texto = (texto ?? "").replace(/^\s*\n|\n\s*$/g, "").trim();
  if (texto.startsWith('"""') && texto.endsWith('"""') && texto.length > 6) texto = texto.slice(3, -3).trim();
  return texto ? texto.slice(0, MAX_TEXTO_DO_PROMPT) : null;
}

export interface MelhoriaLida {
  /** O prompt melhorado (null = não achei). */
  texto: string | null;
  mudancas: string[];
  perguntas: string[];
  /** Variáveis do prompt original que sumiram do melhorado. */
  variaveisPerdidas: string[];
}

/**
 * Lê a resposta colada. Aceita a resposta inteira (com ou sem a marcação, que se perde ao copiar a tela do
 * Copilot) ou só o prompt (copiado pelo botão do bloco de código).
 */
export function lerMelhoria(resposta: string, original = ""): MelhoriaLida {
  const bruto = (resposta || "").replace(/\r\n?/g, "\n").trim();
  const { linhas, onde, ate } = secoesDaResposta(bruto, { prompt: TITULOS.prompt, mudou: TITULOS.mudou, perguntas: TITULOS.perguntas });
  const iP = onde.prompt;
  const iM = onde.mudou;
  const iQ = onde.perguntas;
  const texto = promptDaResposta(bruto, linhas, iP, ate, iM < 0 && iQ < 0, Math.min(...[iM, iQ].filter((x) => x >= 0), linhas.length));
  const mudancas = iM >= 0 ? itensDeLista(linhas.slice(iM + 1, ate(iM))) : [];
  const perguntas = iQ >= 0 ? itensDeLista(linhas.slice(iQ + 1, ate(iQ))) : [];
  const novas = new Set(variaveisDoPrompt(texto ?? "").map((v) => v.chave));
  const variaveisPerdidas = variaveisDoPrompt(original).filter((v) => !v.automatica && !novas.has(v.chave)).map((v) => v.nome);
  return { texto, mudancas: mudancas.slice(0, 20), perguntas: perguntas.slice(0, 20), variaveisPerdidas };
}

export interface PedidoDePrompt {
  /** O que o prompt deve fazer, nas palavras do usuário. */
  oQue: string;
  /** Para quem é a resposta (opcional). */
  paraQuem?: string;
  /** O formato que a resposta deve ter (opcional). */
  formato?: string;
  /** O que costuma mudar a cada uso (opcional): vira campo. */
  muda?: string;
}

/** O pedido para o Copilot escrever um prompt reutilizável a partir de uma descrição. */
export function promptCriar(p: PedidoDePrompt): string {
  return [
    "Você é especialista em escrever prompts para assistentes de IA.",
    "",
    "## Tarefa",
    "Escreva um prompt reutilizável, que eu vou guardar e usar muitas vezes, para isto:",
    '"""',
    (p.oQue || "").trim(),
    '"""',
    p.paraQuem?.trim() ? `A resposta é para: ${p.paraQuem.trim()}` : "",
    p.formato?.trim() ? `O formato da resposta que eu quero: ${p.formato.trim()}` : "",
    p.muda?.trim() ? `O que muda a cada uso (cada um vira um campo): ${p.muda.trim()}` : "",
    "",
    "## Regras",
    "- Siga as boas práticas: papel claro, contexto, tarefa com verbo direto, formato de resposta, limites e tom, o que fazer quando faltar informação.",
    ...REGRAS_DE_VARIAVEL,
    "- Escreva em português do Brasil, em seções curtas com títulos (## Contexto, ## Tarefa...).",
    "- Não invente fatos sobre o meu trabalho: o que você não souber vira um campo {{assim}}.",
    "",
    "## Formato da resposta",
    "Responda exatamente nestas quatro partes, nesta ordem:",
    "## NOME",
    "(o nome do prompt, até 6 palavras)",
    "## PARA QUE SERVE",
    "(uma linha dizendo quando usar)",
    "## PROMPT",
    "(o prompt inteiro, dentro de um bloco de código ```text)",
    "## PERGUNTAS",
    "(o que você precisaria saber para deixar o prompt ainda melhor; escreva Nenhuma se não houver)",
  ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
}

export interface PromptCriado {
  titulo: string;
  quando: string;
  /** O prompt (null = não achei), já com as opções escritas no nome viradas campos. */
  texto: string | null;
  variaveis: DefinicaoDeVariavel[];
  perguntas: string[];
}

/** Lê a resposta do "Criar com o Copilot". */
export function lerPromptCriado(resposta: string): PromptCriado {
  const bruto = (resposta || "").replace(/\r\n?/g, "\n").trim();
  const { linhas, onde, ate } = secoesDaResposta(bruto, { nome: TITULOS.nome, serve: TITULOS.serve, prompt: TITULOS.criado, perguntas: TITULOS.perguntas });
  const umaLinha = (i: number, max: number) =>
    i >= 0 ? linhas.slice(i + 1, ate(i)).map((l) => l.replace(/\*\*/g, "").replace(/^[-*•]\s+/, "").trim()).filter(Boolean).join(" ").slice(0, max) : "";
  const semTitulos = Object.values(onde).every((x) => x < 0);
  const primeiroTitulo = Math.min(...Object.values(onde).filter((x) => x >= 0), linhas.length);
  const cru = promptDaResposta(bruto, linhas, onde.prompt, ate, semTitulos, onde.prompt >= 0 ? onde.prompt : primeiroTitulo);
  const ex = extrairOpcoesDoTexto(cru ?? "");
  return {
    titulo: umaLinha(onde.nome, 200).replace(/^["“]|["”]$/g, ""),
    quando: umaLinha(onde.serve, 300),
    texto: cru ? ex.texto : null,
    variaveis: cru ? ex.variaveis : [],
    perguntas: onde.perguntas >= 0 ? itensDeLista(linhas.slice(onde.perguntas + 1, ate(onde.perguntas))).slice(0, 20) : [],
  };
}

// ---------- versões, uso e lista ----------

/** O prompt com o texto novo, guardando o de antes em "Versões anteriores" (as mais novas primeiro, até 10). */
export function comTextoNovo(p: PromptGuardado, texto: string, motivo: string, agora = agoraISO()): PromptGuardado {
  if (texto === p.texto) return p;
  const anteriores = p.texto.trim() ? [{ texto: p.texto, em: agora, motivo }, ...(p.anteriores ?? [])].slice(0, MAX_VERSOES_DO_PROMPT) : p.anteriores ?? [];
  return { ...p, texto, anteriores, atualizadoEm: agora };
}

/** Marca um uso (copiou). */
export const comUso = (p: PromptGuardado, agora = agoraISO()): PromptGuardado => ({ ...p, usos: (p.usos ?? 0) + 1, usadoEm: agora });

export type OrdemDosPrompts = "recentes" | "usados" | "nome";
export const ORDENS_DOS_PROMPTS: { valor: OrdemDosPrompts; rotulo: string }[] = [
  { valor: "recentes", rotulo: "Usados por último" },
  { valor: "usados", rotulo: "Mais usados" },
  { valor: "nome", rotulo: "Nome" },
];

/** A ordem da lista: fixados sempre primeiro; depois os usados por último (padrão), os mais usados ou o nome. */
export function ordenarPrompts(lista: PromptGuardado[], ordem: OrdemDosPrompts = "recentes"): PromptGuardado[] {
  const nome = (a: PromptGuardado, b: PromptGuardado) => a.titulo.localeCompare(b.titulo, "pt-BR");
  const recentes = (a: PromptGuardado, b: PromptGuardado) => (b.usadoEm ?? "").localeCompare(a.usadoEm ?? "") || (b.atualizadoEm ?? "").localeCompare(a.atualizadoEm ?? "");
  return [...lista].sort(
    (a, b) =>
      Number(!!b.fixado) - Number(!!a.fixado) ||
      (ordem === "nome" ? nome(a, b) : ordem === "usados" ? (b.usos ?? 0) - (a.usos ?? 0) || recentes(a, b) : recentes(a, b)) ||
      nome(a, b),
  );
}

/** Busca por título, para que serve, tags, campos e texto, sem acento, com todas as palavras; e com todas as tags escolhidas. */
export function filtrarPrompts(lista: PromptGuardado[], busca: string, tags: string[] = []): PromptGuardado[] {
  const palavras = sem(busca).split(/\s+/).filter(Boolean);
  const exigidas = tags.map(chaveDaTag).filter(Boolean);
  return lista.filter((p) => {
    if (exigidas.length) {
      const tem = new Set(p.tags.map(chaveDaTag));
      if (!exigidas.every((t) => tem.has(t))) return false;
    }
    if (!palavras.length) return true;
    const campos = (p.variaveis ?? []).map((d) => [d.rotulo, ...(d.opcoes ?? [])].join(" ")).join(" ");
    const alvo = sem([p.titulo, p.quando, p.tags.join(" "), campos, p.texto].join(" "));
    return palavras.every((w) => alvo.includes(w));
  });
}

// ---------- compartilhar: arquivo e texto ----------

export const FORMATO_DO_ARQUIVO = "nexo-prompts";
const MAX_PROMPTS_NO_ARQUIVO = 500;

/**
 * O arquivo para mandar a alguém (ou levar para outro computador): só o que é do prompt (nome, para que serve,
 * tags, campos e texto). Ficam de fora o uso, o fixado e as versões anteriores.
 */
export function arquivoDePrompts(prompts: PromptGuardado[], agora = agoraISO()): string {
  return JSON.stringify(
    {
      nexo: FORMATO_DO_ARQUIVO,
      versao: 1,
      exportadoEm: agora,
      prompts: prompts.map((p) => ({ titulo: p.titulo, quando: p.quando, tags: p.tags, variaveis: p.variaveis ?? [], texto: p.texto })),
    },
    null,
    2,
  );
}

export interface LeituraDoArquivoDePrompts {
  /** Os prompts que vão entrar (com ids novos). */
  novos: PromptGuardado[];
  /** Já existiam aqui iguais (mesmo nome e mesmo texto): ficam de fora. */
  repetidos: string[];
  /** Itens que não eram um prompt (sem texto, formato errado). */
  ignorados: number;
}

/**
 * Lê um arquivo de prompts (o de "Baixar para compartilhar", ou o export completo do Nexo). Importar só soma:
 * nada daqui é trocado. Mesmo nome com texto diferente entra com "(importado)" no nome. Lança erro com a
 * mensagem para a tela quando o arquivo não serve.
 */
export function lerArquivoDePrompts(conteudo: string, existentes: PromptGuardado[], agora = agoraISO()): LeituraDoArquivoDePrompts {
  let j: unknown;
  try {
    j = JSON.parse((conteudo || "").replace(/^﻿/, ""));
  } catch {
    throw new Error("O arquivo não é um JSON válido. Use o arquivo gerado por “Baixar para compartilhar” ou pelo “Exportar tudo” do Nexo.");
  }
  const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
  let lista: unknown;
  if (Array.isArray(j)) lista = j;
  else if (obj(j) && Array.isArray(j.prompts)) lista = j.prompts;
  else if (obj(j) && obj(j.prompts) && Array.isArray(j.prompts.items)) lista = j.prompts.items;
  if (!Array.isArray(lista)) throw new Error("Não achei prompts neste arquivo. Use o arquivo gerado por “Baixar para compartilhar” ou pelo “Exportar tudo” do Nexo.");
  if (lista.length > MAX_PROMPTS_NO_ARQUIVO) throw new Error(`O arquivo tem prompts demais (mais de ${MAX_PROMPTS_NO_ARQUIVO}).`);

  const assinatura = (titulo: string, texto: string) => `${sem(titulo).replace(/\s+/g, " ").trim()}\u0001${texto.replace(/\r\n?/g, "\n").trim()}`;
  const aqui = new Set(existentes.map((p) => assinatura(p.titulo, p.texto)));
  const nomesAqui = new Set(existentes.map((p) => sem(p.titulo).trim()));
  const novos: PromptGuardado[] = [];
  const repetidos: string[] = [];
  let ignorados = 0;
  for (const x of lista) {
    if (!obj(x) || typeof x.texto !== "string" || !x.texto.trim()) { ignorados++; continue; }
    const titulo = typeof x.titulo === "string" ? x.titulo : "";
    const n = normalizarPromptGuardado({
      id: novoId("pr"),
      titulo,
      quando: typeof x.quando === "string" ? x.quando : "",
      texto: x.texto,
      tags: Array.isArray(x.tags) ? x.tags.filter((t): t is string => typeof t === "string").map((t) => t.slice(0, 60)).slice(0, 30) : [],
      variaveis: normalizarDefinicoes(x.variaveis),
      criadoEm: agora,
      atualizadoEm: agora,
    });
    const a = assinatura(n.titulo, n.texto);
    if (aqui.has(a)) { repetidos.push(n.titulo); continue; }
    aqui.add(a);
    if (nomesAqui.has(sem(n.titulo).trim())) n.titulo = `${n.titulo} (importado)`.slice(0, 200);
    nomesAqui.add(sem(n.titulo).trim());
    novos.push(n);
  }
  return { novos, repetidos, ignorados };
}

/** O prompt em texto, para colar numa conversa ou num e-mail: nome, para que serve, os campos e o texto. */
export function promptEmTexto(p: PromptGuardado): string {
  const campos = camposDoPrompt(p.texto, p.variaveis ?? []).campos;
  const L = [`# ${p.titulo}`];
  if (p.quando) L.push("", p.quando);
  if (campos.length) {
    L.push("", "Campos para preencher:");
    for (const c of campos) {
      const op = c.def.opcoes?.length ? ` (${c.def.opcoes.join(", ")})` : "";
      L.push(`- {{${c.nome}}}: ${TIPOS_DE_CAMPO[c.def.tipo].nome.toLowerCase()}${op}${c.def.obrigatoria ? ", obrigatório" : ""}`);
    }
  }
  L.push("", "```text", p.texto.trim(), "```");
  return L.join("\n");
}

// ---------- modelos prontos ----------

export interface ModeloDePrompt {
  id: string;
  nome: string;
  quando: string;
  grupo: "Escrever" | "Reuniões" | "Analisar e decidir" | "Segurança" | "Aprender" | "Diagramas";
  tags: string[];
  texto: string;
  /** Os campos já com o tipo (o que não estiver aqui é adivinhado pelo nome). */
  variaveis?: DefinicaoDeVariavel[];
}

const TOM: DefinicaoDeVariavel = { chave: "tom", tipo: "escolha", rotulo: "Tom", opcoes: ["direto", "cordial", "formal", "firme e educado", "didático"], padrao: "cordial", outro: true };

/** Os modelos que vêm com o app. Genéricos de propósito; cada um mostra as boas práticas e os tipos de campo na prática. */
export const MODELOS_DE_PROMPT: ModeloDePrompt[] = [
  {
    id: "mp-resumir", grupo: "Escrever", nome: "Resumir um texto longo", quando: "E-mail comprido, documento, conversa: o essencial em poucas linhas.", tags: ["resumo"],
    variaveis: [
      { chave: "para quem", tipo: "escolha", rotulo: "Para quem é o resumo", opcoes: ["eu mesmo", "a liderança", "o time técnico", "quem não é da área"], padrao: "eu mesmo", outro: true },
      { chave: "tamanho", tipo: "escolha", rotulo: "Tamanho", opcoes: ["até 5 tópicos", "um parágrafo", "três linhas"], padrao: "até 5 tópicos" },
      { chave: "texto", tipo: "longo", rotulo: "Texto para resumir", ajuda: "Cole o e-mail, o documento ou a conversa.", obrigatoria: true },
    ],
    texto: `Aja como um analista que resume para quem tem pouco tempo.

## Tarefa
Resuma o material abaixo para {{para quem}}.

## Formato da resposta
- Uma frase com a ideia principal.
- Depois, {{tamanho}} com o que importa (decisões, números, datas, responsáveis).
- Uma linha "O que fazer agora", se houver alguma ação.

## Regras
- Português do Brasil, tom direto.
- Não acrescente nada que não esteja no material. Se algo estiver ambíguo, diga que está ambíguo.

## Material
"""
{{texto}}
"""`,
  },
  {
    id: "mp-email", grupo: "Escrever", nome: "E-mail claro e cordial", quando: "Pedir algo, cobrar um retorno ou dar uma notícia, sem rodeio e sem grosseria.", tags: ["e-mail", "comunicação"],
    variaveis: [
      { chave: "para quem", tipo: "texto", rotulo: "Para quem", ajuda: "O nome ou o papel: o squad de Pagamentos, a gestora da área." },
      { chave: "objetivo", tipo: "texto", rotulo: "O que eu preciso", ajuda: "O que a pessoa deve fazer ou saber.", obrigatoria: true },
      { chave: "historico", tipo: "longo", rotulo: "O que já aconteceu", ajuda: "Uma ou duas frases. Pode deixar em branco." },
      { chave: "prazo", tipo: "data", rotulo: "Prazo" },
      TOM,
    ],
    texto: `Você é um redator que escreve e-mails de trabalho claros e cordiais.

## Contexto
Vou mandar um e-mail para {{para quem}}. O objetivo é {{objetivo}}.
O que já aconteceu até aqui: {{histórico}}

## Tarefa
Escreva o e-mail.

## Formato da resposta
- Assunto (até 8 palavras).
- Corpo com no máximo 3 parágrafos curtos: o motivo, o pedido com prazo ({{prazo}}) e o agradecimento.

## Regras
- Tom {{tom}}. Sem frases feitas e sem pedir desculpas à toa.
- Não invente datas, números ou nomes que eu não dei.`,
  },
  {
    id: "mp-responder", grupo: "Escrever", nome: "Responder uma mensagem", quando: "Recebeu um e-mail ou uma mensagem difícil: uma resposta pronta, no tom certo.", tags: ["e-mail", "comunicação"],
    variaveis: [
      { chave: "mensagem recebida", tipo: "longo", rotulo: "Mensagem recebida", ajuda: "Cole a mensagem inteira, com o histórico se ajudar.", obrigatoria: true },
      { chave: "o que quero dizer", tipo: "longo", rotulo: "O que quero responder", ajuda: "Os pontos principais, do seu jeito, sem se preocupar com a forma.", obrigatoria: true },
      { chave: "canal", tipo: "escolha", rotulo: "Onde vou responder", opcoes: ["e-mail", "chat", "mensagem curta"], padrao: "e-mail" },
      TOM,
      { chave: "duas versoes", tipo: "sim_nao", rotulo: "Duas versões para escolher", seSim: "Escreva duas versões: uma mais curta e uma mais completa.", seNao: "" },
    ],
    texto: `Aja como alguém que escreve bem e sabe conduzir conversas de trabalho delicadas.

## Contexto
Recebi a mensagem abaixo e vou responder por {{canal}}.
"""
{{mensagem recebida}}
"""

## Tarefa
Escreva a minha resposta. O que eu quero dizer:
"""
{{o que quero dizer}}
"""
{{duas versões}}

## Regras
- Tom {{tom}}. Responda a todos os pontos da mensagem, sem acrescentar compromissos que eu não assumi.
- Se algum ponto da mensagem não tiver resposta no que eu disse, aponte no fim em vez de inventar.

## Formato da resposta
Só a resposta, pronta para enviar. No chat, frases curtas e sem saudação longa.`,
  },
  {
    id: "mp-revisar-texto", grupo: "Escrever", nome: "Revisar meu texto", quando: "Deixar um texto mais claro e direto, sem mudar o que ele diz.", tags: ["revisão"],
    variaveis: [
      { chave: "o que melhorar", tipo: "varias", rotulo: "O que melhorar", opcoes: ["clareza", "tamanho", "tom", "ortografia e gramática", "organização"], padrao: "clareza\ntamanho", outro: true },
      { chave: "texto", tipo: "longo", rotulo: "Texto", obrigatoria: true },
    ],
    texto: `Aja como um revisor de textos de trabalho.

## Tarefa
Revise o texto abaixo, cuidando de {{o que melhorar}}, mantendo o sentido e o meu jeito de escrever.

## Formato da resposta
1. O texto revisado.
2. Uma lista curta com as mudanças mais importantes e o porquê de cada uma.

## Regras
- Não acrescente informação nova.
- Mantenha os termos técnicos como estão.
- Português do Brasil.

## Texto
"""
{{texto}}
"""`,
  },
  {
    id: "mp-status", grupo: "Escrever", nome: "Status de uma tarefa para a liderança", quando: "Escolha uma tarefa do Nexo e receba o status pronto para mandar.", tags: ["status", "comunicação"],
    variaveis: [
      { chave: "tarefa", tipo: "tarefa", rotulo: "Tarefa", obrigatoria: true },
      { chave: "para quem", tipo: "escolha", rotulo: "Para quem", opcoes: ["meu gestor", "a diretoria", "o squad", "a área de negócio"], padrao: "meu gestor", outro: true },
      { chave: "tamanho", tipo: "escolha", rotulo: "Tamanho", opcoes: ["3 linhas", "um parágrafo", "tópicos curtos"], padrao: "tópicos curtos" },
      { chave: "riscos", tipo: "sim_nao", rotulo: "Destacar riscos e pedidos de ajuda", padrao: "sim", seSim: "Destaque, numa linha própria, os riscos e o que eu preciso de quem vai ler.", seNao: "" },
    ],
    texto: `Aja como um analista que reporta o andamento do trabalho para {{para quem}}.

## Contexto
Os dados da tarefa, tirados do meu organizador:
"""
{{tarefa}}
"""

## Tarefa
Escreva o status desta tarefa, em {{tamanho}}: onde está, o que avançou, o que vem agora e quando.
{{riscos}}

## Regras
- Use só o que está nos dados. Se faltar uma data ou um responsável, diga "a definir".
- Português do Brasil, tom direto, sem jargão interno.`,
  },
  {
    id: "mp-ata", grupo: "Reuniões", nome: "Ata a partir das anotações", quando: "Transformar anotações soltas de uma reunião numa ata para mandar ao grupo.", tags: ["reunião", "ata"],
    variaveis: [
      { chave: "assunto", tipo: "texto", rotulo: "Assunto da reunião" },
      { chave: "data da reuniao", tipo: "data", rotulo: "Data da reunião", padrao: "hoje" },
      { chave: "participantes", tipo: "texto", rotulo: "Participantes", ajuda: "Os nomes, separados por vírgula." },
      { chave: "anotacoes", tipo: "longo", rotulo: "Anotações", obrigatoria: true },
    ],
    texto: `Aja como secretário de reuniões de uma equipe técnica.

## Contexto
Reunião sobre {{assunto}}, em {{data da reunião}}, com {{participantes}}.

## Tarefa
Organize as anotações abaixo numa ata.

## Formato da resposta
## Resumo
(3 a 5 linhas)
## Decisões
- ...
## Próximos passos
- ação (responsável: Nome, prazo: data)
## Pendências e riscos
- ...

## Regras
- Use só o que está nas anotações. Se um responsável ou prazo não aparecer, escreva "a definir".
- Escreva "Nenhum" na seção que ficar vazia.

## Anotações
"""
{{anotações}}
"""`,
  },
  {
    id: "mp-pauta", grupo: "Reuniões", nome: "Preparar uma reunião", quando: "Antes de uma conversa importante: pauta, perguntas e o que levar.", tags: ["reunião", "pauta"],
    variaveis: [
      { chave: "com quem", tipo: "texto", rotulo: "Com quem" },
      { chave: "assunto", tipo: "texto", rotulo: "Assunto" },
      { chave: "resultado", tipo: "texto", rotulo: "O que quero sair da reunião com", ajuda: "Uma decisão, um prazo, um aceite." },
      { chave: "situacao atual", tipo: "longo", rotulo: "O que sei até agora" },
      { chave: "duracao", tipo: "numero", rotulo: "Duração (minutos)", padrao: "30" },
    ],
    texto: `Aja como um facilitador de reuniões objetivo.

## Contexto
Vou conversar com {{com quem}} sobre {{assunto}}. Quero sair da reunião com {{resultado}}.
O que sei até agora: {{situação atual}}

## Tarefa
Monte a preparação da reunião.

## Formato da resposta
- Pauta em até 5 itens, com o tempo de cada um (total de {{duração}} minutos).
- As 5 perguntas mais importantes a fazer.
- Possíveis objeções e como responder a cada uma.
- O que eu preciso levar pronto.

## Regras
- Seja prático. Se faltar informação para algum item, diga o que perguntar antes.`,
  },
  {
    id: "mp-comparar", grupo: "Analisar e decidir", nome: "Comparar opções e recomendar", quando: "Escolher entre ferramentas, caminhos ou propostas com critérios claros.", tags: ["decisão"],
    variaveis: [
      { chave: "opcoes", tipo: "longo", rotulo: "As opções", ajuda: "Uma por linha, com o que você sabe de cada uma.", obrigatoria: true },
      { chave: "criterios", tipo: "varias", rotulo: "O que mais importa", opcoes: ["custo", "prazo", "esforço do time", "risco", "segurança", "manutenção"], padrao: "custo\nrisco", outro: true },
      { chave: "restricoes", tipo: "texto", rotulo: "O que não pode acontecer" },
    ],
    texto: `Aja como um consultor que ajuda a tomar decisões com critérios claros.

## Contexto
Preciso decidir entre estas opções:
"""
{{opções}}
"""
O que mais importa para nós: {{critérios}}.
Restrições: {{restrições}}

## Tarefa
Compare as opções e recomende uma.

## Formato da resposta
1. Uma tabela com as opções nas linhas e os critérios nas colunas (nota de 1 a 5 e uma frase de justificativa).
2. A recomendação em um parágrafo, com o principal risco dela.
3. O que eu deveria confirmar antes de decidir.

## Regras
- Deixe claro o que é fato e o que é suposição.
- Se faltar informação para comparar um critério, diga em vez de chutar.`,
  },
  {
    id: "mp-plano", grupo: "Analisar e decidir", nome: "Plano de ação com prazos", quando: "Sair de um objetivo para passos concretos, com responsáveis e datas.", tags: ["planejamento"],
    variaveis: [
      { chave: "objetivo", tipo: "texto", rotulo: "O que precisa estar pronto", obrigatoria: true },
      { chave: "prazo final", tipo: "data", rotulo: "Prazo final" },
      { chave: "pessoas", tipo: "texto", rotulo: "Pessoas envolvidas" },
      { chave: "ponto de partida", tipo: "longo", rotulo: "O que já existe" },
    ],
    texto: `Aja como um gerente de projetos pragmático.

## Contexto
Objetivo: {{objetivo}}
Prazo final: {{prazo final}}
Pessoas envolvidas: {{pessoas}}
O que já existe: {{ponto de partida}}

## Tarefa
Monte um plano de ação.

## Formato da resposta
Uma tabela com: etapa, o que entregar, responsável, prazo e dependência. Depois, os 3 maiores riscos do plano e como reduzir cada um.

## Regras
- Etapas pequenas (cada uma cabe em até uma semana).
- Datas realistas a partir de {{hoje}}. Se o prazo final não for possível, diga.`,
  },
  {
    id: "mp-perguntas", grupo: "Analisar e decidir", nome: "Entender um pedido antes de começar", quando: "Recebeu uma demanda vaga: descubra o que perguntar antes de trabalhar.", tags: ["requisitos"],
    variaveis: [
      { chave: "quem pediu", tipo: "texto", rotulo: "Quem pediu" },
      { chave: "pedido", tipo: "longo", rotulo: "O pedido", ajuda: "Cole o pedido como chegou.", obrigatoria: true },
    ],
    texto: `Aja como um analista experiente em levantar requisitos.

## Contexto
Recebi este pedido de {{quem pediu}}:
"""
{{pedido}}
"""

## Tarefa
Liste o que eu preciso perguntar antes de começar, para não fazer a coisa errada.

## Formato da resposta
- Até 8 perguntas, das mais importantes para as menos, cada uma com uma linha dizendo por que ela importa.
- Uma linha com o que você entendeu do pedido, para eu confirmar com quem pediu.

## Regras
- Perguntas objetivas, que se respondem em uma frase.`,
  },
  {
    id: "mp-causa-raiz", grupo: "Analisar e decidir", nome: "Causa raiz de um problema", quando: "Um incidente ou um problema que se repete: os porquês até a causa, e o que fazer.", tags: ["incidente", "melhoria"],
    variaveis: [
      { chave: "problema", tipo: "longo", rotulo: "O problema", ajuda: "O que aconteceu, quando e qual foi o efeito.", obrigatoria: true },
      { chave: "o que ja se sabe", tipo: "longo", rotulo: "O que já se sabe", ajuda: "Hipóteses, logs, o que já foi tentado." },
      { chave: "plano", tipo: "sim_nao", rotulo: "Propor um plano de ação", padrao: "sim", seSim: "No fim, proponha um plano de ação com as correções, cada uma com o que muda e quem costuma cuidar disso.", seNao: "" },
    ],
    texto: `Aja como um engenheiro experiente em análise de causa raiz.

## Contexto
O problema:
"""
{{problema}}
"""
O que já se sabe: {{o que já se sabe}}

## Tarefa
Faça a análise de causa raiz com a técnica dos 5 porquês, separando a causa imediata da causa de fundo.
{{plano}}

## Formato da resposta
- Os porquês, numerados, cada um com a evidência que o sustenta.
- A causa raiz em uma frase.
- O que ainda precisa ser confirmado.

## Regras
- Não trate hipótese como fato: marque o que é suposição.
- Se a descrição não der para chegar à causa, diga o que investigar.`,
  },
  {
    id: "mp-revisao-codigo", grupo: "Segurança", nome: "Revisar código procurando falhas de segurança", quando: "Um trecho de código para olhar com olhos de AppSec antes de ir para produção.", tags: ["appsec", "código"],
    variaveis: [
      { chave: "linguagem", tipo: "escolha", rotulo: "Linguagem e framework", opcoes: ["Java", "C#", "JavaScript ou TypeScript", "Python", "Go", "Kotlin", "PHP"], outro: true },
      { chave: "o que o codigo faz", tipo: "texto", rotulo: "O que o código faz" },
      { chave: "origem dos dados", tipo: "varias", rotulo: "De onde vêm os dados", opcoes: ["usuário final", "outra API", "arquivo enviado", "banco de dados", "fila de mensagens"], outro: true },
      { chave: "codigo", tipo: "longo", rotulo: "Código", obrigatoria: true },
    ],
    texto: `Aja como especialista em segurança de aplicações (AppSec) revisando código.

## Contexto
Linguagem e framework: {{linguagem}}
O que o trecho faz: {{o que o código faz}}
Ele recebe dados de: {{origem dos dados}}

## Tarefa
Revise o código abaixo procurando falhas de segurança (por exemplo: injeção, controle de acesso, exposição de dados, validação de entrada, segredos no código, criptografia fraca).

## Formato da resposta
Para cada achado:
- Título e gravidade (crítica, alta, média, baixa)
- Onde está (linha ou trecho)
- Por que é um problema e como poderia ser explorado, em linguagem simples
- Como corrigir, com o trecho corrigido
No fim, o que está bem feito no código.

## Regras
- Só aponte o que dá para ver no código. Se depender de configuração que não está aqui, diga "depende de...".
- Não invente vulnerabilidades para preencher a lista: se não houver achados, diga.

## Código
\`\`\`
{{código}}
\`\`\``,
  },
  {
    id: "mp-vulnerabilidade", grupo: "Segurança", nome: "Explicar uma vulnerabilidade para o squad", quando: "Traduzir um achado de scanner em risco, impacto e correção que o time entenda.", tags: ["vulnerabilidade", "appsec"],
    variaveis: [
      { chave: "achado", tipo: "texto", rotulo: "Achado", ajuda: "O nome ou o identificador (CVE, regra do scanner)." },
      { chave: "onde", tipo: "texto", rotulo: "Onde", ajuda: "Aplicação, componente ou biblioteca." },
      { chave: "exposicao", tipo: "escolha", rotulo: "A aplicação está exposta", opcoes: ["na internet", "só na rede interna", "não sei"], padrao: "não sei" },
      { chave: "detalhe do achado", tipo: "longo", rotulo: "O que o scanner disse", obrigatoria: true },
    ],
    texto: `Aja como especialista em gestão de vulnerabilidades que conversa bem com times de desenvolvimento.

## Contexto
Achado: {{achado}}
Onde: {{onde}}
A aplicação está exposta: {{exposição}}
O que o scanner disse:
"""
{{detalhe do achado}}
"""

## Tarefa
Explique o achado para o squad e proponha a correção.

## Formato da resposta
## O que é (2 a 3 frases, sem jargão)
## Risco real neste caso (o que alguém conseguiria fazer)
## Como corrigir (passos, com versão ou trecho de código quando couber)
## Como confirmar que foi corrigido
## Se não der para corrigir agora (mitigação temporária)

## Regras
- Se o risco depender de algo que não sei (exposição na internet, dado sensível), diga do que depende.
- Não invente número de versão: se não tiver certeza, diga para conferir no aviso oficial.`,
  },
  {
    id: "mp-ameacas", grupo: "Segurança", nome: "Modelagem de ameaças (STRIDE)", quando: "Antes de uma funcionalidade nova: o que pode dar errado e como se proteger.", tags: ["appsec", "ameaças"],
    variaveis: [
      { chave: "o que e", tipo: "texto", rotulo: "Sistema ou funcionalidade", obrigatoria: true },
      { chave: "como funciona", tipo: "longo", rotulo: "Como funciona", ajuda: "Componentes, quem acessa, por onde os dados passam." },
      { chave: "dados sensiveis", tipo: "varias", rotulo: "Dados sensíveis envolvidos", opcoes: ["dados pessoais", "dados financeiros", "credenciais e tokens", "dados de cartão", "nenhum"], outro: true },
    ],
    texto: `Aja como especialista em modelagem de ameaças.

## Contexto
Sistema ou funcionalidade: {{o que é}}
Como funciona: {{como funciona}}
Dados sensíveis envolvidos: {{dados sensíveis}}

## Tarefa
Faça a modelagem de ameaças usando STRIDE (falsificação de identidade, adulteração, repúdio, divulgação de informação, negação de serviço, elevação de privilégio).

## Formato da resposta
Uma tabela com: categoria STRIDE, ameaça, onde acontece, probabilidade e impacto (alto, médio, baixo) e a proteção recomendada.
Depois, as 3 proteções que eu deveria fazer primeiro.

## Regras
- Se a descrição não der para avaliar uma categoria, diga o que precisaria saber.`,
  },
  {
    id: "mp-testes-seguranca", grupo: "Segurança", nome: "Casos de teste de segurança", quando: "Antes de testar uma funcionalidade: o que tentar para quebrar, com o resultado esperado.", tags: ["appsec", "testes"],
    variaveis: [
      { chave: "funcionalidade", tipo: "longo", rotulo: "A funcionalidade", ajuda: "O que ela faz, quem usa e que dados recebe.", obrigatoria: true },
      { chave: "tipo de aplicacao", tipo: "escolha", rotulo: "Tipo de aplicação", opcoes: ["API", "aplicação web", "aplicativo móvel", "serviço interno"], padrao: "API" },
      { chave: "quantidade", tipo: "numero", rotulo: "Quantos casos", padrao: "10" },
      { chave: "abuso", tipo: "sim_nao", rotulo: "Incluir casos de abuso da regra de negócio", padrao: "sim", seSim: "Inclua também casos de abuso da regra de negócio (usar a funcionalidade de um jeito que ela permite, mas não deveria).", seNao: "" },
    ],
    texto: `Aja como especialista em testes de segurança de aplicações.

## Contexto
Tipo de aplicação: {{tipo de aplicação}}
A funcionalidade:
"""
{{funcionalidade}}
"""

## Tarefa
Liste {{quantidade}} casos de teste de segurança para esta funcionalidade, dos mais importantes para os menos.
{{abuso}}

## Formato da resposta
Uma tabela com: caso, o que tentar (passo a passo curto), resultado esperado de um sistema seguro e o risco que o caso cobre.

## Regras
- Casos que dá para executar, sem ferramenta paga.
- Se faltar informação para um tipo de teste, diga o que precisaria saber.`,
  },
  {
    id: "mp-excecao", grupo: "Segurança", nome: "Analisar um pedido de exceção", quando: "Um time pediu para conviver com um risco por um tempo: avaliar com critério.", tags: ["risco", "exceção"],
    variaveis: [
      { chave: "nome do time", tipo: "texto", rotulo: "Time" },
      { chave: "o que nao vai ser corrigido", tipo: "texto", rotulo: "O que não vai ser corrigido no prazo" },
      { chave: "gravidade", tipo: "escolha", rotulo: "Gravidade do achado", opcoes: ["crítica", "alta", "média", "baixa"] },
      { chave: "justificativa", tipo: "longo", rotulo: "Justificativa do time", obrigatoria: true },
      { chave: "ate quando", tipo: "data", rotulo: "Prazo pedido" },
    ],
    texto: `Aja como analista de risco de segurança da informação.

## Contexto
O time {{nome do time}} pediu exceção para: {{o que não vai ser corrigido}} (gravidade {{gravidade}}).
Justificativa do time:
"""
{{justificativa}}
"""
Prazo pedido: {{até quando}}

## Tarefa
Avalie o pedido de exceção.

## Formato da resposta
- Risco de aceitar (o que pode acontecer e com que gravidade).
- Pontos fortes e fracos da justificativa.
- Controles compensatórios que eu deveria exigir enquanto a exceção valer.
- Recomendação: aceitar, aceitar com condições ou recusar, com o porquê em 2 frases.
- Uma mensagem curta e cordial para responder ao time.

## Regras
- Não decida por mim: deixe claras as premissas da recomendação.`,
  },
  {
    id: "mp-explicar", grupo: "Aprender", nome: "Explicar um assunto do zero", quando: "Aprender algo novo de verdade, do básico ao detalhe, com exemplos.", tags: ["aprender"],
    variaveis: [
      { chave: "assunto", tipo: "texto", rotulo: "Assunto", obrigatoria: true },
      { chave: "nivel", tipo: "escolha", rotulo: "Meu nível", opcoes: ["do zero", "já conheço o básico", "quero aprofundar"], padrao: "do zero" },
      { chave: "o que ja sei", tipo: "longo", rotulo: "O que eu já sei" },
      { chave: "para que", tipo: "texto", rotulo: "Para que quero aprender" },
    ],
    texto: `Aja como um professor paciente que explica assuntos técnicos para quem está começando.

## Contexto
Quero entender {{assunto}}. Meu nível: {{nível}}. O que eu já sei: {{o que já sei}}.
Vou usar isso para {{para que}}.

## Tarefa
Explique o assunto de forma didática, do básico até o ponto em que eu consiga aplicar.

## Formato da resposta
1. A ideia em uma frase, com uma analogia do dia a dia.
2. Os conceitos principais, um de cada vez, cada um com um exemplo.
3. Um exemplo completo e prático.
4. Erros comuns de quem está começando.
5. Três perguntas para eu testar se entendi (com as respostas no fim).

## Regras
- Explique todo termo técnico na primeira vez que ele aparecer.
- Se o assunto tiver mais de um jeito de ser visto, diga.`,
  },
  {
    id: "mp-explicar-codigo", grupo: "Aprender", nome: "Explicar um código", quando: "Um trecho que você precisa entender: o que faz, linha a linha, e os cuidados.", tags: ["aprender", "código"],
    variaveis: [
      { chave: "codigo", tipo: "longo", rotulo: "Código", obrigatoria: true },
      { chave: "nivel", tipo: "escolha", rotulo: "Meu nível", opcoes: ["não sou programador", "programo um pouco", "programo no dia a dia"], padrao: "programo um pouco" },
      { chave: "seguranca", tipo: "sim_nao", rotulo: "Apontar riscos de segurança", padrao: "sim", seSim: "No fim, aponte o que pode ser um risco de segurança, em linguagem simples.", seNao: "" },
    ],
    texto: `Aja como um professor de programação paciente.

## Contexto
Meu nível: {{nível}}.

## Tarefa
Explique o código abaixo: o que ele faz no geral e depois parte por parte.
{{segurança}}

## Formato da resposta
1. Em duas frases, o que o código faz.
2. As partes, na ordem, cada uma com o trecho e a explicação.
3. Uma lista curta de termos técnicos que apareceram, com o significado.

## Regras
- Explique sem presumir que conheço a linguagem. Se algo depender de um código que não está aqui, diga.

## Código
\`\`\`
{{código}}
\`\`\``,
  },
  {
    id: "mp-mermaid", grupo: "Diagramas", nome: "Diagrama de um processo (Mermaid)", quando: "Descrever um processo em texto e receber o código de um diagrama para colar numa página.", tags: ["diagrama", "mermaid"],
    variaveis: [
      {
        chave: "tipo de diagrama", tipo: "escolha", rotulo: "Tipo de diagrama", padrao: "fluxograma (flowchart TD)",
        opcoes: ["fluxograma (flowchart TD)", "fluxograma da esquerda para a direita (flowchart LR)", "sequência (sequenceDiagram)", "estados (stateDiagram-v2)", "cronograma (gantt)", "mapa mental (mindmap)"],
      },
      { chave: "processo", tipo: "longo", rotulo: "O processo", ajuda: "Passo a passo, como você explicaria para alguém.", obrigatoria: true },
    ],
    texto: `Aja como especialista em documentar processos com diagramas.

## Tarefa
Transforme a descrição abaixo num diagrama Mermaid do tipo {{tipo de diagrama}}.

## Formato da resposta
Só o código, dentro de um bloco \`\`\`mermaid, sem explicação antes ou depois.

## Regras
- Rótulos curtos, em português, sem aspas dentro dos colchetes.
- Use ids simples (A, B, C) e o texto entre colchetes: A[Pedido chega].
- Decisões com losango: B{Está completo?} e as saídas com rótulo: B -->|Sim| C.
- Se a descrição tiver uma etapa ambígua, escolha o caminho mais simples e não invente etapas.

## Descrição do processo
"""
{{processo}}
"""`,
  },
  {
    id: "mp-diagrama-tarefa", grupo: "Diagramas", nome: "Diagrama do andamento de uma tarefa", quando: "Escolha uma tarefa do Nexo e receba a linha do tempo dela em Mermaid.", tags: ["diagrama", "mermaid"],
    variaveis: [
      { chave: "tarefa", tipo: "tarefa", rotulo: "Tarefa", detalhe: "completo", obrigatoria: true },
      { chave: "tipo de diagrama", tipo: "escolha", rotulo: "Tipo de diagrama", opcoes: ["linha do tempo (timeline)", "cronograma (gantt)", "fluxo das etapas (flowchart LR)"], padrao: "linha do tempo (timeline)" },
    ],
    texto: `Aja como especialista em documentar projetos com diagramas.

## Contexto
Os dados de uma tarefa, com a linha do tempo, tirados do meu organizador:
"""
{{tarefa}}
"""

## Tarefa
Desenhe o andamento desta tarefa num diagrama Mermaid do tipo {{tipo de diagrama}}: os marcos, as reuniões importantes, as decisões e o que vem a seguir.

## Formato da resposta
Só o código, dentro de um bloco \`\`\`mermaid, sem explicação antes ou depois.

## Regras
- Use só as datas e os fatos dos dados. Rótulos curtos, em português.
- O que ainda não tem data fica de fora do cronograma e entra como próximo passo no fim.`,
  },
];

/** Um prompt novo, a partir de um modelo (ou em branco). */
export function promptDoModelo(m?: ModeloDePrompt | null, agora = agoraISO()): PromptGuardado {
  return normalizarPromptGuardado({
    id: novoId("pr"),
    titulo: m?.nome ?? "",
    quando: m?.quando ?? "",
    texto: m?.texto ?? "",
    tags: m?.tags ?? [],
    variaveis: m?.variaveis ?? [],
    modeloId: m?.id ?? null,
    criadoEm: agora,
    atualizadoEm: agora,
  });
}
