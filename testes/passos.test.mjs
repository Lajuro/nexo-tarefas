// Testes dos passos sem repetição (3.19): lib/passos.ts e a leitura do campo passosJuntados (lib/tipos.ts).
// Uso: node testes/passos.test.mjs   (Node 22.18+ importa .ts direto)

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
const T = await import("../lib/tipos.ts");
const L = await import("../lib/lembretes.ts");
const M = await import("../lib/markdown.ts");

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

// ---------- cenário ----------

const passo = (id, texto, extra = {}) => ({ id, texto, feito: false, ...extra });
const registro = (id, data, passos, extra = {}) => T.normalizarRegistro({ id, data, tipo: "nota", titulo: id, proximosPassos: passos, criadoEm: `${data}T10:00:00.000Z`, ...extra });
const tarefa = (registros) => T.normalizarTarefa({ id: "t1", titulo: "Migrar o cadastro", registros });
const pessoas = [T.normalizarPessoa({ id: "pe1", nome: "Marina Souza", apelidos: ["Marina"] }), T.normalizarPessoa({ id: "pe2", nome: "Bruno Lima" })];

const abertos = (t) => t.registros.flatMap((r) => r.proximosPassos.filter((p) => !p.feito));
const guardados = (t) => t.registros.flatMap((r) => r.passosJuntados ?? []);
/** A conta que nunca pode cair: todo passo que saiu da lista está guardado. */
const totalDePassos = (t) => t.registros.reduce((n, r) => n + r.proximosPassos.length + (r.passosJuntados?.length ?? 0), 0);

// O caso do defeito: a folha organizada e a reunião do mesmo dia trouxeram os mesmos três passos.
const doDefeito = () =>
  tarefa([
    registro("rNota", "2026-03-10", [passo("n1", "Validar o layout com o time"), passo("n2", "Enviar a planilha para Marina", { responsavel: "Marina" }), passo("n3", "Agendar a revisão")]),
    registro("rReuniao", "2026-03-10", [passo("m1", "Validar o layout com o time."), passo("m2", "enviar a planilha para marina", { responsavel: "Marina Souza" }), passo("m3", "Agendar a revisão", { prazo: "2026-03-20" })], { tipo: "reuniao" }),
  ]);

L.definirMeusNomes([]);

// ---------- chaves ----------

teste("chaveDoPasso: acento, maiúsculas, pontuação e espaços não fazem outro passo", () => {
  assert.equal(P.chaveDoPasso("  Enviar a   planilha, até sexta! "), P.chaveDoPasso("enviar a planilha ate sexta"));
  assert.notEqual(P.chaveDoPasso("Enviar a planilha"), P.chaveDoPasso("Enviar a planilha nova"));
  assert.equal(P.chaveDoPasso(null), "");
  assert.equal(P.chaveDoPasso("..."), "");
});

teste("chaveDoResponsavel: eu, cadastro (com apelido) e nome solto", () => {
  assert.equal(P.chaveDoResponsavel("", pessoas), "");
  assert.equal(P.chaveDoResponsavel("Eu", pessoas), "eu");
  assert.equal(P.chaveDoResponsavel("Marina", pessoas), "id:pe1");
  assert.equal(P.chaveDoResponsavel("marina souza", pessoas), "id:pe1");
  assert.equal(P.chaveDoResponsavel("Carla", pessoas), "nome:carla");
  L.definirMeusNomes(["Rafa"]);
  assert.equal(P.chaveDoResponsavel("rafa", pessoas), "eu");
  L.definirMeusNomes([]);
});

// ---------- achar ----------

teste("passosRepetidos: acha os três do defeito e mantém o da reunião (mesmo dia)", () => {
  const grupos = P.passosRepetidos(doDefeito(), pessoas);
  assert.equal(grupos.length, 3);
  assert.deepEqual(grupos.map((g) => g.fica.passo.id).sort(), ["m1", "m2", "m3"]);
  assert.deepEqual(grupos.map((g) => g.saem.map((x) => x.passo.id)).flat().sort(), ["n1", "n2", "n3"]);
  assert.equal(P.quantosRepetidos(doDefeito(), pessoas), 3);
});

