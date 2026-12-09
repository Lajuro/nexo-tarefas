// Testes dos assistentes do Copilot da 3.35: limpar pendências (lib/limpeza.ts), destravar (lib/destravar.ts),
// planejar a semana (lib/semana.ts) e quebrar uma tarefa (lib/quebrar.ts), mais as peças comuns
// (lib/assistente.ts) e o passo que muda de tarefa (comPassoMovido, lib/passos.ts).
// Para cada um: o prompt, a leitura da resposta colada (inclusive com cara de ataque) e o que é gravado.
// Uso: node testes/assistentes.test.mjs   (Node 22.18+ importa .ts direto)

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

const A = await import("../lib/assistente.ts");
const L = await import("../lib/limpeza.ts");
const D = await import("../lib/destravar.ts");
const S = await import("../lib/semana.ts");
const Q = await import("../lib/quebrar.ts");
const T = await import("../lib/tipos.ts");
const Pa = await import("../lib/passos.ts");
const J = await import("../lib/jornada.ts");
const Pn = await import("../lib/panorama.ts");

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

const dia = (delta) => { const d = new Date(); d.setDate(d.getDate() + delta); return d.toLocaleDateString("sv-SE"); };
const meioDia = (delta) => { const d = new Date(); d.setDate(d.getDate() + delta); d.setHours(12, 0, 0, 0); return d.toISOString(); };
const json = (o) => "Claro, segue:\n\n```json\n" + JSON.stringify(o, null, 2) + "\n```\n";

const t1 = (x = {}) => T.normalizarTarefa({
  id: "t1", titulo: "Adoção da Ferramenta X pelo squad de Pagamentos", status: "em_andamento", prioridade: 7, criadaEm: meioDia(-30), atualizadaEm: meioDia(-1),
  registros: [
    { id: "r1", tipo: "reuniao", data: dia(-20), titulo: "Kickoff", participantes: ["Ana"], anotacoes: "Combinamos o piloto.", criadoEm: meioDia(-20),
      proximosPassos: [
        { id: "p1", texto: "Enviar a documentação de integração", feito: false },
        { id: "p2", texto: "Liberar acesso ao ambiente", feito: false, responsavel: "Bruno", prazo: dia(-2) },
        { id: "p0", texto: "Marcar o kickoff", feito: true },
      ] },
    { id: "r2", tipo: "reuniao", data: dia(-6), titulo: "Ponto de controle", criadoEm: meioDia(-6), anotacoes: "O Bruno liberou o ambiente ontem. Decidimos não fazer o treinamento presencial.",
      proximosPassos: [
        { id: "p3", texto: "Mandar a doc de integração para o squad", feito: false },
        { id: "p4", texto: "ver isso", feito: false },
        { id: "p5", texto: "Organizar o treinamento presencial", feito: false, responsavel: "Ana" },
      ] },
  ],
  ...x,
});
const t2 = (x = {}) => T.normalizarTarefa({
  id: "t2", titulo: "Relatório mensal de vulnerabilidades", status: "a_fazer", prioridade: 5, prazo: dia(3), criadaEm: meioDia(-10), atualizadaEm: meioDia(-2),
  registros: [{ id: "r9", tipo: "nota", data: dia(-4), titulo: "Pedido do gestor", criadoEm: meioDia(-4), proximosPassos: [{ id: "p9", texto: "Mandar a doc de integração para o squad", feito: false }] }],
  ...x,
});
const fechada = () => T.normalizarTarefa({ id: "t3", titulo: "Antiga", status: "concluida", criadaEm: meioDia(-90), registros: [{ id: "rz", tipo: "nota", data: dia(-80), proximosPassos: [{ id: "pz", texto: "Sobra", feito: false }] }] });

// ---------- peças comuns ----------

teste("codigo: aceita [P3], p3, P 3 e o número; recusa outra letra e lixo", () => {
  assert.equal(A.codigo("[P3]", "P"), "P3");
  assert.equal(A.codigo("p12", "P"), "P12");
  assert.equal(A.codigo(" P 7 ", "P"), "P7");
  assert.equal(A.codigo(4, "P"), "P4");
  assert.equal(A.codigo("T3", "P"), "");
  assert.equal(A.codigo("P0", "P"), "");
  assert.equal(A.codigo("P1; DROP", "P"), "");
  assert.equal(A.codigo({ a: 1 }, "P"), "");
  assert.equal(A.codigo("__proto__", "N"), "");
});

teste("lerRaiz: vazio, o próprio prompt, JSON cortado, sem JSON e resposta de outro pedido", () => {
  assert.equal(A.lerRaiz("", "limpeza").ok, false);
  assert.match(A.lerRaiz("Parte 1 de 3\nblá", "limpeza").erro, /prompt/);
  assert.match(A.lerRaiz("Você é meu assistente", "limpeza", "Você é meu assistente de organização").erro, /prompt/);
  assert.match(A.lerRaiz('```json\n{ "nexo": "limpeza", "juntar": [', "limpeza").erro, /cortado/);
  assert.match(A.lerRaiz("Não consegui ajudar com isso.", "limpeza").erro, /Não achei o JSON/);
  assert.match(A.lerRaiz(json({ nexo: "panorama", saude: "em_dia" }), "limpeza").erro, /outro pedido \(panorama\)/);
  const ok = A.lerRaiz(json({ nexo: "limpeza", juntar: [] }), "limpeza");
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.raiz.juntar, []);
  assert.equal(A.lerRaiz("x".repeat(A.MAX_RESPOSTA_DO_ASSISTENTE + 1), "limpeza").ok, false);
});

