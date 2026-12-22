// Testes dos lançamentos (4.1): lib/lancamentos.ts (o que falta lançar, a hora de sair antes de entrar, vários dias de
// uma vez, o plano que anda e o mês em CSV) e lib/feriados.ts.
// Uso: node testes/lancamentos.test.mjs
// (Node 22.18+ importa .ts direto; em versões mais antigas: node --experimental-strip-types testes/lancamentos.test.mjs)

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

const J = await import("../lib/jornada.ts");
const L = await import("../lib/lancamentos.ts");
const F = await import("../lib/feriados.ts");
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

// 2026-12-22 é terça; 2026-12-25 (sexta) é Natal
const HOJE = "2026-12-22";
const config = (extra = {}) => ({ id: "config", ...extra });
const dia = (data, extra = {}) => ({ id: data, ...extra });
const ponto = (entrada, saida = null, pausas = []) => ({ entrada, saida, pausas });
const jornada = (...items) => J.lerJornada({ rev: 1, items: items.map(T.normalizarItemDaJornada) });
const D = (data, extra = {}) => T.normalizarDiaDaJornada(dia(data, extra));
const C = T.normalizarConfigDaJornada(null);
const m = J.emMinutos;
const datas = (l) => l.map((x) => x.data);

teste("feriados nacionais: os fixos, a Sexta-feira Santa e a Consciência Negra só desde 2024", () => {
  assert.equal(F.pascoa(2024), "2024-03-31");
  assert.equal(F.pascoa(2026), "2026-04-05");
  assert.equal(F.pascoa(2038), "2038-04-25");
  assert.equal(F.feriadoEm("2026-04-03"), "Sexta-feira Santa");
  assert.equal(F.feriadoEm("2024-03-29"), "Sexta-feira Santa");
  assert.equal(F.feriadoEm("2026-12-25"), "Natal");
  assert.equal(F.feriadoEm("2026-11-20"), "Consciência Negra");
  assert.equal(F.feriadoEm("2023-11-20"), null);
  assert.equal(F.feriadoEm("2026-12-24"), null);
  assert.equal(F.feriadosDoAno(2026).size, 10);
  assert.equal(F.feriadoEm("torto"), null);
});

teste("feriado não tem expediente nem dia padrão, a não ser que o dia tenha jornada própria ou o usuário desligue", () => {
  const padrao = { 5: [{ inicio: "08:00", fim: "10:00", titulo: "Chamados", tipo: "atividade" }] };
  const j = jornada(config({ padrao }));
  assert.equal(J.esperadoNoDia(j.config, undefined, "2026-12-25"), 0);
  assert.equal(J.blocosDoDia(j, "2026-12-25").blocos.length, 0);
  assert.equal(J.blocosDoDia(j, "2026-12-18").blocos.length, 1);
  const trabalhou = jornada(config({ padrao }), dia("2026-12-25", { jornadaMin: 480 }));
  assert.equal(J.esperadoNoDia(trabalhou.config, trabalhou.dias.get("2026-12-25"), "2026-12-25"), 480);
  assert.equal(J.blocosDoDia(trabalhou, "2026-12-25").blocos.length, 1);
  const sem = jornada(config({ padrao, feriados: false }));
  assert.equal(J.esperadoNoDia(sem.config, undefined, "2026-12-25"), 480);
  // entrar num feriado: tudo é extra
  assert.equal(J.contarPonto(j.config, J.comEntrada(D("2026-12-25"), "08:00", j.config), "2026-12-25", m("10:00")).extra, 120);
  // um dia antigo já lançado num feriado não muda de saldo: a jornada dele foi fixada na entrada
  const antigo = D("2026-11-20", { ponto: ponto("08:00", "17:00", [{ inicio: "12:00", fim: "13:00" }]), jornadaMin: 480, pausaMin: 60 });
  assert.equal(J.contarPonto(j.config, antigo, "2026-11-20", null).saldo, 0);
});

