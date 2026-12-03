// Testes da conversa com o Copilot (3.33): lib/conversa.ts e os normalizadores de lib/tipos.ts.
// O prompt de cada pergunta, a leitura tolerante do JSON colado, o que vai para a tarefa e o que a conversa guarda.
// Uso: node testes/conversa.test.mjs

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

const C = await import("../lib/conversa.ts");
const T = await import("../lib/tipos.ts");
const P = await import("../lib/perguntar.ts");

let falhas = 0;
let total = 0;
function teste(nome, fn) {
  total++;
  try {
    fn();
    console.log("ok   " + nome);
  } catch (e) {
    falhas++;
    console.log("FALHA " + nome + "\n      " + String(e.stack || e.message).split("\n").slice(0, 8).join("\n      "));
  }
}

const HOJE = "2026-11-14";
const dados = {
  times: { rev: 0, items: [] }, modelos: { rev: 0, items: [] }, avisos: [],
  categorias: { rev: 1, items: [T.normalizarCategoria({ id: "c1", nome: "Ferramenta X" })] },
  links: { rev: 1, items: [T.normalizarLink({ id: "l1", tipo: "link", titulo: "Guia de integração do scan", url: "https://exemplo.local/guia", descricao: "passo a passo", tarefaId: "t1" })] },
  pessoas: { rev: 1, items: [T.normalizarPessoa({ id: "pe1", nome: "Marina Souza", apelidos: ["Marina"], ajudaCom: "liberar acessos" })] },
  paginas: { rev: 1, items: [T.normalizarPagina({ id: "pg1", titulo: "Processo de exceção", texto: "Abrir uma exceção com o aceite do gestor quando o prazo não couber.", categoriaId: "c1" })] },
  notas: { rev: 0, items: [] },
  tarefas: [
    T.normalizarTarefa({ id: "t1", titulo: "Onboarding do squad de Pagamentos", categoriaId: "c1", status: "em_andamento", prazo: "2026-12-01", descricao: "Levar o squad a usar o scan na pipeline.", criadaEm: "2026-10-20T10:00:00Z", registros: [
      { id: "m0", tipo: "marco", data: "2026-10-20", titulo: "Tarefa criada" },
      { id: "r1", tipo: "reuniao", data: "2026-10-27", titulo: "Kickoff com o squad", participantes: ["Marina"], decisoes: "Gate de bloqueio só para severidade crítica no início", proximosPassos: [{ id: "p1", texto: "Liberar acesso ao repositório", feito: false, responsavel: "Marina" }] },
      { id: "r2", tipo: "reuniao", data: "2026-11-10", titulo: "Revisão dos resultados", impedimentos: "Sem acesso ao painel", anotacoes: "Combinamos a triagem dos críticos para quinta." },
    ] }),
    T.normalizarTarefa({ id: "t2", titulo: "Política de exceções", status: "a_fazer", criadaEm: "2026-11-01T10:00:00Z", registros: [
      { id: "r4", tipo: "atividade", data: "2026-11-05", titulo: "Rascunho da política", anotacoes: "A exceção precisa do aceite do gestor e vale por 90 dias." },
    ] }),
  ],
};

const sobreT1 = () => C.conversaNova({ tarefaIds: ["t1"] }, "2026-11-14T10:00:00Z");

// ---------- normalização ----------

teste("conversa nova: forma certa, sem mensagens, título vem da primeira pergunta", () => {
  const c = sobreT1();
  assert.match(c.id, /^cv/);
  assert.deepEqual(c.tarefaIds, ["t1"]);
  assert.equal(c.mensagens.length, 0);
  assert.equal(c.tamanho, "medio");
  assert.equal(c.noNexo, false);
  assert.equal(C.tituloDaConversa("  Qual   é a situação?\nsegunda linha"), "Qual é a situação?");
  assert.ok(C.tituloDaConversa("x ".repeat(100)).length <= 80);
  assert.equal(C.tituloDaConversa(""), "Conversa");
});

