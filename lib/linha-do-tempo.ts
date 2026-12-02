// Linha do tempo recolhível (3.31): as contas puras por trás de mostrar os registros inteiros, em prévia ou numa
// linha só, e dos ícones que dizem o que um registro recolhido tem dentro.
//
// Pedido do dono: "conseguir ver menos coisa [...] tem cards que são gigantes e outros que são pequenos [...] definir
// um tamanho menor dele recolhido e a opção de expandir [...] ou então expandir todos [...] ter ícones em cada
// registro que permita saber se aquele registro ali foi adicionado imagem, arquivo".
//
// Nada disto é dado: o jeito de mostrar é uma preferência (nexo:linhaDoTempo, perder não prejudica) e o que está
// aberto ou recolhido vale só enquanto a tarefa está na tela. Os ícones são conta feita do registro na hora.

import { type Bloco, type Inline, analisarMarkdown, anexoDoSrc, paraTextoPlano } from "./texto-rico";
import { type Registro, nomeStatus, STATUS, type Status } from "./tipos";

// ---------- a preferência ----------

/** Como os registros aparecem: inteiros (como sempre foi), em prévia (até uma altura) ou numa linha só. */
export type ModoDaLinha = "completos" | "previa" | "compactos";
export type AlturaDaPrevia = "baixa" | "media" | "alta";

export interface ExibicaoDaLinha {
  modo: ModoDaLinha;
  /** Até onde a prévia mostra cada registro. */
  altura: AlturaDaPrevia;
  /** Na prévia e nos compactos, o registro mais recente continua aberto (é o que mais se volta a ler). */
  recenteAberto: boolean;
}

export const EXIBICAO_PADRAO: ExibicaoDaLinha = { modo: "completos", altura: "media", recenteAberto: true };

export const MODOS_DA_LINHA: { id: ModoDaLinha; nome: string; dica: string }[] = [
  { id: "completos", nome: "Completos", dica: "Cada registro inteiro, como sempre foi" },
  { id: "previa", nome: "Prévia", dica: "Cada registro até uma altura; os maiores ganham “Mostrar tudo”" },
  { id: "compactos", nome: "Compactos", dica: "Uma linha por registro, com ícones do que tem dentro" },
];

/** A altura da prévia, em pixels do corpo do registro (o cabeçalho fica fora da conta). */
export const ALTURAS_DA_PREVIA: Record<AlturaDaPrevia, { nome: string; px: number; linhas: number }> = {
  baixa: { nome: "Baixa", px: 104, linhas: 4 },
  media: { nome: "Média", px: 200, linhas: 9 },
  alta: { nome: "Alta", px: 340, linhas: 16 },
};

/** Só corta quem passa da altura por mais que isto: cortar duas linhas para mostrar "Mostrar tudo" não ajuda. */
export const FOLGA_DA_PREVIA = 48;

const tem = <T extends string>(lista: readonly T[], v: unknown): v is T => typeof v === "string" && (lista as readonly string[]).includes(v);

/** O que vem do localStorage é entrada não confiável: lista fechada, e o resto vira o padrão. */
export function normalizarExibicaoDaLinha(x: unknown): ExibicaoDaLinha {
  const o = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
  return {
    modo: tem(["completos", "previa", "compactos"] as const, o.modo) ? o.modo : EXIBICAO_PADRAO.modo,
    altura: tem(["baixa", "media", "alta"] as const, o.altura) ? o.altura : EXIBICAO_PADRAO.altura,
    recenteAberto: typeof o.recenteAberto === "boolean" ? o.recenteAberto : EXIBICAO_PADRAO.recenteAberto,
  };
}

// ---------- aberto ou recolhido ----------

/** O registro vira card (e pode recolher)? Os marcos de uma linha e o card de conclusão ficam como estão. */
export const ehRecolhivel = (r: Registro) => r.tipo !== "marco";

