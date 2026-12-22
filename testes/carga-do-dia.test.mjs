// Testes do dia que cabe (4.3): lib/carga-do-dia.ts (tempo de cada foco, o que sobra do dia, encaixar e a meta dos focos) e o tamanho do passo.
// Uso: node testes/carga-do-dia.test.mjs
// (Node 22.18+ importa .ts direto; em versões mais antigas: node --experimental-strip-types testes/carga-do-dia.test.mjs)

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

const C = await import("../lib/carga-do-dia.ts");
const J = await import("../lib/jornada.ts");
const A = await import("../lib/acoes.ts");
const P = await import("../lib/passos.ts");
const X = await import("../lib/proxima-acao.ts");
const T = await import("../lib/tipos.ts");

let falhas = 0;
let total = 0;
function teste(nome, fn) {
  total++;
  try { fn(); console.log(`  ok  ${nome}`); }
  catch (e) { falhas++; console.error(`  FALHOU  ${nome}\n    ${e.message}`); }
}

const HOJE = "2026-12-22"; // terça
const min = (h) => J.emMinutos(h);
const jornada = (blocos = [], ponto = { entrada: "08:00" }, extra = {}) => J.lerJornada({ rev: 1, items: [
  T.normalizarConfigDaJornada({ id: "config", tipo: "config" }),
  T.normalizarDiaDaJornada({ id: HOJE, tipo: "dia", data: HOJE, planejado: true, blocos, ponto: { entrada: "", saida: "", pausas: [], ...ponto }, ...extra }),
] });
const bloco = (inicio, fim, extra = {}) => ({ id: `b${inicio.replace(":", "")}`, inicio, fim, titulo: "Reunião", tipo: "atividade", ...extra });
const ALMOCO = bloco("12:00", "13:00", { tipo: "pausa", titulo: "Almoço" });
let n = 0;
const tarefa = (extra = {}) => T.normalizarTarefa({ id: `t${++n}`, titulo: `Tarefa ${n}`, status: "em_andamento", prioridade: 5, focoEm: HOJE, criadaEm: `2026-12-01T10:00:0${n % 10}.000Z`, ...extra });
const comPassos = (passos, extra = {}) => tarefa({ registros: [T.normalizarRegistro({ id: `r${n}`, tipo: "reuniao", data: "2026-12-20", titulo: "Reunião", proximosPassos: passos.map((p, i) => ({ id: `p${n}_${i}`, texto: `Passo ${i}`, ...p })) })], ...extra });
const carga = (tarefas, j, agora = "08:00", extra = {}) => C.cargaDoDia({ tarefas, jornada: j, data: HOJE, hoje: HOJE, agora: min(agora), ...extra });

console.log("O que se grava");
teste("tamanho do passo: inteiro dentro dos limites; o resto vira null e o campo não nasce sozinho", () => {
  assert.equal("tamanhoMin" in T.normalizarPasso({ texto: "x" }), false);
  assert.equal(T.normalizarPasso({ texto: "x", tamanhoMin: 30 }).tamanhoMin, 30);
  for (const v of [0, 4, 601, "30", NaN, {}, null]) assert.equal(T.normalizarPasso({ texto: "x", tamanhoMin: v }).tamanhoMin, null);
});
teste("tempo do foco: só com data de verdade e tamanho que serve", () => {
  assert.deepEqual(T.normalizarTarefa({ tempoDoFoco: { data: HOJE, min: 90 } }).tempoDoFoco, { data: HOJE, min: 90 });
  assert.equal(T.normalizarTarefa({ tempoDoFoco: { data: "2026-02-31", min: 90 } }).tempoDoFoco, null);
  assert.equal("tempoDoFoco" in T.normalizarTarefa({}), false);
});
teste("o tamanho muda no lugar, vai com o passo que muda de tarefa e é herdado ao juntar", () => {
  const a = comPassos([{}, { texto: "Passo 0", tamanhoMin: 45 }]);
  const [p0, p1] = a.registros[0].proximosPassos;
  const e = P.comPassoEditado(a, a.registros[0].id, p0.id, { tamanhoMin: 60 });
  assert.equal(e.registros[0].proximosPassos[0].tamanhoMin, 60);
  assert.equal(P.comPassoEditado(e, a.registros[0].id, p0.id, { tamanhoMin: 60 }), e, "igual não grava");
  assert.equal(P.comPassoEditado(e, a.registros[0].id, p0.id, { tamanhoMin: null }).registros[0].proximosPassos[0].tamanhoMin, null);
  const junto = P.comPassoJuntado(a, { registroId: a.registros[0].id, passoId: p1.id }, { registroId: a.registros[0].id, passoId: p0.id });
  assert.equal(junto.registros[0].proximosPassos[0].tamanhoMin, 45);
  const m = P.moverPasso(e, tarefa(), a.registros[0].id, p0.id, [], HOJE);
  assert.equal(m.noDestino(tarefa()).registros.flatMap((r) => r.proximosPassos)[0].tamanhoMin, 60);
});
teste("o tempo do foco acompanha o foco que muda de dia", () => {
  const t = A.comTempoDoFoco(tarefa(), HOJE, 120);
  assert.deepEqual(A.comFocoEm(t, "2026-12-23").tempoDoFoco, { data: "2026-12-23", min: 120 });
  assert.equal(A.comTempoDoFoco(t, HOJE, null).tempoDoFoco, null);
});

