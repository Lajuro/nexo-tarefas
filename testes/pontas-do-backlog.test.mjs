// Testes das pontas do backlog da 3.46: mover um passo entre tarefas (lib/passos.ts), a etapa do checklist que
// vira passo (lib/checklist.ts), o bloco cumprido da rotina que vira registro (lib/acoes.ts e o campo do bloco em
// lib/tipos.ts), os sinais calmos da lista de conferir (lib/dia.ts) e as duas ferramentas do agente que usam isso.
// Uso: node testes/pontas-do-backlog.test.mjs   (Node 22.18+ importa .ts direto)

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

const P = await import("../lib/passos.ts");
const C = await import("../lib/checklist.ts");
const A = await import("../lib/acoes.ts");
const T = await import("../lib/tipos.ts");
const D = await import("../lib/dia.ts");
const J = await import("../lib/jornada.ts");
const Ag = await import("../lib/agente.ts");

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

const HOJE = "2026-11-18";
const AGORA = "2026-11-18T12:00:00.000Z";
const passo = (id, texto, extra = {}) => ({ id, texto, feito: false, ...extra });
const registro = (id, data, extra = {}) => T.normalizarRegistro({ id, tipo: "nota", data, titulo: "Registro " + id, ...extra });
const tarefa = (id, titulo, extra = {}) => T.normalizarTarefa({ id, titulo, status: "em_andamento", criadaEm: "2026-11-01T10:00:00.000Z", ...extra });
const abertos = (t) => t.registros.flatMap((r) => r.proximosPassos.filter((p) => !p.feito));
const congelar = (o) => JSON.parse(JSON.stringify(o));

function duas() {
  const a = tarefa("ta", "Adoção da Ferramenta X", {
    registros: [registro("ra", "2026-11-10", { proximosPassos: [passo("p1", "Pedir o acesso ao squad de Pagamentos", { responsavel: "Carla", prazo: "2026-11-20" }), passo("p2", "Revisar a documentação")] })],
    checklist: [{ id: "ck1", texto: "Ler o guia de instalação", feito: false }, { id: "ck2", texto: "Montar o ambiente", feito: true }],
  });
  const b = tarefa("tb", "Gestão de vulnerabilidades", { registros: [registro("rb", "2026-11-12", { proximosPassos: [passo("p9", "Revisar a documentação")] })] });
  return { a, b };
}

// ---------- mover um passo entre tarefas ----------

teste("moverPasso: o passo sai das pendências da origem, fica guardado com o destino e entra em aberto na outra", () => {
  const { a, b } = duas();
  const fotoA = congelar(a);
  const fotoB = congelar(b);
  const m = P.moverPasso(a, b, "ra", "p1", [], HOJE, AGORA);
  assert.ok(m);
  assert.equal(m.juntou, false);
  const a2 = m.naOrigem(a);
  const b2 = m.noDestino(b);
  assert.deepEqual(abertos(a2).map((p) => p.id), ["p2"]);
  const guardado = a2.registros[0].passosDescartados.find((p) => p.id === "p1");
  assert.deepEqual(guardado.movidoPara, m.para);
  assert.equal(m.para.tarefaId, "tb");
  const novo = abertos(b2).find((p) => p.id === m.para.passoId);
  assert.equal(novo.texto, "Pedir o acesso ao squad de Pagamentos");
  assert.equal(novo.responsavel, "Carla");
  assert.equal(novo.prazo, "2026-11-20");
  // o endereço guardado na origem é o de verdade
  assert.ok(b2.registros.find((r) => r.id === m.para.registroId).proximosPassos.some((p) => p.id === m.para.passoId));
  // função pura
  assert.deepEqual(congelar(a), fotoA);
  assert.deepEqual(congelar(b), fotoB);
});

teste("moverPasso: aplicar duas vezes no destino não cria o passo duas vezes", () => {
  const { a, b } = duas();
  const m = P.moverPasso(a, b, "ra", "p1", [], HOJE, AGORA);
  const b2 = m.noDestino(m.noDestino(b));
  assert.equal(abertos(b2).filter((p) => p.texto === "Pedir o acesso ao squad de Pagamentos").length, 1);
});