teste("lerRaiz: conserta o que o Copilot costuma errar e aceita a resposta dentro de um campo com o nome do pedido", () => {
  const torto = '```json\n{ "nexo": "destravar", "diagnostico": "linha 1\nlinha 2", "etapas": ["a", "b",], }\n```';
  const lido = A.lerRaiz(torto, "destravar");
  assert.equal(lido.ok, true);
  assert.match(lido.raiz.diagnostico, /linha 1\nlinha 2/);
  assert.equal(A.lerRaiz(JSON.stringify({ semana: { resumo: "x" } }), "semana").raiz.resumo, "x");
});

teste("refDosIds: muda quando a lista muda, é a mesma para a mesma lista", () => {
  assert.equal(A.refDosIds(["a", "b"]), A.refDosIds(["a", "b"]));
  assert.notEqual(A.refDosIds(["a", "b"]), A.refDosIds(["b", "a"]));
  assert.notEqual(A.refDosIds(["a", "b"]), A.refDosIds(["a"]));
  assert.match(A.refDosIds([]), /^n[0-9a-z]+$/);
});

// ---------- limpar pendências ----------

teste("limpeza: os códigos seguem a ordem das tarefas e dos registros; tarefa fechada ou sem passo fica de fora", () => {
  const f = L.passosParaLimpar([t2(), fechada(), t1(), T.normalizarTarefa({ id: "t4", titulo: "Sem passos", status: "a_fazer" })]);
  assert.deepEqual(f.tarefas.map((x) => `${x.apelido}:${x.tarefa.id}`), ["T1:t1", "T2:t2"]);
  assert.deepEqual(f.passos.map((p) => `${p.codigo}:${p.passo.id}`), ["P1:p1", "P2:p2", "P3:p3", "P4:p4", "P5:p5", "P6:p9"]);
  assert.equal(f.ref, L.passosParaLimpar([t1(), t2()]).ref, "a ordem de entrada não muda a conferência");
  assert.notEqual(f.ref, L.passosParaLimpar([t1()]).ref);
});

