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
  for (const f of A.FERRAMENTAS) assert.doesNotMatch(f.nome, /apagar|excluir|remover|deletar|backup|lixeira|importar|restaurar|pasta|config|aprovar|recusar|responder|dispensar|modo/);
});

teste("catálogo: quem lê diz que lê; o guia avisa que o texto lido é dado", () => {
  const leem = A.FERRAMENTAS.filter((f) => !f.muda).map((f) => f.nome);
  assert.deepEqual(leem, ["resumo", "listar_tarefas", "ver_tarefa", "listar_pendencias", "buscar", "listar_categorias", "listar_paginas", "ver_pagina", "ver_dia", "ver_semana", "ver_rotina", "listar_pessoas", "ver_pessoa", "listar_times", "caixa_de_entrada", "atividade"]);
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

// ---------- argumentos: hora e lista de objetos (3.44) ----------

teste("argumentos: hora aceita 8:15, 0815 e 815; o que não é hora é recusado", () => {
  const f = A.ferramentaPeloNome("bater_ponto");
  assert.equal(A.lerArgumentos(f, { marca: "entrada", hora: "8:15" }, HOJE).hora, "08:15");
  assert.equal(A.lerArgumentos(f, { marca: "entrada", hora: "0815" }, HOJE).hora, "08:15");
  assert.equal(A.lerArgumentos(f, { marca: "entrada", hora: 815 }, HOJE).hora, "08:15");
  assert.throws(() => A.lerArgumentos(f, { marca: "entrada", hora: "25:00" }, HOJE), /HH:MM/);
  assert.throws(() => A.lerArgumentos(f, { marca: "entrada", hora: "cedo" }, HOJE), /HH:MM/);
});

teste("argumentos: lista de objetos tem campos fechados, obrigatórios, teto e aceita JSON em texto", () => {
  const f = A.ferramentaPeloNome("planejar_o_dia");
  const ok = A.lerArgumentos(f, { itens: [{ tarefa: "t1", o_que_fazer: "  Fechar   o piloto " }] }, HOJE);
  assert.deepEqual(ok.itens, [{ tarefa: "t1", o_que_fazer: "Fechar o piloto", por_que: "", inicio: "", fim: "" }]);
  assert.deepEqual(A.lerArgumentos(f, { itens: '[{"tarefa":"t1","o_que_fazer":"x"}]' }, HOJE).itens[0].tarefa, "t1", "da linha de comando vem como texto");
  assert.throws(() => A.lerArgumentos(f, { itens: [{ tarefa: "t1", o_que_fazer: "x", status: "concluida" }] }, HOJE), /"status", que não existe/);
  assert.throws(() => A.lerArgumentos(f, { itens: [{ tarefa: "t1" }] }, HOJE), /Falta "o_que_fazer"/);
  assert.throws(() => A.lerArgumentos(f, { itens: [{ tarefa: { id: "t1" }, o_que_fazer: "x" }] }, HOJE), /precisa ser um texto/);
  assert.throws(() => A.lerArgumentos(f, { itens: ["t1"] }, HOJE), /precisa ser um objeto/);
  assert.throws(() => A.lerArgumentos(f, { itens: "t1" }, HOJE), /lista de objetos/);
  assert.throws(() => A.lerArgumentos(f, { itens: Array.from({ length: 9 }, () => ({ tarefa: "t1", o_que_fazer: "x" })) }, HOJE), /no máximo 8/);
  const longo = A.lerArgumentos(f, { itens: [{ tarefa: "t1", o_que_fazer: "a".repeat(900) }] }, HOJE);
  assert.equal(longo.itens[0].o_que_fazer.length, 400);
  const esquema = A.manifestoDasFerramentas().find((x) => x.nome === "planejar_o_dia").parametros.properties.itens;
  assert.equal(esquema.type, "array");
  assert.equal(esquema.items.additionalProperties, false);
  assert.deepEqual(esquema.items.required, ["tarefa", "o_que_fazer"]);
});

// ---------- o dia: plano, fechamento e revisão (3.44) ----------

const G = await import("../lib/guardado.ts");
const D = await import("../lib/dia.ts");
const J = await import("../lib/jornada.ts");

// Aplica o efeito de uma ferramenta ao cenário, como o servidor faz, para encadear chamadas.
const aplicar = (dados, efeito) => ({
  ...dados,
  tarefas: dados.tarefas.map((t) => efeito.tarefas?.find((n) => n.id === t.id) ?? t).concat((efeito.tarefas ?? []).filter((n) => !dados.tarefas.some((t) => t.id === n.id))),
  ...Object.fromEntries(Object.entries(efeito.colecoes ?? {}).map(([nome, items]) => [nome, { rev: (dados[nome]?.rev ?? 0) + 1, items }])),
});
const c44 = (dados = cenario(), hora = "09:00") => ({ dados, hoje: HOJE, agente: "Devin", hora });

teste("planejar_o_dia: guarda o plano na pasta, põe o foco de hoje, marca o dia como começado e assina", () => {
  const e = rodar("planejar_o_dia", {
    itens: [{ tarefa: "t1", o_que_fazer: "Fechar o piloto", por_que: "prazo na sexta", inicio: "9", fim: "10:30" }, { tarefa: "Revisar a política de exceções", o_que_fazer: "Ler a minuta" }],
    resumo: "Dia de fechar o piloto.", fica_para_depois: [{ tarefa: "t4", motivo: "sem prazo" }], avisos: ["Reunião às 14h"],
  }, c44());
  assert.match(e.resumo, /Começou o dia com um plano de 2 tarefas/);
  assert.deepEqual(e.tarefas.map((t) => [t.id, t.focoEm]), [["t1", HOJE], ["t2", HOJE]]);
  const item = e.colecoes.assistente.find((x) => x.id === "plano");
  assert.equal(item.por, "Devin");
  const plano = D.normalizarPlanoDoDia(item.valor);
  assert.equal(plano.data, HOJE);
  assert.deepEqual(plano.itens.map((i) => [i.tarefaId, i.oQue, i.inicio, i.fim]), [["t1", "Fechar o piloto", "09:00", "10:30"], ["t2", "Ler a minuta", null, null]]);
  assert.deepEqual(plano.depois, [{ tarefaId: "t4", motivo: "sem prazo" }]);
  assert.deepEqual(plano.alertas, ["Reunião às 14h"]);
  const dia = e.colecoes.jornada.find((x) => x.id === HOJE);
  assert.ok(dia.planejouEm, "o dia foi começado");
  assert.equal(dia.blocos.length, 0, "sem pedir, nada vai para a rotina");
  assert.equal(e.resposta.refeito, false);
  assert.equal(e.alvo.rota, "/assistente");
});

teste("planejar_o_dia: reservar_na_rotina cria os blocos dos itens com horário, uma vez só", () => {
  const args = { itens: [{ tarefa: "t1", o_que_fazer: "Fechar o piloto", inicio: "09:00", fim: "10:30" }, { tarefa: "t2", o_que_fazer: "Ler" }], reservar_na_rotina: true };
  const e = rodar("planejar_o_dia", args, c44());
  const blocos = e.colecoes.jornada.find((x) => x.id === HOJE).blocos;
  assert.deepEqual(blocos.map((b) => [b.inicio, b.fim, b.tipo, b.tarefaId]), [["09:00", "10:30", "tarefa", "t1"]]);
  assert.equal(e.resposta.blocos_reservados_na_rotina, 1);
  const depois = aplicar(cenario(), e);
  const de = rodar("planejar_o_dia", args, c44(depois));
  assert.equal(de.resposta.blocos_reservados_na_rotina, undefined, "o horário que já tem o bloco da tarefa não ganha outro");
  assert.equal(aplicar(depois, de).jornada.items.find((x) => x.id === HOJE).blocos.length, 1);
});

teste("planejar_o_dia: recusa tarefa fechada, tarefa repetida, horário pela metade e dia já fechado", () => {
  assert.match(erroDe("planejar_o_dia", { itens: [{ tarefa: "t3", o_que_fazer: "x" }] }, c44()), /concluída.*não entra no plano/i);
  assert.match(erroDe("planejar_o_dia", { itens: [{ tarefa: "t1", o_que_fazer: "x" }, { tarefa: "t1", o_que_fazer: "y" }] }, c44()), /duas vezes/);
  assert.match(erroDe("planejar_o_dia", { itens: [{ tarefa: "t1", o_que_fazer: "x", inicio: "09:00" }] }, c44()), /inicio e fim/);
  assert.match(erroDe("planejar_o_dia", { itens: [{ tarefa: "t1", o_que_fazer: "x", inicio: "10:00", fim: "09:00" }] }, c44()), /depois do início/);
  assert.match(erroDe("planejar_o_dia", { itens: [{ tarefa: "naoexiste", o_que_fazer: "x" }] }, c44()), /Não achei/);
  const fechado = aplicar(cenario(), rodar("fechar_o_dia", { resumo: "Acabou." }, c44()));
  assert.match(erroDe("planejar_o_dia", { itens: [{ tarefa: "t1", o_que_fazer: "x" }] }, c44(fechado)), /já foi fechado/);
});

teste("planejar_o_dia de novo refaz o plano: o que saiu deixa de ser foco de hoje", () => {
  const um = aplicar(cenario(), rodar("planejar_o_dia", { itens: [{ tarefa: "t1", o_que_fazer: "a" }, { tarefa: "t2", o_que_fazer: "b" }] }, c44()));
  const e = rodar("planejar_o_dia", { itens: [{ tarefa: "t1", o_que_fazer: "a" }, { tarefa: "t4", o_que_fazer: "c" }] }, c44(um, "14:00"));
  assert.match(e.resumo, /Refez o plano de hoje/);
  assert.equal(e.resposta.refeito, true);
  assert.deepEqual(e.resposta.saiu_do_foco_de_hoje, ["Revisar a política de exceções"]);
  const dois = aplicar(um, e);
  assert.deepEqual(dois.tarefas.filter((t) => t.focoEm === HOJE).map((t) => t.id).sort(), ["t1", "t4"]);
  const plano = D.normalizarPlanoDoDia(G.guardadoDe(dois.assistente.items, "plano").valor);
  assert.ok(plano.refeitoEm, "o plano diz que foi refeito");
  assert.deepEqual(plano.itens.map((i) => i.tarefaId), ["t1", "t4"]);
});

teste("ver_dia: o plano com a situação de cada item, o que está em dia, a rotina e o ponto", () => {
  let d = aplicar(cenario(), rodar("planejar_o_dia", { itens: [{ tarefa: "t1", o_que_fazer: "Fechar o piloto" }] }, c44()));
  d = aplicar(d, rodar("bater_ponto", { marca: "entrada", hora: "08:10" }, c44(d)));
  const r = rodar("ver_dia", {}, c44(d, "10:00")).resposta;
  assert.equal(r.hoje, HOJE);
  assert.equal(r.comecado, true);
  assert.equal(r.fechado, false);
  assert.equal(r.plano.itens[0].titulo, "Onboarding do squad de Pagamentos na Ferramenta X");
  assert.ok(r.plano.itens[0].situacao);
  assert.equal(r.em_dia.tarefas_abertas, 3);
  assert.equal(r.rotina.ponto.entrada, "08:10");
  assert.equal(r.rotina.ponto.trabalhado, J.duracao(110));
  assert.equal(r.proximo_dia_de_trabalho, AMANHA);
  assert.equal(rodar("ver_dia", {}, c44()).resposta.plano, null, "sem plano na pasta, o agente não inventa um");
});

teste("fechar_o_dia: guarda o fechamento, leva o foco para o próximo dia de trabalho, marca o dia e devolve a daily", () => {
  const e = rodar("fechar_o_dia", {
    resumo: "Piloto fechado.", fiz: ["Fechei o piloto"], vou_fazer: ["Ler a minuta"], impedimentos: ["Acesso ao repositório"],
    amanha: [{ tarefa: "t2", o_que_fazer: "Ler a minuta", por_que: "ficou de hoje" }], fica_para_depois: [{ tarefa: "t4" }, { tarefa: "t2", motivo: "repetida some" }],
  }, c44());
  assert.match(e.resumo, /Fechou o dia, com 1 tarefa para 19\/11/);
  assert.deepEqual(e.tarefas.map((t) => [t.id, t.focoEm]), [["t2", AMANHA]]);
  const item = e.colecoes.assistente.find((x) => x.id === "fechamento");
  assert.equal(item.valor.data, HOJE);
  assert.equal(item.valor.proximo, AMANHA);
  assert.deepEqual(item.valor.depois.map((x) => x.tarefaId), ["t4"]);
  assert.ok(e.colecoes.jornada.find((x) => x.id === HOJE).fechouEm);
  assert.match(e.resposta.daily_em_texto, /Fechei o piloto/);
  const depois = aplicar(cenario(), e);
  assert.equal(rodar("ver_dia", {}, c44(depois)).resposta.fechado, true);
  // na manhã seguinte, o que foi deixado aparece
  const manha = rodar("ver_dia", {}, { dados: depois, hoje: AMANHA, agente: "Devin", hora: "08:00" }).resposta;
  assert.equal(manha.deixado_no_fechamento_de, HOJE);
  assert.deepEqual(manha.deixado.map((x) => x.tarefa), ["t2"]);
  assert.match(erroDe("fechar_o_dia", { resumo: "x", amanha: [{ tarefa: "t3", o_que_fazer: "y" }] }, c44()), /não fica para o próximo dia/);
});

teste("ver_semana e guardar_revisao_da_semana: os fatos, a revisão guardada e a página; nenhuma tarefa muda", () => {
  const sem = rodar("ver_semana", {}, c44()).resposta;
  assert.deepEqual(sem.periodo, { de: "2026-11-12", ate: HOJE });
  assert.ok(typeof sem.em_texto === "string");
  const e = rodar("guardar_revisao_da_semana", {
    resumo: "Semana de piloto.", andou: [{ tarefa: "t1", o_que: "Piloto combinado" }], emperrou: [{ tarefa: "t2", por_que: "Sem tempo", sugestao: "Reservar uma hora" }],
    mudar: [{ o_que: "Fechar o dia todo dia", por_que: "perdi o fio" }], sobre_o_combinado: "Primeira revisão.",
  }, c44());
  assert.equal(e.tarefas, undefined, "revisão não muda tarefa");
  const item = e.colecoes.assistente.find((x) => x.id === "revisao");
  assert.equal(item.valor.de, "2026-11-12");
  assert.equal(item.valor.emperrou[0].sugestao, "Reservar uma hora");
  assert.ok(item.valor.paginaId, "por padrão, vira página também");
  const pagina = e.colecoes.paginas.find((p) => p.id === item.valor.paginaId);
  assert.match(pagina.texto, /Piloto combinado/);
  assert.ok(e.colecoes.paginas.some((p) => p.titulo === "Revisões da semana"), "dentro da página mãe");
  assert.equal(e.colecoes.paginas.length, 3);
  const sem2 = rodar("guardar_revisao_da_semana", { resumo: "Só o texto.", em_pagina: false }, c44());
  assert.equal(sem2.colecoes.paginas, undefined);
  assert.deepEqual(rodar("ver_semana", {}, c44(aplicar(cenario(), e))).resposta.revisao_passada.combinou_mudar, [{ oQue: "Fechar o dia todo dia", porQue: "perdi o fio" }]);
});

// ---------- rotina e ponto (3.44) ----------

teste("bater_ponto: entrada, pausa, volta, saída e reabrir, cada um com a recusa que ensina", () => {
  let d = cenario();
  const bater = (args, hora = "12:00") => { const e = rodar("bater_ponto", args, c44(d, hora)); d = aplicar(d, e); return e; };
  assert.match(erroDe("bater_ponto", { marca: "saida", hora: "18:00" }, c44(d)), /registre a entrada antes/);
  assert.match(erroDe("bater_ponto", { marca: "inicio_da_pausa", hora: "12:00" }, c44(d)), /registre a entrada antes/);
  assert.match(bater({ marca: "entrada", hora: "8:12" }).resumo, /Registrou a entrada às 08:12/);
  assert.match(bater({ marca: "entrada", hora: "08:05" }).resumo, /Corrigiu a entrada de 08:12 para 08:05/);
  assert.match(erroDe("bater_ponto", { marca: "fim_da_pausa", hora: "13:00" }, c44(d)), /Não há pausa em aberto/);
  assert.match(bater({ marca: "inicio_da_pausa" }, "12:00").resumo, /começo da pausa às 12:00/, "sem hora, vale a de agora");
  assert.match(erroDe("bater_ponto", { marca: "inicio_da_pausa", hora: "12:30" }, c44(d)), /Já há uma pausa em aberto/);
  bater({ marca: "fim_da_pausa", hora: "13:00" });
  assert.match(erroDe("bater_ponto", { marca: "saida", hora: "07:00" }, c44(d)), /depois da entrada/);
  const saida = bater({ marca: "saida", hora: "17:30" });
  assert.equal(saida.resposta.ponto.saida, "17:30");
  assert.equal(saida.resposta.ponto.trabalhado, J.duracao(505));
  assert.match(erroDe("bater_ponto", { marca: "inicio_da_pausa", hora: "17:40" }, c44(d)), /reabra o dia/);
  assert.match(bater({ marca: "reabrir" }).resumo, /Reabriu o dia/);
  assert.match(erroDe("bater_ponto", { marca: "reabrir" }, c44(d)), /não há o que reabrir/);
  assert.match(erroDe("bater_ponto", { marca: "entrada", hora: "08:00", data: "amanha" }, c44(d)), /ainda não chegou/);
  assert.match(erroDe("bater_ponto", { marca: "entrada", data: "ontem" }, c44(d)), /Falta "hora"/);
  assert.match(bater({ marca: "entrada", hora: "08:00", data: "ontem" }).resumo, /em 17\/11/);
  assert.equal(d.jornada.items.filter((x) => x.tipo === "dia").length, 2);
});

teste("como_foi_o_bloco: fiz, continuar e não deu pela mesma conta da tela (4.2)", () => {
  let d = cenario();
  for (const b of [{ inicio: "09:00", fim: "10:00", titulo: "Chamados" }, { inicio: "10:00", fim: "11:00", titulo: "Alinhamento", participantes: ["Marina"] }, { inicio: "15:00", fim: "16:00", titulo: "Tarde" }])
    d = aplicar(d, rodar("bloco_da_rotina", b, c44(d)));
  const as = (hora) => c44(d, hora);
  assert.deepEqual(rodar("ver_rotina", {}, as("10:20")).resposta.blocos.map((b) => !!b.sem_resposta), [true, false, false]);
  const e = rodar("como_foi_o_bloco", { bloco: "chamados", resposta: "nao_deu" }, as("10:20"));
  assert.match(e.resumo, /“Chamados” foi para hoje às 11:00$/);
  assert.equal(e.resposta.destino.inicio, "11:00");
  d = aplicar(d, e);
  const blocos = rodar("ver_rotina", {}, as("10:20")).resposta.blocos;
  assert.equal(blocos.length, 4, "o bloco que não deu continua no dia");
  assert.equal(blocos[0].nao_deu, true);
  assert.equal(blocos[0].foi_para.inicio, "11:00");
  d = aplicar(d, rodar("como_foi_o_bloco", { bloco: "Alinhamento", resposta: "fiz" }, as("11:05")));
  assert.equal(rodar("ver_rotina", {}, as("11:05")).resposta.blocos.find((b) => b.titulo === "Alinhamento").feito, true);
  // o que ainda não começou, dia que não chegou, reunião que continua e id torto
  assert.match(erroDe("como_foi_o_bloco", { bloco: "Tarde", resposta: "fiz" }, as("11:05")), /só começa às 15:00/);
  assert.match(erroDe("como_foi_o_bloco", { bloco: "Alinhamento", resposta: "continuar" }, as("11:05")), /Reunião não continua/);
  assert.match(erroDe("como_foi_o_bloco", { bloco: "nada", resposta: "fiz" }, as("11:05")), /Não achei o bloco/);
  assert.match(erroDe("como_foi_o_bloco", { bloco: "Chamados", resposta: "talvez" }, as("11:05")), /resposta/);
});

teste("bloco_da_rotina: cria, muda pelo id ou pelo título, avisa o que bate e não remove", () => {
  let d = cenario();
  const e = rodar("bloco_da_rotina", { inicio: "9", fim: "10:30", tarefa: "t1" }, c44(d));
  assert.match(e.resumo, /Reservou 09:00 às 10:30 na rotina de hoje: Onboarding/);
  assert.equal(e.resposta.bloco.tipo, "tarefa");
  assert.equal(e.resposta.bloco.tarefa, "t1");
  assert.match(e.resposta.bloco.id, /^bl/);
  d = aplicar(d, e);
  const reuniao = rodar("bloco_da_rotina", { inicio: "10:00", fim: "11:00", titulo: "Alinhamento", participantes: ["Marina"] }, c44(d));
  assert.deepEqual(reuniao.resposta.bate_com, ["Onboarding do squad de Pagamentos na Ferramenta X (09:00 às 10:30)"]);
  d = aplicar(d, reuniao);
  const mudou = rodar("bloco_da_rotina", { bloco: "alinhamento", fim: "11:30", feito: true }, c44(d));
  assert.match(mudou.resumo, /Mudou o bloco "Alinhamento"/);
  assert.equal(mudou.resposta.bloco.fim, "11:30");
  assert.equal(mudou.resposta.bloco.feito, true);
  d = aplicar(d, mudou);
  const dia = d.jornada.items.find((x) => x.id === HOJE);
  assert.equal(dia.blocos.length, 2);
  assert.deepEqual(dia.blocos.find((b) => b.titulo === "Alinhamento").reuniao.participantes, ["Marina"], "mudar a hora não perde os participantes");
  const rotina = rodar("ver_rotina", {}, c44(d, "09:30")).resposta;
  assert.equal(rotina.blocos.length, 2);
  assert.equal(rotina.bloco_de_agora, "Onboarding do squad de Pagamentos na Ferramenta X");
  assert.ok(rotina.banco_de_horas.total);
  // 4.1: a hora de sair antes de entrar e os dias que ficaram sem lançar
  assert.equal(rotina.ponto.saida_se_entrar_agora, "18:30", "entrando às 09:30, 8h de trabalho e 1h de pausa");
  assert.equal(rotina.dias_sem_lancar, undefined, "sem nenhum lançamento, nada é cobrado");
  const comDesde = { ...d, jornada: { ...d.jornada, items: [...d.jornada.items.filter((x) => x.id !== "config"), T.normalizarConfigDaJornada({ id: "config", feriados: false, lancarDesde: "2026-01-05" })] } };
  assert.ok(rodar("ver_rotina", {}, c44(comDesde, "09:30")).resposta.dias_sem_lancar.length > 0, "dia de trabalho sem entrada tem que aparecer");
  assert.match(erroDe("bloco_da_rotina", { fim: "10:00", titulo: "x" }, c44(d)), /Falta "inicio"/);
  assert.match(erroDe("bloco_da_rotina", { inicio: "10:00", fim: "09:00", titulo: "x" }, c44(d)), /depois do início/);
  assert.match(erroDe("bloco_da_rotina", { inicio: "10:00", fim: "11:00" }, c44(d)), /Falta "titulo"/);
  assert.match(erroDe("bloco_da_rotina", { inicio: "10:00", fim: "11:00", titulo: "x", tipo: "tarefa" }, c44(d)), /precisa de "tarefa"/);
  assert.match(erroDe("bloco_da_rotina", { bloco: "naoexiste", fim: "12:00" }, c44(d)), /Não achei o bloco/);
  assert.match(erroDe("bloco_da_rotina", { inicio: "12:00", fim: "13:00", titulo: "Almoço", tipo: "pausa", participantes: ["Ana"] }, c44(d)), /pausa não é reunião/);
});

// ---------- pessoas e times (3.44) ----------

teste("guardar_pessoa: cadastra, completa sem apagar, soma apelidos e tags, e não duplica", () => {
  let d = cenario();
  const e = rodar("guardar_pessoa", { nome: "Marina Souza", cargo: "Tech lead", area: "squad de Pagamentos", apelidos: ["Marina"], tags: ["champion"] }, c44(d));
  assert.match(e.resumo, /Cadastrou Marina Souza/);
  assert.equal(e.resposta.criada, true);
  d = aplicar(d, e);
  const p = d.pessoas.items[0];
  assert.match(p.id, /^pe/);
  assert.equal(p.origem, "manual");
  const de = rodar("guardar_pessoa", { nome: "marina", ajuda_com: "Acesso ao repositório", apelidos: ["Mari", "MARINA"], tags: ["Champion", "appsec"] }, c44(d));
  assert.match(de.resumo, /Atualizou o cadastro de Marina Souza/);
  d = aplicar(d, de);
  assert.equal(d.pessoas.items.length, 1, "achou pelo apelido, não duplicou");
  const q = d.pessoas.items[0];
  assert.equal(q.cargo, "Tech lead", "o que não veio continua");
  assert.equal(q.ajudaCom, "Acesso ao repositório");
  assert.deepEqual(q.apelidos, ["Marina", "Mari"]);
  assert.deepEqual(q.tags, ["champion", "appsec"]);
  const ver = rodar("ver_pessoa", { pessoa: "Mari" }, c44(d)).resposta;
  assert.equal(ver.nome, "Marina Souza");
  assert.equal(ver.cadastrada, true);
  assert.equal(ver.passos_em_aberto[0].passo, "p1", "o passo que é dela, pelo apelido");
  const lista = rodar("listar_pessoas", { texto: "tech lead" }, c44(d)).resposta;
  assert.deepEqual(lista.pessoas.map((x) => x.nome), ["Marina Souza"]);
  assert.match(erroDe("ver_pessoa", { pessoa: "Fulano Inexistente" }, c44(d)), /listar_pessoas/);
  assert.match(erroDe("guardar_pessoa", { nome: "  " }, c44(d)), /nome/);
  const outra = aplicar(d, rodar("guardar_pessoa", { nome: "Bruno Lima" }, c44(d)));
  assert.match(erroDe("guardar_pessoa", { nome: "Bruno Lima", novo_nome: "Marina Souza" }, c44(outra)), /Já existe outra pessoa/);
});

teste("guardar_time: cria com quem está cadastrado, soma membros e não tira ninguém", () => {
  let d = cenario();
  d = aplicar(d, rodar("guardar_pessoa", { nome: "Marina Souza" }, c44(d)));
  d = aplicar(d, rodar("guardar_pessoa", { nome: "Bruno Lima" }, c44(d)));
  assert.match(erroDe("guardar_time", { nome: "Squad de Pagamentos", membros: ["Marina Souza", "Carla"] }, c44(d)), /Não está no cadastro: Carla/);
  const e = rodar("guardar_time", { nome: "Squad de Pagamentos", descricao: "Time do piloto", responsaveis: ["Marina Souza"] }, c44(d));
  assert.match(e.resumo, /Criou o time Squad de Pagamentos/);
  d = aplicar(d, e);
  const de = rodar("guardar_time", { nome: "squad de pagamentos", membros: ["Bruno Lima"] }, c44(d));
  d = aplicar(d, de);
  assert.equal(d.times.items.length, 1);
  const t = d.times.items[0];
  assert.equal(t.descricao, "Time do piloto");
  assert.equal(t.membroIds.length, 2, "o responsável é membro, e o Bruno entrou");
  assert.equal(t.responsavelIds.length, 1);
  assert.deepEqual(rodar("listar_times", {}, c44(d)).resposta.times, [{ nome: "Squad de Pagamentos", descricao: "Time do piloto", responsaveis: ["Marina Souza"], membros: ["Marina Souza", "Bruno Lima"] }]);
  assert.deepEqual(rodar("ver_pessoa", { pessoa: "Marina Souza" }, c44(d)).resposta.times, [{ nome: "Squad de Pagamentos", responsavel: true }]);
});

teste("coleções novas ilegíveis recusam a gravação: assistente, jornada, pessoas e times", () => {
  const com = (nome) => ({ ...cenario(), [nome]: { rev: -1, items: [] } });
  assert.match(erroDe("planejar_o_dia", { itens: [{ tarefa: "t1", o_que_fazer: "x" }] }, c44(com("assistente"))), /ilegível/);
  assert.match(erroDe("bater_ponto", { marca: "entrada", hora: "08:00" }, c44(com("jornada"))), /ilegível/);
  assert.match(erroDe("guardar_pessoa", { nome: "Ana Dias" }, c44(com("pessoas"))), /ilegível/);
  assert.match(erroDe("guardar_time", { nome: "Time" }, c44(com("times"))), /ilegível/);
});

teste("as ferramentas da 3.44 não mudam o cenário recebido", () => {
  const d = cenario();
  const foto = JSON.stringify(d);
  rodar("planejar_o_dia", { itens: [{ tarefa: "t1", o_que_fazer: "x", inicio: "09:00", fim: "10:00" }], reservar_na_rotina: true }, c44(d));
  rodar("fechar_o_dia", { resumo: "x", amanha: [{ tarefa: "t2", o_que_fazer: "y" }] }, c44(d));
  rodar("guardar_revisao_da_semana", { resumo: "x" }, c44(d));
  rodar("bater_ponto", { marca: "entrada", hora: "08:00" }, c44(d));
  rodar("bloco_da_rotina", { inicio: "09:00", fim: "10:00", titulo: "x" }, c44(d));
  rodar("guardar_pessoa", { nome: "Ana Dias" }, c44(d));
  rodar("guardar_time", { nome: "Time" }, c44(d));
  assert.equal(JSON.stringify(d), foto);
});

// ---------- o dia que cabe (4.3) ----------

teste("tamanho do passo: ao criar, ao editar e ao registrar; fora da faixa é recusado", () => {
  const d = cenario();
  const r = rodar("adicionar_passo", { tarefa: "t1", texto: "Montar o roteiro novo", tamanho_min: 45 }, c44(d));
  assert.equal(r.resposta.passo.tamanho_min, 45);
  const id = r.resposta.passo.id;
  const d2 = { ...d, tarefas: d.tarefas.map((t) => (t.id === "t1" ? r.tarefas[0] : t)) };
  assert.equal(rodar("editar_passo", { tarefa: "t1", passo: id, tamanho_min: 120 }, c44(d2)).resposta.passos_abertos.find((p) => p.id === id).tamanho_min, 120);
  assert.equal("tamanho_min" in rodar("editar_passo", { tarefa: "t1", passo: id, tamanho_min: 0 }, c44(d2)).resposta.passos_abertos.find((p) => p.id === id), false);
  assert.throws(() => rodar("adicionar_passo", { tarefa: "t1", texto: "x", tamanho_min: 2 }, c44(d)));
  assert.throws(() => rodar("registrar", { tarefa: "t1", tipo: "nota", titulo: "x", proximos_passos: [{ texto: "Outro passo qualquer", tamanho_min: "muito" }] }, c44(d)), /tamanho_min/);
});

teste("focar aceita o tempo, e ver_dia diz se cabe e de onde veio cada número", () => {
  const d = cenario();
  const r = rodar("focar", { tarefa: "t1", tempo_min: 90 }, c44(d));
  assert.deepEqual(r.tarefas[0].tempoDoFoco, { data: HOJE, min: 90 });
  const d2 = { ...d, tarefas: d.tarefas.map((t) => (t.id === "t1" ? r.tarefas[0] : t)) };
  assert.equal(rodar("focar", { tarefa: "t1", tempo_min: 90 }, c44(d2)).resposta.mudou, false);
  assert.equal(rodar("focar", { tarefa: "t1", tempo_min: 30 }, c44(d2)).resposta.tempo_min, 30);
  assert.throws(() => rodar("focar", { tarefa: "t1", dia: "nenhum", tempo_min: 30 }, c44(d2)), /tempo_min/);
  const carga = rodar("ver_dia", {}, c44(d2)).resposta.carga;
  assert.ok(carga && "cabe" in carga);
  if (carga.focos) assert.equal(carga.focos.find((f) => f.tarefa === "t1").tempo_veio_de, "o dono escolheu");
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
