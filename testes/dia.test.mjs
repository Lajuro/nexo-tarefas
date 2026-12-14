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
  assert.match(D.lerDia(json(resposta(base, { ref: "nxyz" })), base, ts, prompt).erro, /outra lista de tarefas, para outro dia ou para outro momento do dia/);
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

// ---------- 3.37: durante o dia e fechar o dia ----------

const F = await import("../lib/fechar-dia.ts");
const Fe = await import("../lib/fechamento.ts");
const PROXIMO = Fe.proximoDiaDeTrabalho(HOJE, [1, 2, 3, 4, 5]);
const hojeAoMeioDia = meioDia(0);
/** O plano de hoje: o relatório (09:30 às 11:00) e a ferramenta, as duas como foco de hoje. */
const planoDeHoje = (x = {}) => ({
  v: 1, data: HOJE, feitoEm: hojeAoMeioDia, resumo: "O relatório não pode escapar.", alertas: [],
  itens: [{ tarefaId: "t2", oQue: "Levantar os números do mês", porQue: "Vence em 2 dias", inicio: "09:30", fim: "11:00" }, { tarefaId: "t1", oQue: "Cobrar o Bruno", porQue: "Destrava o piloto", inicio: null, fim: null }],
  depois: [], ...x,
});
const noFoco = (x = {}) => [ferramenta({ focoEm: HOJE }), relatorio({ focoEm: HOJE, ...x }), acesso()];

teste("momentoDoDia: só os três momentos valem; qualquer outra coisa é manhã", () => {
  assert.deepEqual(["manha", "durante", "fim"].map(D.momentoDoDia), ["manha", "durante", "fim"]);
  for (const torto of [null, undefined, 3, "noite", "__proto__", { a: 1 }, ["fim"]]) assert.equal(D.momentoDoDia(torto), "manha", String(torto));
});

teste("oQuePerguntar: de manhã é a lista de conferir; durante o dia o plano vem antes, sem 'nada mudou'", () => {
  const tarefas = noFoco();
  const lembretes = Le.gerarLembretes(tarefas);
  assert.deepEqual(D.oQuePerguntar("manha", tarefas, lembretes, HOJE).map((i) => i.tarefa.id), D.oQueConferir(tarefas, lembretes, HOJE).map((i) => i.tarefa.id));
  const durante = D.oQuePerguntar("durante", tarefas, lembretes, HOJE, planoDeHoje());
  // t1 está parada há 10 dias: o app já pergunta por ela, então não entra duas vezes; t2 entra pelo plano
  assert.equal(durante.filter((i) => i.tarefa.id === "t1").length, 1);
  assert.equal(durante[0].tarefa.id, "t2");
  assert.deepEqual(durante[0].motivos, ["Está no plano de hoje"]);
  assert.equal(durante[0].emDia, true);
  assert.ok(!durante.find((i) => i.tarefa.id === "t1").emDia, "a que está desatualizada continua aceitando 'nada mudou'");
  const semPlano = D.oQuePerguntar("durante", tarefas, lembretes, HOJE, null);
  assert.deepEqual(semPlano[0].motivos, ["É foco de hoje"]);
});

teste("oQuePerguntar: no fim do dia entra o foco de hoje que ficou sem registro; com registro de hoje ou conferida, não", () => {
  const lista = (tarefas) => D.oQuePerguntar("fim", tarefas, Le.gerarLembretes(tarefas), HOJE, planoDeHoje());
  const semRegistro = lista(noFoco());
  assert.equal(semRegistro[0].tarefa.id, "t2");
  assert.deepEqual(semRegistro[0].motivos, ["Era seu foco de hoje e não tem registro de hoje"]);
  assert.ok(!semRegistro[0].emDia);
  const comRegistro = relatorio({ focoEm: HOJE });
  comRegistro.registros.push(T.normalizarRegistro({ id: "rh", tipo: "atividade", data: HOJE, titulo: "Levantei os números", criadoEm: hojeAoMeioDia }));
  assert.ok(!lista([ferramenta(), comRegistro, acesso()]).some((i) => i.tarefa.id === "t2"));
  assert.ok(!lista(noFoco({ conferidaEm: HOJE })).some((i) => i.tarefa.id === "t2"));
  assert.ok(!lista(noFoco({ status: "concluida" })).some((i) => i.tarefa.id === "t2"), "tarefa fechada não é perguntada");
});

