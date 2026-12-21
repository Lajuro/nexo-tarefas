// Testes do "Revisar a semana" com o Copilot (3.38, lib/revisao-semana.ts): o prompt, a leitura da resposta colada
// (inclusive torta e com cara de ataque), a sugestão que vira passo e a revisão guardada no navegador.
// Uso: node testes/revisao-semana.test.mjs   (Node 22.18+ importa .ts direto)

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

const R = await import("../lib/revisao-semana.ts");
const D = await import("../lib/dia.ts");
const T = await import("../lib/tipos.ts");
const J = await import("../lib/jornada.ts");
const Le = await import("../lib/lembretes.ts");
const P = await import("../lib/passos.ts");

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

/** Andou na semana: dois registros e um passo concluído. */
const ferramenta = (x = {}) => T.normalizarTarefa({
  id: "t1", titulo: "Adoção da Ferramenta X pelo squad de Pagamentos", status: "em_andamento", prioridade: 7, criadaEm: meioDia(-30), atualizadaEm: meioDia(-1),
  registros: [
    { id: "r1", tipo: "reuniao", data: dia(-3), titulo: "Ponto de controle", resumoIA: "Piloto aprovado para duas aplicações.", decisoes: "Começar pelo serviço de cadastro", criadoEm: meioDia(-3),
      proximosPassos: [{ id: "p1", texto: "Enviar a documentação de integração", feito: true, feitoEm: meioDia(-2) }, { id: "p2", texto: "Liberar acesso ao ambiente", feito: false, responsavel: "Bruno" }] },
    { id: "r2", tipo: "atividade", data: dia(-1), titulo: "Documentação enviada", criadoEm: meioDia(-1), proximosPassos: [] },
  ],
  ...x,
});
/** Sem movimento há 12 dias. */
const relatorio = (x = {}) => T.normalizarTarefa({
  id: "t2", titulo: "Relatório mensal de vulnerabilidades", status: "a_fazer", prioridade: 5, criadaEm: meioDia(-20), atualizadaEm: meioDia(-12),
  registros: [{ id: "r9", tipo: "nota", data: dia(-12), titulo: "Pedido do gestor", criadoEm: meioDia(-12), proximosPassos: [{ id: "p9", texto: "Levantar os números do mês", feito: false }] }],
  ...x,
});
/** Aguardando há 8 dias. */
const acesso = (x = {}) => T.normalizarTarefa({
  id: "t3", titulo: "Acesso ao painel de métricas", status: "aguardando", prioridade: 4, criadaEm: meioDia(-25), atualizadaEm: meioDia(-8),
  esperas: [{ id: "es1", quem: "Carla", oQue: "liberar o acesso", desde: dia(-8) }],
  registros: [{ id: "r5", tipo: "atividade", data: dia(-8), titulo: "Pedi o acesso", criadoEm: meioDia(-8), proximosPassos: [] }],
  ...x,
});
/** Concluída há dois dias. */
const politica = () => T.normalizarTarefa({
  id: "t4", titulo: "Revisar a política de exceções", status: "concluida", prioridade: 6, criadaEm: meioDia(-15), atualizadaEm: meioDia(-2), concluidaEm: meioDia(-2),
  registros: [{ id: "r7", tipo: "marco", data: dia(-2), titulo: "Concluída", alteracoes: { status: { de: "em_andamento", para: "concluida" } }, criadoEm: meioDia(-2), proximosPassos: [] }],
});
const TAREFAS = () => [ferramenta(), relatorio(), acesso(), politica()];
const entrada = (x = {}) => {
  const tarefas = x.tarefas ?? TAREFAS();
  return { tarefas, categorias: [], jornada: J.lerJornada({ rev: 0, items: [] }), emDia: D.emDia(tarefas, Le.gerarLembretes(tarefas), HOJE), hoje: HOJE, ...x };
};
const cod = (base, id) => base.tarefas.find((x) => x.tarefa.id === id).apelido;
const resposta = (base, x = {}) => json({
  nexo: "revisao", ref: base.ref,
  resumo: "Semana boa na Ferramenta X; o relatório ficou para trás.",
  andou: [{ tarefa: cod(base, "t1"), o_que: "O piloto foi aprovado e a documentação saiu." }, { tarefa: cod(base, "t4"), o_que: "A política foi concluída." }],
  emperrou: [
    { tarefa: cod(base, "t3"), por_que: "Aguardando a Carla há 8 dias.", sugestao: "Cobrar a Carla pelo acesso na segunda cedo" },
    { tarefa: cod(base, "t2"), por_que: "Sem movimento há 12 dias.", sugestao: "Levantar os números do mês" },
  ],
  mudar: [{ o_que: "Fechar o dia todos os dias", por_que: "Só dois dias foram fechados." }],
  sobre_o_combinado: "",
  ...x,
});

