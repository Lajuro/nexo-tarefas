// Testes do panorama da tarefa (3.26): lib/panorama.ts e o normalizador em lib/tipos.ts.
// O prompt, a leitura da resposta colada (JSON, títulos, texto livre), o Markdown guardado, os panoramas
// anteriores, virar passo e o que vem do disco ou do Copilot com cara de ataque.
// Uso: node testes/panorama.test.mjs   (Node 22.18+ importa .ts direto)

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

const P = await import("../lib/panorama.ts");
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

const dia = (delta) => { const d = new Date(); d.setDate(d.getDate() + delta); return T.hojeISO.call(null) && d.toLocaleDateString("sv-SE"); };
const meioDia = (delta) => { const d = new Date(); d.setDate(d.getDate() + delta); d.setHours(12, 0, 0, 0); return d.toISOString(); };
const tarefa = (x = {}) => T.normalizarTarefa({
  id: "t1", titulo: "Adoção da Ferramenta X pelo squad de Pagamentos", status: "em_andamento", criadaEm: meioDia(-30), atualizadaEm: meioDia(-1),
  registros: [
    { id: "r1", tipo: "reuniao", data: dia(-20), titulo: "Kickoff", participantes: ["Ana"], anotacoes: "Combinamos o piloto.", criadoEm: meioDia(-20),
      proximosPassos: [{ id: "p1", texto: "Enviar a documentação de integração", feito: false, responsavel: "Eu" }, { id: "p2", texto: "Liberar acesso ao ambiente", feito: false, responsavel: "Bruno", prazo: dia(-2) }] },
    { id: "r2", tipo: "atividade", data: dia(-3), titulo: "Configurei o pipeline", criadoEm: meioDia(-3), proximosPassos: [] },
  ],
  ...x,
});

const RESPOSTA = `Claro! Aqui está o panorama:

\`\`\`json
{
  "nexo": "panorama",
  "saude": "Em risco",
  "motivo": "O acesso ao ambiente está atrasado.",
  "situacao": "O piloto começou, mas o acesso ainda não foi liberado.\\nSem ele, o squad não testa.",
  "marcos": [
    { "data": "${dia(-20)}", "texto": "Kickoff com o squad" },
    { "data": "10/11/2026", "texto": "Data em formato brasileiro" },
    { "data": "31/02/2026", "texto": "Data que não existe" }
  ],
  "pendencias": [
    { "texto": "Liberar acesso ao ambiente", "responsavel": "Bruno", "prazo": "${dia(-2)}" },
    { "texto": "Liberar acesso ao ambiente", "responsavel": "Bruno" },
    { "texto": "Nenhum" },
    { "texto": "Revisar o contrato", "responsavel": "ninguém" }
  ],
  "riscos": [{ "texto": "O squad pode desistir do piloto", "gravidade": "média" }, "Risco solto como texto"],
  "proximos_passos": [{ "texto": "Agendar a revisão com o time de Pagamentos", "responsavel": "Eu" }],
  "perguntas": ["Quem aprova o acesso?"],
  "mudancas": [],
  "mensagem": "O piloto da Ferramenta X começou, mas depende do acesso."
}
\`\`\`
Espero ter ajudado!`;

// ---------- ler a resposta ----------

teste("JSON no bloco de código, com conversa em volta: todas as partes, datas e nomes conferidos", () => {
  const l = P.lerPanorama(RESPOSTA);
  assert.equal(l.ok, true);
  assert.equal(l.formato, "json");
  const e = l.estrutura;
  assert.equal(e.saude, "risco", "\"Em risco\" vira risco");
  assert.equal(e.motivo, "O acesso ao ambiente está atrasado.");
  assert.match(e.situacao, /piloto começou/);
  assert.match(e.situacao, /\n/, "a situação guarda as quebras de linha");
  assert.deepEqual(e.marcos.map((m) => m.data), [dia(-20), "2026-11-10", null], "data brasileira vira AAAA-MM-DD; data impossível fica sem data");
  assert.deepEqual(e.pendencias.map((p) => p.texto), ["Liberar acesso ao ambiente", "Revisar o contrato"], "repetida e \"Nenhum\" saem");
  assert.equal(e.pendencias[0].prazo, dia(-2));
  assert.equal(e.pendencias[1].responsavel, "", "\"ninguém\" não é responsável");
  assert.deepEqual(e.riscos, [{ texto: "O squad pode desistir do piloto", gravidade: "media" }, { texto: "Risco solto como texto", gravidade: null }]);
  assert.deepEqual(e.proximos, [{ texto: "Agendar a revisão com o time de Pagamentos", responsavel: "Eu" }]);
  assert.deepEqual(e.perguntas, ["Quem aprova o acesso?"]);
  assert.deepEqual(e.mudancas, []);
  assert.match(e.mensagem, /depende do acesso/);
});