teste("promptDia durante o dia: leva o plano como está e o que já andou, e pede só o que falta", () => {
  const feita = Ac.aplicarStatus(relatorio({ focoEm: HOJE }), "concluida");
  const tarefas = [ferramenta({ focoEm: HOJE }), feita, acesso()];
  const { prompt, base } = D.promptDia(entrada({ tarefas, momento: "durante", plano: planoDeHoje(), outras: "O Bruno liberou o ambiente." }));
  assert.equal(base.momento, "durante");
  assert.equal(base.proximo, "");
  assert.match(prompt, /O meu dia já começou, eu já tenho um plano e aconteceu uma coisa/);
  assert.match(prompt, /=== O PLANO DE HOJE ATÉ AGORA ===\n1\. Relatório mensal de vulnerabilidades: Levantar os números do mês \(09:30 às 11:00\) → FEITA\n2\. \[T1\] Adoção da Ferramenta X pelo squad de Pagamentos: Cobrar o Bruno → por fazer \(sem registro de hoje\)/);
  assert.match(prompt, /=== O QUE ESTÁ REGISTRADO DE HOJE ===\n- Relatório mensal de vulnerabilidades: tarefa concluída/);
  assert.match(prompt, /=== COMO REPLANEJAR ===\n- "plano" é só o que falta do dia/);
  assert.ok(prompt.includes('"nexo": "dia"') && !prompt.includes('"daily"'));
  assert.ok(!prompt.includes("=== COMO PLANEJAR ===") && !prompt.includes("—"));
  // a resposta da manhã não serve para o pedido da tarde, mesmo com a mesma lista de tarefas
  assert.notEqual(base.ref, D.promptDia(entrada({ tarefas, outras: "O Bruno liberou o ambiente." })).base.ref);
});

teste("promptDia durante o dia: tarefa do plano entra sempre, mesmo com tarefa demais; plano de outro dia não vale", () => {
  const muitas = Array.from({ length: 30 }, (_, i) => T.normalizarTarefa({ id: `m${i}`, titulo: `Tarefa ${i}`, status: "a_fazer", prioridade: 9, criadaEm: meioDia(-60 + i) }));
  const esquecida = T.normalizarTarefa({ id: "baixa", titulo: "Coisa sem urgência", status: "a_fazer", prioridade: 1, focoEm: HOJE, criadaEm: meioDia(-5) });
  const plano = planoDeHoje({ itens: [{ tarefaId: "baixa", oQue: "Terminar", porQue: "", inicio: null, fim: null }] });
  const comPlano = D.promptDia(entrada({ tarefas: [...muitas, esquecida], momento: "durante", plano }));
  assert.ok(comPlano.base.tarefas.some((x) => x.tarefa.id === "baixa"));
  assert.match(comPlano.prompt, /1\. \[T\d+\] Coisa sem urgência: Terminar → por fazer/);
  const deOntem = D.promptDia(entrada({ tarefas: [...muitas, esquecida], momento: "durante", plano: { ...plano, data: dia(-1) } }));
  assert.match(deOntem.prompt, /Eu não montei um plano hoje\. O que estava como foco de hoje:\n- \[T\d+\] Coisa sem urgência/);
});

teste("promptDia no fim do dia: outro contrato, o próximo dia de trabalho e a daily", () => {
  const { prompt, base } = D.promptDia(entrada({ tarefas: noFoco(), momento: "fim", plano: planoDeHoje(), contei: { t2: "Levantei metade dos números." } }));
  assert.equal(base.momento, "fim");
  assert.equal(base.proximo, PROXIMO);
  assert.match(prompt, /Estou fechando o dia e quero três coisas de você/);
  assert.ok(prompt.includes('"nexo": "fechar"') && prompt.includes('"amanha": [') && prompt.includes('"vou_fazer"'));
  assert.ok(!prompt.includes('"plano": ['), "o contrato do fim não tem plano de hoje");
  assert.ok(prompt.includes(`=== O PRÓXIMO DIA DE TRABALHO ===\n${PROXIMO} (`));
  assert.match(prompt, /=== COMO PREPARAR O PRÓXIMO DIA DE TRABALHO \(.+\) ===/);
  assert.match(prompt, /=== COMO ESCREVER A DAILY ===/);
  assert.match(prompt, /O que aconteceu: Levantei metade dos números\./);
  assert.ok(prompt.includes(`"ref": "${base.ref}"`) && !prompt.includes("—"));
  const semPlano = D.promptDia(entrada({ momento: "fim" }));
  assert.match(semPlano.prompt, /=== O PLANO DE HOJE ATÉ AGORA ===\nEu não montei um plano hoje\.\n/);
  assert.match(semPlano.prompt, /=== O QUE ESTÁ REGISTRADO DE HOJE ===\nNada registrado ainda\./);
});

