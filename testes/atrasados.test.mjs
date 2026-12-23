// Testes do que ficou para trás, aos poucos (4.5): lib/atrasados.ts (a fila, os cinco do dia, o descanso, decidir em lote)
// e os dois registros de quem começa e fecha o dia sem o Copilot (planoAMao em lib/dia.ts, fechamentoAMao em lib/fechar-dia.ts).
// Uso: node testes/atrasados.test.mjs   (Node 22.18+ importa .ts direto)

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

const A = await import("../lib/atrasados.ts");
const D = await import("../lib/dia.ts");
const F = await import("../lib/fechar-dia.ts");
const T = await import("../lib/tipos.ts");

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

const HOJE = "2026-11-18"; // quarta-feira
const passo = (id, prazo, x = {}) => ({ id, texto: `Passo ${id}`, feito: false, responsavel: "", prazo, ...x });
const tarefa = (id, x = {}) => {
  const { passos = [], ...resto } = x;
  return T.normalizarTarefa({
    id, titulo: `Tarefa ${id}`, status: "em_andamento", prioridade: 5, criadaEm: "2026-11-01T10:00:00.000Z",
    registros: [{ id: `r${id}`, tipo: "nota", data: "2026-11-02", titulo: "Notas", proximosPassos: passos }], ...resto,
  });
};
const chaves = (itens) => itens.map(A.chaveDoAtraso);
const passosDe = (t) => t.registros.flatMap((r) => r.proximosPassos);
const aplicar = (tarefas, itens, d) => {
  const m = A.mudancasEmLote(itens, d, "2026-11-18T12:00:00.000Z");
  return tarefas.map((t) => m.filter((x) => x.id === t.id).reduce((y, x) => x.fn(y), t));
};

teste("o que conta como atraso: prazo vencido, lembrete que chegou (hoje conta) e passo vencido; tarefa fechada não conta", () => {
  const ts = [
    tarefa("a", { prazo: "2026-11-17", lembrarEm: HOJE, passos: [passo("p1", "2026-11-16"), passo("p2", HOJE), passo("p3", null), passo("p4", "2026-11-10", { feito: true })] }),
    tarefa("b", { status: "concluida", prazo: "2026-11-01", passos: [passo("p5", "2026-11-01")] }),
    tarefa("c", { prazo: HOJE, lembrarEm: "2026-11-19" }),
  ];
  const itens = A.atrasadosDe(ts, HOJE);
  assert.deepEqual(chaves(itens), ["prazo:a", "lembrete:a", "passo:a:ra:p1"]);
  assert.deepEqual(itens.map((i) => i.dias), [1, 0, 2]);
});

teste("a fila: os vivos antes dos antigos, o foco de hoje na frente, depois a prioridade; na tarefa, o que é meu antes", () => {
  const ts = [
    tarefa("velha", { prioridade: 10, prazo: "2026-09-01" }),
    tarefa("baixa", { prioridade: 3, prazo: "2026-11-17" }),
    tarefa("alta", { prioridade: 9, passos: [passo("d", "2026-11-17", { responsavel: "Marina" }), passo("m", "2026-11-10")] }),
    tarefa("foco", { prioridade: 1, prazo: "2026-11-15", focoEm: HOJE }),
  ];
  const itens = A.atrasadosDe(ts, HOJE);
  assert.deepEqual(chaves(itens), ["prazo:foco", "passo:alta:ralta:m", "passo:alta:ralta:d", "prazo:baixa", "prazo:velha"]);
  assert.deepEqual(itens.map((i) => i.antigo), [false, false, false, false, true]);
  assert.equal(itens[2].meu, false);
  // 30 dias ainda é vivo, 31 já é antigo
  assert.deepEqual(A.atrasadosDe([tarefa("x", { prazo: "2026-10-19" }), tarefa("y", { prazo: "2026-10-18" })], HOJE).map((i) => i.antigo), [false, true]);
});

const muitas = Array.from({ length: 12 }, (_, i) => tarefa(`t${String(i).padStart(2, "0")}`, { prioridade: 10 - Math.floor(i / 2), prazo: "2026-11-1" + (i % 7) }));

