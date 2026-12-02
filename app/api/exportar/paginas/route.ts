// Baixar páginas em HTML ou PDF (3.29). O pedido é pequeno (ids, opções e os SVGs dos diagramas, que só o
// navegador sabe desenhar), então a rota fica atrás do proxy como as outras. Só lê a pasta de dados: o PDF é
// feito numa pasta temporária do sistema (lib/pdf.ts). Ver docs/seguranca.md, 3.29.

import zlib from "node:zlib";
import { NextResponse } from "next/server";
import { lerImagensParaBaixar, lerPaginasParaBaixar } from "@/lib/armazenamento";
import {
  documentosDoPedido, imagensDoMarkdown, lerPedidoDeExportacao, nomeDoZip, paginasParaBaixar, tipoDaImagem,
} from "@/lib/exportar-paginas";
import { imagemDoSvg } from "@/lib/mermaid";
import { acharNavegador, htmlParaPdf } from "@/lib/pdf";
import { tratar } from "@/lib/resposta";
import { hojeISO } from "@/lib/tipos";
import { escreverZip } from "@/lib/zip";

export const dynamic = "force-dynamic";

/** `?verificar=pdf`: diz se este computador tem com que fazer o PDF (Edge ou Chrome). */
export const GET = (req: Request) =>
  tratar(async () => {
    const url = new URL(req.url);
    if (url.searchParams.get("verificar") !== "pdf") return NextResponse.json({ erro: "Pedido inválido." }, { status: 400 });
    return { pdf: acharNavegador() !== null };
  });

const TIPOS = { pdf: "application/pdf", html: "text/html; charset=utf-8", zip: "application/zip" } as const;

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
    if (pedido.formato === "pdf" && !acharNavegador()) {
      return NextResponse.json(
        { erro: "Não achei o Edge nem o Chrome neste computador para fazer o PDF. Baixe em HTML ou use Imprimir.", semNavegador: true },
        { status: 422 },
      );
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

    if (pedido.formato === "html") {
      if (docs.length === 1) return resposta(docs[0].html, docs[0].arquivo, "html");
      const zip = escreverZip(docs.map((d) => ({ nome: d.arquivo, dados: new TextEncoder().encode(d.html) })), { compactar: (b) => zlib.deflateRawSync(b) });
      return resposta(zip, nomeDoZip(lista), "zip");
    }

    const pdfs = await Promise.all(docs.map(async (d) => ({ nome: d.arquivo, dados: new Uint8Array(await htmlParaPdf(d.html)) })));
    if (pdfs.length === 1) return resposta(pdfs[0].dados, pdfs[0].nome, "pdf");
    return resposta(escreverZip(pdfs, { compactar: (b) => zlib.deflateRawSync(b) }), nomeDoZip(lista), "zip");
  });