teste("promptDia de manhã: o que foi deixado ao fechar o dia anterior entra como combinado; sem nada deixado, o prompt é o de sempre", () => {
  const sem = D.promptDia(entrada());
  const com = D.promptDia(entrada({ deixado: { data: dia(-1), itens: [{ tarefaId: "t2", oQue: "Fechar o relatório" }, { tarefaId: "nao-existe", oQue: "x" }] } }));
  assert.match(com.prompt, /=== O QUE EU DEIXEI PARA HOJE AO FECHAR O DIA DE .+ ===\n1\. \[T3\] Fechar o relatório\n\n/);
  assert.match(com.prompt, /O que eu deixei para hoje ao fechar o dia anterior entra no plano/);
  assert.ok(!sem.prompt.includes("O QUE EU DEIXEI") && !sem.prompt.includes("fechar o dia anterior"));
  assert.equal(com.base.ref, sem.base.ref, "o que foi deixado não muda a conferência");
  // tarefa deixada que não está mais aberta some da lista
  assert.ok(!D.promptDia(entrada({ deixado: { data: dia(-1), itens: [{ tarefaId: "nao-existe", oQue: "x" }] } })).prompt.includes("O QUE EU DEIXEI"));
});

const baseDoFim = (x = {}) => D.promptDia(entrada({ tarefas: noFoco(), momento: "fim", plano: planoDeHoje(), contei: { t2: "Levantei metade dos números." }, ...x }));
const respostaDoFim = (base, x = {}) => ({
  nexo: "fechar", ref: base.ref,
  atualizacoes: [{ tarefa: "T3", titulo: "", resumo: "Metade dos números levantada.", decisoes: [], passos_concluidos: [], proximos_passos: [], impedimentos: [], status: "em_andamento" }],
  amanha: [
    { tarefa: "T3", o_que_fazer: "Terminar de levantar os números", por_que: "Vence em 2 dias", inicio: "09:00", fim: "10:00" },
    { tarefa: "T1", o_que_fazer: "Cobrar o Bruno", por_que: "Destrava o piloto" },
  ],
  fica_para_depois: [{ tarefa: "T2", motivo: "Depende da Carla" }],
  resumo: "Dia de relatório.",
  daily: { fiz: ["Levantei metade dos números do relatório."], vou_fazer: ["Terminar o relatório.", "Cobrar o Bruno."], impedimentos: ["Nenhum"] },
  ...x,
});

teste("lerDia no fim do dia: lê o que vai para o próximo dia (sem horário) e a daily", () => {
  const { base, prompt } = baseDoFim();
  const l = D.lerDia(json(respostaDoFim(base)), base, noFoco(), prompt);
  assert.ok(l.ok, l.erro);
  assert.deepEqual(l.plano.map((p) => [p.tarefaId, p.inicio, p.fim]), [["t2", null, null], ["t1", null, null]]);
  assert.deepEqual(l.daily, { fiz: ["Levantei metade dos números do relatório."], vouFazer: ["Terminar o relatório.", "Cobrar o Bruno."], impedimentos: [] });
  assert.deepEqual(l.depois, [{ tarefaId: "t3", motivo: "Depende da Carla" }]);
  assert.equal(l.atualizacoes[0].status, "em_andamento");
  // só a daily já é um fechamento; sem nada, é erro
  const soDaily = D.lerDia(json(respostaDoFim(base, { atualizacoes: [], amanha: [] })), base, noFoco(), prompt);
  assert.ok(soDaily.ok && soDaily.daily && !soDaily.plano.length);
  const semConto = baseDoFim({ contei: {} });
  const nada = D.lerDia(json(respostaDoFim(semConto.base, { atualizacoes: [], amanha: [], daily: { fiz: [], vou_fazer: [], impedimentos: [] } })), semConto.base, noFoco(), semConto.prompt);
  assert.ok(!nada.ok);
  assert.match(nada.erro, /nem atualização nem o que levar para o próximo dia/);
  // de manhã e durante o dia a daily não é lida
  const manha = baseComConto();
  assert.equal(D.lerDia(json(resposta(manha.base, { daily: { fiz: ["x"] } })), manha.base, entrada().tarefas, manha.prompt).daily, null);
});