teste("cinco por dia: abrir de novo no mesmo dia mostra os mesmos, com os decididos contados", () => {
  const l = A.loteDoDia(null, muitas, HOJE);
  assert.equal(l.itens.length, A.LOTE);
  const depois = muitas.map((t) => (t.id === l.itens[0].tarefaId ? { ...t, prazo: "2026-11-25" } : t));
  const outra = A.loteDoDia(l, depois, HOJE);
  assert.deepEqual(chaves(outra.itens), chaves(l.itens));
  assert.deepEqual(A.contarAtrasados(outra, depois, HOJE), { total: 5, decididos: 1, paraHoje: 0, fora: 7, passosAntigos: 0 });
  const velhas = [...muitas, tarefa("v1", { passos: [passo("p", "2026-08-01")] }), tarefa("v2", { prazo: "2026-08-01" })];
  assert.deepEqual(A.contarAtrasados(l, velhas, HOJE), { total: 5, decididos: 0, fora: 9, paraHoje: 0, passosAntigos: 1 });
});

teste("mais cinco, só quando se pede; e quando acaba, a lista não muda", () => {
  let l = A.loteDoDia(null, muitas, HOJE);
  l = A.comMaisNoLote(l, muitas, HOJE);
  assert.equal(l.itens.length, 10);
  assert.equal(new Set(chaves(l.itens)).size, 10);
  l = A.comMaisNoLote(l, muitas, HOJE);
  assert.equal(l.itens.length, 12);
  assert.equal(A.comMaisNoLote(l, muitas, HOJE), l);
});

teste("o que ficou sem decisão descansa três dias no fim da fila, e volta depois", () => {
  const l = A.loteDoDia(null, muitas, HOJE);
  const amanha = A.loteDoDia(l, muitas, "2026-11-19");
  assert.equal(amanha.itens.some((i) => chaves(l.itens).includes(A.chaveDoAtraso(i))), false);
  const terceiro = A.loteDoDia(amanha, muitas, "2026-11-20");
  // sobram dois que ainda não apareceram; o resto do lote vem de quem estava descansando
  assert.equal(terceiro.itens.length, 5);
  assert.deepEqual(chaves(A.loteDoDia(l, muitas, "2026-11-21").itens), chaves(l.itens));
});

teste("descansar nunca esconde: com poucos atrasados, eles continuam aparecendo todo dia", () => {
  const ts = muitas.slice(0, 2);
  const l = A.loteDoDia(null, ts, HOJE);
  assert.deepEqual(chaves(A.loteDoDia(l, ts, "2026-11-19").itens), chaves(l.itens));
});

teste("lote incompleto completa se aparecer mais alguma coisa; tarefa que sumiu sai dele", () => {
  const l = A.loteDoDia(null, muitas.slice(0, 2), HOJE);
  assert.equal(l.itens.length, 2);
  const completo = A.loteDoDia(l, muitas, HOJE);
  assert.equal(completo.itens.length, 5);
  assert.deepEqual(chaves(completo.itens).slice(0, 2), chaves(l.itens));
  assert.equal(A.loteDoDia(l, muitas.slice(1, 2), HOJE).itens.length, 1);
});

teste("quem foi cobrado há pouco vai para o fim; cobrado hoje já conta como decidido", () => {
  const ts = [tarefa("a", { prioridade: 9, passos: [passo("p1", "2026-11-10", { responsavel: "Marina", cobradoEm: "2026-11-17" })] }), ...muitas.slice(6)];
  assert.equal(chaves(A.loteDoDia(null, ts, HOJE).itens).includes("passo:a:ra:p1"), false);
  const item = { tipo: "passo", tarefaId: "a", registroId: "ra", passoId: "p1", era: "2026-11-10" };
  assert.equal(A.situacaoDoAtraso(item, ts[0], HOJE), "pendente");
  assert.equal(A.situacaoDoAtraso(item, ts[0], "2026-11-17"), "cobrado");
});

