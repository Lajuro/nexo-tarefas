// Testes de "esperando mais de uma pessoa" (3.32): a lista tarefa.esperas, a conciliação com tarefa.esperando
// (o campo que uma versão antiga do app lê e grava), e as ações de anotar, cobrar e receber o retorno de cada uma.
// Uso: node testes/esperas.test.mjs   (Node 22.18+ importa .ts direto)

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

const T = await import("../lib/tipos.ts");
const A = await import("../lib/acoes.ts");
const E = await import("../lib/espera.ts");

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

const p2 = (n) => String(n).padStart(2, "0");
const dia = (delta) => {
  const d = new Date();
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
};
const hoje = T.hojeISO();
const tarefa = (x) => T.normalizarTarefa({ id: "t1", titulo: "Integrar a Ferramenta X", status: "aguardando", ...x });
/** O que uma versão antiga do app grava: ela não conhece `esperas`, mas o spread guarda o campo como veio. */
const gravadoPelaAntiga = (t, esperando) => JSON.parse(JSON.stringify({ ...t, esperando }));
const ANA = { quem: "Ana Souza", oQue: "liberar o acesso", desde: "2026-11-01", cobradoEm: "2026-11-05" };
const BRUNO = { quem: "Bruno", oQue: "revisar o laudo", desde: "2026-11-10" };
const duas = () => tarefa({ esperas: [{ ...ANA, id: "esana" }, { ...BRUNO, id: "esbruno" }] });

teste("dado de antes da 3.32 (só esperando): vira uma lista com ela, com um id que não muda entre leituras", () => {
  const t = tarefa({ esperando: ANA });
  assert.equal(t.esperas.length, 1);
  assert.match(t.esperas[0].id, /^es[a-z0-9]+$/);
  assert.equal(t.esperas[0].quem, "Ana Souza");
  assert.deepEqual(t.esperando, t.esperas[0], "esperando é sempre a primeira");
  assert.equal(tarefa({ esperando: ANA }).esperas[0].id, t.esperas[0].id, "o mesmo texto dá o mesmo id");
  assert.deepEqual(T.normalizarTarefa(JSON.parse(JSON.stringify(t))), t, "ler de novo o que foi gravado não muda nada");
  const nada = tarefa({});
  assert.deepEqual(nada.esperas, []);
  assert.equal(nada.esperando, null);
});

teste("uma versão antiga mexeu na primeira: o que ela fez vale, e as outras continuam", () => {
  const t = duas();
  // cobrou a primeira (ela grava cobradoEm no esperando)
  const cobrou = T.normalizarTarefa(gravadoPelaAntiga(t, { ...t.esperando, cobradoEm: hoje }));
  assert.deepEqual(cobrou.esperas.map((e) => [e.id, e.cobradoEm]), [["esana", hoje], ["esbruno", null]]);
  // trocou de quem se espera
  const trocou = T.normalizarTarefa(gravadoPelaAntiga(t, { ...t.esperando, quem: "Carla", oQue: "o contrato", cobradoEm: null }));
  assert.deepEqual(trocou.esperas.map((e) => e.quem), ["Carla", "Bruno"]);
  assert.equal(trocou.esperas[0].id, "esana", "o spread da versão antiga guarda o id");
  // limpou a primeira (ou tirou a tarefa de aguardando): ela some, a do Bruno fica guardada
  const limpou = T.normalizarTarefa(gravadoPelaAntiga(t, null));
  assert.deepEqual(limpou.esperas.map((e) => e.quem), ["Bruno"]);
  assert.equal(limpou.esperando.quem, "Bruno");
  // anotou uma quando a lista estava vazia
  const anotou = T.normalizarTarefa(gravadoPelaAntiga(tarefa({}), { quem: "Davi", oQue: "", desde: hoje }));
  assert.deepEqual(anotou.esperas.map((e) => e.quem), ["Davi"]);
  // sem o campo esperando (um export, o exemplo): vale a lista
  const semCampo = T.normalizarTarefa({ id: "t2", titulo: "X", status: "aguardando", esperas: [BRUNO, ANA] });
  assert.deepEqual(semCampo.esperas.map((e) => e.quem), ["Bruno", "Ana Souza"]);
  assert.equal(semCampo.esperando.quem, "Bruno");
});