teste("o que falta lançar: só dia de trabalho que passou, desde o primeiro com entrada", () => {
  const j = jornada(
    dia("2026-12-14", { ponto: ponto("08:00", "17:00") }), // segunda
    dia("2026-12-16", { folga: true }),
    dia("2026-12-17", { ponto: ponto("08:00") }),
    dia("2026-12-21", { planejado: true, blocos: [] }), // só tem plano: continua faltando
  );
  assert.deepEqual(L.diasParaLancar(j, HOJE), [
    { data: "2026-12-15", situacao: "faltando" },
    { data: "2026-12-17", situacao: "sem-saida" },
    { data: "2026-12-18", situacao: "faltando" },
    { data: "2026-12-21", situacao: "faltando" },
  ]);
  assert.deepEqual(datas(L.diasParaLancar(j, HOJE, { de: "2026-12-16", ate: "2026-12-18" })), ["2026-12-17", "2026-12-18"]);
  const s = (d) => L.situacaoDoDia(j, d, HOJE);
  assert.equal(s("2026-12-14"), "lancado");
  assert.equal(s("2026-12-11"), "antes", "antes do primeiro lançamento ninguém deve nada");
  assert.equal(s("2026-12-16"), "folga");
  assert.equal(s("2026-12-19"), "livre");
  assert.equal(s(HOJE), "hoje");
  assert.equal(s("2026-12-23"), "futuro");
  assert.equal(s("2026-12-25"), "feriado");
  assert.equal(L.situacaoDoDia(jornada(dia(HOJE, { ponto: ponto("08:00") })), HOJE, HOJE), "andamento");
  // o banco de horas não mudou: dia faltando não desconta
  assert.equal(J.bancoDeHoras(j, "2026-12-20", HOJE).semana.dias, 1);
});

teste("quem nunca lançou não deve nada, e dá para começar a contar de outro dia", () => {
  assert.deepEqual(L.diasParaLancar(jornada(), HOJE), []);
  assert.deepEqual(L.diasParaLancar(jornada(dia("2026-12-01", { planejado: true })), HOJE), []);
  const itens = [dia("2026-12-01", { ponto: ponto("08:00") })];
  assert.equal(L.diasParaLancar(jornada(...itens), HOJE).length, 15);
  assert.deepEqual(L.diasParaLancar(jornada(config({ lancarDesde: HOJE }), ...itens), HOJE), []);
  assert.deepEqual(datas(L.diasParaLancar(jornada(config({ lancarDesde: "2026-12-18" }), ...itens), HOJE)), ["2026-12-18", "2026-12-21"]);
  // início muito antigo não percorre décadas
  assert.ok(L.diasParaLancar(jornada(config({ lancarDesde: "1990-01-01" })), HOJE).length < 600);
});

teste("a hora de sair antes de entrar, e o caminho de volta", () => {
  assert.equal(J.emHora(L.saidaPara(m("08:12"), 480, 60)), "17:12");
  assert.equal(J.emHora(L.entradaPara(m("17:12"), 480, 60)), "08:12");
  assert.ok(L.entradaPara(m("06:00"), 480, 60) < 0);
  const c = L.cenariosDeSaida({ entrada: m("08:00"), esperado: 480, pausa: 60, pausaDoPlano: 60, trabalhoNoPlano: 540, saldoDaSemana: 35 });
  assert.deepEqual(c.map((x) => [x.chave, J.emHora(x.saida), x.diferenca]), [["plano", "18:00", 60], ["semana", "16:25", -35]]);
  // semana devendo: sai mais tarde
  assert.equal(J.emHora(L.cenariosDeSaida({ entrada: 480, esperado: 480, pausa: 60, trabalhoNoPlano: 300, saldoDaSemana: -30 })[0].saida), "17:30");
  // plano menor que a jornada e semana zerada: nada a acrescentar
  assert.deepEqual(L.cenariosDeSaida({ entrada: 480, esperado: 480, pausa: 60, trabalhoNoPlano: 300, saldoDaSemana: 0 }), []);
  // dia sem expediente: a saída é a do plano, só com as pausas do plano
  assert.deepEqual(L.cenariosDeSaida({ entrada: 540, esperado: 0, pausa: 60, pausaDoPlano: 0, trabalhoNoPlano: 120, saldoDaSemana: 50 }), [{ chave: "plano", saida: 660, diferenca: 0, valor: 120 }]);
  // o que passa da meia-noite, ou um saldo maior que o dia, não vira conselho
  assert.deepEqual(L.cenariosDeSaida({ entrada: m("15:00"), esperado: 480, pausa: 60, trabalhoNoPlano: 600, saldoDaSemana: 900 }), []);
});