teste("normalizar: o que vem do disco é conferido (papel, chaves, tamanhos, campos de cada lado)", () => {
  const c = T.normalizarConversa({
    id: "cv1", titulo: "", tarefaIds: ["t1", "../x", "t1", "t2"], tamanho: "gigante", categoriaId: "../c", noNexo: "sim",
    mensagens: [
      { id: "m1", papel: "eu", texto: "Pergunta?", fontes: [{ rotulo: "F1", chave: "tarefa:t1", titulo: "Tarefa" }, { rotulo: "F100", chave: "tarefa:t1" }, { rotulo: "F2", chave: "../../etc" }, { rotulo: "F3", chave: "registro:t1:r1", data: "2026-02-30" }], bruta: "não é meu", prompt: "o prompt" },
      { id: "m1", papel: "copilot", texto: "Resposta [F1]", fontes: [{ rotulo: "F1", chave: "tarefa:t1" }], prompt: "não é dele", confianca: "enorme", seguintes: ["a", "b", "c", "d", "nenhum"], levadoPara: [{ tarefaId: "t1", registroId: "r9" }, { tarefaId: "../t", registroId: "r1" }], paginaId: "pg/../x" },
      { papel: "hacker", texto: 42 },
      7,
    ],
  });
  assert.equal(c.titulo, "Pergunta?", "sem título, a primeira pergunta vira o título");
  assert.deepEqual(c.tarefaIds, ["t1", "t2"]);
  assert.equal(c.tamanho, "medio");
  assert.equal(c.categoriaId, null);
  assert.equal(c.noNexo, false, "só true liga");
  assert.equal(c.mensagens.length, 3);
  const [eu, copilot, outra] = c.mensagens;
  assert.deepEqual(eu.fontes.map((f) => f.rotulo), ["F1", "F3"], "rótulo fora de F1..F99 e chave que não é de fonte saem");
  assert.equal(eu.fontes[1].data, null, "data que não existe vira null");
  assert.equal(eu.prompt, "o prompt");
  assert.equal(eu.bruta, undefined, "campo do Copilot não fica na minha mensagem");
  assert.notEqual(copilot.id, "m1", "id repetido ganha outro");
  assert.equal(copilot.fontes, undefined);
  assert.equal(copilot.prompt, undefined);
  assert.equal(copilot.confianca, undefined);
  assert.deepEqual(copilot.seguintes, ["a", "b", "c"]);
  assert.deepEqual(copilot.levadoPara.map((l) => l.tarefaId), ["t1"]);
  assert.equal(copilot.paginaId, undefined);
  assert.equal(copilot.formato, "livre");
  assert.equal(outra.papel, "eu");
  assert.equal(outra.texto, "");
});

teste("normalizar: campos desconhecidos ficam (versão mais nova gravou), e o registro guarda a conversa só com id que serve", () => {
  const c = T.normalizarConversa({ id: "cv1", campoNovo: { x: 1 }, mensagens: [{ id: "m1", papel: "eu", texto: "oi", outro: true }] });
  assert.deepEqual(c.campoNovo, { x: 1 });
  assert.equal(c.mensagens[0].outro, true);
  assert.equal(T.normalizarRegistro({ conversaId: "cv1" }).conversaId, "cv1");
  assert.equal("conversaId" in T.normalizarRegistro({ conversaId: "../x" }), false);
  assert.equal("conversaId" in T.normalizarRegistro({}), false, "registro sem conversa fica igual ao de antes");
});

// ---------- o turno ----------

teste("primeira pergunta sobre a tarefa: prompt completo, a tarefa e o que é dela como fontes, mesmo sem palavra útil", () => {
  const turno = C.montarTurno(sobreT1(), "Resuma a situação", dados, { hoje: HOJE });
  assert.equal(turno.completo, true);
  const chaves = turno.novas.map((f) => f.chave);
  assert.equal(chaves[0], "tarefa:t1", "a tarefa vem primeiro");
  assert.ok(chaves.includes("registro:t1:r1") && chaves.includes("registro:t1:r2"), "os registros da tarefa vão");
  assert.ok(chaves.includes("link:l1"), "o link ligado à tarefa vai");
  assert.ok(!chaves.includes("registro:t1:m0"), "marco sem conteúdo não vai");
  assert.ok(!chaves.some((k) => k.includes("t2")), "a outra tarefa não vai sem procurar no resto do Nexo");
  assert.deepEqual(turno.novas.map((f) => f.rotulo), turno.novas.map((_, i) => `F${i + 1}`));
  const p = turno.prompt;
  assert.ok(p.includes('A conversa é sobre a tarefa "Onboarding do squad de Pagamentos"'), "o prompt diz sobre o que é");
  assert.ok(p.includes("SOMENTE") && p.includes("[F2]") && p.includes('"nexo": "conversa"') && p.includes('"para_a_tarefa"'), "regras e formato");
  assert.ok(p.includes("[F1] Tarefa: Onboarding do squad de Pagamentos"), "fonte numerada");
  assert.ok(p.trim().endsWith("Minha pergunta: Resuma a situação"), "a pergunta fecha o prompt");
  // os registros saem na ordem de ler (do mais antigo para o mais novo)
  assert.ok(chaves.indexOf("registro:t1:r1") < chaves.indexOf("registro:t1:r2"));
});

