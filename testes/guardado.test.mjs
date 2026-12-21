// Testes do que o Assistente guarda na pasta de dados (3.44, lib/guardado.ts): o plano do dia, o
// fechamento e a revisão da semana em assistente.json, com o espelho no navegador. A regra que importa:
// na leitura vale o mais novo, e sem nada na pasta vale o que já estava no navegador (quem atualiza
// da 3.43 não perde o plano de hoje).
// Uso: node testes/guardado.test.mjs   (Node 22.18+ importa .ts direto)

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

const G = await import("../lib/guardado.ts");
const T = await import("../lib/tipos.ts");
const D = await import("../lib/dia.ts");
const I = await import("../lib/importar-dados.ts");

let passou = 0;
const teste = (nome, fn) => {
  try {
    fn();
    passou++;
  } catch (e) {
    console.error(`FALHOU: ${nome}`);
    throw e;
  }
};

const CEDO = "2026-11-18T11:00:00.000Z";
const TARDE = "2026-11-18T17:00:00.000Z";
const plano = (feitoEm, oQue = "Fechar o piloto") => ({ v: 1, data: "2026-11-18", feitoEm, resumo: "", alertas: [], itens: [{ tarefaId: "t1", oQue, porQue: "", inicio: null, fim: null }], depois: [] });
const ler = D.normalizarPlanoDoDia;
const carimbo = (p) => p.refeitoEm || p.feitoEm;

teste("comGuardado: cria o item, troca o valor, assina e não mexe nos outros", () => {
  const um = G.comGuardado([], "plano", plano(CEDO), "Devin", CEDO);
  assert.deepEqual(um.map((x) => [x.id, x.tipo, x.por, x.atualizadoEm]), [["plano", "plano", "Devin", CEDO]]);
  const dois = G.comGuardado(um, "fechamento", { v: 1 }, "", TARDE);
  assert.deepEqual(dois.map((x) => x.id), ["plano", "fechamento"]);
  assert.equal(dois[1].por, "", "sem agente, o campo vai vazio (e some na gravação)");
  const tres = G.comGuardado(dois, "plano", plano(TARDE, "Outra coisa"), "", TARDE);
  assert.equal(tres.length, 2);
  assert.equal(tres[0].valor.itens[0].oQue, "Outra coisa");
  assert.equal(tres[0].por, "", "o dono gravou por cima: a assinatura do agente sai, mesmo com a mescla do servidor");
  assert.equal("por" in T.normalizarItemDoAssistente({ ...um[0], ...tres[0] }), false);
  assert.equal(tres[1], dois[1], "o outro item é o mesmo objeto");
});

teste("comGuardado: tirar deixa o item com valor null e a data; tirar o que não existe não cria nada", () => {
  assert.deepEqual(G.comGuardado([], "plano", null, "", CEDO), []);
  const um = G.comGuardado([], "plano", plano(CEDO), "", CEDO);
  const sem = G.comGuardado(um, "plano", null, "", TARDE);
  assert.deepEqual(sem.map((x) => [x.id, x.valor, x.atualizadoEm]), [["plano", null, TARDE]]);
});

teste("guardadoDe: acha pelo tipo; lista que não é lista e item torto não quebram", () => {
  const um = G.comGuardado([], "plano", plano(CEDO), "Devin", CEDO);
  assert.deepEqual(G.guardadoDe(um, "plano"), { valor: um[0].valor, em: CEDO, por: "Devin" });
  assert.equal(G.guardadoDe(um, "revisao"), null);
  assert.equal(G.guardadoDe(undefined, "plano"), null);
  assert.equal(G.guardadoDe("texto", "plano"), null);
  assert.equal(G.guardadoDe([null, 3, { id: "plano" }], "plano")?.valor ?? null, null);
});

