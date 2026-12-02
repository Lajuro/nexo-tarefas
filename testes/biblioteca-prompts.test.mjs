// Testes do estúdio de prompts (3.29, campos com tipo na 3.30): lib/biblioteca-prompts.ts e os normalizadores em
// lib/tipos.ts. Variáveis ({{assim}}) e o tipo de cada campo (adivinhado pelo nome ou guardado), o preenchimento de
// cada tipo, a conferência das boas práticas, os blocos prontos, "Melhorar" e "Criar com o Copilot" (o pedido e a
// leitura da resposta colada, que perde a marcação), as versões anteriores, o arquivo para compartilhar, os
// modelos prontos e o que vem do disco torto.
// Uso: node testes/biblioteca-prompts.test.mjs   (Node 22.18+ importa .ts direto)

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

const B = await import("../lib/biblioteca-prompts.ts");
const T = await import("../lib/tipos.ts");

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

const prompt = (extra = {}) => T.normalizarPromptGuardado({ id: "prt1", titulo: "Teste", texto: "", criadoEm: "2026-11-01T12:00:00.000Z", atualizadoEm: "2026-11-01T12:00:00.000Z", ...extra });

// ---------- variáveis ----------

teste("variaveisDoPrompt: na ordem, sem repetir, sem diferença de acento e maiúscula; hoje e data são automáticas", () => {
  const v = B.variaveisDoPrompt("Para o {{Squad}} sobre {{ aplicação }}, em {{hoje}}. De novo: {{squad}} e {{Aplicacao}}. {{data}}");
  assert.deepEqual(v.map((x) => x.nome), ["Squad", "aplicação", "hoje", "data"]);
  assert.deepEqual(v.map((x) => x.automatica), [false, false, true, true]);
  assert.deepEqual(B.variaveisDoPrompt(""), []);
  assert.deepEqual(B.variaveisDoPrompt("chaves {soltas} e {{}} vazias"), []);
});

teste("preencherPrompt: troca pelo valor; sem valor, fica a variável; hoje vira a data", () => {
  const texto = "Olá {{Squad}}, prazo {{prazo}}. Hoje: {{hoje}}. {{squad}}!";
  const r = B.preencherPrompt(texto, { squad: "  Pagamentos  " }, "2026-12-02");
  assert.equal(r, "Olá Pagamentos, prazo {{prazo}}. Hoje: 02/12/26. Pagamentos!");
  assert.deepEqual(B.variaveisFaltando(texto, { squad: "x" }).map((v) => v.nome), ["prazo"]);
  assert.deepEqual(B.variaveisFaltando(texto, { squad: "x", prazo: "   " }).map((v) => v.nome), ["prazo"], "só espaço não conta");
});

teste("preencherPrompt: o valor é texto, não vira outra variável nem padrão de troca", () => {
  const r = B.preencherPrompt("A {{a}} e {{b}}", { a: "{{b}}", b: "$& $1" }, "2026-12-02");
  assert.equal(r, "A {{b}} e $& $1");
});

// ---------- conferência ----------

teste("conferirPrompt: prompt vazio ou vago fica em Começando; os pesos somam 100", () => {
  assert.equal(B.ITENS_DA_CONFERENCIA.reduce((s, i) => s + i.peso, 0), 100);
  const vazio = B.conferirPrompt("");
  assert.equal(vazio.nota, 0);
  assert.equal(vazio.nivel, "comecando");
  const vago = B.conferirPrompt("me fala sobre segurança");
  assert.equal(vago.nivel, "comecando");
  assert.ok(vago.avisos.some((a) => /Curto demais/.test(a)));
});

teste("conferirPrompt: um prompt com papel, contexto, tarefa, formato, regras, dúvida e material chega a Muito bom", () => {
  const bom = [
    "Aja como especialista em segurança de aplicações.",
    "## Contexto",
    "Sou responsável pela gestão de vulnerabilidades e o público é um squad de desenvolvimento.",
    "## Tarefa",
    "Resuma o achado abaixo e proponha a correção.",
    "## Formato da resposta",
    "Em tópicos, no máximo 10 linhas.",
    "## Regras",
    "- Não use jargão sem explicar. Se faltar informação, pergunte. Não invente versões.",
    '"""',
    "{{achado}}",
    '"""',
  ].join("\n");
  const c = B.conferirPrompt(bom);
  const faltando = c.itens.filter((i) => !i.ok).map((i) => i.id);
  assert.deepEqual(faltando, ["exemplo"]);
  assert.equal(c.nota, 90);
  assert.equal(c.nivel, "muito-bom");
  assert.deepEqual(c.avisos, []);
});

