// Testes da linha do tempo recolhível (lib/linha-do-tempo.ts, 3.31): a preferência, quem está aberto e os ícones do
// que um registro recolhido tem dentro.
// Uso: node testes/linha-do-tempo.test.mjs   (Node 22.18+ importa .ts direto)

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

const L = await import("../lib/linha-do-tempo.ts");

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

let n = 0;
const reg = (x = {}) => ({
  id: `r${++n}`, tipo: "reuniao", data: "2026-11-10", titulo: "Alinhamento", participantes: [], anotacoes: "", resumoIA: "",
  decisoes: "", proximosPassos: [], impedimentos: "", criadoEm: `2026-11-10T10:00:0${n % 10}.000Z`, atualizadoEm: "2026-11-10T10:00:00.000Z", ...x,
});

teste("preferência: o que vem do localStorage passa por lista fechada", () => {
  assert.deepEqual(L.normalizarExibicaoDaLinha(undefined), L.EXIBICAO_PADRAO);
  assert.deepEqual(L.normalizarExibicaoDaLinha("compactos"), L.EXIBICAO_PADRAO);
  assert.deepEqual(L.normalizarExibicaoDaLinha({ modo: "previa", altura: "alta", recenteAberto: false }), { modo: "previa", altura: "alta", recenteAberto: false });
  assert.deepEqual(L.normalizarExibicaoDaLinha({ modo: "gigante", altura: "constructor", recenteAberto: "sim" }), L.EXIBICAO_PADRAO);
  assert.equal(L.EXIBICAO_PADRAO.modo, "completos", "quem atualiza vê a linha do tempo como sempre foi");
  for (const a of Object.values(L.ALTURAS_DA_PREVIA)) assert.ok(a.px > 0 && a.linhas > 0);
});

teste("aberto ou recolhido: completos abre tudo; prévia e compactos só o mais recente; a escolha do usuário vale mais", () => {
  const a = reg({ data: "2026-11-01" });
  const b = reg({ data: "2026-11-20" });
  const m = reg({ data: "2026-11-25", tipo: "marco" });
  const regs = [a, b, m];
  const recente = L.maisRecenteRecolhivel(regs);
  assert.equal(recente, b.id, "marco não conta como o mais recente");
  const completos = { ...L.EXIBICAO_PADRAO, modo: "completos" };
  const previa = { ...L.EXIBICAO_PADRAO, modo: "previa" };
  assert.ok(L.estaAberto(a.id, completos, {}, recente));
  assert.ok(!L.estaAberto(a.id, previa, {}, recente));
  assert.ok(L.estaAberto(b.id, previa, {}, recente));
  assert.ok(!L.estaAberto(b.id, { ...previa, recenteAberto: false }, {}, recente));
  assert.ok(L.estaAberto(a.id, previa, { [a.id]: true }, recente), "abriu um: fica aberto");
  assert.ok(!L.estaAberto(b.id, completos, { [b.id]: false }, recente), "recolheu um nos completos: fica recolhido");
  assert.ok(!L.estaAberto("constructor", previa, {}, recente), "id que é nome de propriedade do objeto não abre sozinho");
  assert.equal(L.formaDoRegistro(true, "compactos"), "inteiro");
  assert.equal(L.formaDoRegistro(false, "previa"), "previa");
  assert.equal(L.formaDoRegistro(false, "compactos"), "linha");
});

teste("abrir e recolher todos: a mesma resposta para cada registro, menos os marcos", () => {
  const regs = [reg(), reg(), reg({ tipo: "marco" })];
  const abertos = L.escolhasDeTodos(regs, true);
  assert.deepEqual(Object.keys(abertos), [regs[0].id, regs[1].id]);
  const previa = { ...L.EXIBICAO_PADRAO, modo: "previa" };
  assert.deepEqual(L.contarAbertos(regs, previa, abertos), { abertos: 2, recolhidos: 0 });
  assert.deepEqual(L.contarAbertos(regs, previa, L.escolhasDeTodos(regs, false)), { abertos: 0, recolhidos: 2 });
  assert.deepEqual(L.contarAbertos(regs, previa, {}), { abertos: 1, recolhidos: 1 });
});

teste("conteúdo: imagens, desenhos SVG, arquivos, links, citações, diagramas, tabelas e código, sem contar repetido", () => {
  const r = reg({
    anotacoes: [
      "Veja o print ![tela](arquivos/2026/abc-tela.png) e o fluxo ![fluxo](arquivos/2026/def-fluxo.svg).",
      "O mesmo print de novo: ![tela](arquivos/2026/abc-tela.png)",
      "Laudo: [laudo.pdf](arquivos/2026/k1-laudo.pdf) e [planilha](arquivos/2026/k2-custos.xlsx)",
      "Site: [doc](https://exemplo.com/a) e [de novo](https://exemplo.com/a) e [outro](mailto:x@exemplo.com)",
      "Ver [a tarefa](nexo:tarefa/t123) e [a página](nexo:pagina/pg1)",
      "",
      "```mermaid\ngraph TD; A-->B\n```",
      "",
      "```js\nconsole.log(1)\n```",
      "",
      "| a | b |\n|---|---|\n| 1 | ![x](https://exemplo.com/pixel.png) |",
    ].join("\n"),
  });
  const c = L.conteudoDoRegistro(r);
  assert.equal(c.imagens, 2, "a imagem repetida conta uma vez; a de fora não é imagem");
  assert.equal(c.svgs, 1);
  assert.deepEqual(c.arquivos, ["laudo.pdf", "custos.xlsx"]);
  assert.equal(c.links, 2);
  assert.equal(c.citacoes, 2);
  assert.equal(c.diagramas, 1);
  assert.equal(c.codigos, 1);
  assert.equal(c.tabelas, 1);
  assert.equal(L.conteudoDoRegistro(r), c, "a conta é guardada para a mesma versão do registro");
});