teste("lerDia: a resposta de um momento não serve para outro (outro pedido, ou outra conferência)", () => {
  const fim = baseDoFim();
  const manha = D.promptDia(entrada({ tarefas: noFoco(), contei: { t2: "Levantei metade dos números." } }));
  const durante = D.promptDia(entrada({ tarefas: noFoco(), momento: "durante", plano: planoDeHoje(), contei: { t2: "Levantei metade dos números." } }));
  const daManhaNoFim = D.lerDia(json(resposta(manha.base)), fim.base, noFoco(), fim.prompt);
  assert.ok(!daManhaNoFim.ok);
  assert.match(daManhaNoFim.erro, /outro pedido \(começar o dia ou replanejar\)/);
  const doFimDeManha = D.lerDia(json(respostaDoFim(fim.base)), manha.base, noFoco(), manha.prompt);
  assert.ok(!doFimDeManha.ok);
  assert.match(doFimDeManha.erro, /outro pedido \(fechar o dia\)/);
  const daManhaDurante = D.lerDia(json(resposta(manha.base)), durante.base, noFoco(), durante.prompt);
  assert.ok(!daManhaDurante.ok);
  assert.match(daManhaDurante.erro, /outro momento do dia/);
});

teste("replanejamento: o que já foi feito fica, o que o plano novo não traz sai do foco, e só com plano novo", () => {
  const tarefas = [ferramenta({ focoEm: HOJE }), relatorio({ focoEm: HOJE, status: "concluida" }), acesso({ focoEm: HOJE })];
  const antes = planoDeHoje({ itens: [...planoDeHoje().itens, { tarefaId: "t3", oQue: "Cobrar a Carla", porQue: "", inicio: null, fim: null }] });
  const novo = { plano: [{ chave: "p:t3", tarefaId: "t3", oQue: "Testar o acesso", porQue: "Liberou", inicio: "14:00", fim: "15:00" }], depois: [{ tarefaId: "t1", motivo: "O Bruno só volta amanhã" }] };
  const r = D.replanejamento(antes, novo, tarefas, HOJE);
  assert.deepEqual(r.feitas.map((i) => i.tarefaId), ["t2"]);
  assert.deepEqual(r.saem, [{ chave: "x:t1", tarefaId: "t1", motivo: "O Bruno só volta amanhã" }]);
  assert.deepEqual(D.replanejamento(antes, { plano: [], depois: [] }, tarefas, HOJE), { feitas: [], saem: [] }, "resposta sem plano não tira ninguém do plano");
  assert.deepEqual(D.replanejamento(null, novo, tarefas, HOJE), { feitas: [], saem: [] });
  // quem já tinha saído do foco por conta própria não é contado de novo
  assert.deepEqual(D.replanejamento(antes, novo, [ferramenta({ focoEm: null }), ...tarefas.slice(1)], HOJE).saem, []);
});

teste("planoRefeito: feitas, depois o plano novo, depois o que o usuário não deixou sair; a hora de começar continua", () => {
  const tarefas = [ferramenta({ focoEm: HOJE }), relatorio({ focoEm: HOJE, status: "concluida" }), acesso({ focoEm: HOJE })];
  const antes = planoDeHoje({ feitoEm: "2026-12-14T11:05:00.000Z", depois: [{ tarefaId: "t3", motivo: "Depende da Carla" }] });
  const { base, prompt } = D.promptDia(entrada({ tarefas, momento: "durante", plano: antes, outras: "A Carla liberou o acesso." }));
  const l = D.lerDia(json({ nexo: "dia", ref: base.ref, atualizacoes: [], plano: [{ tarefa: "T2", o_que_fazer: "Testar o acesso", por_que: "Liberou", inicio: "14:00", fim: "15:00" }],
    fica_para_depois: [{ tarefa: "T1", motivo: "O Bruno só volta amanhã" }], resumo: "A tarde muda.", avisos: [] }), base, tarefas, prompt);
  assert.ok(l.ok, l.erro);
  const r = D.replanejamento(antes, l, tarefas, HOJE);
  const saindo = D.planoRefeito(antes, l, base, l.plano, r.saem, tarefas, "2026-12-14T17:00:00.000Z");
  assert.deepEqual(saindo.itens.map((i) => i.tarefaId), ["t2", "t3"]);
  assert.deepEqual(saindo.depois, [{ tarefaId: "t1", motivo: "O Bruno só volta amanhã" }], "o que entrou no plano sai do 'fica para depois'");
  assert.equal(saindo.feitoEm, "2026-12-14T11:05:00.000Z");
  assert.equal(saindo.refeitoEm, "2026-12-14T17:00:00.000Z");
  assert.equal(saindo.resumo, "A tarde muda.");
  const ficando = D.planoRefeito(antes, l, base, l.plano, [], tarefas);
  assert.deepEqual(ficando.itens.map((i) => i.tarefaId), ["t2", "t3", "t1"], "sem marcar a saída, a tarefa continua no plano, no fim");
  assert.equal(ficando.itens[2].oQue, "Cobrar o Bruno");
  assert.deepEqual(D.normalizarPlanoDoDia(JSON.parse(JSON.stringify(saindo))), saindo, "o plano refeito volta igual do navegador");
  // sem plano de antes (ou de outro dia), é o plano novo e pronto
  const semAntes = D.planoRefeito(null, l, base, l.plano, [], tarefas);
  assert.deepEqual(semAntes.itens.map((i) => i.tarefaId), ["t3"]);
  assert.ok(!("refeitoEm" in semAntes));
});

