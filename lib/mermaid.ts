// Diagramas Mermaid (3.29): um bloco de código com a linguagem "mermaid" vira desenho na leitura, no editor e
// quando a página é baixada. É Markdown comum ("```mermaid"), como todo componente do documento (3.2): o campo
// continua sendo texto, uma versão antiga do app mostra o código, e o Copilot recebe algo que ele sabe escrever.
//
// Aqui ficam só as regras puras (que linguagem conta, onde estão os diagramas de um texto, como o SVG vira
// imagem). Quem desenha é components/mermaid.ts, no navegador, porque o Mermaid mede o texto na tela.
//
// O SVG é entrada não confiável (o código veio de qualquer lugar: Copilot, e-mail, página colada). Ele nunca
// entra no documento como marcação: vira o endereço de uma <img> (data:image/svg+xml), e dentro de uma imagem
// o navegador não roda script, não segue link e não busca nada de fora.

import { type Bloco, analisarMarkdown } from "./texto-rico";

/** As linguagens de bloco de código que são diagrama. */
const LINGUAGENS_DE_DIAGRAMA = new Set(["mermaid", "mmd"]);
export const ehMermaid = (lang: string | null | undefined) => LINGUAGENS_DE_DIAGRAMA.has((lang || "").trim().toLowerCase());

/** Código grande demais não é desenhado (o Mermaid fica lento e a página trava): mostra o código e avisa. */
export const MAX_CODIGO_DO_DIAGRAMA = 50_000;
/** O maior SVG aceito (no envio para baixar a página, por diagrama). */
export const MAX_SVG_DO_DIAGRAMA = 3_000_000;

/** Os códigos dos diagramas de um texto em Markdown, na ordem, sem repetir. Procura também dentro de listas, citações e destaques. */
export function diagramasDoMarkdown(md: string): string[] {
  const achados: string[] = [];
  const vistos = new Set<string>();
  const andar = (bs: Bloco[]) => {
    for (const b of bs) {
      if (b.t === "codigo" && ehMermaid(b.lang)) {
        if (!vistos.has(b.v)) {
          vistos.add(b.v);
          achados.push(b.v);
        }
      } else if (b.t === "lista") b.itens.forEach((i) => andar(i.f));
      else if (b.t === "citacao" || b.t === "destaque") andar(b.f);
    }
  };
  andar(analisarMarkdown(md || ""));
  return achados;
}

/** O começo da primeira tag <svg ...>, se o texto é mesmo um SVG (e só isso). */
const ABERTURA = /^\s*(?:<\?xml[^>]*\?>\s*)?<svg\b[^>]*>/i;

/** É um SVG aceitável para virar imagem? Começa com <svg, termina com </svg> e cabe no teto. */
export function svgAceitavel(svg: unknown): svg is string {
  return typeof svg === "string" && svg.length <= MAX_SVG_DO_DIAGRAMA && ABERTURA.test(svg) && /<\/svg>\s*$/i.test(svg);
}

/**
 * Dá ao SVG o tamanho natural do desenho. O Mermaid escreve `width="100%"` e um `max-width` no estilo, o que numa
 * <img> sem tamanho faz o diagrama esticar até a largura toda (um fluxo de três caixas virava um cartaz).
 * Com largura e altura tiradas do viewBox, a imagem tem o tamanho que o diagrama tem e só encolhe se não couber.
 */
export function svgComTamanho(svg: string): string {
  const m = ABERTURA.exec(svg);
  if (!m) return svg;
  const tag = m[0];
  const vb = /\bviewBox\s*=\s*"\s*(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/i.exec(tag);
  if (!vb) return svg;
  const largura = Math.max(1, Math.round(Number(vb[3])));
  const altura = Math.max(1, Math.round(Number(vb[4])));
  if (!Number.isFinite(largura) || !Number.isFinite(altura)) return svg;
  const nova = tag
    .replace(/\swidth\s*=\s*"[^"]*"/i, "")
    .replace(/\sheight\s*=\s*"[^"]*"/i, "")
    .replace(/\sstyle\s*=\s*"[^"]*"/i, "")
    .replace(/^(\s*(?:<\?xml[^>]*\?>\s*)?<svg)\b/i, `$1 width="${largura}" height="${altura}"`);
  return svg.slice(0, m.index) + nova + svg.slice(m.index + tag.length);
}

