// Testes do teto do Copilot (3.28): lib/copilot.ts. Um prompt que cabe vai inteiro; um que passa vai em partes
// numeradas, cada uma dentro do teto, e juntas elas trazem o prompt inteiro, na ordem.
// Uso: node testes/copilot.test.mjs   (Node 22.18+ importa .ts direto)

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

const C = await import("../lib/copilot.ts");

let falhas = 0;
let total = 0;
function teste(nome, fn) {
  total++;
  try {
    fn();
    console.log("ok   " + nome);
  } catch (e) {
    falhas++;
    console.log("FALHA " + nome + "\n      " + String(e.message).split("\n").join("\n      "));
  }
}

const so = (t) => t.replace(/\s+/g, " ").trim();
const linhas = (n, tam = 70) => Array.from({ length: n }, (_, i) => `${String(i).padStart(4, "0")} ${"palavra ".repeat(Math.ceil(tam / 8)).slice(0, tam)}`).join("\n");

teste("o teto é lido de uma lista fechada: valor estranho vale o padrão", () => {
  for (const l of C.LIMITES_DO_COPILOT) assert.equal(C.normalizarLimite(l), l);
  for (const v of [undefined, null, "10000", 12345, -1, NaN, {}, "constructor"]) assert.equal(C.normalizarLimite(v), C.LIMITE_PADRAO);
  assert.equal(C.nomeDoLimite(0), "Sem limite");
  assert.equal(C.nomeDoLimite(10000), "10.000 caracteres");
});

teste("prompt que cabe vai inteiro, sem aviso nenhum", () => {
  const p = "Resuma a reunião.\n\n" + linhas(20);
  assert.deepEqual(C.partesDoPrompt(p, 10000), [p]);
  assert.deepEqual(C.partesDoPrompt(p, p.length), [p]);
  assert.deepEqual(C.partesDoPrompt(linhas(3000), 0), [linhas(3000)], "sem teto não divide");
});

teste("prompt grande vai em partes, cada uma dentro do teto, e juntas trazem tudo na ordem", () => {
  for (const limite of [4000, 8000, 10000, 16000, 32000]) {
    const p = "INSTRUÇÕES: responda no formato pedido.\n\n" + linhas(1800);
    const partes = C.partesDoPrompt(p, limite);
    assert.ok(partes.length > 1, `devia dividir com ${limite}`);
    for (const x of partes) assert.ok(x.length <= limite, `parte com ${x.length} caracteres passa de ${limite}`);
    assert.equal(so(partes.map(C.corpoDaParte).join("\n")), so(p), `perdeu texto com ${limite}`);
  }
});

teste("cada parte diz qual é; só a última pede a resposta", () => {
  const partes = C.partesDoPrompt(linhas(600), 8000);
  const n = partes.length;
  assert.ok(n >= 3);
  assert.match(partes[0], new RegExp(`em ${n} partes`));
  assert.match(partes[0], /Não responda ainda/);
  assert.match(partes[1], new RegExp(`^Parte 2 de ${n}`));
  assert.match(partes[n - 1], new RegExp(`^Parte ${n} de ${n} \\(a última\\)`));
  assert.match(partes[n - 1], /faça o que o pedido da parte 1 diz/);
  for (const x of partes.slice(0, -1)) assert.doesNotMatch(x, /faça o que o pedido/);
});

teste("linha gigante (sem quebra) também é cortada dentro do teto, de preferência num espaço", () => {
  const p = "palavra ".repeat(3000);
  const partes = C.partesDoPrompt(p, 4000);
  for (const x of partes) assert.ok(x.length <= 4000);
  assert.equal(so(partes.map(C.corpoDaParte).join(" ")), so(p));
  for (const x of partes.slice(0, -1)) assert.match(C.corpoDaParte(x), /palavra$/, "cortou no meio de uma palavra");
  const semEspaco = "x".repeat(9000);
  const duras = C.partesDoPrompt(semEspaco, 4000);
  for (const x of duras) assert.ok(x.length <= 4000);
  assert.equal(duras.map(C.corpoDaParte).join(""), semEspaco);
});

teste("parte de transcrição: o texto mais o resto do prompt cabe no teto; sem teto, uma parte grande", () => {
  for (const limite of [4000, 8000, 10000, 16000, 32000]) {
    const resto = 2500;
    const t = C.tamanhoDaParte(limite, resto);
    assert.ok(t >= 1500, `parte pequena demais com ${limite}`);
    if (limite - resto > 1500) assert.ok(t + resto <= limite, `a parte não cabe com ${limite}`);
  }
  assert.equal(C.tamanhoDaParte(0, 3000), 40000);
  // contexto maior que o teto: fica no mínimo útil (e o prompt da parte é dividido depois)
  assert.equal(C.tamanhoDaParte(4000, 9000), 1500);
  assert.equal(C.tamanhoDaParte(10000, -50), 9800);
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