teste("comAtualizacaoDoDia e o foco: cada momento diz quando foi; o fechamento leva para o próximo dia", () => {
  const { base, prompt } = baseDoFim();
  const l = D.lerDia(json(respostaDoFim(base)), base, noFoco(), prompt);
  const a = l.atualizacoes[0];
  const t = noFoco()[1];
  const noFim = D.comAtualizacaoDoDia(t, a, { passos: [], concluidos: [], status: true }, base.contei.t2, [], HOJE, hojeAoMeioDia, "fim");
  assert.equal(noFim.registros.at(-2).titulo, "Atualização ao fechar o dia");
  assert.equal(noFim.registros.at(-2).anotacoes, "Levantei metade dos números.");
  assert.equal(noFim.status, "em_andamento");
  assert.match(noFim.registros.at(-1).anotacoes + noFim.registros.at(-1).titulo + JSON.stringify(noFim.registros.at(-1)), /Atualizado ao fechar o dia, pelo que você contou\./);
  assert.equal(D.comAtualizacaoDoDia(t, a, D.escolhasIniciais(a), "x", [], HOJE, hojeAoMeioDia, "durante").registros.at(-1).titulo, "Atualização durante o dia");
  assert.equal(D.comAtualizacaoDoDia(t, a, D.escolhasIniciais(a), "x", [], HOJE).registros.at(-1).titulo, "Atualização ao começar o dia");
  assert.equal(D.comFocoDoPlano(t, PROXIMO).focoEm, PROXIMO);
  assert.equal(D.comFocoDoPlano(relatorio({ status: "concluida", focoEm: HOJE }), PROXIMO).focoEm, HOJE, "tarefa fechada não é levada");
  assert.equal(D.semFocoDeHoje(t, HOJE).focoEm, null);
  const deAmanha = relatorio({ focoEm: PROXIMO });
  assert.equal(D.semFocoDeHoje(deAmanha, HOJE), deAmanha, "foco de outro dia não é mexido");
});

teste("fechamento: guarda o que foi levado, volta igual do navegador e a daily sai no formato de sempre", () => {
  const { base, prompt } = baseDoFim();
  const l = D.lerDia(json(respostaDoFim(base)), base, noFoco(), prompt);
  const f = F.fechamentoAplicado(l, base, [l.plano[0]], hojeAoMeioDia);
  assert.equal(f.data, HOJE);
  assert.equal(f.proximo, PROXIMO);
  assert.deepEqual(f.amanha, [{ tarefaId: "t2", oQue: "Terminar de levantar os números", porQue: "Vence em 2 dias" }]);
  assert.deepEqual(F.normalizarFechamentoDoDia(JSON.parse(JSON.stringify(f))), f);
  assert.ok(F.diaFechado(f, HOJE) && !F.diaFechado(f, dia(1)) && !F.diaFechado(null, HOJE));
  const texto = F.textoDaDailyDoCopilot(f);
  assert.match(texto, /^O que fiz \(.+\):\n- Levantei metade dos números do relatório\.\n\nO que vou fazer:\n- Terminar o relatório\.\n- Cobrar o Bruno\.\n\nImpedimentos:\n- Nenhum\.\n$/);
  assert.ok(!texto.includes("—"));
  assert.equal(F.textoDaDailyDoCopilot({ data: HOJE, daily: { fiz: [], vouFazer: [], impedimentos: [] } }), "", "sem daily do Copilot, quem chama usa a daily sem IA");
  // fechar sem levar nada também é um fechamento
  assert.deepEqual(F.fechamentoAplicado(l, base, []).amanha, []);
});

