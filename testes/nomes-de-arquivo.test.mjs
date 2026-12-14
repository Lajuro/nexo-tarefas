// Testes dos nomes de arquivo: o app é desenvolvido e testado no Linux e roda no Windows, que não diferencia
// maiúsculas de minúsculas. Dois arquivos que só mudam nisso são dois arquivos aqui e um nome só lá.
// Foi o que quebrou o build da 3.38 na máquina do dono: `Habito.tsx` e `habito.ts` na mesma pasta, e no
// Windows o `import "./Habito"` achava o `habito.ts` (a extensão .ts é tentada antes da .tsx).
// Uso: node testes/nomes-de-arquivo.test.mjs   (ou npm test)

import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FORA = new Set(["node_modules", ".next", ".git"]);
// o que um import sem extensão pode achar
const DE_CODIGO = [".d.ts", ".tsx", ".ts", ".jsx", ".mjs", ".cjs", ".js"];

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

/** Todos os arquivos e pastas do repositório, com o caminho a partir da raiz (barras normais). */
function listar(dir = "", saida = { arquivos: [], pastas: [] }) {
  for (const e of readdirSync(path.join(raiz, dir), { withFileTypes: true })) {
    if (FORA.has(e.name)) continue;
    const rel = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) {
      saida.pastas.push(rel);
      listar(rel, saida);
    } else saida.arquivos.push(rel);
  }
  return saida;
}

const { arquivos, pastas } = listar();

/** Os grupos com mais de um caminho para a mesma chave. */
function repetidos(caminhos, chave) {
  const grupos = new Map();
  for (const c of caminhos) {
    const k = chave(c);
    if (k === null) continue;
    grupos.set(k, [...(grupos.get(k) ?? []), c]);
  }
  return [...grupos.values()].filter((g) => g.length > 1);
}

const emLinhas = (grupos) => grupos.map((g) => "  " + g.join("  e  ")).join("\n");

teste("o repositório foi lido (há arquivos de código para conferir)", () => {
  assert.ok(arquivos.some((f) => f === "package.json"), "não achei o package.json na raiz");
  assert.ok(arquivos.filter((f) => f.startsWith("components/")).length > 100, "poucos arquivos em components/: a listagem falhou?");
});

teste("nenhum caminho se repete quando maiúsculas não contam (no Windows seriam o mesmo arquivo)", () => {
  const iguais = repetidos([...arquivos, ...pastas], (c) => c.toLowerCase());
  assert.equal(iguais.length, 0, `caminhos que no Windows são um só:\n${emLinhas(iguais)}`);
});

teste("na mesma pasta, dois arquivos de código não têm o mesmo nome sem a extensão (o import acharia o errado no Windows)", () => {
  const semExtensao = (c) => {
    const ext = DE_CODIGO.find((e) => c.endsWith(e));
    return ext ? c.slice(0, -ext.length).toLowerCase() : null;
  };
  const iguais = repetidos(arquivos, semExtensao);
  assert.equal(
    iguais.length, 0,
    `arquivos que um import sem extensão confunde no Windows (dê nomes diferentes de verdade, como Habito.tsx e useHabito.ts):\n${emLinhas(iguais)}`,
  );
});

// Arquivo com o nome de uma pasta vizinha (components/Shell.tsx e components/shell/) não entra aqui: o import
// acha o arquivo antes da pasta em qualquer sistema, e o app usa isso desde a v2 sem problema no Windows.

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
