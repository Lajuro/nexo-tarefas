// Testes do dia numa lista só (4.4): lib/lista-do-dia.ts (Agora, Depois, Se sobrar tempo; cada tarefa uma vez) e o que já saiu hoje.
// Uso: node testes/lista-do-dia.test.mjs
// (Node 22.18+ importa .ts direto; em versões mais antigas: node --experimental-strip-types testes/lista-do-dia.test.mjs)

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

const D = await import("../lib/lista-do-dia.ts");
const C = await import("../lib/carga-do-dia.ts");
const J = await import("../lib/jornada.ts");
const L = await import("../lib/lembretes.ts");
const X = await import("../lib/proxima-acao.ts");
const T = await import("../lib/tipos.ts");

let falhas = 0;
let total = 0;
function teste(nome, fn) {
  total++;
  try { fn(); console.log(`  ok  ${nome}`); }
  catch (e) { falhas++; console.error(`  FALHOU  ${nome}\n    ${e.message}`); }
}

// ---------- cenário (datas em relação a hoje, porque os lembretes usam o relógio) ----------
L.definirMeusNomes([]);
const HOJE = T.hojeISO();
const dia = (n) => J.somarDiasA(HOJE, n);
const min = (h) => J.emMinutos(h);
const passo = (id, texto, extra = {}) => ({ id, texto, feito: false, ...extra });
const tarefa = (id, extra = {}, passos = [passo(`p-${id}`, `Passo de ${id}`)]) => T.normalizarTarefa({
  id, titulo: `Tarefa ${id}`, status: "em_andamento", prioridade: 5, criadaEm: `${dia(-3)}T10:00:00.000Z`, atualizadaEm: `${dia(-1)}T10:00:00.000Z`,
  registros: [{ id: `r-${id}`, tipo: "nota", data: dia(-1), titulo: "Nota", criadoEm: `${dia(-1)}T10:00:00.000Z`, proximosPassos: passos }], ...extra,
});
const bloco = (id, inicio, fim, extra = {}) => T.normalizarBloco({ id, inicio, fim, titulo: `Bloco ${id}`, tipo: "atividade", ...extra });
const jornada = (blocos) => J.lerJornada({ rev: 1, items: [
  // todo dia é de trabalho e sem feriado: o teste roda em qualquer data
  T.normalizarConfigDaJornada({ id: "config", tipo: "config", diasDeTrabalho: [0, 1, 2, 3, 4, 5, 6], feriados: false }),
  T.normalizarDiaDaJornada({ id: HOJE, tipo: "dia", data: HOJE, planejado: true, blocos, ponto: { entrada: "08:00", saida: "", pausas: [] } }),
] });
const ALMOCO = bloco("alm", "12:00", "13:00", { tipo: "pausa", titulo: "Almoço" });
/** A lista como a tela monta: a próxima ação de verdade no topo, a não ser que o teste diga outra. */
function montar(tarefas, blocos = [], { agora = "09:00", topo, dispensadas, ponto } = {}) {
  const j = jornada(blocos);
  if (ponto) j.dias.get(HOJE).ponto = ponto;
  const grupos = L.agruparLembretes(L.gerarLembretes(tarefas));
  const pa = X.proximaAcao({ hoje: HOJE, agoraMin: min(agora), tarefas, blocos, grupos, jornadaCumprida: false, planejouHoje: true, dispensadas });
  const carga = C.cargaDoDia({ tarefas, jornada: j, data: HOJE, hoje: HOJE, agora: min(agora) });
  const noTopo = topo === undefined ? pa.agora : topo;
  return { agora: noTopo, ...D.listaDoDia({ hoje: HOJE, agoraMin: min(agora), tarefas, jornada: j, blocos, carga, grupos, agora: noTopo, pausaNoTopo: !!pa.pausa }) };
}
const resumo = (l) => l.depois.map((x) => [x.tipo, x.tarefa?.id ?? x.bloco?.id, x.inicio]);
/** Em quantos lugares da tela a tarefa aparece (sem contar o outro horário dela). */
const vezes = (l, id) => (l.agora?.tarefaId === id && !l.agora.tipo.startsWith("reuniao") ? 1 : 0)
  + l.depois.filter((x) => x.tarefa?.id === id && x.tipo !== "repete" && x.tipo !== "reuniao").length
  + l.sobrar.filter((g) => g.tarefaId === id).length + l.adiantar.filter((s) => s.tarefa.id === id).length + l.deOlho.filter((g) => g.tarefaId === id).length;

