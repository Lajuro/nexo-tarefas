// Testes de baixar páginas (3.29): lib/exportar-paginas.ts (o pedido, a ordem, os nomes, o HTML), o ZIP que o app
// escreve (lib/zip.ts, conferido pelo leitor do próprio app) e os argumentos do navegador que faz o PDF (lib/pdf.ts).
// Uso: node testes/exportar-paginas.test.mjs   (Node 22.18+ importa .ts direto)

import assert from "node:assert/strict";
import { register } from "node:module";
import zlib from "node:zlib";

register(
  "data:text/javascript," +
    encodeURIComponent(`
    export async function resolve(especificador, contexto, proximo) {
      try { return await proximo(especificador, contexto); }
      catch (e) {
        if (especificador.startsWith(".") && !/\\.[cm]?[jt]s$/.test(especificador)) return proximo(especificador + ".ts", contexto);
        throw e;
      }
    }
    export async function load(url, contexto, proximo) {
      if (url.startsWith("file:") && url.endsWith(".ts")) return proximo(url, { ...contexto, format: "module-typescript" });
      return proximo(url, contexto);
    }`),
);

const E = await import("../lib/exportar-paginas.ts");
const Z = await import("../lib/zip.ts");
const PDF = await import("../lib/pdf.ts");

let total = 0;
let falhas = 0;
async function teste(nome, fn) {
  total++;
  try {
    await fn();
    console.log("ok  ", nome);
  } catch (e) {
    falhas++;
    console.log("FALHA", nome);
    console.log("     ", String(e?.message ?? e).split("\n").join("\n      "));
  }
}

const pagina = (id, titulo, extra = {}) => ({
  id, titulo, texto: "", categoriaId: null, tags: [], paiId: null, ordem: 0,
  criadaEm: "2026-11-01T12:00:00.000Z", atualizadaEm: "2026-11-20T12:00:00.000Z", ...extra,
});

// Processos > (Acesso > Revisão de acesso), Contatos; uma arquivada dentro de Processos
const TODAS = [
  pagina("pg1", "Processos", { ordem: 0 }),
  pagina("pg2", "Acesso", { paiId: "pg1", ordem: 0 }),
  pagina("pg3", "Revisão de acesso", { paiId: "pg2", ordem: 0 }),
  pagina("pg4", "Contatos", { ordem: 1 }),
  pagina("pg5", "Antiga", { paiId: "pg1", ordem: 1, arquivadaEm: "2026-11-10T12:00:00.000Z" }),
];

// ---------- o pedido ----------

await teste("lerPedidoDeExportacao: pedido certo sai limpo, com os padrões e sem ids repetidos", () => {
  const r = E.lerPedidoDeExportacao({ ids: ["pg1", "pg2", "pg1"], formato: "pdf" });
  assert.ok("pedido" in r, JSON.stringify(r));
  assert.deepEqual(r.pedido.ids, ["pg1", "pg2"]);
  assert.equal(r.pedido.juntar, true);
  assert.equal(r.pedido.indice, true);
  assert.equal(r.pedido.detalhes, true);
  assert.deepEqual(r.pedido.diagramas, {});
  const s = E.lerPedidoDeExportacao({ ids: ["pg1"], formato: "html", juntar: false, indice: false, detalhes: false });
  assert.equal(s.pedido.juntar, false);
  assert.equal(s.pedido.indice, false);
  assert.equal(s.pedido.detalhes, false);
});

await teste("lerPedidoDeExportacao: recusa o que não é pedido, id com cara de caminho e formato desconhecido", () => {
  for (const bruto of [null, "x", [], {}, { ids: [] }, { ids: "pg1", formato: "pdf" }]) {
    assert.ok("erro" in E.lerPedidoDeExportacao(bruto), JSON.stringify(bruto));
  }
  assert.ok("erro" in E.lerPedidoDeExportacao({ ids: ["../nexo"], formato: "pdf" }));
  assert.ok("erro" in E.lerPedidoDeExportacao({ ids: ["pg1/../x"], formato: "pdf" }));
  assert.ok("erro" in E.lerPedidoDeExportacao({ ids: [42], formato: "pdf" }));
  assert.ok("erro" in E.lerPedidoDeExportacao({ ids: ["pg1"], formato: "docx" }));
  assert.ok("erro" in E.lerPedidoDeExportacao({ ids: ["pg1"], formato: "pdf", diagramas: [] }));
  const muitas = Array.from({ length: E.MAX_PAGINAS_POR_EXPORTACAO + 1 }, (_, i) => `pg${i}`);
  assert.ok("erro" in E.lerPedidoDeExportacao({ ids: muitas, formato: "pdf" }));
});