teste("moverPasso: se o destino já tem o mesmo passo em aberto, nada é criado e o endereço é o do que já existe", () => {
  const { a, b } = duas();
  const m = P.moverPasso(a, b, "ra", "p2", [], HOJE, AGORA);
  assert.equal(m.juntou, true);
  assert.deepEqual(m.para, { tarefaId: "tb", registroId: "rb", passoId: "p9" });
  assert.equal(m.noDestino(b), b);
  assert.deepEqual(abertos(m.naOrigem(a)).map((p) => p.id), ["p1"]);
});

teste("moverPasso: recusa a mesma tarefa, destino fechado, passo feito e passo que não existe", () => {
  const { a, b } = duas();
  assert.equal(P.moverPasso(a, a, "ra", "p1", [], HOJE, AGORA), null);
  assert.equal(P.moverPasso(a, { ...b, status: "concluida" }, "ra", "p1", [], HOJE, AGORA), null);
  assert.equal(P.moverPasso(a, { ...b, status: "cancelada" }, "ra", "p1", [], HOJE, AGORA), null);
  assert.equal(P.moverPasso(a, b, "ra", "nao-existe", [], HOJE, AGORA), null);
  const feito = { ...a, registros: [{ ...a.registros[0], proximosPassos: [passo("p1", "Feito", { feito: true })] }] };
  assert.equal(P.moverPasso(feito, b, "ra", "p1", [], HOJE, AGORA), null);
});

teste("moverPasso: dois passos movidos no mesmo dia entram na mesma nota do destino", () => {
  const { a, b } = duas();
  const m1 = P.moverPasso(a, b, "ra", "p1", [], HOJE, AGORA);
  const b1 = m1.noDestino(b);
  const a1 = m1.naOrigem(a);
  const outro = { ...a1, registros: [...a1.registros, registro("rc", "2026-11-11", { proximosPassos: [passo("p3", "Agendar a conversa com o time")] })] };
  const m2 = P.moverPasso(outro, b1, "rc", "p3", [], HOJE, AGORA);
  assert.equal(m2.para.registroId, m1.para.registroId);
  assert.equal(m2.noDestino(b1).registros.length, b1.registros.length);
});

// ---------- a etapa do checklist vira passo ----------

teste("comItemViradoPasso: a etapa em aberto sai do checklist e entra como passo em aberto", () => {
  const { a } = duas();
  const foto = congelar(a);
  const t = C.comItemViradoPasso(a, "ck1", HOJE, AGORA);
  assert.deepEqual(C.checklistDe(t).map((i) => i.id), ["ck2"]);
  assert.ok(abertos(t).some((p) => p.texto === "Ler o guia de instalação"));
  assert.equal(abertos(t).length, 3);
  assert.deepEqual(congelar(a), foto);
});

teste("comItemViradoPasso: etapa feita e etapa que não existe deixam a tarefa como está", () => {
  const { a } = duas();
  assert.equal(C.comItemViradoPasso(a, "ck2", HOJE, AGORA), a);
  assert.equal(C.comItemViradoPasso(a, "nao-existe", HOJE, AGORA), a);
});

teste("comItemViradoPasso: se a tarefa já tem o mesmo passo em aberto, a etapa só sai do checklist", () => {
  const { a } = duas();
  const comIgual = { ...a, checklist: [...a.checklist, { id: "ck3", texto: "Revisar a documentação", feito: false }] };
  const t = C.comItemViradoPasso(T.normalizarTarefa(comIgual), "ck3", HOJE, AGORA);
  assert.ok(!C.checklistDe(t).some((i) => i.id === "ck3"));
  assert.equal(abertos(t).filter((p) => p.texto === "Revisar a documentação").length, 1);
});

// ---------- o bloco cumprido da rotina vira registro ----------

const bloco = (extra = {}) => T.normalizarBloco({ id: "bl1", tipo: "tarefa", tarefaId: "ta", titulo: "Adoção da Ferramenta X", inicio: "09:00", fim: "10:30", nota: "Fila do squad de Pagamentos primeiro", feito: true, ...extra });

teste("comRegistroDoBloco: vira uma atividade no dia e na hora do bloco, com a duração e a observação", () => {
  const { a } = duas();
  const foto = congelar(a);
  const t = A.comRegistroDoBloco(a, bloco(), "2026-11-17", "rnovo", AGORA);
  const r = t.registros.find((x) => x.id === "rnovo");
  assert.equal(r.tipo, "atividade");
  assert.equal(r.data, "2026-11-17");
  assert.equal(r.hora, "09:00");
  assert.equal(r.duracaoMin, 90);
  assert.equal(r.anotacoes, "Fila do squad de Pagamentos primeiro");
  // o nome do bloco é o da tarefa: o título do registro diz de onde veio
  assert.equal(r.titulo, "Bloco da rotina (09:00 a 10:30)");
  assert.deepEqual(congelar(a), foto);
});