teste("período: os últimos sete dias, contando hoje", () => {
  assert.deepEqual(R.periodoDaRevisao("2026-12-14"), { de: "2026-12-08", ate: "2026-12-14" });
});

teste("prompt: leva só fatos dos dados (concluído, movimento, travado, parado, ritmo) e as tarefas com código", () => {
  const { prompt, base } = R.promptRevisao(entrada());
  assert.equal(base.tarefas.length, 4, "as abertas e a concluída no período");
  assert.ok(prompt.includes(`[${cod(base, "t4")}] Revisar a política de exceções`), "a concluída aparece com código");
  assert.match(prompt, /=== O QUE TEVE MOVIMENTO ===\n\[T\d\] Adoção da Ferramenta X[^\n]*2 registros, 1 passo concluído/);
  assert.match(prompt, /=== O QUE ESTÁ TRAVADO AGORA ===\n\[T\d\] Acesso ao painel de métricas: aguardando Carla/);
  assert.match(prompt, /=== ABERTAS SEM MOVIMENTO NO PERÍODO ===\n\[T\d\] Relatório mensal[^\n]*sem atividade há 12 dias/);
  assert.ok(prompt.includes("Começar pelo serviço de cadastro"), "as decisões do período");
  assert.ok(prompt.includes("=== MEU RITMO ==="));
  assert.ok(prompt.includes(`"ref": "${base.ref}"`));
  assert.ok(!prompt.includes("COMBINEI MUDAR"), "sem revisão anterior, a seção não existe");
  assert.ok(!prompt.includes("TINHA PLANEJADO"), "sem plano da semana, a seção não existe");
  assert.ok(!prompt.includes("—"));
  assert.ok(prompt.length < 10000, `prompt com ${prompt.length} caracteres`);
});

teste("prompt: o ritmo conta os dias planejados e fechados do período, e a revisão passada e o plano entram quando existem", () => {
  const C = (d) => `${d}T12:00:00.000Z`;
  const { de } = R.periodoDaRevisao(HOJE);
  const jornada = J.lerJornada({ rev: 1, items: [
    { id: "config", tipo: "config", diasDeTrabalho: [0, 1, 2, 3, 4, 5, 6] },
    { id: dia(-1), data: dia(-1), planejouEm: C(dia(-1)), fechouEm: C(dia(-1)) }, { id: dia(-2), data: dia(-2), planejouEm: C(dia(-2)) },
  ] });
  const anterior = { v: 1, de: dia(-13), ate: dia(-7), feitaEm: C(dia(-7)), resumo: "x", andou: [], emperrou: [], mudar: [{ oQue: "Cobrar retorno em até três dias", porQue: "" }], sobreOCombinado: "" };
  const plano = { v: 1, feitoEm: "", dias: [dia(-3), dia(-1)], resumo: "", riscos: [], depois: [], itens: [
    { tarefaId: "t1", data: dia(-1), oQue: "Mandar a documentação", porQue: "" }, { tarefaId: "t2", data: dia(-3), oQue: "Levantar os números", porQue: "" }, { tarefaId: "t2", data: dia(-20), oQue: "fora do período", porQue: "" },
  ] };
  const { prompt, base } = R.promptRevisao(entrada({ jornada, anterior, plano }));
  assert.equal(base.de, de);
  assert.match(prompt, /Dos 7 dias de trabalho do período, comecei o dia planejando em 2 e fechei o dia em 1\./);
  assert.match(prompt, /=== O QUE EU COMBINEI MUDAR NA REVISÃO PASSADA \([^)]+\) ===\n- Cobrar retorno em até três dias/);
  assert.match(prompt, /Adoção da Ferramenta X[^\n]*Mandar a documentação → teve registro nesse dia/);
  assert.match(prompt, /Relatório mensal[^\n]*Levantar os números → sem registro nesse dia/);
  assert.ok(!prompt.includes("fora do período"));
});

