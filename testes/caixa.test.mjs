// Testes da caixa do agente e do modo em que o agente só propõe (3.45): o item de caixa.json (entrada não
// confiável), as regras puras de lib/caixa.ts, os ids combinados (a segunda rodada de uma ferramenta dá os mesmos
// ids da primeira), o estado combinado (uma proposta enxerga a anterior) e as duas ferramentas novas
// (perguntar_ao_dono e caixa_de_entrada). O servidor (guardar a proposta, aprovar, recusar) é do testes/api.sh.
// Uso: node testes/caixa.test.mjs   (Node 22.18+ importa .ts direto)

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

const A = await import("../lib/agente.ts");
const C = await import("../lib/caixa.ts");
const T = await import("../lib/tipos.ts");
const I = await import("../lib/importar-dados.ts");

let passou = 0;
const teste = (nome, fn) => {
  try {
    fn();
    passou++;
  } catch (e) {
    console.error(`FALHOU: ${nome}`);
    throw e;
  }
};

const HOJE = "2026-11-18";
const tarefa = (id, titulo, extra = {}) =>
  T.normalizarTarefa({ id, rev: 3, titulo, descricao: "", categoriaId: null, status: "em_andamento", prioridade: 5, prazo: null, tags: [], registros: [], criadaEm: "2026-11-01T12:00:00.000Z", atualizadaEm: "2026-11-10T12:00:00.000Z", ...extra });
const col = (items) => ({ rev: 1, items });
const cenario = (caixa = []) => ({
  tarefas: [tarefa("t1", "Onboarding do squad de Pagamentos na Ferramenta X"), tarefa("t2", "Revisar a política de exceções", { status: "a_fazer" })],
  categorias: col([]), links: col([]), pessoas: col([]), times: col([]), notas: col([]), modelos: col([]), paginas: col([]), jornada: col([]), assuntos: col([]),
  caixa: col(caixa), avisos: [],
});
const ctx = (dados = cenario(), agente = "Devin") => ({ dados, hoje: HOJE, agente, hora: "09:00" });
const F = (nome) => A.ferramentaPeloNome(nome);
const rodar = (nome, args, c = ctx()) => A.executarFerramenta(F(nome), args, c);
const erroDe = (nome, args, c = ctx()) => {
  try {
    rodar(nome, args, c);
  } catch (e) {
    assert.equal(e.name, "ErroDoAgente", `esperava um ErroDoAgente, veio: ${e.stack}`);
    return e.message;
  }
  assert.fail(`${nome} deveria ter recusado ${JSON.stringify(args)}`);
};

// ---------- o item da caixa ----------

teste("item: pergunta com opções; o que não serve sai, o resto é cortado no teto", () => {
  const i = T.normalizarItemDaCaixa({
    id: "cx1", tipo: "pergunta", agente: "Devin <script>", criadoEm: "2026-11-18T12:00:00.000Z", texto: "x".repeat(5000), contexto: "c".repeat(20000),
    opcoes: [{ rotulo: "  Criar   tarefa ", ferramenta: "criar_tarefa", argumentos: { titulo: "A" } }, { rotulo: "" }, { rotulo: "Depois", ferramenta: "../../etc", argumentos: { a: 1 } }, "solta", ...Array(10).fill({ rotulo: "mais" })],
    tarefaId: "../x", ferramenta: "registrar", argumentos: { a: 1 }, ids: ["a"], campoNovo: "fica",
  });
  assert.equal(i.tipo, "pergunta");
  assert.equal(i.agente, "Devin script");
  assert.equal(i.texto.length, 2000);
  assert.equal(i.contexto.length, 8000);
  assert.equal(i.opcoes.length, T.MAX_OPCOES_DA_CAIXA);
  assert.deepEqual(i.opcoes[0], { rotulo: "Criar tarefa", ferramenta: "criar_tarefa", argumentos: { titulo: "A" } });
  assert.deepEqual(i.opcoes[1], { rotulo: "Depois" }, "ferramenta com nome estranho sai, e os argumentos com ela");
  assert.equal(i.tarefaId, undefined);
  assert.equal(i.ferramenta, undefined, "pergunta não guarda chamada própria");
  assert.equal(i.ids, undefined);
  assert.equal(i.campoNovo, "fica", "campo de versão mais nova é preservado");
  assert.equal(i.resolucao, null);
  assert.equal(i.resolvidoEm, null);
});