teste("indicadores: a ordem, os números, as dicas e a cor só onde diz algo", () => {
  const r = reg({
    participantes: ["Ana", " ", "Bruno"],
    resumoIA: "Resumo da conversa.",
    decisoes: "Seguir com a opção B.",
    impedimentos: "Falta acesso ao ambiente.",
    anotacoes: "![a](arquivos/2026/a.png) ![b](arquivos/2026/b.png) [x](arquivos/2026/q-relatorio.pdf)",
    proximosPassos: [{ id: "p1", texto: "a", feito: true }, { id: "p2", texto: "b", feito: false }, { id: "p3", texto: "c", feito: false }],
    alteracoes: { status: { de: "a_fazer", para: "em_andamento" } },
    duracaoMin: 80,
    notaId: "n1",
  });
  const ind = L.indicadoresDoRegistro(r);
  assert.deepEqual(ind.map((i) => i.chave), ["impedimentos", "passos", "decisoes", "imagens", "arquivos", "resumoIA", "mudou", "foco", "folha"]);
  const por = Object.fromEntries(ind.map((i) => [i.chave, i]));
  assert.equal(por.impedimentos.tom, "alerta");
  assert.equal(por.passos.numero, "1/3");
  assert.equal(por.passos.tom, "neutro");
  assert.match(por.passos.texto, /3 próximos passos, 1 feito/);
  assert.equal(por.imagens.numero, "2");
  assert.equal(por.arquivos.numero, "", "um só arquivo: só o ícone");
  assert.match(por.arquivos.texto, /relatorio\.pdf/);
  assert.match(por.mudou.texto, /status para Em andamento/);
  assert.match(por.foco.texto, /1 h 20 min/);
  const feitos = L.indicadoresDoRegistro(reg({ proximosPassos: [{ id: "p", texto: "a", feito: true }] }));
  assert.equal(feitos[0].tom, "sucesso", "todos os passos feitos: verde");
  assert.deepEqual(L.indicadoresDoRegistro(reg()), [], "registro vazio não tem ícone");
  const desenho = L.indicadoresDoRegistro(reg({ anotacoes: "![f](arquivos/2026/f.svg)" }));
  assert.match(desenho[0].texto, /1 desenho SVG/);
  assert.deepEqual(L.indicadoresDoRegistro(reg({ tipo: "decisao", decisoes: "x" })), [], "o selo do tipo já diz que é decisão");
  assert.deepEqual(L.indicadoresDoRegistro(reg({ tipo: "impedimento", impedimentos: "x" })), [], "nem impedimento");
  assert.ok(L.conteudoDoRegistro(reg({ tipo: "decisao", decisoes: "x" })).decisoes, "o conteúdo continua sabendo");
});

teste("descrição para o leitor de tela e nada de travessão", () => {
  const r = reg({ participantes: ["Ana", "Bruno", "Carla", "Davi"], decisoes: "x", anotacoes: "[a](https://exemplo.com)" });
  const d = L.descricaoDoConteudo(r);
  assert.match(d, /^Com Ana, Bruno, Carla e mais 1\. /);
  assert.match(d, /Tem decisão\. 1 link\.$/);
  assert.equal(L.descricaoDoConteudo(reg()), "");
  for (const i of L.indicadoresDoRegistro(r)) assert.ok(!i.texto.includes("—"));
  for (const m of L.MODOS_DA_LINHA) assert.ok(!m.dica.includes("—"));
});

teste("trecho: a primeira linha que diz algo, sem marcação, sem imagem e sem repetir o título", () => {
  assert.equal(L.trechoDoRegistro(reg({ titulo: "Kickoff", anotacoes: "# Kickoff\n\n![x](arquivos/2026/x.png)\n\n**Combinamos** o _escopo_." })), "Combinamos o escopo.");
  assert.equal(L.trechoDoRegistro(reg({ resumoIA: "Resumo vem primeiro.", anotacoes: "anotação" })), "Resumo vem primeiro.");
  const longo = L.trechoDoRegistro(reg({ anotacoes: "a".repeat(400) }), 50);
  assert.equal(longo.length, 50);
  assert.ok(longo.endsWith("…"));
  assert.equal(L.trechoDoRegistro(reg()), "");
  assert.equal(L.trechoDoRegistro(reg({ anotacoes: "<script>alert(1)</script>" })), "<script>alert(1)</script>", "texto, nunca HTML: quem mostra é o React");
});

teste("duração por extenso", () => {
  assert.equal(L.duracaoPorExtenso(45), "45 min");
  assert.equal(L.duracaoPorExtenso(60), "1 h");
  assert.equal(L.duracaoPorExtenso(125), "2 h 5 min");
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