teste("comRegistroDoBloco: o nome próprio do bloco vira o título; chamar de novo com o mesmo id não repete", () => {
  const { a } = duas();
  const t = A.comRegistroDoBloco(a, bloco({ titulo: "Testar a integração" }), HOJE, "rnovo", AGORA);
  assert.equal(t.registros.at(-1).titulo, "Testar a integração");
  assert.equal(A.comRegistroDoBloco(t, bloco({ titulo: "Testar a integração" }), HOJE, "rnovo", AGORA), t);
});

teste("comRegistroDoBloco: bloco de outra tarefa, de atividade ou de pausa não cria nada", () => {
  const { a } = duas();
  assert.equal(A.comRegistroDoBloco(a, bloco({ tarefaId: "tb" }), HOJE, "rnovo", AGORA), a);
  assert.equal(A.comRegistroDoBloco(a, bloco({ tipo: "atividade" }), HOJE, "rnovo", AGORA), a);
  assert.equal(A.comRegistroDoBloco(a, bloco({ tipo: "pausa" }), HOJE, "rnovo", AGORA), a);
});

teste("blocoRegistrado: só enquanto a tarefa tem o registro", () => {
  const { a, b } = duas();
  const t = A.comRegistroDoBloco(a, bloco(), HOJE, "rnovo", AGORA);
  const marcado = bloco({ registroId: "rnovo" });
  assert.equal(A.blocoRegistrado(marcado, t), true);
  assert.equal(A.blocoRegistrado(marcado, a), false, "o registro foi removido (ou desfeito): o bloco pode virar outro");
  assert.equal(A.blocoRegistrado(bloco(), t), false);
  assert.equal(A.blocoRegistrado(marcado, b), false);
  assert.equal(A.blocoRegistrado(marcado, null), false);
});

teste("normalizarBloco: registroId só em bloco de tarefa e só com id válido; o campo não vai vazio para o arquivo", () => {
  assert.equal(bloco({ registroId: "rnovo" }).registroId, "rnovo");
  assert.ok(!("registroId" in bloco()));
  assert.ok(!("registroId" in bloco({ registroId: "../../etc" })));
  assert.ok(!("registroId" in bloco({ registroId: 42 })));
  assert.ok(!("registroId" in bloco({ tipo: "atividade", registroId: "rnovo" })));
  assert.ok(!("registroId" in bloco({ tarefaId: null, registroId: "rnovo" })));
});

teste("o registroId atravessa a gravação do dia da rotina", () => {
  const config = T.normalizarConfigDaJornada({});
  const dia = J.comBloco(T.normalizarDiaDaJornada({ id: HOJE, data: HOJE }), config, bloco({ registroId: "rnovo" }));
  assert.equal(dia.blocos.find((x) => x.id === "bl1").registroId, "rnovo");
  const relido = T.normalizarDiaDaJornada(JSON.parse(JSON.stringify(dia)));
  assert.equal(relido.blocos.find((x) => x.id === "bl1").registroId, "rnovo");
});

// ---------- sinais calmos ----------

teste("sinaisDeConferir: o mais grave primeiro; rótulo curto e o resto da frase ao lado", () => {
  const sinais = D.sinaisDeConferir({
    gravidade: "critico",
    motivos: ["Foi seu foco ontem e não tem registro desde então", "Passo atrasado: revisar a documentação do squad", "Sem movimento há 10 dias"],
    gravidades: ["atencao", "critico", "info"],
  });
  assert.deepEqual(sinais.map((s) => s.gravidade), ["critico", "atencao", "info"]);
  assert.deepEqual(sinais[0], { rotulo: "Passo atrasado", detalhe: "revisar a documentação do squad", gravidade: "critico", texto: "Passo atrasado: revisar a documentação do squad" });
  assert.deepEqual(sinais[1], { rotulo: "Foi seu foco ontem", detalhe: "não tem registro desde então", gravidade: "atencao", texto: "Foi seu foco ontem e não tem registro desde então" });
  assert.deepEqual(sinais[2], { rotulo: "Sem movimento há 10 dias", detalhe: "", gravidade: "info", texto: "Sem movimento há 10 dias" });
});