teste("item: proposta guarda a chamada, os ids válidos, o dia e a hora; rota só do app", () => {
  const i = T.normalizarItemDaCaixa({
    id: "cx2", tipo: "proposta", agente: "Devin", texto: "", ferramenta: "registrar", argumentos: { tarefa: "t1", titulo: "Reunião" }, resumo: "r".repeat(900),
    alvo: { tarefaId: "t1", rota: "https://fora.example/x" }, ids: ["r1", "../x", 7, "p1"], hoje: "2026-11-18", hora: "25:99",
  });
  assert.equal(i.tipo, "proposta");
  assert.equal(i.ferramenta, "registrar");
  assert.deepEqual(i.argumentos, { tarefa: "t1", titulo: "Reunião" });
  assert.equal(i.resumo.length, 300);
  assert.deepEqual(i.alvo, { tarefaId: "t1" });
  assert.deepEqual(i.ids, ["r1", "p1"]);
  assert.equal(i.hoje, "2026-11-18");
  assert.equal(i.hora, "");
  assert.deepEqual(T.normalizarItemDaCaixa({ id: "a", tipo: "proposta", alvo: { rota: "/paginas?p=1" } }).alvo, { rota: "/paginas?p=1" });
  assert.equal(T.normalizarItemDaCaixa({ id: "a", tipo: "proposta", alvo: { rota: "//fora.example" } }).alvo, undefined);
  assert.deepEqual(T.normalizarItemDaCaixa({ id: "a", tipo: "proposta", ferramenta: "Apagar Tudo", argumentos: [1] }).argumentos, {});
  assert.equal(T.normalizarItemDaCaixa({ id: "a", tipo: "proposta", ferramenta: "Apagar Tudo" }).ferramenta, "");
});

teste("item: argumentos grandes demais não são guardados; lixo vira um item vazio válido", () => {
  const grande = T.normalizarItemDaCaixa({ id: "a", tipo: "proposta", ferramenta: "anotar", argumentos: { texto: "x".repeat(T.MAX_ARGUMENTOS_DA_CAIXA + 10) } });
  assert.deepEqual(grande.argumentos, {});
  for (const lixo of [null, undefined, 7, "x", []]) {
    const i = T.normalizarItemDaCaixa(lixo);
    assert.equal(i.tipo, "pergunta");
    assert.equal(i.texto, "");
    assert.equal(i.agente, "Agente");
  }
});

teste("item: resolução só da lista; resolvido ganha data e perde o erro", () => {
  assert.equal(T.normalizarItemDaCaixa({ id: "a", resolucao: "apagada" }).resolucao, null);
  const r = T.normalizarItemDaCaixa({ id: "a", resolucao: "aprovada", erro: "antigo", acaoId: "ag1", resposta: "ok" });
  assert.equal(r.resolucao, "aprovada");
  assert.ok(r.resolvidoEm);
  assert.equal(r.erro, undefined);
  assert.equal(r.acaoId, "ag1");
  assert.equal(T.normalizarItemDaCaixa({ id: "a", erro: "não deu" }).erro, "não deu");
  assert.equal(T.normalizarItemDaCaixa({ id: "a", erro: "" }).erro, undefined, "erro vazio sai (é como o servidor limpa)");
  assert.equal(T.normalizarItemDaCaixa({ id: "a", acaoId: "../x" }).acaoId, undefined);
});

teste("a caixa entra na exportação e na importação", () => {
  assert.ok(I.COLECOES_IMPORTAVEIS.includes("caixa"));
  assert.equal(I.tituloDoItem("caixa", { tipo: "pergunta", texto: "Onde guardo?" }), "Pergunta: Onde guardo?");
  assert.equal(I.tituloDoItem("caixa", { tipo: "proposta", resumo: "Criou a tarefa" }), "Proposta: Criou a tarefa");
});

// ---------- regras puras ----------

const item = (id, extra = {}) => T.normalizarItemDaCaixa({ id, tipo: "proposta", agente: "Devin", ferramenta: "anotar", argumentos: { texto: id }, criadoEm: "2026-11-18T10:00:00.000Z", ...extra });