teste("passosRepetidos: em dias diferentes, fica o do registro mais antigo", () => {
  const t = tarefa([registro("novo", "2026-03-12", [passo("b", "Agendar a revisão")]), registro("velho", "2026-03-01", [passo("a", "Agendar a revisão")])]);
  const [g] = P.passosRepetidos(t, pessoas);
  assert.equal(g.fica.passo.id, "a");
  assert.equal(g.saem[0].passo.id, "b");
});

teste("passosRepetidos: responsáveis diferentes nunca são o mesmo passo", () => {
  const t = tarefa([registro("r1", "2026-03-01", [passo("a", "Revisar o contrato", { responsavel: "Marina" })]), registro("r2", "2026-03-02", [passo("b", "Revisar o contrato", { responsavel: "Bruno Lima" })])]);
  assert.equal(P.passosRepetidos(t, pessoas).length, 0);
  assert.equal(P.passosParecidos(t, pessoas).length, 0);
});

teste("passosRepetidos: sem o cadastro, 'Marina' e 'Marina Souza' não se juntam sozinhas", () => {
  assert.equal(P.passosRepetidos(doDefeito(), []).length, 2);
});

teste("passosRepetidos: sem responsável e 'Eu' são o mesmo dono; passo feito fica de fora", () => {
  const t = tarefa([
    registro("r1", "2026-03-01", [passo("a", "Fechar o relatório"), passo("f", "Ligar para o fornecedor", { feito: true })]),
    registro("r2", "2026-03-02", [passo("b", "Fechar o relatório", { responsavel: "Eu" }), passo("g", "Ligar para o fornecedor")]),
  ]);
  const grupos = P.passosRepetidos(t, pessoas);
  assert.equal(grupos.length, 1);
  assert.equal(grupos[0].fica.passo.id, "a");
});

teste("passosRepetidos: três iguais viram um grupo com duas cópias", () => {
  const t = tarefa([registro("r1", "2026-03-01", [passo("a", "Testar"), passo("b", "testar")]), registro("r2", "2026-03-02", [passo("c", "TESTAR.")])]);
  const [g] = P.passosRepetidos(t, pessoas);
  assert.equal(g.fica.passo.id, "a");
  assert.deepEqual(g.saem.map((x) => x.passo.id), ["b", "c"]);
});

teste("passosParecidos: texto contido em outro, mesmo dono; fica o mais completo", () => {
  const t = tarefa([registro("r1", "2026-03-01", [passo("a", "Enviar o relatório")]), registro("r2", "2026-03-02", [passo("b", "Enviar o relatório ao Bruno até sexta")])]);
  assert.equal(P.passosRepetidos(t, pessoas).length, 0);
  const [par] = P.passosParecidos(t, pessoas);
  assert.equal(par.fica.passo.id, "b");
  assert.equal(par.sai.passo.id, "a");
  assert.equal(P.passosParecidos(t, pessoas, [par.chave]).length, 0, "dispensado não volta");
});

teste("passosParecidos: 'São diferentes' vale pelo texto, então a outra cópia do mesmo passo não volta a perguntar", () => {
  const t = tarefa([
    registro("r1", "2026-03-01", [passo("a", "Agendar a revisão"), passo("b", "Agendar a revisão com o time todo")], { tipo: "reuniao" }),
    registro("r2", "2026-03-01", [passo("c", "agendar a revisão.")]),
  ]);
  const pares = P.passosParecidos(t, pessoas);
  assert.equal(pares.length, 1);
  assert.equal(P.passosParecidos(t, pessoas, [pares[0].chave]).length, 0, "a cópia 'c' formaria o mesmo par com 'b'");
  // a chave é curta (cabe numa preferência) e muda com a tarefa
  assert.ok(pares[0].chave.length < 60);
  assert.notEqual(P.passosParecidos({ ...t, id: "t2" }, pessoas)[0].chave, pares[0].chave);
});

teste("passosParecidos: mesmo texto com nomes que parecem a mesma pessoa, quando o cadastro não diz que são duas", () => {
  assert.equal(P.passosParecidos(doDefeito(), []).length, 1, "'Marina' e 'Marina Souza' sem cadastro: pergunta");
  const duas = [T.normalizarPessoa({ id: "x1", nome: "Marina" }), T.normalizarPessoa({ id: "x2", nome: "Marina Souza" })];
  assert.equal(P.passosParecidos(doDefeito(), duas).length, 0, "duas pessoas diferentes no cadastro: não pergunta");
});

