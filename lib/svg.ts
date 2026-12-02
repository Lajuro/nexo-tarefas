// Desenho SVG no texto (3.31): as regras puras de pôr um SVG numa anotação, numa folha ou numa página.
//
// O SVG entra como qualquer imagem: um arquivo em arquivos/AAAA/ e, no texto, ![nome](arquivos/AAAA/nome.svg).
// Nada muda no formato gravado (é Markdown comum) e uma versão antiga mostra a imagem do mesmo jeito.
//
// Segurança: um SVG é código (pode ter <script>, onload=, <foreignObject> com HTML, link para fora). Ele nunca
// entra na tela como marcação: é sempre o endereço de uma <img>, e dentro de uma imagem o navegador não roda
// script, não segue link e não busca nada de fora. Aberto direto (Abrir em outra aba), a rota de anexos o serve
// com "sandbox" e uma política que não deixa buscar nada (app/api/arquivos/route.ts). Por isso o arquivo não é
// "limpo" ao entrar: o que o usuário guardou fica como guardou. As únicas mudanças são as que fazem o desenho
// aparecer (o xmlns que faltou, a largura e a altura que vêm do viewBox), e cada uma é dita na tela.
// O que é recusado: <!ENTITY> (entidade que se expande sozinha, o jeito de um arquivo pequeno virar gigabytes
// na leitura) e o que não é um SVG inteiro.

/** O teto de um desenho, o mesmo das outras imagens do texto. */
export const MAX_SVG = 15 * 1024 * 1024;

const NS_SVG = "http://www.w3.org/2000/svg";
const NS_XLINK = "http://www.w3.org/1999/xlink";

/** O que pode vir antes do <svg>: BOM, a declaração XML, comentários e um DOCTYPE sem lista interna. */
const PREFACIO = /^(?:﻿)?(?:\s+|<\?xml[^>]*\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>[]*>)*/i;
const ABERTURA = /^<svg(?=[\s/>])/i;

export type PreparoDoSvg =
  | { ok: true; texto: string; ajustes: string[]; titulo: string; largura: number | null; altura: number | null }
  | { ok: false; erro: string };

/** O arquivo é um SVG? (Pelo tipo ou pela extensão: arrastado do Windows, às vezes vem sem tipo.) */
export const ehArquivoSvg = (f: { type?: string; name?: string }) => f.type === "image/svg+xml" || /\.svg$/i.test(f.name || "");

/**
 * O texto colado é um desenho SVG inteiro, e só isso? É a conferência do Ctrl V no editor: o código de um ícone
 * ou de um diagrama copiado de um programa, ou o que o Copilot respondeu. Texto com conversa em volta não conta
 * (fica como texto); para esse caso existe a janela "Desenho SVG", que acha o desenho no meio.
 */
export function pareceSvg(texto: string): boolean {
  const t = (texto || "").trim();
  if (t.length < 12 || t.length > MAX_SVG) return false;
  const resto = t.replace(PREFACIO, "");
  return ABERTURA.test(resto) && (/<\/svg\s*>$/i.test(t) || /^<svg\b[^>]*\/>$/i.test(resto));
}

/** Acha o fim da tag de abertura (o ">" fora de aspas), a partir do "<svg". -1 se não fecha. */
function fimDaAbertura(s: string, inicio: number): number {
  let aspas = "";
  for (let i = inicio; i < s.length; i++) {
    const c = s[i];
    if (aspas) {
      if (c === aspas) aspas = "";
    } else if (c === '"' || c === "'") aspas = c;
    else if (c === ">") return i;
  }
  return -1;
}