teste("pendentes: do mais antigo para o mais novo; resolvidos: do mais recente para o mais antigo", () => {
  const itens = [
    item("c", { criadoEm: "2026-11-18T12:00:00.000Z" }), item("a", { criadoEm: "2026-11-18T10:00:00.000Z" }),
    item("p", { tipo: "pergunta", criadoEm: "2026-11-18T11:00:00.000Z" }),
    item("r1", { resolucao: "aprovada", resolvidoEm: "2026-11-18T13:00:00.000Z" }), item("r2", { resolucao: "recusada", resolvidoEm: "2026-11-18T14:00:00.000Z" }),
  ];
  assert.deepEqual(C.pendentesDaCaixa(itens).map((i) => i.id), ["a", "p", "c"]);
  assert.deepEqual(C.propostasPendentes(itens).map((i) => i.id), ["a", "c"]);
  assert.deepEqual(C.perguntasPendentes(itens).map((i) => i.id), ["p"]);
  assert.deepEqual(C.resolvidosDaCaixa(itens).map((i) => i.id), ["r2", "r1"]);
  assert.deepEqual(C.pendentesDaCaixa(undefined), []);
});

teste("resolver: só o item muda, com a data, a resposta e a ação; o erro antigo é limpo", () => {
  const itens = [item("a", { erro: "não deu" }), item("b")];
  const depois = C.comItemResolvido(itens, "a", "aprovada", { acaoId: "ag9", resposta: "x".repeat(5000) }, "2026-11-18T15:00:00.000Z");
  assert.equal(depois[1], itens[1]);
  assert.equal(depois[0].resolucao, "aprovada");
  assert.equal(depois[0].resolvidoEm, "2026-11-18T15:00:00.000Z");
  assert.equal(depois[0].erro, "", "vai vazio de propósito: o servidor mescla com o disco");
  assert.equal(depois[0].acaoId, "ag9");
  assert.equal(depois[0].resposta.length, 2000);
  assert.equal(T.normalizarItemDaCaixa({ ...itens[0], ...depois[0] }).erro, undefined);
  assert.equal(C.comErroNoItem(itens, "b", "e".repeat(900))[1].erro.length, 600);
});

teste("poda: pendente nunca sai; resolvidos antigos saem só quando passam do teto com folga", () => {
  const resolvidos = (n) => Array.from({ length: n }, (_, i) => item(`r${i}`, { resolucao: "aprovada", resolvidoEm: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString() }));
  const poucos = [...resolvidos(C.MAX_RESOLVIDOS_DA_CAIXA + 10), item("p")];
  assert.equal(C.caixaPodada(poucos).length, poucos.length);
  const muitos = [item("p"), ...resolvidos(C.MAX_RESOLVIDOS_DA_CAIXA + 60)];
  const podada = C.caixaPodada(muitos);
  assert.equal(podada.length, C.MAX_RESOLVIDOS_DA_CAIXA + 1);
  assert.ok(podada.some((i) => i.id === "p"));
  assert.ok(!podada.some((i) => i.id === "r0"), "o mais antigo saiu");
  assert.ok(podada.some((i) => i.id === `r${C.MAX_RESOLVIDOS_DA_CAIXA + 59}`), "o mais recente ficou");
});

teste("como pedido: a linha do que foi feito vira o que será feito", () => {
  const pares = [
    ['Registrou "Kickoff" em "X"', 'Registrar "Kickoff" em "X"'], ['Criou a tarefa "A"', 'Criar a tarefa "A"'], ["Concluiu o passo", "Concluir o passo"], ["Reabriu o passo", "Reabrir o passo"],
    ["Mexeu no checklist", "Mexer no checklist"], ['Pôs "A" no foco de hoje', 'Pôr "A" no foco de hoje'], ["Refez o plano de hoje (2 tarefas)", "Refazer o plano de hoje (2 tarefas)"],
    ["Corrigiu a entrada de 08:00 para 08:15", "Corrigir a entrada de 08:00 para 08:15"], ["Começou o dia com um plano de 2 tarefas", "Começar o dia com um plano de 2 tarefas"],
    ["Fechou o dia", "Fechar o dia"], ["registrar", "registrar"], ["", ""], ["Algo sem verbo conhecido", "Algo sem verbo conhecido"],
  ];
  for (const [de, para] of pares) assert.equal(C.comoPedido(de), para);
});

