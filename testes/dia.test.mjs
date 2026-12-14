// Testes do "Começar o dia" da tela Assistente (3.36, lib/dia.ts) e do "nada mudou" (conferidaEm):
// o que conferir, o prompt, a leitura da resposta colada (inclusive com cara de ataque), o que é gravado
// e o plano guardado no navegador.
// Uso: node testes/dia.test.mjs   (Node 22.18+ importa .ts direto)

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

const D = await import("../lib/dia.ts");
const T = await import("../lib/tipos.ts");
const Ac = await import("../lib/acoes.ts");
const Le = await import("../lib/lembretes.ts");
const J = await import("../lib/jornada.ts");
const E = await import("../lib/espera.ts");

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
const HOJE = dia(0);
const jornada = () => J.lerJornada({ rev: 0, items: [] });

/** Em andamento, parada há 10 dias, com dois passos em aberto. */
const ferramenta = (x = {}) => T.normalizarTarefa({
  id: "t1", titulo: "Adoção da Ferramenta X pelo squad de Pagamentos", status: "em_andamento", prioridade: 7, criadaEm: meioDia(-30), atualizadaEm: meioDia(-10),
  registros: [{ id: "r1", tipo: "reuniao", data: dia(-10), titulo: "Ponto de controle", anotacoes: "Combinamos o piloto.", criadoEm: meioDia(-10),
    proximosPassos: [{ id: "p1", texto: "Enviar a documentação de integração", feito: false }, { id: "p2", texto: "Liberar acesso ao ambiente", feito: false, responsavel: "Bruno" }] }],
  ...x,
});
/** A fazer, com prazo em 2 dias, mexida ontem. */
const relatorio = (x = {}) => T.normalizarTarefa({
  id: "t2", titulo: "Relatório mensal de vulnerabilidades", status: "a_fazer", prioridade: 5, prazo: dia(2), criadaEm: meioDia(-20), atualizadaEm: meioDia(-1),
  registros: [{ id: "r9", tipo: "nota", data: dia(-1), titulo: "Pedido do gestor", criadoEm: meioDia(-1), proximosPassos: [{ id: "p9", texto: "Levantar os números do mês", feito: false }] }],
  ...x,
});
/** Aguardando há 8 dias. */
const acesso = (x = {}) => T.normalizarTarefa({
  id: "t3", titulo: "Acesso ao painel de métricas", status: "aguardando", prioridade: 4, criadaEm: meioDia(-25), atualizadaEm: meioDia(-8),
  esperas: [{ id: "es1", quem: "Carla", oQue: "liberar o acesso", desde: dia(-8) }],
  registros: [{ id: "r5", tipo: "atividade", data: dia(-8), titulo: "Pedi o acesso", criadoEm: meioDia(-8), proximosPassos: [] }],
  ...x,
});

// ---------- "nada mudou" (conferidaEm) ----------

teste("conferidaEm: só um dia de verdade fica; valor torto sai e tarefa nunca conferida não ganha o campo", () => {
  assert.equal(T.normalizarTarefa({ id: "a", titulo: "x", conferidaEm: "2026-12-01" }).conferidaEm, "2026-12-01");
  for (const torto of ["ontem", "2026-13-40", 5, null, { a: 1 }, "2026-12-01T10:00:00Z"]) assert.ok(!("conferidaEm" in T.normalizarTarefa({ id: "a", titulo: "x", conferidaEm: torto })), String(torto));
  assert.ok(!("conferidaEm" in T.normalizarTarefa({ id: "a", titulo: "x" })));
  // campo desconhecido de uma versão mais nova continua preservado
  assert.equal(T.normalizarTarefa({ id: "a", titulo: "x", campoDoFuturo: 7 }).campoDoFuturo, 7);
});

teste("comConferida: guarda o dia, não cria registro e devolve a mesma tarefa quando nada muda", () => {
  const t = ferramenta();
  const c = Ac.comConferida(t, HOJE);
  assert.equal(c.conferidaEm, HOJE);
  assert.equal(c.registros.length, t.registros.length, "conferir não é atividade");
  assert.equal(Ac.comConferida(c, HOJE), c);
  assert.ok(!("conferidaEm" in Ac.comConferida(c, null)), "null tira o campo");
});