await teste("lerPedidoDeExportacao: SVG estranho fica de fora (o diagrama sai como código); soma grande demais é recusada", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect/></svg>';
  const r = E.lerPedidoDeExportacao({
    ids: ["pg1"], formato: "pdf",
    diagramas: { "flowchart TD\nA-->B": svg, "graph LR\nX": "<script>alert(1)</script>", y: 42, z: "<svg><g>sem fim" },
  });
  assert.deepEqual(Object.keys(r.pedido.diagramas), ["flowchart TD\nA-->B"]);
  const grande = `<svg>${"x".repeat(3 * 1024 * 1024)}</svg>`;
  const s = E.lerPedidoDeExportacao({ ids: ["pg1"], formato: "pdf", diagramas: { a: grande, b: grande, c: grande } });
  assert.ok("erro" in s);
});

// ---------- quais páginas, em que ordem ----------

await teste("paginasParaBaixar: ordem de leitura (mãe, depois as filhas), nível e caminho", () => {
  const l = E.paginasParaBaixar(TODAS, ["pg4", "pg3", "pg1", "pg2"]);
  assert.deepEqual(l.map((x) => x.pagina.id), ["pg1", "pg2", "pg3", "pg4"]);
  assert.deepEqual(l.map((x) => x.nivel), [0, 1, 2, 0]);
  assert.deepEqual(l.map((x) => x.maeId), [null, "pg1", "pg2", null]);
  assert.deepEqual(l[2].caminho, ["Processos", "Acesso"]);
});

await teste("paginasParaBaixar: sem a mãe no pedido, a filha fica de cima, mas o caminho continua dizendo onde ela mora", () => {
  const l = E.paginasParaBaixar(TODAS, ["pg3"]);
  assert.equal(l.length, 1);
  assert.equal(l[0].nivel, 0);
  assert.equal(l[0].maeId, null);
  assert.deepEqual(l[0].caminho, ["Processos", "Acesso"]);
  assert.equal(E.tituloDoConjunto(l), "Revisão de acesso");
});

await teste("paginasParaBaixar: arquivada só entra se foi pedida pelo id; id que não existe é ignorado", () => {
  assert.deepEqual(E.paginasParaBaixar(TODAS, ["pg1", "pg2", "pg3", "pg4", "nao-existe"]).map((x) => x.pagina.id), ["pg1", "pg2", "pg3", "pg4"]);
  assert.ok(E.paginasParaBaixar(TODAS, ["pg5"]).some((x) => x.pagina.id === "pg5"));
});

await teste("paginasParaBaixar: ciclo de mães não trava e cada página sai uma vez", () => {
  const ciclo = [pagina("a", "A", { paiId: "b" }), pagina("b", "B", { paiId: "a" })];
  const l = E.paginasParaBaixar(ciclo, ["a", "b"]);
  assert.equal(l.length, 2);
  assert.equal(new Set(l.map((x) => x.pagina.id)).size, 2);
});

await teste("tituloDoConjunto: uma página de cima dá o nome; várias, \"Páginas\"", () => {
  assert.equal(E.tituloDoConjunto(E.paginasParaBaixar(TODAS, ["pg1", "pg2", "pg3"])), "Processos");
  assert.equal(E.tituloDoConjunto(E.paginasParaBaixar(TODAS, ["pg1", "pg4"])), "Páginas");
});

// ---------- nomes de arquivo e pastas do .zip ----------

await teste("nomeDeArquivo: tira o que o Windows não aceita, nomes reservados e ponto no fim", () => {
  assert.equal(E.nomeDeArquivo('Plano: Q1/Q2 "final"?'), "Plano Q1 Q2 final");
  assert.equal(E.nomeDeArquivo("CON"), "_CON");
  assert.equal(E.nomeDeArquivo("lpt1"), "_lpt1");
  assert.equal(E.nomeDeArquivo("Notas..."), "Notas");
  assert.equal(E.nomeDeArquivo("   "), "Página");
  assert.equal(E.nomeDeArquivo("../../etc/passwd"), "etc passwd");
  assert.equal(E.nomeDeArquivo("a\u0000b\u001fc"), "a b c");
  assert.ok(E.nomeDeArquivo("x".repeat(300)).length <= 80);
  assert.equal(E.nomeDeArquivo("Revisão de acesso"), "Revisão de acesso");
});