teste("a lista é conferida: vazia sai, id torto ou repetido ganha outro, até 20", () => {
  const t = tarefa({
    esperas: [
      { ...ANA, id: "../x" }, { quem: " ", oQue: "" }, "texto", null, { ...BRUNO, id: "dup" }, { quem: "Carla", oQue: "a chave", desde: "ontem", id: "dup" },
      ...Array.from({ length: 30 }, (_, i) => ({ quem: `P${i}`, oQue: "", desde: hoje })),
    ],
  });
  assert.equal(t.esperas.length, T.MAX_ESPERAS);
  assert.deepEqual(t.esperas.slice(0, 3).map((e) => e.quem), ["Ana Souza", "Bruno", "Carla"]);
  assert.match(t.esperas[0].id, /^es/);
  assert.equal(new Set(t.esperas.map((e) => e.id)).size, t.esperas.length, "ids sem repetir");
  assert.equal(t.esperas[2].desde, hoje, "data torta vira hoje");
  assert.ok(t.esperas.every((e) => /^[a-zA-Z0-9_-]{1,80}$/.test(e.id)));
});

teste("campo desconhecido de uma espera (gravado por versão mais nova) é guardado", () => {
  const t = tarefa({ esperas: [{ ...ANA, id: "esana", canal: "chat" }] });
  assert.equal(t.esperas[0].canal, "chat");
  assert.equal(A.comCobranca(t, "esana").esperas[0].canal, "chat");
});

teste("comListaDeEsperas: guarda desde quando e a cobrança de quem já estava; mudou o assunto, zera a cobrança", () => {
  const t = duas();
  const depois = A.comListaDeEsperas(t, [
    { id: "esana", quem: "Ana Souza", oQue: "liberar o acesso" },
    { id: "esbruno", quem: "Bruno", oQue: "revisar o laudo final" },
    { quem: "  Carla   Dias ", oQue: " o contrato " },
    { quem: "", oQue: "" },
    { quem: "carla dias", oQue: "O CONTRATO" },
  ]);
  assert.deepEqual(depois.esperas.map((e) => [e.quem, e.oQue]), [["Ana Souza", "liberar o acesso"], ["Bruno", "revisar o laudo final"], ["Carla Dias", "o contrato"]]);
  assert.equal(depois.esperas[0].cobradoEm, "2026-11-05", "a Ana não mudou: a cobrança fica");
  assert.equal(depois.esperas[1].desde, "2026-11-10", "o Bruno mudou o assunto: a data fica");
  assert.equal(depois.esperas[1].cobradoEm, null, "...mas a cobrança era de outra coisa");
  assert.equal(depois.esperas[2].desde, hoje);
  assert.match(depois.esperas[2].id, /^es/);
  assert.deepEqual(depois.esperando, depois.esperas[0]);
  // a ordem da tela vale: a primeira passa a ser a do Bruno (é ela que uma versão antiga mostra)
  const invertida = A.comListaDeEsperas(t, [{ id: "esbruno", quem: "Bruno", oQue: "revisar o laudo" }, { id: "esana", quem: "Ana Souza", oQue: "liberar o acesso" }]);
  assert.equal(invertida.esperando.quem, "Bruno");
  assert.deepEqual(A.comListaDeEsperas(t, []).esperas, []);
  assert.equal(A.comListaDeEsperas(t, []).esperando, null);
});

teste("cobrar uma espera só mexe nela, e o registro diz de quem", () => {
  const t = A.comCobranca(duas(), "esbruno");
  assert.deepEqual(t.esperas.map((e) => e.cobradoEm), ["2026-11-05", hoje]);
  assert.equal(t.registros.at(-1).titulo, "Cobrei Bruno");
  assert.equal(t.registros.at(-1).anotacoes, "Sobre: revisar o laudo");
  const sumiu = duas();
  assert.equal(A.comCobranca(sumiu, "nao-existe"), sumiu, "id que sumiu não grava nada");
  assert.equal(A.comCobranca(duas()).esperas[0].cobradoEm, hoje, "sem id, a primeira (como antes)");
});

teste("recebi o retorno: a espera sai, as outras ficam, e a linha do tempo conta quanto tempo levou", () => {
  const t = tarefa({ esperas: [{ ...ANA, id: "esana", desde: dia(-6), cobradoEm: dia(-2) }, { ...BRUNO, id: "esbruno" }] });
  const depois = A.comRetornoRecebido(t, "esana");
  assert.deepEqual(depois.esperas.map((e) => e.id), ["esbruno"]);
  assert.equal(depois.esperando.quem, "Bruno");
  assert.equal(depois.status, "aguardando", "o status não muda sozinho");
  const r = depois.registros.at(-1);
  assert.equal(r.tipo, "atividade");
  assert.equal(r.titulo, "Retorno de Ana Souza");
  assert.equal(r.anotacoes, `Sobre: liberar o acesso\nEsperado desde ${T.formatarData(dia(-6))} (6 dias), cobrado em ${T.formatarData(dia(-2))}.`);
  const ultima = A.comRetornoRecebido(depois, "esbruno");
  assert.deepEqual(ultima.esperas, []);
  assert.equal(ultima.esperando, null);
  assert.equal(A.comRetornoRecebido(t, "nao-existe"), t);
  const semNome = A.comRetornoRecebido(tarefa({ esperas: [{ quem: "", oQue: "o parecer", desde: hoje, id: "es1" }] }), "es1").registros.at(-1);
  assert.equal(semNome.titulo, "Chegou o retorno");
  assert.equal(semNome.anotacoes, `Sobre: o parecer\nEsperado desde ${T.formatarData(hoje)}.`);
});