teste("fechamento: o que vem do navegador é conferido (forma torta = sem fechamento)", () => {
  for (const torto of [null, 5, "x", [], { v: 2, data: HOJE }, { v: 1, data: "ontem" }, { v: 1 }]) assert.equal(F.normalizarFechamentoDoDia(torto), null, JSON.stringify(torto));
  const f = F.normalizarFechamentoDoDia({
    v: 1, data: HOJE, proximo: dia(-3), feitoEm: 9, resumo: "r".repeat(5000),
    daily: { fiz: ["a", { b: 1 }, "c".repeat(900), ...Array(30).fill("x")], vouFazer: "uma frase só", impedimentos: null, extra: 1 },
    amanha: [{ tarefaId: "t1", oQue: "o".repeat(900), porQue: 7 }, { tarefaId: "t1" }, { tarefaId: "../x" }, "t9", { tarefaId: "__proto__" }],
    depois: [{ tarefaId: "t3", motivo: 9 }, { tarefaId: "a b" }], estranho: "<script>",
  });
  assert.equal(f.proximo, "", "próximo dia que não vem depois do dia fechado não vale");
  assert.ok(f.resumo.length <= 900 && f.daily.fiz.length <= 12 && f.daily.fiz.every((x) => x.length <= 300));
  assert.deepEqual(f.daily.vouFazer, ["uma frase só"]);
  assert.deepEqual(f.daily.impedimentos, []);
  assert.deepEqual(f.amanha.map((i) => i.tarefaId), ["t1", "__proto__"]);
  assert.ok(f.amanha[0].oQue.length <= 400);
  assert.deepEqual(f.depois, [{ tarefaId: "t3", motivo: "9" }]);
  assert.ok(!("estranho" in f) && !("extra" in f.daily));
  // um fechamento sem nada levado continua sendo um fechamento
  assert.deepEqual(F.normalizarFechamentoDoDia({ v: 1, data: HOJE }).amanha, []);
});

teste("manhã seguinte: o que foi deixado vira o plano de hoje sem o Copilot, só com o que continua aberto e por até 7 dias", () => {
  const deOntem = { v: 1, data: dia(-1), proximo: HOJE, feitoEm: meioDia(-1), resumo: "", daily: { fiz: ["x"], vouFazer: [], impedimentos: [] },
    amanha: [{ tarefaId: "t2", oQue: "Terminar o relatório", porQue: "Vence logo" }, { tarefaId: "t1", oQue: "Cobrar o Bruno", porQue: "" }, { tarefaId: "sumiu", oQue: "x", porQue: "" }],
    depois: [{ tarefaId: "t3", motivo: "Depende da Carla" }, { tarefaId: "t1", motivo: "repetida" }] };
  const tarefas = [ferramenta({ status: "concluida" }), relatorio(), acesso()];
  assert.equal(F.fechamentoDeAntes(deOntem, HOJE), deOntem);
  assert.equal(F.fechamentoDeAntes(deOntem, dia(-1)), null, "o fechamento de hoje não é 'de antes'");
  assert.equal(F.fechamentoDeAntes({ ...deOntem, data: dia(-8) }, HOJE), null);
  assert.equal(F.fechamentoDeAntes(null, HOJE), null);
  assert.deepEqual(F.itensDeixados(deOntem, tarefas).map((i) => i.tarefaId), ["t2"], "tarefa concluída e tarefa que não existe saem");
  const plano = F.planoDoFechamento(deOntem, tarefas, HOJE, hojeAoMeioDia);
  assert.equal(plano.data, HOJE);
  assert.deepEqual(plano.itens, [{ tarefaId: "t2", oQue: "Terminar o relatório", porQue: "Vence logo", inicio: null, fim: null }]);
  assert.deepEqual(plano.depois, [{ tarefaId: "t3", motivo: "Depende da Carla" }]);
  assert.match(plano.resumo, /^Plano deixado ao fechar o dia de /);
  assert.deepEqual(D.normalizarPlanoDoDia(JSON.parse(JSON.stringify(plano))), plano);
  assert.equal(F.planoDoFechamento(deOntem, [ferramenta({ status: "concluida" }), relatorio({ status: "cancelada" })], HOJE), null, "sem nada que ainda valha, não há plano");
  assert.equal(F.planoDoFechamento({ ...deOntem, data: HOJE }, tarefas, HOJE), null);
});

console.log(`\n${total - falhas} de ${total} passaram`);
process.exit(falhas ? 1 : 0);
