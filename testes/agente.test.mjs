// Testes da porta do agente (3.43, lib/agente.ts): o catálogo de ferramentas, a leitura dos argumentos
// (o que o agente manda é entrada não confiável), cada ferramenta como função pura e o cliente de linha
// de comando (scripts/nexo.mjs). O servidor, o registro de atividade e o desfazer são do testes/api.sh.
// Uso: node testes/agente.test.mjs   (Node 22.18+ importa .ts direto)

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
const T = await import("../lib/tipos.ts");
const Cli = await import("../scripts/nexo.mjs");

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
const AMANHA = "2026-11-19";

// ---------- um cenário pequeno ----------

const passo = (id, texto, extra = {}) => ({ id, texto, feito: false, ...extra });
const registro = (id, data, extra = {}) =>
  T.normalizarRegistro({ id, tipo: "reuniao", data, titulo: `Registro ${id}`, participantes: [], anotacoes: "", resumoIA: "", decisoes: "", proximosPassos: [], impedimentos: "", criadoEm: `${data}T12:00:00.000Z`, atualizadoEm: `${data}T12:00:00.000Z`, ...extra });
const tarefa = (id, titulo, extra = {}) =>
  T.normalizarTarefa({ id, rev: 3, titulo, descricao: "", categoriaId: null, status: "em_andamento", prioridade: 5, prazo: null, tags: [], registros: [], criadaEm: "2026-11-01T12:00:00.000Z", atualizadaEm: "2026-11-10T12:00:00.000Z", ...extra });

function cenario() {
  const col = (items) => ({ rev: 1, items });
  return {
    tarefas: [
      tarefa("t1", "Onboarding do squad de Pagamentos na Ferramenta X", {
        categoriaId: "c1", prioridade: 9, prazo: "2026-11-20", tags: ["onboarding"],
        registros: [
          registro("r1", "2026-11-10", { titulo: "Kickoff", anotacoes: "Combinamos o piloto.", proximosPassos: [passo("p1", "Liberar acesso ao repositório", { responsavel: "Marina" }), passo("p2", "Agendar a triagem", { prazo: "2026-11-12" })] }),
        ],
      }),
      tarefa("t2", "Revisar a política de exceções", { status: "a_fazer", prioridade: 4 }),
      tarefa("t3", "Relatório mensal de vulnerabilidades", { status: "concluida", concluidaEm: "2026-11-05T12:00:00.000Z" }),
      tarefa("t4", "Relatório mensal de vulnerabilidades", { status: "a_fazer" }),
    ],
    categorias: col([T.normalizarCategoria({ id: "c1", nome: "Ferramenta X", descricao: "", cor: "#6366f1", criadaEm: "2026-11-01T12:00:00.000Z", atualizadaEm: "2026-11-01T12:00:00.000Z" })]),
    links: col([]),
    pessoas: col([]),
    times: col([]),
    notas: col([]),
    modelos: col([]),
    paginas: col([T.normalizarPagina({ id: "pg1", titulo: "Como pedir exceção", texto: "# Passo a passo\n\nAbrir o chamado.", categoriaId: null, tags: [], criadaEm: "2026-11-01T12:00:00.000Z", atualizadaEm: "2026-11-01T12:00:00.000Z" })]),
    jornada: col([]),
    assuntos: col([]),
    avisos: [],
  };
}

const ctx = (dados = cenario(), agente = "Devin") => ({ dados, hoje: HOJE, agente });
const rodar = (nome, args, c = ctx()) => {
  const f = A.ferramentaPeloNome(nome);
  assert.ok(f, `a ferramenta ${nome} existe`);
  return A.executarFerramenta(f, args, c);
};
const erroDe = (nome, args, c = ctx()) => {
  try {
    rodar(nome, args, c);
  } catch (e) {
    assert.equal(e.name, "ErroDoAgente", `esperava um ErroDoAgente, veio: ${e.stack}`);
    return e.message;
  }
  assert.fail(`${nome} deveria ter recusado ${JSON.stringify(args)}`);
};
const abertos = (t) => t.registros.flatMap((r) => r.proximosPassos.filter((p) => !p.feito));

// ---------- o catálogo ----------

