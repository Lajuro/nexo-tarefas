// Baixar páginas em HTML ou PDF (3.29). O pedido é pequeno (ids, opções e os SVGs dos diagramas, que só o
// navegador sabe desenhar), então a rota fica atrás do proxy como as outras. Só lê a pasta de dados.
// PDF (desde a 3.30.1): a rota devolve o HTML pronto para imprimir, e quem faz o PDF é o navegador do usuário, na
// janela de imprimir ("Salvar como PDF"). Até a 3.30 o servidor abria o Edge ou o Chrome sem janela para imprimir,
// e numa máquina corporativa isso foi barrado (o Edge fechava sem gravar). Ver docs/decisoes.md e
// docs/seguranca.md, 3.30.1.

import zlib from "node:zlib";
import { NextResponse } from "next/server";
import { lerImagensParaBaixar, lerPaginasParaBaixar } from "@/lib/armazenamento";
import {
  documentosDoPedido, imagensDoMarkdown, lerPedidoDeExportacao, nomeDoZip, paginasParaBaixar, tipoDaImagem,
} from "@/lib/exportar-paginas";
import { imagemDoSvg } from "@/lib/mermaid";
import { tratar } from "@/lib/resposta";
import { hojeISO } from "@/lib/tipos";
import { escreverZip } from "@/lib/zip";

export const dynamic = "force-dynamic";

const TIPOS = { html: "text/html; charset=utf-8", zip: "application/zip" } as const;

function resposta(corpo: Uint8Array | string, nome: string, tipo: keyof typeof TIPOS) {
  // o nome vai em ASCII (para qualquer programa) e em UTF-8 (para os acentos)
  const ascii = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const dados = typeof corpo === "string" ? new TextEncoder().encode(corpo) : corpo;
  return new Response(dados as BodyInit, {
    headers: {
      "Content-Type": TIPOS[tipo],
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nome)}`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const POST = (req: Request) =>
  tratar(async () => {
    let bruto: unknown;
    try {
      bruto = await req.json();
    } catch {
      return NextResponse.json({ erro: "Pedido inválido." }, { status: 400 });
    }
    const lido = lerPedidoDeExportacao(bruto);
    if ("erro" in lido) return NextResponse.json({ erro: lido.erro }, { status: 400 });
    const { pedido } = lido;
    // o PDF sai pela janela de imprimir, um por vez: a tela pede cada página separada numa chamada própria
    if (pedido.formato === "pdf" && !pedido.juntar && pedido.ids.length > 1) {
      return NextResponse.json({ erro: "O PDF sai um por vez, pela janela de imprimir: peça uma página ou junte num arquivo só." }, { status: 400 });
    }

    const { paginas, categorias } = await lerPaginasParaBaixar();
    const lista = paginasParaBaixar(paginas, pedido.ids);
    if (!lista.length) return NextResponse.json({ erro: "As páginas escolhidas não existem mais." }, { status: 404 });

    const rels = [...new Set(lista.flatMap((x) => imagensDoMarkdown(x.pagina.texto)))];
    const imagens = await lerImagensParaBaixar(rels, tipoDaImagem);
    const diagramas = new Map(
      Object.entries(pedido.diagramas).map(([codigo, svg]) => [codigo, imagemDoSvg(svg, (t) => Buffer.from(t, "utf8").toString("base64"))]),
    );
    const docs = documentosDoPedido({ pedido, lista, categorias, imagens, diagramas, hoje: hojeISO() });

    // um arquivo, ou o .zip com um por página (só em HTML: o PDF chega aqui sempre como um documento só). No PDF,
    // o nome do arquivo já vem com .pdf: a tela o põe no título, que é o que a janela de imprimir sugere ao salvar
    if (docs.length === 1) return resposta(docs[0].html, docs[0].arquivo, "html");
    const zip = escreverZip(docs.map((d) => ({ nome: d.arquivo, dados: new TextEncoder().encode(d.html) })), { compactar: (b) => zlib.deflateRawSync(b) });
    return resposta(zip, nomeDoZip(lista), "zip");
  });