teste("pergunta seguinte: só a continuação, sem repetir fontes; as novas continuam a numeração", () => {
  let c = sobreT1();
  const t1 = C.montarTurno(c, "Resuma a situação", dados, { hoje: HOJE });
  c = C.comPergunta(c, "Resuma a situação", t1, { agora: "2026-11-14T10:01:00Z" });
  c = C.comResposta(c, C.lerRespostaDaConversa('{"resposta": "Está em andamento [F1]."}'), '{"resposta": "Está em andamento [F1]."}', "2026-11-14T10:02:00Z").conversa;
  const t2 = C.montarTurno(c, "E a política de exceção com aceite do gestor?", dados, { hoje: HOJE });
  assert.equal(t2.completo, false);
  assert.ok(t2.prompt.startsWith("Continuando a nossa conversa"));
  assert.ok(!t2.prompt.includes("Como preencher"), "a continuação não repete o formato inteiro");
  assert.ok(t2.prompt.includes('"nexo": "conversa"'), "mas lembra o formato");
  assert.equal(t2.novas.length, 0, "sem procurar no resto do Nexo, tudo da tarefa já foi");
  assert.ok(t2.prompt.includes("Não há fontes novas"));
  // procurando no resto do Nexo: acha a política, com o número seguinte
  const t3 = C.montarTurno({ ...c, noNexo: true }, "E a política de exceção com aceite do gestor?", dados, { hoje: HOJE });
  const n = t1.novas.length;
  assert.ok(t3.novas.length > 0);
  assert.equal(t3.novas[0].rotulo, `F${n + 1}`);
  assert.ok(t3.novas.every((f) => !t1.novas.some((g) => g.chave === f.chave)), "nada que já foi é mandado de novo");
  assert.ok(t3.prompt.includes("Fontes novas para esta pergunta"));
});

teste("tirar uma fonte do prompt: ela fica de fora e os rótulos continuam seguidos", () => {
  const c = sobreT1();
  const fora = new Set(["registro:t1:r1"]);
  const turno = C.montarTurno(c, "Resuma a situação", dados, { hoje: HOJE, fora });
  assert.ok(!turno.novas.some((f) => f.chave === "registro:t1:r1"));
  assert.ok(turno.candidatas.some((x) => x.fonte.chave === "registro:t1:r1" && !x.dentro), "continua oferecida, desmarcada");
  assert.deepEqual(turno.novas.map((f) => f.rotulo), turno.novas.map((_, i) => `F${i + 1}`));
  assert.ok(!turno.prompt.includes("Kickoff com o squad"));
});

teste("sem tarefa: procura em tudo, como o Perguntar de antes", () => {
  const c = C.conversaNova({}, "2026-11-14T10:00:00Z");
  const turno = C.montarTurno(c, "Quem pode liberar acessos?", dados, { hoje: HOJE });
  assert.ok(turno.novas.some((f) => f.chave === "pessoa:pe1"));
  assert.ok(!turno.prompt.includes("A conversa é sobre"));
  assert.equal(C.montarTurno(c, "", dados, { hoje: HOJE }).novas.length, 0, "sem pergunta e sem tarefa, nada");
});

teste("mandar tudo de novo: as fontes de antes voltam com os mesmos rótulos, e o que já foi conversado vai junto", () => {
  let c = sobreT1();
  const t1 = C.montarTurno(c, "Resuma a situação", dados, { hoje: HOJE });
  c = C.comPergunta(c, "Resuma a situação", t1);
  c = C.comResposta(c, C.lerRespostaDaConversa('{"resposta": "Está em andamento e o gate é só para críticos [F2]."}'), "x").conversa;
  const r = C.montarTurno(c, "E o painel?", dados, { hoje: HOJE, recomecar: true });
  assert.equal(r.completo, true);
  assert.deepEqual(r.deNovo.map((f) => f.rotulo), t1.novas.map((f) => f.rotulo));
  assert.ok(r.prompt.startsWith("Vamos retomar uma conversa"));
  assert.ok(r.prompt.includes("O que já conversamos:") && r.prompt.includes("Eu perguntei: Resuma a situação") && r.prompt.includes("Você respondeu: Está em andamento"));
  assert.ok(r.prompt.includes("[F1] Tarefa: Onboarding"), "a fonte de antes vai de novo com o mesmo número");
  // fonte que sumiu dos dados vai só com o título
  const semR1 = { ...dados, tarefas: [{ ...dados.tarefas[0], registros: dados.tarefas[0].registros.filter((x) => x.id !== "r1") }, dados.tarefas[1]] };
  assert.ok(C.montarTurno(c, "E o painel?", semR1, { hoje: HOJE, recomecar: true }).prompt.includes("(esta fonte não existe mais no Nexo)"));
});