teste("conferirPrompt: avisa quando passa do limite do Copilot (o app copia em partes)", () => {
  const c = B.conferirPrompt("Resuma o texto abaixo em tópicos. ".repeat(40), 500);
  assert.ok(c.avisos.some((a) => /limite do seu Copilot/.test(a)));
  assert.ok(!B.conferirPrompt("Resuma o texto abaixo em tópicos. ".repeat(40), 0).avisos.some((a) => /limite/.test(a)), "0 = sem limite");
});

teste("comTrecho: o trecho de cada item faz o item passar a valer", () => {
  for (const item of B.ITENS_DA_CONFERENCIA) {
    const antes = "x";
    const depois = B.comTrecho(antes, item);
    const ok = B.conferirPrompt(depois).itens.find((i) => i.id === item.id).ok;
    assert.ok(ok, `o trecho de "${item.id}" não fez o item valer: ${JSON.stringify(depois)}`);
  }
  const papel = B.ITENS_DA_CONFERENCIA.find((i) => i.id === "papel");
  assert.ok(B.comTrecho("  Resuma isto", papel).startsWith("Aja como"), "papel entra no começo");
  const formato = B.ITENS_DA_CONFERENCIA.find((i) => i.id === "formato");
  assert.ok(B.comTrecho("", formato).startsWith("## Formato"), "num texto vazio, sem linhas em branco na frente");
});

// ---------- melhorar com o Copilot ----------