teste("prompt: com tarefa demais, ficam as que se mexeram e as mais urgentes, e a conta do que ficou de fora aparece", () => {
  const muitas = Array.from({ length: 45 }, (_, i) => relatorio({ id: `x${i}`, titulo: `Tarefa parada ${i}`, criadaEm: meioDia(-40 + i * 0.1) }));
  const { prompt, base } = R.promptRevisao(entrada({ tarefas: [...muitas, ferramenta(), politica()] }));
  assert.equal(base.tarefas.length, R.MAX_TAREFAS_NA_REVISAO);
  assert.equal(base.omitidas, 17);
  assert.ok(base.tarefas.some((x) => x.tarefa.id === "t1") && base.tarefas.some((x) => x.tarefa.id === "t4"), "o que se mexeu nunca fica de fora");
  assert.ok(prompt.includes("outras 17 ficaram de fora para caber"));
  assert.deepEqual(base.tarefas.map((x) => x.apelido), base.tarefas.map((_, i) => `T${i + 1}`), "os códigos são contínuos");
});

teste("leitura: as três listas ligadas às tarefas pelo código, com conversa em volta do JSON", () => {
  const { prompt, base } = R.promptRevisao(entrada());
  const l = R.lerRevisao(resposta(base), base, prompt);
  assert.ok(l.ok, l.erro);
  assert.deepEqual(l.andou.map((a) => a.tarefaId), ["t1", "t4"]);
  assert.deepEqual(l.emperrou.map((e) => [e.tarefaId, e.sugestao]), [["t3", "Cobrar a Carla pelo acesso na segunda cedo"], ["t2", "Levantar os números do mês"]]);
  assert.deepEqual(l.mudar, [{ oQue: "Fechar o dia todos os dias", porQue: "Só dois dias foram fechados." }]);
  assert.equal(l.sobreOCombinado, "");
  assert.deepEqual(l.avisos, []);
});

teste("leitura: recusa o prompt colado de volta, JSON cortado, a resposta de outro pedido e a de outro período", () => {
  const { prompt, base } = R.promptRevisao(entrada());
  assert.match(R.lerRevisao(prompt, base, prompt).erro, /Isto é o prompt/);
  assert.match(R.lerRevisao(resposta(base).slice(0, 180), base, prompt).erro, /cortado|incompleto/);
  assert.match(R.lerRevisao(json({ nexo: "semana", dias: [] }), base, prompt).erro, /outro pedido \(planejar a semana\)/);
  assert.match(R.lerRevisao(json({ nexo: "fechar", atualizacoes: [] }), base, prompt).erro, /outro pedido \(fechar o dia\)/);
  assert.match(R.lerRevisao(resposta(base, { ref: "n123" }), base, prompt).erro, /outro período ou outra lista/);
  assert.match(R.lerRevisao(json({ nexo: "revisao", ref: base.ref }), base, prompt).erro, /não trouxe nada/);
  assert.match(R.lerRevisao("", base, prompt).erro, /Cole a resposta/);
});