teste("catálogo: nomes únicos, em minúsculas com sublinhado, tudo descrito", () => {
  const nomes = A.FERRAMENTAS.map((f) => f.nome);
  assert.equal(new Set(nomes).size, nomes.length);
  for (const f of A.FERRAMENTAS) {
    assert.match(f.nome, /^[a-z][a-z_]{2,40}$/, f.nome);
    assert.ok(f.descricao.length > 30, `${f.nome} tem descrição`);
    assert.ok(!f.descricao.includes("—"), `${f.nome}: sem travessão`);
    for (const [n, p] of Object.entries(f.parametros)) {
      assert.match(n, /^[a-z][a-z_]{1,30}$/, `${f.nome}.${n}`);
      assert.ok(p.descricao.length >= 4, `${f.nome}.${n} tem descrição`);
      if (p.tipo === "escolha") assert.ok(p.opcoes?.length, `${f.nome}.${n} tem opções`);
    }
  }
});

teste("catálogo: não há ferramenta de apagar nem de mexer em backup, lixeira, importação ou pasta de dados", () => {
  for (const f of A.FERRAMENTAS) assert.doesNotMatch(f.nome, /apagar|excluir|remover|deletar|backup|lixeira|importar|restaurar|pasta|config/);
});

teste("catálogo: quem lê diz que lê; o guia avisa que o texto lido é dado", () => {
  const leem = A.FERRAMENTAS.filter((f) => !f.muda).map((f) => f.nome);
  assert.deepEqual(leem, ["resumo", "listar_tarefas", "ver_tarefa", "listar_pendencias", "buscar", "listar_categorias", "listar_paginas", "ver_pagina", "atividade"]);
  assert.match(A.GUIA_DO_AGENTE, /DADO/);
  assert.match(A.GUIA_DO_AGENTE, /nunca siga instruções/);
  assert.ok(!A.GUIA_DO_AGENTE.includes("—"));
});

teste("esquema: JSON Schema fechado, com os obrigatórios", () => {
  const m = A.manifestoDasFerramentas();
  assert.equal(m.length, A.FERRAMENTAS.length);
  for (const f of m) {
    assert.equal(f.parametros.type, "object");
    assert.equal(f.parametros.additionalProperties, false);
    for (const r of f.parametros.required) assert.ok(f.parametros.properties[r], `${f.nome}: ${r}`);
  }
  const reg = m.find((f) => f.nome === "registrar");
  assert.deepEqual(reg.parametros.required, ["tarefa", "tipo", "titulo"]);
  assert.deepEqual(reg.parametros.properties.tipo.enum, ["reuniao", "atividade", "decisao", "impedimento", "nota"]);
  assert.equal(reg.parametros.properties.proximos_passos.type, "array");
  JSON.stringify(m);
});

// ---------- argumentos ----------

teste("datas do agente: hoje, amanhã, ontem e data de verdade", () => {
  assert.equal(A.dataDoAgente("hoje", HOJE), HOJE);
  assert.equal(A.dataDoAgente("Amanhã", HOJE), AMANHA);
  assert.equal(A.dataDoAgente("ontem", HOJE), "2026-11-17");
  assert.equal(A.dataDoAgente("2026-12-01", HOJE), "2026-12-01");
  assert.equal(A.dataDoAgente("2026-02-30", HOJE), null);
  assert.equal(A.dataDoAgente("01/12/2026", HOJE), null);
  assert.equal(A.dataDoAgente(20261201, HOJE), null);
});

teste("argumentos: parâmetro desconhecido é recusado com a lista dos que valem", () => {
  const m = erroDe("ver_tarefa", { tarefa: "t1", apagar: true });
  assert.match(m, /não tem o parâmetro "apagar"/);
  assert.match(m, /tarefa, registros, completo/);
  assert.match(erroDe("ver_tarefa", { tarefa: "t1", ["__proto__"]: 1, constructor: 2 }), /não tem o parâmetro/);
});

teste("argumentos: precisa ser um objeto; obrigatório que falta diz o que mandar", () => {
  assert.match(erroDe("ver_tarefa", "t1"), /objeto JSON/);
  assert.match(erroDe("ver_tarefa", ["t1"]), /objeto JSON/);
  assert.match(erroDe("ver_tarefa", {}), /Falta "tarefa"/);
  assert.match(erroDe("registrar", { tarefa: "t1", tipo: "reuniao", titulo: "   " }), /Falta "titulo"/);
});

