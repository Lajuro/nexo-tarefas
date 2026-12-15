// Testes dos desenhos das telas vazias (3.41, components/ui/desenhos.tsx). Os desenhos são SVG no código e as
// cores moram em classes `d-*` do app/globals.css: um desenho com classe que não existe sai sem cor (preto ou
// invisível), e um `desenho="..."` com nome errado quebra o build. Aqui isso aparece antes, no npm test.
// Uso: node testes/desenhos.test.mjs   (ou npm test)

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

const codigo = ler("components/ui/desenhos.tsx");
const css = ler("app/globals.css");
const inicio = codigo.indexOf("const DESENHOS_ = {");
const fim = codigo.indexOf("} satisfies Record<string, ReactNode>;");
const corpo = codigo.slice(inicio, fim);
const nomes = [...corpo.matchAll(/^ {2}(\w+): \(/gm)].map((m) => m[1]);

/** Arquivos .tsx de uma pasta, com o caminho a partir da raiz. */
function telas(dir, saida = []) {
  for (const e of readdirSync(path.join(raiz, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) telas(rel, saida);
    else if (e.name.endsWith(".tsx")) saida.push(rel);
  }
  return saida;
}

teste("o arquivo tem os doze desenhos, sem nome repetido", () => {
  assert.ok(inicio > 0 && fim > inicio, "não achei o objeto DESENHOS_ em components/ui/desenhos.tsx");
  assert.ok(nomes.length >= 12, `esperava ao menos 12 desenhos, achei ${nomes.length}: ${nomes.join(", ")}`);
  assert.equal(new Set(nomes).size, nomes.length, "há desenho com nome repetido");
});

teste("toda classe d-* usada num desenho está definida no globals.css", () => {
  const usadas = new Set([...codigo.matchAll(/\bd-[a-z-]+\b/g)].map((m) => m[0]));
  assert.ok(usadas.size >= 8, "esperava várias classes d-* nos desenhos");
  const faltam = [...usadas].filter((c) => !css.includes(`[data-slot="desenho"] .${c} {`));
  assert.deepEqual(faltam, [], `classes usadas nos desenhos e não definidas no globals.css: ${faltam.join(", ")}`);
});

teste("nenhuma cor escrita no desenho: as cores vêm das classes, que vêm dos tokens", () => {
  for (const proibido of [/#[0-9a-fA-F]{3,8}\b/, /\brgba?\(/, /\bhsla?\(/, /\boklch\(/, /\bfill="(?!none)/, /\bstroke="(?!none)/]) {
    const m = corpo.match(proibido);
    assert.equal(m, null, `cor escrita no desenho (${m && m[0]}): use uma classe d-* do globals.css`);
  }
  // e as classes, no CSS, só usam tokens
  const bloco = css.slice(css.indexOf('[data-slot="desenho"] {'), css.indexOf("@utility numero-grande"));
  assert.ok(bloco.length > 500, "não achei o bloco dos desenhos no globals.css");
  assert.equal(bloco.match(/#[0-9a-fA-F]{3,8}\b|\boklch\(\d|\brgba?\(/), null, "o bloco dos desenhos no globals.css tem cor fixa: use os tokens");
});

teste("o desenho é enfeite: aria-hidden e data-slot para os testes de tela", () => {
  assert.match(codigo, /aria-hidden/);
  assert.match(codigo, /data-slot="desenho"/);
  assert.match(codigo, /data-desenho=\{nome\}/);
});

teste('todo desenho="..." escrito numa tela existe', () => {
  const errados = [];
  let usos = 0;
  for (const arq of [...telas("app"), ...telas("components")]) {
    const texto = ler(arq);
    for (const m of texto.matchAll(/<(?:Vazio|Desenho)\b[^>]*?\b(?:desenho|nome)=(?:"(\w+)"|\{([^}]+)\})/g)) {
      const citados = m[1] ? [m[1]] : [...m[2].matchAll(/"(\w+)"/g)].map((x) => x[1]);
      for (const n of citados) {
        usos++;
        if (!nomes.includes(n)) errados.push(`${arq}: ${n}`);
      }
    }
  }
  assert.ok(usos >= 20, `esperava os desenhos em uso em pelo menos 20 lugares, achei ${usos}`);
  assert.deepEqual(errados, [], `desenho que não existe:\n${errados.join("\n")}`);
});

teste("nenhum desenho ficou sem uso", () => {
  const tudo = [...telas("app"), ...telas("components")].filter((a) => a !== "components/ui/desenhos.tsx").map(ler).join("\n");
  const semUso = nomes.filter((n) => !new RegExp(`desenho=(?:"${n}"|\\{[^}]*"${n}")`).test(tudo));
  assert.deepEqual(semUso, [], `desenhos sem nenhuma tela usando: ${semUso.join(", ")}`);
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
if (falhas) process.exit(1);