console.log("Quanto tempo um foco pede");
teste("o que o usuário disse vale mais que os passos, que valem mais que o palpite", () => {
  const t = comPassos([{ tamanhoMin: 30 }, { tamanhoMin: 60 }, {}, { tamanhoMin: 240, responsavel: "Fulano" }, { tamanhoMin: 15, feito: true, feitoEm: "2026-12-01T12:00:00.000Z" }]);
  assert.deepEqual(C.tempoDoFoco(t, HOJE), { minutos: 90, origem: "passos" });
  assert.deepEqual(C.tempoDoFoco(A.comTempoDoFoco(t, HOJE, 45), HOJE), { minutos: 45, origem: "dito" });
  assert.deepEqual(C.tempoDoFoco(A.comTempoDoFoco(t, "2026-12-21", 45), HOJE), { minutos: 90, origem: "passos" }, "tempo de ontem não vale hoje");
  assert.deepEqual(C.tempoDoFoco(tarefa(), HOJE), { minutos: 60, origem: "palpite" });
});
teste("muitos passos com tamanho param no teto: ninguém faz a tarefa inteira num dia", () => {
  assert.equal(C.tempoDoFoco(comPassos(Array(6).fill({ tamanhoMin: 120 })), HOJE).minutos, C.TETO_DOS_PASSOS);
});