teste("como cada item ficou", () => {
  const t = tarefa("a", { prazo: "2026-11-10", lembrarEm: "2026-11-10", passos: [passo("p1", "2026-11-10")] });
  const [prazo, lembrete, p] = A.atrasadosDe([t], HOJE);
  const s = (item, x) => A.situacaoDoAtraso(item, x, HOJE);
  assert.equal(s(prazo, t), "pendente");
  assert.equal(s(prazo, { ...t, prazo: HOJE }), "remarcado");
  assert.equal(s(prazo, { ...t, prazo: null }), "sem_data");
  assert.equal(s(lembrete, { ...t, lembrarEm: HOJE }), "pendente");
  assert.equal(s(lembrete, { ...t, lembrarEm: null }), "feito");
  assert.equal(s(p, { ...t, status: "cancelada" }), "fechada");
  assert.equal(s(p, undefined), "saiu");
  assert.equal(s(p, aplicar([t], [p], { tipo: "descartar" })[0]), "saiu");
  assert.equal(s(p, aplicar([t], [p], { tipo: "feito" })[0]), "feito");
});

teste("em lote: uma gravação por tarefa, e cada decisão só vale onde faz sentido", () => {
  const ts = [tarefa("a", { prazo: "2026-11-10", lembrarEm: "2026-11-10", passos: [passo("p1", "2026-11-10"), passo("p2", "2026-11-11")] }), tarefa("b", { prazo: "2026-11-12" })];
  const itens = A.atrasadosDe(ts, HOJE);
  assert.equal(A.mudancasEmLote(itens, { tipo: "remarcar", data: "2026-11-20" }).length, 2);
  const [a, b] = aplicar(ts, itens, { tipo: "remarcar", data: "2026-11-20" });
  assert.deepEqual([a.prazo, a.lembrarEm, ...passosDe(a).map((p) => p.prazo), b.prazo], Array(5).fill("2026-11-20"));
  // "já foi feito" não conclui tarefa nenhuma: só passos e lembretes
  const [a2, b2] = aplicar(ts, itens, { tipo: "feito" });
  assert.deepEqual([a2.status, a2.prazo, a2.lembrarEm, passosDe(a2).every((p) => p.feito), b2.prazo, b2.status], ["em_andamento", "2026-11-10", null, true, "2026-11-12", "em_andamento"]);
  assert.equal(A.mudancasEmLote(itens, { tipo: "feito" }).length, 1);
});

teste("descartar em lote guarda os passos no registro (nada se apaga) e passar para alguém troca o responsável", () => {
  const ts = [tarefa("a", { prazo: "2026-11-10", passos: [passo("p1", "2026-11-10"), passo("p2", "2026-11-11")] })];
  const itens = A.atrasadosDe(ts, HOJE);
  const [a] = aplicar(ts, itens, { tipo: "descartar" });
  assert.equal(passosDe(a).length, 0);
  assert.deepEqual(a.registros[0].passosDescartados.map((p) => p.id).sort(), ["p1", "p2"]);
  assert.equal(a.prazo, "2026-11-10");
  assert.deepEqual(passosDe(aplicar(ts, itens, { tipo: "responsavel", nome: "Marina" })[0]).map((p) => p.responsavel), ["Marina", "Marina"]);
});

teste("espalhar: um por dia de trabalho até cinco, e a conta não recomeça a cada tarefa", () => {
  const ts = [tarefa("a", { prioridade: 9, passos: [passo("p1", "2026-11-10"), passo("p2", "2026-11-11")] }), tarefa("b", { prazo: "2026-11-12" })];
  const itens = A.atrasadosDe(ts, HOJE);
  const dias = A.proximosDiasDeTrabalho(HOJE, A.diasParaEspalhar(itens.length), [1, 2, 3, 4, 5], false);
  assert.deepEqual(dias, ["2026-11-19", "2026-11-20", "2026-11-23"]);
  const [a, b] = aplicar(ts, itens, { tipo: "espalhar", dias });
  assert.deepEqual([...passosDe(a).map((p) => p.prazo), b.prazo].sort(), dias);
  assert.deepEqual([1, 5, 6, 25, 26, 500].map(A.diasParaEspalhar), [1, 5, 5, 5, 6, 20]);
});

teste("decidir em lote ignora o que já não está mais lá", () => {
  const ts = [tarefa("a", { passos: [passo("p1", "2026-11-10", { feito: true })] })];
  const item = { tipo: "passo", tarefaId: "a", registroId: "ra", passoId: "p1" };
  for (const d of [{ tipo: "remarcar", data: HOJE }, { tipo: "descartar" }, { tipo: "feito" }]) assert.equal(aplicar(ts, [item], d)[0], ts[0]);
  assert.equal(aplicar(ts, [{ ...item, passoId: "nao-existe" }], { tipo: "descartar" })[0], ts[0]);
});