teste("a conversa manda no máximo 99 fontes", () => {
  const fontes = Array.from({ length: 98 }, (_, i) => ({ rotulo: `F${i + 1}`, chave: `pagina:x${i}`, titulo: "x", contexto: "", data: null }));
  const c = T.normalizarConversa({ id: "cv1", tarefaIds: ["t1"], mensagens: [{ id: "m1", papel: "eu", texto: "a", fontes }, { id: "m2", papel: "copilot", texto: "b" }] });
  const turno = C.montarTurno(c, "Resuma a situação", dados, { hoje: HOJE });
  assert.equal(turno.novas.length, 1);
  assert.equal(turno.novas[0].rotulo, "F99");
  assert.equal(turno.cheia, true);
});

// ---------- a resposta colada ----------

const JSON_BOM = {
  nexo: "conversa",
  resposta: "Está **em andamento** [F1].\n\n- O gate é só para críticos [F2]\n- Falta liberar o acesso [F2]",
  confianca: "média",
  faltou: "Nenhum",
  para_a_tarefa: {
    titulo: "Situação do onboarding",
    resumo: "Em andamento, com o gate só para críticos.",
    decisoes: ["Gate só para críticos no início", "nenhum"],
    proximos_passos: [{ texto: "Liberar o acesso", responsavel: "Marina", prazo: "20/11/2026" }, "Marcar a triagem", { acao: "Revisar o painel", quem: "Eu" }, { texto: "" }],
    impedimentos: "- Sem acesso ao painel",
  },
  perguntas_seguintes: ["Quem libera o acesso?", "Quando é a triagem?", "O que falta?", "Uma quarta?"],
};

teste("resposta em JSON: dentro da cerca, com conversa em volta, campo a campo", () => {
  const colado = `Claro! Aqui está:\n\n\`\`\`json\n${JSON.stringify(JSON_BOM, null, 2)}\n\`\`\`\n\nPosso ajudar em mais alguma coisa?`;
  const l = C.lerRespostaDaConversa(colado);
  assert.equal(l.ok, true, l.erro);
  assert.equal(l.formato, "json");
  assert.ok(l.texto.startsWith("Está **em andamento** [F1]."));
  assert.equal(l.confianca, "media");
  assert.equal(l.faltou, "", '"Nenhum" é vazio');
  assert.equal(l.paraATarefa.titulo, "Situação do onboarding");
  assert.deepEqual(l.paraATarefa.decisoes, ["Gate só para críticos no início"]);
  assert.deepEqual(l.paraATarefa.passos, [
    { texto: "Liberar o acesso", responsavel: "Marina", prazo: "2026-11-20" },
    { texto: "Marcar a triagem", responsavel: "", prazo: null },
    { texto: "Revisar o painel", responsavel: "Eu", prazo: null },
  ]);
  assert.deepEqual(l.paraATarefa.impedimentos, ["Sem acesso ao painel"], "texto com marcador vira lista");
  assert.deepEqual(l.seguintes, ["Quem libera o acesso?", "Quando é a triagem?", "O que falta?"]);
});