console.log("Cabe ou não cabe");
teste("a manhã inteira pela frente: jornada de 8h menos a reunião", () => {
  const c = carga([A.comTempoDoFoco(tarefa(), HOJE, 120)], jornada([bloco("10:00", "11:00"), ALMOCO]));
  assert.equal(c.capacidade, 480);
  assert.equal(c.ocupado, 60);
  assert.equal(c.semHorario, 120);
  assert.equal(c.sobra, 300);
  assert.equal(c.estado, "cabe");
});
teste("sem bloco de pausa, a pausa planejada sai da conta do mesmo jeito", () => {
  assert.equal(carga([tarefa()], jornada()).capacidade, 480);
  assert.equal(carga([tarefa()], jornada(), "15:00").capacidade, 120, "à tarde, supõe que a pausa já foi feita");
});
teste("escolheu 8h num dia de 5h livres: não cabe, e diz o menos urgente que resolve", () => {
  const vence = A.comTempoDoFoco(tarefa({ prazo: HOJE, prioridade: 3 }), HOJE, 240);
  const urgente = A.comTempoDoFoco(tarefa({ prazo: "2026-12-24", prioridade: 9 }), HOJE, 120);
  const calma = A.comTempoDoFoco(tarefa({ prioridade: 8 }), HOJE, 180);
  const j = jornada([bloco("09:00", "12:00"), ALMOCO]);
  const c = carga([calma, vence, urgente], j);
  assert.equal(c.estado, "nao-cabe");
  assert.equal(c.sobra, 300 - 540);
  assert.equal(c.deixar, null, "nenhum sozinho resolve");
  const d = carga([calma, vence], j);
  assert.equal(d.sobra, -120);
  assert.equal(d.deixar.id, calma.id);
  assert.equal(carga([vence], j).deixar, null);
});
teste("cabe com menos de meia hora de folga é justo", () => {
  assert.equal(carga([A.comTempoDoFoco(tarefa(), HOJE, 460)], jornada([ALMOCO])).estado, "justo");
});
teste("o que já tem horário na rotina não pede tempo de novo", () => {
  const t = A.comTempoDoFoco(tarefa(), HOJE, 120);
  const c = carga([t], jornada([bloco("09:00", "10:30", { tipo: "tarefa", tarefaId: t.id }), ALMOCO]));
  assert.equal(c.focos[0].reservado, 90);
  assert.equal(c.focos[0].semHorario, 30);
  assert.equal(c.ocupado, 90);
  assert.equal(c.reservadoParaFocos, 90);
});
teste("o que já foi trabalhado desconta, sem contar duas vezes o bloco que virou registro", () => {
  const t = A.comTempoDoFoco(tarefa({ registros: [T.normalizarRegistro({ id: "rx", tipo: "atividade", data: HOJE, titulo: "x", duracaoMin: 60 })] }), HOJE, 120);
  const j = jornada([bloco("08:00", "09:00", { tipo: "tarefa", tarefaId: t.id, feito: true, registroId: "rx" })]);
  const c = carga([t], j, "09:00");
  assert.equal(c.focos[0].feito, 60);
  assert.equal(c.focos[0].semHorario, 60);
});
teste("palpite de foco que já andou hoje não cobra mais nada", () => {
  const t = tarefa({ registros: [T.normalizarRegistro({ tipo: "atividade", data: HOJE, titulo: "x", anotacoes: "fiz" })] });
  const c = carga([t], jornada(), "16:50");
  assert.equal(c.focos[0].semHorario, 0);
  assert.notEqual(c.estado, "nao-cabe");
});
teste("passo meu que vence hoje fora do foco entra; o atrasado e o de outra pessoa ficam fora", () => {
  const t = comPassos([{ prazo: HOJE, tamanhoMin: 45 }, { prazo: HOJE }, { prazo: "2026-12-10" }, { prazo: HOJE, responsavel: "Fulano" }], { focoEm: null });
  const c = carga([t], jornada());
  assert.equal(c.focos.length, 0);
  assert.equal(c.semHorario, 45 + C.PALPITE_DO_PASSO);
  assert.equal(c.atrasadosFora, 1);
});
teste("bloco que passou, foi feito ou não deu não ocupa o que sobra", () => {
  const c = carga([tarefa()], jornada([bloco("08:00", "09:00"), bloco("14:00", "15:00", { naoDeu: { em: "2026-12-22T10:00:00.000Z", para: null } }), ALMOCO]), "10:00");
  assert.equal(c.ocupado, 0);
  assert.equal(c.capacidade, 360);
});
teste("sem entrada, vale o horário de sempre; folga, saída batida e dia que passou não têm conta", () => {
  assert.equal(carga([tarefa()], jornada([], { entrada: "" }), "07:00").janela.porCostume, true);
  assert.equal(carga([tarefa()], jornada([], {}, { folga: true })).estado, "sem-expediente");
  assert.equal(carga([tarefa()], jornada([], { entrada: "08:00", saida: "17:00" }), "17:10").estado, "sem-expediente");
  assert.equal(C.cargaDoDia({ tarefas: [], jornada: jornada(), data: "2026-12-26", hoje: HOJE, agora: 0 }).estado, "sem-expediente", "sábado");
  assert.equal(C.cargaDoDia({ tarefas: [], jornada: jornada(), data: "2026-12-23", hoje: HOJE, agora: 900 }).capacidade, 480);
});
teste("a escolha ainda não gravada também tem conta", () => {
  const a = tarefa({ focoEm: null }), b = tarefa();
  const c = carga([a, b], jornada(), "08:00", { focos: [a.id] });
  assert.deepEqual(c.focos.map((f) => f.tarefa.id), [a.id]);
});
teste("a frase diz os números, sem travessão", () => {
  for (const c of [carga([], jornada()), carga([tarefa()], jornada()), carga([A.comTempoDoFoco(tarefa(), HOJE, 600)], jornada())]) {
    const f = C.fraseDaCarga(c);
    assert.ok(f.titulo && f.detalhe);
    assert.ok(!/—|NaN|undefined/.test(f.titulo + f.detalhe), f.titulo + f.detalhe);
  }
  assert.equal(C.fraseDaCarga(carga([A.comTempoDoFoco(tarefa(), HOJE, 600)], jornada())).titulo, "Não cabe: passa 2h");
});

