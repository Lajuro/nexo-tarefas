// Testes de como foi cada bloco (4.2): lib/desfecho.ts (Fiz, Continuar, Não deu, para onde o bloco vai e planejado x feito).
// Uso: node testes/desfecho.test.mjs
// (Node 22.18+ importa .ts direto; em versões mais antigas: node --experimental-strip-types testes/desfecho.test.mjs)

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

const D = await import("../lib/desfecho.ts");
const J = await import("../lib/jornada.ts");
const L = await import("../lib/lancamentos.ts");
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

// ---------- cenário: quarta 11/11/2026, entrada às 08:00 (sai às 17:00 com 1h de pausa) ----------

const HOJE = "2026-11-11";
const AMANHA = "2026-11-12";
const m = J.emMinutos;
const bl = (id, inicio, fim, titulo, extra = {}) => T.normalizarBloco({ id, inicio, fim, titulo, tipo: "atividade", ...extra });
const dia = (data, blocos, ponto = {}) => T.normalizarDiaDaJornada({ id: data, tipo: "dia", data, planejado: true, blocos, ponto: { entrada: null, saida: null, pausas: [], ...ponto }, jornadaMin: 480, pausaMin: 60 });
const itens = (...dias) => [T.normalizarConfigDaJornada({ id: "config", tipo: "config" }), ...dias];
const ler = (items) => J.lerJornada({ rev: 1, items });
const rodar = (items, pedido) => {
  const j = ler(items);
  const plano = D.planoDoDesfecho(j, { data: HOJE, hoje: HOJE, ...pedido });
  const novos = L.comVariosDias(items, plano.datas, (d) => plano.aplicar(d, j.config));
  return { plano, items: novos, j: ler(novos), de: (data) => J.blocosDoDia(ler(novos), data).blocos };
};
const horas = (l) => l.map((b) => `${b.inicio}-${b.fim} ${b.titulo}`);

const chamados = bl("a", "10:00", "11:00", "Chamados");
const almoco = bl("p", "12:00", "13:00", "Almoço", { tipo: "pausa" });
const relatorio = bl("r", "13:00", "15:00", "Relatório", { tipo: "tarefa", tarefaId: "t1" });
const reuniao = bl("u", "15:00", "15:30", "Alinhamento", { reuniao: { participantes: ["Marina"], tarefaId: null } });
const base = () => itens(dia(HOJE, [chamados, almoco, relatorio, reuniao], { entrada: "08:00" }));

teste("situação: pausa, feito, não deu, sem resposta, agora e por vir", () => {
  const s = (b, agora) => D.situacaoDoBloco(b, agora);
  assert.equal(s(almoco, m("14:00")), "pausa");
  assert.equal(s({ ...chamados, feito: true }, m("14:00")), "feito");
  assert.equal(s({ ...chamados, naoDeu: { em: "x" } }, m("14:00")), "nao_deu");
  assert.equal(s(chamados, m("11:00")), "sem_resposta");
  assert.equal(s(chamados, m("10:59")), "agora");
  assert.equal(s(chamados, m("09:00")), "por_vir");
  assert.equal(s(chamados, null), "sem_resposta");
});

teste("sem resposta: só o que terminou, do mais antigo para o mais novo, sem as pausas", () => {
  assert.deepEqual(D.blocosSemResposta([reuniao, relatorio, almoco, chamados], m("15:10")).map((b) => b.id), ["a", "r"]);
});

teste("fiz: o bloco fica cumprido e o resto do dia não muda", () => {
  const r = rodar(base(), { bloco: chamados, desfecho: "fiz", agora: m("11:05") });
  assert.equal(r.de(HOJE).find((b) => b.id === "a").feito, true);
  assert.equal(r.de(HOJE).length, 4);
  assert.deepEqual(r.plano.datas, [HOJE]);
});