teste("JSON com os erros de sempre: quebra de linha crua no texto, barra do Markdown e vírgula sobrando", () => {
  const colado = '```json\n{\n  "nexo": "conversa",\n  "resposta": "Primeira linha [F1].\nSegunda com \\*asterisco\\* e "aspas" escapadas não.",\n  "confianca": "alta",\n  "perguntas_seguintes": ["Uma?",],\n}\n```';
  // as aspas sem escape no meio do texto quebram de vez: o leitor não inventa, avisa
  assert.equal(C.lerRespostaDaConversa(colado).ok, false);
  const consertavel = '```json\n{\n  "nexo": "conversa",\n  "resposta": "Primeira linha [F1].\nSegunda com \\*asterisco\\*.\tFim",\n  "confianca": "alta",\n  "perguntas_seguintes": ["Uma?",],\n}\n```';
  const l = C.lerRespostaDaConversa(consertavel);
  assert.equal(l.ok, true, l.erro);
  assert.equal(l.texto, "Primeira linha [F1].\nSegunda com \\*asterisco\\*.\tFim");
  assert.deepEqual(l.seguintes, ["Uma?"]);
  assert.equal(l.confianca, "alta");
  // JSON que já está certo sai igual do conserto
  const certo = JSON.stringify(JSON_BOM);
  assert.equal(C.repararJson(certo), certo);
});

teste("resposta com o \\n escrito duas vezes vira quebra de linha de verdade", () => {
  const l = C.lerRespostaDaConversa('{"resposta": "Linha 1\\\\nLinha 2"}');
  assert.equal(l.texto, "Linha 1\nLinha 2");
});

teste("o que não dá para pôr na conversa: vazio, cortado, sem resposta, o próprio prompt", () => {
  assert.equal(C.lerRespostaDaConversa("   ").ok, false);
  const cortado = C.lerRespostaDaConversa('```json\n{"nexo": "conversa", "resposta": "Começo da resp');
  assert.equal(cortado.ok, false);
  assert.match(cortado.erro, /cortado/);
  assert.match(C.lerRespostaDaConversa('{"nexo": "conversa", "confianca": "alta"}').erro, /"resposta"/);
  const prompt = "Vamos conversar sobre o meu trabalho. Responda usando SOMENTE as fontes abaixo...";
  assert.match(C.lerRespostaDaConversa(prompt.slice(0, 60), prompt).erro, /é o prompt/);
  assert.equal(C.lerRespostaDaConversa("x".repeat(70_000)).ok, false);
});

teste("resposta em texto (o Copilot não seguiu o formato): entra como veio, com aviso", () => {
  const l = C.lerRespostaDaConversa("O onboarding está em andamento [F1]. Falta liberar o acesso [F2].");
  assert.equal(l.ok, true);
  assert.equal(l.formato, "livre");
  assert.equal(l.paraATarefa, null);
  assert.equal(l.avisos.length, 1);
});

teste("o JSON colado não polui nada nem traz id: __proto__ e campos estranhos são ignorados", () => {
  const l = C.lerRespostaDaConversa('{"resposta": "ok", "__proto__": {"poluido": true}, "para_a_tarefa": {"__proto__": {"x": 1}, "id": "../../x", "decisoes": ["d"], "constructor": "y"}}');
  assert.equal(l.ok, true);
  assert.equal({}.poluido, undefined);
  assert.deepEqual(Object.keys(l.paraATarefa).sort(), ["decisoes", "impedimentos", "passos", "resumo", "titulo"]);
});

teste("citação a fonte que a conversa nunca mandou é apontada", () => {
  let c = sobreT1();
  const t = C.montarTurno(c, "Resuma a situação", dados, { hoje: HOJE });
  c = C.comPergunta(c, "Resuma a situação", t);
  assert.deepEqual(C.citacoesSemFonte("Isto [F1] e aquilo [F42].", c), ["F42"]);
});

// ---------- mudar a conversa ----------

teste("pergunta e resposta: o prompt fica só enquanto a resposta não chega; desistir devolve o texto", () => {
  let c = sobreT1();
  const t = C.montarTurno(c, "Resuma a situação", dados, { hoje: HOJE });
  c = C.comPergunta(c, "  Resuma a situação  ", t);
  assert.equal(c.titulo, "Resuma a situação");
  const pend = C.perguntaPendente(c);
  assert.ok(pend && pend.prompt === t.prompt && pend.fontes.length === t.novas.length);
  assert.deepEqual(C.fontesMandadas(c).map((f) => f.chave), t.novas.map((f) => f.chave));
  const { conversa: sem, texto } = C.semPerguntaPendente(c);
  assert.equal(texto, "Resuma a situação");
  assert.equal(sem.mensagens.length, 0);
  const { conversa, id } = C.comResposta(c, C.lerRespostaDaConversa(JSON.stringify(JSON_BOM)), JSON.stringify(JSON_BOM));
  assert.equal(C.perguntaPendente(conversa), null);
  assert.equal(conversa.mensagens[0].prompt, undefined, "o prompt saiu");
  const r = conversa.mensagens.find((m) => m.id === id);
  assert.equal(r.papel, "copilot");
  assert.equal(r.paraATarefa.passos.length, 3);
  assert.equal(C.perguntaDa(conversa, id).texto, "Resuma a situação");
  // a segunda pergunta não muda o título
  assert.equal(C.comPergunta(conversa, "Outra coisa", { novas: [], prompt: "p" }).titulo, "Resuma a situação");
  const levada = C.comLevado(conversa, id, "t1", "r99");
  assert.deepEqual(levada.mensagens.find((m) => m.id === id).levadoPara.map((x) => x.registroId), ["r99"]);
});

