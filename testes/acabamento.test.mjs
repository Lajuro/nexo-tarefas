// Testes do acabamento (3.42): o que se mexe ao concluir um passo, ao entrar numa tela e ao mudar um número.
// É quase tudo CSS e marcação, então o que dá para travar aqui é o combinado entre os dois lados: toda marca
// `data-enche` tem a sua regra, nada disso anima fora do movimento completo, e as listas de passos em aberto
// usam a linha que espera o visto aparecer. O que se vê na tela é conferido pelo testes/e2e.cjs.
// Uso: node testes/acabamento.test.mjs   (ou npm test)

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ler = (rel) => readFileSync(path.join(raiz, rel), "utf8");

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

function telas(dir) {
  const out = [];
  for (const e of readdirSync(path.join(raiz, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) out.push(...telas(rel));
    else if (/\.tsx?$/.test(e.name)) out.push(rel);
  }
  return out;
}

const css = ler("app/globals.css");
const ini = css.indexOf("/* ---------- Acabamento (3.42)");
const fim = css.indexOf("@utility numero-grande");
const bloco = css.slice(ini, fim);
const codigo = [...telas("app"), ...telas("components")];

teste("o bloco do acabamento existe e vem antes dos utilitários", () => {
  assert.ok(ini > 0 && fim > ini, "não achei o bloco Acabamento (3.42) no globals.css");
});

teste("toda marca data-enche usada tem regra e keyframe, e toda regra tem uso", () => {
  const usadas = new Set();
  for (const a of codigo) for (const m of ler(a).matchAll(/data-enche=(?:"([a-z]+)"|\{[^}]*?"([a-z]+)"[^}]*\})/g)) usadas.add(m[1] ?? m[2]);
  const regras = new Set([...bloco.matchAll(/\[data-enche="([a-z]+)"\]\s*\{/g)].map((m) => m[1]));
  assert.ok(usadas.size >= 4, `esperava pelo menos anel, arco, traço e barra, achei ${[...usadas].join(", ")}`);
  assert.deepEqual([...usadas].sort(), [...regras].sort(), "as marcas do código e as regras do CSS não batem");
  for (const n of regras) assert.match(bloco, new RegExp(`@keyframes nexo-enche-${n}\\b`), `falta o keyframe de ${n}`);
});

teste("encher só tem começo: o fim é sempre o valor de verdade", () => {
  // um keyframe com `to` deixaria o anel preso no valor do keyframe, e não no número
  for (const m of bloco.matchAll(/@keyframes (nexo-enche-[a-z]+|nexo-desenho)\s*\{([\s\S]*?)\n\}/g)) {
    assert.ok(/from\s*\{/.test(m[2]), `${m[1]} não tem from`);
    assert.ok(!/\bto\s*\{|100%/.test(m[2]), `${m[1]} não pode ter to`);
  }
});

teste("a onda e o encher saem no movimento sutil e com o reduzir movimento do sistema", () => {
  const sutil = bloco.match(/html\[data-movimento="sutil"\] \.onda-do-visto,\s*html\[data-movimento="sutil"\] \[data-enche\]\s*\{([^}]*)\}/);
  assert.ok(sutil && /animation:\s*none/.test(sutil[1]), "falta desligar a onda e o encher no movimento sutil");
  const reduz = bloco.slice(bloco.indexOf("@media (prefers-reduced-motion: reduce)"));
  assert.ok(reduz.length > 40, "falta a regra de prefers-reduced-motion");
  assert.match(reduz, /\.onda-do-visto,\s*\[data-enche\]\s*\{\s*animation:\s*none/);
  assert.match(reduz, /\[data-slot="desenho"\] > \*\s*\{\s*--nexo-desloca:\s*0px/);
});

teste("o desenho chega pelo deslocamento que o movimento sutil zera", () => {
  assert.match(bloco, /@keyframes nexo-desenho\s*\{[\s\S]*?translate:\s*0 var\(--nexo-desloca,/);
  assert.match(css, /html\[data-movimento="sutil"\] \*\s*\{[^}]*--nexo-desloca:\s*0px/);
});

teste("nada do acabamento fica em laço", () => {
  assert.ok(!/infinite/.test(bloco), "animação do acabamento é de uma vez só");
});

teste("nenhuma cor escrita no bloco", () => {
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(|oklch\(\s*[0-9]/.test(bloco), "cor só por token");
});

teste("a espera do passo concluído é curta", () => {
  const m = ler("lib/animacoes.ts").match(/export const ESPERA_DO_CONCLUIDO = ([0-9.]+);/);
  assert.ok(m, "não achei ESPERA_DO_CONCLUIDO");
  const s = Number(m[1]);
  assert.ok(s >= 0.2 && s <= 0.6, `a espera é de ${s} s: menos de 0,2 não dá para ver o visto, mais de 0,6 segura a lista`);
});

teste("as listas de passos em aberto usam a linha que espera", () => {
  for (const a of ["components/tarefa/Lateral.tsx", "components/hoje/FocoHoje.tsx", "components/assistente/PlanoDeHoje.tsx", "components/tarefa/Panorama.tsx"]) {
    assert.match(ler(a), /<LinhaDePasso\b/, `${a} não usa LinhaDePasso`);
  }
});

teste("o passo grava no clique: a espera é só da saída", () => {
  const comum = ler("components/comum.tsx");
  const item = comum.slice(comum.indexOf("export function ItemPasso("), comum.indexOf("export function LinhaDePasso("));
  const alternar = item.match(/const alternar = \(v: boolean\) => \{([\s\S]*?)\n  \};/);
  assert.ok(alternar, "não achei o alternar do ItemPasso");
  assert.match(alternar[1], /aoAlternar\(v\);/, "o clique tem que chamar aoAlternar na hora");
  assert.ok(!/setTimeout|await/.test(alternar[1]), "nada de adiar a gravação para a animação caber");
  const linha = comum.slice(comum.indexOf("export function LinhaDePasso("));
  assert.match(linha, /delay: concluiu \? ESPERA_DO_CONCLUIDO : 0/, "só a saída de quem acabou de ser concluído espera");
});

teste("a onda é só da caixa de concluir", () => {
  const c = ler("components/ui/controles.tsx");
  assert.match(c, /conclui = redondo/);
  assert.match(c, /if \(conclui && v === true\) setOndas/);
  assert.match(c, /data-slot="onda-do-visto" aria-hidden/);
});

teste("o salto do número só acontece com o movimento completo e nunca na primeira vez", () => {
  const comum = ler("components/comum.tsx");
  const salto = comum.slice(comum.indexOf("export function useSaltoAoMudar"), comum.indexOf("export function NumeroAnimado"));
  assert.match(salto, /antes === null \|\| antes === valor \|\| !ref\.current \|\| !movimentoCompleto\(\)/);
  const mov = ler("lib/animacoes.ts");
  assert.match(mov, /dataset\.movimento \?\? "completo"\) !== "completo"/);
  assert.match(mov, /prefers-reduced-motion: reduce/);
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
if (falhas) process.exit(1);
