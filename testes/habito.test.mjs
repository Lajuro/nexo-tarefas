// Testes do hábito (3.38): as marcas de "planejou" e "fechou" no dia da jornada, as sequências, a faixa dos
// últimos dias, o indicador "em dia" (lib/dia.ts) e as conquistas que saem daí (lib/jogo.ts).
// Uso: node testes/habito.test.mjs   (Node 22.18+ importa .ts direto)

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

const H = await import("../lib/habito.ts");
const D = await import("../lib/dia.ts");
const T = await import("../lib/tipos.ts");
const J = await import("../lib/jornada.ts");
const Le = await import("../lib/lembretes.ts");
const Jogo = await import("../lib/jogo.ts");
const Ac = await import("../lib/acoes.ts");

let total = 0;
let falhas = 0;
function teste(nome, fn) {
  total++;
  try {
    fn();
    console.log("ok  ", nome);
  } catch (e) {
    falhas++;
    console.log("FALHA", nome);
    console.log("     ", String(e?.message ?? e).split("\n").join("\n      "));
  }
}

// 07/12/2026 é uma segunda-feira; 12 e 13 são o fim de semana
const C = (data, h = "12:00") => `${data}T${h}:00.000Z`;
const marcado = (data, { p = true, f = true, ...resto } = {}) => ({ id: data, data, ...(p ? { planejouEm: C(data, "08:10") } : {}), ...(f ? { fechouEm: C(data, "17:40") } : {}), ...resto });
const jornada = (...dias) => J.lerJornada({ rev: 1, items: dias });

teste("normalizar: as marcas só existem com carimbo de verdade, e dia antigo continua com a forma de sempre", () => {
  const antigo = T.normalizarDiaDaJornada({ id: "2026-12-07" });
  assert.ok(!("planejouEm" in antigo) && !("fechouEm" in antigo), "dia sem marca não ganha campo");
  const d = T.normalizarDiaDaJornada({ id: "2026-12-07", planejouEm: C("2026-12-07"), fechouEm: C("2026-12-07", "18:00"), campoDoFuturo: 3 });
  assert.equal(d.planejouEm, C("2026-12-07"));
  assert.equal(d.fechouEm, C("2026-12-07", "18:00"));
  assert.equal(d.campoDoFuturo, 3, "campo desconhecido continua preservado");
  for (const torto of ["ontem", 5, true, null, { a: 1 }, "x".repeat(60), "<script>"]) {
    const x = T.normalizarDiaDaJornada({ id: "2026-12-07", planejouEm: torto, fechouEm: torto });
    assert.ok(!("planejouEm" in x) && !("fechouEm" in x), String(torto));
  }
});

teste("comDiaMarcado: planejar guarda a primeira vez, fechar guarda a última, e as duas são independentes", () => {
  const d0 = J.diaVazio("2026-12-07");
  const p = H.comDiaMarcado(d0, "planejou", C("2026-12-07", "08:00"));
  assert.equal(p.planejouEm, C("2026-12-07", "08:00"));
  assert.equal(H.comDiaMarcado(p, "planejou", C("2026-12-07", "11:00")), p, "replanejar não muda a hora em que o dia começou");
  const f = H.comDiaMarcado(p, "fechou", C("2026-12-07", "17:00"));
  assert.equal(f.planejouEm, p.planejouEm);
  assert.equal(H.comDiaMarcado(f, "fechou", C("2026-12-07", "18:30")).fechouEm, C("2026-12-07", "18:30"), "fechar de novo vale o mais recente");
  assert.deepEqual(H.marcasDoDia(f), { planejou: true, fechou: true });
  assert.deepEqual(H.marcasDoDia(undefined), { planejou: false, fechou: false });
  // gravado pela coleção, cria o dia sem mexer nos blocos nem no ponto
  const itens = J.comDia([], "2026-12-07", (d) => H.comDiaMarcado(d, "fechou", C("2026-12-07")));
  assert.equal(itens.length, 1);
  assert.equal(itens[0].planejado, false, "a marca do hábito não é o plano de blocos da rotina");
});