await teste("caminhosNoZip: filhas na pasta da mãe; nomes iguais na mesma pasta ganham (2)", () => {
  const todas = [...TODAS, pagina("pg6", "Contatos", { ordem: 2 }), pagina("pg7", "contatos", { ordem: 3 })];
  const l = E.paginasParaBaixar(todas, ["pg1", "pg2", "pg3", "pg4", "pg6", "pg7"]);
  const c = E.caminhosNoZip(l, "pdf");
  assert.equal(c.get("pg1"), "Processos.pdf");
  assert.equal(c.get("pg2"), "Processos/Acesso.pdf");
  assert.equal(c.get("pg3"), "Processos/Acesso/Revisão de acesso.pdf");
  assert.equal(c.get("pg4"), "Contatos.pdf");
  assert.equal(c.get("pg6"), "Contatos (2).pdf");
  assert.equal(c.get("pg7"), "contatos (3).pdf");
});

await teste("caminhoRelativo: de um arquivo do .zip para outro, com os nomes codificados", () => {
  assert.equal(E.caminhoRelativo("Processos/Acesso.html", "Contatos.html"), "../Contatos.html");
  assert.equal(E.caminhoRelativo("Processos.html", "Processos/Acesso.html"), "Processos/Acesso.html");
  assert.equal(E.caminhoRelativo("Processos/Acesso/Revisão.html", "Processos/Acesso.html"), "../Acesso.html");
  assert.equal(E.caminhoRelativo("A.html", "B c.html"), "B%20c.html");
});

// ---------- anexos ----------

await teste("imagensDoMarkdown: só anexos da pasta de dados, sem repetir; link de fora e caminho com .. ficam de fora", () => {
  const md = [
    "![um](arquivos/2026/abc-um.png)",
    "![de novo](arquivos/2026/abc-um.png)",
    "- ![na lista](arquivos/2026/def-dois.jpg)",
    "![fora](https://exemplo.com/pixel.png)",
    "![fuga](arquivos/../nexo.json)",
  ].join("\n\n");
  assert.deepEqual(E.imagensDoMarkdown(md), ["2026/abc-um.png", "2026/def-dois.jpg"]);
  assert.equal(E.tipoDaImagem("2026/a.PNG"), "image/png");
  assert.equal(E.tipoDaImagem("2026/a.svg"), null);
});

// ---------- o HTML ----------

const montar = (ids, pedido = {}, extra = {}) =>
  E.documentosDoPedido({
    pedido: { formato: "html", juntar: true, indice: true, detalhes: true, ...pedido },
    lista: E.paginasParaBaixar(extra.todas ?? TODAS, ids),
    categorias: [{ id: "c1", nome: "AppSec", descricao: "", cor: "#000", criadaEm: "", atualizadaEm: "" }],
    imagens: extra.imagens ?? new Map(),
    diagramas: extra.diagramas ?? new Map(),
    hoje: "2026-12-02",
  });

await teste("documentoHtml: texto do usuário nunca vira marcação (título, texto, tags, link)", () => {
  const todas = [pagina("x1", '<img src=x onerror="alert(1)">', {
    texto: "Olá <script>alert(2)</script> e <b>negrito cru</b>\n\n[clique](javascript:alert(3))",
    tags: ['"><svg onload=alert(4)>'],
    categoriaId: "c1",
  })];
  const [{ html }] = montar(["x1"], {}, { todas });
  assert.ok(!/<script/i.test(html), "nenhum <script>");
  assert.ok(!/<img src=x/i.test(html), "o título não vira imagem");
  assert.ok(!/<svg onload/i.test(html), "a tag não vira svg");
  assert.ok(!/javascript:/i.test(html), "link javascript: não passa");
  assert.ok(html.includes("&lt;b&gt;negrito cru&lt;/b&gt;"), "HTML do texto aparece como texto");
  assert.ok(html.includes("Categoria: AppSec"));
});