teste("fazer hoje: entra no plano de hoje (foco e data de hoje) e conta como decidido; o lembrete fica guardado", () => {
  const ts = [
    tarefa("a", { prazo: "2026-11-10", passos: [passo("p", "2026-11-12"), passo("q", "2026-11-30")] }),
    tarefa("b", { lembrarEm: "2026-11-15" }),
    tarefa("c", { prazo: "2026-11-16" }),
  ];
  const lote = A.loteDoDia(null, ts, HOJE);
  assert.equal(lote.itens.length, 4);
  const dela = (id) => lote.itens.filter((i) => i.tarefaId === id);
  const depois = aplicar(ts, [...dela("a"), ...dela("b")], { tipo: "hoje", data: HOJE });
  const [a, b, c] = depois;
  assert.deepEqual([a.prazo, a.focoEm, passosDe(a).map((p) => p.prazo)], [HOJE, HOJE, [HOJE, "2026-11-30"]]);
  // se hoje não der, o lembrete ainda está lá amanhã: nada se perde
  assert.deepEqual([b.lembrarEm, b.focoEm], ["2026-11-15", HOJE]);
  assert.equal(A.atrasadosDe([{ ...b, focoEm: HOJE }], "2026-11-19").length, 1);
  assert.ok(!c.focoEm);
  assert.deepEqual(A.contarAtrasados(lote, depois, HOJE), { total: 4, decididos: 3, paraHoje: 3, fora: 0, passosAntigos: 0 });
  assert.deepEqual(A.trazidasParaHoje(lote, depois, HOJE).sort(), ["a", "b"]);
  // só a data de hoje, sem entrar no plano, é "remarcado"
  assert.equal(A.situacaoDoAtraso(dela("c")[0], { ...c, prazo: HOJE }, HOJE), "remarcado");
});

teste("desfazer o fazer hoje devolve a data de antes, e a tarefa só sai do plano quando é para sair", () => {
  const t = tarefa("a", { prazo: "2026-11-10", lembrarEm: "2026-11-11", passos: [passo("p", "2026-11-12")] });
  const lote = A.loteDoDia(null, [t], HOJE);
  const [cheia] = aplicar([t], lote.itens, { tipo: "hoje", data: HOJE });
  const item = (tipo) => lote.itens.find((i) => i.tipo === tipo);
  const x = A.semFazerHoje(cheia, item("passo"), false);
  assert.deepEqual([passosDe(x)[0].prazo, x.prazo, x.focoEm], ["2026-11-12", HOJE, HOJE]);
  const y = A.semFazerHoje(x, item("prazo"), true);
  assert.deepEqual([y.prazo, y.focoEm, y.lembrarEm], ["2026-11-10", null, "2026-11-11"]);
  assert.deepEqual(lote.itens.map((i) => A.situacaoDoAtraso(i, y, HOJE)), ["pendente", "pendente", "pendente"]);
});

teste("o lote guardado é entrada não confiável", () => {
  const bom = A.loteDoDia(null, muitas, HOJE);
  assert.deepEqual(A.normalizarLote(JSON.parse(JSON.stringify(bom))), bom);
  for (const ruim of [null, 7, [], { v: 2, data: HOJE }, { v: 1, data: "2026-13-40" }]) assert.equal(A.normalizarLote(ruim), null);
  const l = A.normalizarLote({ v: 1, data: HOJE, itens: [{ tipo: "tarefa", tarefaId: "a", era: HOJE }, { tipo: "prazo", tarefaId: "../x", era: HOJE }, { tipo: "passo", tarefaId: "a", era: HOJE }, { tipo: "prazo", tarefaId: "a", era: "ontem" }, { tipo: "prazo", tarefaId: "a", era: "2026-11-10" }, { tipo: "prazo", tarefaId: "a", era: "2026-11-11" }], vistos: [{ chave: 3, data: HOJE }, { chave: "prazo:a", data: "x" }] });
  assert.deepEqual(l, { v: 1, data: HOJE, itens: [{ tipo: "prazo", tarefaId: "a", era: "2026-11-10" }], vistos: [] });
});

// ---------- o plano e o fechamento sem o Copilot ----------

const AGORA = "2026-11-18T11:30:00.000Z";