teste("limpeza: o prompt leva os códigos, o histórico com os passos já feitos, a conferência e o formato", () => {
  const { prompt, faxina } = L.promptLimpeza([t1(), t2()], [{ id: "c1", nome: "Segurança" }]);
  assert.match(prompt, /\[T1\] Adoção da Ferramenta X/);
  assert.match(prompt, /\[P2\] Liberar acesso ao ambiente \(responsável: Bruno; prazo: /);
  assert.match(prompt, /\[P1\] Enviar a documentação de integração \(responsável: eu; anotado em /);
  assert.match(prompt, /Passos já feitos: Marcar o kickoff/);
  assert.match(prompt, /O Bruno liberou o ambiente ontem/);
  assert.ok(prompt.includes(`"ref": "${faxina.ref}"`));
  assert.match(prompt, /"nexo": "limpeza"/);
  assert.match(prompt, /de 2 tarefas/);
  assert.match(L.promptLimpeza([t1()], []).prompt, /de uma tarefa/);
  assert.ok(!/—/.test(prompt), "sem travessão");
});

const respostaDaLimpeza = (faxina, extra = {}) => json({
  nexo: "limpeza", ref: faxina.ref,
  juntar: [{ passos: ["P1", "P3"], fica: "P3", motivo: "É o mesmo envio." }],
  reescrever: [{ passo: "P4", texto: "Conferir com a Ana se o piloto começa na segunda", motivo: "Estava vago." }],
  descartar: [{ passo: "P5", motivo: "Em 'Ponto de controle' foi decidido não fazer." }],
  ja_feitos: [{ passo: "[P2]", motivo: "O registro diz que o Bruno liberou." }],
  observacoes: "A lista está enxuta.",
  ...extra,
});

teste("limpeza: lê as quatro ações ligadas aos passos certos", () => {
  const tarefas = [t1(), t2()];
  const { faxina, prompt } = L.promptLimpeza(tarefas, []);
  const l = L.lerLimpeza(respostaDaLimpeza(faxina), faxina, tarefas, prompt);
  assert.equal(l.ok, true, l.erro);
  assert.deepEqual(l.acoes.map((a) => a.chave), ["juntar:P3", "feito:P2", "descartar:P5", "reescrever:P4"]);
  const juntar = l.acoes[0];
  assert.equal(juntar.passo.passo.id, "p3");
  assert.deepEqual(juntar.saem.map((p) => p.passo.id), ["p1"]);
  assert.equal(l.acoes[3].texto, "Conferir com a Ana se o piloto começa na segunda");
  assert.equal(l.observacoes, "A lista está enxuta.");
  assert.deepEqual(l.avisos, []);
  assert.deepEqual(l.acoes.filter(L.marcadaDeInicio).map((a) => a.tipo), ["juntar", "reescrever"]);
});

teste("limpeza: conferência que não bate recusa; sem conferência avisa e segue", () => {
  const tarefas = [t1(), t2()];
  const { faxina } = L.promptLimpeza(tarefas, []);
  assert.match(L.lerLimpeza(respostaDaLimpeza(faxina, { ref: "nzzz" }), faxina, tarefas).erro, /outra lista de passos/);
  const sem = L.lerLimpeza(respostaDaLimpeza(faxina, { ref: "" }), faxina, tarefas);
  assert.equal(sem.ok, true);
  assert.match(sem.avisos[0], /sem a conferência/);
});

teste("limpeza: não junta passos de tarefas diferentes, não usa o mesmo passo duas vezes e ignora código que não existe", () => {
  const tarefas = [t1(), t2()];
  const { faxina } = L.promptLimpeza(tarefas, []);
  const l = L.lerLimpeza(json({
    nexo: "limpeza", ref: faxina.ref,
    juntar: [{ passos: ["P3", "P6"], fica: "P3" }, { passos: ["P1", "P3"], fica: "P1" }, { passos: ["P1"] }],
    descartar: [{ passo: "P1" }, { passo: "P99" }, { passo: "T1" }, { passo: "P5" }],
    ja_feitos: [{ passo: "P5" }],
    reescrever: [{ passo: "P3", texto: "novo" }, { passo: "P1", texto: "Enviar a documentação revisada" }, { passo: "P4", texto: "  " }, { passo: "P6", texto: "mandar a DOC de integração para o squad!" }],
  }), faxina, tarefas);
  assert.equal(l.ok, true);
  // P3+P6 são de tarefas diferentes: a primeira junção cai. A segunda vale (P1 fica, P3 sai).
  assert.deepEqual(l.acoes.map((a) => a.chave), ["juntar:P1", "feito:P5", "reescrever:P1"]);
  assert.ok(l.avisos.some((a) => /ficaram de fora/.test(a)));
});

teste("limpeza: passo concluído entre copiar e colar sai das propostas, com aviso", () => {
  const { faxina } = L.promptLimpeza([t1(), t2()], []);
  const depois = [Pa.comPassoDescartado(t1(), "r2", "p5"), t2()];
  const l = L.lerLimpeza(respostaDaLimpeza(faxina), faxina, depois);
  assert.ok(!l.acoes.some((a) => a.passo.passo.id === "p5"));
  assert.ok(l.avisos.some((a) => /já não está em aberto/.test(a)));
});

teste("limpeza: aplicar mexe só na tarefa dela, guarda o que saiu e respeita o texto ajustado na prévia", () => {
  const tarefas = [t1(), t2()];
  const { faxina } = L.promptLimpeza(tarefas, []);
  const l = L.lerLimpeza(respostaDaLimpeza(faxina), faxina, tarefas);
  const depois = L.comLimpeza(tarefas[0], l.acoes, { "reescrever:P4": "Perguntar à Ana quando começa o piloto" });
  const r1 = depois.registros.find((r) => r.id === "r1");
  const r2 = depois.registros.find((r) => r.id === "r2");
  assert.deepEqual(T.passosAbertos(depois).map((x) => x.passo.id).sort(), ["p3", "p4"]);
  assert.equal(r1.passosJuntados.length, 1);
  assert.equal(r1.passosJuntados[0].id, "p1");
  assert.deepEqual(r1.passosJuntados[0].juntadoCom, { registroId: "r2", passoId: "p3" });
  assert.equal(r1.proximosPassos.find((p) => p.id === "p2").feito, true);
  assert.equal(r2.passosDescartados[0].id, "p5");
  assert.equal(r2.proximosPassos.find((p) => p.id === "p4").texto, "Perguntar à Ana quando começa o piloto");
  assert.equal(L.comLimpeza(tarefas[1], l.acoes), tarefas[1], "tarefa sem ação é a mesma");
  assert.equal(L.comLimpeza(depois, l.acoes, { "reescrever:P4": "Perguntar à Ana quando começa o piloto" }), depois, "aplicar de novo não muda nada");
  assert.equal(L.resumoDaLimpeza(l.acoes), "1 passo juntado, 1 reescrito, 1 concluído e 1 descartado");
});

teste("limpeza: resposta com cara de ataque não vira ação nem estoura", () => {
  const tarefas = [t1()];
  const { faxina } = L.promptLimpeza(tarefas, []);
  const l = L.lerLimpeza(json({
    nexo: "limpeza", ref: faxina.ref,
    juntar: "tudo", descartar: [null, 3, "P1", { passo: { toString: "x" } }, { passo: "constructor" }],
    reescrever: [{ passo: "P4", texto: "x".repeat(5000), motivo: { a: 1 } }, { passo: "__proto__", texto: "y" }],
    ja_feitos: { passo: "P2" },
  }), faxina, tarefas);
  assert.equal(l.ok, true);
  assert.deepEqual(l.acoes.map((a) => a.chave), ["feito:P2", "reescrever:P4"]);
  assert.equal(l.acoes[1].texto.length, Pa.MAX_TEXTO_DO_PASSO);
  assert.equal(l.acoes[1].motivo, "");
});

// ---------- destravar ----------

const RESPOSTA_DESTRAVAR = json({
  nexo: "destravar",
  diagnostico: "Falta saber quem aprova o acesso.\nSem isso o piloto não anda.",
  etapas: [
    { texto: "Abrir o chamado de acesso com o texto pronto", detalhe: "Use o modelo do último chamado." },
    { texto: "Listar o que o squad precisa testar" },
    "Marcar 30 minutos para revisar a lista",
    { texto: "Nenhum" },
  ],
  depende_de_alguem: [
    { texto: "Liberar acesso ao ambiente", responsavel: "Bruno" },
    { texto: "Confirmar quem aprova o acesso", responsavel: "Ana", prazo: dia(2) },
    { texto: "Data torta", responsavel: "ninguém", prazo: "31/02/2026" },
  ],
  perguntas: [{ pergunta: "Quem aprova o acesso de produção?", para_quem: "Ana" }, { pergunta: "O piloto tem data para acabar?" }],
  se_nao_der: "Pedir ao gestor para escalar.",
});

teste("destravar: o prompt leva o que o usuário escreveu, os passos em aberto para não repetir, as pessoas e o formato", () => {
  const p = D.promptDestravar(t1(), { id: "c1", nome: "Segurança" }, { onde: "Não sei quem aprova o acesso.", tentei: "Perguntei no chat." },
    { tarefas: [t1()], links: [], pessoas: [{ nome: "Ana", papel: "PO do squad" }] });
  assert.match(p, /=== ONDE TRAVEI ===\nNão sei quem aprova o acesso\./);
  assert.match(p, /=== O QUE JÁ TENTEI ===\nPerguntei no chat\./);
  assert.match(p, /- Liberar acesso ao ambiente \(responsável: Bruno; prazo /);
  assert.match(p, /- Ana \(PO do squad\)/);
  assert.match(p, /"nexo": "destravar"/);
  assert.match(D.promptDestravar(t1(), undefined, { onde: "", tentei: "" }, { tarefas: [], links: [] }), /Não sei dizer onde travei/);
});

teste("destravar: lê etapas (texto solto também), pedidos, perguntas e plano B; data que não existe vira sem prazo", () => {
  const l = D.lerDestravar(RESPOSTA_DESTRAVAR);
  assert.equal(l.ok, true, l.erro);
  assert.deepEqual(l.etapas.map((e) => e.texto), ["Abrir o chamado de acesso com o texto pronto", "Listar o que o squad precisa testar", "Marcar 30 minutos para revisar a lista"]);
  assert.equal(l.etapas[0].detalhe, "Use o modelo do último chamado.");
  assert.deepEqual(l.passos.map((p) => [p.texto, p.responsavel, p.prazo]), [
    ["Liberar acesso ao ambiente", "Bruno", null], ["Confirmar quem aprova o acesso", "Ana", dia(2)], ["Data torta", "", null],
  ]);
  assert.deepEqual(l.perguntas.map((p) => p.paraQuem), ["Ana", ""]);
  assert.equal(l.planoB, "Pedir ao gestor para escalar.");
  assert.deepEqual(D.escolhasIniciais(l).perguntas, ["q0"], "só a pergunta com destinatário vem marcada");
});

teste("destravar: resposta vazia ou de outro pedido é erro", () => {
  assert.equal(D.lerDestravar(json({ nexo: "destravar" })).ok, false);
  assert.match(D.lerDestravar(json({ nexo: "semana", dias: [] })).erro, /outro pedido/);
  assert.equal(D.lerDestravar("").ok, false);
});

teste("destravar: as etapas vão para o checklist, o que depende de alguém vira passo e o registro guarda tudo", () => {
  const t = t1({ checklist: [{ id: "ck1", texto: "listar o que o squad precisa testar.", feito: true }] });
  const l = D.lerDestravar(RESPOSTA_DESTRAVAR);
  assert.deepEqual(D.etapasQueJaEstao(t, l), ["e1"]);
  assert.deepEqual(D.passosQueJaEstao(t, l), ["p0"], "o passo que já está em aberto com o Bruno não entra de novo");
  const pedido = { onde: "Não sei quem aprova o acesso.", tentei: "Perguntei no chat." };
  const r = D.comDestravado(t, l, pedido, D.escolhasIniciais(l), [], dia(0));
  assert.equal(r.etapas, 2);
  assert.equal(r.passos, 2);
  assert.deepEqual(r.tarefa.checklist.map((i) => i.texto), ["listar o que o squad precisa testar.", "Abrir o chamado de acesso com o texto pronto", "Marcar 30 minutos para revisar a lista"]);
  assert.equal(r.tarefa.checklist[0].feito, true, "o que já estava feito continua feito");
  const reg = r.tarefa.registros.find((x) => x.id === r.registroId);
  assert.equal(reg.tipo, "nota");
  assert.equal(reg.titulo, "Destravar: Não sei quem aprova o acesso");
  assert.equal(reg.resumoIA, "Falta saber quem aprova o acesso.\nSem isso o piloto não anda.");
  assert.match(reg.anotacoes, /\*\*Onde travei:\*\* Não sei quem aprova o acesso\./);
  assert.match(reg.anotacoes, /1\. Abrir o chamado de acesso com o texto pronto\n   Use o modelo do último chamado\./);
  assert.match(reg.anotacoes, /- Quem aprova o acesso de produção\? \(para Ana\)/);
  assert.match(reg.anotacoes, /\*\*Se não der:\*\* Pedir ao gestor para escalar\./);
  assert.deepEqual(reg.proximosPassos.map((p) => [p.texto, p.responsavel, p.prazo]), [["Confirmar quem aprova o acesso", "Ana", dia(2)], ["Data torta", "", null]]);
  assert.ok(reg.proximosPassos.every((p) => /^p[a-z0-9]+$/.test(p.id) && !p.feito), "ids gerados pelo app");
  assert.equal(t.registros.length + 1, r.tarefa.registros.length);
});

teste("destravar: desmarcar tudo ainda guarda o registro; as perguntas com destinatário viram assunto", () => {
  const l = D.lerDestravar(RESPOSTA_DESTRAVAR);
  const r = D.comDestravado(t1(), l, { onde: "", tentei: "" }, { etapas: [], passos: [], perguntas: [] });
  assert.equal(r.etapas + r.passos, 0);
  assert.equal(r.tarefa.checklist?.length ?? 0, 0);
  assert.equal(r.tarefa.registros.at(-1).titulo, "Destravar");
  const assuntos = D.assuntosDoDestravar(l, D.escolhasIniciais(l), "t1");
  assert.equal(assuntos.length, 1);
  assert.deepEqual([assuntos[0].pessoa, assuntos[0].texto, assuntos[0].tarefaId], ["Ana", "Quem aprova o acesso de produção?", "t1"]);
});

teste("destravar: respeita o teto do checklist", () => {
  const cheio = t1({ checklist: Array.from({ length: T.MAX_ITENS_NO_CHECKLIST - 1 }, (_, i) => ({ id: `c${i}`, texto: `item ${i}`, feito: false })) });
  const l = D.lerDestravar(RESPOSTA_DESTRAVAR);
  const r = D.comDestravado(cheio, l, { onde: "x", tentei: "" }, D.escolhasIniciais(l));
  assert.equal(r.etapas, 1);
  assert.equal(r.tarefa.checklist.length, T.MAX_ITENS_NO_CHECKLIST);
});

// ---------- planejar a semana ----------

const jornada = (dias = {}) => J.lerJornada({ rev: 1, items: Object.entries(dias).map(([id, d]) => ({ id, tipo: "dia", data: id, ...d })) });
// uma quarta-feira fixa, para a conta dos dias não depender de quando o teste roda
const QUA = "2026-12-09";

teste("semana: os dias a planejar são os de trabalho, de hoje ao fim da semana ou a semana que vem", () => {
  const j = jornada({ "2026-12-11": { folga: true } });
  assert.deepEqual(S.diasParaPlanejar(QUA, j, "esta"), ["2026-12-09", "2026-12-10"]);
  assert.deepEqual(S.diasParaPlanejar(QUA, j, "proxima"), ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]);
  assert.equal(S.semanaSugerida(QUA, j), "esta");
  assert.equal(S.semanaSugerida("2026-12-11", jornada()), "proxima", "na sexta, planeja a semana que vem");
  assert.equal(S.nomeDoDia(QUA), "quarta-feira");
  assert.equal(S.nomeDoDia("2026-12-12"), "sábado");
});

teste("semana: o prompt leva os dias com o tempo livre, as tarefas com apelido, prazo, espera e dependência", () => {
  const j = jornada({ [QUA]: { planejado: true, blocos: [{ id: "b1", inicio: "10:00", fim: "11:30", titulo: "Comitê", tipo: "atividade", reuniao: { participantes: [] } }, { id: "b2", inicio: "12:00", fim: "13:00", titulo: "Almoço", tipo: "pausa" }, { id: "b3", inicio: "14:00", fim: "15:00", titulo: "", tipo: "tarefa", tarefaId: "t2" }] } });
  const a = t1({ status: "aguardando", esperas: [{ id: "es1", quem: "Bruno", oQue: "liberar o ambiente", desde: dia(-5) }] });
  const b = t2({ dependeDe: ["t1"], prazo: "2026-12-11" });
  const { prompt, base } = S.promptSemana([a, b, fechada()], [], j, S.diasParaPlanejar(QUA, j, "esta"), QUA);
  assert.match(prompt, /2026-12-09 \(quarta-feira, hoje\): jornada de 8h; compromissos: 10:00-11:30 reunião: Comitê; 14:00-15:00 bloco de tarefa \(reservado para \[T2\]\); livre: cerca de 5h30\n/);
  assert.match(prompt, /2026-12-10 \(quinta-feira\): jornada de 8h; sem compromisso marcado; livre: cerca de 8h/);
  assert.match(prompt, /\[T1\] Adoção da Ferramenta X.*Aguardando terceiros.*esperando Bruno: liberar o ambiente desde/);
  assert.match(prompt, /\[T2\] Relatório mensal.*prazo 11\/12\/26 \(em 2 dias\).*depende de \[T1\]/);
  assert.ok(!prompt.includes("Antiga"), "tarefa fechada não entra");
  assert.deepEqual(base.dias, ["2026-12-09", "2026-12-10", "2026-12-11"]);
  assert.ok(prompt.includes(`"ref": "${base.ref}"`));
  assert.equal(base.omitidas, 0);
});

teste("semana: com tarefa demais, vão as mais urgentes e os apelidos ficam contínuos", () => {
  const muitas = Array.from({ length: S.MAX_TAREFAS_NO_PLANO + 5 }, (_, i) => T.normalizarTarefa({ id: `x${i}`, titulo: `Tarefa ${i}`, status: "a_fazer", prioridade: 1 + (i % 10), criadaEm: meioDia(-100 + i) }));
  const { base, prompt } = S.promptSemana(muitas, [], jornada(), ["2026-12-09"], QUA);
  assert.equal(base.tarefas.length, S.MAX_TAREFAS_NO_PLANO);
  assert.equal(base.omitidas, 5);
  assert.deepEqual(base.tarefas.map((x) => x.apelido).slice(-1), [`T${S.MAX_TAREFAS_NO_PLANO}`]);
  assert.match(prompt, /outras 5, menos urgentes, ficaram de fora/);
});

const respostaDaSemana = (base, extra = {}) => json({
  nexo: "semana", ref: base.ref, resumo: "Fechar o relatório antes de sexta.",
  dias: [
    { data: "2026-12-09", foco: [{ tarefa: "T2", o_que_fazer: "Montar o rascunho", por_que: "Vence na sexta." }] },
    { data: "10/12/2026", foco: [{ tarefa: "[T1]", o_que_fazer: "Cobrar o Bruno" }, { tarefa: "T2", o_que_fazer: "Repetida" }, { tarefa: "T9" }] },
    { data: "2026-12-25", foco: [{ tarefa: "T1" }] },
  ],
  fica_para_depois: [{ tarefa: "T1", motivo: "já está no plano" }, { tarefa: "T3" }],
  riscos: ["O acesso pode não sair.", { texto: "Semana curta." }, "Nenhum"],
  ...extra,
});

teste("semana: lê um foco por tarefa, no primeiro dia; dia de fora e tarefa que não existe saem, com aviso", () => {
  const tarefas = [t1(), t2(), T.normalizarTarefa({ id: "t5", titulo: "Terceira", status: "a_fazer", criadaEm: meioDia(-1) })];
  const { base, prompt } = S.promptSemana(tarefas, [], jornada(), ["2026-12-09", "2026-12-10", "2026-12-11"], QUA);
  const l = S.lerSemana(respostaDaSemana(base), base, tarefas, prompt);
  assert.equal(l.ok, true, l.erro);
  assert.deepEqual(l.focos.map((f) => [f.tarefaId, f.data, f.oQue]), [["t2", "2026-12-09", "Montar o rascunho"], ["t1", "2026-12-10", "Cobrar o Bruno"]]);
  assert.deepEqual(l.depois, [{ tarefaId: "t5", motivo: "" }], "quem já está no plano não aparece em 'fica para depois'");
  assert.deepEqual(l.riscos, ["O acesso pode não sair.", "Semana curta."]);
  assert.equal(l.avisos.length, 3);
});

teste("semana: conferência que não bate recusa; tarefa fechada depois do prompt sai; sem nenhum foco é erro", () => {
  const tarefas = [t1(), t2()];
  const { base } = S.promptSemana(tarefas, [], jornada(), ["2026-12-09", "2026-12-10"], QUA);
  assert.match(S.lerSemana(respostaDaSemana(base, { ref: "nxx" }), base, tarefas).erro, /outra lista/);
  const fechou = [t1({ status: "concluida" }), t2()];
  assert.deepEqual(S.lerSemana(respostaDaSemana(base), base, fechou).focos.map((f) => f.tarefaId), ["t2"]);
  assert.equal(S.lerSemana(json({ nexo: "semana", ref: base.ref, dias: [{ data: "2026-12-25", foco: [{ tarefa: "T1" }] }] }), base, tarefas).ok, false);
});

teste("semana: aplicar é só o foco do dia; o plano guardado é conferido ao ler do navegador", () => {
  const t = t1();
  assert.equal(S.comFocoPlanejado(t, "2026-12-10").focoEm, "2026-12-10");
  assert.equal(S.comFocoPlanejado(t, "2026-02-31"), t, "data que não existe não muda nada");
  const jaEra = S.comFocoPlanejado(t, "2026-12-10");
  assert.equal(S.comFocoPlanejado(jaEra, "2026-12-10"), jaEra);

  const tarefas = [t1(), t2()];
  const { base } = S.promptSemana(tarefas, [], jornada(), ["2026-12-09", "2026-12-10"], QUA);
  const l = S.lerSemana(respostaDaSemana(base), base, tarefas);
  const plano = S.planoAplicado(l, base, [{ foco: l.focos[0], data: "2026-12-10" }]);
  assert.deepEqual(plano.itens, [{ tarefaId: "t2", data: "2026-12-10", oQue: "Montar o rascunho", porQue: "Vence na sexta." }]);
  const lido = S.normalizarPlanoDaSemana(JSON.parse(JSON.stringify(plano)));
  assert.deepEqual(lido.itens, plano.itens);
  assert.equal(S.planoVale(lido, "2026-12-10"), true);
  assert.equal(S.planoVale(lido, "2026-12-11"), false);
  assert.equal(S.doPlano(lido, { id: "t2", focoEm: "2026-12-10" }, "2026-12-09").oQue, "Montar o rascunho");
  assert.equal(S.doPlano(lido, { id: "t2", focoEm: "2026-12-09" }, "2026-12-09"), null, "se o foco mudou de dia, o plano não fala mais dela");
  assert.match(S.textoDoPlano(lido, tarefas), /quinta-feira, 10\/12\n- Relatório mensal de vulnerabilidades: Montar o rascunho/);

  for (const ruim of [null, 3, "x", [], {}, { v: 2 }, { v: 1, dias: ["2026-12-09"], itens: [] }, { v: 1, dias: ["ontem"], itens: [{ tarefaId: "t1", data: "2026-12-09" }] },
    { v: 1, dias: ["2026-12-09"], itens: [{ tarefaId: "../../etc", data: "2026-12-09" }] }, { v: 1, dias: ["2026-12-09"], itens: [{ tarefaId: "t1", data: "2026-13-45" }] }])
    assert.equal(S.normalizarPlanoDaSemana(ruim), null);
  const sujo = S.normalizarPlanoDaSemana({ v: 1, dias: ["2026-12-09", "<script>"], resumo: "x".repeat(5000), itens: [{ tarefaId: "t1", data: "2026-12-09", oQue: { a: 1 }, extra: "<img>" }], depois: [{ tarefaId: "__proto__ x" }], riscos: "um" });
  assert.deepEqual(sujo.dias, ["2026-12-09"]);
  assert.equal(sujo.resumo.length, 900);
  assert.deepEqual(sujo.itens, [{ tarefaId: "t1", data: "2026-12-09", oQue: "", porQue: "" }]);
  assert.deepEqual(sujo.depois, []);
});

// ---------- quebrar uma tarefa ----------

const respostaDaQuebra = (t, extra = {}) => json({
  nexo: "quebrar", ref: Pn.refDosPassos(t), por_que: "Separei o acesso, a documentação e o treinamento.",
  tarefas: [
    { ref: "N1", titulo: "Acesso ao ambiente liberado", descricao: "Termina quando o squad entra no ambiente.", prioridade: 9, prazo: dia(5), depende_de: [], passos: ["P2"], como_fazer: ["Abrir o chamado", "Liberar acesso ao ambiente", "Testar o acesso"] },
    { ref: "N2", titulo: "Documentação entregue ao squad", prioridade: "alta", prazo: "31/02/2026", depende_de: ["N1", "N2", "N7"], passos: ["P1", "P3", "P2"], como_fazer: [{ texto: "Revisar a doc" }] },
    { ref: "N3", titulo: "Treinamento feito", depende_de: ["N2"], passos: [], como_fazer: [] },
    { titulo: "" },
  ],
  fica_na_original: "Acompanhar as três e fechar o piloto.",
  ...extra,
});

teste("quebrar: o prompt leva os passos com código, a conferência e o formato", () => {
  const t = t1();
  const p = Q.promptQuebrar(t, undefined, { tarefas: [t], links: [] });
  assert.match(p, /\[P2\] Liberar acesso ao ambiente \(responsável: Bruno/);
  assert.ok(p.includes(`"ref": "${Pn.refDosPassos(t)}"`));
  assert.match(p, /"nexo": "quebrar"/);
  assert.match(p, /De 2 a 8 tarefas/);
});

teste("quebrar: lê as partes, liga os passos pelo código (cada um numa parte só) e as dependências sem ciclo", () => {
  const t = t1({ prazo: dia(3) });
  const l = Q.lerQuebra(respostaDaQuebra(t), t);
  assert.equal(l.ok, true, l.erro);
  assert.deepEqual(l.partes.map((p) => p.titulo), ["Acesso ao ambiente liberado", "Documentação entregue ao squad", "Treinamento feito"]);
  assert.deepEqual(l.partes[0].passos.map((p) => p.passoId), ["p2"]);
  assert.deepEqual(l.partes[1].passos.map((p) => p.passoId), ["p1", "p3"], "o P2 já estava na primeira");
  assert.equal(l.partes[0].prioridade, 9);
  assert.equal(l.partes[0].prazo, dia(3), "prazo da parte não passa do prazo da original");
  assert.equal(l.partes[1].prioridade, 7, "prioridade torta vira a da original");
  assert.equal(l.partes[1].prazo, null);
  assert.deepEqual(l.partes[0].comoFazer, ["Abrir o chamado", "Testar o acesso"], "etapa igual a um passo da parte não repete");
  assert.deepEqual(l.partes.map((p) => p.dependeDe), [[], ["n1"], ["n2"]]);
  assert.ok(l.avisos.some((a) => /atribuído a duas tarefas/.test(a)));
  assert.equal(l.ficaNaOriginal, "Acompanhar as três e fechar o piloto.");
});

teste("quebrar: ciclo de dependência é cortado; uma parte só é erro; conferência que não bate não move passo", () => {
  const t = t1();
  const ciclo = Q.lerQuebra(json({ nexo: "quebrar", ref: Pn.refDosPassos(t), tarefas: [{ ref: "N1", titulo: "A", depende_de: ["N2"] }, { ref: "N2", titulo: "B", depende_de: ["N1"] }] }), t);
  assert.deepEqual(ciclo.partes.map((p) => p.dependeDe), [["n2"], []]);
  assert.ok(ciclo.avisos.some((a) => /ciclo/.test(a)));
  assert.match(Q.lerQuebra(json({ nexo: "quebrar", tarefas: [{ titulo: "Só uma" }] }), t).erro, /uma tarefa só/);
  const velha = Q.lerQuebra(respostaDaQuebra(t, { ref: "nvelha" }), t);
  assert.equal(velha.ok, true);
  assert.ok(velha.partes.every((p) => p.passos.length === 0));
  assert.ok(velha.avisos.some((a) => /nenhum passo muda de tarefa/.test(a)));
  const demais = Q.lerQuebra(json({ nexo: "quebrar", tarefas: Array.from({ length: 12 }, (_, i) => ({ titulo: `Parte ${i}` })) }), t);
  assert.equal(demais.partes.length, Q.MAX_PARTES);
});

teste("quebrar: cria as tarefas com checklist, dependências e os passos movidos; a original guarda para onde foram", () => {
  const t = t1({ categoriaId: "c1", tags: ["piloto"], dependeDe: ["t9"] });
  const l = Q.lerQuebra(respostaDaQuebra(t), t);
  const r = Q.quebraDaTarefa(t, l, { partes: ["n1", "n2", "n3"], originalEspera: true, moverPassos: true }, dia(0));
  assert.equal(r.novas.length, 3);
  assert.equal(r.movidos, 3);
  const [a, b, c] = r.novas;
  assert.ok(r.novas.every((n) => /^t[a-z0-9]+$/.test(n.id) && n.id !== t.id && n.categoriaId === "c1" && n.status === "a_fazer"));
  assert.deepEqual(a.tags, ["piloto"]);
  assert.deepEqual(b.dependeDe, [a.id]);
  assert.deepEqual(c.dependeDe, [b.id]);
  assert.deepEqual(a.checklist.map((i) => i.texto), ["Abrir o chamado", "Testar o acesso"]);
  assert.deepEqual(T.passosAbertos(a).map((x) => [x.passo.texto, x.passo.responsavel]), [["Liberar acesso ao ambiente", "Bruno"]]);
  assert.deepEqual(T.passosAbertos(b).map((x) => x.passo.texto), ["Enviar a documentação de integração", "Mandar a doc de integração para o squad"]);
  assert.equal(a.registros[0].tipo, "marco");
  assert.match(a.registros[1].anotacoes, /\(nexo:tarefa\/t1\)/);

  const depois = r.naOriginal(t);
  assert.deepEqual(T.passosAbertos(depois).map((x) => x.passo.id).sort(), ["p4", "p5"]);
  const movido = depois.registros.find((x) => x.id === "r1").passosDescartados.find((p) => p.id === "p2");
  assert.equal(movido.movidoPara.tarefaId, a.id);
  assert.equal(movido.movidoPara.passoId, T.passosAbertos(a)[0].passo.id);
  assert.deepEqual(depois.dependeDe, ["t9", a.id, b.id, c.id]);
  const nota = depois.registros.at(-1);
  assert.equal(nota.titulo, "Quebrada em 3 tarefas menores");
  assert.ok(nota.anotacoes.includes(`(nexo:tarefa/${b.id})`));
  assert.match(nota.anotacoes, /\*\*O que continua aqui:\*\* Acompanhar as três/);
  // o que foi gravado passa de novo pelo normalizador sem perder o destino
  const relido = T.normalizarTarefa(JSON.parse(JSON.stringify(depois)));
  assert.deepEqual(relido.registros.find((x) => x.id === "r1").passosDescartados.find((p) => p.id === "p2").movidoPara, movido.movidoPara);
});

teste("quebrar: só as partes escolhidas; sem mover, os passos ficam; sem esperar, a original não ganha dependência", () => {
  const t = t1();
  const l = Q.lerQuebra(respostaDaQuebra(t), t);
  const r = Q.quebraDaTarefa(t, l, { partes: ["n2", "n3"], originalEspera: false, moverPassos: false });
  assert.equal(r.novas.length, 2);
  assert.deepEqual(r.novas[0].dependeDe, [], "a dependência de uma parte que não foi escolhida some");
  assert.equal(r.movidos, 0);
  const depois = r.naOriginal(t);
  assert.equal(T.passosAbertos(depois).length, 5);
  assert.equal(depois.dependeDe, t.dependeDe);
  assert.equal(depois.registros.at(-1).titulo, "Quebrada em 2 tarefas menores");
});

// ---------- passo que muda de tarefa ----------

teste("comPassoMovido: sai das pendências, fica guardado com o destino, restaurar tira o destino", () => {
  const t = t1();
  const para = { tarefaId: "t8", registroId: "r8", passoId: "p8" };
  const m = Pa.comPassoMovido(t, "r1", "p1", para);
  assert.ok(!T.passosAbertos(m).some((x) => x.passo.id === "p1"));
  const guardado = m.registros.find((r) => r.id === "r1").passosDescartados[0];
  assert.deepEqual(guardado.movidoPara, para);
  assert.equal(guardado.feito, false);
  assert.equal(Pa.comPassoMovido(t, "r1", "p0", para), t, "passo feito não se move");
  assert.equal(Pa.comPassoMovido(t, "r1", "nao-existe", para), t);
  const volta = Pa.comPassoRestaurado(m, "r1", "p1");
  const p1 = volta.registros.find((r) => r.id === "r1").proximosPassos.find((p) => p.id === "p1");
  assert.equal(p1.movidoPara, undefined);
  assert.equal(p1.descartadoEm, undefined);
});

teste("normalizador: destino de passo movido torto é tirado; descartado comum continua sem o campo", () => {
  const reg = (movidoPara) => T.normalizarRegistro({ id: "r1", tipo: "nota", data: dia(0), passosDescartados: [{ id: "p1", texto: "x", descartadoEm: meioDia(0), movidoPara }] });
  assert.equal("movidoPara" in reg(undefined).passosDescartados[0], false);
  for (const ruim of ["t1", 3, [], { tarefaId: "t1" }, { tarefaId: "../x", registroId: "r", passoId: "p" }, { tarefaId: "t1", registroId: "r1", passoId: { a: 1 } }])
    assert.equal("movidoPara" in reg(ruim).passosDescartados[0], false, JSON.stringify(ruim));
  assert.deepEqual(reg({ tarefaId: "t1", registroId: "r1", passoId: "p1", extra: "<x>" }).passosDescartados[0].movidoPara, { tarefaId: "t1", registroId: "r1", passoId: "p1" });
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
