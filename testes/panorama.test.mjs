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
const Pa = await import("../lib/passos.ts");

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
  assert.match(prompt, /\[P2\] Liberar acesso ao ambiente \(responsável: Bruno; prazo: .* \(vencido\); aberto desde/);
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


// ---------- códigos dos passos e "o que falta" (3.34) ----------

const jsonDoPanorama = (x) => "```json\n" + JSON.stringify({ nexo: "panorama", saude: "atencao", motivo: "", situacao: "Segue.", marcos: [], riscos: [], perguntas: [], mudancas: [], mensagem: "", pendencias: [], proximos_passos: [], ...x }) + "\n```";

teste("códigos: cada passo em aberto vai no prompt com o seu código, e a conferência muda quando os passos mudam", () => {
  const t = tarefa();
  const apelidos = P.apelidosDosPassos(t);
  assert.deepEqual(apelidos.map((x) => [x.apelido, x.passo.id]), [["P1", "p1"], ["P2", "p2"]]);
  const { prompt } = P.promptPanorama(t, undefined, { hoje: dia(0) });
  assert.match(prompt, /\[P1\] Enviar a documentação de integração/);
  assert.ok(prompt.includes(`"ref": "${P.refDosPassos(t)}"`), "o prompt leva a conferência dos passos");
  assert.match(prompt, /"passo": "P1"/);
  assert.match(prompt, /Nunca repita nem reescreva um passo em aberto/);
  assert.equal(P.refDosPassos(t), P.refDosPassos(tarefa()), "a mesma lista dá a mesma conferência");
  const semUm = tarefa({ registros: [{ id: "r1", tipo: "reuniao", data: dia(-20), titulo: "Kickoff", criadoEm: meioDia(-20), proximosPassos: [{ id: "p2", texto: "Liberar acesso ao ambiente", feito: false }] }] });
  assert.notEqual(P.refDosPassos(semUm), P.refDosPassos(t));
  assert.match(P.refDosPassos(t), /^[a-z0-9]{1,16}$/);
});

teste("códigos: o que o Copilot escreve de vários jeitos vira o mesmo código, e lixo não vira nada", () => {
  for (const v of ["P2", "p2", "[P2]", " [ p 2 ] ", "2", 2]) assert.equal(T.apelidoDePasso(v), "P2", String(v));
  for (const v of ["", "P", "P0x", "passo 2", "P1234", null, {}, "P2; rm -rf", "../P2"]) assert.equal(T.apelidoDePasso(v), undefined, String(v));
});

teste("ligar: a resposta com o código liga o item ao passo mesmo com o texto reescrito", () => {
  const t = tarefa();
  const r = P.lerPanorama(jsonDoPanorama({ ref: P.refDosPassos(t), pendencias: [
    { passo: "P2", tipo: "passo", texto: "Destravar a liberação do ambiente com a plataforma", responsavel: "Bruno", prazo: "" },
    { passo: "", tipo: "retorno", texto: "Resposta do jurídico sobre o contrato", responsavel: "Ana", prazo: "" },
  ], proximos_passos: [{ passo: "P1", texto: "Mandar a documentação ainda hoje", responsavel: "Eu" }] }), t);
  assert.ok(r.estrutura, r.erro);
  assert.deepEqual(r.estrutura.pendencias[0].passo, { registroId: "r1", passoId: "p2" });
  assert.equal(r.estrutura.pendencias[0].apelido, undefined, "o código não é guardado");
  assert.equal(r.estrutura.ref, undefined, "a conferência não é guardada");
  assert.equal(r.estrutura.pendencias[1].passo, undefined);
  assert.equal(r.estrutura.pendencias[1].tipo, "retorno");
  assert.deepEqual(r.estrutura.proximos[0].passo, { registroId: "r1", passoId: "p1" }, "sugestão que repete um passo também é ligada");
  assert.deepEqual(r.avisos.filter((a) => /código/.test(a)), []);
});

teste("ligar: se os passos mudaram depois de copiar o prompt, os códigos não valem e o app avisa", () => {
  const t = tarefa();
  const r = P.lerPanorama(jsonDoPanorama({ ref: "nzzzzzz", pendencias: [{ passo: "P1", tipo: "passo", texto: "Um texto que não parece com nenhum passo", responsavel: "", prazo: "" }] }), t);
  assert.equal(r.estrutura.pendencias[0].passo, undefined);
  assert.equal(r.estrutura.pendencias[0].tipo, undefined, "sem a ligação, o tipo passo não é guardado");
  assert.ok(r.avisos.some((a) => /mudaram depois que este prompt foi copiado/.test(a)));
});

teste("ligar: código que não existe fica sem ligação, com aviso; sem conferência (resposta antiga) os códigos valem", () => {
  const t = tarefa();
  const r = P.lerPanorama(jsonDoPanorama({ pendencias: [{ passo: "P9", texto: "Algo", responsavel: "", prazo: "" }, { passo: "P1", texto: "Outra coisa", responsavel: "", prazo: "" }] }), t);
  assert.equal(r.estrutura.pendencias[0].passo, undefined);
  assert.deepEqual(r.estrutura.pendencias[1].passo, { registroId: "r1", passoId: "p1" });
  assert.ok(r.avisos.some((a) => /P9/.test(a) && /não existe/.test(a)));
});

teste("ligar: sem a tarefa, a leitura não liga nada e não quebra; o guardado descarta ligação torta", () => {
  const r = P.lerPanorama(jsonDoPanorama({ pendencias: [{ passo: "P1", texto: "Algo", responsavel: "", prazo: "" }] }));
  assert.ok(r.estrutura);
  const e = T.normalizarEstruturaDoPanorama({ situacao: "x", pendencias: [
    { texto: "a", passo: { registroId: "../x", passoId: "p1" } },
    { texto: "b", passo: { registroId: "r1", passoId: "p1" }, tipo: "passo" },
    { texto: "c", passo: "r1", tipo: "inventado" },
  ] });
  assert.equal(e.pendencias[0].passo, undefined, "id que não é id não vira ligação");
  assert.deepEqual(e.pendencias[1].passo, { registroId: "r1", passoId: "p1" });
  assert.equal(e.pendencias[2].passo, undefined);
  assert.equal(e.pendencias[2].tipo, undefined, "tipo fora da lista some");
});

teste("o que falta: passo ligado aparece como passo, espera fica rotulada, o resto pode virar passo e ninguém repete", () => {
  const t = tarefa();
  const e = T.normalizarEstruturaDoPanorama({ situacao: "x", pendencias: [
    { texto: "Destravar o ambiente", passo: { registroId: "r1", passoId: "p2" }, tipo: "passo" },
    { texto: "Liberar acesso ao ambiente", responsavel: "Bruno" },            // o mesmo passo, agora pelo texto
    { texto: "Retorno do jurídico", responsavel: "Ana", tipo: "retorno" },
    { texto: "A tarefa de rede terminar", tipo: "dependencia" },
    { texto: "Definir quem aprova a mudança" },
    { texto: "Algo que a IA chamou de passo sem código", tipo: "passo" },
  ] });
  const f = P.oQueFalta(t, e);
  assert.deepEqual(f.passos.map((x) => x.destino.passo.id), ["p2"], "o mesmo passo citado duas vezes aparece uma");
  assert.deepEqual(f.esperas.map((x) => x.tipo), ["retorno", "dependencia"]);
  assert.deepEqual(f.semPasso.map((x) => x.item.texto), ["Definir quem aprova a mudança", "Algo que a IA chamou de passo sem código"]);
  assert.deepEqual(f.naoCitados.map((x) => x.passo.id), ["p1"], "o passo em aberto que o panorama não citou");
  assert.equal(P.quantoFalta(f), 5);
});

teste("o que falta: o passo ligado acompanha a vida dele (feito, descartado, juntado com outro)", () => {
  const e = T.normalizarEstruturaDoPanorama({ situacao: "x", pendencias: [{ texto: "Texto que não casa com nada", passo: { registroId: "r1", passoId: "p2" }, tipo: "passo" }] });
  const feito = Pa.comPassoEditado(tarefa(), "r1", "p2", {});
  assert.equal(P.passoDaRef(feito, e.pendencias[0].passo).estado, "aberto");
  const comFeito = { ...tarefa(), registros: tarefa().registros.map((r) => ({ ...r, proximosPassos: r.proximosPassos.map((p) => (p.id === "p2" ? { ...p, feito: true } : p)) })) };
  assert.equal(P.oQueFalta(comFeito, e).passos[0].destino.estado, "feito");
  assert.equal(P.quantoFalta(P.oQueFalta(comFeito, e)), 0, "feito não conta como falta");
  const descartado = Pa.comPassoDescartado(tarefa(), "r1", "p2");
  assert.equal(P.oQueFalta(descartado, e).passos[0].destino.estado, "descartado");
  const repetida = tarefa({ registros: [
    { id: "r1", tipo: "reuniao", data: dia(-20), titulo: "Kickoff", criadoEm: meioDia(-20), proximosPassos: [{ id: "p2", texto: "Liberar acesso ao ambiente", feito: false }] },
    { id: "r9", tipo: "nota", data: dia(-1), titulo: "Nota", criadoEm: meioDia(-1), proximosPassos: [{ id: "p9", texto: "Liberar acesso ao ambiente", feito: false }] },
  ] });
  const juntada = Pa.comPassoJuntado(repetida, { registroId: "r9", passoId: "p9" }, { registroId: "r1", passoId: "p2" });
  assert.equal(P.passoDaRef(juntada, { registroId: "r1", passoId: "p2" }).passo.id, "p9", "segue para o passo que ficou");
  assert.equal(P.passoDaRef(tarefa(), { registroId: "r1", passoId: "sumiu" }), null);
  assert.equal(P.passoDaRef(tarefa(), undefined), null);
});

teste("sugestões: a que já é passo aparece ligada; virar passo grava a ligação no panorama e não repete", () => {
  const t0 = P.comPanorama(tarefa(), P.panoramaDaResposta(tarefa(), jsonDoPanorama({
    pendencias: [{ passo: "", tipo: "outro", texto: "Definir quem aprova a mudança", responsavel: "", prazo: "" }],
    proximos_passos: [{ texto: "Liberar acesso ao ambiente de homologação", responsavel: "Bruno" }, { texto: "Marcar a revisão com o squad", responsavel: "Eu" }],
  }), meioDia(0)));
  const e0 = P.estruturaDoPanorama(t0.panoramaIA);
  const s0 = P.sugestoesNaTela(t0, e0);
  assert.equal(s0[0].destino?.passo.id, "p2", "pelo texto, já é o passo em aberto");
  assert.equal(s0[1].destino, null);
  const t1 = P.comPassoDoPanorama(t0, e0.proximos[1], [], meioDia(0), dia(0));
  const e1 = P.estruturaDoPanorama(t1.panoramaIA);
  assert.ok(e1.proximos[1].passo, "a sugestão guarda o passo que criou");
  assert.equal(P.sugestoesNaTela(t1, e1)[1].destino.estado, "aberto");
  assert.equal(P.comPassoDoPanorama(t1, e1.proximos[1], [], meioDia(0), dia(0)), t1, "de novo, nada muda");
  const t2 = P.comPassoDoPanorama(t1, e1.pendencias[0], [], meioDia(0), dia(0));
  const f2 = P.oQueFalta(t2, P.estruturaDoPanorama(t2.panoramaIA));
  assert.equal(f2.semPasso.length, 0);
  assert.equal(f2.passos.length, 1, "o que faltava e virou passo passa a aparecer como passo");
  assert.match(t2.panoramaIA.texto, /Definir quem aprova a mudança/, "o texto guardado continua completo");
});

teste("o Markdown e os títulos do que sai do app não mudaram com os campos novos", () => {
  const e = T.normalizarEstruturaDoPanorama({ situacao: "Segue.", pendencias: [{ texto: "Liberar o ambiente", responsavel: "Bruno", tipo: "passo", passo: { registroId: "r1", passoId: "p2" } }], proximos: [{ texto: "Marcar a revisão", responsavel: "Eu" }] });
  const md = P.panoramaEmMarkdown(e);
  assert.match(md, /### Pendências\n\n- Liberar o ambiente \(responsável: Bruno\)/);
  assert.match(md, /### Próximos passos sugeridos\n\n- Marcar a revisão/);
  assert.ok(!/registroId|passoId|"tipo"/.test(md), "a ligação não vaza para o texto");
});

console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas ? 1 : 0);
