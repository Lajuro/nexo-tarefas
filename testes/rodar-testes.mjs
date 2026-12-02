// Roda todos os testes de unidade (testes/*.test.mjs) e diz quais falharam: é o `npm test`.
//
//   npm test                    todos
//   npm test -- tags links      só os arquivos cujo nome tem "tags" ou "links"
//
// Cada arquivo roda no seu próprio processo, como quando é rodado à mão (eles carregam o TypeScript com o
// carregador de testes/ e terminam com process.exit). Rodam alguns ao mesmo tempo: são funções puras, sem
// servidor e sem pasta de dados. Os testes que precisam do app rodando continuam à parte: testes/api.sh,
// testes/e2e.cjs, testes/auditoria.cjs, testes/carga.mjs e testes/copia.test.sh (ver o AGENTS.md, seção 3).

import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const pasta = path.dirname(fileURLToPath(import.meta.url));
const filtros = process.argv.slice(2).filter((a) => !a.startsWith("-"));
const arquivos = readdirSync(pasta)
  .filter((f) => f.endsWith(".test.mjs"))
  .filter((f) => !filtros.length || filtros.some((x) => f.includes(x)))
  .sort();

if (!arquivos.length) {
  console.error(filtros.length ? `Nenhum arquivo de teste com ${filtros.map((f) => `"${f}"`).join(" ou ")} no nome.` : "Nenhum arquivo de teste em testes/.");
  process.exit(1);
}

const AO_MESMO_TEMPO = Math.max(1, Math.min(4, availableParallelism()));
const cor = process.stdout.isTTY && !process.env.NO_COLOR;
const verde = (t) => (cor ? `\x1b[32m${t}\x1b[0m` : t);
const vermelho = (t) => (cor ? `\x1b[31m${t}\x1b[0m` : t);

/** Roda um arquivo e devolve o que ele disse. A última linha é o placar ("N de M testes passaram" ou "N/M"). */
function rodar(arquivo) {
  return new Promise((resolver) => {
    const inicio = Date.now();
    const filho = spawn(process.execPath, [path.join(pasta, arquivo)], { cwd: path.dirname(pasta), env: { ...process.env, NO_COLOR: "1" } });
    let saida = "";
    filho.stdout.on("data", (d) => (saida += d));
    filho.stderr.on("data", (d) => (saida += d));
    filho.on("close", (codigo) => {
      const linhas = saida.trim().split("\n");
      const placar = [...linhas].reverse().find((l) => /\d+\s*(de|\/)\s*\d+/.test(l)) ?? "";
      resolver({ arquivo, codigo, saida, placar: placar.trim(), ms: Date.now() - inicio });
    });
  });
}

const resultados = [];
let proximo = 0;
async function trabalhador() {
  while (proximo < arquivos.length) {
    const r = await rodar(arquivos[proximo++]);
    resultados.push(r);
    const nome = r.arquivo.replace(/\.test\.mjs$/, "");
    if (r.codigo === 0) console.log(`${verde("ok")}     ${nome.padEnd(16)} ${r.placar}`);
    else console.log(`${vermelho("FALHOU")} ${nome.padEnd(16)} ${r.placar || `saiu com ${r.codigo}`}`);
  }
}

const inicio = Date.now();
await Promise.all(Array.from({ length: AO_MESMO_TEMPO }, trabalhador));
const falharam = resultados.filter((r) => r.codigo !== 0).sort((a, b) => a.arquivo.localeCompare(b.arquivo));

for (const r of falharam) {
  // só o que interessa: as linhas de falha e o que vem logo depois delas (a explicação do assert)
  const linhas = r.saida.split("\n");
  const trechos = [];
  linhas.forEach((l, i) => {
    if (/^(FALHA|FALHOU|not ok|✗)|Error|AssertionError/.test(l.trim())) trechos.push(...linhas.slice(i, i + 8));
  });
  console.log(`\n--- ${r.arquivo} ---\n${(trechos.length ? trechos : linhas.slice(-25)).join("\n").trim()}`);
}

const s = ((Date.now() - inicio) / 1000).toFixed(1).replace(".", ",");
console.log(
  `\n${arquivos.length - falharam.length} de ${arquivos.length} arquivos de teste passaram em ${s} s.` +
    (falharam.length ? ` Falharam: ${falharam.map((r) => r.arquivo).join(", ")}.` : ""),
);
process.exit(falharam.length ? 1 : 0);