teste("passosParecidos: texto curto não casa por acaso", () => {
  const t = tarefa([registro("r1", "2026-03-01", [passo("a", "Enviar")]), registro("r2", "2026-03-02", [passo("b", "Enviar o relatório ao Bruno")])]);
  assert.equal(P.passosParecidos(t, pessoas).length, 0);
});

teste("passosParecidos: texto igual com um lado sem responsável pergunta, não junta sozinho", () => {
  const t = tarefa([registro("r1", "2026-03-01", [passo("a", "Revisar o contrato")]), registro("r2", "2026-03-02", [passo("b", "Revisar o contrato", { responsavel: "Marina" })])]);
  assert.equal(P.passosRepetidos(t, pessoas).length, 0);
  const pares = P.passosParecidos(t, pessoas);
  assert.equal(pares.length, 1);
  assert.equal(pares[0].fica.passo.id, "a");
});

// ---------- prevenção ----------

teste("passoJaAberto e separarPassosNovos: o que já está em aberto não entra de novo", () => {
  const t = tarefa([registro("r1", "2026-03-01", [passo("a", "Validar o layout com o time"), passo("b", "Cobrar o orçamento", { responsavel: "Marina" }), passo("c", "Publicar a ata", { feito: true })])]);
  assert.equal(P.passoJaAberto(t, "validar o layout com o time.", "", pessoas)?.passo.id, "a");
  assert.equal(P.passoJaAberto(t, "Validar o layout com o time", "Bruno Lima", pessoas), undefined);
  assert.equal(P.passoJaAberto(t, "Publicar a ata", "", pessoas), undefined, "passo feito não impede criar de novo");
  assert.equal(P.passoJaAberto(t, "Validar o layout com o time", "", pessoas, "r1"), undefined, "o próprio registro fica de fora");
  const novos = [
    { texto: "Validar o layout com o time", responsavel: "" },
    { texto: "Cobrar o orçamento", responsavel: "Marina Souza" },
    { texto: "Publicar a ata", responsavel: "" },
    { texto: "Marcar a homologação", responsavel: "" },
    { texto: "marcar a homologação!", responsavel: "Eu" },
  ];
  const { entram, jaExistiam } = P.separarPassosNovos(t, novos, pessoas);
  assert.deepEqual(entram.map((p) => p.texto), ["Publicar a ata", "Marcar a homologação"]);
  assert.equal(jaExistiam.length, 3);
});

teste("semOsRepetidosEm: tira de uma lista o que já vem na outra", () => {
  const sobra = P.semOsRepetidosEm(
    [{ texto: "Agendar a revisão" }, { texto: "Escrever o roteiro" }, { texto: "Enviar a planilha", responsavel: "Marina" }],
    [{ texto: "agendar a revisão." }, { texto: "Enviar a planilha", responsavel: "Bruno Lima" }],
    pessoas,
  );
  assert.deepEqual(sobra.map((p) => p.texto), ["Escrever o roteiro", "Enviar a planilha"]);
});

// ---------- juntar e separar ----------

teste("comRepetidosJuntados: nenhum passo se perde, e rodar de novo não muda nada", () => {
  const antes = doDefeito();
  const depois = P.comRepetidosJuntados(antes, pessoas);
  assert.equal(abertos(depois).length, 3);
  assert.equal(guardados(depois).length, 3);
  assert.equal(totalDePassos(depois), totalDePassos(antes));
  assert.deepEqual(guardados(depois).map((p) => p.id).sort(), ["n1", "n2", "n3"]);
  assert.ok(guardados(depois).every((p) => p.juntadoEm && p.juntadoCom?.registroId === "rReuniao"));
  assert.equal(P.quantosRepetidos(depois, pessoas), 0);
  assert.equal(P.comRepetidosJuntados(depois, pessoas), depois, "sem repetidos devolve a mesma tarefa");
  assert.notEqual(depois, antes);
  assert.equal(abertos(antes).length, 6, "a tarefa de entrada não foi mexida");
});