teste("não deu: o bloco fica no dia e a cópia entra no próximo horário livre de hoje", () => {
  const r = rodar(base(), { bloco: chamados, desfecho: "nao_deu", agora: m("11:05") });
  // 11:15 a 12:00 é pouco para 1h; o primeiro vago de 1h é depois da reunião
  assert.deepEqual(horas(r.de(HOJE)), ["10:00-11:00 Chamados", "12:00-13:00 Almoço", "13:00-15:00 Relatório", "15:00-15:30 Alinhamento", "15:30-16:30 Chamados"]);
  const [velho, , , , novo] = r.de(HOJE);
  assert.equal(velho.feito, false);
  assert.deepEqual(velho.naoDeu.para, { data: HOJE, blocoId: novo.id });
  assert.notEqual(novo.id, "a");
  assert.equal(novo.naoDeu, undefined);
  assert.match(r.plano.texto, /“Chamados” foi para hoje às 15:30/);
  assert.equal(D.paraOndeFoi(r.j, velho).bloco.id, novo.id);
});

teste("não deu e não cabe mais hoje: vai para o próximo dia de expediente, no começo do dia", () => {
  const r = rodar(base(), { bloco: relatorio, desfecho: "nao_deu", agora: m("15:40") });
  assert.deepEqual(r.plano.datas, [HOJE, AMANHA]);
  assert.deepEqual(horas(r.de(AMANHA)), ["08:00-10:00 Relatório"]);
  assert.equal(r.de(AMANHA)[0].tarefaId, "t1");
  assert.match(r.plano.texto, /foi para amanhã às 08:00/);
  // sexta: pula o fim de semana
  const sexta = "2026-11-13";
  const items = itens(dia(sexta, [relatorio], { entrada: "08:00" }));
  const s = rodar(items, { data: sexta, hoje: sexta, bloco: relatorio, desfecho: "nao_deu", agora: m("16:00") });
  assert.deepEqual(s.plano.datas, [sexta, "2026-11-16"]);
  assert.match(s.plano.texto, /em 16\/11 às 08:00/);
});

teste("não deu: respeita o que já está marcado no dia do destino e a saída batida de hoje", () => {
  const items = itens(dia(HOJE, [relatorio], { entrada: "08:00", saida: "15:30" }), dia(AMANHA, [bl("x", "08:00", "09:30", "Planejamento")]));
  const r = rodar(items, { bloco: relatorio, desfecho: "nao_deu", agora: m("15:35") });
  assert.deepEqual(horas(r.de(AMANHA)), ["08:00-09:30 Planejamento", "09:30-11:30 Relatório"]);
});

teste("não deu numa atividade que se repete: não duplica a de amanhã (o dia padrão usa o mesmo id)", () => {
  const items = [T.normalizarConfigDaJornada({ id: "config", tipo: "config", padrao: { 3: [bl("a", "16:00", "17:00", "Chamados")], 4: [bl("a", "10:00", "11:00", "chamados")] } })];
  const r = rodar(items, { bloco: J.blocosDoDia(ler(items), HOJE).blocos[0], desfecho: "nao_deu", agora: m("18:30") });
  assert.deepEqual(r.plano.datas, [HOJE]);
  assert.equal(r.j.dias.has(AMANHA), false);
  assert.equal(r.de(HOJE)[0].naoDeu.para, null);
  assert.match(r.plano.texto, /Já tem outro marcado amanhã às 10:00/);
});

teste("não deu: reunião não é remarcada sozinha; sem remarcar só marca", () => {
  const r = rodar(base(), { bloco: reuniao, desfecho: "nao_deu", agora: m("15:40") });
  assert.equal(r.de(HOJE).length, 4);
  assert.ok(r.de(HOJE).find((b) => b.id === "u").naoDeu);
  assert.match(r.plano.texto, /Quando remarcarem/);
  const s = rodar(base(), { bloco: chamados, desfecho: "nao_deu", agora: m("11:05"), remarcar: false });
  assert.equal(s.de(HOJE).length, 4);
  assert.equal(s.de(HOJE)[0].naoDeu.para, null);
});

teste("continuar com o horário livre: o próprio bloco ganha 30 min; com pouco espaço, vai até o próximo bloco", () => {
  const r = rodar(base(), { bloco: chamados, desfecho: "continuar", agora: m("11:02") });
  assert.deepEqual(horas(r.de(HOJE))[0], "10:00-11:35 Chamados");
  assert.equal(r.de(HOJE)[0].feito, false);
  const apertado = itens(dia(HOJE, [chamados, bl("z", "11:20", "12:00", "E-mails")], { entrada: "08:00" }));
  assert.equal(rodar(apertado, { bloco: chamados, desfecho: "continuar", agora: m("11:00") }).de(HOJE)[0].fim, "11:20");
});