teste("leitura: resposta torta ou com cara de ataque não passa de texto; tetos e tarefas inventadas", () => {
  const { prompt, base } = R.promptRevisao(entrada());
  const l = R.lerRevisao(json({
    nexo: "revisao",
    resumo: ["<script>alert(1)</script>", "segunda linha"],
    andou: [
      { tarefa: "T99", o_que: "tarefa que não existe" }, { tarefa: "../../etc/passwd", o_que: "caminho" }, { tarefa: cod(base, "t1"), o_que: "x".repeat(900) },
      { tarefa: cod(base, "t1"), o_que: "repetida" }, { tarefa: cod(base, "t2"), o_que: "Nenhum" }, "texto solto", 7, null,
    ],
    emperrou: [{ tarefa: `[${cod(base, "t3").toLowerCase()}]`, por_que: { a: 1 }, sugestao: "nenhuma" }, ...Array.from({ length: 20 }, () => ({ tarefa: cod(base, "t2"), por_que: "repetida" }))],
    mudar: Array.from({ length: 12 }, (_, i) => ({ o_que: `Mudança ${i}`, por_que: 5 })),
    sobre_o_combinado: "Nenhum",
    id: "x", status: "concluida", prazo: "2020-01-01", __proto__: { poluido: true },
  }), base, prompt);
  assert.ok(l.ok, l.erro);
  assert.equal(l.resumo, "<script>alert(1)</script>\nsegunda linha", "marcação continua sendo só texto");
  assert.equal(l.andou.length, 1);
  assert.equal(l.andou[0].oQue.length, 300, "texto com teto");
  assert.deepEqual(l.emperrou.map((e) => [e.tarefaId, e.porQue, e.sugestao]), [["t3", "", ""], ["t2", "repetida", ""]], "código entre colchetes e em minúscula vale; \"nenhuma\" não é sugestão");
  assert.equal(l.mudar.length, R.MAX_MUDAR);
  assert.equal(l.mudar[0].porQue, "5");
  assert.equal(l.sobreOCombinado, "");
  assert.ok(l.avisos.some((a) => /sem a conferência/.test(a)));
  assert.ok(l.avisos.some((a) => /3 itens citavam tarefas que não estão na lista/.test(a)));
  assert.equal({}.poluido, undefined);
  assert.equal(Object.keys(l).includes("status"), false, "a leitura não tem campo de status, prazo nem prioridade");
});

teste("sugestão vira passo: só em tarefa aberta, sem repetir passo que já está em aberto, e nada além do passo muda", () => {
  const tarefas = TAREFAS();
  const { prompt, base } = R.promptRevisao(entrada({ tarefas }));
  const l = R.lerRevisao(resposta(base, { emperrou: [
    { tarefa: cod(base, "t3"), por_que: "Aguardando.", sugestao: "Cobrar a Carla pelo acesso na segunda cedo" },
    { tarefa: cod(base, "t2"), por_que: "Parada.", sugestao: "Levantar os números do mês" },
    { tarefa: cod(base, "t4"), por_que: "Já fechou.", sugestao: "Arquivar o material" },
    { tarefa: cod(base, "t1"), por_que: "Sem sugestão.", sugestao: "" },
  ] }), base, prompt);
  assert.ok(l.ok, l.erro);
  const podem = R.sugestoesQueViramPasso(l, tarefas);
  assert.deepEqual([...podem], ["e:t3"], "t2 já tem esse passo em aberto, t4 está concluída e t1 veio sem sugestão");
  const antes = acesso();
  const depois = R.comSugestaoDaRevisao(antes, l.emperrou[0], [], HOJE);
  const novos = T.passosAbertos(depois).map((x) => x.passo.texto);
  assert.deepEqual(novos, ["Cobrar a Carla pelo acesso na segunda cedo"]);
  assert.equal(depois.status, antes.status);
  assert.equal(depois.prazo, antes.prazo);
  assert.equal(depois.prioridade, antes.prioridade);
  assert.equal(depois.registros.length, antes.registros.length + 1, "o passo solto entra na nota do dia");
  assert.equal(R.comSugestaoDaRevisao(depois, l.emperrou[0], [], HOJE), depois, "aplicar de novo não repete o passo");
  const rel = relatorio();
  assert.equal(R.comSugestaoDaRevisao(rel, l.emperrou[1], [], HOJE), rel);
  const fechada = politica();
  assert.equal(R.comSugestaoDaRevisao(fechada, l.emperrou[2], [], HOJE), fechada);
  assert.equal(P.passosRepetidos(depois).length, 0);
});