console.log("Cada tarefa uma vez");
teste("com tudo ao mesmo tempo, nenhuma tarefa aparece duas vezes, e a que pede atenção aparece", () => {
  const tarefas = [
    tarefa("a", { focoEm: HOJE, prazo: HOJE, prioridade: 9 }), tarefa("b", { focoEm: HOJE, prazo: dia(2) }), tarefa("c", { focoEm: HOJE }),
    tarefa("d", { prazo: dia(-2) }), tarefa("e", { prazo: HOJE }), tarefa("f", { prazo: dia(1) }), tarefa("g"),
  ];
  for (const agora of ["07:00", "09:00", "10:30", "12:30", "15:00", "20:00"]) {
    const l = montar(tarefas, [bloco("b1", "10:00", "11:00", { tipo: "tarefa", tarefaId: "b" }), ALMOCO, bloco("b2", "14:00", "15:30", { tipo: "tarefa", tarefaId: "b" }), bloco("b3", "16:00", "16:30")], { agora });
    for (const t of tarefas) assert.ok(vezes(l, t.id) <= 1, `${t.id} apareceu ${vezes(l, t.id)} vezes às ${agora}`);
    for (const id of ["a", "b", "c", "d", "e", "f"]) assert.equal(vezes(l, id), 1, `${id} sumiu às ${agora}`);
  }
});
teste("o que está em Agora sai do resto; dispensado, volta ao lugar dele", () => {
  const tarefas = [tarefa("a", { focoEm: HOJE }), tarefa("d", { prazo: dia(-2) })];
  const l = montar(tarefas);
  assert.equal(l.agora.tarefaId, "d");
  assert.deepEqual(l.sobrar, []);
  const semD = montar(tarefas, [], { dispensadas: ["critico:d"] });
  assert.equal(semD.agora.tarefaId, "a");
  assert.deepEqual(semD.sobrar.map((g) => g.tarefaId), ["d"]);
  // topo escondido em Personalizar: nada sai da lista por causa dele
  const semTopo = montar(tarefas, [], { topo: null });
  assert.deepEqual(resumo(semTopo).map((x) => x[1]), ["a"]);
  assert.deepEqual(semTopo.sobrar.map((g) => g.tarefaId), ["d"]);
});