teste("sinaisDeConferir: sem a gravidade de cada motivo, o primeiro leva a do item e os outros são informação", () => {
  const sinais = D.sinaisDeConferir({ gravidade: "atencao", motivos: ["Era seu foco de hoje e não tem registro de hoje", "Outro motivo"] });
  assert.deepEqual(sinais.map((s) => s.gravidade), ["atencao", "info"]);
  assert.equal(sinais[0].rotulo, "Era seu foco de hoje");
  assert.deepEqual(D.sinaisDeConferir({ gravidade: "info", motivos: [] }), []);
});

teste("oQueConferir: cada motivo guarda a gravidade dele, na mesma ordem", () => {
  const t = tarefa("t1", "Tarefa parada", { prazo: "2026-11-10", registros: [registro("r1", "2026-11-01")] });
  const lembretes = [
    { id: "l1", tipo: "parada", gravidade: "info", tarefaId: "t1", titulo: "Sem movimento há 17 dias" },
    { id: "l2", tipo: "prazo_vencido", gravidade: "critico", tarefaId: "t1", titulo: "Prazo estourado há 8 dias" },
  ];
  const [item] = D.oQueConferir([t], lembretes, HOJE);
  assert.equal(item.gravidade, "critico");
  assert.equal(item.motivos.length, item.gravidades.length);
  const sinais = D.sinaisDeConferir(item);
  assert.equal(sinais[0].rotulo, "Prazo estourado há 8 dias");
  assert.equal(sinais[0].gravidade, "critico");
  assert.ok(sinais.some((s) => s.rotulo === "Sem movimento há 17 dias" && s.gravidade === "info"));
});

// ---------- as ferramentas do agente ----------

const ctx = () => {
  const { a, b } = duas();
  return { dados: { tarefas: [a, b], categorias: { rev: 1, items: [] }, links: { rev: 1, items: [] } }, hoje: HOJE, agente: "Devin" };
};
const rodar = (nome, args, c = ctx()) => Ag.executarFerramenta(Ag.ferramentaPeloNome(nome), args, c);

teste("mover_passo (agente): muda as duas tarefas, pelo id ou pelo título, e diz para onde foi", () => {
  const c = ctx();
  const foto = congelar(c.dados);
  const e = rodar("mover_passo", { tarefa: "ta", passo: "p1", para: "Gestão de vulnerabilidades" }, c);
  assert.equal(e.tarefas.length, 2);
  const [origem, destino] = e.tarefas;
  assert.deepEqual(abertos(origem).map((p) => p.id), ["p2"]);
  assert.ok(abertos(destino).some((p) => p.id === e.resposta.para.passo && p.responsavel === "Carla"));
  assert.equal(e.resposta.juntou_com_um_que_ja_existia, false);
  assert.match(e.resumo, /Moveu o passo/);
  assert.deepEqual(congelar(c.dados), foto);
});

teste("mover_passo (agente): passo igual no destino só junta; erros dizem o que mandar", () => {
  const e = rodar("mover_passo", { tarefa: "ta", passo: "p2", para: "tb" });
  assert.equal(e.tarefas.length, 1);
  assert.equal(e.resposta.juntou_com_um_que_ja_existia, true);
  assert.equal(e.resposta.para.passo, "p9");
  assert.throws(() => rodar("mover_passo", { tarefa: "ta", passo: "p1", para: "ta" }), /outra tarefa/);
  const c = ctx();
  c.dados.tarefas[1] = { ...c.dados.tarefas[1], status: "concluida" };
  assert.throws(() => rodar("mover_passo", { tarefa: "ta", passo: "p1", para: "tb" }, c), /não está aberta/);
  assert.throws(() => rodar("mover_passo", { tarefa: "ta", passo: "p1" }), /para/);
});

teste("checklist (agente): virar_passo tira a etapa do checklist e cria o passo; etapa feita é recusada", () => {
  const e = rodar("checklist", { tarefa: "ta", virar_passo: ["Ler o guia de instalação"] });
  const [t] = e.tarefas;
  assert.deepEqual(e.resposta.checklist.map((i) => i.id), ["ck2"]);
  assert.ok(abertos(t).some((p) => p.texto === "Ler o guia de instalação"));
  assert.throws(() => rodar("checklist", { tarefa: "ta", virar_passo: ["ck2"] }), /já está feita/);
});

console.log(`\n${total - falhas} de ${total} passaram.`);
if (falhas) process.exit(1);