console.log("Pôr os focos no horário");
teste("inteiro no primeiro horário que cabe; dividido só quando não há um que caiba", () => {
  const a = A.comTempoDoFoco(tarefa({ prazo: HOJE }), HOJE, 120), b = A.comTempoDoFoco(tarefa(), HOJE, 60);
  const j = jornada([bloco("09:00", "10:00"), ALMOCO]);
  const e = C.encaixarFocos(carga([a, b], j), j);
  assert.deepEqual(e.blocos.map((x) => [x.tarefaId, x.inicio, x.fim]), [[b.id, "08:00", "09:00"], [a.id, "10:00", "12:00"]]);
  assert.equal(e.ficou.length, 0);
});
teste("não usa a hora do almoço, mesmo sem bloco de pausa, e diz o que ficou sem lugar", () => {
  const a = A.comTempoDoFoco(tarefa(), HOJE, 540);
  const j = jornada();
  const e = C.encaixarFocos(carga([a], j), j);
  assert.deepEqual(e.blocos.map((x) => [x.inicio, x.fim]), [["08:00", "12:00"], ["13:00", "17:00"]]);
  assert.deepEqual(e.ficou.map((x) => x.minutos), [60]);
});
teste("um foco só, e nada para quem já tem horário", () => {
  const a = tarefa(), b = tarefa();
  const j = jornada([bloco("08:00", "09:00", { tipo: "tarefa", tarefaId: b.id })]);
  assert.deepEqual(C.encaixarFocos(carga([a, b], j), j, b.id).blocos, []);
  assert.equal(C.encaixarFocos(carga([a, b], j), j).blocos.length, 1);
});

console.log("A meta do dia");
teste("com foco, a meta é cada foco andar; o concluído hoje continua contando", () => {
  const parado = tarefa(), andou = tarefa({ registros: [T.normalizarRegistro({ tipo: "reuniao", data: HOJE, titulo: "x" })] });
  const m = C.metaDosFocos([parado, andou, tarefa({ focoEm: null })], [], HOJE);
  assert.equal(m.total, 2);
  assert.deepEqual(m.andaram.map((t) => t.id), [andou.id]);
  assert.equal(C.metaDosFocos([], [], HOJE).total, 0);
});
teste("anotar um passo novo não é andar; concluir um passo ou cumprir o bloco é", () => {
  const so = P.comPassoAvulso(tarefa(), { texto: "Fazer depois" }, HOJE);
  assert.equal(C.andouNoDia(so, HOJE), false);
  const t = tarefa();
  assert.equal(C.andouNoDia(t, HOJE, [bloco("08:00", "09:00", { tarefaId: t.id, feito: true })]), true);
});
teste("concluir uma tarefa do foco guarda que ela era do plano; reabrir devolve", () => {
  const hoje = T.hojeISO();
  const t = tarefa({ focoEm: hoje });
  const c = A.aplicarStatus(t, "concluida");
  assert.equal(c.focoEm, null);
  assert.equal(c.focoConcluidoEm, hoje);
  assert.equal(C.metaDosFocos([c], [], hoje).andaram.length, 1);
  assert.equal(A.aplicarStatus(c, "em_andamento").focoConcluidoEm, null);
  assert.equal("focoConcluidoEm" in A.aplicarStatus(tarefa({ focoEm: null }), "concluida"), false);
});

console.log("Próxima ação");
teste("perto de uma reunião, sugere o passo que cabe e diz por quê", () => {
  const t = comPassos([{ tamanhoMin: 120, prazo: "2026-12-24" }, { tamanhoMin: 15 }]);
  const e = { hoje: HOJE, tarefas: [t], grupos: [], jornadaCumprida: false, planejouHoje: true };
  const perto = X.proximaAcao({ ...e, agoraMin: min("09:30"), blocos: [bloco("10:00", "11:00")] }).agora;
  assert.equal(perto.titulo, "Passo 1");
  assert.match(perto.motivo, /15 min: cabe antes de “Reunião”, às 10:00/);
  const livre = X.proximaAcao({ ...e, agoraMin: min("09:30"), blocos: [] }).agora;
  assert.equal(livre.titulo, "Passo 0");
  assert.match(livre.motivo, /Leva 2h/);
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