console.log("Depois");
teste("a ordem é a da hora: blocos, reunião, pausa e o foco com bloco é a linha do foco", () => {
  const reuniao = bloco("r1", "11:00", "11:30", { reuniao: { participantes: ["Marina"], tarefaId: "a" } });
  const l = montar([tarefa("a", { focoEm: HOJE })], [bloco("x", "16:00", "17:00"), ALMOCO, reuniao, bloco("fa", "14:00", "15:00", { tipo: "tarefa", tarefaId: "a" })], { topo: null });
  assert.deepEqual(resumo(l), [["reuniao", "a", "11:00"], ["pausa", "alm", "12:00"], ["tarefa", "a", "14:00"], ["atividade", "x", "16:00"]]);
  assert.equal(l.depois[2].sugerido, false);
  assert.equal(l.depois[2].foco.tarefa.id, "a");
});
teste("o que passou, foi cumprido ou não deu fica fora; o bloco de agora só some se está no topo", () => {
  const blocos = [bloco("ontem", "08:00", "08:45"), bloco("ok", "10:00", "10:30", { feito: true }), bloco("nd", "11:00", "11:30", { naoDeu: { em: `${HOJE}T10:00:00.000Z`, para: null } }), bloco("ja", "08:45", "09:30"), bloco("vem", "15:00", "15:30")];
  assert.deepEqual(resumo(montar([], blocos)).map((x) => x[1]), ["vem"]);
  const l = montar([], blocos, { topo: null });
  assert.deepEqual(l.depois.map((x) => [x.bloco.id, x.emAndamento]), [["ja", true], ["vem", false]]);
});
teste("segundo horário da mesma tarefa (ou da que está em Agora) é só um horário", () => {
  const blocos = [bloco("f1", "10:00", "11:00", { tipo: "tarefa", tarefaId: "a" }), bloco("f2", "14:00", "15:00", { tipo: "tarefa", tarefaId: "a" })];
  assert.deepEqual(resumo(montar([tarefa("a", { focoEm: HOJE })], blocos, { topo: null })).map((x) => x[0]), ["tarefa", "repete"]);
  assert.deepEqual(resumo(montar([tarefa("a", { focoEm: HOJE })], blocos)).map((x) => x[0]), ["repete", "repete"]);
});
teste("foco sem hora entra onde caberia, com a hora em quartos e marcada como sugerida; o de Agora ocupa o primeiro lugar", () => {
  const l = montar([tarefa("a", { focoEm: HOJE, prazo: dia(3) }), tarefa("b", { focoEm: HOJE })], [bloco("x", "10:10", "11:00"), ALMOCO], { agora: "09:07" });
  assert.equal(l.agora.tarefaId, "a");
  const b = l.depois.find((x) => x.tarefa?.id === "b");
  // "a" ocupa das 09:10 às 10:10, então "b" só cabe inteiro depois do bloco das 10:10
  assert.deepEqual([b.sugerido, b.inicio], [true, "11:00"]);
  const quebrado = montar([tarefa("a", { focoEm: HOJE })], [], { agora: "09:07", topo: null }).depois[0];
  assert.deepEqual([quebrado.sugerido, quebrado.inicio], [true, "09:15"]);
  assert.deepEqual(l.depois.map((x) => x.inicio), [...l.depois.map((x) => x.inicio)].sort());
});
teste("o de Agora ocupa o tempo desde já, mesmo dividido: o próximo não é sugerido por cima dele, e reserva onde diz", () => {
  const l = montar([tarefa("a", { focoEm: HOJE, prazo: HOJE }), tarefa("b", { focoEm: HOJE })], [bloco("x", "09:30", "10:00"), ALMOCO], { agora: "09:00" });
  assert.equal(l.agora.tarefaId, "a");
  // "a" pede 1h: usa 09:00 às 09:30 e 10:00 às 10:30. Sem isso, "b" seria sugerido às 10:00
  const b = l.depois.find((x) => x.tarefa?.id === "b");
  assert.deepEqual([b.inicio, b.pedacos.map((p) => `${p.inicio}-${p.fim}`)], ["10:30", ["10:30-11:30"]]);
});
teste("sem lugar no dia: vai para o fim e diz que não coube; o que já andou vem por último", () => {
  const andou = tarefa("c", { focoEm: HOJE }, [passo("pc", "Feito", { feito: true, feitoEm: new Date().toISOString() })]);
  const l = montar([andou, tarefa("a", { focoEm: HOJE, tempoDoFoco: { data: HOJE, min: 240 } })], [bloco("x", "16:30", "16:50")], { agora: "16:30", topo: null });
  assert.deepEqual(l.depois.map((x) => [x.tarefa?.id ?? x.bloco.id, x.inicio, x.naoCoube]), [["x", "16:30", false], ["a", null, true], ["c", null, false]]);
});
teste("dia encerrado: os focos continuam na lista, sem hora e sem dizer que não couberam", () => {
  const l = montar([tarefa("a", { focoEm: HOJE })], [], { topo: null, agora: "18:00", ponto: { entrada: "08:00", saida: "17:00", pausas: [] } });
  assert.deepEqual(l.depois.map((x) => [x.inicio, x.naoCoube]), [[null, false]]);
});
teste("o que vence hoje entra em Depois mesmo sem ser foco; passo de hoje só se é meu", () => {
  const l = montar([tarefa("a", { prazo: HOJE }), tarefa("b", {}, [passo("pb", "Meu", { prazo: HOJE })]), tarefa("c", {}, [passo("pc", "Dela", { prazo: HOJE, responsavel: "Marina" })])], [], { topo: null });
  assert.deepEqual(resumo(l).map((x) => [x[0], x[1]]), [["prazo", "a"], ["prazo", "b"]]);
  assert.deepEqual(l.sobrar.map((g) => g.tarefaId), ["c"]);
});
teste("tarefa de um bloco que já foi concluída vira um bloco comum", () => {
  const l = montar([tarefa("a", { status: "concluida", concluidaEm: new Date().toISOString() })], [bloco("f", "14:00", "15:00", { tipo: "tarefa", tarefaId: "a" })]);
  assert.deepEqual(resumo(l), [["atividade", "f", "14:00"]]);
});
teste("a pausa de agora não se repete quando já está no topo", () => {
  assert.deepEqual(montar([], [ALMOCO], { agora: "12:20" }).depois, []);
});