/** O valor de um atributo da tag (sem prefixo: "width" não pega "stroke-width"). */
function atributo(tag: string, nome: string): string | null {
  const m = new RegExp(`\\s${nome.replace(/[:]/g, "\\:")}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag);
  return m ? (m[2] ?? m[3] ?? "") : null;
}

const numero = (v: string | null) => {
  if (v == null) return null;
  const m = /^\s*([\d.]+)\s*(px)?\s*$/i.exec(v);
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Entidades simples de um texto de XML (o título do desenho), sem ler nenhuma declarada no arquivo. */
function decodificar(s: string): string {
  return s
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, h) => String.fromCodePoint(Math.min(0x10ffff, parseInt(h, 16))))
    .replace(/&#(\d{1,7});/g, (_, d) => String.fromCodePoint(Math.min(0x10ffff, Number(d))))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

/**
 * Confere e prepara o código de um desenho. Aceita o SVG no meio de outro texto (a resposta do Copilot com um
 * bloco de código, um trecho de HTML com o <svg> dentro): fica só do <svg> ao </svg>.
 */
export function prepararSvg(entrada: string): PreparoDoSvg {
  const bruto = (entrada || "").replace(/^﻿/, "");
  if (!bruto.trim()) return { ok: false, erro: "Cole ou escreva o código do desenho (começa com <svg)." };
  if (bruto.length > MAX_SVG) return { ok: false, erro: "Esse desenho passa de 15 MB. Simplifique ou salve como PNG antes." };
  if (/<!ENTITY/i.test(bruto)) {
    return { ok: false, erro: "Esse SVG declara entidades (<!ENTITY>). Por segurança o Nexo não aceita: salve o desenho de novo sem elas." };
  }
  const ajustes: string[] = [];
  let texto = bruto.trim();
  // só o desenho: do primeiro <svg ao último </svg> (o que vem antes, como a declaração XML, fica se for prefácio)
  const semPrefacio = texto.replace(PREFACIO, "");
  if (!ABERTURA.test(semPrefacio)) {
    const ini = texto.search(/<svg(?=[\s/>])/i);
    if (ini < 0) return { ok: false, erro: "Não achei um desenho SVG aqui: o código começa com <svg." };
    const fim = texto.toLowerCase().lastIndexOf("</svg");
    if (fim < ini) return { ok: false, erro: "O código parece cortado: falta o </svg> no fim." };
    const fecha = texto.indexOf(">", fim);
    texto = texto.slice(ini, fecha < 0 ? texto.length : fecha + 1);
    ajustes.push("Fiquei só com o desenho: o texto em volta do <svg> saiu.");
  }
  const inicio = texto.search(/<svg(?=[\s/>])/i);
  const fimTag = fimDaAbertura(texto, inicio);
  if (inicio < 0 || fimTag < 0) return { ok: false, erro: "A tag <svg> não fecha. Confira o começo do código." };
  let tag = texto.slice(inicio, fimTag + 1);
  const autoFechado = /\/\s*>$/.test(tag);
  if (!autoFechado && !/<\/svg\s*>\s*$/i.test(texto)) {
    // termina em outra coisa depois do </svg> (um comentário, uma quebra): corta; sem </svg>, está cortado
    const fim = texto.toLowerCase().lastIndexOf("</svg");
    if (fim < 0) return { ok: false, erro: "O código parece cortado: falta o </svg> no fim." };
    const fecha = texto.indexOf(">", fim);
    if (fecha < 0) return { ok: false, erro: "O código parece cortado: falta o </svg> no fim." };
    texto = texto.slice(0, fecha + 1);
  }

  // o que faz o desenho aparecer como imagem
  let nova = tag;
  const ns = atributo(tag, "xmlns");
  if (ns == null) {
    nova = nova.replace(/^<svg/i, `<svg xmlns="${NS_SVG}"`);
    ajustes.push("Acrescentei o xmlns: sem ele, o navegador não desenha o SVG como imagem.");
  } else if (ns !== NS_SVG) {
    return { ok: false, erro: "Esse <svg> diz ser de outro formato (o xmlns não é o do SVG). Confira o código." };
  }
  if (/\sxlink:/i.test(texto) && atributo(tag, "xmlns:xlink") == null) {
    nova = nova.replace(/^<svg/i, `<svg xmlns:xlink="${NS_XLINK}"`);
    ajustes.push("Acrescentei o xmlns:xlink, que os links internos do desenho usam.");
  }
  const vb = /^\s*(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*$/.exec(atributo(tag, "viewBox") ?? "");
  const vbL = vb ? Number(vb[3]) : NaN;
  const vbA = vb ? Number(vb[4]) : NaN;
  let largura = numero(atributo(tag, "width"));
  let altura = numero(atributo(tag, "height"));
  const relativo = (v: string | null) => v != null && /%|em|rem|vw|vh|auto/i.test(v);
  if (Number.isFinite(vbL) && Number.isFinite(vbA) && vbL > 0 && vbA > 0) {
    const semTamanho = largura == null && altura == null;
    if (semTamanho || relativo(atributo(tag, "width")) || relativo(atributo(tag, "height"))) {
      largura = Math.max(1, Math.round(vbL));
      altura = Math.max(1, Math.round(vbA));
      nova = nova.replace(/\swidth\s*=\s*("[^"]*"|'[^']*')/i, "").replace(/\sheight\s*=\s*("[^"]*"|'[^']*')/i, "");
      nova = nova.replace(/^<svg/i, `<svg width="${largura}" height="${altura}"`);
      ajustes.push("Pus a largura e a altura do viewBox, para o desenho não sair esticado nem minúsculo.");
    } else if (largura == null && altura != null) {
      largura = Math.max(1, Math.round((altura * vbL) / vbA));
    } else if (altura == null && largura != null) {
      altura = Math.max(1, Math.round((largura * vbA) / vbL));
    }
  }
  if (nova !== tag) {
    texto = texto.slice(0, inicio) + nova + texto.slice(fimTag + 1);
    tag = nova;
  }
  const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(texto);
  const titulo = t ? decodificar(t[1].replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim().slice(0, 80) : "";
  return { ok: true, texto, ajustes, titulo, largura, altura };
}

/** Nome do arquivo de um desenho colado: o título dele, ou "desenho-AAAA-MM-DD-HHMMSS". O servidor ainda saneia. */
export function nomeDoDesenho(titulo: string, agora: Date): string {
  const base = (titulo || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, 60);
  if (base) return `${base}.svg`;
  const p2 = (n: number) => String(n).padStart(2, "0");
  return `desenho-${agora.getFullYear()}-${p2(agora.getMonth() + 1)}-${p2(agora.getDate())}-${p2(agora.getHours())}${p2(agora.getMinutes())}${p2(agora.getSeconds())}.svg`;
}

/**
 * O prompt para o Copilot desenhar. A resposta volta para a janela "Desenho SVG", que acha o <svg> no meio dela
 * e mostra a prévia antes de entrar no texto.
 */
export function promptDesenhoSvg(pedido: string): string {
  const o = (pedido || "").trim() || "(descreva aqui o que desenhar)";
  return [
    "Desenhe em SVG o que está descrito abaixo. Vou colar o código num app de anotações, que mostra o SVG como imagem.",
    "",
    "## O QUE DESENHAR",
    o,
    "",
    "## REGRAS",
    "- Responda só com o código, dentro de um bloco ```svg, sem explicação antes ou depois.",
    `- Comece com <svg xmlns="${NS_SVG}" viewBox="..." width="..." height="...">, com largura entre 400 e 900.`,
    "- Fundo branco (um <rect> do tamanho todo) e cores que se leiam sobre branco.",
    "- Textos em português do Brasil, com font-family=\"Segoe UI, Arial, sans-serif\" e tamanho de pelo menos 12.",
    "- Nada de <script>, <foreignObject>, imagens, fontes ou links de fora: tudo desenhado no próprio SVG.",
    "- Formas simples (rect, circle, line, path, text) e setas com <marker>, para o desenho ficar leve.",
    "- Não invente informação que não está na descrição. Se faltar algo, deixe o espaço com um rótulo como \"(a definir)\".",
  ].join("\n");
}