teste("lembretes: tarefa conferida há pouco não é cobrada por estar parada; passado o prazo, volta, dizendo que foi conferida", () => {
  const tipos = (t) => Le.gerarLembretes([t]).map((l) => l.tipo);
  assert.ok(tipos(ferramenta()).includes("parada"));
  assert.ok(!tipos(ferramenta({ conferidaEm: dia(-1) })).includes("parada"), "conferida ontem");
  const velha = Le.gerarLembretes([ferramenta({ conferidaEm: dia(-8) })]).find((l) => l.tipo === "parada");
  assert.ok(velha, "conferida há 8 dias: o aviso volta");
  assert.match(velha.titulo, /Sem movimento há 10 dias/, "o título continua dizendo há quanto tempo não há atividade");
  assert.match(velha.detalhe, /Você conferiu em /);
  // conferência mais antiga que a última atividade não conta
  assert.equal(Le.conferidaDepois(ferramenta({ conferidaEm: dia(-12) })), "");
  assert.equal(Le.diasSemConferir(ferramenta({ conferidaEm: dia(-12) })), 10);
  assert.equal(Le.diasSemConferir(ferramenta({ conferidaEm: dia(-3) })), 3);
  // data no futuro (relógio de outro PC) não esconde nada
  assert.ok(tipos(ferramenta({ conferidaEm: dia(5) })).includes("parada"));
});

teste("lembretes: conferir também segura 'sem retorno' e 'bloqueada sem novidade', mas nunca prazo vencido", () => {
  const tipos = (t) => Le.gerarLembretes([t]).map((l) => l.tipo);
  assert.ok(tipos(acesso()).includes("aguardando"));
  assert.ok(!tipos(acesso({ conferidaEm: dia(-1) })).includes("aguardando"));
  const vencida = relatorio({ prazo: dia(-2), conferidaEm: HOJE });
  assert.ok(tipos(vencida).includes("prazo_vencido"), "prazo estourado continua avisando");
});

// ---------- o que conferir ----------

teste("oQueConferir: entra o que parece desatualizado, com o motivo; prazo chegando não é motivo", () => {
  const tarefas = [ferramenta(), relatorio(), acesso()];
  const itens = D.oQueConferir(tarefas, Le.gerarLembretes(tarefas), HOJE);
  assert.deepEqual(itens.map((i) => i.tarefa.id), ["t3", "t1"], "aguardando (atenção) antes de parada (informação); a do prazo em 2 dias não entra");
  assert.match(itens[0].motivos[0], /Sem retorno de Carla há 8 dias/);
  assert.match(itens[1].motivos[0], /Sem movimento há 10 dias/);
});

teste("oQueConferir: foco de um dia que passou sem registro entra, com o motivo na frente", () => {
  const tarefas = [ferramenta({ focoEm: dia(-1) }), relatorio({ focoEm: dia(-1) }), acesso()];
  const itens = D.oQueConferir(tarefas, Le.gerarLembretes(tarefas), HOJE);
  // a t2 teve registro ontem (o dia do foco): não foi esquecida
  assert.deepEqual(itens.map((i) => i.tarefa.id), ["t1", "t3"]);
  assert.match(itens[0].motivos[0], /Foi seu foco ontem e não tem registro desde então/);
  assert.equal(itens[0].gravidade, "atencao");
  const antiga = [ferramenta({ focoEm: dia(-9) })];
  assert.ok(!D.oQueConferir(antiga, [], HOJE).length, "foco de mais de 7 dias atrás não é perguntado");
  const conferida = [ferramenta({ focoEm: dia(-2), conferidaEm: dia(-1) })];
  assert.ok(!D.oQueConferir(conferida, [], HOJE).length, "conferida depois do foco");
});

