"use client";

// Baixar páginas (3.29), a parte sem tela: desenhar os diagramas, pedir o arquivo ao servidor e salvar (HTML) ou
// abrir a janela de imprimir (PDF). Separado da janela (BaixarPaginas.tsx) para o menu da página usar sem
// importar a janela. Ver o cabeçalho de BaixarPaginas.tsx.
//
// PDF (3.30.1): é o navegador do usuário que faz, pela própria janela de imprimir ("Salvar como PDF"), com o HTML
// que o servidor montou. Até a 3.30 o servidor abria o Edge sem janela para isso, e numa máquina corporativa o
// Edge fechava sem gravar nada (e um programa que abre o navegador escondido é o que antivírus e monitoração de
// empresa vigiam). Imprimir é uma função comum do navegador: não tem o que barrar.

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

/** O que dizer antes de a janela de imprimir abrir. */
export const DICA_DO_PDF = "Na janela de imprimir, em Destino, escolha Salvar como PDF.";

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
 * Imprime o HTML num quadro escondido, para o "Salvar como PDF" do navegador. O quadro é isolado (sandbox sem
 * scripts: o documento não roda nada) e o próprio HTML leva a política que não busca nada de fora. Responde quando a
 * janela de imprimir fecha (no Chrome e no Edge, `print()` só volta nessa hora; nos outros, pelo `afterprint`).
 *
 * A janela de imprimir sugere o nome do PDF a partir do título: por isso o título da tela vira o nome do arquivo
 * enquanto ela está aberta (o do quadro também, por garantia), e volta ao que era no fim.
 */
export function imprimirHtml(html: string, nome: string): Promise<void> {
  return new Promise((resolver, falhar) => {
    const quadro = document.createElement("iframe");
    quadro.setAttribute("sandbox", "allow-same-origin allow-modals");
    quadro.setAttribute("aria-hidden", "true");
    quadro.dataset.slot = "quadro-de-impressao";
    quadro.tabIndex = -1;
    quadro.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    const tituloDaTela = document.title;
    let acabou = false;
    const terminar = () => {
      if (acabou) return;
      acabou = true;
      document.title = tituloDaTela;
      setTimeout(() => quadro.remove(), 1000);
      resolver();
    };
    quadro.onload = () => {
      const janela = quadro.contentWindow;
      if (!janela) {
        quadro.remove();
        falhar(new Error("Não consegui abrir a janela de imprimir. Tente de novo ou baixe em HTML."));
        return;
      }
      // só a página montada: o "carregou" da página em branco inicial (se o navegador mandar um) não conta
      if (janela.location.href !== "about:srcdoc") return;
      janela.addEventListener("afterprint", terminar, { once: true });
      document.title = nome;
      if (janela.document) janela.document.title = nome;
      const inicio = performance.now();
      try {
        janela.focus();
        janela.print();
      } catch {
        document.title = tituloDaTela;
        quadro.remove();
        falhar(new Error("O navegador não deixou abrir a janela de imprimir. Tente de novo ou baixe em HTML."));
        return;
      }
      if (acabou) return;
      // print() demorou a voltar: esperou a janela fechar, mesmo sem o aviso do fim
      if (performance.now() - inicio > 300) terminar();
      // navegador em que print() volta na hora: espera o aviso do fim, e libera em 10 minutos se ele não vier
      else setTimeout(terminar, 10 * 60_000);
    };
    // o conteúdo antes de pôr o quadro na tela: um quadro vazio ganha o "carregou" na hora (a página em branco), e a
    // janela de imprimir abriria sem nada
    quadro.srcdoc = html;
    document.body.appendChild(quadro);
  });
}

/** Baixar (HTML) ou abrir a janela de imprimir (PDF). Devolve o que aconteceu, para o aviso. Lança erro com a mensagem para a tela. */
export async function baixarPaginas(pedido: PedidoDeBaixar, paginas: Pagina[]): Promise<{ como: "baixou" | "imprimiu"; nome: string }> {
  const umSo = pedido.juntar || pedido.ids.length === 1;
  if (pedido.formato === "pdf" && !umSo) throw new Error("O PDF sai um por vez, pela janela de imprimir. Junte num arquivo só ou salve uma página de cada vez.");
  const escolhidas = paginas.filter((p) => pedido.ids.includes(p.id));
  const diagramas = await desenhosDasPaginas(escolhidas);
  const r = await fetch("/api/exportar/paginas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...pedido, diagramas }),
  });
  if (!r.ok) {
    const j = (await r.json().catch(() => null)) as { erro?: string } | null;
    throw new Error(j?.erro || "Não consegui preparar o arquivo.");
  }
  const nome = nomeDaResposta(r, umSo ? `Páginas.${pedido.formato}` : "Páginas.zip");
  if (pedido.formato === "pdf") {
    await imprimirHtml(await r.text(), nome.replace(/\.pdf$/i, ""));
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
      toast(pedido.formato === "pdf" ? `Preparando o PDF. ${DICA_DO_PDF}` : "Preparando o HTML...", "info");
      try {
        const r = await baixarPaginas(pedido, paginas);
        if (r.como === "baixou") toast(`Baixado: ${r.nome}`, "ok");
        return true;
      } catch (e) {
        toast((e as Error).message, "erro");
        return false;
      }
    },
    [dados?.paginas?.items, toast],
  );
}
