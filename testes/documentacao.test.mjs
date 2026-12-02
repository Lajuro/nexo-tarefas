// Testes da documentação para agentes: o AGENTS.md é lido inteiro a cada sessão, então tem que continuar enxuto, e o
// detalhe que foi para docs/ não pode se perder (o mapa aponta para seções que existem, e cada arquivo de teste
// está descrito em docs/estrutura.md).
// Uso: node testes/documentacao.test.mjs   (ou npm test)

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ler = (f) => readFileSync(path.join(raiz, f), "utf8");

let falhas = 0;
let total = 0;
function teste(nome, fn) {
  total++;
  try {
    fn();
    console.log("ok   " + nome);
  } catch (e) {
    falhas++;
    console.log("FALHA " + nome);
    console.log("      " + String(e.message).split("\n").join("\n      "));
  }
}

const agents = ler("AGENTS.md");
const func = ler("docs/funcionalidades.md");

/** O teto do AGENTS.md. Passou? O detalhe novo vai para o arquivo de docs/ do assunto (seção 0 do AGENTS.md). */
const TETO_DO_AGENTS = 150 * 1024;

teste("o AGENTS.md continua enxuto (o detalhe vai para docs/)", () => {
  const tamanho = statSync(path.join(raiz, "AGENTS.md")).size;
  assert.ok(tamanho <= TETO_DO_AGENTS, `o AGENTS.md tem ${Math.round(tamanho / 1024)} KB, acima de ${TETO_DO_AGENTS / 1024} KB: mova o detalhe para docs/ (seção 0)`);
});

teste("todo arquivo de docs/ citado no AGENTS.md existe, e todo arquivo de docs/ é citado", () => {
  const citados = new Set([...agents.matchAll(/`(docs\/[a-z-]+\.md)`/g)].map((m) => m[1]));
  for (const f of citados) assert.ok(existsSync(path.join(raiz, f)), `o AGENTS.md cita ${f}, que não existe`);
  for (const f of readdirSync(path.join(raiz, "docs")).filter((x) => x.endsWith(".md")))
    assert.ok(citados.has(`docs/${f}`), `docs/${f} não aparece no mapa do AGENTS.md: ninguém vai achar`);
});

teste("a lista de funcionalidades da seção 6 e as seções de docs/funcionalidades.md batem", () => {
  const ini = agents.indexOf("As seções de `docs/funcionalidades.md`");
  assert.ok(ini > 0, "a seção 6 do AGENTS.md não tem mais a lista das seções");
  const lista = agents.slice(ini, agents.indexOf("\n---\n", ini));
  const listadas = [...lista.matchAll(/“([^”]+)”/g)].map((m) => m[1]);
  const secoes = func.split("\n").filter((l) => l.startsWith("## ")).map((l) => l.slice(3)).filter((t) => t !== "Todas as telas");
  for (const t of listadas) assert.ok(secoes.includes(t), `a seção 6 lista “${t}”, que não existe em docs/funcionalidades.md`);
  for (const t of secoes) assert.ok(listadas.includes(t), `docs/funcionalidades.md tem “${t}”, que não está na lista da seção 6`);
});

teste("cada arquivo de testes/ está descrito em docs/estrutura.md", () => {
  const estrutura = ler("docs/estrutura.md");
  const faltam = readdirSync(path.join(raiz, "testes")).filter((f) => /\.(mjs|cjs|sh)$/.test(f) && !estrutura.includes(`testes/${f}`));
  assert.deepEqual(faltam, [], `descreva em docs/estrutura.md: ${faltam.join(", ")}`);
});

teste("os arquivos de docs/ dizem que são parte do AGENTS.md e não têm dado de trabalho", () => {
  for (const f of readdirSync(path.join(raiz, "docs")).filter((x) => x.endsWith(".md"))) {
    const texto = ler(`docs/${f}`);
    assert.match(texto.slice(0, 1500), /AGENTS\.md/, `docs/${f} não diz no começo que as regras gerais estão no AGENTS.md`);
    assert.match(texto.slice(0, 1500), /público/, `docs/${f} não lembra que o repositório é público`);
  }
});

teste("o CLAUDE.md carrega o AGENTS.md e aponta para docs/", () => {
  const claude = ler("CLAUDE.md");
  assert.match(claude, /^@AGENTS\.md$/m);
  assert.match(claude, /docs\//);
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