teste("comPassoJuntado: herda o responsável que faltava e o prazo mais cedo", () => {
  const t = tarefa([
    registro("r1", "2026-03-01", [passo("a", "Revisar o contrato", { prazo: "2026-03-30" })]),
    registro("r2", "2026-03-02", [passo("b", "Revisar o contrato", { responsavel: "Marina", prazo: "2026-03-15" })]),
  ]);
  const d = P.comPassoJuntado(t, { registroId: "r1", passoId: "a" }, { registroId: "r2", passoId: "b" });
  const fica = abertos(d)[0];
  assert.equal(fica.id, "a");
  assert.equal(fica.responsavel, "Marina");
  assert.equal(fica.prazo, "2026-03-15");
  // o responsável que já existia não é trocado
  const d2 = P.comPassoJuntado(t, { registroId: "r2", passoId: "b" }, { registroId: "r1", passoId: "a" });
  assert.equal(abertos(d2)[0].responsavel, "Marina");
  assert.equal(abertos(d2)[0].prazo, "2026-03-15");
});

teste("comPassoJuntado: não mexe quando um dos dois já foi feito, não existe ou é o mesmo", () => {
  const t = tarefa([registro("r1", "2026-03-01", [passo("a", "Testar"), passo("b", "Testar", { feito: true })])]);
  assert.equal(P.comPassoJuntado(t, { registroId: "r1", passoId: "a" }, { registroId: "r1", passoId: "b" }), t);
  assert.equal(P.comPassoJuntado(t, { registroId: "r1", passoId: "a" }, { registroId: "r1", passoId: "zz" }), t);
  assert.equal(P.comPassoJuntado(t, { registroId: "r1", passoId: "a" }, { registroId: "r1", passoId: "a" }), t);
});

teste("comPassoJuntado: dois passos do mesmo registro", () => {
  const t = tarefa([registro("r1", "2026-03-01", [passo("a", "Testar"), passo("b", "Testar")])]);
  const d = P.comRepetidosJuntados(t, pessoas);
  assert.deepEqual(abertos(d).map((p) => p.id), ["a"]);
  assert.deepEqual(guardados(d).map((p) => p.id), ["b"]);
});

teste("comPassoSeparado: devolve o passo como era", () => {
  const antes = doDefeito();
  const juntada = P.comRepetidosJuntados(antes, pessoas);
  let volta = juntada;
  for (const id of ["n1", "n2", "n3"]) volta = P.comPassoSeparado(volta, "rNota", id);
  assert.equal(guardados(volta).length, 0);
  assert.deepEqual(abertos(volta).map((p) => p.id).sort(), ["m1", "m2", "m3", "n1", "n2", "n3"]);
  const n2 = volta.registros.find((r) => r.id === "rNota").proximosPassos.find((p) => p.id === "n2");
  assert.deepEqual(n2, antes.registros.find((r) => r.id === "rNota").proximosPassos.find((p) => p.id === "n2"));
  assert.equal("juntadoEm" in n2, false);
  assert.equal(P.comPassoSeparado(volta, "rNota", "n1"), volta, "separar o que não está guardado não muda nada");
  assert.equal(P.comPassoSeparado(volta, "nao-existe", "n1"), volta);
});

teste("textoDoPassoQueFicou: acha o passo que ficou, ou vazio se ele sumiu", () => {
  const d = P.comRepetidosJuntados(doDefeito(), pessoas);
  const g = guardados(d).find((p) => p.id === "n3");
  assert.equal(P.textoDoPassoQueFicou(d, g), "Agendar a revisão");
  assert.equal(P.textoDoPassoQueFicou({ ...d, registros: d.registros.filter((r) => r.id !== "rReuniao") }, g), "");
});

// ---------- o campo no arquivo ----------