await teste("documentoHtml: política de conteúdo sem script e sem nada de fora; estilo próprio", () => {
  const [{ html }] = montar(["pg1"]);
  assert.ok(html.startsWith("<!DOCTYPE html>"));
  assert.ok(html.includes(`<meta http-equiv="Content-Security-Policy" content="${E.POLITICA_DO_DOCUMENTO}">`));
  assert.match(E.POLITICA_DO_DOCUMENTO, /default-src 'none'/);
  assert.match(E.POLITICA_DO_DOCUMENTO, /img-src data:/);
  assert.ok(!/script-src/.test(E.POLITICA_DO_DOCUMENTO), "script não tem permissão nenhuma");
  assert.ok(!/https?:\/\//.test(E.ESTILO_DO_DOCUMENTO), "o estilo não busca nada de fora");
  assert.ok(html.includes("Baixado do Nexo em 02/12/26"));
});

await teste("documentosDoPedido: juntar dá um arquivo com capa, índice e links internos para as âncoras", () => {
  const todas = TODAS.map((p) => (p.id === "pg1" ? { ...p, texto: "Veja [os contatos](nexo:pagina/pg4) e [a tarefa](nexo:tarefa/t1).\n\n## Etapas" } : p));
  const docs = montar(["pg1", "pg2", "pg4"], {}, { todas });
  assert.equal(docs.length, 1);
  assert.equal(docs[0].arquivo, "Páginas.html");
  const { html } = docs[0];
  assert.ok(html.includes('class="capa"'), "tem capa");
  assert.ok(html.includes('href="#pg-pg4"'), "link para página baixada vira âncora");
  assert.ok(html.includes('<span class="interno">a tarefa</span>'), "link para tarefa vira só o nome");
  assert.ok(html.includes('id="pg-pg1-'), "títulos com âncora própria de cada página");
  assert.equal((html.match(/<article class="pagina"/g) ?? []).length, 3);
  const semCapa = montar(["pg1", "pg2"], { indice: false })[0].html;
  assert.ok(!semCapa.includes('class="capa"'));
});

await teste("documentosDoPedido: separado dá um arquivo por página; HTML liga os vizinhos, PDF deixa só o nome", () => {
  const todas = TODAS.map((p) => (p.id === "pg2" ? { ...p, texto: "Veja [os contatos](nexo:pagina/pg4)." } : p));
  const html = montar(["pg1", "pg2", "pg4"], { juntar: false }, { todas });
  assert.deepEqual(html.map((d) => d.arquivo), ["Processos.html", "Processos/Acesso.html", "Contatos.html"]);
  assert.ok(html[1].html.includes('href="../Contatos.html"'));
  const pdf = montar(["pg1", "pg2", "pg4"], { juntar: false, formato: "pdf" }, { todas });
  assert.ok(!pdf[1].html.includes("Contatos.html"));
  assert.ok(pdf[1].html.includes('<span class="interno">os contatos</span>'));
  assert.equal(E.nomeDoZip(E.paginasParaBaixar(TODAS, ["pg1", "pg2"])), "Processos.zip");
});

await teste("documentosDoPedido: diagrama desenhado vira imagem; sem desenho, vira o código", () => {
  const codigo = "flowchart TD\n  A --> B";
  const todas = [pagina("d1", "Fluxo", { texto: "```mermaid\n" + codigo + "\n```\n\n```mermaid\ngraph LR\n  X\n```" })];
  const dado = "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=";
  const [{ html }] = montar(["d1"], {}, { todas, diagramas: new Map([[codigo, dado]]) });
  assert.ok(html.includes(`<figure class="diagrama"><img src="${dado}"`));
  assert.ok(html.includes('class="codigo"'), "o segundo, sem desenho, sai como código");
  assert.ok(html.includes("graph LR"));
});

await teste("documentosDoPedido: imagem anexada entra embutida; a que não foi lida vira um aviso", () => {
  const todas = [pagina("i1", "Fotos", { texto: "![tela](arquivos/2026/a-tela.png)\n\n![outra](arquivos/2026/b-outra.png)" })];
  const dado = "data:image/png;base64,iVBORw0KGgo=";
  const [{ html }] = montar(["i1"], {}, { todas, imagens: new Map([["2026/a-tela.png", dado]]) });
  assert.ok(html.includes(`<img src="${dado}" alt="tela">`));
  assert.ok(html.includes('<span class="sem-imagem">[imagem: outra]</span>'));
  assert.ok(!html.includes("/api/arquivos"), "o arquivo não depende do app aberto");
});

await teste("documentosDoPedido: destaques, lista de tarefas, tabela e [TOC]", () => {
  const texto = ["[TOC]", "## Um", "> [!ATENCAO] Cuidado", "> Texto", "", "- [x] feito", "- [ ] falta", "", "| a | b |", "|---|---|", "| 1 | 2 |"].join("\n");
  const [{ html }] = montar(["t1"], {}, { todas: [pagina("t1", "Partes", { texto })] });
  assert.ok(html.includes('class="indice-da-pagina"'));
  assert.ok(html.includes("<h3"), "o ## do texto vira h3 (o h1 é o título da página)");
  assert.ok(html.includes("destaque-atencao"));
  assert.ok(html.includes('<ul class="tarefas">'));
  assert.ok(html.includes('class="feito"'));
  assert.ok(html.includes("<table>"));
});

// ---------- o ZIP que o app escreve ----------

const compactar = (b) => new Uint8Array(zlib.deflateRawSync(b));

await teste("escreverZip: o leitor do app abre o que o escritor fez (compactado ou não, com acento e pastas)", async () => {
  const cod = new TextEncoder();
  const arquivos = [
    { nome: "Processos.pdf", dados: cod.encode("%PDF-1.4 " + "a".repeat(2000)) },
    { nome: "Processos/Revisão de acesso.html", dados: cod.encode("<p>olá</p>".repeat(50)) },
    { nome: "vazio.txt", dados: new Uint8Array(0) },
  ];
  for (const opcoes of [{}, { compactar }]) {
    const zip = Z.escreverZip(arquivos, { ...opcoes, data: new Date(2026, 11, 2, 10, 30, 0) });
    assert.ok(Z.pareceZip(zip));
    const entradas = Z.lerZip(zip);
    assert.deepEqual(entradas.map((e) => e.nome), arquivos.map((a) => a.nome));
    for (const a of arquivos) {
      const e = Z.acharNoZip(entradas, a.nome);
      assert.deepEqual(await Z.extrairDoZip(zip, e), a.dados, a.nome);
    }
    if (opcoes.compactar) assert.equal(Z.acharNoZip(entradas, "Processos.pdf").metodo, 8);
  }
});

await teste("escreverZip: marca o nome como UTF-8 e grava o CRC certo", () => {
  const dados = new TextEncoder().encode("Revisão");
  const zip = Z.escreverZip([{ nome: "ação.txt", dados }]);
  const v = new DataView(zip.buffer, zip.byteOffset);
  assert.equal(v.getUint32(0, true), 0x04034b50);
  assert.equal(v.getUint16(6, true) & 0x0800, 0x0800);
  assert.equal(v.getUint32(14, true), Z.crc32(dados));
  assert.equal(Z.crc32(new TextEncoder().encode("123456789")), 0xcbf43926, "o valor de conferência do CRC-32");
});

await teste("escreverZip: recusa nome vazio, absoluto, com .. e repetido", () => {
  const d = new Uint8Array([1]);
  for (const nome of ["", "/etc/x", "a/../b", "../b", "a//b"]) assert.throws(() => Z.escreverZip([{ nome, dados: d }]), new RegExp("inválido"), nome);
  assert.throws(() => Z.escreverZip([{ nome: "A.pdf", dados: d }, { nome: "a.PDF", dados: d }]));
});

// ---------- o navegador que faz o PDF ----------

await teste("pdf: os argumentos são fixos; o conteúdo só entra como endereço do arquivo temporário", () => {
  const args = PDF.argumentosDoNavegador("/tmp/nexo-pdf-x/pagina.html", "/tmp/nexo-pdf-x/pagina.pdf", "/tmp/nexo-pdf-x/perfil", "linux");
  assert.ok(args.includes("--headless"));
  assert.ok(args.includes("--disable-extensions"));
  assert.ok(args.includes("--disable-background-networking"));
  assert.ok(args.includes("--user-data-dir=/tmp/nexo-pdf-x/perfil"), "perfil temporário, não o do usuário");
  assert.ok(args.includes("--print-to-pdf=/tmp/nexo-pdf-x/pagina.pdf"));
  assert.equal(args.at(-1), "file:///tmp/nexo-pdf-x/pagina.html");
  const comEspaco = PDF.argumentosDoNavegador("/tmp/a b/p.html", "/tmp/a b/p.pdf", "/tmp/a b/perfil", "win32");
  assert.ok(!comEspaco.includes("--no-sandbox"), "fora do Linux como administrador, a proteção do navegador continua ligada");
  assert.equal(comEspaco.at(-1), "file:///tmp/a%20b/p.html");
});

await teste("pdf: procura o Edge antes do Chrome no Windows, e NEXO_NAVEGADOR passa na frente", () => {
  const win = PDF.candidatosANavegador({ ProgramFiles: "C:\\Program Files", "ProgramFiles(x86)": "C:\\Program Files (x86)", LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local" }, "win32");
  assert.ok(win[0].endsWith("msedge.exe"));
  assert.ok(win.findIndex((c) => c.endsWith("chrome.exe")) > win.findIndex((c) => c.endsWith("msedge.exe")));
  assert.equal(PDF.candidatosANavegador({ NEXO_NAVEGADOR: "/opt/meu/chrome" }, "linux")[0], "/opt/meu/chrome");
  assert.ok(PDF.candidatosANavegador({}, "darwin").some((c) => c.includes("Microsoft Edge.app")));
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