teste("oQueConferir: o que já foi olhado hoje sai (conferida hoje, registro de hoje) e tarefa fechada também", () => {
  const com = (x) => { const ts = [ferramenta(x)]; return D.oQueConferir(ts, Le.gerarLembretes(ts.map((t) => ({ ...t, conferidaEm: undefined }))), HOJE).length; };
  assert.equal(com({}), 1);
  assert.equal(com({ conferidaEm: HOJE }), 0);
  const comRegistro = ferramenta();
  comRegistro.registros.push(T.normalizarRegistro({ id: "r2", tipo: "atividade", data: HOJE, titulo: "Hoje", criadoEm: meioDia(0) }));
  assert.equal(D.oQueConferir([comRegistro], Le.gerarLembretes([ferramenta()]), HOJE).length, 0);
  assert.equal(D.oQueConferir([ferramenta({ status: "concluida" })], Le.gerarLembretes([ferramenta()]), HOJE).length, 0);
});

// ---------- o prompt ----------

const entrada = (x = {}) => ({ tarefas: [ferramenta(), relatorio(), acesso()], categorias: [], jornada: jornada(), contei: {}, hoje: HOJE, agoraMin: 9 * 60 + 5, ...x });

teste("promptDia: tarefas com código, o que eu contei com os passos em código, e a conferência", () => {
  const { prompt, base } = D.promptDia(entrada({ contei: { t1: "  Mandei a doc ontem.\n\n\n\nO Bruno ainda não liberou.  " }, motivos: { t1: ["Sem movimento há 10 dias"] } }));
  assert.deepEqual(base.tarefas.map((x) => `${x.apelido}=${x.tarefa.id}`), ["T1=t1", "T2=t3", "T3=t2"], "os códigos seguem a ordem de criação");
  assert.deepEqual(base.passos.map((p) => `${p.codigo}=${p.passoId}`), ["P1=p1", "P2=p2"], "só os passos da tarefa de que contei algo");
  assert.equal(base.contei.t1, "Mandei a doc ontem.\n\nO Bruno ainda não liberou.");
  assert.match(prompt, /Agora são 09:05\./);
  assert.match(prompt, /=== O QUE EU CONTEI ===\n\[T1\] Adoção da Ferramenta X/);
  assert.match(prompt, /Por que o app perguntou: Sem movimento há 10 dias/);
  assert.match(prompt, /Último registro: \[.*\] Reunião: Ponto de controle\. Combinamos o piloto\./);
  assert.match(prompt, /\[P2\] Liberar acesso ao ambiente \(responsável: Bruno\)/);
  assert.match(prompt, /O que aconteceu: Mandei a doc ontem\./);
  assert.ok(prompt.includes(`"ref": "${base.ref}"`));
  assert.ok(!prompt.includes("—"), "sem travessão");
});

teste("promptDia: sem nada contado, o prompt manda deixar as atualizações vazias; 'outras coisas' entra à parte", () => {
  const vazio = D.promptDia(entrada());
  assert.match(vazio.prompt, /Nada sobre uma tarefa em particular\./);
  assert.match(vazio.prompt, /Eu não contei nada desta vez: "atualizacoes" fica \[\]\./);
  assert.equal(vazio.base.passos.length, 0);
  const outras = D.promptDia(entrada({ outras: "A Carla liberou o acesso ao painel." }));
  assert.match(outras.prompt, /=== OUTRAS COISAS QUE ACONTECERAM ===\nA Carla liberou o acesso ao painel\./);
  assert.match(outras.prompt, /Uma atualização para cada tarefa/);
});

teste("promptDia: a conferência muda com o dia, com as tarefas e com os passos; não muda com o que foi escrito", () => {
  const a = D.promptDia(entrada({ contei: { t1: "x" } })).base.ref;
  assert.equal(D.promptDia(entrada({ contei: { t1: "outro texto" } })).base.ref, a);
  assert.notEqual(D.promptDia(entrada({ contei: { t1: "x" }, hoje: dia(1) })).base.ref, a);
  assert.notEqual(D.promptDia(entrada({ contei: { t1: "x" }, tarefas: [ferramenta(), relatorio()] })).base.ref, a);
  const semPasso = ferramenta();
  semPasso.registros[0].proximosPassos[0].feito = true;
  assert.notEqual(D.promptDia(entrada({ contei: { t1: "x" }, tarefas: [semPasso, relatorio(), acesso()] })).base.ref, a);
});