teste("normalizarRegistro: passosJuntados vai e volta, e registro sem junção não ganha o campo", () => {
  const d = P.comRepetidosJuntados(doDefeito(), pessoas);
  const ida = JSON.parse(JSON.stringify(d));
  const volta = T.normalizarTarefa(ida);
  assert.deepEqual(volta.registros.map((r) => r.passosJuntados), d.registros.map((r) => r.passosJuntados));
  assert.equal("passosJuntados" in volta.registros.find((r) => r.id === "rReuniao"), false);
  assert.equal("passosJuntados" in T.normalizarRegistro({ id: "x", passosJuntados: [] }), false);
  assert.equal("passosJuntados" in T.normalizarRegistro({ id: "x", passosJuntados: "lixo" }), false);
  const sujo = T.normalizarRegistro({ id: "x", passosJuntados: [null, 7, { id: "p9", texto: "Algo", feito: true, juntadoCom: { registroId: 3 }, extra: "fica" }] });
  assert.equal(sujo.passosJuntados.length, 1);
  assert.equal(sujo.passosJuntados[0].feito, false);
  assert.equal(sujo.passosJuntados[0].juntadoCom, null);
  assert.equal(sujo.passosJuntados[0].extra, "fica", "campo desconhecido é preservado");
  assert.ok(sujo.passosJuntados[0].juntadoEm);
});

teste("versão antiga: quem não conhece o campo e faz spread no registro não perde os passos juntados", () => {
  const d = P.comRepetidosJuntados(doDefeito(), pessoas);
  // a 3.18 lia o registro assim: spread e os campos que conhecia por cima
  const comoA318 = (r) => ({ ...r, proximosPassos: r.proximosPassos.map((p) => ({ ...p })) });
  const gravado = { ...d, registros: d.registros.map(comoA318) };
  assert.equal(guardados(T.normalizarTarefa(JSON.parse(JSON.stringify(gravado)))).length, 3);
});

// ---------- mexer num passo no lugar (3.34) ----------

const descartados = (t) => t.registros.flatMap((r) => r.passosDescartados ?? []);
/** Nenhum passo some: o que saiu da lista está juntado ou descartado. */
const todosOsPassos = (t) => totalDePassos(t) + descartados(t).length;

teste("editar: troca o texto e o responsável no lugar, sem mexer em id, prazo nem nos outros passos", () => {
  const t = doDefeito();
  const d = P.comPassoEditado(t, "rReuniao", "m3", { texto: "  Agendar a revisão   com o squad ", responsavel: " Bruno  Lima " }, "2026-03-11T09:00:00.000Z");
  const p = d.registros[1].proximosPassos[2];
  assert.equal(p.texto, "Agendar a revisão com o squad");
  assert.equal(p.responsavel, "Bruno Lima");
  assert.equal(p.id, "m3");
  assert.equal(p.prazo, "2026-03-20");
  assert.equal(d.registros[1].atualizadoEm, "2026-03-11T09:00:00.000Z");
  assert.equal(d.registros[0], t.registros[0], "o outro registro é o mesmo objeto");
  assert.equal(todosOsPassos(d), todosOsPassos(t));
});

teste("editar: texto vazio não apaga o passo, responsável vazio tira o dono, e nada mudou devolve a mesma tarefa", () => {
  const t = doDefeito();
  assert.equal(P.comPassoEditado(t, "rNota", "n2", { texto: "   " }), t, "texto em branco é ignorado");
  assert.equal(P.comPassoEditado(t, "rNota", "n2", { texto: "Enviar a planilha para Marina", responsavel: "Marina" }), t);
  assert.equal(P.comPassoEditado(t, "rNota", "nao-existe", { texto: "x" }), t);
  assert.equal(P.comPassoEditado(t, "nao-existe", "n2", { texto: "x" }), t);
  const sem = P.comPassoEditado(t, "rNota", "n2", { responsavel: "" });
  assert.ok(!sem.registros[0].proximosPassos[1].responsavel, "sem responsável");
  assert.equal(sem.registros[0].proximosPassos[1].texto, "Enviar a planilha para Marina");
});

teste("editar: o texto vira uma linha só e respeita o teto, como o nome do responsável", () => {
  const d = P.comPassoEditado(doDefeito(), "rNota", "n1", { texto: "linha um\nlinha dois\t" + "x".repeat(900), responsavel: "N".repeat(400) });
  const p = d.registros[0].proximosPassos[0];
  assert.ok(!/[\n\t]/.test(p.texto));
  assert.equal(p.texto.length, P.MAX_TEXTO_DO_PASSO);
  assert.equal(p.responsavel.length, P.MAX_NOME_DO_RESPONSAVEL);
});

