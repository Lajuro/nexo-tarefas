// Testes dos diagramas Mermaid (3.29): lib/mermaid.ts. Que linguagem conta como diagrama, onde estão os diagramas
// de um texto, que SVG é aceito para virar imagem, o tamanho natural do desenho e as mensagens de erro.
// O desenho em si é do Mermaid, no navegador: quem confere é o testes/e2e.cjs.
// Uso: node testes/mermaid.test.mjs   (Node 22.18+ importa .ts direto)

import assert from "node:assert/strict";
import { register } from "node:module";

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

const M = await import("../lib/mermaid.ts");
const R = await import("../lib/texto-rico.ts");

let total = 0;
let falhas = 0;
function teste(nome, fn) {
  total++;
  try {
    fn();
    console.log("ok  ", nome);
  } catch (e) {
    falhas++;
    console.log("FALHA", nome);
    console.log("     ", String(e?.message ?? e).split("\n").join("\n      "));
  }
}

teste("ehMermaid: mermaid e mmd, sem diferença de maiúsculas e espaços; o resto não", () => {
  for (const l of ["mermaid", "Mermaid", " MERMAID ", "mmd"]) assert.ok(M.ehMermaid(l), l);
  for (const l of ["", null, undefined, "js", "mermaid-js", "graph"]) assert.ok(!M.ehMermaid(l), String(l));
});

teste("diagramasDoMarkdown: acha os blocos na ordem, sem repetir, também dentro de lista, citação e destaque", () => {
  const md = [
    "Texto",
    "```mermaid\nflowchart TD\n  A --> B\n```",
    "```js\nconst x = 1;\n```",
    "- item\n\n  ```mermaid\n  sequenceDiagram\n    A->>B: oi\n  ```",
    "> ```mmd\n> graph LR\n>   X --> Y\n> ```",
    "> [!NOTA] Fluxo\n> ```mermaid\n> pie\n>   \"a\": 1\n> ```",
    "```mermaid\nflowchart TD\n  A --> B\n```",
  ].join("\n\n");
  const d = M.diagramasDoMarkdown(md);
  assert.equal(d[0], "flowchart TD\n  A --> B");
  assert.ok(d.some((c) => c.startsWith("sequenceDiagram")), "dentro da lista");
  assert.ok(d.some((c) => c.startsWith("graph LR")), "dentro da citação");
  assert.ok(d.some((c) => c.startsWith("pie")), "dentro do destaque");
  assert.equal(d.length, 4, "o repetido conta uma vez");
  assert.deepEqual(M.diagramasDoMarkdown(""), []);
  assert.deepEqual(M.diagramasDoMarkdown(null), []);
});

teste("o leitor de Markdown guarda o código do diagrama como bloco de código (versão antiga mostra o código)", () => {
  const [b] = R.analisarMarkdown("```mermaid\nflowchart TD\n  A --> B\n```");
  assert.equal(b.t, "codigo");
  assert.equal(b.lang, "mermaid");
  assert.equal(b.v, "flowchart TD\n  A --> B");
});

teste("svgAceitavel: só um SVG inteiro, dentro do teto", () => {
  assert.ok(M.svgAceitavel('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g/></svg>'));
  assert.ok(M.svgAceitavel('<?xml version="1.0"?>\n<svg><g/></svg>\n'));
  for (const s of [null, 42, "", "<html><svg></svg></html>", "<svg><g/>", "texto <svg></svg>", "<svgx></svgx>"]) assert.ok(!M.svgAceitavel(s), String(s));
  assert.ok(!M.svgAceitavel(`<svg>${"x".repeat(M.MAX_SVG_DO_DIAGRAMA)}</svg>`), "grande demais");
});

teste("svgComTamanho: largura e altura do viewBox no lugar do 100% e do max-width do Mermaid", () => {
  const svg = '<svg id="m1" width="100%" xmlns="http://www.w3.org/2000/svg" style="max-width: 316.5px;" viewBox="-8 -8 316.5 174.2"><g/></svg>';
  const r = M.svgComTamanho(svg);
  assert.match(r, /^<svg width="317" height="174" /);
  assert.ok(!r.includes('width="100%"'));
  assert.ok(!r.includes("max-width"));
  assert.ok(r.includes('viewBox="-8 -8 316.5 174.2"'), "o viewBox fica");
  assert.ok(r.endsWith("<g/></svg>"), "o resto não muda");
  assert.equal(M.svgComTamanho("<svg><g/></svg>"), "<svg><g/></svg>", "sem viewBox, fica como está");
  assert.equal(M.svgComTamanho("não é svg"), "não é svg");
});

teste("imagemDoSvg e base64DoTexto: endereço de imagem em base64, com acento", () => {
  const svg = "<svg><text>Revisão</text></svg>";
  const b64 = M.base64DoTexto(svg);
  assert.equal(Buffer.from(b64, "base64").toString("utf8"), svg);
  assert.equal(M.imagemDoSvg(svg, M.base64DoTexto), `data:image/svg+xml;base64,${b64}`);
  assert.ok(!/["'<>]/.test(M.imagemDoSvg(svg, M.base64DoTexto)), "o endereço não tem nada que precise escapar");
});

teste("mensagemDoErro: diz o que fazer, em português, sem o desenho de setas", () => {
  assert.match(M.mensagemDoErro(new Error("No diagram type detected matching given configuration for text: oi")), /primeira linha/);
  assert.match(M.mensagemDoErro(new Error("Parse error on line 3:\n...A-->\n-----^\nExpecting 'X'")), /linha 3/);
  const outra = M.mensagemDoErro(new Error("Error: algo deu errado\n  em algum lugar"));
  assert.equal(outra, "O diagrama não pôde ser desenhado: algo deu errado");
  assert.equal(M.mensagemDoErro(""), "O código do diagrama não pôde ser lido.");
  assert.ok(M.mensagemDoErro(new Error("x".repeat(1000))).length < 260, "mensagem curta");
});

teste("MODELOS_DE_DIAGRAMA: ids únicos e cada código começa pelo tipo do diagrama", () => {
  const ids = M.MODELOS_DE_DIAGRAMA.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const m of M.MODELOS_DE_DIAGRAMA) {
    assert.match(m.codigo.split("\n")[0], /^(flowchart|sequenceDiagram|gantt|stateDiagram-v2|mindmap)\b/, m.id);
    assert.ok(!m.codigo.includes("—"), "sem travessão");
  }
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