teste("promptDia: com tarefa demais vão as mais urgentes, e a de que contei algo entra sempre", () => {
  const muitas = Array.from({ length: 45 }, (_, i) => T.normalizarTarefa({ id: `m${i}`, titulo: `Tarefa ${i}`, status: "a_fazer", prioridade: 9, criadaEm: meioDia(-60 + i) }));
  const esquecida = T.normalizarTarefa({ id: "baixa", titulo: "Coisa sem urgência", status: "a_fazer", prioridade: 1, criadaEm: meioDia(-5) });
  const { base, prompt } = D.promptDia(entrada({ tarefas: [...muitas, esquecida], contei: { baixa: "Fiz metade." } }));
  assert.equal(base.tarefas.length, D.MAX_TAREFAS_NO_DIA);
  assert.equal(base.omitidas, 46 - D.MAX_TAREFAS_NO_DIA);
  assert.ok(base.tarefas.some((x) => x.tarefa.id === "baixa"));
  assert.match(prompt, /outras 26, menos urgentes, ficaram de fora para caber/);
});

// ---------- a resposta colada ----------

const baseComConto = () => D.promptDia(entrada({ contei: { t1: "Mandei a doc ontem. O Bruno ainda não liberou o ambiente, fiquei de cobrar." } }));
const resposta = (base, x = {}) => ({
  nexo: "dia", ref: base.ref,
  atualizacoes: [{
    tarefa: "T1", titulo: "Documentação enviada", resumo: "A documentação foi enviada. O ambiente ainda não foi liberado.",
    decisoes: [], passos_concluidos: ["P1"], proximos_passos: [{ texto: "Cobrar o Bruno sobre o ambiente", responsavel: "", prazo: dia(1) }, { texto: "Liberar acesso ao ambiente", responsavel: "Bruno", prazo: null }],
    impedimentos: ["Ambiente ainda não liberado"], status: "aguardando", esperando: { quem: "Bruno", o_que: "liberar o ambiente" },
  }],
  plano: [
    { tarefa: "T3", o_que_fazer: "Levantar os números do mês", por_que: "Vence em 2 dias", inicio: "09:30", fim: "11:00" },
    { tarefa: "[T1]", o_que_fazer: "Cobrar o Bruno", por_que: "Destrava o piloto", inicio: null, fim: null },
  ],
  fica_para_depois: [{ tarefa: "T2", motivo: "Depende da Carla" }],
  resumo: "O relatório não pode escapar.", avisos: ["Pouco tempo livre à tarde"],
  ...x,
});

teste("lerDia: a resposta vira atualizações e plano, com os códigos trocados pelos ids do app", () => {
  const { base, prompt } = baseComConto();
  const l = D.lerDia(json(resposta(base)), base, entrada().tarefas, prompt);
  assert.ok(l.ok, l.erro);
  assert.equal(l.atualizacoes.length, 1);
  const a = l.atualizacoes[0];
  assert.equal(a.tarefaId, "t1");
  assert.equal(a.deOutras, false);
  assert.deepEqual(a.concluidos.map((c) => c.passoId), ["p1"]);
  assert.equal(a.passos.length, 2);
  assert.equal(a.passos[0].prazo, dia(1));
  assert.equal(a.status, "aguardando");
  assert.deepEqual(a.esperando, { quem: "Bruno", oQue: "liberar o ambiente" });
  assert.deepEqual(l.plano.map((p) => `${p.tarefaId} ${p.inicio}-${p.fim}`), ["t2 09:30-11:00", "t1 null-null"]);
  assert.deepEqual(l.depois, [{ tarefaId: "t3", motivo: "Depende da Carla" }]);
  assert.deepEqual(l.alertas, ["Pouco tempo livre à tarde"]);
  assert.deepEqual(l.avisos, []);
});

