"use client";

// Desenha um diagrama Mermaid no navegador (3.29). O pacote é grande, então só é carregado quando aparece o
// primeiro diagrama (import dinâmico). As regras puras estão em lib/mermaid.ts.
//
// Segurança: o Mermaid roda com securityLevel "strict" (texto dos rótulos sem HTML, cliques e links desligados)
// e o SVG que ele devolve nunca entra no documento como marcação: quem mostra usa o endereço de uma <img>.
// Os rótulos são texto de SVG (htmlLabels: false), e não HTML dentro do SVG, para o desenho sair igual na
// imagem, no HTML baixado e no PDF.

import { MAX_CODIGO_DO_DIAGRAMA, base64DoTexto, imagemDoSvg, mensagemDoErro, svgAceitavel, svgComTamanho } from "@/lib/mermaid";

export type TemaDoDiagrama = "claro" | "escuro";
export type DesenhoDoDiagrama = { ok: true; svg: string; url: string; largura: number; altura: number } | { ok: false; erro: string };

type Mermaid = typeof import("mermaid").default;

let carregando: Promise<Mermaid> | null = null;
const carregar = () => (carregando ??= import("mermaid").then((m) => m.default));

// O Mermaid tem uma configuração só, global: um desenho de cada vez, e o tema é posto antes de cada um.
let fila: Promise<unknown> = Promise.resolve();
let temaAtual: TemaDoDiagrama | null = null;
let contador = 0;

const LETRA = '"Segoe UI", system-ui, -apple-system, Arial, sans-serif';

function configurar(m: Mermaid, tema: TemaDoDiagrama) {
  if (temaAtual === tema) return;
  m.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: tema === "escuro" ? "dark" : "default",
    fontFamily: LETRA,
    htmlLabels: false,
    flowchart: { htmlLabels: false },
    suppressErrorRendering: true,
    maxTextSize: MAX_CODIGO_DO_DIAGRAMA,
  });
  temaAtual = tema;
}

const guardados = new Map<string, Promise<DesenhoDoDiagrama>>();
/** Os desenhos já prontos, para quem precisa saber na hora (a prévia do editor não pisca ao reaparecer). */
const prontos = new Map<string, DesenhoDoDiagrama>();
const MAX_GUARDADOS = 80;

function tamanhoDoSvg(svg: string) {
  const m = /<svg\b[^>]*\swidth="(\d+)"[^>]*\sheight="(\d+)"/i.exec(svg) ?? /<svg\b[^>]*\sheight="(\d+)"[^>]*\swidth="(\d+)"/i.exec(svg);
  return m ? { largura: Number(m[1]), altura: Number(m[2]) } : { largura: 0, altura: 0 };
}

async function desenharAgora(codigo: string, tema: TemaDoDiagrama): Promise<DesenhoDoDiagrama> {
  if (!codigo.trim()) return { ok: false, erro: "O bloco do diagrama está vazio." };
  if (codigo.length > MAX_CODIGO_DO_DIAGRAMA) return { ok: false, erro: "O diagrama é grande demais para desenhar. O código continua guardado." };
  let m: Mermaid;
  try {
    m = await carregar();
  } catch {
    return { ok: false, erro: "Não consegui carregar o desenhista de diagramas. Recarregue a página." };
  }
  const id = `nexo-mermaid-${++contador}`;
  try {
    configurar(m, tema);
    await m.parse(codigo);
    const { svg } = await m.render(id, codigo);
    const pronto = svgComTamanho(svg);
    if (!svgAceitavel(pronto)) return { ok: false, erro: "O desenho saiu grande demais ou num formato inesperado." };
    return { ok: true, svg: pronto, url: imagemDoSvg(pronto, base64DoTexto), ...tamanhoDoSvg(pronto) };
  } catch (e) {
    return { ok: false, erro: mensagemDoErro(e) };
  } finally {
    // o Mermaid desenha num elemento temporário no fim da página; se o desenho falhou, ele pode ficar para trás
    document.getElementById(id)?.remove();
    document.getElementById(`d${id}`)?.remove();
  }
}

/** Desenha (ou devolve o desenho já feito) de um código, no tema pedido. Nunca lança erro. */
export function desenharDiagrama(codigo: string, tema: TemaDoDiagrama): Promise<DesenhoDoDiagrama> {
  const chave = `${tema}\n${codigo}`;
  const pronto = guardados.get(chave);
  if (pronto) return pronto;
  const promessa = fila.then(() => desenharAgora(codigo, tema)).then((d) => {
    prontos.set(chave, d);
    if (prontos.size > MAX_GUARDADOS) prontos.delete(prontos.keys().next().value as string);
    return d;
  });
  fila = promessa.catch(() => undefined);
  guardados.set(chave, promessa);
  if (guardados.size > MAX_GUARDADOS) guardados.delete(guardados.keys().next().value as string);
  return promessa;
}

/** O desenho, se já está pronto (sem esperar). */
export const desenhoPronto = (codigo: string, tema: TemaDoDiagrama) => prontos.get(`${tema}\n${codigo}`);

/** O tema da tela agora (a classe "dark" no <html>), para quem desenha fora do React (a prévia no editor). */
export const temaDaTela = (): TemaDoDiagrama => (document.documentElement.classList.contains("dark") ? "escuro" : "claro");