// ---------- levar para a tarefa ----------

teste("levar para a tarefa: o registro leva a pergunta, a resposta ligada às fontes e o que foi escolhido", () => {
  let c = sobreT1();
  const t = C.montarTurno(c, "Resuma a situação", dados, { hoje: HOJE });
  c = C.comPergunta(c, "Resuma a situação <b>já</b>", t);
  const bruta = JSON.stringify({ ...JSON_BOM, resposta: JSON_BOM.resposta + ' <img src=x onerror="alert(1)">' });
  const { conversa, id } = C.comResposta(c, C.lerRespostaDaConversa(bruta), bruta);
  const resposta = conversa.mensagens.find((m) => m.id === id);
  const e = C.escolhasIniciais("Resuma a situação", resposta);
  assert.equal(e.titulo, "Situação do onboarding");
  assert.equal(e.resumo, "Em andamento, com o gate só para críticos.");
  assert.equal(e.passos.length, 3);
  e.passos = e.passos.slice(0, 1);
  const reg = C.registroDaResposta(conversa, "Resuma a situação <b>já</b>", resposta, e, C.citaveisDaConversa(conversa, dados), HOJE);
  assert.equal(reg.tipo, "nota");
  assert.equal(reg.data, HOJE);
  assert.equal(reg.conversaId, conversa.id);
  assert.ok(reg.anotacoes.startsWith("**Pergunta ao Copilot:** Resuma a situação &lt;b>já&lt;/b>"), "HTML da pergunta é escrito como texto");
  assert.ok(reg.anotacoes.includes("[F1](nexo:tarefa/t1)"), "a citação vira link calculado das fontes");
  assert.ok(!reg.anotacoes.includes("<img"), "HTML da resposta não vai cru");
  assert.ok(reg.anotacoes.includes("**Fontes**"));
  assert.equal(reg.decisoes, "- Gate só para críticos no início");
  assert.equal(reg.proximosPassos.length, 1);
  assert.deepEqual({ texto: reg.proximosPassos[0].texto, responsavel: reg.proximosPassos[0].responsavel, prazo: reg.proximosPassos[0].prazo, feito: reg.proximosPassos[0].feito }, { texto: "Liberar o acesso", responsavel: "Marina", prazo: "2026-11-20", feito: false });
  assert.match(reg.proximosPassos[0].id, /^p/, "o id do passo é do app");
  assert.equal(reg.impedimentos, "Sem acesso ao painel");
  assert.equal(reg.respostaIABruta, bruta);
  // sem a resposta inteira, só a pergunta vai nas anotações
  const curto = C.registroDaResposta(conversa, "Resuma", resposta, { ...e, comResposta: false }, [], HOJE);
  assert.equal(curto.anotacoes, "**Pergunta ao Copilot:** Resuma");
});

teste("escolhas iniciais de uma resposta em texto: o resumo é o primeiro parágrafo, sem as citações", () => {
  const msg = T.normalizarMensagemDaConversa({ id: "m1", papel: "copilot", texto: "O gate **ficou** só para críticos [F2].\n\nDepois vem o resto." });
  const e = C.escolhasIniciais("O que ficou decidido sobre o gate?", msg);
  assert.equal(e.resumo, "O gate ficou só para críticos.");
  assert.equal(e.titulo, "O que ficou decidido sobre o gate?");
  assert.deepEqual(e.decisoes, []);
});

// ---------- o resto ----------