teste("maisNovo: sem nada na pasta vale o navegador (quem vem da 3.43 não perde o plano)", () => {
  const doNavegador = ler(plano(CEDO));
  assert.equal(G.maisNovo(null, ler, doNavegador, CEDO), doNavegador);
  assert.equal(G.maisNovo(null, ler, null, ""), null);
});

teste("maisNovo: com os dois, o navegador só ganha se for posterior; empate fica com a pasta", () => {
  const naPasta = (em, valor = plano(em, "Da pasta")) => ({ valor, em, por: "" });
  const doNavegador = ler(plano(TARDE, "Do navegador"));
  assert.equal(G.maisNovo(naPasta(CEDO), ler, doNavegador, TARDE).itens[0].oQue, "Do navegador", "gravou aqui e a pasta ainda não tem");
  assert.equal(G.maisNovo(naPasta(TARDE), ler, ler(plano(CEDO, "Do navegador")), CEDO).itens[0].oQue, "Da pasta", "o agente (ou outro PC) gravou depois");
  assert.equal(G.maisNovo(naPasta(TARDE), ler, doNavegador, TARDE).itens[0].oQue, "Da pasta", "empate");
  assert.equal(G.maisNovo(naPasta(TARDE), ler, null, "").itens[0].oQue, "Da pasta", "navegador novo: vale a pasta");
});

teste("maisNovo: o que foi tirado na pasta depois não volta do navegador", () => {
  const tirado = { valor: null, em: TARDE, por: "" };
  assert.equal(G.maisNovo(tirado, ler, ler(plano(CEDO)), CEDO), null, "reabrir o dia em outro PC vale aqui");
  assert.ok(G.maisNovo({ valor: null, em: CEDO, por: "" }, ler, ler(plano(TARDE)), TARDE), "mas o que foi feito depois de tirar vale");
});

teste("maisNovo: valor da pasta que o leitor recusa não derruba o do navegador; carimbo torto perde", () => {
  const doNavegador = ler(plano(CEDO));
  assert.equal(G.maisNovo({ valor: { qualquer: "coisa" }, em: TARDE, por: "" }, ler, doNavegador, CEDO), null, "a pasta é mais nova e não tem plano que valha: não há plano");
  assert.equal(G.maisNovo({ valor: plano(CEDO, "Da pasta"), em: CEDO, por: "" }, ler, doNavegador, "ontem").itens[0].oQue, "Da pasta", "carimbo que não é data não ganha");
  assert.equal(G.carimboValido("2026-11-18T11:00:00.000Z"), "2026-11-18T11:00:00.000Z");
  assert.equal(G.carimboValido("ontem"), "");
  assert.equal(G.carimboValido(null), "");
});

teste("normalizarItemDoAssistente: tipo em lista fechada, valor só objeto, teto e campo desconhecido preservado", () => {
  const ok = T.normalizarItemDoAssistente({ id: "plano", tipo: "plano", valor: plano(CEDO), por: " Devin ", atualizadoEm: CEDO, doFuturo: 7 });
  assert.equal(ok.id, "plano");
  assert.equal(ok.por, "Devin");
  assert.equal(ok.doFuturo, 7);
  assert.equal(T.normalizarItemDoAssistente({ id: "plano", tipo: "plano", valor: "texto", atualizadoEm: CEDO }).valor, null);
  assert.equal(T.normalizarItemDoAssistente({ id: "plano", tipo: "plano", valor: [1, 2], atualizadoEm: CEDO }).valor, null);
  assert.equal(T.normalizarItemDoAssistente({ id: "plano", tipo: "plano", valor: { x: "a".repeat(300000) }, atualizadoEm: CEDO }).valor, null, "grande demais não é guardado");
  assert.equal("por" in T.normalizarItemDoAssistente({ id: "plano", tipo: "plano", valor: null, por: "<<>>", atualizadoEm: CEDO }), false);
});

teste("a coleção entra no export e na importação", () => {
  assert.ok(I.COLECOES_IMPORTAVEIS.includes("assistente"));
});

console.log(`guardado: ${passou} testes passaram`);