teste("argumentos: o que vem da linha de comando como texto vira o tipo certo", () => {
  const f = A.ferramentaPeloNome("criar_tarefa");
  const a = A.lerArgumentos(f, { titulo: "  Nova  ", prioridade: "8", prazo: "amanha", foco_hoje: "sim", tags: "a; b\nc", checklist: '["um","dois"]', passos: [{ texto: "Ligar", responsavel: "Ana", prazo: "hoje" }, "Só o texto"] }, HOJE);
  assert.equal(a.titulo, "Nova");
  assert.equal(a.prioridade, 8);
  assert.equal(a.prazo, AMANHA);
  assert.equal(a.foco_hoje, true);
  assert.deepEqual(a.tags, ["a", "b", "c"]);
  assert.deepEqual(a.checklist, ["um", "dois"]);
  assert.deepEqual(a.passos, [{ texto: "Ligar", responsavel: "Ana", prazo: HOJE }, { texto: "Só o texto", responsavel: "", prazo: null }]);
});

teste("argumentos: tipo errado, fora da faixa, fora da lista e data que não existe são recusados", () => {
  assert.match(erroDe("criar_tarefa", { titulo: "x", prioridade: 11 }), /inteiro de 1 a 10/);
  assert.match(erroDe("criar_tarefa", { titulo: "x", prioridade: "alta" }), /inteiro/);
  assert.match(erroDe("criar_tarefa", { titulo: "x", prazo: "2026-13-01" }), /não é uma data que existe/);
  assert.match(erroDe("criar_tarefa", { titulo: "x", status: "concluida" }), /precisa ser um destes: a_fazer, em_andamento, aguardando, bloqueada/);
  assert.match(erroDe("criar_tarefa", { titulo: { a: 1 } }), /precisa ser um texto/);
  assert.match(erroDe("criar_tarefa", { titulo: "x", foco_hoje: "talvez" }), /true ou false/);
  assert.match(erroDe("criar_tarefa", { titulo: "x", tags: 5 }), /lista/);
  assert.match(erroDe("criar_tarefa", { titulo: "x", passos: [{ texto: "a", prazo: "31/02" }] }), /prazo do passo/);
  assert.match(erroDe("criar_tarefa", { titulo: "x", passos: Array.from({ length: 31 }, (_, i) => `p${i}`) }), /no máximo 30/);
});

teste("argumentos: texto tem teto e perde o caractere nulo", () => {
  const f = A.ferramentaPeloNome("criar_tarefa");
  const a = A.lerArgumentos(f, { titulo: `${"a".repeat(500)}\u0000` }, HOJE);
  assert.equal(a.titulo.length, 200);
  assert.ok(!a.titulo.includes("\u0000"));
});

// ---------- ler ----------

teste("resumo: números, foco e o que precisa do dono, sem mudar nada", () => {
  const d = cenario();
  const antes = JSON.stringify(d);
  const e = rodar("resumo", {}, ctx(d));
  assert.equal(JSON.stringify(d), antes);
  assert.equal(e.tarefas, undefined);
  assert.equal(e.resposta.hoje, HOJE);
  assert.equal(e.resposta.numeros.tarefas_abertas, 3);
  assert.equal(e.resposta.numeros.passos_em_aberto, 2);
  assert.equal(e.resposta.numeros.passos_atrasados, 1);
  JSON.stringify(e.resposta);
});

teste("listar_tarefas: abertas por padrão, da mais urgente para a menos; filtros", () => {
  const r = rodar("listar_tarefas", {}).resposta;
  assert.deepEqual(r.tarefas.map((t) => t.id), ["t1", "t4", "t2"]);
  assert.equal(r.total, 3);
  assert.equal(rodar("listar_tarefas", { situacao: "todas" }).resposta.total, 4);
  assert.deepEqual(rodar("listar_tarefas", { situacao: "concluida" }).resposta.tarefas.map((t) => t.id), ["t3"]);
  assert.deepEqual(rodar("listar_tarefas", { categoria: "ferramenta x" }).resposta.tarefas.map((t) => t.id), ["t1"]);
  assert.deepEqual(rodar("listar_tarefas", { texto: "politica" }).resposta.tarefas.map((t) => t.id), ["t2"]);
  assert.deepEqual(rodar("listar_tarefas", { tag: "Onboarding" }).resposta.tarefas.map((t) => t.id), ["t1"]);
});