console.log("Se sobrar tempo");
teste("poucos pedindo atenção e folga no dia: completa com o que dá para adiantar, sem parada na mão de outro", () => {
  const tarefas = [tarefa("a", { focoEm: HOJE }), tarefa("f", { prazo: dia(1) }), tarefa("g", { prioridade: 8 }), tarefa("h"), tarefa("i"), tarefa("w", { status: "aguardando", prioridade: 10 }), tarefa("am", { focoEm: dia(1), prioridade: 10 })];
  const l = montar(tarefas);
  assert.deepEqual(l.sobrar.map((g) => g.tarefaId), ["f"]);
  assert.deepEqual(l.adiantar.map((s) => s.tarefa.id), ["g", "h"]);
  // dia estourado: não há o que adiantar
  const cheio = montar([tarefa("a", { focoEm: HOJE, tempoDoFoco: { data: HOJE, min: 600 } }), ...tarefas.slice(1)]);
  assert.deepEqual(cheio.adiantar, []);
  // sem foco escolhido, vale igual; quem já aparece em outro lugar não é sugerido
  assert.deepEqual(montar(tarefas.slice(1)).adiantar.map((s) => s.tarefa.id), ["g", "h"]);
});
teste("lembrete de modelo que se repete não tem tarefa e continua à vista", () => {
  const j = jornada([]);
  const grupos = [{ id: "modelo:m1", tarefaId: "", tarefaTitulo: "Relatório", gravidade: "atencao", modeloId: "m1", data: HOJE, lembretes: [{ id: "x", tipo: "recorrencia", gravidade: "atencao", tarefaId: "", tarefaTitulo: "Relatório", titulo: "", detalhe: "", dias: 0 }] }];
  const carga = C.cargaDoDia({ tarefas: [], jornada: j, data: HOJE, hoje: HOJE, agora: min("09:00") });
  assert.equal(D.listaDoDia({ hoje: HOJE, agoraMin: min("09:00"), tarefas: [], jornada: j, blocos: [], carga, grupos, agora: null, pausaNoTopo: false }).sobrar.length, 1);
});

console.log("O número do topo e o que já saiu");
teste("pela frente: a de agora e as de depois; pausa, horário repetido, foco que já andou e o convite de planejar não contam", () => {
  const blocos = [ALMOCO, bloco("f1", "14:00", "15:00", { tipo: "tarefa", tarefaId: "a" }), bloco("f2", "15:00", "16:00", { tipo: "tarefa", tarefaId: "a" }), bloco("x", "16:00", "16:30")];
  assert.equal(montar([tarefa("a", { focoEm: HOJE }), tarefa("b", { focoEm: HOJE })], blocos).pelaFrente, 3);
  assert.equal(montar([], []).pelaFrente, 0);
  const planejar = { chave: "planejar", tipo: "planejar", titulo: "", motivo: "", comando: { tipo: "planejar_dia" }, rotulo: "" };
  assert.equal(montar([tarefa("z")], [], { topo: planejar }).pelaFrente, 0);
});
teste("feito hoje: uma linha por tarefa, a concluída primeiro, e a atividade cumprida", () => {
  const agora = new Date().toISOString();
  const t1 = tarefa("a", { registros: [{ id: "r1", tipo: "reuniao", data: HOJE, titulo: "R", criadoEm: agora, proximosPassos: [passo("1", "x", { feito: true, feitoEm: agora }), passo("2", "y", { feito: true, feitoEm: agora })] }] });
  const t2 = tarefa("b", { status: "concluida", concluidaEm: agora });
  const l = D.feitoNoDia([t1, t2, tarefa("c")], [bloco("x", "08:00", "09:00", { feito: true }), bloco("y", "09:00", "09:30", { tipo: "tarefa", tarefaId: "a", feito: true }), { ...ALMOCO, feito: true }], HOJE);
  assert.deepEqual(l.map((x) => [x.chave, x.concluida, x.partes]), [["b", true, ["concluída"]], ["a", false, ["2 passos", "1 registro", "30 min na rotina"]], ["bloco:x", false, ["das 08:00 às 09:00"]]]);
});

console.log(`\n${total - falhas} de ${total} testes passaram`);
process.exit(falhas ? 1 : 0);
