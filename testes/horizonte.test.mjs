// Testes do horizonte do dia (lib/horizonte.ts, 4.0): o céu de cada hora, o pedaço do dia que o fio mostra
// e o desenho da crista. Uso: node testes/horizonte.test.mjs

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

const H = await import("../lib/horizonte.ts");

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

const bloco = (inicio, fim) => ({ inicio, fim });

teste("céu: cada minuto do dia tem um período, na ordem, e a noite volta à madrugada", () => {
  const ordem = [];
  for (let m = 0; m < 1440; m++) {
    const p = H.periodoDoCeu(m);
    if (ordem.at(-1) !== p) ordem.push(p);
  }
  assert.deepEqual(ordem, ["madrugada", "alvorada", "manha", "tarde", "entardecer", "noite"]);
});

teste("céu: letra clara no escuro sempre; no claro, só de noite e antes de o sol nascer", () => {
  for (const p of ["madrugada", "alvorada", "manha", "tarde", "entardecer", "noite"]) assert.equal(H.ceuPedeLetraClara(p, true), true, p);
  assert.deepEqual(["madrugada", "alvorada", "manha", "tarde", "entardecer", "noite"].map((p) => H.ceuPedeLetraClara(p, false)), [true, true, false, false, false, true]);
});

teste("astro: sol de dia, lua de noite, sempre entre o morro e o ponto mais alto", () => {
  for (let m = 0; m < 1440; m++) {
    const { altura } = H.astroNoCeu(m);
    assert.ok(altura >= 0 && altura <= 1, `${m}: ${altura}`);
  }
  assert.equal(H.astroNoCeu(12 * 60).astro, "sol");
  assert.ok(H.astroNoCeu(12 * 60).altura > 0.99);
  assert.equal(H.astroNoCeu(23 * 60).astro, "lua");
  assert.equal(H.astroNoCeu(2 * 60).astro, "lua");
});

teste("janela: das 7 às 19 sem rotina, esticada em horas cheias pela rotina", () => {
  assert.deepEqual(H.janelaDoDia([], 600), { inicio: 420, fim: 1140 });
  assert.deepEqual(H.janelaDoDia([bloco("06:30", "08:00"), bloco("18:00", "20:15")], 600), { inicio: 360, fim: 1260 });
  assert.deepEqual(H.janelaDoDia([], 600, [null, undefined, -5, 9999, 21 * 60]), { inicio: 420, fim: 1260 });
});

teste("janela: a hora de agora estica até duas horas; mais que isso fica presa na ponta", () => {
  assert.deepEqual(H.janelaDoDia([], 5 * 60 + 10), { inicio: 300, fim: 1140 });
  assert.deepEqual(H.janelaDoDia([], 20 * 60 + 15), { inicio: 420, fim: 1260 });
  const j = H.janelaDoDia([], 3 * 60);
  assert.deepEqual(j, { inicio: 420, fim: 1140 });
  assert.equal(H.posicaoNoFio(3 * 60, j), 0);
  assert.equal(H.posicaoNoFio(23 * 60, j), 1);
  assert.equal(H.posicaoNoFio(13 * 60, j), 0.5);
  assert.ok(H.janelaDoDia([bloco("22:00", "23:59")], 1439).fim <= 1440);
});

teste("régua: menos horas quando a largura aperta, e nada sem largura", () => {
  const j = { inicio: 420, fim: 1140 };
  assert.equal(H.horasDaRegua(j, 1100).length, 13);
  assert.equal(H.horasDaRegua(j, 500).length, 7);
  assert.deepEqual(H.horasDaRegua(j, 0), []);
  assert.deepEqual(H.horasDaRegua({ inicio: 420, fim: 420 }, 900), []);
  for (const l of [200, 400, 700, 1500]) {
    const h = H.horasDaRegua(j, l);
    assert.ok(h.every((m) => m >= j.inicio && m <= j.fim && m % 60 === 0), String(l));
  }
});

teste("crista: o caminho começa e acaba onde pediram, e só tem números", () => {
  const c = { base: 60, ondas: [{ altura: 8, voltas: 1.2, fase: 0.1 }, { altura: 3, voltas: 3, fase: 0.4 }] };
  for (let x = 0; x <= 1000; x += 50) assert.ok(Math.abs(H.alturaDaCrista(c, x, 1000) - 60) <= 11);
  const d = H.caminhoDaCrista(c, 1000, 100, 300);
  assert.ok(d.startsWith("M100 ") && /L300 [\d.]+$/.test(d), d);
  assert.match(H.caminhoDoMorro(c, 1000, 120), /^[ML\d. Z-]+$/);
  // largura ainda não medida: nada de NaN no desenho
  assert.ok(!/NaN|Infinity/.test(H.caminhoDoMorro(c, 0, 120)));
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