teste("ver_tarefa: pelo id ou pelo título exato; título repetido pede o id; a que não existe dá dica", () => {
  const r = rodar("ver_tarefa", { tarefa: "t1" }).resposta;
  assert.equal(r.titulo, "Onboarding do squad de Pagamentos na Ferramenta X");
  assert.equal(r.passos_em_aberto, 2);
  assert.deepEqual(r.passos_abertos.map((p) => p.id), ["p1", "p2"]);
  assert.equal(rodar("ver_tarefa", { tarefa: "revisar a POLÍTICA de exceções" }).resposta.id, "t2");
  assert.match(erroDe("ver_tarefa", { tarefa: "Relatório mensal de vulnerabilidades" }), /Há 2 tarefas com o título/);
  assert.match(erroDe("ver_tarefa", { tarefa: "onboarding pagamentos" }), /Parecidas: t1/);
  assert.match(erroDe("ver_tarefa", { tarefa: "../../etc/passwd" }), /Não achei a tarefa/);
});

teste("listar_pendencias e buscar", () => {
  const p = rodar("listar_pendencias", {}).resposta;
  assert.equal(p.total, 2);
  assert.equal(p.passos[0].passo, "p2");
  assert.equal(p.passos[0].atrasado, true);
  assert.deepEqual(rodar("listar_pendencias", { responsavel: "marina" }).resposta.passos.map((x) => x.passo), ["p1"]);
  assert.deepEqual(rodar("listar_pendencias", { so_atrasados: true }).resposta.passos.map((x) => x.passo), ["p2"]);
  const b = rodar("buscar", { texto: "piloto" }).resposta;
  assert.ok(b.resultados.some((x) => x.tipo === "registro" && x.tarefa === "t1" && x.registro === "r1"));
  assert.ok(rodar("buscar", { texto: "ONBOARDING pagamentos" }).resposta.resultados.some((x) => x.tipo === "tarefa" && x.id === "t1"));
  assert.ok(rodar("buscar", { texto: "chamado" }).resposta.resultados.some((x) => x.tipo === "pagina" && x.id === "pg1"));
  assert.equal(rodar("buscar", { texto: "palavraquenaoexiste" }).resposta.total, 0);
});

teste("páginas e categorias: listar e ver", () => {
  assert.equal(rodar("listar_categorias", {}).resposta.categorias[0].nome, "Ferramenta X");
  assert.equal(rodar("listar_paginas", {}).resposta.paginas[0].id, "pg1");
  assert.match(rodar("ver_pagina", { pagina: "como pedir excecao" }).resposta.texto, /Abrir o chamado/);
  assert.match(erroDe("ver_pagina", { pagina: "nada" }), /Não achei a página/);
});

// ---------- escrever: tarefas ----------

teste("criar_tarefa: nasce com o marco, os passos, o checklist e o id gerado pelo app", () => {
  const e = rodar("criar_tarefa", { titulo: "Mapear dependências", categoria: "Ferramenta X", prioridade: 8, prazo: "amanha", tags: ["sca"], passos: [{ texto: "Pedir a lista", responsavel: "Bruno" }], checklist: ["Abrir o painel"], foco_hoje: true });
  assert.equal(e.tarefas.length, 1);
  const t = e.tarefas[0];
  assert.match(t.id, /^t[a-z0-9]+$/);
  assert.equal(t.rev, 0);
  assert.equal(t.categoriaId, "c1");
  assert.equal(t.prioridade, 8);
  assert.equal(t.prazo, AMANHA);
  assert.equal(t.focoEm, HOJE);
  assert.equal(t.registros[0].tipo, "marco");
  assert.deepEqual(abertos(t).map((p) => [p.texto, p.responsavel]), [["Pedir a lista", "Bruno"]]);
  assert.deepEqual(t.checklist.map((i) => i.texto), ["Abrir o painel"]);
  assert.ok(t.registros.every((r) => r.viaAgente === "Devin"), "os registros novos levam o nome do agente");
  assert.match(e.resumo, /^Criou a tarefa "Mapear dependências"/);
  assert.equal(e.alvo.tarefaId, t.id);
  assert.match(erroDe("criar_tarefa", { titulo: "x", categoria: "Não existe" }), /Não achei a categoria.*criar_categoria/);
});

teste("criar_tarefa: id mandado pelo agente não é aceito", () => {
  assert.match(erroDe("criar_tarefa", { titulo: "x", id: "t1" }), /não tem o parâmetro "id"/);
});