teste("continuar com outro bloco logo depois: esta parte fica cumprida e mais 30 min entram no próximo vago", () => {
  const r = rodar(base(), { bloco: relatorio, desfecho: "continuar", agora: m("15:00") });
  assert.deepEqual(horas(r.de(HOJE)).at(-1), "15:30-16:00 Relatório");
  assert.equal(r.de(HOJE).find((b) => b.id === "r").feito, true);
  assert.equal(r.de(HOJE).at(-1).feito, false);
  assert.match(r.plano.texto, /continua às 15:30, por 30 min/);
});

teste("continuar no fim do expediente: fica para o próximo dia", () => {
  const tarde = bl("t", "16:00", "17:00", "Revisão");
  const items = itens(dia(HOJE, [tarde], { entrada: "08:00" }));
  const r = rodar(items, { bloco: tarde, desfecho: "continuar", agora: m("17:20") });
  assert.deepEqual(horas(r.de(AMANHA)), ["08:00-08:30 Revisão"]);
});

teste("aplicar de novo sobre uma versão mais nova do dia não duplica a cópia nem perde o que mudou", () => {
  const items = base();
  const j = ler(items);
  const plano = D.planoDoDesfecho(j, { data: HOJE, hoje: HOJE, bloco: chamados, desfecho: "nao_deu", agora: m("11:05") });
  const uma = L.comVariosDias(items, plano.datas, (d) => plano.aplicar(d, j.config));
  const outra = L.comVariosDias(uma, [HOJE], (d) => J.comBloco(d, j.config, { ...d.blocos.find((b) => b.id === "a"), nota: "de outra aba" }));
  const duas = L.comVariosDias(outra, plano.datas, (d) => plano.aplicar(d, j.config));
  const bs = J.blocosDoDia(ler(duas), HOJE).blocos;
  assert.equal(bs.filter((b) => b.titulo === "Chamados").length, 2);
  assert.equal(bs.find((b) => b.id === "a").nota, "de outra aba");
});

teste("planejado e feito: conta blocos e minutos sem as pausas", () => {
  const f = D.planejadoEFeito([{ ...chamados, feito: true }, almoco, { ...relatorio, naoDeu: { em: "x" } }, reuniao, bl("f", "16:00", "17:00", "Fim")], m("16:10"));
  assert.deepEqual([f.total, f.minutos, f.minutosFeitos], [4, 60 + 120 + 30 + 60, 60]);
  assert.deepEqual([f.feitos, f.naoDeu, f.semResposta, f.porVir].map((l) => l.map((b) => b.id)), [["a"], ["r"], ["u"], ["f"]]);
});

teste("o campo gravado: bloco feito e pausa não têm \"não deu\", destino torto vira null e o horário fica livre", () => {
  const nd = { em: "2026-11-11T14:00:00.000Z", para: { data: AMANHA, blocoId: "blx" } };
  assert.deepEqual(bl("n", "09:00", "10:00", "X", { naoDeu: nd }).naoDeu, nd);
  assert.equal(bl("n", "09:00", "10:00", "X", { naoDeu: nd, feito: true }).naoDeu, undefined);
  assert.equal(bl("n", "09:00", "10:00", "X", { naoDeu: nd, tipo: "pausa" }).naoDeu, undefined);
  assert.equal(bl("n", "09:00", "10:00", "X", { naoDeu: { ...nd, para: { data: "2026-13-40", blocoId: "../x" } } }).naoDeu.para, null);
  assert.equal("naoDeu" in bl("n", "09:00", "10:00", "X", { naoDeu: "sim" }), false);
  assert.deepEqual(J.proximoVago([bl("n", "09:00", "10:00", "X", { naoDeu: nd })], m("09:00"), 60), { inicio: m("09:00"), fim: m("10:00") });
  assert.equal(L.comPlanoCopiado(J.diaVazio(AMANHA), [bl("n", "09:00", "10:00", "X", { naoDeu: nd })]).blocos[0].naoDeu, undefined);
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