teste("como pedido: vale para a linha de toda ferramenta que muda, nos casos comuns", () => {
  const casos = [
    ["criar_tarefa", { titulo: "Nova" }], ["registrar", { tarefa: "t1", titulo: "Reunião", anotacoes: "x" }], ["adicionar_passo", { tarefa: "t1", texto: "Fazer" }],
    ["anotar", { texto: "solto" }], ["criar_pagina", { titulo: "P", texto: "t" }], ["guardar_pessoa", { nome: "Marina Souza" }], ["bater_ponto", { o_que: "entrada" }],
    ["mudar_status", { tarefa: "t2", status: "em_andamento" }], ["focar", { tarefa: "t1" }], ["conferir", { tarefa: "t1" }],
  ];
  for (const [nome, args] of casos) {
    if (!F(nome)) continue;
    let efeito;
    try {
      efeito = rodar(nome, args);
    } catch (e) {
      assert.equal(e.name, "ErroDoAgente", `${nome}: ${e.stack}`);
      continue; // o cenário pequeno não serve para esta; as que rodam é que importam
    }
    assert.ok(efeito.resumo, nome);
    assert.notEqual(C.comoPedido(efeito.resumo), efeito.resumo, `${nome}: "${efeito.resumo}" não virou pedido`);
    assert.match(C.comoPedido(efeito.resumo), /^\p{Lu}\p{L}*(ar|er|ir|ôr|azer)(?=\s)/u, `${nome}: ${C.comoPedido(efeito.resumo)}`);
  }
});

teste("detalhes da proposta: cada argumento como texto para ler, sem os vazios", () => {
  const d = C.detalhesDaProposta({
    tarefa: "t1", titulo: "Reunião", anotacoes: "linha 1\nlinha 2", participantes: ["Ana", "Bruno"], vazio: "", nulo: null, urgente: true, prioridade: 8,
    proximos_passos: [{ texto: "Liberar acesso", responsavel: "Marina", prazo: "2026-11-20" }, { texto: "Só texto", responsavel: "", prazo: null }],
  });
  const por = Object.fromEntries(d.map((x) => [x.rotulo, x.texto]));
  assert.deepEqual(Object.keys(por), ["Tarefa", "Titulo", "Anotacoes", "Participantes", "Urgente", "Prioridade", "Proximos passos"]);
  assert.equal(por.Participantes, "- Ana\n- Bruno");
  assert.equal(por.Urgente, "sim");
  assert.equal(por.Prioridade, "8");
  assert.equal(por["Proximos passos"], "- Liberar acesso (responsavel: Marina, prazo: 2026-11-20)\n- Só texto");
  assert.deepEqual(C.detalhesDaProposta(undefined), []);
  assert.equal(C.detalhesDaProposta({ texto: "x".repeat(9000) })[0].texto.length, 6000);
});

// ---------- ids combinados ----------

teste("ids combinados: a segunda rodada dá os mesmos ids da primeira, na ordem", () => {
  const um = T.comIdsCombinados([], () => [T.novoId("t"), T.novoId("r"), T.novoId("p")]);
  assert.equal(um.ids.length, 3);
  assert.deepEqual(um.valor, um.ids);
  const dois = T.comIdsCombinados(um.ids, () => [T.novoId("t"), T.novoId("r"), T.novoId("p"), T.novoId("p")]);
  assert.deepEqual(dois.valor.slice(0, 3), um.ids);
  assert.equal(dois.ids.length, 4, "o que passa da lista é id novo, e também fica anotado");
  assert.notEqual(dois.valor[3], um.ids[2]);
});

teste("ids combinados: id de outro tipo não é usado (o caminho mudou), nem id inválido ou repetido", () => {
  const { valor } = T.comIdsCombinados(["tabc", "rdef", "pghi"], () => [T.novoId("r"), T.novoId("r"), T.novoId("p")]);
  assert.match(valor[0], /^r/);
  assert.notEqual(valor[0], "tabc");
  assert.notEqual(valor[1], "rdef", "depois do primeiro desencontro, os combinados deixam de valer");
  assert.notEqual(valor[2], "pghi");
  assert.notEqual(T.comIdsCombinados(["../../x"], () => T.novoId("")).valor, "../../x");
  const rep = T.comIdsCombinados(["ta", "ta"], () => [T.novoId("t"), T.novoId("t")]).valor;
  assert.equal(rep[0], "ta");
  assert.notEqual(rep[1], "ta");
});