teste("lerDia: recusa o prompt colado de volta, JSON cortado, resposta de outro pedido e de outra lista", () => {
  const { base, prompt } = baseComConto();
  const ts = entrada().tarefas;
  assert.match(D.lerDia(prompt, base, ts, prompt).erro, /Isto é o prompt/);
  assert.match(D.lerDia(json(resposta(base)).slice(0, 200), base, ts, prompt).erro, /cortado ou incompleto/);
  assert.match(D.lerDia(json({ nexo: "semana", dias: [] }), base, ts, prompt).erro, /outro pedido \(planejar a semana\)/);
  assert.match(D.lerDia(json(resposta(base, { ref: "nxyz" })), base, ts, prompt).erro, /outra lista de tarefas ou para outro dia/);
  assert.match(D.lerDia(json({ nexo: "dia", ref: base.ref, atualizacoes: [], plano: [] }), base, ts, prompt).erro, /Não sobrou nada para aplicar\. O Copilot não devolveu a atualização de 1 tarefa/);
  const nada = D.promptDia(entrada());
  assert.match(D.lerDia(json({ nexo: "dia", ref: nada.base.ref, atualizacoes: [], plano: [] }), nada.base, ts, nada.prompt).erro, /nem atualização nem plano/);
});

teste("lerDia: atualização de tarefa de que eu não contei nada fica de fora; com 'outras coisas', entra marcada", () => {
  const { base, prompt } = baseComConto();
  const ts = entrada().tarefas;
  const inventada = resposta(base, { atualizacoes: [...resposta(base).atualizacoes, { tarefa: "T2", titulo: "Acesso liberado", resumo: "A Carla liberou." }] });
  const l = D.lerDia(json(inventada), base, ts, prompt);
  assert.deepEqual(l.atualizacoes.map((a) => a.tarefaId), ["t1"]);
  assert.match(l.avisos.join(" "), /1 atualização era de uma tarefa de que você não contou nada/);
  const comOutras = D.promptDia(entrada({ contei: { t1: "Mandei a doc." }, outras: "A Carla liberou o acesso ao painel." }));
  const l2 = D.lerDia(json({ ...inventada, ref: comOutras.base.ref }), comOutras.base, ts, comOutras.prompt);
  assert.deepEqual(l2.atualizacoes.map((a) => `${a.tarefaId}:${a.deOutras}`), ["t1:false", "t3:true"]);
  // sem nada contado, nenhuma atualização vale: só o plano
  const nada = D.promptDia(entrada());
  const l3 = D.lerDia(json({ ...resposta(nada.base), ref: nada.base.ref }), nada.base, ts, nada.prompt);
  assert.ok(l3.ok);
  assert.equal(l3.atualizacoes.length, 0);
  assert.equal(l3.plano.length, 2);
});

teste("lerDia: status só da lista fechada e diferente do de agora; passo concluído só da própria tarefa e com a conferência", () => {
  const { base, prompt } = baseComConto();
  const ts = entrada().tarefas;
  const com = (x) => D.lerDia(json(resposta(base, { atualizacoes: [{ ...resposta(base).atualizacoes[0], ...x }] })), base, ts, prompt).atualizacoes[0];
  assert.equal(com({ status: "em_andamento" }).status, null, "já está em andamento");
  assert.equal(com({ status: "cancelada" }).status, null);
  assert.equal(com({ status: "a_fazer" }).status, null);
  assert.equal(com({ status: "Concluida" }).status, "concluida");
  assert.equal(com({ status: "concluida" }).esperando, null, "esperando só vale com aguardando");
  assert.deepEqual(com({ passos_concluidos: ["P1", "p2", "P9", "P1", { passo: "[P2]" }] }).concluidos.map((c) => c.passoId), ["p1", "p2"]);
  // sem a conferência, o código do passo não vale
  const semRef = D.lerDia(json(resposta(base, { ref: undefined })), base, ts, prompt);
  assert.equal(semRef.atualizacoes[0].concluidos.length, 0);
  assert.match(semRef.avisos.join(" "), /sem a conferência da lista/);
  // passo que foi concluído entre copiar e colar não volta
  const feito = ferramenta();
  feito.registros[0].proximosPassos[0].feito = true;
  assert.equal(D.lerDia(json(resposta(base)), base, [feito, relatorio(), acesso()], prompt).atualizacoes[0].concluidos.length, 0);
});