/** O registro mais recente que pode recolher (pela data, a hora e quando foi criado). */
export function maisRecenteRecolhivel(registros: Registro[]): string | null {
  let melhor: Registro | null = null;
  let chave = "";
  for (const r of registros) {
    if (!ehRecolhivel(r)) continue;
    const k = `${r.data} ${r.hora || "99:99"} ${r.criadoEm}`;
    if (!melhor || k > chave) { melhor = r; chave = k; }
  }
  return melhor?.id ?? null;
}

/**
 * O registro está aberto? Vale o que o usuário escolheu nele (`escolhas`); sem escolha, nos completos está aberto,
 * e na prévia e nos compactos só o mais recente (se a preferência pedir).
 */
export function estaAberto(id: string, exibicao: ExibicaoDaLinha, escolhas: Record<string, boolean>, recente: string | null): boolean {
  if (Object.prototype.hasOwnProperty.call(escolhas, id)) return escolhas[id] === true;
  if (exibicao.modo === "completos") return true;
  return exibicao.recenteAberto && id === recente;
}

/** Como o card aparece: inteiro, em prévia (cortado na altura, se for grande) ou numa linha só. */
export type FormaDoRegistro = "inteiro" | "previa" | "linha";
export const formaDoRegistro = (aberto: boolean, modo: ModoDaLinha): FormaDoRegistro =>
  aberto ? "inteiro" : modo === "previa" ? "previa" : "linha";

/** Escolhas depois de "Abrir todos" ou "Recolher todos": a mesma resposta para cada registro que recolhe. */
export function escolhasDeTodos(registros: Registro[], aberto: boolean): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const r of registros) if (ehRecolhivel(r)) out[r.id] = aberto;
  return out;
}

/** Quantos estão abertos e quantos recolhidos, para o "Abrir todos" e o "Recolher todos" saberem se têm o que fazer. */
export function contarAbertos(registros: Registro[], exibicao: ExibicaoDaLinha, escolhas: Record<string, boolean>) {
  const recente = maisRecenteRecolhivel(registros);
  let abertos = 0;
  let recolhidos = 0;
  for (const r of registros) {
    if (!ehRecolhivel(r)) continue;
    if (estaAberto(r.id, exibicao, escolhas, recente)) abertos++;
    else recolhidos++;
  }
  return { abertos, recolhidos };
}

// ---------- o que o registro tem dentro ----------

export interface ConteudoDoRegistro {
  imagens: number;
  /** Quantas das imagens são desenhos SVG. */
  svgs: number;
  /** Nomes dos arquivos anexados no texto (PDF, planilha...), sem repetir. */
  arquivos: string[];
  /** Links para fora (http, https, mailto), sem repetir. */
  links: number;
  /** Citações de tarefa, página, pessoa, categoria ou folha. */
  citacoes: number;
  diagramas: number;
  tabelas: number;
  codigos: number;
  passos: { total: number; feitos: number };
  decisoes: boolean;
  impedimentos: boolean;
  participantes: string[];
  resumoIA: boolean;
  /** O que o registro mudou na tarefa (status, prioridade, prazo). */
  mudou: ("status" | "prioridade" | "prazo")[];
  duracaoMin: number;
  folha: boolean;
  referencia: boolean;
}

const cache = new WeakMap<Registro, ConteudoDoRegistro>();