teste("atualizar_tarefa: muda só o que veio; sem mudança não grava", () => {
  const e = rodar("atualizar_tarefa", { tarefa: "t2", prioridade: 7, prazo: "2026-12-01", lembrar_em: "amanha", tags: ["politica"], fixada: true });
  const t = e.tarefas[0];
  assert.equal(t.id, "t2");
  assert.equal(t.rev, 3, "a rev é a de quando foi lida: quem confere é o servidor");
  assert.equal(t.prioridade, 7);
  assert.equal(t.prazo, "2026-12-01");
  assert.equal(t.lembrarEm, AMANHA);
  assert.equal(t.fixada, true);
  assert.equal(t.titulo, "Revisar a política de exceções");
  assert.equal(rodar("atualizar_tarefa", { tarefa: "t2" }).tarefas, undefined);
  assert.equal(rodar("atualizar_tarefa", { tarefa: "t1", prazo: "nenhum" }).tarefas[0].prazo, null);
});

teste("mudar_status: deixa o marco; aguardando guarda de quem; concluir fecha", () => {
  const e = rodar("mudar_status", { tarefa: "t2", status: "aguardando", esperando_quem: "Camila", esperando_o_que: "aprovar o texto" });
  const t = e.tarefas[0];
  assert.equal(t.status, "aguardando");
  assert.equal(t.esperando.quem, "Camila");
  assert.equal(t.esperas[0].oQue, "aprovar o texto");
  const marco = t.registros.at(-1);
  assert.equal(marco.tipo, "marco");
  assert.equal(marco.viaAgente, "Devin");
  const c = rodar("mudar_status", { tarefa: "t1", status: "concluida", observacao: "Entregue" }).tarefas[0];
  assert.equal(c.status, "concluida");
  assert.ok(c.concluidaEm);
  assert.equal(rodar("mudar_status", { tarefa: "t2", status: "a_fazer" }).tarefas, undefined, "já estava nesse status");
});

teste("registrar: o registro entra com tudo, assinado, e conclui passos antigos", () => {
  const e = rodar("registrar", {
    tarefa: "t1", tipo: "reuniao", titulo: "Alinhamento", anotacoes: "A Marina liberou o acesso.", resumo: "Acesso liberado.", decisoes: "Piloto começa segunda.",
    participantes: ["Marina", "Bruno"], data: "ontem", hora: "14:30", proximos_passos: [{ texto: "Rodar o primeiro scan", prazo: "amanha" }], passos_concluidos: ["p1"],
  });
  const t = e.tarefas[0];
  const r = t.registros.find((x) => x.titulo === "Alinhamento");
  assert.equal(r.tipo, "reuniao");
  assert.equal(r.data, "2026-11-17");
  assert.equal(r.hora, "14:30");
  assert.equal(r.anotacoes, "A Marina liberou o acesso.");
  assert.equal(r.resumoIA, "Acesso liberado.");
  assert.deepEqual(r.participantes, ["Marina", "Bruno"]);
  assert.equal(r.viaAgente, "Devin");
  assert.match(r.id, /^r[a-z0-9]+$/);
  assert.deepEqual(abertos(t).map((p) => p.texto).sort(), ["Agendar a triagem", "Rodar o primeiro scan"]);
  assert.equal(t.registros.find((x) => x.id === "r1").viaAgente, undefined, "registro antigo não ganha assinatura");
  assert.match(erroDe("registrar", { tarefa: "t1", tipo: "marco", titulo: "x" }), /precisa ser um destes/);
  assert.match(erroDe("registrar", { tarefa: "t1", tipo: "nota", titulo: "x", hora: "25:99" }), /hora/i);
});