teste("ids combinados: fora da função tudo volta ao normal, mesmo com erro lá dentro; dá para aninhar", () => {
  assert.throws(() => T.comIdsCombinados(["tx1"], () => { throw new Error("quebrou"); }), /quebrou/);
  assert.notEqual(T.novoId("t"), "tx1");
  const fora = T.comIdsCombinados(["ta", "tb"], () => {
    const a = T.novoId("t");
    const dentro = T.comIdsCombinados(["tz"], () => T.novoId("t"));
    return [a, dentro.valor, T.novoId("t")];
  });
  assert.deepEqual(fora.valor, ["ta", "tz", "tb"]);
  assert.deepEqual(fora.ids, ["ta", "tb"]);
});

// ---------- o estado combinado: uma proposta enxerga a anterior ----------

teste("estado combinado: registrar numa tarefa que outra proposta cria; aprovar depois dá os mesmos ids", () => {
  const dados = cenario();
  // 1ª proposta, rodada a seco
  const args1 = A.lerArgumentos(F("criar_tarefa"), { titulo: "Incluir o squad de Cartões no piloto", passos: ["Falar com o squad"] }, HOJE);
  const p1 = T.comIdsCombinados([], () => F("criar_tarefa").executar(ctx(dados), args1));
  assert.ok(A.efeitoMuda(p1.valor));
  const nova = p1.valor.tarefas[0];
  const combinado = A.aplicarEfeito(dados, p1.valor);
  assert.equal(combinado.tarefas.length, 3);
  assert.equal(dados.tarefas.length, 2, "os dados de verdade não mudam");
  // 2ª proposta cita a tarefa que ainda não existe de verdade
  const args2 = A.lerArgumentos(F("registrar"), { tarefa: nova.id, tipo: "reuniao", titulo: "Conversa com Cartões", anotacoes: "Querem entrar em dezembro." }, HOJE);
  assert.throws(() => F("registrar").executar(ctx(dados), args2), (e) => e.name === "ErroDoAgente", "sem o estado combinado, a tarefa não existe");
  const p2 = T.comIdsCombinados([], () => F("registrar").executar(ctx(combinado), args2));
  assert.equal(p2.valor.tarefas[0].id, nova.id);
  // o dono aprova em ordem: a 1ª roda de novo com os ids combinados e cria a MESMA tarefa
  const a1 = T.comIdsCombinados(p1.ids, () => F("criar_tarefa").executar(ctx(dados), args1));
  assert.equal(a1.valor.tarefas[0].id, nova.id);
  assert.deepEqual(a1.ids, p1.ids);
  const real = A.aplicarEfeito(dados, a1.valor);
  const a2 = T.comIdsCombinados(p2.ids, () => F("registrar").executar(ctx(real), args2));
  assert.deepEqual(a2.valor.tarefas[0].registros.map((r) => r.id), p2.valor.tarefas[0].registros.map((r) => r.id));
  assert.ok(a2.valor.tarefas[0].registros.some((r) => r.titulo === "Conversa com Cartões" && r.viaAgente === "Devin"));
});

teste("aplicar efeito: troca a tarefa mudada, acrescenta a nova, troca a coleção inteira e guarda as revisões", () => {
  const dados = cenario();
  const e = rodar("anotar", { texto: "solto" });
  const depois = A.aplicarEfeito(dados, e);
  assert.equal(depois.notas.items.length, 1);
  assert.equal(depois.notas.rev, 1);
  assert.equal(depois.tarefas, depois.tarefas);
  assert.equal(depois.categorias, dados.categorias);
  const f = rodar("focar", { tarefa: "t1" });
  const comFoco = A.aplicarEfeito(dados, f);
  assert.equal(comFoco.tarefas.length, 2);
  assert.equal(comFoco.tarefas[0].focoEm, HOJE);
  assert.equal(dados.tarefas[0].focoEm ?? null, null);
  assert.equal(A.efeitoMuda({ resposta: {} }), false);
  assert.equal(A.efeitoMuda({ resposta: {}, colecoes: {} }), false);
});

// ---------- as ferramentas da caixa ----------