teste("descartar: o passo sai das pendências e fica guardado no registro, com a data; restaurar devolve no lugar", () => {
  const t = doDefeito();
  const d = P.comPassoDescartado(t, "rNota", "n2", "2026-03-12T08:00:00.000Z");
  assert.deepEqual(d.registros[0].proximosPassos.map((p) => p.id), ["n1", "n3"]);
  assert.equal(descartados(d).length, 1);
  assert.equal(descartados(d)[0].descartadoEm, "2026-03-12T08:00:00.000Z");
  assert.equal(descartados(d)[0].texto, "Enviar a planilha para Marina");
  assert.equal(todosOsPassos(d), todosOsPassos(t), "nada some");
  assert.equal(abertos(d).some((p) => p.id === "n2"), false);
  assert.equal(P.comPassoDescartado(d, "rNota", "n2"), d, "descartar de novo não faz nada");
  const v = P.comPassoRestaurado(d, "rNota", "n2");
  assert.equal(v.registros[0].proximosPassos.some((p) => p.id === "n2" && !p.feito && p.responsavel === "Marina"), true);
  assert.equal("passosDescartados" in v.registros[0], false, "a lista vazia não é gravada");
  assert.equal("descartadoEm" in v.registros[0].proximosPassos.find((p) => p.id === "n2"), false);
  assert.equal(P.comPassoRestaurado(v, "rNota", "n2"), v);
});

teste("descartar: passo feito não é descartado (ele já saiu das pendências)", () => {
  const t = tarefa([registro("r1", "2026-03-10", [passo("a", "Feito", { feito: true }), passo("b", "Aberto")])]);
  assert.equal(P.comPassoDescartado(t, "r1", "a"), t);
});

teste("descartado passa pelo disco: normalizar guarda, tira o que não presta e não o trata como pendência", () => {
  const d = P.comPassoDescartado(doDefeito(), "rNota", "n2", "2026-03-12T08:00:00.000Z");
  const lida = T.normalizarTarefa(JSON.parse(JSON.stringify(d)));
  assert.equal(descartados(lida).length, 1);
  assert.equal(T.passosAbertos(lida).some((x) => x.passo.id === "n2"), false);
  const torta = T.normalizarRegistro({ id: "r", data: "2026-03-10", tipo: "nota", titulo: "x", proximosPassos: [], passosDescartados: [null, 3, { texto: "" }, { id: "ok", texto: "Vale", descartadoEm: "ontem" }] });
  assert.equal(torta.passosDescartados.length, 2, "o que não é objeto sai; o que é objeto fica, como nos juntados");
  assert.equal(torta.passosDescartados[1].texto, "Vale");
  assert.equal(torta.passosDescartados.every((p) => p.feito === false && typeof p.id === "string" && p.id), true);
  assert.equal("passosDescartados" in T.normalizarRegistro({ id: "r", data: "2026-03-10", tipo: "nota", titulo: "x", proximosPassos: [], passosDescartados: [] }), false);
});

teste("versão antiga: quem faz spread no registro sem conhecer o campo não perde os descartados", () => {
  const d = P.comPassoDescartado(doDefeito(), "rNota", "n2");
  const comoA333 = (r) => ({ ...r, proximosPassos: r.proximosPassos.map((p) => ({ ...p })) });
  const gravado = { ...d, registros: d.registros.map(comoA333) };
  assert.equal(descartados(T.normalizarTarefa(JSON.parse(JSON.stringify(gravado)))).length, 1);
});

teste("descartado não volta como repetido nem conta nos lembretes", () => {
  const d = P.comPassoDescartado(doDefeito(), "rNota", "n1");
  assert.equal(P.passosRepetidos(d, pessoas).some((g) => [g.fica, ...g.saem].some((x) => x.passo.id === "n1")), false);
  assert.equal(P.abertosEmOrdem(d).some((x) => x.passo.id === "n1"), false);
});