/** Tudo o que importa saber de um registro sem abri-lo. Conta feita uma vez por versão do registro. */
export function conteudoDoRegistro(r: Registro): ConteudoDoRegistro {
  const pronto = cache.get(r);
  if (pronto) return pronto;
  const imagens = new Set<string>();
  const arquivos = new Map<string, string>();
  const links = new Set<string>();
  let citacoes = 0;
  let diagramas = 0;
  let tabelas = 0;
  let codigos = 0;

  const inlines = (f: Inline[]) => {
    for (const i of f) {
      switch (i.t) {
        case "imagem": imagens.add(i.url); break;
        case "anexo": arquivos.set(i.url, i.nome || "arquivo"); inlines(i.f); break;
        case "link": links.add(i.href); inlines(i.f); break;
        case "interno": citacoes++; inlines(i.f); break;
        case "negrito": case "italico": case "riscado": case "tempo": inlines(i.f); break;
        default: break;
      }
    }
  };
  const blocos = (bs: Bloco[]) => {
    for (const b of bs) {
      switch (b.t) {
        case "paragrafo": case "titulo": inlines(b.f); break;
        case "lista": for (const it of b.itens) blocos(it.f); break;
        case "citacao": blocos(b.f); break;
        case "destaque": inlines(b.titulo); blocos(b.f); break;
        case "codigo": if (b.lang.toLowerCase() === "mermaid") diagramas++; else codigos++; break;
        case "tabela":
          tabelas++;
          for (const c of b.cabecalho) inlines(c.f);
          for (const l of b.linhas) for (const c of l) inlines(c);
          break;
        default: break;
      }
    }
  };
  for (const campo of [r.anotacoes, r.resumoIA, r.decisoes, r.impedimentos]) if (campo?.trim()) blocos(analisarMarkdown(campo));

  const svgs = [...imagens].filter((u) => /\.svg$/i.test(decodeURIComponent(u.split("?p=").pop() ?? ""))).length;
  const a = r.alteracoes;
  const mudou: ConteudoDoRegistro["mudou"] = [];
  if (a?.status) mudou.push("status");
  if (a?.prioridade) mudou.push("prioridade");
  if (a?.prazo) mudou.push("prazo");
  const out: ConteudoDoRegistro = {
    imagens: imagens.size,
    svgs,
    arquivos: [...arquivos.values()],
    links: links.size,
    citacoes,
    diagramas,
    tabelas,
    codigos,
    passos: { total: r.proximosPassos.length, feitos: r.proximosPassos.filter((p) => p.feito).length },
    decisoes: r.tipo === "decisao" || !!r.decisoes?.trim(),
    impedimentos: r.tipo === "impedimento" || !!r.impedimentos?.trim(),
    participantes: r.participantes.filter((p) => p.trim()),
    resumoIA: !!r.resumoIA?.trim(),
    mudou,
    duracaoMin: Math.max(0, Math.round(Number(r.duracaoMin) || 0)),
    folha: !!r.notaId,
    referencia: !!r.referencia,
  };
  cache.set(r, out);
  return out;
}

/** Os ícones de um registro recolhido, já na ordem em que aparecem. `chave` diz qual ícone; `texto` é a dica. */
export type ChaveDoIndicador =
  | "impedimentos" | "passos" | "decisoes" | "imagens" | "arquivos" | "diagramas" | "tabelas" | "codigos"
  | "links" | "citacoes" | "resumoIA" | "mudou" | "foco" | "folha" | "referencia";

