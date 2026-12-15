// Testes de cn() (lib/utils.ts) com as sombras de cartão da 3.39: `elevado` e `elevado-alto` são do grupo de
// sombra do tailwind-merge, então um `shadow-*` que venha depois tira a sombra do cartão (e o contrário).
// Sem isso, "cartão apagado" (`bg-card/50 shadow-none`) continuaria flutuando conforme a ordem do CSS.
// Uso: node testes/classes.test.mjs   (Node 22.18+ importa .ts direto)

import assert from "node:assert/strict";
import { cn } from "../lib/utils.ts";

let total = 0;
let falhas = 0;
function teste(nome, fn) {
  total++;
  try {
    fn();
    console.log(`ok   ${nome}`);
  } catch (e) {
    falhas++;
    console.log(`FALHOU ${nome}\n     ${e.message}`);
  }
}

teste("shadow-none depois de elevado tira a sombra do cartão", () => {
  assert.equal(cn("rounded-xl border bg-card elevado", "shadow-none"), "rounded-xl border bg-card shadow-none");
});

teste("a última sombra vale, nos dois sentidos", () => {
  assert.equal(cn("shadow-xs", "elevado"), "elevado");
  assert.equal(cn("elevado", "shadow-lg"), "shadow-lg");
  assert.equal(cn("elevado", "elevado-alto"), "elevado-alto");
});

teste("variante não briga com a sombra de base (hover:elevado-alto fica junto de elevado)", () => {
  assert.equal(cn("elevado", "hover:elevado-alto"), "elevado hover:elevado-alto");
});

teste("anel de seleção fica junto da sombra do cartão", () => {
  assert.equal(cn("elevado", true && "ring-2 ring-primary/15"), "elevado ring-2 ring-primary/15");
});

teste("o resto da mescla continua como antes", () => {
  assert.equal(cn("px-2 py-1", "px-4"), "py-1 px-4");
  assert.equal(cn("text-sm", false && "hidden", "text-xs"), "text-xs");
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