teste("sair de aguardando limpa todas e escreve no marco de quem se esperava, uma por linha", () => {
  const t = duas();
  const depois = A.aplicarStatus(t, "em_andamento", t);
  assert.deepEqual(depois.esperas, []);
  assert.equal(depois.esperando, null);
  assert.equal(depois.registros.at(-1).anotacoes, "Estava esperando:\n- Ana Souza: liberar o acesso (desde 01/11, cobrado em 05/11)\n- Bruno: revisar o laudo (desde 10/11)");
  // entrar em aguardando guarda a lista como está
  assert.equal(A.aplicarStatus({ ...duas(), status: "em_andamento" }, "aguardando").esperas.length, 2);
});

teste("dias: a espera mais antiga sem retorno manda, e só em aguardando", () => {
  const t = tarefa({ esperas: [{ quem: "Ana", oQue: "", desde: dia(-10), cobradoEm: dia(-2), id: "a" }, { quem: "Bruno", oQue: "", desde: dia(-5), id: "b" }] });
  assert.equal(E.diasDaEspera(t.esperas[0]), 2);
  assert.equal(E.esperaMaisAntiga(t).quem, "Bruno");
  assert.equal(E.diasEsperando(t), 5);
  assert.equal(E.diasEsperando({ ...t, status: "em_andamento" }), null);
  assert.equal(E.esperaMaisAntiga({ ...t, status: "bloqueada" }), null);
});

teste("textos: nomes sem repetir, resumo de todas e a mensagem de cobrança de cada uma", () => {
  const t = tarefa({ esperas: [{ ...ANA, id: "a" }, { ...BRUNO, id: "b" }, { quem: "Ana Souza", oQue: "o crachá", desde: hoje, id: "c" }, { quem: "Carla", oQue: "", desde: hoje, id: "d" }] });
  assert.equal(E.nomesEsperados(t.esperas), "Ana Souza, Bruno e Carla");
  assert.equal(E.nomesEsperados(t.esperas.slice(0, 2)), "Ana Souza e Bruno");
  assert.equal(E.nomesEsperados([]), "");
  assert.equal(E.resumoEspera(t), "Ana Souza: liberar o acesso; Bruno: revisar o laudo; Ana Souza: o crachá; Carla");
  const m = E.mensagemCobranca(t, t.esperas[1]);
  assert.ok(m.startsWith("Oi, Bruno!") && m.includes("revisar o laudo") && !m.includes("já falamos"), m);
  assert.ok(E.mensagemCobranca(t).startsWith("Oi, Ana!"), "sem espera, a primeira");
  assert.equal(E.notaDasEsperas([]), "");
});

teste("juntar tarefas: as duas esperando, as esperas da outra vêm junto (sem repetir); senão, ficam no marco", () => {
  const destino = duas();
  const origem = T.normalizarTarefa({ id: "t9", titulo: "Outra", status: "aguardando", esperas: [{ ...BRUNO, id: "esbruno" }, { quem: "Carla", oQue: "a chave", desde: "2026-11-20", id: "escarla" }] });
  const junta = A.comTarefaJuntada(destino, origem);
  assert.deepEqual(junta.esperas.map((e) => e.quem), ["Ana Souza", "Bruno", "Carla"]);
  assert.equal(junta.esperas[2].desde, "2026-11-20", "a data da outra vem junto");
  assert.ok(!junta.registros.at(-1).anotacoes.includes("Estava esperando"));
  const parada = A.comTarefaJuntada({ ...destino, status: "em_andamento" }, origem);
  assert.equal(parada.esperas.length, 2, "a daqui não está esperando: nada entra na lista");
  assert.ok(parada.registros.at(-1).anotacoes.includes("Estava esperando:\n- Bruno: revisar o laudo"), parada.registros.at(-1).anotacoes);
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
