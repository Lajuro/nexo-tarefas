// Testes da biblioteca de prompts (3.29): lib/biblioteca-prompts.ts e o normalizador em lib/tipos.ts.
// Variáveis ({{assim}}), a conferência das boas práticas, "Melhorar com o Copilot" (o pedido e a leitura da
// resposta colada, que perde a marcação), as versões anteriores, os modelos prontos e o que vem do disco torto.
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
  assert.ok(p.includes("{{squad}}, {{prazo}}"), "lista as variáveis a manter");
  assert.ok(!p.includes("{{hoje}},"), "a automática não precisa ser listada");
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

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