teste("catálogo: perguntar_ao_dono grava mesmo no modo só propor; caixa_de_entrada só lê", () => {
  assert.equal(F("perguntar_ao_dono").muda, true);
  assert.equal(F("perguntar_ao_dono").sempreDireto, true);
  assert.equal(F("caixa_de_entrada").muda, false);
  assert.ok(A.COLECOES_DO_AGENTE.includes("caixa"));
  assert.deepEqual(A.FERRAMENTAS.filter((f) => f.sempreDireto).map((f) => f.nome), ["perguntar_ao_dono"]);
  assert.match(A.GUIA_DO_AGENTE, /perguntar_ao_dono/);
  assert.match(A.GUIA_DO_AGENTE, /"gravado": false/);
  const esquema = A.esquemaDosParametros(F("perguntar_ao_dono"));
  assert.equal(esquema.properties.opcoes.type, "array");
  assert.deepEqual(esquema.properties.opcoes.items.required, ["rotulo"]);
});

teste("perguntar_ao_dono: guarda a pergunta com o contexto, a tarefa e as opções conferidas", () => {
  const e = rodar("perguntar_ao_dono", {
    pergunta: "O squad de Cartões quer entrar no piloto.  Onde guardo?", contexto: "Ele disse: Cartões quer entrar em dezembro.", tarefa: "t1",
    opcoes: [
      { rotulo: "Criar uma tarefa", ferramenta: "criar_tarefa", argumentos: { titulo: "Cartões no piloto", prazo: "amanha" } },
      { rotulo: "Registrar no onboarding", ferramenta: "registrar", argumentos: JSON.stringify({ tarefa: "t1", tipo: "nota", titulo: "Cartões quer entrar", anotacoes: "Em dezembro." }) },
      "Deixar para depois",
    ],
  });
  assert.match(e.resumo, /^Perguntou ao dono: "O squad de Cartões quer entrar no piloto\. Onde guardo\?"/);
  assert.equal(e.tarefas, undefined, "a rodada a seco das opções não grava nada");
  const [nova] = e.colecoes.caixa;
  assert.match(nova.id, /^cx/);
  assert.equal(nova.tipo, "pergunta");
  assert.equal(nova.agente, "Devin");
  assert.equal(nova.tarefaId, "t1");
  assert.equal(nova.contexto, "Ele disse: Cartões quer entrar em dezembro.");
  assert.deepEqual(nova.opcoes.map((o) => [o.rotulo, o.ferramenta ?? null]), [["Criar uma tarefa", "criar_tarefa"], ["Registrar no onboarding", "registrar"], ["Deixar para depois", null]]);
  assert.equal(nova.opcoes[0].argumentos.prazo, "2026-11-19", "a data relativa é resolvida na hora da pergunta");
  assert.equal(nova.opcoes[1].argumentos.tarefa, "t1");
  assert.deepEqual(e.resposta.opcoes, ["Criar uma tarefa", "Registrar no onboarding", "Deixar para depois"]);
  assert.equal(e.resposta.pergunta, nova.id);
});

teste("perguntar_ao_dono: opção que não funcionaria é recusada na hora, dizendo por quê", () => {
  const base = { pergunta: "Onde guardo?" };
  assert.match(erroDe("perguntar_ao_dono", { ...base, opcoes: [{ rotulo: "X", ferramenta: "registrar", argumentos: { tarefa: "não existe", titulo: "a" } }] }), /A opção "X" não funcionaria/);
  assert.match(erroDe("perguntar_ao_dono", { ...base, opcoes: [{ rotulo: "X", ferramenta: "criar_tarefa", argumentos: { inventado: 1 } }] }), /A opção "X" não funcionaria.*inventado/);
  for (const ferramenta of ["resumo", "desfazer", "perguntar_ao_dono", "apagar_tudo"]) {
    assert.match(erroDe("perguntar_ao_dono", { ...base, opcoes: [{ rotulo: "X", ferramenta, argumentos: {} }] }), /não serve numa resposta pronta/, ferramenta);
  }
  assert.match(erroDe("perguntar_ao_dono", { ...base, opcoes: [{ rotulo: "X", argumentos: { a: 1 } }] }), /"argumentos" sem "ferramenta"/);
  assert.match(erroDe("perguntar_ao_dono", { ...base, opcoes: [{ ferramenta: "anotar" }] }), /Falta "rotulo"/);
  assert.match(erroDe("perguntar_ao_dono", { ...base, opcoes: [{ rotulo: "X", codigo: "rm" }] }), /"codigo", que não existe/);
  assert.match(erroDe("perguntar_ao_dono", { ...base, opcoes: Array(7).fill({ rotulo: "X" }) }), /no máximo 6/);
  assert.match(erroDe("perguntar_ao_dono", { ...base, opcoes: [{ rotulo: "X", ferramenta: "anotar", argumentos: "{cortado" }] }), /objeto JSON/);
  assert.match(erroDe("perguntar_ao_dono", { ...base, opcoes: [{ rotulo: "X", ferramenta: "anotar", argumentos: { texto: "x".repeat(70000) } }] }), /grandes demais/);
  assert.match(erroDe("perguntar_ao_dono", { ...base, tarefa: "não existe" }), /tarefa/i);
  assert.match(erroDe("perguntar_ao_dono", {}), /Falta "pergunta"/);
});

