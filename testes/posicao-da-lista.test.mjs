// Testes de onde uma lista presa a um campo abre (lib/posicao-da-lista.ts, usada por components/ui/flutuante.tsx):
// embaixo quando cabe, em cima quando embaixo não cabe e em cima há mais espaço, a altura nunca passa da janela e a
// lista nunca some, mesmo com o campo colado na borda.
// Uso: node testes/posicao-da-lista.test.mjs   (Node 22.18+ importa .ts direto)

import assert from "node:assert/strict";

const { posicaoDaLista, MARGEM_DA_LISTA } = await import("../lib/posicao-da-lista.ts");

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

const JANELA = { largura: 1366, altura: 768 };
const campo = (top, altura = 32, left = 400) => ({ top, bottom: top + altura, left });
const lista = (altura, extra = {}) => ({ altura, largura: 300, alturaMaxima: 208, distancia: 4, ...extra });

/** Onde a lista fica, em coordenadas da janela, para conferir que está inteira dentro dela. */
function caixa(p, alturaDaLista) {
  const h = Math.min(alturaDaLista, p.alturaMaxima);
  const topo = p.topo != null ? p.topo : JANELA.altura - p.base - h;
  return { topo, fim: topo + h };
}

teste("com espaço embaixo, abre embaixo, colada no campo", () => {
  const p = posicaoDaLista(campo(100), JANELA, lista(200));
  assert.equal(p.paraCima, false);
  assert.equal(p.topo, 136);
  assert.equal(p.base, null);
  assert.equal(p.alturaMaxima, 208);
});

teste("campo no pé da janela (o rodapé de um formulário): abre em cima, inteira", () => {
  const p = posicaoDaLista(campo(690), JANELA, lista(208));
  assert.equal(p.paraCima, true);
  assert.equal(p.topo, null);
  assert.equal(p.base, 768 - 690 + 4);
  const c = caixa(p, 208);
  assert.ok(c.topo >= MARGEM_DA_LISTA && c.fim <= 690, JSON.stringify(c));
});

teste("lista curta que cabe embaixo, mesmo perto do pé, continua embaixo", () => {
  const p = posicaoDaLista(campo(600), JANELA, lista(90));
  assert.equal(p.paraCima, false);
  assert.ok(caixa(p, 90).fim <= 768 - MARGEM_DA_LISTA);
});

teste("pouco espaço nos dois lados: vai para o lado maior e encolhe até caber", () => {
  const baixa = { largura: 1366, altura: 300 };
  const p = posicaoDaLista(campo(120), baixa, lista(400, { alturaMaxima: 320 }));
  assert.equal(p.paraCima, false); // 300 - 152 - 12 = 136 embaixo contra 108 em cima
  assert.equal(p.alturaMaxima, 300 - 152 - 4 - MARGEM_DA_LISTA);
  assert.ok(p.topo + p.alturaMaxima <= 300 - MARGEM_DA_LISTA);
});

teste("o teto pedido vale mesmo com a janela toda livre", () => {
  const p = posicaoDaLista(campo(10), JANELA, lista(2000, { alturaMaxima: 320 }));
  assert.equal(p.alturaMaxima, 320);
});

teste("campo colado na borda de baixo e de cima ao mesmo tempo: a lista não some", () => {
  const p = posicaoDaLista(campo(0, 760), JANELA, lista(208));
  assert.ok(p.alturaMaxima >= 96, String(p.alturaMaxima));
});

teste("perto da borda direita, a lista é empurrada para dentro", () => {
  const p = posicaoDaLista(campo(100, 32, 1300), JANELA, lista(100));
  assert.equal(p.esquerda, 1366 - 300 - MARGEM_DA_LISTA);
});

teste("campo que começa fora da tela à esquerda: a lista começa na folga", () => {
  const p = posicaoDaLista(campo(100, 32, -40), JANELA, lista(100));
  assert.equal(p.esquerda, MARGEM_DA_LISTA);
});

teste("em nenhuma altura de campo a lista passa da janela", () => {
  for (let top = 0; top <= 736; top += 8) {
    for (const altura of [40, 150, 208, 600]) {
      const p = posicaoDaLista(campo(top), JANELA, lista(altura));
      const c = caixa(p, altura);
      assert.ok(c.topo >= 0 && c.fim <= 768, `campo em ${top}, lista de ${altura}px: ${JSON.stringify(c)}`);
    }
  }
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