teste("e se eu sair às: o saldo com o que já está registrado", () => {
  const d = D(HOJE, { ponto: ponto("08:00", null, [{ inicio: "12:00", fim: "13:00" }]), jornadaMin: 480, pausaMin: 60 });
  assert.equal(L.saldoSaindoAs(C, d, "16:00"), -60);
  assert.equal(L.saldoSaindoAs(C, d, "17:30"), 30);
  assert.equal(L.saldoSaindoAs(C, d, "07:00"), null);
  assert.equal(L.saldoSaindoAs(C, d, "torto"), null);
  const semPausa = D(HOJE, { ponto: ponto("08:00"), jornadaMin: 480, pausaMin: 60 });
  assert.equal(L.saldoSaindoAs(C, semPausa, "17:00"), 0, "sem pausa registrada, a planejada é descontada");
});

teste("lançar um dia que passou: a pausa pela duração é sempre tirada, e a com horário não se perde", () => {
  const l = { entrada: "08:00", saida: "17:30", pausaMin: 90 };
  const d = L.comLancamento(D("2026-12-15"), C, l);
  assert.equal(d.pausaInformada, true);
  assert.equal(d.jornadaMin, 480);
  assert.deepEqual(d.ponto.pausas, [], "o app não inventa a que horas foi a pausa");
  assert.equal(J.contarPonto(C, d, d.data, null).saldo, 0);
  // meio período: a regra das 6 horas não vale para a pausa informada
  const curto = L.contaDoLancamento(C, D("2026-12-15"), { entrada: "08:00", saida: "12:00", pausaMin: 15 });
  assert.equal(curto.trabalhado, 225);
  assert.equal(curto.pausaInformada, true);
  // e com o desconto automático desligado também
  assert.equal(L.contaDoLancamento(T.normalizarConfigDaJornada({ descontarPausa: false }), D("2026-12-15"), l).trabalhado, 480);
  assert.equal(L.contaDoLancamento(C, D("2026-12-15"), { ...l, pausaMin: 0 }).trabalhado, 570, "zero é zero, não a planejada");
  // dia com pausa de verdade: ela fica, e a duração é ignorada
  const comPausa = L.comLancamento(D("2026-12-17", { ponto: ponto("08:00", null, [{ inicio: "12:00", fim: "12:40" }, { inicio: "16:50", fim: null }]), pausaMin: 60, jornadaMin: 480 }), C, { entrada: "08:00", saida: "17:00", pausaMin: 60 });
  assert.equal(comPausa.pausaInformada, false);
  assert.equal(J.contarPonto(C, comPausa, comPausa.data, null).pausas, 50);
  // folga que virou dia trabalhado
  assert.equal(L.comLancamento(D("2026-12-15", { folga: true }), C, l).folga, false);
  for (const torto of [{ ...l, saida: "" }, { ...l, saida: "07:00" }, { ...l, pausaMin: 600 }]) {
    assert.ok(L.erroDoLancamento(torto));
    assert.equal(L.contaDoLancamento(C, D("2026-12-15"), torto), null);
  }
});

teste("o horário de sempre é a mediana dos dias lançados; com menos de 3, vem da configuração", () => {
  const de = (n, e, s) => dia(`2026-12-${n}`, { ponto: ponto(e, s, [{ inicio: "12:00", fim: "13:00" }]) });
  const h = L.horarioHabitual(jornada(de(14, "08:02", "17:10"), de(15, "08:10", "17:20"), de(16, "11:00", "22:00"), de(17, "08:06", "17:14")), HOJE);
  assert.deepEqual(h, { entrada: "08:10", saida: "17:15", pausaMin: 60, doHistorico: true });
  assert.deepEqual(L.horarioHabitual(jornada(de(14, "10:00", "19:00")), HOJE), { entrada: "08:00", saida: "17:00", pausaMin: 60, doHistorico: false });
  assert.equal(L.horarioHabitual(jornada(config({ padrao: { 1: [{ inicio: "09:30", fim: "10:00", titulo: "A" }] } })), HOJE).entrada, "09:30");
});