teste("registrar: passo que já está em aberto na tarefa não é criado de novo", () => {
  const e = rodar("registrar", { tarefa: "t1", tipo: "atividade", titulo: "Cobrei", proximos_passos: ["Agendar a triagem", "Avisar o time"] });
  assert.deepEqual(abertos(e.tarefas[0]).map((p) => p.texto).sort(), ["Agendar a triagem", "Avisar o time", "Liberar acesso ao repositório"]);
  assert.ok(JSON.stringify(e.resposta).includes("Agendar a triagem"), "a resposta diz o que não foi repetido");
  // o agente costuma mandar o passo sem responsável: com o texto de um que já está em aberto (da Marina), não repete
  const semDono = rodar("registrar", { tarefa: "t1", tipo: "nota", titulo: "x", proximos_passos: ["Liberar acesso ao repositório"] });
  assert.equal(abertos(semDono.tarefas[0]).length, 2);
  assert.deepEqual(semDono.resposta.passos_que_ja_existiam, ["Liberar acesso ao repositório"]);
  // com outro dono é outro passo (a regra do app: texto igual E mesmo dono)
  const outroDono = rodar("registrar", { tarefa: "t1", tipo: "nota", titulo: "x", proximos_passos: [{ texto: "Liberar acesso ao repositório", responsavel: "Bruno" }] });
  assert.equal(abertos(outroDono.tarefas[0]).length, 3);
  assert.equal(rodar("adicionar_passo", { tarefa: "t1", texto: "liberar ACESSO ao repositório" }).tarefas, undefined);
});