teste("sequência: fim de semana não quebra, hoje sem marca não quebra, dia de trabalho sem marca quebra", () => {
  const j = jornada(marcado("2026-12-08"), marcado("2026-12-09"), marcado("2026-12-10"), marcado("2026-12-11"));
  // segunda 14, ainda sem nada: a sequência de terça a sexta continua valendo
  assert.deepEqual(H.sequenciaDoHabito(j, "2026-12-14", "inteiro"), { atual: 4, melhor: 4 });
  // terça 15 sem a segunda: quebrou
  assert.deepEqual(H.sequenciaDoHabito(j, "2026-12-15", "inteiro"), { atual: 0, melhor: 4 });
  // a segunda 07 não foi marcada: a sequência começa na terça
  assert.equal(H.sequenciaDoHabito(j, "2026-12-11", "planejou").atual, 4);
  // sábado trabalhado e marcado conta, sem ser obrigatório
  const comSabado = jornada(marcado("2026-12-11"), marcado("2026-12-12"), marcado("2026-12-14"));
  assert.equal(H.sequenciaDoHabito(comSabado, "2026-12-14", "inteiro").atual, 3);
});

teste("sequência: planejados, fechados e inteiros são contas separadas; folga não quebra", () => {
  const j = jornada(marcado("2026-12-07"), marcado("2026-12-08", { f: false }), { id: "2026-12-09", data: "2026-12-09", folga: true }, marcado("2026-12-10"), marcado("2026-12-11", { p: false }));
  // na sexta, o dia ainda não acabou: a falta da marca de hoje não quebra o que vinha
  assert.equal(H.sequenciaDoHabito(j, "2026-12-11", "planejou").atual, 3, "segunda, terça e quinta: a folga de quarta não quebra");
  // na segunda seguinte, a sexta sem planejar já quebrou
  assert.deepEqual(H.sequenciaDoHabito(j, "2026-12-14", "planejou"), { atual: 0, melhor: 3 });
  assert.equal(H.sequenciaDoHabito(j, "2026-12-14", "fechou").atual, 2, "quinta e sexta: a terça sem fechar quebrou");
  assert.deepEqual(H.sequenciaDoHabito(j, "2026-12-14", "inteiro"), { atual: 0, melhor: 1 });
  assert.equal(H.diaDeTrabalho(j, "2026-12-09"), false);
  assert.equal(H.diaDeTrabalho(j, "2026-12-12"), false);
  assert.equal(H.diaDeTrabalho(j, "2026-12-10"), true);
  // jornada vazia: nada para contar, e nada quebra
  assert.deepEqual(H.sequenciaDoHabito(jornada(), "2026-12-11", "inteiro"), { atual: 0, melhor: 0 });
});

teste("os dias de trabalho da jornada do usuário valem: quem trabalha de terça a sábado não é cobrado na segunda", () => {
  const j = jornada({ id: "config", tipo: "config", diasDeTrabalho: [2, 3, 4, 5, 6] }, marcado("2026-12-11"), marcado("2026-12-12"), marcado("2026-12-15"));
  assert.equal(H.sequenciaDoHabito(j, "2026-12-15", "inteiro").atual, 3, "domingo e segunda não são dias de trabalho");
});

teste("ritmoDosDias: os últimos dias de trabalho até hoje, do mais antigo para hoje, com as marcas de cada um", () => {
  const j = jornada(marcado("2026-12-10"), marcado("2026-12-11", { f: false }), marcado("2026-12-13", { p: false }));
  const dias = H.ritmoDosDias(j, "2026-12-14", 5);
  assert.deepEqual(dias.map((d) => d.data), ["2026-12-09", "2026-12-10", "2026-12-11", "2026-12-13", "2026-12-14"], "o sábado sem marca fica de fora; o domingo marcado entra");
  assert.deepEqual(dias.map((d) => [d.planejou, d.fechou]), [[false, false], [true, true], [true, false], [false, true], [false, false]]);
  assert.equal(dias.at(-1).hoje, true);
  assert.equal(dias[3].deTrabalho, false);
  assert.equal(H.ritmoDosDias(j, "2026-12-14").length, 10);
});