teste("folga por período: só dias de trabalho sem entrada, com teto; e o desfazer devolve o que havia", () => {
  const j = jornada(dia("2026-12-22", { ponto: ponto("08:00") }));
  assert.deepEqual(L.diasParaFolga(j, "2026-12-21", "2026-12-28"), ["2026-12-21", "2026-12-23", "2026-12-24", "2026-12-28"]);
  assert.deepEqual(L.diasParaFolga(j, "2026-12-28", "2026-12-21"), []);
  assert.deepEqual(L.diasParaFolga(j, "torto", "2026-12-21"), []);
  assert.equal(L.diasParaFolga(j, "2027-01-01", "2029-01-01").length, L.MAX_DIAS_DE_FOLGA);
  const antes = [T.normalizarDiaDaJornada(dia("2026-12-21", { obs: "nota" }))];
  const depois = L.comVariosDias(antes, ["2026-12-21", "2026-12-23"], (d) => L.comFolga(d, true, "férias"));
  assert.deepEqual(depois.map((d) => [d.id, d.folga, d.obs]), [["2026-12-21", true, "férias"], ["2026-12-23", true, "férias"]]);
  const volta = L.comDiasDeAntes(depois, new Map([["2026-12-21", antes[0]], ["2026-12-23", undefined]]));
  assert.deepEqual(volta.map((d) => [d.id, d.folga, d.obs, d.pausaInformada]), [["2026-12-21", false, "nota", false], ["2026-12-23", false, "", false]]);
});

teste("o plano anda junto com a entrada: reunião e bloco cumprido ficam", () => {
  const b = (id, inicio, fim, extra = {}) => ({ id, inicio, fim, titulo: id, tipo: "atividade", ...extra });
  const d = D(HOJE, { planejado: true, blocos: [b("feito", "07:00", "08:00", { feito: true }), b("a", "08:00", "10:00"), b("reuniao", "10:00", "11:00", { reuniao: { participantes: [] } }), b("almoco", "12:00", "13:00", { tipo: "pausa" })] });
  assert.equal(L.inicioDoPlano(d.blocos), 480);
  const n = L.comPlanoDeslocado(d, C, 25);
  assert.deepEqual(Object.fromEntries(n.blocos.map((x) => [x.id, x.inicio])), { feito: "07:00", a: "08:25", reuniao: "10:00", almoco: "12:25" });
  assert.equal(L.comPlanoDeslocado(d, C, 700), null, "não cabe no dia");
  assert.equal(L.comPlanoDeslocado(d, C, 0), null);
  const copia = L.comPlanoCopiado(D("2026-12-23"), [{ ...d.blocos[0], tarefaId: "t1", tipo: "tarefa", registroId: "r1" }]);
  assert.equal(copia.planejado, true);
  assert.equal(copia.blocos[0].feito, false);
  assert.equal(copia.blocos[0].registroId, undefined);
  assert.notEqual(copia.blocos[0].id, "feito");
});

teste("próximo dia com expediente pula fim de semana, folga e feriado; horários vagos", () => {
  assert.equal(L.proximoDiaComExpediente(jornada(), "2026-12-24"), "2026-12-28");
  assert.equal(L.proximoDiaComExpediente(jornada(dia("2026-12-23", { folga: true })), HOJE), "2026-12-24");
  const b = (inicio, fim) => T.normalizarBloco({ inicio, fim, titulo: "x" });
  assert.deepEqual(L.horariosVagos([b("09:00", "10:00"), b("09:30", "11:00"), b("11:10", "12:00")], 480, 780).map((v) => [J.emHora(v.inicio), J.emHora(v.fim)]), [["08:00", "09:00"], ["12:00", "13:00"]]);
  assert.deepEqual(L.horariosVagos([], 480, 540), [{ inicio: 480, fim: 540 }]);
});

teste("semanas do mês e o resumo de um período", () => {
  const s = L.semanasDoMes("2026-12-10");
  assert.equal(s.length, 5);
  assert.deepEqual(s[0].slice(0, 2), [null, "2026-12-01"]);
  assert.equal(s[4][3], "2026-12-31");
  assert.equal(s[4][4], null);
  const j = jornada(config({ padrao: { 1: [{ inicio: "08:00", fim: "10:00", titulo: "A" }], 5: [{ inicio: "08:00", fim: "10:00", titulo: "A" }] } }), dia("2026-12-21", { ponto: ponto("08:00", "17:30") }));
  const r = L.resumoDeDias(j, J.semanaDe(HOJE), HOJE);
  assert.deepEqual([r.lancados, r.uteis, r.trabalhado, r.saldo, r.planejado, r.paraLancar], [1, 4, 510, 30, 120, 0]);
});