teste("lerDia: plano com no máximo 4 tarefas, sem repetir, com hora de verdade; tarefa fechada no meio tempo sai", () => {
  const muitas = Array.from({ length: 7 }, (_, i) => T.normalizarTarefa({ id: `m${i}`, titulo: `Tarefa ${i}`, status: "a_fazer", prioridade: 5, criadaEm: meioDia(-20 + i) }));
  const { base, prompt } = D.promptDia(entrada({ tarefas: muitas }));
  const plano = [
    { tarefa: "T1", o_que_fazer: "a", inicio: "9:00", fim: "10:00" }, { tarefa: "T1", o_que_fazer: "de novo" }, { tarefa: "T2", inicio: "25:00", fim: "26:00" },
    { tarefa: "T3", inicio: "11:00", fim: "10:00" }, { tarefa: "T99" }, { tarefa: "T4", inicio: "14h30", fim: "15h00" }, { tarefa: "T5" }, { tarefa: "T6" },
  ];
  const l = D.lerDia(json({ nexo: "dia", ref: base.ref, plano }), base, muitas, prompt);
  assert.deepEqual(l.plano.map((p) => `${p.tarefaId} ${p.inicio}-${p.fim}`), ["m0 09:00-10:00", "m1 null-null", "m2 null-null", "m3 14:30-15:00"]);
  assert.match(l.avisos.join(" "), /mais de 4 tarefas/);
  assert.match(l.avisos.join(" "), /1 item do plano citava uma tarefa que não está na lista/);
  const fechou = muitas.map((t) => (t.id === "m0" ? { ...t, status: "concluida" } : t));
  assert.ok(!D.lerDia(json({ nexo: "dia", ref: base.ref, plano }), base, fechou, prompt).plano.some((p) => p.tarefaId === "m0"));
});

teste("lerDia: resposta com cara de ataque não vira id, caminho, HTML interpretado nem campo estranho", () => {
  const { base, prompt } = baseComConto();
  const ts = entrada().tarefas;
  const ataque = {
    nexo: "dia", ref: base.ref, __proto__: { poluido: true }, constructor: { prototype: { poluido: true } },
    atualizacoes: [{
      tarefa: "T1", id: "../../etc/passwd", tarefaId: "t2", titulo: "<img src=x onerror=alert(1)>".repeat(50), resumo: "x".repeat(20_000),
      proximos_passos: Array.from({ length: 80 }, (_, i) => ({ texto: `passo ${i} ${"y".repeat(900)}`, responsavel: "z".repeat(500), prazo: "2026-02-31", id: "p1" })),
      passos_concluidos: ["../p1", { passo: { toString: "P1" } }, 1], status: { toString: "concluida" }, esperando: "Bruno",
      decisoes: [{ texto: { a: 1 } }, 5, "ok"], impedimentos: "um só",
    }],
    plano: [{ tarefa: "T1; DROP", o_que_fazer: "x" }, { tarefa: 3, o_que_fazer: "<script>alert(1)</script>", inicio: "<b>", fim: {} }],
    fica_para_depois: "T2", resumo: ["a", { b: 1 }, "c"], avisos: [{ texto: "cuidado" }, null, 7],
  };
  const l = D.lerDia(json(ataque), base, ts, prompt);
  assert.ok(l.ok, l.erro);
  assert.equal({}.poluido, undefined, "nada vaza para o protótipo");
  const a = l.atualizacoes[0];
  assert.equal(a.tarefaId, "t1", "o id vem do código, nunca de um campo da resposta");
  assert.ok(a.titulo.length <= 160 && a.resumo.length <= 4000);
  assert.equal(a.passos.length, 15);
  assert.ok(a.passos.every((p) => p.texto.length <= 500 && p.responsavel.length <= 120 && p.prazo === null && p.chave.startsWith("n:t1:")));
  assert.deepEqual(a.concluidos.map((c) => c.passoId), ["p1"], "o número sozinho vale como código; o resto não");
  assert.equal(a.status, null);
  assert.deepEqual(a.decisoes, ["5", "ok"]);
  assert.deepEqual(a.impedimentos, ["um só"]);
  assert.deepEqual(l.plano.map((p) => [p.tarefaId, p.inicio, p.fim]), [["t2", null, null]], "T3 (número 3) é a t2; 'T1; DROP' não é código");
  assert.equal(l.plano[0].oQue, "<script>alert(1)</script>", "fica como texto: quem mostra é o React, sem interpretar");
  assert.deepEqual(l.depois, [{ tarefaId: "t3", motivo: "" }]);
  assert.deepEqual(l.alertas, ["cuidado", "7"]);
});