teste("mapaDoHabito: colunas de semana e linhas de dia da semana, com o futuro marcado e o fim de semana só quando teve marca", () => {
  const j = jornada(marcado("2026-12-10"), marcado("2026-12-11", { f: false }), marcado("2026-12-13", { p: false }));
  const m = H.mapaDoHabito(j, "2026-12-15", 3);
  assert.deepEqual(m.semanas.map((s) => s.inicio), ["2026-11-30", "2026-12-07", "2026-12-14"], "cada coluna começa numa segunda; a última é a semana de hoje");
  assert.deepEqual(m.linhas, [1, 2, 3, 4, 5, 0], "segunda a sexta e o domingo que teve marca, no fim");
  const atual = m.semanas[2].dias;
  assert.deepEqual(atual.map((d) => d.data), ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-20"]);
  assert.deepEqual(atual.map((d) => d.futuro), [false, false, true, true, true, true]);
  assert.equal(atual[1].hoje, true);
  assert.deepEqual(m.semanas[1].dias.map((d) => [d.planejou, d.fechou]), [[false, false], [false, false], [false, false], [true, true], [true, false], [false, true]]);
  // a conta começa no primeiro dia marcado (quinta, 10/12): quinta e sexta, o domingo marcado, e segunda e terça desta semana
  assert.deepEqual({ deTrabalho: m.deTrabalho, planejou: m.planejou, fechou: m.fechou, inteiros: m.inteiros }, { deTrabalho: 5, planejou: 2, fechou: 2, inteiros: 1 });
  assert.deepEqual(m.semanas[1].dias.map((d) => d.antes), [true, true, true, false, false, false], "antes do primeiro dia marcado, o dia não é falha");
  assert.ok(m.semanas[0].dias.every((d) => d.antes) && m.semanas[2].dias.every((d) => !d.antes));
  // o primeiro dia marcado vale mesmo fora do mapa: com uma marca antiga, nada do mapa é "antes"
  const antigo = H.mapaDoHabito(jornada(marcado("2026-06-01")), "2026-12-15", 2);
  assert.ok(antigo.semanas.every((s) => s.dias.every((d) => !d.antes)));
  assert.equal(antigo.deTrabalho, 7, "a semana passada inteira, e segunda e terça desta");
  assert.deepEqual(H.habitoDosDias(j, "2026-12-15").mapa.semanas.length, H.SEMANAS_DO_MAPA);

  const vazio = H.mapaDoHabito(jornada(), "2026-12-15");
  assert.deepEqual(vazio.linhas, [1, 2, 3, 4, 5], "sem marca no fim de semana, só os dias de trabalho");
  assert.equal(vazio.semanas.length, 10);
  assert.ok(vazio.deTrabalho === 0 && vazio.semanas.every((s) => s.dias.every((d) => d.antes)), "sem nenhum dia marcado, o mapa inteiro é de antes");
  assert.ok(vazio.semanas.every((s) => s.dias.length === 5));
  assert.ok(H.mapaDoHabito(jornada(), "2026-12-12", 2).linhas.includes(6), "hoje é sábado: a linha de hoje existe mesmo sem marca");
  // quem trabalha de terça a sábado não tem linha de segunda
  assert.deepEqual(H.mapaDoHabito(jornada({ id: "config", tipo: "config", diasDeTrabalho: [2, 3, 4, 5, 6] }), "2026-12-15").linhas, [2, 3, 4, 5, 6]);
  // número torto de semanas não quebra
  assert.equal(H.mapaDoHabito(jornada(), "2026-12-15", 999).semanas.length, 26);
  assert.equal(H.mapaDoHabito(jornada(), "2026-12-15", -3).semanas.length, 1);
  assert.equal(H.mapaDoHabito(jornada(), "2026-12-15", Number.NaN).semanas.length, 10);
});

teste("contarNoPeriodo e habitoDosDias: os números da semana e o resumo que a tela mostra", () => {
  const j = jornada(marcado("2026-12-07"), marcado("2026-12-08"), marcado("2026-12-09", { f: false }), marcado("2026-12-10"));
  assert.deepEqual(H.contarNoPeriodo(j, "2026-12-07", "2026-12-13"), { deTrabalho: 5, planejou: 4, fechou: 3 });
  assert.deepEqual(H.contarNoPeriodo(j, "ontem", "2026-12-13"), { deTrabalho: 0, planejou: 0, fechou: 0 });
  const h = H.habitoDosDias(j, "2026-12-10");
  assert.deepEqual(h.naSemana, { deTrabalho: 4, planejou: 4, fechou: 3 }, "de segunda até hoje");
  assert.equal(h.planejou.atual, 4);
  assert.equal(h.fechou.atual, 1);
  assert.equal(h.inteiro.melhor, 2);
  assert.equal(h.comecou, true);
  assert.equal(H.habitoDosDias(jornada(), "2026-12-10").comecou, false);
});

// ---------- em dia ----------

const dia = (delta) => { const d = new Date(); d.setDate(d.getDate() + delta); return d.toLocaleDateString("sv-SE"); };
const meioDia = (delta) => { const d = new Date(); d.setDate(d.getDate() + delta); d.setHours(12, 0, 0, 0); return d.toISOString(); };
const HOJE = dia(0);
const parada = (id, x = {}) => T.normalizarTarefa({
  id, titulo: `Tarefa ${id}`, status: "em_andamento", prioridade: 5, criadaEm: meioDia(-30), atualizadaEm: meioDia(-10),
  registros: [{ id: `r-${id}`, tipo: "nota", data: dia(-10), titulo: "Começo", criadoEm: meioDia(-10), proximosPassos: [{ id: `p-${id}`, texto: "Seguir com a entrega", feito: false }] }], ...x,
});
const recente = (id, x = {}) => parada(id, { atualizadaEm: meioDia(-1), registros: [{ id: `r-${id}`, tipo: "nota", data: dia(-1), titulo: "Ontem", criadoEm: meioDia(-1), proximosPassos: [{ id: `p-${id}`, texto: "Seguir com a entrega", feito: false }] }], ...x });

teste("emDia: está em dia a tarefa aberta que o app não tem por que perguntar; é a conta de oQueConferir vista do outro lado", () => {
  const tarefas = [parada("a"), parada("b"), recente("c"), recente("d", { status: "concluida" })];
  const lembretes = Le.gerarLembretes(tarefas);
  const e = D.emDia(tarefas, lembretes, HOJE);
  assert.equal(e.abertas, 3, "a concluída não conta");
  assert.equal(e.paraAtualizar, D.oQueConferir(tarefas, lembretes, HOJE).length);
  assert.equal(e.paraAtualizar, 2);
  assert.equal(e.emDia, 1);
  assert.ok(Math.abs(e.parte - 1 / 3) < 1e-9);
  assert.equal(e.olhadasHoje, 0);
});

teste("emDia: \"Nada mudou\" e um registro de hoje sobem o número na hora; sem tarefa aberta, tudo em dia", () => {
  const conferida = Ac.comConferida(parada("a"), HOJE);
  const comRegistro = parada("b", { registros: [{ id: "r-b", tipo: "nota", data: HOJE, titulo: "Hoje", criadoEm: meioDia(0), proximosPassos: [{ id: "p-b", texto: "Seguir com a entrega", feito: false }] }] });
  const tarefas = [conferida, comRegistro, parada("c")];
  const e = D.emDia(tarefas, Le.gerarLembretes(tarefas), HOJE);
  assert.equal(e.emDia, 2);
  assert.equal(e.paraAtualizar, 1);
  assert.equal(e.olhadasHoje, 2);
  assert.deepEqual(D.emDia([], [], HOJE), { abertas: 0, emDia: 0, paraAtualizar: 0, parte: 1, olhadasHoje: 0 });
  const todas = [recente("x"), recente("y")];
  assert.equal(D.emDia(todas, Le.gerarLembretes(todas), HOJE).parte, 1);
});

// ---------- conquistas ----------

teste("conquistas do hábito: saem das marcas do dia na jornada, sem nada gravado de pontos", () => {
  const dados = (dias) => ({ tarefas: [], jornada: { rev: 1, items: dias }, modelos: { rev: 0, items: [] }, pessoas: { rev: 0, items: [] }, notas: { rev: 0, items: [] } });
  const de = (dias) => Object.fromEntries(Jogo.calcularJogo(dados(dias), "2026-12-14").conquistas.filter((c) => c.id.startsWith("habito-")).map((c) => [c.id, c]));
  const nada = de([]);
  assert.deepEqual(Object.keys(nada), ["habito-1", "habito-5", "habito-20"]);
  assert.ok(!nada["habito-1"].feita);
  const umDia = de([marcado("2026-12-10"), marcado("2026-12-11", { f: false })]);
  assert.ok(umDia["habito-1"].feita, "um dia planejado e fechado");
  assert.equal(umDia["habito-5"].atual, 1);
  const semana = de(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"].map((d) => marcado(d)));
  assert.ok(semana["habito-5"].feita && !semana["habito-20"].feita);
  assert.equal(semana["habito-20"].atual, 5);
  // jornada ilegível ou ausente não derruba o placar
  assert.equal(Jogo.calcularJogo({ tarefas: [] }, "2026-12-14").conquistas.find((c) => c.id === "habito-1").feita, false);
});

console.log(`\n${total - falhas} de ${total} passaram`);
process.exit(falhas ? 1 : 0);