teste("começar o dia sem o Copilot deixa um plano de hoje, com o combinado de ontem; sem foco, não há plano", () => {
  const ts = [tarefa("a", { focoEm: HOJE, passos: [passo("p1", null)] }), tarefa("b", { focoEm: HOJE })];
  const p = D.planoAMao(null, ts, ts, HOJE, [{ tarefaId: "b", oQue: "Fechar o texto", porQue: "Ficou pela metade" }], AGORA);
  assert.deepEqual(p.itens, [{ tarefaId: "a", oQue: "", porQue: "", inicio: null, fim: null }, { tarefaId: "b", oQue: "Fechar o texto", porQue: "Ficou pela metade", inicio: null, fim: null }]);
  assert.deepEqual([p.data, p.feitoEm, p.resumo, p.refeitoEm], [HOJE, AGORA, "", undefined]);
  assert.deepEqual(D.normalizarPlanoDoDia(p), p);
  assert.equal(D.planoAMao(null, [], ts, HOJE, [], AGORA), null);
  // o texto copiado diz o próximo passo de agora
  assert.match(D.textoDoPlanoDoDia(p, ts), /1\. Tarefa a\. Passo p1\n2\. Tarefa b\. Fechar o texto/);
});

teste("rever o plano do Copilot mantém o que ele escreveu: muda só quem entra e quem sai", () => {
  const ts = [tarefa("a", { focoEm: HOJE }), tarefa("b"), tarefa("c", { focoEm: HOJE }), tarefa("d", { status: "concluida" })];
  const item = (id) => ({ tarefaId: id, oQue: `Fazer ${id}`, porQue: "Motivo", inicio: "10:00", fim: "11:00" });
  const antes = { v: 1, data: HOJE, feitoEm: "2026-11-18T09:00:00.000Z", resumo: "Dia cheio", alertas: ["Atenção"], itens: [item("d"), item("a"), item("b")], depois: [{ tarefaId: "c", motivo: "Não cabe" }] };
  const p = D.planoAMao(antes, [ts[0], ts[2]], ts, HOJE, [], AGORA);
  assert.deepEqual(p.itens.map((i) => i.tarefaId), ["d", "a", "c"]);
  assert.deepEqual([p.itens[1].oQue, p.resumo, p.feitoEm, p.refeitoEm], ["Fazer a", "Dia cheio", antes.feitoEm, AGORA]);
  assert.deepEqual(p.depois, [{ tarefaId: "b", motivo: "" }]);
  // nada mudou, nada se grava; e o plano de ontem não conta
  assert.equal(D.planoAMao(antes, [ts[0], { id: "b" }], ts, HOJE, [], AGORA), antes);
  assert.equal(D.planoAMao({ ...antes, data: "2026-11-17" }, [ts[0]], ts, HOJE, [], AGORA).resumo, "");
});

teste("fechar o dia sem o Copilot deixa o fechamento; se ele já tinha fechado, o que ele escreveu fica", () => {
  const f = F.fechamentoAMao(null, [{ id: "a" }], HOJE, "2026-11-19", AGORA);
  assert.deepEqual(F.normalizarFechamentoDoDia(f), f);
  assert.equal(F.diaFechado(f, HOJE), true);
  assert.equal(F.textoDaDailyDoCopilot(f), "");
  const ts = [tarefa("a"), tarefa("b")];
  assert.deepEqual(F.itensDeixados(F.fechamentoDeAntes(f, "2026-11-19"), ts).map((i) => i.tarefaId), ["a"]);
  const doCopilot = { ...f, resumo: "Bom dia", daily: { fiz: ["X"], vouFazer: [], impedimentos: [] }, amanha: [{ tarefaId: "a", oQue: "Fechar", porQue: "Prazo" }], depois: [{ tarefaId: "b", motivo: "Sem pressa" }] };
  const g = F.fechamentoAMao(doCopilot, [{ id: "b" }, { id: "a" }], HOJE, "2026-11-19", AGORA);
  assert.deepEqual([g.resumo, g.daily.fiz, g.amanha.map((i) => i.oQue), g.depois], ["Bom dia", ["X"], ["Fechar", ""], []]);
});

console.log(falhas ? `\n${falhas} de ${total} falharam` : `\nTudo certo: ${total} testes.`);
process.exit(falhas ? 1 : 0);