teste("JSON puro, JSON dentro de \"panorama\" e chaves com outro nome", () => {
  const puro = P.lerPanorama('{"saude":"atenção","situacao":"Andando.","proximosPassos":["Cobrar o Bruno"]}');
  assert.equal(puro.formato, "json");
  assert.equal(puro.estrutura.saude, "atencao");
  assert.deepEqual(puro.estrutura.proximos, [{ texto: "Cobrar o Bruno", responsavel: "" }]);
  const dentro = P.lerPanorama('{"panorama": {"saude": "em dia", "situacao_atual": "Tudo certo."}}');
  assert.equal(dentro.estrutura.saude, "em_dia");
  assert.equal(dentro.estrutura.situacao, "Tudo certo.");
});

teste("resposta vazia, cortada, grande demais ou sem as partes: não dá para guardar, e a mensagem diz o que fazer", () => {
  assert.equal(P.lerPanorama("   ").ok, false);
  const cortada = P.lerPanorama(RESPOSTA.slice(RESPOSTA.indexOf("```json"), RESPOSTA.indexOf('"riscos"')));
  assert.equal(cortada.ok, false);
  assert.match(cortada.erro, /cortado/);
  const comConversa = P.lerPanorama(RESPOSTA.slice(0, 700));
  assert.equal(comConversa.ok, false, "com conversa antes do JSON cortado, também é cortado (e não vira títulos)");
  assert.match(comConversa.erro, /cortado/);
  const semCerca = P.lerPanorama('Segue:\n{\n  "saude": "risco",\n  "situacao": "Andando');
  assert.equal(semCerca.ok, false);
  assert.equal(P.lerPorTitulos('"saude": "risco",\n"situacao": "x",\n"mensagem": "y"'), null, "linha de JSON não é título");
  const semPartes = P.lerPanorama('{"nexo":"panorama","outra":"coisa"}');
  assert.equal(semPartes.ok, false);
  assert.match(semPartes.erro, /partes do panorama/);
  assert.equal(P.lerPanorama("x".repeat(P.MAX_RESPOSTA_DO_PANORAMA + 1)).ok, false);
});

teste("listas longas demais ficam no teto e o aviso diz quantas vieram; saúde desconhecida também avisa", () => {
  const muitos = Array.from({ length: 45 }, (_, i) => ({ texto: `Pendência número ${i}` }));
  const l = P.lerPanorama(JSON.stringify({ saude: "roxo", situacao: "x", pendencias: muitos }));
  assert.equal(l.estrutura.pendencias.length, 30);
  assert.equal(l.estrutura.saude, null);
  assert.ok(l.avisos.some((a) => /45 pendências/.test(a)), l.avisos.join(" | "));
  assert.ok(l.avisos.some((a) => /saúde "roxo"/.test(a)), l.avisos.join(" | "));
});

const ANTIGO_SEM_FORMATACAO = `SITUAÇÃO ATUAL
O piloto está em andamento, esperando o acesso ao ambiente.
LINHA DO TEMPO RESUMIDA
10/11/26 – Kickoff com o squad de Pagamentos
20/11/26: Pipeline configurado
PENDÊNCIAS E RESPONSÁVEIS
Liberar acesso ao ambiente (responsável: Bruno)
Enviar a documentação — responsável: Eu
RISCOS E IMPEDIMENTOS
[alta] O squad pode desistir
Média: atraso na aprovação
SUGESTÃO DE PRÓXIMOS PASSOS
Agendar a revisão (responsável: Eu)
MENSAGEM DE STATUS
O piloto da Ferramenta X está em andamento.
Falta o acesso ao ambiente.`;