/** O endereço da imagem. Base64 em vez de texto codificado: no HTML baixado, o endereço não tem aspas nem sinais que precisem de cuidado. */
export function imagemDoSvg(svg: string, base64: (texto: string) => string): string {
  return `data:image/svg+xml;base64,${base64(svg)}`;
}

/** Base64 de um texto em UTF-8, no navegador (no servidor, Buffer.from(texto).toString("base64")). */
export function base64DoTexto(texto: string): string {
  const bytes = new TextEncoder().encode(texto);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** A primeira linha da mensagem de erro do Mermaid, sem o desenho de setas que ele põe embaixo. */
export function mensagemDoErro(e: unknown): string {
  const bruto = String((e as { message?: string })?.message ?? e ?? "").trim();
  if (/no diagram type detected/i.test(bruto)) {
    return "A primeira linha não diz o tipo do diagrama. Comece com flowchart TD, sequenceDiagram, gantt, stateDiagram-v2 ou mindmap.";
  }
  const linha = /line (\d+)/i.exec(bruto)?.[1];
  if (linha) return `Erro na linha ${linha} do código. Confira a sintaxe: setas, colchetes e aspas.`;
  const primeira = (bruto.split("\n").map((l) => l.trim()).find(Boolean) ?? "").replace(/^Error:\s*/i, "");
  return primeira ? `O diagrama não pôde ser desenhado: ${primeira.slice(0, 200)}` : "O código do diagrama não pôde ser lido.";
}

/** Os modelos oferecidos no menu "/" do editor e na ajuda. Curtos, em português, para servir de ponto de partida. */
export const MODELOS_DE_DIAGRAMA: { id: string; nome: string; dica: string; codigo: string }[] = [
  {
    id: "fluxo", nome: "Fluxograma", dica: "Etapas, decisões e caminhos de um processo",
    codigo: "flowchart TD\n  A[Pedido chega] --> B{Está completo?}\n  B -->|Sim| C[Analisar]\n  B -->|Não| D[Pedir o que falta]\n  D --> A\n  C --> E[Responder]",
  },
  {
    id: "sequencia", nome: "Sequência", dica: "Quem fala com quem, em que ordem",
    codigo: "sequenceDiagram\n  participant U as Usuário\n  participant S as Sistema\n  U->>S: Envia o pedido\n  S-->>U: Confirma o recebimento\n  S->>S: Valida\n  S-->>U: Devolve o resultado",
  },
  {
    id: "gantt", nome: "Cronograma", dica: "Etapas no tempo (Gantt)",
    codigo: "gantt\n  title Plano\n  dateFormat YYYY-MM-DD\n  section Preparar\n  Levantar requisitos :a1, 2026-01-05, 5d\n  section Fazer\n  Construir :a2, after a1, 10d\n  Testar :after a2, 4d",
  },
  {
    id: "estados", nome: "Estados", dica: "Os estados de algo e o que faz mudar",
    codigo: "stateDiagram-v2\n  [*] --> Aberto\n  Aberto --> EmAnalise: triagem\n  EmAnalise --> Corrigido: correção\n  Corrigido --> Fechado: validado\n  EmAnalise --> Aceito: risco aceito\n  Fechado --> [*]",
  },
  {
    id: "mapa", nome: "Mapa mental", dica: "Ideias em volta de um tema",
    codigo: "mindmap\n  root((Tema))\n    Ideia 1\n      Detalhe\n    Ideia 2\n    Ideia 3",
  },
];