teste("revisão guardada: o que vem do navegador é conferido; forma torta vira sem revisão", () => {
  const { prompt, base } = R.promptRevisao(entrada());
  const l = R.lerRevisao(resposta(base), base, prompt);
  const g = R.revisaoAplicada(l, base, "2026-12-14T20:00:00.000Z");
  assert.deepEqual(R.normalizarRevisaoDaSemana(JSON.parse(JSON.stringify(g))), g, "ida e volta pelo navegador não muda nada");
  for (const torto of [null, 5, "x", [], { v: 2 }, { v: 1, de: "ontem", ate: "hoje" }, { v: 1, de: "2026-12-14", ate: "2026-12-08", resumo: "x" }, { v: 1, de: "2026-12-08", ate: "2026-12-14" }])
    assert.equal(R.normalizarRevisaoDaSemana(torto), null, JSON.stringify(torto));
  const n = R.normalizarRevisaoDaSemana({
    v: 1, de: "2026-12-08", ate: "2026-12-14", feitaEm: "<script>".repeat(20), resumo: 7,
    andou: [{ tarefaId: "../x", oQue: "a" }, { tarefaId: "t1", oQue: "" }, { tarefaId: "t1", oQue: "ok" }, "x"],
    emperrou: [{ tarefaId: "__proto__", porQue: ["a"], sugestao: {} }, { tarefaId: "t2", porQue: "p".repeat(900) }],
    mudar: Array.from({ length: 30 }, () => ({ oQue: "m" })), sobreOCombinado: ["a", "b"],
  });
  assert.equal(n.feitaEm.length, 40);
  assert.equal(n.resumo, "");
  assert.deepEqual(n.andou, [{ tarefaId: "t1", oQue: "ok" }]);
  assert.equal(n.emperrou.length, 2, "__proto__ é um id no formato do app: fica, mas só como texto de procura");
  assert.equal(n.emperrou[1].porQue.length, 300);
  assert.equal(n.mudar.length, R.MAX_MUDAR);
  assert.equal(n.sobreOCombinado, "a\nb");
});

teste("revisão guardada: vale por três semanas, e o texto para copiar e para a página sai só do que foi guardado", () => {
  const { prompt, base } = R.promptRevisao(entrada());
  const g = R.revisaoAplicada(R.lerRevisao(resposta(base, { sobre_o_combinado: "O retorno em três dias foi cumprido." }), base, prompt), base);
  assert.equal(R.revisaoVale(g, HOJE), true);
  assert.equal(R.diasDesdeARevisao(g, HOJE), 0);
  assert.equal(R.diasDesdeARevisao(g, dia(6)), 6);
  assert.equal(R.revisaoVale(g, dia(22)), false);
  assert.equal(R.diasDesdeARevisao(g, dia(22)), null);
  assert.equal(R.revisaoVale(g, dia(-1)), false, "revisão de um dia que ainda não chegou (relógio de outro PC) não vale");
  assert.equal(R.revisaoVale(null, HOJE), false);
  const texto = R.textoDaRevisao(g, [ferramenta(), acesso()]);
  assert.match(texto, /^Semana boa na Ferramenta X/);
  assert.ok(texto.includes("## O que andou\n- Adoção da Ferramenta X pelo squad de Pagamentos: O piloto foi aprovado e a documentação saiu.\n- (tarefa que não existe mais): A política foi concluída."));
  assert.ok(texto.includes("- Acesso ao painel de métricas: Aguardando a Carla há 8 dias. Para destravar: Cobrar a Carla pelo acesso na segunda cedo"));
  assert.ok(texto.includes("## O que mudar\n- Fechar o dia todos os dias (Só dois dias foram fechados.)"));
  assert.ok(texto.includes("## Sobre o que eu tinha combinado\nO retorno em três dias foi cumprido."));
  assert.match(R.tituloDaRevisao({ de: "2026-12-08", ate: "2026-12-14" }), /^Revisão da semana de 08\/12 a 14\/12\/26$/);
});