teste("o formato antigo copiado do Copilot sem ## nem marcadores: lido pelos títulos", () => {
  const l = P.lerPanorama(ANTIGO_SEM_FORMATACAO);
  assert.equal(l.formato, "titulos");
  const e = l.estrutura;
  assert.match(e.situacao, /esperando o acesso/);
  assert.deepEqual(e.marcos, [{ data: "2026-11-10", texto: "Kickoff com o squad de Pagamentos" }, { data: "2026-11-20", texto: "Pipeline configurado" }]);
  assert.deepEqual(e.pendencias, [
    { texto: "Liberar acesso ao ambiente", responsavel: "Bruno", prazo: null },
    { texto: "Enviar a documentação", responsavel: "Eu", prazo: null },
  ]);
  assert.deepEqual(e.riscos, [{ texto: "O squad pode desistir", gravidade: "alta" }, { texto: "atraso na aprovação", gravidade: "media" }]);
  assert.deepEqual(e.proximos, [{ texto: "Agendar a revisão", responsavel: "Eu" }]);
  assert.equal(e.mensagem, "O piloto da Ferramenta X está em andamento.\nFalta o acesso ao ambiente.");
});

teste("o formato antigo com ##, marcadores, negrito, emoji e título com o texto na mesma linha", () => {
  const md = `## 📌 Situação atual
**Saúde:** Pede atenção. O retorno está demorando.

## LINHA DO TEMPO RESUMIDA
- **10/11/2026**: Kickoff

## Pendências e responsáveis
1. Liberar acesso (responsável: Bruno) (prazo: 05/12/2026)

**Mensagem de status:** Tudo andando, falta o acesso.`;
  const e = P.lerPanorama(md).estrutura;
  assert.equal(e.saude, "atencao");
  assert.equal(e.motivo, "O retorno está demorando.");
  assert.deepEqual(e.marcos, [{ data: "2026-11-10", texto: "Kickoff" }]);
  assert.deepEqual(e.pendencias, [{ texto: "Liberar acesso", responsavel: "Bruno", prazo: "2026-12-05" }]);
  assert.equal(e.mensagem, "Tudo andando, falta o acesso.");
});

teste("texto que não tem as partes: guarda como veio, avisando (era assim até a 3.25)", () => {
  const l = P.lerPanorama("A tarefa está andando bem, sem nada de especial.");
  assert.equal(l.ok, true);
  assert.equal(l.formato, "livre");
  assert.equal(l.estrutura, null);
  assert.equal(l.avisos.length, 1);
  assert.equal(P.lerPanorama("Situação: só uma linha com título").formato, "livre", "uma parte só não basta para dizer que é o formato");
});

// ---------- o texto guardado ----------

teste("o Markdown guardado tem tudo e volta igual pelo leitor de títulos", () => {
  const e = P.lerPanorama(RESPOSTA).estrutura;
  const md = P.panoramaEmMarkdown(e);
  assert.match(md, /^\*\*Saúde:\*\* Em risco\. O acesso/);
  for (const t of ["### Situação atual", "### Marcos", "### Pendências", "### Riscos", "### Próximos passos sugeridos", "### Perguntas em aberto", "### Mensagem de status"])
    assert.ok(md.includes(t), t);
  assert.ok(!md.includes("### O que mudou"), "parte vazia não entra");
  assert.deepEqual(P.lerPorTitulos(md), e, "ida e volta");
  assert.ok(!md.includes("—"), "sem travessão");
});