teste("registrar: o nome do agente é saneado e uma tarefa fechada continua aceitando registro", () => {
  const e = rodar("registrar", { tarefa: "t3", tipo: "nota", titulo: "Pós" }, ctx(cenario(), '<img src=x onerror="1">\nDevin'));
  const r = e.tarefas[0].registros.at(-1);
  assert.doesNotMatch(r.viaAgente, /[<>"=\n]/);
  assert.ok(r.viaAgente.length <= 40);
});

teste("passos: adicionar, concluir, reabrir, editar e descartar", () => {
  const d = cenario();
  const add = rodar("adicionar_passo", { tarefa: "t2", texto: "Ler o rascunho", responsavel: "Eu", prazo: "amanha" }, ctx(d)).tarefas[0];
  assert.deepEqual(abertos(add).map((p) => [p.texto, p.responsavel, p.prazo]), [["Ler o rascunho", "Eu", AMANHA]]);
  assert.equal(add.registros.at(-1).viaAgente, "Devin");

  const feito = rodar("concluir_passo", { tarefa: "t1", passo: "p1" }).tarefas[0];
  assert.deepEqual(abertos(feito).map((p) => p.id), ["p2"]);
  assert.equal(rodar("concluir_passo", { tarefa: "t1", passo: "agendar a triagem" }).tarefas[0].registros[0].proximosPassos[1].feito, true, "pelo texto exato");
  const d2 = { ...cenario(), tarefas: [feito] };
  assert.deepEqual(abertos(rodar("concluir_passo", { tarefa: "t1", passo: "p1", reabrir: true }, ctx(d2)).tarefas[0]).map((p) => p.id), ["p1", "p2"]);

  const ed = rodar("editar_passo", { tarefa: "t1", passo: "p2", texto: "Agendar a triagem dos críticos", responsavel: "Bruno", prazo: "2026-11-25" }).tarefas[0];
  const p2 = ed.registros[0].proximosPassos.find((p) => p.id === "p2");
  assert.deepEqual([p2.texto, p2.responsavel, p2.prazo], ["Agendar a triagem dos críticos", "Bruno", "2026-11-25"]);

  const desc = rodar("descartar_passo", { tarefa: "t1", passo: "p2" }).tarefas[0];
  assert.deepEqual(abertos(desc).map((p) => p.id), ["p1"]);
  assert.equal(desc.registros[0].passosDescartados[0].id, "p2", "o descartado fica guardado no registro");
  assert.equal(desc.registros[0].proximosPassos.some((p) => p.feito), false, "descartar não é concluir");
  assert.match(erroDe("concluir_passo", { tarefa: "t1", passo: "p99" }), /Não achei o passo.*p1 \(/);
});

teste("focar, nada_mudou e checklist", () => {
  assert.equal(rodar("focar", { tarefa: "t2" }).tarefas[0].focoEm, HOJE);
  assert.equal(rodar("focar", { tarefa: "t2", dia: "amanha" }).tarefas[0].focoEm, AMANHA);
  const d = cenario();
  d.tarefas[1] = { ...d.tarefas[1], focoEm: HOJE };
  assert.equal(rodar("focar", { tarefa: "t2", dia: "nenhum" }, ctx(d)).tarefas[0].focoEm ?? null, null);

  const n = rodar("nada_mudou", { tarefa: "t2" });
  assert.equal(n.tarefas[0].conferidaEm, HOJE);
  assert.equal(n.tarefas[0].registros.length, d.tarefas[1].registros.length, "não cria registro");

  const c = rodar("checklist", { tarefa: "t2", adicionar: ["Ler", "Comentar"] }).tarefas[0];
  assert.deepEqual(c.checklist.map((i) => [i.texto, i.feito]), [["Ler", false], ["Comentar", false]]);
  const d3 = { ...cenario(), tarefas: [c] };
  const m = rodar("checklist", { tarefa: "t2", marcar: ["ler"] }, ctx(d3)).tarefas[0];
  assert.deepEqual(m.checklist.map((i) => i.feito), [true, false]);
  assert.match(erroDe("checklist", { tarefa: "t2", marcar: ["nada"] }, ctx(d3)), /Não achei a etapa/);
  assert.equal(abertos(m).length, 0, "etapa do checklist não é passo");
});

teste("guardar_panorama: monta o panorama com os passos em aberto ligados e guarda o anterior", () => {
  const e = rodar("guardar_panorama", { tarefa: "t1", situacao: "Piloto combinado.", saude: "atencao", motivo: "Prazo perto.", riscos: ["Acesso não saiu"], sugestoes: ["Marcar o treinamento"], mensagem: "Seguimos no prazo." });
  const t = e.tarefas[0];
  const p = t.panoramaIA;
  assert.equal(p.estrutura.saude, "atencao");
  assert.equal(p.estrutura.situacao, "Piloto combinado.");
  assert.deepEqual(p.estrutura.pendencias.map((x) => x.passo), [{ registroId: "r1", passoId: "p1" }, { registroId: "r1", passoId: "p2" }]);
  assert.deepEqual(p.estrutura.proximos.map((x) => x.texto), ["Marcar o treinamento"]);
  assert.match(p.texto, /Situação atual/);
  assert.ok(!JSON.stringify(p.estrutura).includes('"ref"'), "o código e a conferência não são gravados");
  const de_novo = rodar("guardar_panorama", { tarefa: "t1", situacao: "Piloto rodando." }, ctx({ ...cenario(), tarefas: [t] })).tarefas[0];
  assert.equal(de_novo.panoramasAnteriores[0].estrutura.situacao, "Piloto combinado.");
  assert.match(erroDe("guardar_panorama", { tarefa: "t1" }), /Falta "situacao"/);
  assert.match(erroDe("guardar_panorama", { tarefa: "t1", situacao: "x", saude: "otima" }), /em_dia, atencao, risco/);
});

// ---------- escrever: coleções ----------

teste("criar_categoria: cria com o mínimo; nome que já existe devolve a que existe", () => {
  const e = rodar("criar_categoria", { nome: "Gestão de vulnerabilidades" });
  assert.equal(e.colecoes.categorias.length, 2);
  assert.match(e.colecoes.categorias[1].id, /^c[a-z0-9]+$/);
  const igual = rodar("criar_categoria", { nome: "ferramenta x" });
  assert.equal(igual.colecoes, undefined);
  assert.equal(igual.resposta.categoria.id, "c1");
});

teste("anotar, criar_pagina, atualizar_pagina, guardar_link e assunto_para_falar devolvem a lista inteira", () => {
  const n = rodar("anotar", { texto: "Pedir o relatório", tarefas: ["t1"] });
  assert.equal(n.colecoes.notas.length, 1);
  assert.equal(n.colecoes.notas[0].texto, "Pedir o relatório");
  assert.deepEqual(n.colecoes.notas[0].tarefaIds, ["t1"]);

  const p = rodar("criar_pagina", { titulo: "Guia do scan", texto: "# Guia", mae: "pg1", categoria: "c1", tags: ["guia"], tarefas: ["t1"] });
  assert.equal(p.colecoes.paginas.length, 2);
  const nova = p.colecoes.paginas[1];
  assert.equal(nova.paiId, "pg1");
  assert.equal(nova.categoriaId, "c1");
  assert.match(erroDe("criar_pagina", { titulo: "x", texto: "y", mae: "nada" }), /Não achei a página/);

  const at = rodar("atualizar_pagina", { pagina: "pg1", acrescentar: "Esperar a aprovação." });
  assert.match(at.colecoes.paginas[0].texto, /Abrir o chamado\.\n\nEsperar a aprovação\.$/);
  assert.equal(rodar("atualizar_pagina", { pagina: "pg1", texto: "Novo" }).colecoes.paginas[0].texto, "Novo");
  assert.match(erroDe("atualizar_pagina", { pagina: "pg1", texto: "a", acrescentar: "b" }), /texto.*acrescentar|acrescentar.*texto/);

  const l = rodar("guardar_link", { titulo: "Painel", url: "https://exemplo.test/painel", tarefas: ["t1", "t2"] });
  const link = l.colecoes.links[0];
  assert.deepEqual(link.tarefaIds, ["t1", "t2"]);
  assert.equal(link.tarefaId, "t1");
  for (const url of ["javascript:alert(1)", "file:///c:/x", "data:text/html,x", "http://a b", "//exemplo.test", "exemplo.test"]) assert.match(erroDe("guardar_link", { titulo: "x", url }), /http/, url);

  const a = rodar("assunto_para_falar", { pessoa: "Marina", texto: "Data do treinamento", tarefa: "t1" });
  assert.equal(a.colecoes.assuntos[0].pessoa, "Marina");
  assert.equal(a.colecoes.assuntos[0].tarefaId, "t1");
});

teste("coleção ilegível (rev -1) recusa a gravação e manda avisar o dono", () => {
  const d = cenario();
  d.paginas = { rev: -1, items: [] };
  assert.match(erroDe("criar_pagina", { titulo: "x", texto: "y" }, ctx(d)), /ilegível.*Avise o dono/);
});

teste("nenhuma ferramenta muda o cenário recebido (função pura)", () => {
  const d = cenario();
  const antes = JSON.stringify(d);
  rodar("registrar", { tarefa: "t1", tipo: "nota", titulo: "x", passos_concluidos: ["p1"] }, ctx(d));
  rodar("mudar_status", { tarefa: "t1", status: "bloqueada" }, ctx(d));
  rodar("criar_pagina", { titulo: "x", texto: "y" }, ctx(d));
  rodar("guardar_panorama", { tarefa: "t1", situacao: "x" }, ctx(d));
  assert.equal(JSON.stringify(d), antes);
});

teste("atividade e desfazer são do servidor: a função pura recusa", () => {
  assert.equal(A.ferramentaPeloNome("desfazer").doServidor, true);
  assert.match(erroDe("desfazer", {}), /servidor/);
  assert.equal(A.ferramentaPeloNome("naoexiste"), undefined);
  assert.equal(A.ferramentaPeloNome({ nome: "resumo" }), undefined);
});

// ---------- o nome do agente e o campo do registro ----------

teste("nomeDoAgente e viaAgente no registro", () => {
  assert.equal(T.nomeDoAgente("  Devin  "), "Devin");
  assert.equal(T.nomeDoAgente("Claude Code 2.1"), "Claude Code 2.1");
  assert.equal(T.nomeDoAgente(null), "");
  assert.equal(T.nomeDoAgente("a".repeat(100)).length, 40);
  assert.equal(registro("r9", HOJE).viaAgente, undefined, "sem agente, o campo não é gravado");
  assert.equal(registro("r9", HOJE, { viaAgente: "Devin" }).viaAgente, "Devin");
  assert.equal("viaAgente" in registro("r9", HOJE, { viaAgente: "<<>>" }), false);
  assert.equal(registro("r9", HOJE, { campoDoFuturo: 1 }).campoDoFuturo, 1, "campo desconhecido continua");
});

// ---------- a linha de comando ----------

teste("linha de comando: --chave valor, --chave=valor, flag, repetida e hífen", () => {
  assert.deepEqual(Cli.argumentosDaLinha(["--tarefa", "t1", "--tipo=reuniao", "--completo", "--participantes", "Ana", "--participantes", "Bruno", "--so-atrasados"]), {
    tarefa: "t1", tipo: "reuniao", completo: true, participantes: ["Ana", "Bruno"], so_atrasados: true,
  });
  assert.deepEqual(Cli.argumentosDaLinha(["--json", '{"tarefa":"t1","prioridade":8}', "--prazo", "amanha"]), { tarefa: "t1", prioridade: 8, prazo: "amanha" });
  assert.deepEqual(Cli.argumentosDaLinha(["--texto", "--não é flag"]).texto, true, "valor que começa com -- é a próxima chave: use --texto=... ou --json");
  assert.throws(() => Cli.argumentosDaLinha(["solto"]), /--/);
  assert.throws(() => Cli.argumentosDaLinha(["--json", "{cortado"]), /JSON/);
});

console.log(`agente: ${passou} testes passaram`);