export interface Indicador {
  chave: ChaveDoIndicador;
  /** O número ao lado do ícone ("" = só o ícone). */
  numero: string;
  texto: string;
  /** Cor com sentido (AGENTS.md, seção 13): âmbar pede atenção, verde deu certo; o resto é neutro. */
  tom: "neutro" | "alerta" | "sucesso";
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const lista = (nomes: string[], max = 3) => {
  const vistos = nomes.slice(0, max);
  const resto = nomes.length - vistos.length;
  const base = vistos.length > 1 ? `${vistos.slice(0, -1).join(", ")} e ${vistos[vistos.length - 1]}` : vistos[0] ?? "";
  return resto > 0 ? `${vistos.join(", ")} e mais ${resto}` : base;
};

/** Minutos por extenso: "45 min", "1 h", "1 h 20 min". */
export function duracaoPorExtenso(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function indicadoresDoRegistro(r: Registro): Indicador[] {
  const c = conteudoDoRegistro(r);
  const out: Indicador[] = [];
  const por = (chave: ChaveDoIndicador, numero: string, texto: string, tom: Indicador["tom"] = "neutro") => out.push({ chave, numero, texto, tom });
  // o tipo do registro já diz "Impedimento" ou "Decisão" no selo: o ícone só entra quando é a mais
  if (c.impedimentos && r.tipo !== "impedimento") por("impedimentos", "", "Tem impedimento", "alerta");
  if (c.passos.total) {
    const todos = c.passos.feitos === c.passos.total;
    por("passos", `${c.passos.feitos}/${c.passos.total}`,
      `${plural(c.passos.total, "próximo passo", "próximos passos")}, ${todos ? (c.passos.total === 1 ? "feito" : "todos feitos") : `${c.passos.feitos} ${c.passos.feitos === 1 ? "feito" : "feitos"}`}`,
      todos ? "sucesso" : "neutro");
  }
  if (c.decisoes && r.tipo !== "decisao") por("decisoes", "", "Tem decisão");
  if (c.imagens) {
    const so = c.svgs === c.imagens;
    por("imagens", c.imagens > 1 ? String(c.imagens) : "",
      so ? plural(c.imagens, "desenho SVG", "desenhos SVG") : `${plural(c.imagens, "imagem", "imagens")}${c.svgs ? ` (${c.svgs} SVG)` : ""}`);
  }
  if (c.arquivos.length) {
    por("arquivos", c.arquivos.length > 1 ? String(c.arquivos.length) : "",
      `${plural(c.arquivos.length, "arquivo anexado", "arquivos anexados")}: ${lista(c.arquivos)}`);
  }
  if (c.diagramas) por("diagramas", c.diagramas > 1 ? String(c.diagramas) : "", plural(c.diagramas, "diagrama", "diagramas"));
  if (c.tabelas) por("tabelas", c.tabelas > 1 ? String(c.tabelas) : "", plural(c.tabelas, "tabela", "tabelas"));
  if (c.codigos) por("codigos", c.codigos > 1 ? String(c.codigos) : "", plural(c.codigos, "bloco de código", "blocos de código"));
  if (c.links) por("links", c.links > 1 ? String(c.links) : "", plural(c.links, "link", "links"));
  if (c.citacoes) por("citacoes", c.citacoes > 1 ? String(c.citacoes) : "", `${plural(c.citacoes, "citação", "citações")} (tarefa, página, pessoa ou folha)`);
  if (c.resumoIA) por("resumoIA", "", "Resumido pelo Copilot (as anotações originais estão dentro)");
  if (c.mudou.length) {
    const para = r.alteracoes?.status?.para;
    const partes = c.mudou.map((m) => (m === "status" && STATUS.some((x) => x.id === para) ? `status para ${nomeStatus(para as Status)}` : m));
    por("mudou", "", `Mudou na tarefa: ${lista(partes, 3)}`);
  }
  if (c.duracaoMin) por("foco", "", `Sessão de foco de ${duracaoPorExtenso(c.duracaoMin)}`);
  if (c.folha) por("folha", "", "Veio do bloco de notas");
  if (c.referencia) por("referencia", "", "Guardado como referência da categoria");
  return out;
}

/** A frase do leitor de tela para um registro recolhido: "Com Ana e Bruno. 2 imagens. 3 próximos passos, 1 feito." */
export function descricaoDoConteudo(r: Registro): string {
  const partes = indicadoresDoRegistro(r).map((i) => i.texto);
  const c = conteudoDoRegistro(r);
  if (c.participantes.length) partes.unshift(`Com ${lista(c.participantes)}`);
  return partes.length ? `${partes.join(". ")}.` : "";
}

/** A primeira linha do que o registro diz (o resumo, ou as anotações), sem marcação e sem imagem, para a linha compacta. */
export function trechoDoRegistro(r: Registro, max = 180): string {
  for (const campo of [r.resumoIA, r.anotacoes, r.decisoes, r.impedimentos]) {
    if (!campo?.trim()) continue;
    const linhas = paraTextoPlano(campo)
      .split("\n")
      .map((l) => l.replace(/\[imagem(?::[^\]]*)?\]/g, "").replace(/\s+/g, " ").trim())
      .filter(Boolean);
    // o título já aparece: a linha igual a ele não conta
    const linha = linhas.find((l) => l.toLowerCase() !== r.titulo.trim().toLowerCase());
    if (linha) return linha.length > max ? `${linha.slice(0, max - 1)}…` : linha;
  }
  return "";
}

/** O anexo de uma imagem do registro é um SVG? (Pelo endereço "arquivos/AAAA/nome.svg".) */
export const ehDesenhoSvg = (src: string) => /\.svg$/i.test(anexoDoSrc(src) ?? "");