teste("o mês em texto e em CSV dizem o que falta, e texto do usuário não vira fórmula na planilha", () => {
  const j = jornada(dia("2026-12-17", { ponto: ponto("08:00", "17:30"), obs: '=HYPERLINK("x")' }));
  const t = L.textoDoMes(j, HOJE, HOJE);
  assert.ok(t.endsWith("Dias sem lançar: 18/12 (sex), 21/12 (seg)"), t);
  assert.ok(!L.textoDoMes(jornada(), HOJE, HOJE).includes("sem lançar"));
  const linhas = L.csvDoMes(j, HOJE, HOJE).split("\r\n");
  assert.ok(linhas[0].startsWith("\ufeffData;Dia;"));
  assert.equal(linhas[17], `17/12/2026;qui;Lançado;08:00;17:30;1,00;8,50;8,00;0,50;"'=HYPERLINK(""x"")"`);
  assert.equal(linhas[18].split(";")[2], "Não lançado");
  assert.equal(linhas[25].split(";")[2], "Natal");
  assert.equal(linhas.length, 33);
});

teste("a régua da jornada: o que foi, o que falta, a pausa prevista e o que passou", () => {
  const t = (e) => L.trechosDaJornada({ pausas: [], pausaPrevista: 60, ...e }).map((x) => `${x.tipo} ${J.emHora(x.de)}-${J.emHora(x.ate)}`);
  assert.deepEqual(t({ entrada: 480, feitoAte: 480, ate: 1020, fimDaJornada: 1020 }), ["falta 08:00-12:00", "pausa-prevista 12:00-13:00", "falta 13:00-17:00"]);
  assert.deepEqual(t({ entrada: 480, feitoAte: 600, ate: 1020, fimDaJornada: 1020, inicioDaPausa: 690 }), ["trabalho 08:00-10:00", "falta 10:00-11:30", "pausa-prevista 11:30-12:30", "falta 12:30-17:00"]);
  assert.deepEqual(t({ entrada: 480, feitoAte: 1080, ate: 1080, fimDaJornada: 1020, pausas: [{ inicio: "12:00", fim: "13:00" }] }), ["trabalho 08:00-12:00", "pausa 12:00-13:00", "trabalho 13:00-17:00", "extra 17:00-18:00"]);
  // em pausa agora: ela vai até agora
  assert.deepEqual(t({ entrada: 480, feitoAte: 740, ate: 1040, fimDaJornada: 1040, pausas: [{ inicio: "12:00", fim: null }] }), ["trabalho 08:00-12:00", "pausa 12:00-12:20", "falta 12:20-17:20"]);
  assert.deepEqual(t({ entrada: 480, feitoAte: 480, ate: 480, fimDaJornada: null }), []);
  // dia sem jornada: nada é extra na régua, é tudo trabalho
  assert.deepEqual(t({ entrada: 480, feitoAte: 540, ate: 540, fimDaJornada: null, pausaPrevista: 0 }), ["trabalho 08:00-09:00"]);
});

teste("durações digitadas", () => {
  for (const [entra, sai] of [["1h30", 90], ["1:30", 90], ["90", 90], ["1h", 60], ["1", 60], ["45 min", 45], ["0", 0], ["15", 15], ["1h75", null], ["abc", null], ["", null], ["-10", null]])
    assert.equal(L.lerDuracao(entra), sai, entra);
});

teste("normalizadores: desligar vai escrito (o servidor mescla), e quem nunca mexeu continua sem os campos", () => {
  assert.ok(!("pausaInformada" in D(HOJE)));
  assert.equal(D(HOJE, { pausaInformada: false }).pausaInformada, false);
  assert.equal(D(HOJE, { pausaInformada: true }).pausaInformada, false, "sem a duração, não há pausa informada");
  assert.ok(!("feriados" in C) && !("lancarDesde" in C));
  assert.equal(T.normalizarConfigDaJornada({ lancarDesde: null }).lancarDesde, null);
  assert.equal(T.normalizarConfigDaJornada({ lancarDesde: "2026-02-31" }).lancarDesde, null);
  assert.equal(T.normalizarConfigDaJornada({ feriados: "sim" }).feriados, undefined);
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