// ---------- o que é gravado ----------

teste("comAtualizacaoDoDia: o registro guarda o que eu escrevi como escrevi; passo que já existe não entra de novo", () => {
  const { base, prompt } = baseComConto();
  const t = ferramenta();
  const a = D.lerDia(json(resposta(base)), base, entrada().tarefas, prompt).atualizacoes[0];
  assert.deepEqual(D.passosQueJaEstao(t, a), [a.passos[1].chave], "'Liberar acesso ao ambiente' do Bruno já está em aberto");
  const nova = D.comAtualizacaoDoDia(t, a, D.escolhasIniciais(a), base.contei.t1, [], HOJE);
  const r = nova.registros.at(-1);
  assert.equal(nova.registros.length, t.registros.length + 1);
  assert.equal(r.tipo, "atividade");
  assert.equal(r.data, HOJE);
  assert.equal(r.titulo, "Documentação enviada");
  assert.equal(r.anotacoes, "Mandei a doc ontem. O Bruno ainda não liberou o ambiente, fiquei de cobrar.");
  assert.equal(r.resumoIA, "A documentação foi enviada. O ambiente ainda não foi liberado.");
  assert.equal(r.impedimentos, "Ambiente ainda não liberado");
  assert.deepEqual(r.proximosPassos.map((p) => p.texto), ["Cobrar o Bruno sobre o ambiente"]);
  assert.match(r.proximosPassos[0].id, /^p/);
  // de início, nada é concluído e o status não muda
  assert.equal(nova.status, "em_andamento");
  assert.equal(nova.registros[0].proximosPassos[0].feito, false);
});

teste("comAtualizacaoDoDia: concluir passo e mudar status só com a escolha do usuário; aguardando leva de quem se espera", () => {
  const { base, prompt } = baseComConto();
  const t = ferramenta();
  const a = D.lerDia(json(resposta(base)), base, entrada().tarefas, prompt).atualizacoes[0];
  const nova = D.comAtualizacaoDoDia(t, a, { passos: [], concluidos: a.concluidos.map((c) => c.chave), status: true }, base.contei.t1, [], HOJE);
  assert.equal(nova.registros[0].proximosPassos[0].feito, true);
  assert.ok(nova.registros[0].proximosPassos[0].feitoEm);
  assert.equal(nova.registros[0].proximosPassos[1].feito, false);
  assert.equal(nova.status, "aguardando");
  const marco = nova.registros.at(-1);
  assert.equal(marco.tipo, "marco");
  assert.deepEqual(marco.alteracoes.status, { de: "em_andamento", para: "aguardando" });
  assert.deepEqual(E.esperasAtivas(nova).map((e) => [e.quem, e.oQue]), [["Bruno", "liberar o ambiente"]]);
  assert.equal(nova.registros.at(-2).proximosPassos.length, 0, "nenhum passo novo foi escolhido");
  // concluir pela atualização fecha a tarefa, e tarefa fechada não vira foco do plano
  const fim = D.comAtualizacaoDoDia(t, { ...a, status: "concluida", esperando: null }, { passos: [], concluidos: [], status: true }, "Terminei.", [], HOJE);
  assert.equal(fim.status, "concluida");
  assert.equal(D.comFocoDoPlano(fim, HOJE), fim);
  assert.equal(D.comFocoDoPlano(t, HOJE).focoEm, HOJE);
});