teste("promptMelhorar: pede as três partes, manda manter as variáveis e leva o prompt entre marcas", () => {
  const p = B.promptMelhorar("Escreva para o {{squad}} sobre {{prazo}} em {{hoje}}.", "cobrar com educação");
  assert.match(p, /## PROMPT MELHORADO/);
  assert.match(p, /## O QUE MUDOU/);
  assert.match(p, /## PERGUNTAS/);
  assert.ok(p.includes("- {{squad}} (texto curto)") && p.includes("- {{prazo}} (data)"), "lista os campos a manter, com o tipo");
  assert.ok(!p.includes("- {{hoje}}"), "a automática não precisa ser listada");
  assert.match(p, /\{\{tom: direto \| cordial \| formal\}\}/, "ensina a escrever uma escolha");
  assert.ok(p.includes("cobrar com educação"));
  assert.ok(p.trimEnd().endsWith('"""'));
  assert.ok(!/\n\n\n/.test(p), "sem linhas em branco repetidas");
  assert.ok(!p.includes("—"), "sem travessão");
});

const RESPOSTA = [
  "## PROMPT MELHORADO",
  "```text",
  "Aja como redator técnico.",
  "Escreva para o {{squad}} sobre {{prazo}}.",
  "```",
  "## O QUE MUDOU",
  "- Dei um papel",
  "- **Separei** o pedido",
  "## PERGUNTAS",
  "Nenhuma",
].join("\n");

teste("lerMelhoria: resposta inteira, com marcação: o prompt do bloco, o que mudou e as perguntas", () => {
  const r = B.lerMelhoria(RESPOSTA, "Escreva para o {{squad}} sobre {{prazo}}.");
  assert.equal(r.texto, "Aja como redator técnico.\nEscreva para o {{squad}} sobre {{prazo}}.");
  assert.deepEqual(r.mudancas, ["Dei um papel", "Separei o pedido"]);
  assert.deepEqual(r.perguntas, [], "Nenhuma não é pergunta");
  assert.deepEqual(r.variaveisPerdidas, []);
});

teste("lerMelhoria: copiado da tela (sem ## e sem cercas): o texto entre os títulos", () => {
  const colado = ["Prompt melhorado:", "Aja como redator.", "Escreva ao {{squad}}.", "", "O que mudou", "1. Papel claro", "Perguntas", "- Qual o tom?"].join("\n");
  const r = B.lerMelhoria(colado, "Escreva ao {{squad}} até {{prazo}}.");
  assert.equal(r.texto, "Aja como redator.\nEscreva ao {{squad}}.");
  assert.deepEqual(r.mudancas, ["Papel claro"]);
  assert.deepEqual(r.perguntas, ["Qual o tom?"]);
  assert.deepEqual(r.variaveisPerdidas, ["prazo"], "avisa a variável que sumiu");
});

teste("lerMelhoria: só o prompt (copiado pelo botão do bloco de código) vale inteiro", () => {
  const r = B.lerMelhoria("Aja como revisor.\nRevise o texto abaixo.", "");
  assert.equal(r.texto, "Aja como revisor.\nRevise o texto abaixo.");
  assert.deepEqual(r.mudancas, []);
  const comAspas = B.lerMelhoria('"""\nRevise isto.\n"""');
  assert.equal(comAspas.texto, "Revise isto.");
  assert.equal(B.lerMelhoria("   ").texto, null);
});

teste("lerMelhoria: com O QUE MUDOU mas sem o título do prompt, o prompt é o que vem antes", () => {
  const r = B.lerMelhoria("Aja como analista.\nCompare A e B.\n\n## O QUE MUDOU\n- papel", "");
  assert.equal(r.texto, "Aja como analista.\nCompare A e B.");
  assert.deepEqual(r.mudancas, ["papel"]);
});

teste("lerMelhoria: resposta enorme é cortada no teto do prompt", () => {
  const r = B.lerMelhoria("x".repeat(T.MAX_TEXTO_DO_PROMPT + 500));
  assert.equal(r.texto.length, T.MAX_TEXTO_DO_PROMPT);
});

// ---------- versões, uso, ordem e busca ----------

teste("comTextoNovo: guarda o de antes com o motivo, as mais novas primeiro, até 10", () => {
  let p = prompt({ texto: "v0" });
  for (let i = 1; i <= 12; i++) p = B.comTextoNovo(p, `v${i}`, `troca ${i}`, `2026-12-02T10:${String(i).padStart(2, "0")}:00.000Z`);
  assert.equal(p.texto, "v12");
  assert.equal(p.anteriores.length, T.MAX_VERSOES_DO_PROMPT);
  assert.equal(p.anteriores[0].texto, "v11");
  assert.equal(p.anteriores[0].motivo, "troca 12");
  assert.equal(p.atualizadoEm, "2026-12-02T10:12:00.000Z");
  assert.equal(B.comTextoNovo(p, "v12", "nada"), p, "o mesmo texto não gera versão");
  assert.deepEqual(B.comTextoNovo(prompt({ texto: "" }), "novo", "x").anteriores, [], "texto vazio não vira versão");
});

teste("comUso, ordenarPrompts e filtrarPrompts", () => {
  const usado = B.comUso(prompt({ id: "a", titulo: "Ata de reunião" }), "2026-12-02T10:00:00.000Z");
  assert.equal(usado.usos, 1);
  assert.equal(usado.usadoEm, "2026-12-02T10:00:00.000Z");
  const lista = [
    prompt({ id: "b", titulo: "Bom dia", texto: "Escreva um e-mail" }),
    usado,
    prompt({ id: "c", titulo: "Comparar opções", fixado: true, tags: ["decisão"] }),
  ];
  assert.deepEqual(B.ordenarPrompts(lista).map((p) => p.id), ["c", "a", "b"]);
  assert.deepEqual(B.filtrarPrompts(lista, "DECISAO").map((p) => p.id), ["c"], "tag, sem acento");
  assert.deepEqual(B.filtrarPrompts(lista, "escreva e-mail").map((p) => p.id), ["b"], "todas as palavras, no texto");
  assert.equal(B.filtrarPrompts(lista, "   ").length, 3);
});

// ---------- modelos ----------

teste("MODELOS_DE_PROMPT: ids únicos, nada de travessão, e cada um passa de Começando na conferência", () => {
  const ids = B.MODELOS_DE_PROMPT.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(B.MODELOS_DE_PROMPT.length >= 10);
  for (const m of B.MODELOS_DE_PROMPT) {
    assert.ok(T.ID_VALIDO.test(m.id), m.id);
    assert.ok(!`${m.nome}${m.quando}${m.texto}`.includes("—"), `${m.id}: travessão`);
    const c = B.conferirPrompt(m.texto);
    assert.notEqual(c.nivel, "comecando", `${m.id} ficou em ${c.nivel} (${c.nota})`);
    assert.ok(B.variaveisDoPrompt(m.texto).some((v) => !v.automatica), `${m.id}: sem variável para preencher`);
  }
});

teste("promptDoModelo: um prompt novo e normalizado, que lembra de que modelo veio", () => {
  const m = B.MODELOS_DE_PROMPT[0];
  const p = B.promptDoModelo(m, "2026-12-02T10:00:00.000Z");
  assert.match(p.id, /^pr/);
  assert.equal(p.titulo, m.nome);
  assert.equal(p.texto, m.texto);
  assert.equal(p.modeloId, m.id);
  assert.equal(p.usos, 0);
  const branco = B.promptDoModelo(null);
  assert.equal(branco.titulo, "Prompt sem nome");
  assert.equal(branco.modeloId, null);
});

// ---------- o que vem do disco ----------

teste("normalizarPromptGuardado: campo desconhecido fica; o torto vira o padrão", () => {
  const p = T.normalizarPromptGuardado({
    id: "pr1", titulo: "  Um   título  ", texto: 42, quando: "x".repeat(500), tags: ["a", 3, "a"], fixado: "sim",
    usos: -4, usadoEm: 7, modeloId: "../x", anteriores: [{ texto: "v1", em: "2026-12-01T00:00:00.000Z", motivo: "m" }, { texto: 9 }, null, "x"],
    campoDoFuturo: { a: 1 },
  });
  assert.equal(p.titulo, "Um título");
  assert.equal(p.texto, "");
  assert.equal(p.quando.length, 300);
  assert.equal(p.fixado, false);
  assert.equal(p.usos, 0);
  assert.equal(p.usadoEm, null);
  assert.equal(p.modeloId, null);
  assert.equal(p.anteriores.length, 1);
  assert.deepEqual(p.campoDoFuturo, { a: 1 }, "o spread preserva o que uma versão mais nova gravou");
  const muitas = T.normalizarPromptGuardado({ id: "pr2", anteriores: Array.from({ length: 30 }, (_, i) => ({ texto: `v${i}` })) });
  assert.equal(muitas.anteriores.length, T.MAX_VERSOES_DO_PROMPT);
  assert.equal(T.normalizarPromptGuardado({ texto: "y".repeat(T.MAX_TEXTO_DO_PROMPT + 10) }).texto.length, T.MAX_TEXTO_DO_PROMPT);
});

// ---------- o tipo de cada campo (3.30) ----------

teste("opcoesNoNome: {{tom: a | b}} e {{tom: a, b}}; reticências liga o Outro; nome sem opções não é escolha", () => {
  assert.deepEqual(B.opcoesNoNome("tom: direto | cordial | formal"), { rotulo: "tom", opcoes: ["direto", "cordial", "formal"], outro: false });
  assert.deepEqual(B.opcoesNoNome("formato: tabela, tópicos, ..."), { rotulo: "formato", opcoes: ["tabela", "tópicos"], outro: true });
  assert.equal(B.opcoesNoNome("squad"), null);
  assert.equal(B.opcoesNoNome("nota: só uma"), null, "uma opção só não é escolha");
  assert.equal(B.opcoesNoNome(`x: ${"a".repeat(61)} | b`), null, "opção comprida demais");
});

teste("inferirVariavel: escolha, várias (plural), data, número, texto longo e texto pelo nome", () => {
  const t = (n) => B.inferirVariavel(n).tipo;
  assert.equal(t("tom: direto | cordial"), "escolha");
  assert.equal(t("critérios: custo | prazo | risco"), "varias", "rótulo no plural vira várias opções");
  assert.equal(t("status: aberto | fechado"), "escolha", "status não é plural");
  assert.equal(t("prazo"), "data");
  assert.equal(t("Data limite"), "data");
  assert.equal(t("até quando"), "data");
  assert.equal(t("quantos itens"), "numero");
  assert.equal(t("duração em minutos"), "numero");
  assert.equal(t("cole aqui o texto"), "longo");
  assert.equal(t("Anotações"), "longo");
  assert.equal(t("contexto"), "longo");
  assert.equal(t("código"), "longo");
  assert.equal(t("nome do squad"), "texto");
  assert.equal(t("data"), "data", "sozinha, {{data}} é automática; mas se virar campo, é data");
  assert.equal(B.inferirVariavel("formato: tabela | lista").rotulo, "Formato");
});

teste("camposDoPrompt: guardada passa por cima da adivinhada; definição de {{hoje}} vira campo; o que sobrou aparece", () => {
  const texto = "Para {{squad}} em {{hoje}}: {{tom: a | b}}. Prazo {{prazo}}.";
  const defs = [
    { chave: "squad", tipo: "escolha", opcoes: ["Pagamentos", "Cartões"], rotulo: "Squad" },
    { chave: "hoje", tipo: "data" },
    { chave: "saiu do texto", tipo: "longo" },
  ];
  const r = B.camposDoPrompt(texto, defs);
  assert.deepEqual(r.campos.map((c) => [c.chave, c.def.tipo, c.guardada, c.rotulo]), [
    ["squad", "escolha", true, "Squad"],
    ["hoje", "data", true, "Hoje"],
    ["tom: a | b", "escolha", false, "Tom"],
    ["prazo", "data", false, "Prazo"],
  ]);
  assert.deepEqual(r.automaticas, []);
  assert.deepEqual(r.sobrando.map((d) => d.chave), ["saiu do texto"]);
  assert.deepEqual(B.camposDoPrompt("Em {{hoje}} e {{dia da semana}}").automaticas.map((v) => v.chave), ["hoje", "dia da semana"]);
});

const CTX = { hoje: "2026-12-02" };

teste("preencherPrompt com tipos: várias opções, data, sim ou não, número e texto longo", () => {
  const defs = [
    { chave: "criterios", tipo: "varias", opcoes: ["custo", "prazo", "risco"] },
    { chave: "lista", tipo: "varias", juntar: "lista" },
    { chave: "prazo", tipo: "data" },
    { chave: "exemplos", tipo: "sim_nao", seSim: "Inclua exemplos.", seNao: "" },
    { chave: "curto", tipo: "sim_nao", seSim: "Seja curto.", seNao: "Pode se estender." },
    { chave: "material", tipo: "longo" },
  ];
  const texto = "Critérios: {{critérios}}.\n{{lista}}\nAté {{prazo}}.\n{{exemplos}}\n{{curto}}\n\"\"\"\n{{material}}\n\"\"\"";
  const v = { criterios: ["custo", "prazo", "risco"], lista: ["um", "dois"], prazo: "2026-12-20", exemplos: false, curto: true, material: "\n  linha 1\nlinha 2  \n\n" };
  assert.equal(B.preencherPrompt(texto, v, CTX, defs), "Critérios: custo, prazo e risco.\n- um\n- dois\nAté 20/12/26.\nSeja curto.\n\"\"\"\n  linha 1\nlinha 2\n\"\"\"");
  const com = B.preencherPrompt(texto, { ...v, exemplos: true, curto: false }, CTX, defs);
  assert.ok(com.includes("Inclua exemplos.\nPode se estender."), com);
  assert.equal(B.preencherPrompt("{{prazo}}", { prazo: "hoje" }, CTX, defs), "02/12/26");
  assert.equal(B.preencherPrompt("A {{criterios}}", { criterios: [] }, CTX, defs), "A {{criterios}}", "vazio fica a variável");
  assert.equal(B.preencherPrompt("a {{exemplos}} b", { exemplos: false }, CTX, defs), "a  b", "no meio da linha, só some o lugar");
});

teste("preencherPrompt: tarefa e página vêm de quem resolve; sem resolver ou removida fica vazio", () => {
  const defs = [{ chave: "tarefa", tipo: "tarefa" }, { chave: "doc", tipo: "pagina" }];
  const resolver = (tipo, id) => (id === "t1" ? `## ${tipo} ${id}\nlinha` : null);
  const ctx = { ...CTX, resolver };
  assert.equal(B.preencherPrompt("{{tarefa}}|{{doc}}", { tarefa: "t1", doc: "sumiu" }, ctx, defs), "## tarefa t1\nlinha|{{doc}}");
  assert.equal(B.preencherPrompt("{{tarefa}}", { tarefa: "t1" }, CTX, defs), "{{tarefa}}", "sem resolver não inventa");
});

teste("variaveisFaltando e obrigatoriasFaltando: sim ou não nunca falta; as automáticas também não", () => {
  const defs = [{ chave: "a", tipo: "texto", obrigatoria: true }, { chave: "b", tipo: "longo" }, { chave: "c", tipo: "sim_nao" }];
  const texto = "{{a}} {{b}} {{c}} {{hoje}}";
  assert.deepEqual(B.variaveisFaltando(texto, {}, defs, CTX).map((f) => f.chave), ["a", "b"]);
  assert.deepEqual(B.obrigatoriasFaltando(texto, {}, defs, CTX).map((f) => f.chave), ["a"]);
  assert.deepEqual(B.obrigatoriasFaltando(texto, { a: "x" }, defs, CTX), []);
});

teste("valoresIniciais: o valor inicial de cada tipo e o guardado da última vez, se for do tipo certo", () => {
  const { campos } = B.camposDoPrompt("{{a}} {{b}} {{c}} {{d}} {{e}}", [
    { chave: "a", tipo: "texto", padrao: "olá" },
    { chave: "b", tipo: "varias", padrao: "x\ny" },
    { chave: "c", tipo: "sim_nao", padrao: "sim" },
    { chave: "d", tipo: "data", padrao: "hoje" },
    { chave: "e", tipo: "escolha", opcoes: ["1", "2"] },
  ]);
  assert.deepEqual(B.valoresIniciais(campos, "2026-12-02"), { a: "olá", b: ["x", "y"], c: true, d: "2026-12-02", e: "" });
  const g = B.valoresIniciais(campos, "2026-12-02", { a: "guardado", b: "não é lista", c: false, e: "2" });
  assert.deepEqual(g, { a: "guardado", b: ["x", "y"], c: false, d: "2026-12-02", e: "2" });
});

teste("renomearVariavel, definicoesRenomeadas e comTipo", () => {
  const texto = "{{Squad}} e {{squad}} e {{outra}}";
  assert.equal(B.renomearVariavel(texto, "squad", "nome do {time}"), "{{nome do time}} e {{nome do time}} e {{outra}}");
  assert.equal(B.renomearVariavel(texto, "squad", "  "), texto, "nome vazio não troca");
  const defs = [{ chave: "squad", tipo: "escolha", opcoes: ["a", "b"] }];
  assert.deepEqual(B.definicoesRenomeadas(defs, "squad", "Nome do Time"), [{ chave: "nome do time", tipo: "escolha", opcoes: ["a", "b"] }]);
  const sn = B.comTipo({ chave: "x", tipo: "texto", padrao: "abc" }, "sim_nao");
  assert.equal(sn.padrao, undefined, "o valor inicial não passa para outro tipo");
  assert.equal(sn.seSim, "Sim");
  assert.equal(sn.seNao, "Não");
  assert.deepEqual(B.comDefinicao(defs, { chave: "squad", tipo: "texto" }), [{ chave: "squad", tipo: "texto" }]);
  assert.deepEqual(B.semDefinicao(defs, "squad"), []);
});

teste("extrairOpcoesDoTexto: {{tom: a | b}} vira {{tom}} com a escolha guardada; não pisa em quem já existe", () => {
  const r = B.extrairOpcoesDoTexto("Tom {{tom: direto | cordial}} e {{critérios: custo | risco}}. {{tom: direto | cordial}}");
  assert.equal(r.texto, "Tom {{tom}} e {{critérios}}. {{tom}}");
  assert.deepEqual(r.variaveis.map((d) => [d.chave, d.tipo, d.opcoes]), [["tom", "escolha", ["direto", "cordial"]], ["criterios", "varias", ["custo", "risco"]]]);
  const ja = B.extrairOpcoesDoTexto("{{tom}} e {{tom: a | b}}");
  assert.equal(ja.texto, "{{tom}} e {{tom: a | b}}", "o nome curto já é de outra variável");
});

teste("conferirVariaveis: chave sem fechar, escolha sem opções e sim ou não que não põe nada", () => {
  assert.deepEqual(B.conferirVariaveis("tudo certo {{a}}"), []);
  assert.ok(B.conferirVariaveis("abre {{a e não fecha").some((a) => /sem fechar/.test(a)));
  assert.ok(B.conferirVariaveis("{{t}}", [{ chave: "t", tipo: "escolha", opcoes: ["só"] }]).some((a) => /menos de duas opções/.test(a)));
  assert.deepEqual(B.conferirVariaveis("{{t}}", [{ chave: "t", tipo: "escolha", outro: true }]), [], "com Outro, dá para digitar");
  assert.ok(B.conferirVariaveis("{{s}}", [{ chave: "s", tipo: "sim_nao", seSim: "", seNao: " " }]).some((a) => /não põe nada/.test(a)));
});

teste("inserirNoTexto: no cursor; bloco ganha linha em branco em volta, sem empilhar", () => {
  assert.deepEqual(B.inserirNoTexto("abc", 1, 2, "X"), { texto: "aXc", cursor: 2 });
  assert.deepEqual(B.inserirNoTexto("Antes\n", 6, 6, "## Bloco\nx", true), { texto: "Antes\n\n## Bloco\nx", cursor: 17 });
  assert.equal(B.inserirNoTexto("A\n\n\nB", 2, 2, "## M", true).texto, "A\n\n## M\n\nB");
  assert.equal(B.inserirNoTexto("", 0, 0, "\n## M\n", true).texto, "## M");
  assert.equal(B.inserirNoTexto("abc", 99, 99, "!").texto, "abc!", "cursor fora do texto vai para o fim");
});

teste("BLOCOS_DE_PROMPT: ids únicos, sem travessão, e os campos de cada bloco estão no trecho dele", () => {
  const ids = B.BLOCOS_DE_PROMPT.map((b) => b.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const b of B.BLOCOS_DE_PROMPT) {
    assert.ok(!`${b.nome}${b.descricao}${b.trecho}`.includes("—"), `${b.id}: travessão`);
    const chaves = new Set(B.variaveisDoPrompt(b.trecho).map((v) => v.chave));
    for (const d of b.variaveis ?? []) assert.ok(chaves.has(d.chave), `${b.id}: a definição ${d.chave} não está no trecho`);
    assert.deepEqual(T.normalizarDefinicoes(b.variaveis ?? []).length, (b.variaveis ?? []).length, `${b.id}: definição inválida`);
  }
  const r = B.comBloco("Texto", [{ chave: "tom", tipo: "texto" }], B.BLOCOS_DE_PROMPT.find((b) => b.id === "tom"), 5, 5);
  assert.equal(r.texto, "TextoTom: {{tom}}.");
  assert.deepEqual(r.variaveis, [{ chave: "tom", tipo: "texto" }], "a definição que já existe fica");
});

teste("promptCriar e lerPromptCriado: o pedido tem as quatro partes; a resposta vira nome, uso, texto e campos", () => {
  const p = B.promptCriar({ oQue: "cobrar retorno de um squad", paraQuem: "o líder técnico", muda: "o squad e o prazo" });
  for (const t of ["## NOME", "## PARA QUE SERVE", "## PROMPT", "## PERGUNTAS"]) assert.ok(p.includes(t), t);
  assert.ok(p.includes("cobrar retorno de um squad") && p.includes("o líder técnico") && p.includes("o squad e o prazo"));
  assert.ok(!p.includes("—") && !/\n\n\n/.test(p));
  const resposta = [
    "## NOME", "**Cobrar retorno**", "## PARA QUE SERVE", "Quando um squad não respondeu.",
    "## PROMPT", "```text", "Aja como gestor.", "## Tarefa", "Cobre o {{squad}} com tom {{tom: cordial | firme}}.", "```",
    "## PERGUNTAS", "- Qual o prazo?",
  ].join("\n");
  const r = B.lerPromptCriado(resposta);
  assert.equal(r.titulo, "Cobrar retorno");
  assert.equal(r.quando, "Quando um squad não respondeu.");
  assert.equal(r.texto, "Aja como gestor.\n## Tarefa\nCobre o {{squad}} com tom {{tom}}.", "o título dentro do bloco é do prompt");
  assert.deepEqual(r.variaveis.map((d) => [d.chave, d.opcoes]), [["tom", ["cordial", "firme"]]]);
  assert.deepEqual(r.perguntas, ["Qual o prazo?"]);
  const so = B.lerPromptCriado("Revise o texto abaixo.");
  assert.equal(so.texto, "Revise o texto abaixo.");
  assert.equal(so.titulo, "");
  assert.equal(B.lerPromptCriado("").texto, null);
});

teste("promptMelhorar: com definições, diz o tipo e as opções de cada campo, e o foco escolhido", () => {
  const p = B.promptMelhorar("Para {{squad}} em tom {{tom}}.", "", [{ chave: "tom", tipo: "escolha", opcoes: ["direto", "formal"] }], "Deixe mais curto.");
  assert.ok(p.includes("- {{tom}} (escolha: uma entre direto | formal)"), p);
  assert.ok(p.includes("Foco desta melhoria: Deixe mais curto."));
});

teste("marcasDoTexto e campoSendoDigitado: o editor pinta campos, automáticas e {{ sem fechar sem mudar o texto", () => {
  const texto = "Oi {{nome}}, hoje é {{hoje}} e {{ isto não fecha";
  const m = B.marcasDoTexto(texto);
  assert.equal(m.map((x) => x.v).join(""), texto, "juntando, é o mesmo texto");
  assert.deepEqual(m.map((x) => x.t), ["texto", "campo", "texto", "automatica", "texto", "aberta", "texto"]);
  assert.equal(B.marcasDoTexto("{{hoje}}", [{ chave: "hoje", tipo: "data" }])[0].t, "campo", "com definição, deixa de ser automática");
  assert.deepEqual(B.campoSendoDigitado("Escreva para {{ nome do"), { inicio: 13, busca: "nome do" });
  assert.deepEqual(B.campoSendoDigitado("abre {{"), { inicio: 5, busca: "" });
  assert.equal(B.campoSendoDigitado("fechado {{a}} depois"), null);
  assert.equal(B.campoSendoDigitado("{{a\nb"), null, "quebra de linha encerra");
});

// ---------- compartilhar ----------

teste("arquivoDePrompts e lerArquivoDePrompts: vai e volta; repetido fica de fora; mesmo nome ganha (importado)", () => {
  const a = prompt({ id: "pa", titulo: "Ata", texto: "Organize {{anotações}}", tags: ["reunião"], usos: 9, fixado: true, variaveis: [{ chave: "anotacoes", tipo: "longo" }] });
  const b = prompt({ id: "pb", titulo: "E-mail", texto: "Escreva para {{quem}}" });
  const arq = B.arquivoDePrompts([a, b], "2026-12-02T10:00:00.000Z");
  const j = JSON.parse(arq);
  assert.equal(j.nexo, "nexo-prompts");
  assert.deepEqual(Object.keys(j.prompts[0]).sort(), ["quando", "tags", "texto", "titulo", "variaveis"], "uso, fixado e versões ficam de fora");
  const vazio = B.lerArquivoDePrompts(arq, [], "2026-12-03T10:00:00.000Z");
  assert.equal(vazio.novos.length, 2);
  assert.ok(vazio.novos.every((p) => /^pr/.test(p.id) && p.id !== "pa" && p.id !== "pb"), "ids novos");
  assert.deepEqual(vazio.novos[0].variaveis, [{ chave: "anotacoes", tipo: "longo" }]);
  assert.equal(vazio.novos[0].usos, 0);
  const outra = prompt({ id: "px", titulo: "E-mail", texto: "outro texto" });
  const r = B.lerArquivoDePrompts(arq, [a, outra]);
  assert.deepEqual(r.repetidos, ["Ata"]);
  assert.deepEqual(r.novos.map((p) => p.titulo), ["E-mail (importado)"]);
});

teste("lerArquivoDePrompts: aceita o export completo e uma lista; recusa o que não serve com mensagem clara", () => {
  const exp = JSON.stringify({ tarefas: [], prompts: { rev: 3, items: [{ id: "pr1", titulo: "X", texto: "Faça X" }, { titulo: "sem texto" }, 7] }, exportadoEm: "x" });
  const r = B.lerArquivoDePrompts(exp, []);
  assert.equal(r.novos.length, 1);
  assert.equal(r.ignorados, 2);
  assert.equal(B.lerArquivoDePrompts('﻿[{"texto":"Resuma"}]', []).novos[0].titulo, "Prompt sem nome");
  assert.throws(() => B.lerArquivoDePrompts("não é json", []), /JSON válido/);
  assert.throws(() => B.lerArquivoDePrompts('{"tarefas":[]}', []), /Não achei prompts/);
  assert.throws(() => B.lerArquivoDePrompts(JSON.stringify(Array.from({ length: 501 }, () => ({ texto: "a" }))), []), /demais/);
});

teste("promptEmTexto: nome, para que serve, os campos com o tipo e o texto num bloco", () => {
  const p = prompt({ titulo: "Status", quando: "Toda sexta.", texto: "Status de {{tarefa}} em {{tom: a | b}}", variaveis: [{ chave: "tarefa", tipo: "tarefa", obrigatoria: true }] });
  const t = B.promptEmTexto(p);
  assert.ok(t.startsWith("# Status\n\nToda sexta."));
  assert.ok(t.includes("- {{tarefa}}: tarefa do nexo, obrigatório"));
  assert.ok(t.includes("- {{tom: a | b}}: escolha (a, b)"));
  assert.ok(t.trimEnd().endsWith("```"));
});

// ---------- modelos: os campos ----------

teste("MODELOS_DE_PROMPT: os campos guardados estão no texto, são válidos e a escolha tem o padrão entre as opções", () => {
  for (const m of B.MODELOS_DE_PROMPT) {
    const chaves = new Set(B.variaveisDoPrompt(m.texto).map((v) => v.chave));
    const defs = m.variaveis ?? [];
    assert.equal(T.normalizarDefinicoes(defs).length, defs.length, `${m.id}: definição inválida`);
    for (const d of defs) {
      assert.ok(chaves.has(d.chave), `${m.id}: ${d.chave} não está no texto`);
      if (d.tipo === "escolha" || d.tipo === "varias") assert.ok((d.opcoes?.length ?? 0) >= 2, `${m.id}: ${d.chave} sem opções`);
      if (d.tipo === "escolha" && d.padrao) assert.ok(d.opcoes.includes(d.padrao), `${m.id}: padrão de ${d.chave} fora das opções`);
      if (d.tipo === "varias" && d.padrao) for (const x of d.padrao.split("\n")) assert.ok(d.opcoes.includes(x), `${m.id}: ${x} fora das opções`);
    }
    assert.deepEqual(B.conferirVariaveis(m.texto, defs), [], `${m.id}: avisos nos campos`);
    assert.ok(!/\{\{[^}]*:/.test(m.texto), `${m.id}: opções no nome (use a definição)`);
  }
  const p = B.promptDoModelo(B.MODELOS_DE_PROMPT.find((m) => m.id === "mp-mermaid"));
  assert.equal(B.camposDoPrompt(p.texto, p.variaveis).campos.find((c) => c.chave === "tipo de diagrama").def.tipo, "escolha", "o tipo do diagrama é uma escolha");
});

teste("normalizarDefinicoes: tipo desconhecido vira texto; chave repetida ou torta sai; limites e campos desconhecidos", () => {
  const d = T.normalizarDefinicoes([
    { chave: "Tom", tipo: "cor", opcoes: ["a", "A", "á", 3, " b  c "], outro: "sim", obrigatoria: true, juntar: "x", detalhe: "completo", futuro: 1 },
    { chave: "tom", tipo: "longo" },
    { chave: "{{x}}", tipo: "texto" },
    { chave: "", tipo: "texto" },
    null,
    { chave: "r", tipo: "sim_nao", rotulo: "r".repeat(200), seNao: "" },
  ]);
  assert.equal(d.length, 2);
  assert.deepEqual(d[0], { chave: "tom", tipo: "texto", opcoes: ["á", "b c"], obrigatoria: true, detalhe: "completo", futuro: 1 });
  assert.equal(d[1].rotulo.length, 80);
  assert.equal(d[1].seNao, "", "texto vazio do sim ou não é uma escolha, não some");
  assert.deepEqual(T.normalizarDefinicoes("x"), []);
  assert.equal(T.normalizarDefinicoes(Array.from({ length: 60 }, (_, i) => ({ chave: `v${i}`, tipo: "texto" }))).length, T.MAX_VARIAVEIS_DO_PROMPT);
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