teste("revisão como página: uma por semana dentro de \"Revisões da semana\", e revisar de novo atualiza a mesma", () => {
  const { prompt, base } = R.promptRevisao(entrada());
  const g = R.revisaoAplicada(R.lerRevisao(resposta(base), base, prompt), base);
  const tarefas = [ferramenta({ titulo: "Adoção [da] Ferramenta X" }), acesso()];
  const outra = T.normalizarPagina({ id: "pgx", titulo: "Guia de integração", texto: "x" });
  const a = R.paginasComARevisao([outra], g, tarefas, { mae: "pgmae", pagina: "pg1" }, "2026-12-14T20:00:00.000Z");
  assert.equal(a.paginaId, "pg1");
  assert.deepEqual(a.items.map((p) => [p.id, p.titulo, p.paiId]), [["pg1", R.tituloDaRevisao(g), "pgmae"], ["pgmae", "Revisões da semana", null], ["pgx", "Guia de integração", null]]);
  const pagina = a.items[0];
  assert.ok(pagina.texto.includes("- [Adoção da Ferramenta X](nexo:tarefa/t1): O piloto foi aprovado"), "cada tarefa vira link interno, sem colchete solto no rótulo");
  assert.ok(pagina.texto.includes("- (tarefa que não existe mais): A política foi concluída."));
  assert.deepEqual(pagina.tarefaIds, [], "a página não entra em Links e documentos de cada tarefa");
  // de novo, com outro resumo: a mesma página, sem outra mãe
  const b = R.paginasComARevisao(a.items, { ...g, resumo: "Resumo refeito." }, tarefas, { mae: "pgmae2", pagina: "pg2" }, "2026-12-14T21:00:00.000Z");
  assert.equal(b.paginaId, "pg1");
  assert.equal(b.items.length, 3);
  assert.match(b.items[0].texto, /^Resumo refeito\./);
  assert.equal(b.items[0].criadaEm, "2026-12-14T20:00:00.000Z");
  assert.equal(b.items[0].atualizadaEm, "2026-12-14T21:00:00.000Z");
  // outra semana: página nova na mesma mãe; mãe arquivada ou que virou filha não serve
  // (o período é relativo a hoje: com datas fixas, o teste falhava no dia em que elas eram a semana de verdade, 21/12/2026)
  const c = R.paginasComARevisao(b.items, { ...g, de: dia(-27), ate: dia(-21) }, tarefas, { mae: "pgmae3", pagina: "pg3" });
  assert.deepEqual(c.items.slice(0, 2).map((p) => [p.id, p.paiId]), [["pg3", "pgmae"], ["pg1", "pgmae"]]);
  const arquivada = b.items.map((p) => (p.id === "pgmae" ? { ...p, arquivadaEm: "2026-12-15T10:00:00.000Z" } : p));
  const d = R.paginasComARevisao(arquivada, g, tarefas, { mae: "pgmae4", pagina: "pg4" });
  assert.equal(d.paginaId, "pg4");
  assert.equal(d.items.find((p) => p.id === "pg4").paiId, "pgmae4");
  // a página guardada volta do navegador só com id no formato do app
  assert.equal(R.normalizarRevisaoDaSemana({ ...g, paginaId: "pg1" }).paginaId, "pg1");
  assert.equal("paginaId" in R.normalizarRevisaoDaSemana({ ...g, paginaId: "../../x" }), false);
});

console.log(`\n${total - falhas} de ${total} passaram`);
process.exit(falhas ? 1 : 0);
