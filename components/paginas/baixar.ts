"use client";

// Baixar páginas (3.29), a parte sem tela: desenhar os diagramas, pedir o arquivo ao servidor e salvar (ou
// imprimir, sem Edge e sem Chrome). Separado da janela (BaixarPaginas.tsx) para o menu da página usar sem
// importar a janela. Ver o cabeçalho de BaixarPaginas.tsx.

import { useCallback } from "react";
import { desenharDiagrama } from "@/components/mermaid";
import { useNexo } from "@/components/Provider";
import { MAX_BYTES_DOS_DIAGRAMAS, type FormatoDeExportacao } from "@/lib/exportar-paginas";
import { diagramasDoMarkdown } from "@/lib/mermaid";
import type { Pagina } from "@/lib/tipos";

export interface PedidoDeBaixar {
  ids: string[];
  formato: FormatoDeExportacao;
  juntar: boolean;
  indice: boolean;
  detalhes: boolean;
}

/** Abre a janela com estas páginas marcadas (nenhuma = a escolher). */
export const pedirBaixarPaginas = (ids: string[] = []) => window.dispatchEvent(new CustomEvent("nexo:baixar-paginas", { detail: ids }));

let temNavegador: Promise<boolean> | null = null;
/** Este computador tem Edge ou Chrome para o servidor fazer o PDF? Pergunta uma vez por aba. */
export function podeFazerPdf(): Promise<boolean> {
  temNavegador ??= fetch("/api/exportar/paginas?verificar=pdf")
    .then((r) => (r.ok ? r.json() : { pdf: false }))
    .then((j: { pdf?: boolean }) => j.pdf === true)
    .catch(() => false);
  return temNavegador;
}

/** Os diagramas das páginas, desenhados no tema claro (é papel), até o teto do pedido. */
async function desenhosDasPaginas(paginas: Pagina[]): Promise<Record<string, string>> {
  const codigos = [...new Set(paginas.flatMap((p) => diagramasDoMarkdown(p.texto)))];
  const out: Record<string, string> = {};
  let soma = 0;
  for (const c of codigos) {
    const d = await desenharDiagrama(c, "claro");
    if (!d.ok || soma + d.svg.length > MAX_BYTES_DOS_DIAGRAMAS) continue; // esse sai como código
    soma += d.svg.length;
    out[c] = d.svg;
  }
  return out;
}

function nomeDaResposta(r: Response, padrao: string) {
  const cd = r.headers.get("Content-Disposition") || "";
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(cd)?.[1];
  if (utf8) {
    try {
      return decodeURIComponent(utf8);
    } catch {}
  }
  return /filename="([^"]+)"/i.exec(cd)?.[1] ?? padrao;
}

export function salvarArquivo(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Imprime o HTML baixado num quadro escondido, para o "Salvar como PDF" do navegador. O quadro é isolado
 * (sandbox sem scripts: o documento não roda nada) e o próprio HTML leva a política que não busca nada de fora.
 */
function imprimirHtml(html: string) {
  const quadro = document.createElement("iframe");
  quadro.setAttribute("sandbox", "allow-same-origin allow-modals");
  quadro.setAttribute("aria-hidden", "true");
  quadro.tabIndex = -1;
  quadro.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  quadro.srcdoc = html;
  quadro.onload = () => {
    const janela = quadro.contentWindow;
    if (!janela) return;
    const tirar = () => setTimeout(() => quadro.remove(), 1000);
    janela.addEventListener("afterprint", tirar, { once: true });
    setTimeout(() => quadro.remove(), 10 * 60_000); // se o navegador não avisar o fim
    janela.focus();
    janela.print();
  };
  document.body.appendChild(quadro);
}

/** Baixar (ou imprimir, sem Edge e sem Chrome). Devolve o que aconteceu, para o aviso. Lança erro com a mensagem para a tela. */
export async function baixarPaginas(pedido: PedidoDeBaixar, paginas: Pagina[]): Promise<{ como: "baixou" | "imprimiu"; nome: string }> {
  const escolhidas = paginas.filter((p) => pedido.ids.includes(p.id));
  const diagramas = await desenhosDasPaginas(escolhidas);
  const umSo = pedido.juntar || pedido.ids.length === 1;
  let formato = pedido.formato;
  let imprimir = false;
  if (formato === "pdf" && !(await podeFazerPdf())) {
    if (!umSo) throw new Error("Para um PDF por página, o app precisa do Edge ou do Chrome neste computador. Junte num arquivo só (abre a janela de imprimir) ou baixe em HTML.");
    formato = "html";
    imprimir = true;
  }
  const r = await fetch("/api/exportar/paginas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...pedido, formato, diagramas }),
  });
  if (!r.ok) {
    const j = (await r.json().catch(() => null)) as { erro?: string } | null;
    throw new Error(j?.erro || "Não consegui preparar o arquivo.");
  }
  const nome = nomeDaResposta(r, umSo ? `Páginas.${formato}` : "Páginas.zip");
  if (imprimir) {
    imprimirHtml(await r.text());
    return { como: "imprimiu", nome };
  }
  salvarArquivo(await r.blob(), nome);
  return { como: "baixou", nome };
}

/** Baixar de um menu: uma página (ou as de um pedido pronto), com aviso de começo e de fim. */
export function useBaixarPaginas() {
  const { dados, toast } = useNexo();
  return useCallback(
    async (pedido: PedidoDeBaixar) => {
      const paginas = dados?.paginas?.items ?? [];
      toast(pedido.formato === "pdf" ? "Preparando o PDF..." : "Preparando o HTML...", "info");
      try {
        const r = await baixarPaginas(pedido, paginas);
        toast(r.como === "imprimiu" ? "Na janela de imprimir, escolha Salvar como PDF." : `Baixado: ${r.nome}`, r.como === "imprimiu" ? "info" : "ok");
        return true;
      } catch (e) {
        toast((e as Error).message, "erro");
        return false;
      }
    },
    [dados?.paginas?.items, toast],
  );
}