teste("a consulta do Perguntar de antes vira uma conversa, com as fontes que a resposta cita", () => {
  const q = P.normalizarConsulta({ pergunta: "x", perguntaCopiada: "O que foi decidido?", resposta: "Gate só para críticos [F1].", copiadas: [{ rotulo: "F1", chave: "registro:t1:r1", titulo: "Reunião: Kickoff", contexto: "", data: "2026-10-27" }] });
  const c = C.conversaDaConsulta(q);
  assert.equal(c.titulo, "O que foi decidido?");
  assert.equal(c.mensagens.length, 2);
  assert.equal(c.mensagens[0].fontes[0].chave, "registro:t1:r1");
  assert.equal(c.mensagens[1].formato, "livre");
  const ligada = C.respostaLigada(c.mensagens[1].texto, C.citaveisDaConversa(c, dados));
  assert.ok(ligada.includes("[F1](nexo:tarefa/t1)"));
  assert.equal(C.conversaDaConsulta(P.normalizarConsulta({ pergunta: "só digitada" })), null, "sem resposta, não há conversa");
});

teste("copiar a conversa: perguntas, respostas e só as fontes citadas", () => {
  let c = sobreT1();
  const t = C.montarTurno(c, "Resuma a situação", dados, { hoje: HOJE });
  c = C.comPergunta(c, "Resuma a situação", t);
  c = C.comResposta(c, C.lerRespostaDaConversa('{"resposta":"Em andamento [F1]."}'), "x").conversa;
  const txt = C.textoDaConversa(c, C.citaveisDaConversa(c, dados));
  assert.ok(txt.startsWith("# Resuma a situação"));
  assert.ok(txt.includes("**Eu:** Resuma a situação") && txt.includes("Em andamento [F1]."));
  assert.ok(txt.includes("- F1: Tarefa: Onboarding"));
  assert.ok(!txt.includes("- F2:"), "fonte não citada fica de fora");
});

teste("sugestões para começar mudam com o que está escolhido", () => {
  assert.ok(C.sugestoesParaComecar(1)[0].includes("desta tarefa"));
  assert.ok(C.sugestoesParaComecar(2)[0].includes("tarefas"));
  assert.ok(C.sugestoesParaComecar(0).length >= 4);
  assert.equal(C.tamanhoEmTexto(800), "800 caracteres");
  assert.equal(C.tamanhoEmTexto(7400), "cerca de 7 mil caracteres");
});

teste("lista de conversas: fixadas primeiro, depois por data, e a busca acha nas mensagens", () => {
  const cv = (id, em, extra = {}) => T.normalizarConversa({ id, titulo: id, tarefaIds: [], mensagens: [], criadaEm: em, atualizadaEm: em, ...extra });
  const lista = [
    cv("velha", "2026-09-01T12:00:00.000Z"),
    cv("hoje", "2026-11-20T15:00:00.000Z"),
    cv("ontem", "2026-11-19T15:00:00.000Z"),
    cv("fixa", "2026-08-01T12:00:00.000Z", { fixada: true }),
    cv("semana", "2026-11-15T15:00:00.000Z", { mensagens: [{ id: "m1", papel: "eu", texto: "Qual o prazo do Scanner?", em: "2026-11-15T15:00:00.000Z" }] }),
  ];
  const g = C.gruposDeConversas(lista, "2026-11-20");
  assert.deepEqual(g.map((x) => x.chave), ["fixadas", "hoje", "ontem", "semana", "antes"]);
  assert.equal(g[0].conversas[0].id, "fixa");
  assert.deepEqual(C.filtrarConversas(lista, "scanner").map((c) => c.id), ["semana"]);
  assert.deepEqual(C.filtrarConversas(lista, "prazo SCANNER").map((c) => c.id), ["semana"]);
  assert.equal(C.filtrarConversas(lista, "  ").length, 5);
  assert.equal(C.ultimaFala(lista[4]), "Você: Qual o prazo do Scanner?");
});

teste("rascunho da tela: chaves fechadas, sem protótipo, contexto normalizado", () => {
  const r = C.normalizarRascunhosDaConversa({
    nova: { tarefaIds: ["t1", "../x", "t1"], noNexo: "sim", categoriaId: "c1", tamanho: "gigante" },
    textos: { nova: "oi", cv1: "pergunta", "resposta:cv1": "```json", "__proto__": "x", "resposta:__proto__": "y", "a/b": "z", vazio: "" },
  });
  assert.deepEqual(r.nova.tarefaIds, ["t1"]);
  assert.equal(r.nova.noNexo, false);
  assert.equal(r.nova.tamanho, "medio");
  assert.deepEqual(Object.keys(r.textos).sort(), ["cv1", "nova", "resposta:cv1"]);
  assert.equal(Object.getPrototypeOf(r.textos), Object.prototype);
  assert.equal(({}).x, undefined);
  const r2 = C.comTextoDoRascunho(r, "cv1", "");
  assert.ok(!("cv1" in r2.textos));
  assert.equal(C.comTextoDoRascunho(r, "nova", "x".repeat(9000)).textos.nova.length, T.MAX_PERGUNTA_DA_CONVERSA);
  assert.deepEqual(C.normalizarRascunhosDaConversa("lixo"), C.RASCUNHOS_VAZIOS);
});

