"use client";

// Desenho SVG (3.31), a parte do navegador: preparar o código (lib/svg.ts) e conferir que o navegador desenha.
// A conferência abre o desenho numa <img> (endereço blob:), o mesmo jeito em que ele vai aparecer no texto: o que
// passa aqui aparece lá.

import { MAX_SVG, nomeDoDesenho, prepararSvg } from "@/lib/svg";

export type DesenhoPronto =
  | { ok: true; arquivo: File; titulo: string; ajustes: string[]; largura: number; altura: number; texto: string }
  | { ok: false; erro: string };

/** Abre o SVG numa imagem: devolve o tamanho em que ele é desenhado, ou null se o navegador não desenha. */
export function medirDesenho(texto: string): Promise<{ largura: number; altura: number; url: string } | null> {
  return new Promise((resolver) => {
    const url = URL.createObjectURL(new Blob([texto], { type: "image/svg+xml" }));
    const img = new Image();
    const fim = (r: { largura: number; altura: number; url: string } | null) => {
      if (!r) URL.revokeObjectURL(url);
      resolver(r);
    };
    img.onload = () => fim({ largura: img.naturalWidth, altura: img.naturalHeight, url });
    img.onerror = () => fim(null);
    img.src = url;
  });
}

export const ERRO_DE_DESENHO = "O navegador não conseguiu desenhar esse SVG. Confira o código: uma tag sem fechar ou um atributo sem aspas já impedem.";

/**
 * O arquivo a enviar, a partir do código. `nome` é o do arquivo escolhido ou arrastado (sem nome, vale o título
 * do desenho ou "desenho-<data>").
 */
export async function desenhoParaEnviar(codigo: string, nome = ""): Promise<DesenhoPronto> {
  if (codigo.length > MAX_SVG) return { ok: false, erro: "Esse desenho passa de 15 MB. Simplifique ou salve como PNG antes." };
  const p = prepararSvg(codigo);
  if (!p.ok) return p;
  const medida = await medirDesenho(p.texto);
  if (!medida) return { ok: false, erro: ERRO_DE_DESENHO };
  URL.revokeObjectURL(medida.url);
  const arquivo = new File([p.texto], nome && /\.svg$/i.test(nome) ? nome : nomeDoDesenho(p.titulo, new Date()), { type: "image/svg+xml" });
  return { ok: true, arquivo, titulo: p.titulo, ajustes: p.ajustes, largura: medida.largura, altura: medida.altura, texto: p.texto };
}