// ---------- o plano guardado no navegador ----------

teste("plano do dia: guarda os itens aplicados, vale só no dia e sabe o que já foi feito", () => {
  const { base, prompt } = baseComConto();
  const l = D.lerDia(json(resposta(base)), base, entrada().tarefas, prompt);
  const plano = D.planoAplicado(l, base, l.plano);
  assert.equal(plano.data, HOJE);
  assert.deepEqual(plano.itens.map((i) => i.tarefaId), ["t2", "t1"]);
  assert.deepEqual(D.normalizarPlanoDoDia(JSON.parse(JSON.stringify(plano))), plano, "o que foi guardado volta igual");
  assert.ok(D.planoDoDiaVale(plano, HOJE));
  assert.ok(!D.planoDoDiaVale(plano, dia(1)));
  assert.ok(!D.planoDoDiaVale(null, HOJE));
  assert.equal(D.situacaoNoPlano(relatorio({ focoEm: HOJE }), HOJE), "a_fazer");
  assert.equal(D.situacaoNoPlano(relatorio({ focoEm: null }), HOJE), "saiu");
  assert.equal(D.situacaoNoPlano(relatorio({ status: "concluida" }), HOJE), "feita");
  assert.equal(D.situacaoNoPlano(undefined, HOJE), "saiu");
  const texto = D.textoDoPlanoDoDia(plano, entrada().tarefas);
  assert.match(texto, /1\. 09:30 às 11:00: Relatório mensal de vulnerabilidades\. Levantar os números do mês/);
  assert.match(texto, /Fica para depois:\n- Acesso ao painel de métricas \(Depende da Carla\)/);
  assert.ok(!texto.includes("—"));
});

teste("plano do dia: o que vem do navegador é conferido (forma torta = sem plano)", () => {
  for (const torto of [null, 5, "x", [], { v: 2, data: HOJE, itens: [{ tarefaId: "t1" }] }, { v: 1, data: "hoje", itens: [{ tarefaId: "t1" }] }, { v: 1, data: HOJE, itens: [] }, { v: 1, data: HOJE, itens: [{ tarefaId: "../x" }] }])
    assert.equal(D.normalizarPlanoDoDia(torto), null, JSON.stringify(torto));
  const p = D.normalizarPlanoDoDia({
    v: 1, data: HOJE, feitoEm: 7, resumo: "x".repeat(5000), alertas: ["a", { b: 1 }, "c".repeat(900)],
    itens: [{ tarefaId: "t1", oQue: "o".repeat(900), inicio: "10:00", fim: "09:00" }, { tarefaId: "t1" }, { tarefaId: "t2", inicio: "08:00", fim: "09:30", estranho: "<b>" }, { tarefaId: "__proto__" }],
    depois: [{ tarefaId: "t3", motivo: 9 }, { tarefaId: "a b" }], extra: { nada: 1 },
  });
  assert.deepEqual(p.itens.map((i) => [i.tarefaId, i.inicio, i.fim]), [["t1", null, null], ["t2", "08:00", "09:30"], ["__proto__", null, null]]);
  assert.ok(p.itens[0].oQue.length <= 400 && p.resumo.length <= 900);
  assert.deepEqual(p.alertas.map((a) => a.length), [1, 300]);
  assert.deepEqual(p.depois, [{ tarefaId: "t3", motivo: "9" }]);
  assert.ok(!("extra" in p) && !("estranho" in p.itens[1]));
});

console.log(`\n${total - falhas} de ${total} passaram`);
process.exit(falhas ? 1 : 0);