teste("o texto para copiar não tem marcação", () => {
  const e = P.lerPanorama(RESPOSTA).estrutura;
  const t = P.textoDoPanorama(e, { titulo: "Adoção", geradoEm: meioDia(0) });
  assert.match(t, /^Panorama: Adoção \(/);
  assert.ok(!/\*\*|###/.test(t));
  assert.match(t, /\nPendências\n- Liberar acesso ao ambiente \(responsável: Bruno\)/);
});

// ---------- guardar ----------

teste("guardar: o panorama novo leva as partes, o Markdown e a resposta crua; o anterior vai para os anteriores", () => {
  const t0 = tarefa({ panoramaIA: { texto: "panorama velho", geradoEm: meioDia(-10) } });
  const novo = P.panoramaDaResposta(t0, RESPOSTA, meioDia(0));
  assert.equal(novo.estrutura.saude, "risco");
  assert.ok(novo.texto.startsWith("**Saúde:**"));
  assert.ok(novo.bruto.includes("```json"));
  assert.equal(novo.registros, 2);
  const t1 = P.comPanorama(t0, novo);
  assert.equal(t1.panoramaIA, novo);
  assert.deepEqual(t1.panoramasAnteriores.map((p) => p.texto), ["panorama velho"]);
  // texto livre: guarda o texto, sem cópia crua repetida
  const livre = P.panoramaDaResposta(t0, "Só um texto", meioDia(0));
  assert.equal(livre.texto, "Só um texto");
  assert.equal(livre.estrutura, null);
  assert.equal(livre.bruto, undefined);
  // teto dos anteriores
  let t = t0;
  for (let i = 0; i < 15; i++) t = P.comPanorama(t, P.panoramaDaResposta(t, `texto ${i}`, meioDia(-i)));
  assert.equal(t.panoramasAnteriores.length, T.MAX_PANORAMAS_ANTERIORES);
  assert.equal(t.panoramasAnteriores[0].texto, "texto 13");
});

teste("panorama de antes da 3.26 (só texto, no formato antigo) aparece em partes, sem migração", () => {
  const e = P.estruturaDoPanorama({ texto: ANTIGO_SEM_FORMATACAO, geradoEm: meioDia(-5) });
  assert.equal(e.pendencias.length, 2);
  assert.equal(P.estruturaDoPanorama({ texto: "texto qualquer", geradoEm: meioDia(-5) }), null);
  assert.equal(P.estruturaDoPanorama(null), null);
});

teste("do disco: o formato antigo continua valendo e o que é hostil é contido", () => {
  const velho = T.normalizarTarefa({ id: "t9", titulo: "x", panoramaIA: { texto: "## SITUAÇÃO ATUAL\nok", geradoEm: "2026-01-01T10:00:00.000Z" } });
  assert.equal(velho.panoramaIA.texto, "## SITUAÇÃO ATUAL\nok");
  assert.equal(velho.panoramaIA.estrutura, null);
  assert.equal(velho.panoramasAnteriores, undefined, "o campo novo não aparece em quem não tem");
  const hostil = T.normalizarTarefa({
    id: "t9", titulo: "x",
    panoramaIA: { texto: 42, geradoEm: { a: 1 }, estrutura: "isto não é objeto", registroId: "../../etc", registros: -3, extra: "campo de versão futura" },
    panoramasAnteriores: [...Array.from({ length: 30 }, (_, i) => ({ texto: `p${i}`, geradoEm: "" })), "lixo", null],
  });
  assert.equal(hostil.panoramaIA, null, "sem texto e sem partes, não há panorama");
  assert.equal(hostil.panoramasAnteriores.length, T.MAX_PANORAMAS_ANTERIORES);
  const comExtra = T.normalizarPanoramaDaTarefa({ texto: "a", geradoEm: "x", registroId: "../../etc", extra: "fica", estrutura: { situacao: "<script>alert(1)</script>", saude: "constructor", marcos: "não é lista", pendencias: [{ texto: "a\u0000b\u001fc".repeat(300) }] } });
  assert.equal(comExtra.registroId, null);
  assert.equal(comExtra.extra, "fica", "campo desconhecido é preservado");
  assert.equal(comExtra.estrutura.saude, null, "\"constructor\" não escapa pela cadeia de protótipos");
  assert.equal(comExtra.estrutura.situacao, "<script>alert(1)</script>", "é texto: quem desenha é o React, que escapa");
  assert.deepEqual(comExtra.estrutura.marcos, []);
  assert.ok(comExtra.estrutura.pendencias[0].texto.length <= 500);
  assert.equal(P.lerPorTitulos("constructor\nx\n__proto__\ny"), null, "título com nome de protótipo não vira parte");
  assert.equal(T.gravidadeDoTexto("constructor"), null);
  assert.ok(!/[\u0000-\u001f]/.test(comExtra.estrutura.pendencias[0].texto));
});

// ---------- virar passo ----------

teste("virar passo: o primeiro cria a nota do panorama, os outros entram nela; o que já está em aberto não repete", () => {
  const t0 = P.comPanorama(tarefa(), P.panoramaDaResposta(tarefa(), RESPOSTA, meioDia(0)));
  const t1 = P.comPassoDoPanorama(t0, { texto: "Agendar a revisão com o time de Pagamentos", responsavel: "Eu" }, [], meioDia(0), dia(0));
  const nota = t1.registros.find((r) => r.id === t1.panoramaIA.registroId);
  assert.ok(nota, "o registro do panorama foi criado e guardado");
  assert.equal(nota.tipo, "nota");
  assert.match(nota.titulo, /^Próximos passos do panorama de /);
  assert.deepEqual(nota.proximosPassos.map((p) => [p.texto, p.responsavel, p.feito]), [["Agendar a revisão com o time de Pagamentos", "Eu", false]]);
  const t2 = P.comPassoDoPanorama(t1, { texto: "Revisar o contrato", responsavel: "" }, [], meioDia(0), dia(0));
  assert.equal(t2.registros.length, t1.registros.length, "o segundo entra na mesma nota");
  assert.equal(t2.registros.find((r) => r.id === t1.panoramaIA.registroId).proximosPassos.length, 2);
  assert.equal(P.comPassoDoPanorama(t2, { texto: "Revisar o contrato" }, [], meioDia(0), dia(0)), t2, "o mesmo passo de novo devolve a mesma tarefa");
  assert.equal(P.comPassoDoPanorama(t2, { texto: "Liberar o acesso ao ambiente do squad", responsavel: "Bruno" }, [], meioDia(0), dia(0)), t2, "parecido com um passo em aberto também não repete");
  assert.equal(P.registrosDepoisDoPanorama(t2, t2.panoramaIA), 0, "virar passo não deixa o panorama desatualizado");
  // a nota foi removida: o próximo cria outra
  const semNota = { ...t2, registros: t2.registros.filter((r) => r.id !== t2.panoramaIA.registroId) };
  const t3 = P.comPassoDoPanorama(semNota, { texto: "Mandar o resumo para a Ana" }, [], meioDia(0), dia(0));
  assert.notEqual(t3.panoramaIA.registroId, t2.panoramaIA.registroId);
});

teste("o passo correspondente: o mesmo passo, ou um texto que contém o outro (com tamanho mínimo)", () => {
  const t = tarefa();
  assert.equal(P.passoCorrespondente(t, { texto: "Enviar a documentação de integração", responsavel: "Eu" })?.passo.id, "p1");
  assert.equal(P.passoCorrespondente(t, { texto: "Liberar acesso ao ambiente de homologação" })?.passo.id, "p2");
  assert.equal(P.passoCorrespondente(t, { texto: "Enviar" }), undefined, "curto demais para casar por pedaço");
  assert.equal(P.passoCorrespondente(t, { texto: "Agendar a revisão" }), undefined);
});

teste("registros depois do panorama: só os que não são marco, criados depois", () => {
  const t = tarefa({ panoramaIA: { texto: "x", geradoEm: meioDia(-5) } });
  assert.equal(P.registrosDepoisDoPanorama(t, t.panoramaIA), 1);
  assert.equal(P.registrosDepoisDoPanorama(t, null), 0);
});

teste("o marco leva ao registro do dia (o que não é marco primeiro)", () => {
  const t = tarefa();
  assert.equal(P.registroDoDia(t, dia(-3))?.id, "r2");
  assert.equal(P.registroDoDia(t, null), undefined);
  assert.equal(P.registroDoDia(t, "2001-01-01"), undefined);
});

// ---------- o prompt ----------

teste("o prompt leva hoje, o que a tarefa espera, os passos com dono e prazo e pede o JSON", () => {
  const dep = T.normalizarTarefa({ id: "t2", titulo: "Contratar a licença", status: "aguardando" });
  const link = T.normalizarLink({ id: "l1", tipo: "link", titulo: "Chamado 4521", url: "https://exemplo.local/c/4521", tarefaIds: ["t1"], trava: ["t1"], estado: "aberto", estadoEm: meioDia(-3) });
  const t = tarefa({
    prazo: dia(5), dependeDe: ["t2"],
    esperando: { quem: "Bruno", oQue: "o acesso", desde: dia(-4), cobradoEm: dia(-1) },
    checklist: [{ id: "ck1", texto: "Documentar", feito: true }],
  });
  const { prompt, resumidos, omitidos } = P.promptPanorama(t, { id: "c1", nome: "Ferramenta X" }, { tarefas: [t, dep], links: [link], hoje: dia(0) });
  assert.equal(resumidos, 0);
  assert.equal(omitidos, 0);
  assert.match(prompt, new RegExp(`Hoje é ${T.formatarData(dia(0)).replace(/\//g, "\\/")}`));
  assert.match(prompt, /Esperando retorno de Bruno: o acesso/);
  assert.match(prompt, /Depende de \(ainda abertas\): "Contratar a licença"/);
  assert.match(prompt, /Travada por: "Chamado 4521" \(Aberto há 3 dias\)/);
  assert.match(prompt, /O prazo vence em 5 dias/);
  assert.match(prompt, /- Liberar acesso ao ambiente \(responsável: Bruno; prazo: .* \(vencido\); aberto desde/);
  assert.match(prompt, /Checklist da tarefa/);
  assert.match(prompt, /```json\n\{\n  "nexo": "panorama"/);
  assert.match(prompt, /"mudancas": deixe a lista vazia \(não há panorama anterior\)/);
  assert.ok(!prompt.includes("PANORAMA ANTERIOR"));
  assert.ok(!prompt.includes("—"), "sem travessão no texto que o usuário vê");
});

teste("com panorama anterior, o prompt mostra o resumo dele e pede o que mudou", () => {
  const t = P.comPanorama(tarefa(), P.panoramaDaResposta(tarefa(), RESPOSTA, meioDia(-2)));
  const { prompt } = P.promptPanorama(t, undefined, { hoje: dia(0) });
  assert.match(prompt, /=== PANORAMA ANTERIOR \(/);
  assert.match(prompt, /Saúde: Em risco\. O acesso ao ambiente está atrasado\./);
  assert.match(prompt, /compare com o panorama anterior/);
});

teste("o marco de status vai com o nome do status, não com o código", () => {
  const t = tarefa({ registros: [{ id: "m1", tipo: "marco", data: dia(-5), titulo: "Em andamento", criadoEm: meioDia(-5), alteracoes: { status: { de: "a_fazer", para: "em_andamento" } }, proximosPassos: [] }, { id: "m0", tipo: "marco", data: dia(-9), titulo: "Tarefa criada", criadoEm: meioDia(-9), alteracoes: { status: { de: "", para: "a_fazer" } }, proximosPassos: [] }] });
  const { prompt } = P.promptPanorama(t, undefined, { hoje: dia(0) });
  assert.match(prompt, /Status: A fazer -> Em andamento/);
  assert.match(prompt, /\n  Status: A fazer\n/);
  assert.ok(!/a_fazer|em_andamento/.test(prompt), "sem o código interno do status");
});

teste("linha do tempo longa: os mais antigos são resumidos e, se ainda não couber, ficam de fora", () => {
  const registros = Array.from({ length: 80 }, (_, i) => ({ id: `rr${i}`, tipo: "reuniao", data: dia(-200 + i), titulo: `Reunião ${i}`, anotacoes: "x".repeat(1500), criadoEm: meioDia(-200 + i), proximosPassos: [] }));
  const { prompt, resumidos, omitidos } = P.promptPanorama(tarefa({ registros }), undefined, { hoje: dia(0) });
  assert.ok(resumidos > 0, "resumiu");
  assert.ok(omitidos > 0, "deixou de fora");
  assert.match(prompt, /registros mais antigos ficaram de fora para caber/);
  assert.ok(prompt.includes("Reunião 79"), "o mais recente vai sempre");
  const linhaDoTempo = prompt.slice(prompt.indexOf("=== LINHA DO TEMPO"), prompt.indexOf("=== PASSOS EM ABERTO"));
  assert.ok(linhaDoTempo.length < P.ORCAMENTO_DA_LINHA_DO_TEMPO + 600, `linha do tempo com ${linhaDoTempo.length} caracteres`);
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