teste("espelho em Markdown: o descartado continua legível, mas sem caixa de marcar (não é pendência)", () => {
  const d = P.comPassoDescartado(doDefeito(), "rNota", "n2");
  const md = M.tarefaParaMarkdown(d);
  assert.match(md, /\*\*Passos descartados \(não vão ser feitos\):\*\*\n- Enviar a planilha para Marina \(Marina\)/);
  assert.equal(/- \[[ x]\] Enviar a planilha para Marina \(Marina\)/.test(md), false, "não aparece como passo");
  assert.equal(M.tarefaParaMarkdown(doDefeito()).includes("descartados"), false, "sem descarte, o espelho é o de antes");
});

teste("passo solto: cria a nota do dia na primeira vez, reaproveita nas seguintes e não inventa nada", () => {
  const t0 = tarefa([registro("r1", "2026-03-10", [passo("a", "Um passo antigo")])]);
  const t1 = P.comPassoAvulso(t0, { texto: "  Ligar para o fornecedor  ", responsavel: "Bruno Lima", prazo: "2026-03-20" }, "2026-03-15", "2026-03-15T12:00:00.000Z");
  assert.equal(t1.registros.length, 2);
  const nota = t1.registros.find((r) => r.id !== "r1");
  assert.equal(nota.tipo, "nota");
  assert.equal(nota.data, "2026-03-15");
  assert.equal(nota.titulo, P.tituloDosPassosAvulsos("2026-03-15"));
  assert.deepEqual(nota.proximosPassos.map((p) => [p.texto, p.responsavel, p.prazo, p.feito]), [["Ligar para o fornecedor", "Bruno Lima", "2026-03-20", false]]);
  assert.match(nota.proximosPassos[0].id, /^[a-zA-Z0-9_-]{1,80}$/);
  const t2 = P.comPassoAvulso(t1, { texto: "Pedir o orçamento" }, "2026-03-15", "2026-03-15T13:00:00.000Z");
  assert.equal(t2.registros.length, 2, "o segundo passo do dia entra na mesma nota");
  assert.equal(t2.registros.find((r) => r.id === nota.id).proximosPassos.length, 2);
  const t3 = P.comPassoAvulso(t2, { texto: "Outro dia" }, "2026-03-16", "2026-03-16T09:00:00.000Z");
  assert.equal(t3.registros.length, 3, "no dia seguinte, outra nota");
  assert.equal(P.comPassoAvulso(t3, { texto: "   " }, "2026-03-16"), t3, "sem texto, nada muda");
  assert.equal(P.comPassoAvulso(t3, { texto: "Prazo torto", prazo: "amanhã" }, "2026-03-16").registros.at(-1).proximosPassos.at(-1).prazo ?? null, null);
});

teste("passo solto: uma nota do usuário com o mesmo título não é usada como depósito", () => {
  const minha = registro("rMinha", "2026-03-15", [], { titulo: P.tituloDosPassosAvulsos("2026-03-15"), anotacoes: "Texto meu." });
  const d = P.comPassoAvulso(tarefa([minha]), { texto: "Novo passo" }, "2026-03-15", "2026-03-15T12:00:00.000Z");
  assert.equal(d.registros.length, 2);
  assert.equal(d.registros.find((r) => r.id === "rMinha").proximosPassos.length, 0);
});

// ---------- cobrança ----------

teste("mensagemDePendencias: uma linha por passo, com a tarefa, desde quando e o prazo", () => {
  const texto = P.mensagemDePendencias("Marina Souza", [
    { tarefa: { titulo: "Migrar o cadastro" }, registro: { data: "2026-03-10" }, passo: { texto: "Enviar a planilha", prazo: "2026-03-20" } },
    { tarefa: { titulo: "Contrato novo" }, registro: { data: "2026-03-02" }, passo: { texto: "Revisar a minuta", prazo: null } },
  ]);
  const linhas = texto.split("\n");
  assert.equal(linhas[0], "Pendências com Marina Souza:");
  assert.equal(linhas.length, 3);
  assert.match(linhas[1], /^- Enviar a planilha \(Migrar o cadastro, desde .+, prazo .+\)$/);
  assert.match(linhas[2], /^- Revisar a minuta \(Contrato novo, desde [^,]+\)$/);
  assert.equal(texto.includes("—"), false);
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