teste("o que nasceu da conversa (registro levado, página guardada) não volta como fonte dela", () => {
  const tarefa = T.normalizarTarefa({ id: "t1", titulo: "Onboarding", status: "em_andamento", registros: [
    { id: "r1", tipo: "nota", data: "2026-11-20", titulo: "Kickoff", anotacoes: "gate só para críticos", criadoEm: "2026-11-20T10:00:00.000Z", atualizadoEm: "2026-11-20T10:00:00.000Z" },
    { id: "r2", tipo: "nota", data: "2026-11-21", titulo: "Pendências da tarefa", anotacoes: "resposta do copilot", conversaId: "cv1", criadoEm: "2026-11-21T10:00:00.000Z", atualizadoEm: "2026-11-21T10:00:00.000Z" },
  ], criadaEm: "2026-11-01T10:00:00.000Z", atualizadaEm: "2026-11-21T10:00:00.000Z" });
  const dados = { tarefas: [tarefa], categorias: { rev: 0, items: [] }, links: { rev: 0, items: [] }, pessoas: { rev: 0, items: [] }, notas: { rev: 0, items: [] }, paginas: { rev: 0, items: [] } };
  const c = T.normalizarConversa({ id: "cv1", titulo: "x", tarefaIds: ["t1"], mensagens: [], criadaEm: "2026-11-20T10:00:00.000Z", atualizadaEm: "2026-11-20T10:00:00.000Z" });
  assert.deepEqual(C.nascidoDaConversa(c, dados), ["registro:t1:r2"]);
  const t = C.montarTurno(c, "o que está pendente?", dados, { hoje: "2026-11-21" });
  assert.ok(!t.novas.some((f) => f.chave === "registro:t1:r2"), "o registro da própria conversa ficou de fora");
  assert.ok(t.novas.some((f) => f.chave === "registro:t1:r1"));
  const outra = { ...c, id: "cv2" };
  assert.ok(C.montarTurno(outra, "o que está pendente?", dados, { hoje: "2026-11-21" }).novas.some((f) => f.chave === "registro:t1:r2"), "para outra conversa ele é fonte");
});

teste("levar para a tarefa já traz a tarefa da conversa ou a mais citada na resposta", () => {
  const existe = (id) => ["t1", "t2"].includes(id);
  const citaveis = [
    { rotulo: "F1", chave: "tarefa:t1", tipo: "tarefa", titulo: "", contexto: "", data: null, rota: "", interno: "" },
    { rotulo: "F2", chave: "registro:t2:r1", tipo: "registro", titulo: "", contexto: "", data: null, rota: "", interno: "" },
    { rotulo: "F3", chave: "registro:t2:r2", tipo: "registro", titulo: "", contexto: "", data: null, rota: "", interno: "" },
    { rotulo: "F4", chave: "pagina:pg1", tipo: "pagina", titulo: "", contexto: "", data: null, rota: "", interno: "" },
    { rotulo: "F5", chave: "registro:t9:r1", tipo: "registro", titulo: "", contexto: "", data: null, rota: "", interno: "" },
  ];
  assert.equal(C.tarefaSugeridaParaLevar({ tarefaIds: ["t9", "t1"] }, "x [F2] [F3]", citaveis, existe), "t1", "a da conversa que existe vem primeiro");
  assert.equal(C.tarefaSugeridaParaLevar({ tarefaIds: [] }, "a [F1]. b [F2, F3]", citaveis, existe), "t2", "a mais citada");
  assert.equal(C.tarefaSugeridaParaLevar({ tarefaIds: [] }, "a [F1]. b [F2]", citaveis, existe), "t1", "empate fica com a citada primeiro");
  assert.equal(C.tarefaSugeridaParaLevar({ tarefaIds: [] }, "só [F4] e [F5] e [F8]", citaveis, existe), "", "página, tarefa que sumiu e rótulo inventado não contam");
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