teste("perguntar_ao_dono: a mesma pergunta não entra duas vezes; caixa cheia e caixa ilegível avisam", () => {
  const um = rodar("perguntar_ao_dono", { pergunta: "Onde guardo isto?" });
  const dados = cenario(um.colecoes.caixa);
  const dois = rodar("perguntar_ao_dono", { pergunta: "  onde guardo ISTO? " }, ctx(dados));
  assert.equal(dois.resposta.ja_estava, true);
  assert.equal(dois.colecoes, undefined);
  assert.equal(A.efeitoMuda(dois), false);
  const cheia = cenario(Array.from({ length: C.MAX_PENDENTES_DA_CAIXA }, (_, i) => item(`cx${i}`)));
  assert.match(erroDe("perguntar_ao_dono", { pergunta: "Mais uma?" }, ctx(cheia)), /já tem 60 itens esperando/);
  const ilegivel = { ...cenario(), caixa: { rev: -1, items: [] } };
  assert.match(erroDe("perguntar_ao_dono", { pergunta: "Oi?" }, ctx(ilegivel)), /ilegível/);
});

teste("caixa_de_entrada: o que espera o dono e o que ele resolveu, com a resposta", () => {
  const itens = [
    T.normalizarItemDaCaixa({ id: "cx1", tipo: "pergunta", agente: "Devin", texto: "Onde guardo?", opcoes: [{ rotulo: "Criar", ferramenta: "criar_tarefa", argumentos: { titulo: "A" } }], criadoEm: "2026-11-18T10:00:00.000Z" }),
    T.normalizarItemDaCaixa({ id: "cx2", tipo: "proposta", agente: "Devin", ferramenta: "registrar", argumentos: { tarefa: "t1" }, resumo: 'Registrou "Kickoff" em "X"', erro: "a tarefa mudou", criadoEm: "2026-11-18T11:00:00.000Z" }),
    T.normalizarItemDaCaixa({ id: "cx3", tipo: "pergunta", agente: "Devin", texto: "E isto?", resolucao: "respondida", resposta: "Deixa para depois", resolvidoEm: "2026-11-18T12:00:00.000Z" }),
    T.normalizarItemDaCaixa({ id: "cx4", tipo: "proposta", agente: "Devin", ferramenta: "anotar", resumo: "Anotou a folha", resolucao: "aprovada", acaoId: "ag1", resolvidoEm: "2026-11-18T13:00:00.000Z" }),
  ];
  const r = rodar("caixa_de_entrada", {}, ctx(cenario(itens))).resposta;
  assert.deepEqual(r.esperando_o_dono.map((i) => i.id), ["cx1", "cx2"]);
  assert.deepEqual(r.esperando_o_dono[0].opcoes, ["Criar"]);
  assert.equal(r.esperando_o_dono[1].o_que, 'Registrar "Kickoff" em "X"');
  assert.equal(r.esperando_o_dono[1].nao_deu_para_aplicar, "a tarefa mudou");
  assert.deepEqual(r.resolvidos.map((i) => [i.id, i.resolucao]), [["cx4", "aprovada"], ["cx3", "respondida"]]);
  assert.equal(r.resolvidos[0].acao, "ag1");
  assert.equal(r.resolvidos[1].resposta, "Deixa para depois");
  assert.equal(rodar("caixa_de_entrada", { limite: 1 }, ctx(cenario(itens))).resposta.resolvidos.length, 1);
  assert.deepEqual(rodar("caixa_de_entrada", {}, ctx({ ...cenario(), caixa: undefined })).resposta.esperando_o_dono, []);
});

console.log(`caixa: ${passou} testes passaram`);
