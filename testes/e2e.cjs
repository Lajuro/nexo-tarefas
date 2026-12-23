// Teste ponta a ponta da interface (Playwright para Node + Chromium/Chrome).
//
// Pré-requisito: o pacote "playwright" acessível pelo Node (global ou NODE_PATH)
// e um navegador: o Chromium do Playwright (npx playwright install chromium) ou
// o Google Chrome instalado (usado sozinho se o Chromium não existir) ou, sem os dois, o Microsoft Edge.
//
// Rode SEMPRE com uma pasta de dados VAZIA e descartável (nunca os dados reais):
//   npm run build
//   HOME=/tmp/nexo-home NEXO_DATA_DIR=/tmp/nexo-dados npx next start -p 3311 -H 127.0.0.1
//   NEXO_URL=http://127.0.0.1:3311 node testes/e2e.cjs
//
// Imprime "ok <passo>" a cada etapa e termina com código 1 se algo falhar,
// inclusive erro ou aviso do React no console do navegador.
// NEXO_E2E_FOTOS=<pasta> salva screenshots de cada etapa (opcional).
// NEXO_E2E_SO=<trecho do nome> roda só as etapas cujo nome contém o trecho (para depurar uma etapa que não depende
// das anteriores, como as que montam o próprio cenário pela API). Sem a variável, roda tudo, que é o que vale.
//
// Cobre: categorias, nova tarefa pelo atalho N ("Mais opções" recolhido, lembrado e aberto ao editar,
// faixa da prioridade), registro de reunião com o fluxo do Copilot (Copilot na primeira tela, campos
// recolhidos que abrem com a resposta e ao editar), rascunho do registro (Esc, F5, continuar, descartar,
// campo recolhido que volta aberto), atividade que
// conclui passo antigo, passo marcado na página da tarefa, troca de status com
// marco, conclusão, lista/quadro/filtro em /tarefas, pendências, busca, pessoas,
// pessoas e times (cadastro, time, importar do Outlook, busca), links, relatórios, revisão, configurações, tela Hoje (captura rápida e foco),
// ritual "Começar o dia", bloco de notas (escrever, prompt, JSON, prévia, aplicar), paleta Ctrl+K,
// moldura (fixar tarefa na barra lateral, anotar rápido pelo atalho A, foco na barra superior,
// painel Personalizar: cor de destaque, esconder item e ferramenta, separar as telas de acompanhar),
// "Acompanhar" (item único no menu, abas em comum, última aba lembrada), menu "Mais", esperando quem (cobrança, várias pessoas),
// modelos de tarefa, sessão de foco, diário, editor de texto rico (blocos, imagem colada que amplia num visor por cima do app, conteúdo
// perigoso barrado), páginas de conhecimento (citar com @, quem aponta para cá), links e documentos como
// material de trabalho (um link em várias tarefas, status de chamado, trava, página e folha ligadas à tarefa,
// folha que vira página, Ctrl + clique num link do editor), arquivos vistos por dentro do app (planilha, CSV,
// Word, PowerPoint, PDF, Markdown, HTML como texto, ZIP), conquistas (nível, meta do dia, desligar),
// as novidades da 3.17 (checklist da tarefa, e-mail colado no registro, participante cadastrado pelo campo,
// filtro por tag em tarefas e páginas, importar um arquivo exportado), as da 3.19 (passos repetidos: juntar,
// desfazer, separar, a prevenção no registro e no modo reunião, e a cobrança por pessoa), as da 3.20 (perfis de uso), as da 3.21
// (próxima ação, reunião como campo do bloco da rotina, reuniões de hoje com pauta e modo reunião), as da 3.22 (boas-vindas,
// primeiros passos, holofote e ajuda de cada tela; o exemplo em pasta separada é coberto pelo testes/api.sh), as da 3.18 (modelo de tarefa com
// checklist, tarefa nova a partir de um e-mail), as da 3.29 (diagrama Mermaid, baixar páginas em HTML, .zip e PDF,
// biblioteca de prompts com modelos, variáveis, conferência e melhorar com o Copilot), as da 3.33 (conversa com o Copilot no
// Perguntar: mandar, colar o JSON com Ctrl V, F5, guardar como página, levar para a tarefa, pergunta seguinte e desistir), as da 3.34 (passo editado
// no lugar, passo solto, descartar e restaurar, e o panorama que liga cada item ao passo pelo código), as da 3.36 (Assistente: o que mudou,
// nada mudou, o prompt do dia, a prévia com atualizações e plano, o plano de hoje e o horário que vira bloco da rotina), as da 3.37 (os outros
// dois momentos do dia: "Aconteceu uma coisa" com o resto do dia refeito, fechar o dia com a daily e a manhã seguinte), as da 3.38 (o hábito: dia começado
// e fechado com e sem o Copilot, o "em dia", a sequência e a conquista; e revisar a semana com o Copilot, com a sugestão que vira passo e a página), as da 3.43
// (porta do agente: ligar na tela, o agente cria e registra pela API, a tela aberta vê chegar, o registro assinado, desfazer pelo aviso e desligar) e tema escuro (pelo menu "Mais").

const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const B = process.env.NEXO_URL || "http://127.0.0.1:3210";
const FOTOS = process.env.NEXO_E2E_FOTOS || "";
const T = 10000;

const TITULO = "Onboarding do squad Pagamentos no Ferramenta X";
const ANOTACOES =
  "marina topou, felipe da arquitetura validou desenho. falta acesso ao repo checkout. gate só critica no começo. eu mando doc.";
const RESP = `## RESUMO
Alinhamos o escopo do onboarding da Ferramenta X no squad de Pagamentos. O time vai integrar o scan na pipeline até o fim do mês e a arquitetura validou o desenho.

## DECISÕES
- Começar pelo repositório de checkout
- Gate de bloqueio só para severidade crítica no início

## PRÓXIMOS PASSOS
- Enviar documentação de integração para o squad (responsável: Eu)
- Liberar acesso ao repositório de checkout (responsável: Marina)
- Agendar follow-up em 15 dias

## IMPEDIMENTOS
- Aguardando liberação de acesso pelo time de plataforma

## PARTICIPANTES
- Marina
- Felipe

## PASSOS CONCLUÍDOS
- Nenhum
`;
const RESP_ATIVIDADE = `## RESUMO
Documentação enviada por e-mail ao squad.
## PRÓXIMOS PASSOS
Nenhum
## PASSOS CONCLUÍDOS
- Enviar documentação de integração para o squad (responsável: Eu)
`;
const ROTINA_DESLIGADA = JSON.stringify({ ultimoPlanejamento: "2999-01-01", ultimaRevisao: "", abrirSozinho: false });

let passoAtual = "início";
const erros = [];
const ok = (p) => console.log("ok " + p);
function afirmar(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function abrirNavegador() {
  const args = ["--no-sandbox"];
  try {
    return await chromium.launch({ args });
  } catch {
    try {
      return await chromium.launch({ args, channel: "chrome" });
    } catch {
      // máquina com Windows e sem Chrome: o Edge serve (é o navegador em que o app roda no dia a dia)
      return await chromium.launch({ args, channel: "msedge" });
    }
  }
}

async function main() {
  const estado = await (await fetch(B + "/api/estado")).json();
  afirmar(estado.configurado, "o app não tem pasta de dados configurada (use NEXO_DATA_DIR)");
  const lista = (d) => ({ ...d, categorias: d.categorias.items || d.categorias, links: d.links.items || d.links });
  const dados0 = lista(await (await fetch(B + "/api/dados")).json());
  afirmar(
    (dados0.tarefas || []).length === 0 && (dados0.categorias || []).length === 0,
    "a pasta de dados não está vazia. Rode o teste numa pasta descartável e vazia.",
  );

  const navegador = await abrirNavegador();
  const ctx = await navegador.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"],
    locale: "pt-BR",
  });
  // Desliga o ritual automático (o próprio ritual é testado pela tecla D) e as boas-vindas (3.22), que abririam
  // por cima da primeira etapa porque a pasta começa vazia. As boas-vindas têm uma etapa só delas, noutro navegador.
  await ctx.addInitScript((v) => {
    try {
      localStorage.setItem("nexo:boasVindas", JSON.stringify("feito"));
      if (!sessionStorage.getItem("e2e-rotina")) {
        localStorage.setItem("nexo:rotina", v);
        sessionStorage.setItem("e2e-rotina", "1");
      }
    } catch {}
  }, ROTINA_DESLIGADA);
  const pg = await ctx.newPage();
  pg.setDefaultTimeout(T);
  let conflitoEsperado = false;
  pg.on("pageerror", (e) => erros.push(`[${passoAtual}] pageerror: ${e.message}`));
  pg.on("console", (m) => {
    const t = m.text();
    // a etapa do conflito (3.27) provoca um 409 de propósito: o navegador registra a resposta como erro
    if (conflitoEsperado && /status of 409/.test(t)) return;
    if (m.type() === "error" || (m.type() === "warning" && /react|key|hydrat|aria|DialogContent|Description/i.test(t)))
      erros.push(`[${passoAtual}] console.${m.type()}: ${t.slice(0, 400)}`);
  });

  let nFoto = 0;
  const foto = async (nome) => {
    if (!FOTOS) return;
    fs.mkdirSync(FOTOS, { recursive: true });
    await pg.screenshot({ path: path.join(FOTOS, `${String(++nFoto).padStart(2, "0")}-${nome}.png`) });
  };
  const SO = process.env.NEXO_E2E_SO || "";
  const etapa = async (nome, fn) => {
    if (SO && !nome.includes(SO)) return;
    passoAtual = nome;
    await fn();
    await foto(nome.replace(/[^a-z0-9]+/gi, "-").toLowerCase());
    ok(nome);
  };
  const dialogo = () => pg.locator('[role=dialog][data-state=open], [role=alertdialog][data-state=open]').last();
  const dados = async () => lista(await (await pg.request.get(B + "/api/dados")).json());
  // Desde a 3.44 o plano do dia, o fechamento e a revisão moram na pasta (assistente.json) e o navegador é espelho:
  // para simular um estado só pelo localStorage, a pasta tem que estar sem eles (senão vale o mais novo dos dois).
  const esvaziarAssistente = async () => {
    const d = await (await pg.request.get(B + "/api/dados")).json();
    if ((d.assistente?.items ?? []).length) afirmar((await pg.request.put(B + "/api/assistente", { headers: { "Content-Type": "application/json" }, data: { items: [], revEsperada: d.assistente.rev } })).ok(), "não consegui esvaziar o assistente.json");
  };
  // Espera até os dados gravados ficarem do jeito pedido. (pg.waitForFunction com função async NÃO serve
  // para isso: a Promise devolvida já conta como "verdadeiro" e a espera volta na hora.)
  const ateOsDados = async (cond, msg, limite = 10000) => {
    const fim = Date.now() + limite;
    for (;;) {
      if (cond(await dados())) return;
      if (Date.now() > fim) throw new Error("os dados não ficaram como esperado: " + msg);
      await new Promise((r) => setTimeout(r, 150));
    }
  };
  const escolherData = async (escopo, rotulo, texto) => {
    await escopo.locator(`[data-slot=seletor-data][aria-label="${rotulo}"]`).click();
    const campo = pg.getByLabel("Digitar data");
    await campo.fill(texto);
    await campo.press("Enter");
  };
  // Desde a 3.20 o painel Personalizar tem duas voltas: "Redefinir este perfil" (menu, barras, tela Hoje) e
  // "Voltar a aparência ao padrão" (cores, cantos, letra). Esta ajudante faz as duas e termina na aba Aparência.
  const voltarAoPadrao = async (painel) => {
    await painel.getByRole("radio", { name: "Perfis" }).click();
    const redefinir = painel.locator("[data-slot=redefinir-perfil]");
    if (await redefinir.isEnabled()) await redefinir.click();
    await pg.waitForFunction(() => document.querySelector("[data-slot=redefinir-perfil]")?.disabled === true);
    await painel.getByRole("radio", { name: "Aparência" }).click();
    await painel.locator("[data-slot=restaurar-aparencia]").click();
    await pg.getByRole("button", { name: "Voltar ao padrão", exact: true }).click();
  };
  const fecharDialogo = async () => {
    await pg.keyboard.press("Escape");
    await pg.locator("[role=dialog][data-state=open]").waitFor({ state: "detached" }).catch(() => {});
  };

  // ---------- boas-vindas e primeiros passos (3.22): com a pasta ainda vazia, num navegador que nunca viu o app ----------
  await etapa("3.22: boas-vindas (perfil, nomes, por onde começar) e primeiros passos com mostrar onde", async () => {
    // sem nenhuma preferência: é assim que o app encontra quem está chegando (sem tarefas, o ritual do dia não abre sozinho)
    const ctxB = await navegador.newContext({ viewport: { width: 1440, height: 900 }, locale: "pt-BR" });
    const b = await ctxB.newPage();
    b.setDefaultTimeout(T);
    const errosB = [];
    b.on("pageerror", (e) => errosB.push(String(e)));
    try {
      await b.goto(B + "/");
      const bv = b.locator("[data-slot=boas-vindas]");
      await bv.waitFor();
      afirmar((await bv.getAttribute("data-etapa")) === "0", "as boas-vindas não começaram pela primeira pergunta");
      // 1. como você trabalha: os cinco perfis, e escolher já arruma o app por trás
      afirmar((await bv.locator("[data-slot=boas-vindas-perfil]").count()) === 5, "as boas-vindas não mostraram os cinco perfis");
      await bv.locator("[data-slot=boas-vindas-perfil][data-perfil=reunioes]").click();
      await b.waitForFunction(() => JSON.parse(localStorage.getItem("nexo:perfis") || "{}").ativo === "reunioes");
      afirmar((await bv.locator("[data-slot=boas-vindas-perfil][data-perfil=reunioes]").getAttribute("aria-checked")) === "true", "o perfil escolhido não ficou marcado");
      await bv.locator("[data-slot=boas-vindas-perfil][data-perfil=completo]").click();
      await b.waitForFunction(() => JSON.parse(localStorage.getItem("nexo:perfis") || "{}").ativo === "completo");
      await b.locator("[data-slot=boas-vindas-continuar]").click();
      // 2. como você aparece: o nome da saudação entra também nos nomes dos passos
      await b.locator("[data-slot=boas-vindas][data-etapa='1']").waitFor();
      await b.getByLabel("Seu nome na saudação").fill("Ana");
      await b.locator("[data-slot=boas-vindas-continuar]").click();
      await b.locator("[data-slot=boas-vindas][data-etapa='2']").waitFor();
      afirmar(JSON.parse(await b.evaluate(() => localStorage.getItem("nexo:meusNomes"))).includes("Ana"), "o nome não entrou em como você aparece nos passos");
      // 3. por onde começar: neste servidor a pasta é fixada por variável, então o exemplo avisa que não está disponível
      const exemplo = b.locator("[data-slot=boas-vindas-exemplo]");
      afirmar(await exemplo.isDisabled(), "o exemplo devia estar desligado com a pasta fixada por variável");
      afirmar((await exemplo.innerText()).includes("NEXO_DATA_DIR"), "o exemplo desligado não explicou o motivo");
      await b.locator("[data-slot=boas-vindas-meus-dados]").click();
      await bv.waitFor({ state: "detached" });
      await b.locator("[data-slot=pagina] h1", { hasText: /, Ana$/ }).waitFor();

      // os primeiros passos aparecem na tela Hoje, calculados dos dados (pasta vazia: nada feito)
      const pp = b.locator("[data-slot=primeiros-passos]");
      await pp.waitFor();
      afirmar((await pp.locator("[data-slot=primeiros-passos-contagem]").innerText()) === "0 de 6", "os primeiros passos não começaram em 0 de 6");
      afirmar((await pp.locator("[data-slot=passo-inicial]").count()) === 6 && (await pp.locator("[data-slot=passo-inicial][data-feito]").count()) === 0, "os seis primeiros passos não vieram em aberto");
      // "Mostrar onde" acende o lugar, sem travar a tela, e Entendi devolve o foco ao que foi mostrado
      await pp.locator("[data-slot=passo-inicial][data-id=tarefa]").getByRole("button", { name: "Mostrar onde" }).click();
      await b.locator("[data-slot=holofote][data-achou]").waitFor();
      afirmar((await b.locator("[data-slot=holofote-balao]").innerText()).includes("Nova tarefa"), "o holofote não explicou o que mostrou");
      await b.locator("[data-slot=holofote-entendi]").click();
      await b.locator("[data-slot=holofote]").waitFor({ state: "detached" });
      afirmar(await b.evaluate(() => document.activeElement?.getAttribute("data-slot") === "nova-tarefa"), "ao fechar o holofote, o foco não foi para o que ele mostrou");
      // outro alvo fica em outra tela: o holofote leva até lá
      await pp.locator("[data-slot=passo-inicial][data-id=categoria]").getByRole("button", { name: "Mostrar onde" }).click();
      await b.waitForURL(/\/categorias$/);
      await b.locator("[data-slot=holofote][data-achou]").waitFor();
      await b.keyboard.press("Escape");
      await b.locator("[data-slot=holofote]").waitFor({ state: "detached" });
      // recarregar não traz as boas-vindas de volta, e dispensar esconde os primeiros passos
      await b.goto(B + "/");
      await pp.waitFor();
      afirmar((await b.locator("[data-slot=boas-vindas]").count()) === 0, "as boas-vindas apareceram de novo depois de concluídas");
      await pp.locator("[data-slot=dispensar-primeiros-passos]").click();
      await pp.waitFor({ state: "detached" });
      afirmar((await dados()).tarefas.length === 0 && (await dados()).categorias.length === 0, "as boas-vindas gravaram alguma coisa na pasta de dados");
      afirmar(errosB.length === 0, "erro de página nas boas-vindas: " + errosB.join(" | "));
    } finally {
      await ctxB.close();
    }
  });

  // ---------- categorias ----------
  await etapa("criar 2 categorias", async () => {
    await pg.goto(B + "/categorias");
    // 3.41: o vazio principal de uma tela tem desenho próprio, e some quando a lista deixa de estar vazia
    await pg.locator('[data-slot=vazio] [data-slot=desenho][data-desenho="categorias"]').waitFor();
    for (const [nome, desc] of [
      ["Ferramenta X", "Programa de adoção da Ferramenta X pelos squads"],
      ["Security Champion", "Formação e acompanhamento dos champions"],
    ]) {
      await pg.getByRole("button", { name: "Nova categoria" }).first().click();
      const d = dialogo();
      await d.getByPlaceholder("Ex.: Security Champion").fill(nome);
      await d.locator("textarea").first().fill(desc);
      await d.getByRole("button", { name: "Salvar", exact: true }).click();
      await pg.locator("[data-slot=card-categoria]", { hasText: nome }).waitFor();
    }
    const d = await dados();
    afirmar(d.categorias.length === 2, "esperava 2 categorias, veio " + d.categorias.length);
    afirmar((await pg.locator("[data-slot=desenho]").count()) === 0, "o desenho do vazio continuou na tela com categorias cadastradas");
  });

  // ---------- nova tarefa pelo atalho N ----------
  let urlTarefa = "";
  let idTarefa = "";
  await etapa("criar tarefa pelo atalho N", async () => {
    await pg.goto(B + "/tarefas");
    await pg.locator("[data-slot=pagina]").first().waitFor();
    await pg.locator("body").click({ position: { x: 5, y: 5 } }).catch(() => {});
    await pg.keyboard.press("n");
    const d = dialogo();
    await d.locator("[data-slot=form-tarefa]").waitFor();
    await d.getByLabel("Título da tarefa").fill(TITULO);
    await d.locator('[data-slot=combobox][aria-label="Categoria"]').click();
    await pg.locator("[data-slot=command-item]", { hasText: "Ferramenta X" }).first().click();
    // essencial à vista; status, lembrete, tags e descrição ficam em "Mais opções", recolhido na primeira vez
    const mais = d.locator("[data-slot=mais-opcoes]");
    afirmar((await mais.getAttribute("data-aberto")) === null, "Mais opções devia começar recolhido");
    afirmar((await d.locator('[data-slot=select-trigger][aria-label="Status"]').count()) === 0, "o status apareceu fora de Mais opções");
    await d.locator("[data-slot=mais-opcoes-botao]").click();
    await mais.locator('[data-slot=select-trigger][aria-label="Status"]').waitFor();
    afirmar(await pg.evaluate(() => localStorage.getItem("nexo:tarefaMaisOpcoes")) === "true", "a escolha de abrir Mais opções não ficou lembrada");
    await d.locator('[data-slot=select-trigger][aria-label="Status"]').click();
    await pg.locator("[data-slot=select-item]", { hasText: "Em andamento" }).click();
    await d.locator('[data-slot=seletor-prioridade] button[aria-label="Prioridade 8"]').click();
    await escolherData(d, "Prazo", "28/11/2026");
    await d.getByPlaceholder("O que precisa ser entregue, quem pediu, contexto...").fill(
      "Colocar o scan da Ferramenta X na pipeline do squad de Pagamentos e treinar o time.",
    );
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await pg.waitForURL(/\/tarefas\/[^/]+$/);
    urlTarefa = pg.url();
    idTarefa = urlTarefa.split("/").pop();
    await pg.getByText(TITULO).first().waitFor();
    const t = (await dados()).tarefas.find((x) => x.id === idTarefa);
    afirmar(t, "tarefa não foi gravada");
    afirmar(t.status === "em_andamento", "status errado: " + t.status);
    afirmar(t.prioridade === 8, "prioridade errada: " + t.prioridade);
    afirmar(t.prazo === "2026-11-28", "prazo errado: " + t.prazo);
    const cat = (await dados()).categorias.find((c) => c.id === t.categoriaId);
    afirmar(cat && cat.nome === "Ferramenta X", "categoria errada");
    afirmar(t.registros.some((r) => r.tipo === "marco"), "faltou o marco de tarefa criada");
    // editar: com status, tags ou descrição preenchidos, "Mais opções" já abre mostrando o que tem
    await pg.getByRole("button", { name: "Editar", exact: true }).first().click();
    const e = dialogo();
    await e.locator("[data-slot=form-tarefa]").waitFor();
    await e.locator("[data-slot=mais-opcoes][data-aberto]").waitFor();
    afirmar((await e.getByPlaceholder("O que precisa ser entregue, quem pediu, contexto...").inputValue()).startsWith("Colocar o scan"), "a descrição não apareceu ao editar");
    // a prioridade mostra a faixa: 8 é "alta"
    afirmar((await e.locator("[data-slot=seletor-prioridade]").getAttribute("data-nivel")) === "alta", "a faixa da prioridade 8 devia ser alta");
    await e.locator('[data-faixa-nome=alta][data-atual]').waitFor();
    await fecharDialogo();
  });

  // ---------- registro de reunião com o Copilot ----------
  await etapa("registro de reunião com Copilot", async () => {
    await pg.locator('[data-slot=registrar][data-tipo=reuniao]').click();
    const d = dialogo();
    await d.locator("[data-slot=editor-registro]").waitFor();
    // registro novo: os campos organizados ficam recolhidos e o Copilot inteiro cabe sem rolar
    afirmar((await d.locator("[data-slot=editor-campos]").getAttribute("data-aberto")) === null, "os campos organizados deviam começar recolhidos");
    afirmar((await d.getByPlaceholder("Preenchido pela IA ou por você").count()) === 0, "o resumo vazio apareceu num registro novo");
    afirmar(await pg.evaluate(() => document.activeElement?.getAttribute("placeholder") === "Ex.: Alinhamento com o time de arquitetura"), "o foco inicial devia ir para o título");
    for (const alvo of [d.getByRole("button", { name: "Copiar prompt para o Copilot" }), d.getByRole("button", { name: "Preencher campos com a resposta" })]) {
      const dentro = await alvo.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const c = el.closest("[data-slot=editor-organizado]").getBoundingClientRect();
        return r.top >= c.top && r.bottom <= c.bottom && r.bottom <= innerHeight;
      });
      afirmar(dentro, "a ação do Copilot não está inteira na primeira tela do editor");
    }
    await d.getByPlaceholder("Ex.: Alinhamento com o time de arquitetura").fill("Kickoff com o squad");
    const chips = d.locator("[data-slot=campo-chips] input").first();
    await chips.fill("Marina");
    await chips.press("Enter");
    await d.locator("[data-slot=anotacoes] [data-slot=editor-rico-conteudo]").fill(ANOTACOES);
    await d.getByRole("button", { name: "Copiar prompt para o Copilot" }).click();
    await d.locator("[data-slot=retorno-copia]").waitFor();
    const prompt = await pg.evaluate(() => navigator.clipboard.readText());
    afirmar(prompt.includes(TITULO), "prompt sem o título da tarefa");
    afirmar(prompt.includes("felipe da arquitetura"), "prompt sem as anotações");
    await d.getByPlaceholder("Cole a resposta aqui...").fill(RESP);
    await d.getByRole("button", { name: "Preencher campos com a resposta" }).click();
    await d.locator("[data-slot=retorno-preenchimento]").waitFor();
    // a resposta aplicada abre os campos sozinha
    await d.locator("[data-slot=editor-campos][data-aberto]").waitFor();
    await d.getByPlaceholder("Preenchido pela IA ou por você").waitFor();
    const acoes = await d.locator('[data-slot=editor-passo] input[aria-label="Ação"]').evaluateAll((els) => els.map((e) => e.value));
    afirmar(acoes.length === 3, "esperava 3 passos preenchidos, veio " + acoes.length);
    await d.getByRole("button", { name: "Salvar registro" }).click();
    await dialogo().waitFor({ state: "detached" }).catch(() => {});
    const card = pg.locator("[data-slot=registro]", { hasText: "Kickoff com o squad" });
    await card.waitFor();
    await card.getByText("Liberar acesso ao repositório de checkout").first().waitFor();
    const t = (await dados()).tarefas.find((x) => x.id === idTarefa);
    const r = t.registros.find((x) => x.titulo === "Kickoff com o squad");
    afirmar(r && r.proximosPassos.length === 3, "registro sem os 3 passos");
    afirmar(r.participantes.includes("Marina") && r.participantes.includes("Felipe"), "participantes: " + r.participantes);
    afirmar(r.decisoes.includes("checkout"), "decisões não vieram");
    // editar um registro cheio: tudo o que tem conteúdo aparece aberto
    await card.locator("[data-slot=registro-menu]").click();
    await pg.getByRole("menuitem", { name: "Editar registro" }).click();
    const ed = dialogo();
    await ed.locator("[data-slot=editor-campos][data-aberto]").waitFor();
    afirmar((await ed.getByPlaceholder("Uma decisão por linha").inputValue()).includes("checkout"), "as decisões não apareceram ao editar");
    afirmar((await ed.locator('[data-slot=editor-passo] input[aria-label="Ação"]').count()) === 3, "os passos não apareceram ao editar");
    await pg.keyboard.press("Escape");
    await pg.locator("[data-slot=editor-registro]").waitFor({ state: "detached" });
  });

  // ---------- atividade que conclui passo antigo ----------
  await etapa("rascunho do registro sobrevive a Esc e F5", async () => {
    await pg.locator('[data-slot=registrar][data-tipo=reuniao]').click();
    let d = dialogo();
    await d.locator("[data-slot=editor-registro]").waitFor();
    await d.locator("[data-slot=anotacoes] [data-slot=editor-rico-conteudo]").fill("anotação que não pode sumir");
    // um campo que começa recolhido: abre à mão, escreve, e o rascunho tem que trazer de volta no lugar certo
    await d.locator("[data-slot=editor-campos-botao]").click();
    // Ao abrir a seção, o app leva o foco para o Resumo um instante depois. O fill() escreve no campo que tem o foco
    // naquela hora: sem esperar, o texto às vezes caía no Resumo e a etapa falhava de vez em quando.
    await pg.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Resumo");
    await d.getByPlaceholder("Uma decisão por linha").fill("decisão que também não pode sumir");
    await d.locator("[data-slot=rascunho-estado]").waitFor();
    await pg.keyboard.press("Escape");
    await pg.locator("[data-slot=editor-registro]").waitFor({ state: "detached" });
    await pg.locator("[data-slot=rascunho-aviso]").waitFor();
    await pg.reload();
    await pg.locator("[data-slot=rascunho-aviso]").getByRole("button", { name: "Continuar" }).click();
    d = dialogo();
    await d.locator("[data-slot=rascunho-recuperado]").waitFor();
    const anotacoes = d.locator("[data-slot=anotacoes] [data-slot=editor-rico-conteudo]");
    await anotacoes.getByText("anotação que não pode sumir").waitFor();
    afirmar((await anotacoes.innerText()).trim() === "anotação que não pode sumir", "o rascunho não voltou depois do F5");
    await d.locator("[data-slot=editor-campos][data-aberto]").waitFor();
    afirmar((await d.getByPlaceholder("Uma decisão por linha").inputValue()) === "decisão que também não pode sumir", "o campo recolhido não voltou do rascunho");
    await d.getByRole("button", { name: "Descartar", exact: true }).click();
    await pg.locator("[role=alertdialog][data-state=open]").getByRole("button", { name: "Descartar" }).click();
    await pg.locator("[data-slot=editor-registro]").waitFor({ state: "detached" });
    await pg.locator("[data-slot=rascunho-aviso]").waitFor({ state: "detached" });
    await pg.locator("[role=alertdialog]").waitFor({ state: "detached" });
    const sobras = await pg.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("nexo:rascunho:")).length);
    afirmar(sobras === 0, "o rascunho descartado continuou guardado");
  });

  await etapa("atividade conclui passo antigo", async () => {
    await pg.locator('[data-slot=registrar][data-tipo=atividade]').click();
    const d = dialogo();
    await d.locator("[data-slot=editor-registro]").waitFor();
    await d.getByPlaceholder("Resumo em uma linha").fill("Enviei a documentação de integração");
    await d.getByPlaceholder("Cole a resposta aqui...").fill(RESP_ATIVIDADE);
    await d.getByRole("button", { name: "Preencher campos com a resposta" }).click();
    const marcado = d.locator("[data-slot=passos-anteriores] li", { hasText: "Enviar documentação de integração" }).locator("[data-slot=checkbox]");
    await marcado.waitFor();
    afirmar((await marcado.getAttribute("data-state")) === "checked", "o passo antigo não veio marcado para concluir");
    await d.getByRole("button", { name: "Salvar registro" }).click();
    await dialogo().waitFor({ state: "detached" }).catch(() => {});
    await pg.locator("[data-slot=registro]", { hasText: "Enviei a documentação de integração" }).waitFor();
    const t = (await dados()).tarefas.find((x) => x.id === idTarefa);
    const p = t.registros.flatMap((r) => r.proximosPassos).find((x) => x.texto.startsWith("Enviar documentação"));
    afirmar(p && p.feito, "o passo não foi concluído no disco");
    await pg.goto(B + "/pendencias");
    await pg.locator("[data-slot=passo]", { hasText: "Liberar acesso" }).first().waitFor();
    afirmar((await pg.locator("[data-slot=passo]:not([data-feito])", { hasText: "Enviar documentação de integração" }).count()) === 0, "passo concluído continua em pendências");
  });

  // ---------- marcar passo na página da tarefa ----------
  await etapa("marcar passo como feito na tarefa", async () => {
    await pg.goto(urlTarefa);
    const passo = pg.locator("[data-slot=lateral] [data-slot=passo], [data-slot=tarefa-lateral] [data-slot=passo]", { hasText: "Agendar follow-up" }).first();
    const alvo = (await passo.count()) ? passo : pg.locator("[data-slot=passo]", { hasText: "Agendar follow-up" }).first();
    // 3.42: nas pendências da tarefa, o visto aparece no clique, com a onda, e a linha espera marcada antes de sair
    const pendencias = pg.locator("[data-slot=tarefa-lateral] [data-slot=passo]", { hasText: "Agendar follow-up" });
    const naLista = (await pendencias.count()) === 1;
    await alvo.locator("[data-slot=checkbox]").click();
    if (naLista) {
      await pendencias.locator("[data-slot=onda-do-visto]").waitFor({ state: "attached", timeout: 2000 });
      afirmar((await pendencias.getAttribute("data-feito")) !== null, "o passo não apareceu marcado logo depois do clique");
    }
    await ateOsDados((d) => d.tarefas.find((x) => x.id === idTarefa).registros.flatMap((r) => r.proximosPassos).some((p) => p.texto.startsWith("Agendar follow-up") && p.feito), "o passo não foi gravado como feito");
    if (naLista) await pendencias.waitFor({ state: "detached" });
  });

  // ---------- status e conclusão ----------
  await etapa("mudar status gera marco", async () => {
    await pg.locator("[data-slot=seletor-status]").first().click();
    await pg.getByRole("menuitemradio", { name: "Aguardando terceiros" }).click();
    await pg.locator("[role=menu]").waitFor({ state: "detached" });
    await pg.locator("[data-slot=registro]", { hasText: "Aguardando terceiros" }).first().waitFor();
    const t = (await dados()).tarefas.find((x) => x.id === idTarefa);
    afirmar(t.status === "aguardando", "status não gravou: " + t.status);
  });
  await etapa("esperando quem: anotar, copiar a cobrança e cobrar", async () => {
    // ir para "aguardando" abre sozinho a pergunta "esperando quem?"
    const form = pg.locator("[data-slot=form-espera]");
    await form.waitFor();
    await pg.getByLabel("Quem ficou de responder").fill("Marina");
    await pg.getByLabel("O que você está esperando").fill("liberar o acesso ao repositório");
    await pg.getByRole("button", { name: "em 5 dias" }).click();
    await pg.locator("[data-slot=salvar-espera]").click();
    await form.waitFor({ state: "detached" });
    const faixa = pg.locator("[data-slot=faixa-espera]");
    await faixa.getByText("Marina").first().waitFor();
    let t = (await dados()).tarefas.find((x) => x.id === idTarefa);
    afirmar(t.esperando && t.esperando.quem === "Marina" && t.esperando.oQue === "liberar o acesso ao repositório", "a espera não foi gravada");
    afirmar(!!t.lembrarEm, "o lembrete de cobrar não foi gravado");
    await pg.locator("[data-slot=copiar-cobranca]").click();
    const msg = await pg.evaluate(() => navigator.clipboard.readText());
    afirmar(msg.startsWith("Oi, Marina!") && msg.includes("liberar o acesso ao repositório"), "mensagem de cobrança errada: " + msg);
    await pg.locator("[data-slot=cobrei]").click();
    await pg.locator("[data-slot=registro]", { hasText: "Cobrei Marina" }).first().waitFor();
    t = (await dados()).tarefas.find((x) => x.id === idTarefa);
    afirmar(!!t.esperando.cobradoEm, "a cobrança não ficou marcada");
    // na tela Hoje a linha mostra de quem se espera
    await pg.goto(B + "/");
    // recolhida na linha do fim (4.4); o que se abre fica aberto nas próximas visitas
    await pg.locator("[data-bloco=aguardando]").click();
    await pg.locator("[data-slot=linha-espera]", { hasText: "Marina" }).first().waitFor();
    await pg.goto(B + "/tarefas/" + idTarefa);
    await faixa.waitFor();
  });
  await etapa("3.32: esperar mais de uma pessoa, cobrar e receber cada uma", async () => {
    const faixa = pg.locator("[data-slot=faixa-espera]");
    // "mais alguém" abre a janela com quem já estava e uma linha nova, com o foco nela
    await faixa.locator("[data-slot=mais-espera]").click();
    const form = pg.locator("[data-slot=form-espera]");
    await form.waitFor();
    await pg.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Quem ficou de responder (2)");
    afirmar((await form.locator("[data-slot=linha-espera-form]").count()) === 2, "devia ter a linha da Marina e uma nova");
    afirmar((await form.getByText("Esperando desde").count()) === 1, "a linha de quem já estava devia mostrar desde quando");
    await pg.keyboard.type("Bruno");
    await pg.getByLabel("O que você está esperando (2)").fill("revisar o laudo");
    afirmar((await pg.locator("[data-slot=salvar-espera]").innerText()).includes("2 esperas"), "o botão devia dizer quantas esperas grava");
    await pg.locator("[data-slot=salvar-espera]").click();
    await form.waitFor({ state: "detached" });
    await pg.locator("[data-slot=faixa-espera][data-esperas='2']").waitFor();
    let t = (await dados()).tarefas.find((x) => x.id === idTarefa);
    afirmar(t.esperas.length === 2 && t.esperas[1].quem === "Bruno" && t.esperas[1].oQue === "revisar o laudo", "a segunda espera não foi gravada");
    afirmar(t.esperando.quem === "Marina" && t.esperando.id === t.esperas[0].id, "esperando devia continuar sendo a primeira (para versão antiga)");
    afirmar(t.esperas.every((e) => /^es/.test(e.id)), "cada espera devia ter id");
    // cada linha cobra a sua pessoa
    const linhaBruno = faixa.locator("[data-slot=espera]", { hasText: "Bruno" });
    await linhaBruno.locator("[data-slot=copiar-cobranca]").click();
    const msg = await pg.evaluate(() => navigator.clipboard.readText());
    afirmar(msg.startsWith("Oi, Bruno!") && msg.includes("revisar o laudo"), "a cobrança devia ser para o Bruno: " + msg);
    await linhaBruno.locator("[data-slot=cobrei]").click();
    await pg.locator("[data-slot=registro]", { hasText: "Cobrei Bruno" }).first().waitFor();
    // na tela Hoje, a tarefa aparece uma vez com uma linha por pessoa
    await pg.goto(B + "/");
    const naHoje = pg.locator("[data-slot=linha-espera][data-esperas='2']");
    await naHoje.waitFor();
    afirmar((await naHoje.locator("[data-slot=espera-da-linha]").count()) === 2, "Hoje devia mostrar uma linha por pessoa");
    await pg.goto(B + "/tarefas/" + idTarefa);
    await faixa.waitFor();
    // recebi o do Bruno: sai da lista, fica na linha do tempo; Desfazer devolve
    await faixa.locator("[data-slot=espera]", { hasText: "Bruno" }).locator("[data-slot=recebi-retorno]").click();
    await pg.locator("[data-slot=faixa-espera][data-esperas='1']").waitFor();
    await pg.locator("[data-slot=registro]", { hasText: "Retorno de Bruno" }).first().waitFor();
    await pg.locator("[data-sonner-toast]", { hasText: "Ainda falta Marina" }).locator("button", { hasText: "Desfazer" }).click();
    await pg.locator("[data-slot=faixa-espera][data-esperas='2']").waitFor();
    await faixa.locator("[data-slot=espera]", { hasText: "Bruno" }).locator("[data-slot=recebi-retorno]").click();
    await pg.locator("[data-slot=faixa-espera][data-esperas='1']").waitFor();
    t = (await dados()).tarefas.find((x) => x.id === idTarefa);
    afirmar(t.esperas.length === 1 && t.esperando.quem === "Marina" && t.status === "aguardando", "devia sobrar a da Marina, com a tarefa ainda aguardando");
    const retorno = t.registros.filter((r) => r.titulo === "Retorno de Bruno");
    afirmar(retorno.length === 1 && retorno[0].anotacoes.startsWith("Sobre: revisar o laudo"), "o registro do retorno está errado");
    // o menu da tarefa também tem "Recebi" e "Esperar mais alguém"
    await pg.locator("button[aria-label='Mais ações da tarefa']").first().click();
    await pg.getByRole("menuitem", { name: "Esperar mais alguém..." }).waitFor();
    await pg.getByRole("menuitem", { name: "Recebi o retorno" }).waitFor();
    await pg.keyboard.press("Escape");
  });

  await etapa("concluir tarefa mostra card Concluída", async () => {
    await pg.locator("[data-slot=seletor-status]").first().click();
    await pg.getByRole("menuitemradio", { name: "Concluída" }).click();
    await pg.locator("[role=menu]").waitFor({ state: "detached" });
    await pg.locator("[data-slot=registro]", { hasText: "Concluída" }).first().waitFor();
    // saiu de "aguardando": a faixa some, mas de quem se esperava fica escrito no marco
    await pg.locator("[data-slot=faixa-espera]").waitFor({ state: "detached" });
    const fechada = (await dados()).tarefas.find((x) => x.id === idTarefa);
    afirmar(fechada.esperando === null, "a espera devia ter sido limpa ao concluir");
    afirmar(fechada.registros.at(-1).anotacoes.includes("Estava esperando Marina"), "o marco não guardou de quem se esperava");
    const t = (await dados()).tarefas.find((x) => x.id === idTarefa);
    afirmar(t.status === "concluida" && t.concluidaEm, "conclusão não gravou");
  });

  // ---------- /tarefas ----------
  await etapa("lista de tarefas, visões e filtro", async () => {
    await pg.goto(B + "/tarefas");
    await pg.getByLabel("Filtrar tarefas por texto").fill("Pagamentos");
    // a tarefa já foi concluída e o padrão é "Só abertas": pede "Todas"
    await pg.locator('[data-slot=select-trigger][aria-label="Filtrar por status"]').click();
    await pg.locator("[data-slot=select-item]", { hasText: /^\s*Todas\s*$/ }).click();
    // só a área de conteúdo: o título também aparece em "Recentes", na barra lateral
    const conteudo = pg.locator("[data-slot=conteudo]");
    await conteudo.getByText(TITULO).first().waitFor();
    for (const v of ["Lista", "Quadro"]) {
      await pg.getByRole("radio", { name: v }).click();
      await pg.waitForTimeout(300);
    }
    await pg.locator("[data-slot=quadro-tarefas]").waitFor();
    await pg.getByLabel("Filtrar tarefas por texto").fill("nada-que-exista-xyz");
    await pg.waitForTimeout(300);
    afirmar((await conteudo.getByText(TITULO).count()) === 0, "filtro por texto não escondeu a tarefa");
    await pg.getByLabel("Filtrar tarefas por texto").fill("");
  });

  // ---------- telas ----------
  await etapa("pendências abre", async () => {
    await pg.goto(B + "/pendencias");
    await pg.locator("[data-slot=passo]", { hasText: "Liberar acesso" }).first().waitFor({ state: "attached" }).catch(() => {});
    await pg.locator("[data-slot=pagina]").first().waitFor();
  });
  await etapa("busca encontra anotações", async () => {
    await pg.goto(B + "/busca?q=checkout");
    await pg.locator("[data-slot=resultado]").first().waitFor();
  });
  await etapa("pessoas mostra a participante", async () => {
    await pg.goto(B + "/pessoas");
    await pg.locator("[data-slot=pessoa], [data-slot=nome-solto]", { hasText: "Marina" }).first().waitFor();
  });
  await etapa("links: adicionar e ver na lista", async () => {
    await pg.goto(B + "/links");
    await pg.getByRole("button", { name: "Adicionar" }).first().click();
    const d = dialogo();
    await d.getByPlaceholder("https://...").fill("https://exemplo.com/guia-ferramenta-x");
    await d.getByPlaceholder("Como você vai reconhecer isso depois").fill("Guia de integração da Ferramenta X");
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await pg.locator("[data-slot=link]", { hasText: "Guia de integração da Ferramenta X" }).first().waitFor();
    afirmar((await dados()).links.length === 1, "link não gravou");
  });
  for (const [rota, nome] of [["/relatorios", "relatórios"], ["/revisao", "revisão"], ["/configuracoes", "configurações"], ["/categorias", "categorias"]]) {
    await etapa(`${nome} abre`, async () => {
      await pg.goto(B + rota);
      await pg.locator("[data-slot=pagina]").first().waitFor();
      await pg.waitForTimeout(300);
    });
  }

  // ---------- tela Hoje ----------
  const CAPTURA = "Revisar achados críticos do squad de Pagamentos";
  await etapa("captura rápida cria tarefa", async () => {
    await pg.goto(B + "/");
    const c = pg.getByLabel("Captura rápida de tarefa");
    await c.fill(CAPTURA);
    await c.press("Enter");
    await pg.locator("[data-slot=anotada]", { hasText: CAPTURA }).waitFor();
    afirmar((await dados()).tarefas.some((t) => t.titulo === CAPTURA), "captura não gravou");
  });
  await etapa("focar tarefa põe a tarefa na lista do dia", async () => {
    await pg.locator("[data-slot=anotada]", { hasText: CAPTURA }).getByRole("button", { name: "Focar hoje" }).click();
    // está na lista do dia (4.4): em Agora, se for a próxima ação, ou em Depois; uma vez só
    await pg.locator("[data-slot=proxima-acao], #foco-hoje").filter({ hasText: CAPTURA }).first().waitFor();
    // 4.0: título de página em 28px (era 24px desde a 3.41) e o da seção em 17px, um degrau acima do painel (14px)
    afirmar((await pg.locator("[data-slot=pagina] h1").evaluate((h) => getComputedStyle(h).fontSize)) === "28px", "o título da tela não está em 28px");
    afirmar((await pg.locator("[data-slot=secao] h2").first().evaluate((h) => getComputedStyle(h).fontSize)) === "17px", "o título da seção não está em 17px");
    const semSelo = await pg.locator("[data-slot=lembrete] [data-slot=motivo]").evaluateAll((els) => els.filter((e) => !e.querySelector("[data-slot=badge]")).length);
    afirmar(semSelo === 0, "há motivo de lembrete sem selo na tela Hoje");
  });

  // ---------- ritual ----------
  await etapa("ritual Começar o dia até o fim", async () => {
    await pg.locator("body").click({ position: { x: 5, y: 5 } }).catch(() => {});
    await pg.keyboard.press("d");
    const d = dialogo();
    await d.locator("[data-slot=ritual-conteudo]").waitFor();
    for (let i = 0; i < 6; i++) {
      const b = d.locator("[data-acao=ritual-avancar]");
      if (!(await b.count())) break;
      const txt = await b.innerText();
      await b.click();
      if (/Começar o dia|Guardar o plano/.test(txt)) break;
      await pg.waitForTimeout(250);
    }
    await pg.locator("[data-slot=ritual-conteudo]").waitFor({ state: "detached" });
  });

  // ---------- pessoas e times ----------
  const pessoasDe = async () => (await dados()).pessoas?.items || [];
  const timesDe = async () => (await dados()).times?.items || [];
  const escolherMultiplo = async (d, rotulo, nome) => {
    await d.getByRole("combobox", { name: rotulo, exact: true }).click();
    await pg.locator("[data-slot=command-item]", { hasText: nome }).first().click();
    await pg.keyboard.press("Escape");
    await pg.locator("[data-slot=command-item]").first().waitFor({ state: "detached" }).catch(() => {});
  };
  await etapa("pessoas: cadastrar nome solto", async () => {
    await pg.goto(B + "/pessoas");
    const solto = pg.locator("[data-slot=nomes-soltos] [data-slot=nome-solto]", { hasText: "Marina" }).first();
    await solto.waitFor();
    await solto.getByRole("button", { name: "Cadastrar" }).click();
    const d = dialogo();
    await d.locator("[data-slot=pessoa-form]").waitFor();
    await d.getByPlaceholder("Ex.: Libera acessos, conhece a pipeline de deploy").fill("Libera a homologacao e conhece a pipeline");
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await dialogo().waitFor({ state: "detached" }).catch(() => {});
    const p = (await pessoasDe()).find((x) => /^Marina/.test(x.nome));
    afirmar(p && /homologacao/.test(p.ajudaCom), "pessoa Marina sem ajudaCom no disco");
    await pg.locator("[data-slot=pessoa]", { hasText: "Marina" }).first().waitFor();
  });
  await etapa("pessoas: nova pessoa", async () => {
    await pg.goto(B + "/pessoas");
    await pg.getByRole("button", { name: "Nova pessoa" }).first().click();
    const d = dialogo();
    await d.locator("[data-slot=pessoa-form]").waitFor();
    await d.getByPlaceholder("Nome completo").fill("Renata Alves");
    await d.getByLabel("E-mail", { exact: true }).fill("renata.alves@exemplo.local");
    await d.getByLabel("Cargo", { exact: true }).fill("Product Owner");
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await dialogo().waitFor({ state: "detached" }).catch(() => {});
    const p = (await pessoasDe()).find((x) => x.nome === "Renata Alves");
    afirmar(p && p.email === "renata.alves@exemplo.local" && p.cargo === "Product Owner", "Renata Alves não gravou direito");
    await pg.locator("[data-slot=pessoa]", { hasText: "Renata Alves" }).first().waitFor();
  });
  let idTime = "";
  await etapa("times: novo time", async () => {
    await pg.goto(B + "/pessoas");
    await pg.getByRole("radio", { name: /Times/ }).click();
    await pg.getByRole("button", { name: "Novo time" }).first().click();
    const d = dialogo();
    await d.locator("[data-slot=time-form]").waitFor();
    await d.getByPlaceholder("Ex.: Squad de Pagamentos").fill("Squad de Pagamentos");
    await escolherMultiplo(d, "Membros", "Marina");
    await escolherMultiplo(d, "Membros", "Renata Alves");
    await escolherMultiplo(d, "Responsáveis", "Renata Alves");
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await dialogo().waitFor({ state: "detached" }).catch(() => {});
    const t = (await timesDe())[0];
    afirmar(t && t.membroIds.length === 2 && t.responsavelIds.length === 1, "time sem 2 membros e 1 responsável: " + JSON.stringify(t));
    idTime = t.id;
    await pg.locator("[data-slot=time]").first().waitFor();
  });
  await etapa("times: detalhe do time", async () => {
    await pg.locator("[data-slot=time]", { hasText: "Squad de Pagamentos" }).getByRole("link", { name: "Squad de Pagamentos" }).first().click();
    await pg.waitForURL(/\/pessoas\?.*time=/);
    afirmar(pg.url().includes(idTime), "URL do time sem o id");
    await pg.locator("[data-slot=membro]").first().waitFor();
    await pg.locator("[data-slot=responsavel]").first().waitFor();
  });
  await etapa("pessoas: importar do Outlook por colagem", async () => {
    await pg.goto(B + "/pessoas");
    await pg.getByRole("button", { name: "Importar do Outlook" }).first().click();
    const d = dialogo();
    await d.locator("[data-slot=importar-pessoas]").waitFor();
    await d.locator("[data-slot=importar-colagem]").fill("Paula Dias <paula.dias@exemplo.local>; Renata Alves <renata.alves@exemplo.local>");
    await d.locator("[data-slot=importar-continuar]").click();
    await d.locator("[data-slot=importado]").first().waitFor();
    afirmar((await d.locator("[data-slot=importado]").count()) === 2, "esperava 2 linhas importadas");
    afirmar((await d.locator('[data-slot=importado][data-situacao="nova"]').count()) === 1, "esperava exatamente 1 pessoa nova");
    await d.locator("[data-slot=importar-confirmar]").click();
    await pg.locator("[data-slot=importar-resumo]").waitFor();
    const ps = await pessoasDe();
    const paula = ps.find((x) => x.nome === "Paula Dias");
    afirmar(paula && paula.origem === "outlook", "Paula Dias não entrou com origem outlook");
    afirmar(ps.filter((x) => x.nome === "Renata Alves").length === 1, "Renata Alves duplicada");
    await fecharDialogo();
  });
  await etapa("busca acha pessoa pelo que ela ajuda", async () => {
    await pg.goto(B + "/busca?q=homologacao");
    await pg.locator("[data-slot=resultado][data-tipo=pessoa]").first().waitFor();
  });

  // ---------- paleta ----------
  await etapa("bloco de notas: escrever, organizar com o Copilot e aplicar", async () => {
    await pg.goto(B + "/notas");
    const texto = pg.locator("[data-slot=texto-da-folha] [data-slot=editor-rico-conteudo]");
    await texto.waitFor();
    await texto.click();
    await pg.keyboard.type("squad confirmou a data do treinamento. preciso mandar o convite.");
    await pg.keyboard.press("Enter");
    await pg.keyboard.type("auditoria pediu um relatório novo.");
    await pg.locator("[data-slot=nota-situacao][data-situacao=salvo]").waitFor();
    afirmar((await dados()).notas.items.length === 1, "a folha não foi gravada sozinha");
    await pg.locator("[data-slot=organizar]").click();
    const d = dialogo();
    await d.locator("[data-slot=organizar-nota]").waitFor();
    await d.getByRole("button", { name: "Copiar prompt" }).click();
    await pg.waitForTimeout(300);
    const prompt = await pg.evaluate(() => navigator.clipboard.readText());
    const m = prompt.match(/\[(T\d+)\] (.+)/);
    afirmar(m && prompt.includes("squad confirmou a data"), "o prompt não trouxe a folha e as tarefas abertas");
    const antes = await dados();
    const resposta = "Aqui está:\n```json\n" + JSON.stringify({
      nexo: 1,
      itens: [
        { tipo: "registro", tarefa: m[1], tarefaTitulo: m[2], registroTipo: "atividade", titulo: "Data do treinamento confirmada",
          resumo: "O squad confirmou a data.", passos: [{ texto: "Mandar o convite do treinamento", responsavel: "Eu", prazo: null }], trecho: "squad confirmou a data do treinamento" },
        { tipo: "tarefa", titulo: "Relatório novo para a auditoria", descricao: "Pedido da auditoria.", prioridade: 6, passos: [] },
        { tipo: "comando_estranho" },
      ],
      sobras: "",
    }) + "\n```";
    await d.getByLabel("Resposta do Copilot").fill(resposta);
    await d.getByRole("button", { name: "Ler resposta" }).click();
    await d.locator("[data-slot=proposta]").first().waitFor();
    afirmar((await d.locator("[data-slot=proposta]").count()) === 2, "a prévia deveria ter 2 propostas");
    afirmar((await dados()).tarefas.length === antes.tarefas.length, "a prévia gravou algo antes de aplicar");
    await d.locator("[data-slot=aplicar-notas]").click();
    await pg.locator("[data-slot=organizar-nota]").waitFor({ state: "detached" });
    const depois = await dados();
    afirmar(depois.tarefas.some((t) => t.registros.some((r) => r.titulo === "Data do treinamento confirmada" && r.proximosPassos.length === 1)), "o registro não entrou na tarefa");
    afirmar(depois.tarefas.some((t) => t.titulo === "Relatório novo para a auditoria"), "a tarefa nova não foi criada");
    const folha = depois.notas.items[0];
    afirmar(folha.arquivadaEm && folha.gerou.length === 2, "a folha não foi arquivada com o que criou");
  });

  // ---------- editor de texto rico ----------
  await etapa("editor rico: blocos pelo menu /, imagem colada e leitura na linha do tempo", async () => {
    const externas = [];
    const olheiro = (r) => { if (!r.url().startsWith(B) && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) externas.push(r.url()); };
    pg.on("request", olheiro);
    await pg.goto(B + "/tarefas/" + idTarefa);
    await pg.locator('[data-slot=registrar][data-tipo=atividade]').click();
    const d = dialogo();
    await d.locator("[data-slot=editor-registro]").waitFor();
    await d.getByPlaceholder("Resumo em uma linha").fill("Evidência da varredura");
    const ed = d.locator("[data-slot=anotacoes] [data-slot=editor-rico-conteudo]");
    await ed.click();
    await pg.keyboard.type("## Resultado");            // atalho de Markdown vira título
    await pg.keyboard.press("Enter");
    await pg.keyboard.type("Rodei a varredura e 3 < 5 achados eram críticos.");
    await pg.keyboard.press("Enter");
    await pg.keyboard.type("/taref");                   // menu de blocos
    const menu = pg.locator("[data-slot=menu-editor]"); // desenhado por cima de tudo (portal), fora da janela
    await menu.locator("[data-item=tarefas]").waitFor();
    // Esc com o menu aberto fecha só o menu, não a janela do registro
    await pg.keyboard.press("Escape");
    await menu.waitFor({ state: "detached" });
    await d.locator("[data-slot=editor-registro]").waitFor();
    for (let i = 0; i < 6; i++) await pg.keyboard.press("Backspace");
    await pg.keyboard.type("/taref");
    await menu.locator("[data-item=tarefas]").waitFor();
    await pg.keyboard.press("Enter");
    await pg.keyboard.type("abrir chamado da correção");
    await ed.locator("ul[data-type=taskList] > li input").first().waitFor();
    await pg.keyboard.press("Enter");
    await pg.keyboard.press("Enter");
    // colar um print (PNG de 2x2)
    await pg.evaluate(() => {
      const b64 = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGP8z8DAwMDAxAAAAAYAAfc5cLUAAAAASUVORK5CYII=";
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bin], "image.png", { type: "image/png" }));
      document.querySelector("[data-slot=anotacoes] [data-slot=editor-rico-conteudo]").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await ed.locator("img[data-anexo]").waitFor();
    await pg.waitForFunction(() => { const i = document.querySelector("[data-slot=anotacoes] img[data-anexo]"); return i && i.complete && i.naturalWidth > 0; });
    // colar HTML de uma página: imagem de fora, link perigoso e script não entram
    await pg.keyboard.press("Control+End");
    await pg.evaluate(() => {
      const dt = new DataTransfer();
      dt.setData("text/html", '<p>trecho colado</p><img src="https://exemplo.invalid/pixel.png" onerror="window.__xss=1"><a href="javascript:window.__xss=2">link ruim</a><script>window.__xss=3</script>');
      dt.setData("text/plain", "trecho colado link ruim");
      document.querySelector("[data-slot=anotacoes] [data-slot=editor-rico-conteudo]").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await ed.getByText("trecho colado").waitFor();
    const perigo = await ed.evaluate((e) => ({
      // (o ProseMirror usa um <img class="ProseMirror-separator"> sem endereço como marcador de cursor: esse não conta)
      imgs: [...e.querySelectorAll("img:not(.ProseMirror-separator)")].filter((i) => !(i.getAttribute("src") || "").startsWith("/api/arquivos?p=")).length,
      links: [...e.querySelectorAll("a")].filter((a) => /^javascript:/i.test(a.getAttribute("href") || "")).length,
      scripts: e.querySelectorAll("script").length,
      xss: window.__xss ?? null,
    }));
    afirmar(perigo.imgs === 0 && perigo.links === 0 && perigo.scripts === 0 && perigo.xss === null, "conteúdo perigoso entrou no editor: " + JSON.stringify(perigo));
    await d.getByRole("button", { name: "Salvar registro" }).click();
    await pg.locator("[data-slot=editor-registro]").waitFor({ state: "detached" });

    // o que foi gravado é Markdown, com a imagem apontando para a pasta de anexos
    const reg = (await dados()).tarefas.find((t) => t.id === idTarefa).registros.find((r) => r.titulo === "Evidência da varredura");
    afirmar(/^## Resultado/.test(reg.anotacoes), "o título não foi gravado como Markdown: " + reg.anotacoes.slice(0, 60));
    afirmar(reg.anotacoes.includes("- [ ] abrir chamado da correção"), "a lista de tarefas não foi gravada como Markdown");
    afirmar(/!\[[^\]]*\]\(arquivos\/\d{4}\/[^)]+\.png\)/.test(reg.anotacoes), "a imagem colada não foi gravada como anexo");
    afirmar(!/exemplo\.invalid\/pixel|javascript:/.test(reg.anotacoes), "sobrou endereço perigoso no texto gravado");
    // e aparece formatado na linha do tempo
    const card = pg.locator("[data-slot=registro]", { hasText: "Evidência da varredura" }).first();
    await card.locator("[data-slot=texto] h2", { hasText: "Resultado" }).waitFor();
    await card.getByText("3 < 5 achados").waitFor();
    await card.locator("[data-slot=texto] ul[data-type=taskList]").waitFor();
    await pg.waitForFunction(() => {
      const i = [...document.querySelectorAll("[data-slot=registro] [data-slot=imagem-anexada] img")][0];
      return i && i.complete && i.naturalWidth > 0;
    });
    // clicar na imagem amplia por cima do app: a tela de baixo não muda, e fechar devolve o usuário ao mesmo lugar
    const endereco = pg.url();
    const miniatura = card.locator("[data-slot=imagem-anexada]").first();
    await miniatura.scrollIntoViewIfNeeded();
    const rolagem = () => pg.evaluate(() => [...document.querySelectorAll("*")].filter((e) => e.scrollTop > 0).map((e) => e.scrollTop).join());
    const rolagemAntes = await rolagem();
    await miniatura.click();
    const visor = pg.locator("[data-slot=visor-de-imagem]");
    await visor.waitFor();
    await pg.waitForFunction(() => { const i = document.querySelector("[data-slot=visor-imagem]"); return i && i.complete && i.naturalWidth > 0; });
    afirmar(pg.url() === endereco, "abrir a imagem não pode trocar de tela");
    afirmar((await ctx.pages()).length === 1, "abrir a imagem não pode abrir outra aba");
    afirmar(await card.isVisible(), "a tarefa tem que continuar atrás do visor");
    afirmar((await visor.locator("[data-slot=visor-baixar]").getAttribute("href")).endsWith("&baixar=1"), "o visor não oferece baixar a imagem");
    // um clique na imagem (ou a tecla +) sai do ajuste à janela; 0 volta
    await visor.locator("[data-slot=visor-escala][data-escala=ajustada]").waitFor();
    await visor.locator("[data-slot=visor-imagem]").click();
    await visor.locator('[data-slot=visor-escala][data-escala="1"]').waitFor();
    await pg.keyboard.press("+");
    await visor.locator('[data-slot=visor-escala][data-escala="1.5"]').waitFor();
    await pg.keyboard.press("0");
    await visor.locator("[data-slot=visor-escala][data-escala=ajustada]").waitFor();
    await pg.keyboard.press("Escape");
    await visor.waitFor({ state: "detached" });
    afirmar(pg.url() === endereco, "fechar o visor tem que deixar na mesma tela");
    afirmar((await rolagem()) === rolagemAntes, "fechar o visor mudou a rolagem da tela");
    afirmar(await miniatura.evaluate((el) => el === document.activeElement), "o foco tem que voltar para a imagem que foi aberta");
    // clicar fora da imagem também fecha
    await miniatura.click();
    await visor.waitFor();
    await visor.locator("[data-slot=visor-area]").click({ position: { x: 8, y: 8 } });
    await visor.waitFor({ state: "detached" });
    // no editor, dois cliques na imagem ampliam (um só seleciona)
    await card.locator("[data-slot=registro-menu]").click();
    await pg.getByRole("menuitem", { name: "Editar registro" }).click();
    const noEditor = dialogo().locator("[data-slot=anotacoes] img[data-anexo]").first();
    await noEditor.scrollIntoViewIfNeeded();
    await noEditor.dblclick();
    await visor.waitFor();
    await pg.keyboard.press("Escape");
    await visor.waitFor({ state: "detached" });
    afirmar(await dialogo().locator("[data-slot=anotacoes]").isVisible(), "fechar o visor não pode fechar o editor que estava aberto por baixo");
    await fecharDialogo();
    // o espelho em Markdown aponta para a pasta de anexos ao lado
    pg.off("request", olheiro);
    afirmar(externas.length === 0, "o editor fez chamada externa: " + externas.join(", "));
  });

  await etapa("paleta Ctrl+K abre a tarefa", async () => {
    await pg.goto(B + "/");
    await pg.locator("[data-slot=pagina]").first().waitFor();
    await pg.keyboard.press("Control+k");
    const p = pg.locator("[data-slot=paleta]");
    await p.waitFor();
    await p.locator("[data-slot=command-input]").fill("Onboarding do squad");
    await pg.waitForTimeout(250);
    await pg.keyboard.press("Enter");
    await pg.waitForURL("**/tarefas/" + idTarefa);
  });

  // ---------- moldura: barra lateral e barra superior ----------
  await etapa("fixar a tarefa na barra lateral", async () => {
    const lateral = pg.locator("[data-slot=lateral]");
    // abrir a tarefa já a colocou em "Recentes"
    await lateral.locator("[data-secao=recentes] [data-slot=tarefa-nav]", { hasText: "Onboarding do squad" }).waitFor();
    await pg.getByRole("button", { name: "Mais ações" }).first().click();
    await pg.getByRole("menuitem", { name: "Fixar na barra lateral" }).click();
    const fixada = lateral.locator("[data-secao=fixadas] [data-slot=tarefa-nav]", { hasText: "Onboarding do squad" });
    await fixada.waitFor();
    const d = await (await pg.request.get(B + "/api/dados")).json();
    afirmar(d.tarefas.find((t) => t.id === idTarefa).fixada === true, "a tarefa não foi gravada como fixada");
    // recolher a seção guarda a escolha e esconde as linhas
    await lateral.locator("[data-secao=fixadas] button[aria-expanded]").click();
    await fixada.waitFor({ state: "detached" });
    await lateral.locator("[data-secao=fixadas] button[aria-expanded]").click();
    await fixada.waitFor();
  });

  await etapa("anotar rápido pelo atalho A", async () => {
    await pg.locator("[data-slot=pagina] h1").first().click(); // tira o foco de qualquer campo
    await pg.keyboard.press("a");
    const campo = pg.locator("[data-slot=anotar-tarefa]");
    await campo.waitFor();
    await campo.fill("Conferir o relatório de cobertura");
    // o que foi digitado sobrevive a fechar o balão
    await pg.keyboard.press("Escape");
    await campo.waitFor({ state: "detached" });
    await pg.locator("[data-slot=ferramenta-anotar]").click();
    afirmar((await campo.inputValue()) === "Conferir o relatório de cobertura", "o texto do anotar rápido se perdeu ao fechar");
    await campo.press("Enter");
    await ateOsDados((d) => d.tarefas.some((t) => t.titulo === "Conferir o relatório de cobertura" && t.status === "a_fazer"), "o anotar rápido não criou a tarefa");
    // agora uma nota, que vira folha do bloco de notas
    await pg.getByRole("radio", { name: "Nota" }).click();
    await pg.locator("[data-slot=anotar-nota]").fill("lembrar de pedir o acesso ao painel\nfalar com o time de plataforma");
    await pg.keyboard.press("Control+Enter");
    await ateOsDados((d) => d.notas.items.some((n) => !n.arquivadaEm && n.texto.startsWith("lembrar de pedir o acesso")), "o anotar rápido não criou a folha");
    await pg.keyboard.press("Escape");
  });

  await etapa("foco de hoje na barra superior", async () => {
    await pg.locator("[data-slot=ferramenta-foco]").click();
    await pg.getByText("Foco de hoje", { exact: true }).last().waitFor();
    await pg.getByRole("button", { name: /Começar o dia|Rever o plano/ }).last().waitFor();
    await pg.keyboard.press("Escape");
    // a ficha da agenda mostra só o dia; a hora fica dentro do balão
    afirmar(!/\d{2}:\d{2}/.test(await pg.locator("[data-slot=ferramenta-agenda]").innerText()), "a ficha da agenda voltou a mostrar a hora");
    await pg.locator("[data-slot=ferramenta-agenda]").click();
    await pg.getByRole("group", { name: "Escolher um dia" }).waitFor();
    afirmar(/^\d{2}:\d{2}$/.test((await pg.locator("[data-slot=agenda-hora]").innerText()).trim()), "a hora não apareceu dentro do balão da agenda");
    await pg.keyboard.press("Escape");
  });

  // ---------- modelos de tarefa, sessão de foco e diário ----------
  let idDoModelo = "";
  await etapa("modelo de tarefa: salvar de uma tarefa e criar outra por ele", async () => {
    await pg.goto(B + "/tarefas/" + idTarefa);
    await pg.locator("[data-slot=pagina]").first().waitFor();
    await pg.getByRole("button", { name: "Mais ações" }).first().click();
    await pg.getByRole("menuitem", { name: "Salvar como modelo..." }).click();
    const form = pg.locator("[data-slot=form-modelo]");
    await form.waitFor();
    // os passos da tarefa de origem já vêm listados
    const passos = (await pg.getByLabel("Passos de sempre").inputValue()).split("\n").filter(Boolean);
    afirmar(passos.length >= 3 && passos.some((p) => p.startsWith("Enviar documentação")), "o modelo não trouxe os passos da tarefa: " + passos.join(" | "));
    await pg.getByLabel("Nome do modelo").fill("Levar a Ferramenta X para um squad");
    await pg.getByLabel("Título sugerido").fill("Onboarding do squad ... na Ferramenta X");
    await pg.getByLabel("Prazo sugerido em dias").fill("30");
    await pg.locator("[data-slot=salvar-modelo]").click();
    await form.waitFor({ state: "detached" });
    afirmar((await dados()).modelos.items.length === 1, "o modelo não foi gravado");

    await pg.locator("[data-slot=pagina] h1").first().click();
    await pg.keyboard.press("n");
    await pg.locator("[data-slot=form-tarefa]").waitFor();
    // a última escolha (aberto) foi lembrada: "Mais opções" já abre
    await pg.locator("[data-slot=form-tarefa] [data-slot=mais-opcoes][data-aberto]").waitFor();
    await pg.locator("[data-slot=escolher-modelo]", { hasText: "Levar a Ferramenta X" }).click();
    // o "..." do título sugerido já vem selecionado: é só digitar o que muda
    await pg.waitForFunction(() => {
      const c = document.querySelector("[data-slot=form-tarefa] input[aria-label='Título da tarefa']");
      return c && document.activeElement === c && c.value.slice(c.selectionStart, c.selectionEnd) === "...";
    });
    await pg.keyboard.type("de Crédito");
    afirmar((await pg.getByLabel("Título da tarefa").inputValue()) === "Onboarding do squad de Crédito na Ferramenta X", "digitar por cima do ... não deu o título esperado");
    const caixas = pg.locator("[data-slot=passos-do-modelo] [data-slot=checkbox]");
    afirmar((await caixas.count()) === passos.length, "os passos do modelo não apareceram no formulário");
    await caixas.last().click(); // este não vale para a tarefa nova
    await pg.getByRole("button", { name: "Salvar", exact: true }).click();
    await pg.waitForURL((u) => /\/tarefas\/t/.test(u.pathname) && !u.pathname.endsWith(idTarefa));
    idDoModelo = new URL(pg.url()).pathname.split("/").pop();
    await pg.locator("[data-slot=registro]", { hasText: "Passos do modelo" }).first().waitFor();
    const d = await dados();
    const nova = d.tarefas.find((t) => t.id === idDoModelo);
    afirmar(nova.titulo === "Onboarding do squad de Crédito na Ferramenta X" && !!nova.prazo, "a tarefa do modelo não veio com título e prazo");
    const abertos = nova.registros.flatMap((r) => r.proximosPassos);
    afirmar(abertos.length === passos.length - 1 && abertos.every((p) => !p.feito), "os passos do modelo não entraram em aberto: " + abertos.length);
    afirmar(d.modelos.items[0].usos === 1, "o uso do modelo não foi contado");
  });

  await etapa("sessão de foco: começar, encerrar e registrar", async () => {
    await pg.getByRole("button", { name: "Mais ações" }).first().click();
    await pg.getByRole("menuitem", { name: "Sessão de foco" }).hover();
    await pg.getByRole("menuitem", { name: "15 minutos" }).click();
    const ficha = pg.locator("[data-slot=sessao-foco]");
    await ficha.waitFor();
    await pg.waitForFunction(() => /foco · Nexo$/.test(document.title));
    // sobrevive a recarregar a página
    await pg.reload();
    await ficha.waitFor();
    await ficha.click();
    await pg.locator("[data-slot=encerrar-sessao]").click();
    const nota = pg.locator("[data-slot=nota-sessao]");
    await nota.fill("Montei o cronograma e pedi os acessos.");
    // fechar a janela não joga fora o que foi escrito
    await pg.keyboard.press("Escape");
    await nota.waitFor({ state: "detached" });
    await ficha.click();
    await pg.locator("[data-slot=encerrar-sessao]").click();
    afirmar((await nota.inputValue()) === "Montei o cronograma e pedi os acessos.", "o texto da sessão se perdeu ao fechar a janela");
    await pg.locator("[data-slot=registrar-sessao]").click();
    await ficha.waitFor({ state: "detached" });
    await pg.locator("[data-slot=registro]", { hasText: "Sessão de foco" }).first().waitFor();
    const r = (await dados()).tarefas.find((t) => t.id === idDoModelo).registros.at(-1);
    afirmar(r.tipo === "atividade" && r.duracaoMin >= 1 && r.anotacoes === "Montei o cronograma e pedi os acessos.", "a sessão não virou atividade com duração");
    await pg.locator("[data-slot=tempo-em-foco]").waitFor();
  });

  // ---------- modo reunião ----------
  await etapa("modo reunião: pauta, captura, rascunho que sobrevive ao F5, salvar e ata", async () => {
    const antes = (await dados()).tarefas.find((t) => t.id === idDoModelo);
    const abertos = antes.registros.flatMap((r) => r.proximosPassos.filter((p) => !p.feito).map((p) => `${r.id}:${p.id}`));
    afirmar(abertos.length > 0, "a tarefa do modelo deveria ter passos em aberto para a pauta");
    await pg.locator("[data-slot=modo-reuniao]").click();
    await pg.locator("[data-slot=reuniao]").waitFor();
    afirmar((await pg.locator("[data-slot=pauta] [data-slot=passo]").count()) === abertos.length, "a pauta não trouxe os passos em aberto da tarefa");
    afirmar(await pg.locator("[data-slot=encerrar-reuniao]").isDisabled(), "reunião em branco não deveria poder ser salva");
    await pg.getByLabel("Título da reunião").fill("Alinhamento do onboarding");
    await pg.locator("[data-slot=comecar-reuniao]").click();
    await pg.locator("[data-slot=relogio-reuniao]").waitFor();
    await pg.locator("[data-slot=notas-da-reuniao] [data-slot=editor-rico-conteudo]").click();
    await pg.keyboard.type("Passamos pelo cronograma.");
    await pg.keyboard.press("Alt+1");
    await pg.keyboard.type("Começar pelo squad de Pagamentos");
    await pg.keyboard.press("Enter");
    await pg.locator("[data-slot=decisao-capturada]").waitFor();
    await pg.keyboard.press("Alt+2");
    await pg.keyboard.type("Enviar o convite da próxima conversa");
    await pg.keyboard.press("Enter");
    await pg.locator("[data-slot=passo-capturado]").waitFor();
    await pg.getByLabel("Responsável pelo passo").fill("Marina");
    await pg.locator("[data-slot=pauta] [data-slot=passo] button[role=checkbox]").first().click();
    // nada vai para a tarefa antes de encerrar
    afirmar((await dados()).tarefas.find((t) => t.id === idDoModelo).registros.length === antes.registros.length, "a reunião gravou na tarefa antes de ser encerrada");
    // F5 no meio da reunião: tudo volta
    await pg.reload();
    await pg.locator("[data-slot=passo-capturado]").waitFor();
    afirmar((await pg.getByLabel("Título da reunião").inputValue()) === "Alinhamento do onboarding", "o título da reunião se perdeu no F5");
    afirmar((await pg.locator("[data-slot=decisao-capturada]").count()) === 1, "a decisão capturada se perdeu no F5");
    afirmar((await pg.locator("[data-slot=notas-da-reuniao]").innerText()).includes("Passamos pelo cronograma."), "as anotações da reunião se perderam no F5");
    afirmar((await pg.locator("[data-slot=pauta] [data-slot=passo][data-feito]").count()) === 1, "o passo marcado como resolvido se perdeu no F5");
    await pg.locator("[data-slot=relogio-reuniao]").waitFor();
    // sair da tela também não perde: a tarefa avisa e leva de volta
    await pg.goto(`${B}/tarefas/${idDoModelo}`);
    await pg.locator("[data-slot=reuniao-aviso]").getByRole("link", { name: "Continuar" }).click();
    await pg.locator("[data-slot=reuniao]").waitFor();
    // o que ficou digitado sem Enter também entra
    await pg.locator("[data-slot=novo-passo]").fill("Revisar os acessos");
    await pg.locator("[data-slot=encerrar-reuniao]").click();
    const ata = await pg.locator("[data-slot=ata]").innerText();
    for (const trecho of ["Ata: Alinhamento do onboarding", "Decisões:", "- Começar pelo squad de Pagamentos", "- Enviar o convite da próxima conversa (responsável: Marina)", "- Revisar os acessos", "Pendências resolvidas:", "Passamos pelo cronograma."])
      afirmar(ata.includes(trecho), `a ata não tem "${trecho}":\n${ata}`);
    const depois = (await dados()).tarefas.find((t) => t.id === idDoModelo);
    const reg = depois.registros.at(-1);
    afirmar(reg.tipo === "reuniao" && reg.titulo === "Alinhamento do onboarding" && /^\d\d:\d\d$/.test(reg.hora || ""), "a reunião não virou registro de reunião com hora");
    afirmar(reg.decisoes === "- Começar pelo squad de Pagamentos", "as decisões não foram para o registro");
    afirmar(reg.proximosPassos.length === 2 && reg.proximosPassos[0].responsavel === "Marina" && reg.proximosPassos.every((p) => !p.feito), "os próximos passos não foram para o registro");
    afirmar(reg.anotacoes.includes("Passamos pelo cronograma."), "as anotações não foram para o registro");
    const feitos = depois.registros.flatMap((r) => r.proximosPassos.filter((p) => p.feito).map((p) => `${r.id}:${p.id}`));
    afirmar(abertos.filter((k) => feitos.includes(k)).length === 1, "o passo resolvido na reunião não foi concluído (ou concluiu mais de um)");
    afirmar((await pg.evaluate((id) => localStorage.getItem("nexo:reuniao:" + id), idDoModelo)) === null, "o rascunho da reunião ficou no navegador depois de salvar");
    await pg.locator("[data-slot=copiar-ata]").click();
    afirmar((await pg.evaluate(() => navigator.clipboard.readText())).startsWith("Ata: Alinhamento do onboarding"), "a ata não foi para a área de transferência");
    await pg.getByRole("link", { name: "Ver na linha do tempo" }).click();
    await pg.locator("[data-slot=registro]", { hasText: "Alinhamento do onboarding" }).first().waitFor();
    afirmar((await pg.locator("[data-slot=reuniao-aviso]").count()) === 0, "o aviso de reunião não salva continuou depois de salvar");
  });

  await etapa("modo reunião: transcrição do Teams organizada pelo Copilot entra na captura", async () => {
    await pg.goto(`${B}/tarefas/${idDoModelo}/reuniao`);
    await pg.locator("[data-slot=reuniao]").waitFor();
    await pg.locator("[data-slot=abrir-transcricao]").click();
    await pg.locator("[data-slot=transcricao-colada]").fill("Marina  0:12\nBom dia, vamos falar do pipeline.\n\nBruno  0:40\nFicou decidido ligar o gate em dezembro.\n");
    afirmar((await pg.locator("[data-slot=resumo-transcricao]").innerText()).includes("Falaram: Marina, Bruno"), "a transcrição não foi lida (quem falou)");
    await pg.locator("[data-slot=copiar-parte]").click();
    const prompt = await pg.evaluate(() => navigator.clipboard.readText());
    afirmar(prompt.includes("## PASSOS CONCLUÍDOS") && prompt.includes("Marina: Bom dia"), "o prompt da transcrição não tem o formato ou a fala");
    await pg.locator("[data-slot=resposta-transcricao]").fill("## RESUMO\n- Pipeline discutido.\n## DECISÕES\n- Ligar o gate em dezembro\n## PRÓXIMOS PASSOS\n- Configurar o scan noturno (responsável: Bruno)\n## IMPEDIMENTOS\nNenhum\n## PARTICIPANTES\n- Marina\n- Bruno\n## PASSOS CONCLUÍDOS\nNenhum");
    await pg.locator("[data-slot=trazer-transcricao]").click();
    await pg.locator("[data-slot=decisao-capturada]", { hasText: "Ligar o gate em dezembro" }).waitFor();
    await pg.locator("[data-slot=passo-capturado]", { hasText: "Configurar o scan noturno" }).waitFor();
    const notas = await pg.locator("[data-slot=notas-da-reuniao]").innerText();
    afirmar(notas.includes("Resumo da transcrição") && notas.includes("Transcrição completa"), "o resumo e o link da transcrição não entraram nas anotações");
    afirmar((await dados()).tarefas.find((t) => t.id === idDoModelo).registros.every((r) => !r.decisoes.includes("Ligar o gate")), "a transcrição gravou na tarefa antes de encerrar a reunião");
    // descarta: nada disso era para ficar
    await pg.getByRole("button", { name: "Descartar reunião" }).click();
    await pg.getByRole("button", { name: "Descartar", exact: true }).click();
    await pg.locator("[data-slot=propriedades]").waitFor();
  });

  await etapa("diário mostra o que aconteceu hoje", async () => {
    await pg.locator("[data-slot=pagina] h1").first().click();
    await pg.keyboard.press("g");
    await pg.keyboard.press("d");
    await pg.waitForURL("**/diario");
    const hojeIso = await pg.evaluate(() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    });
    const dia = pg.locator(`[data-slot=dia-diario][data-data="${hojeIso}"]`);
    await dia.locator("[data-slot=evento-diario]", { hasText: "Sessão de foco" }).waitFor();
    await dia.locator("[data-slot=evento-diario]", { hasText: "Cobrei Marina" }).waitFor();
    afirmar((await pg.locator(`[data-slot=dia-mapa][data-data="${hojeIso}"]`).getAttribute("data-nivel")) !== "0", "o mapa de atividade não marcou o dia de hoje");
    // só os passos concluídos
    await pg.getByRole("radio", { name: "Passos feitos" }).click();
    await dia.locator("[data-slot=evento-diario][data-tipo=passo]").first().waitFor();
    afirmar((await dia.locator("[data-slot=evento-diario]:not([data-tipo=passo])").count()) === 0, "o filtro de passos deixou passar outro tipo de evento");
    // copiar o que está na tela
    await pg.getByRole("radio", { name: "Tudo" }).click();
    await pg.locator("[data-slot=copiar-diario]").click();
    const texto = await pg.evaluate(() => navigator.clipboard.readText());
    afirmar(texto.includes("Sessão de foco") && texto.includes("Cobrei Marina"), "o texto copiado do diário veio incompleto");
    // clicar num dia do mapa mostra só ele
    await pg.locator(`[data-slot=dia-mapa][data-data="${hojeIso}"]`).click();
    await pg.locator("[data-slot=dia-escolhido]").waitFor();
    afirmar((await pg.locator("[data-slot=dia-diario]").count()) === 1, "escolher um dia no mapa não filtrou o diário");
  });

  // ---------- páginas de conhecimento e links internos ----------
  await etapa("páginas: escrever, citar uma tarefa com @ e ver quem aponta para ela", async () => {
    await pg.locator("[data-slot=pagina] h1").first().click();
    await pg.keyboard.press("g");
    await pg.keyboard.press("a");
    await pg.waitForURL("**/paginas");
    await pg.locator("[data-slot=nova-pagina]").click();
    await pg.getByLabel("Título da página").fill("Como pedir exceção de vulnerabilidade");
    const ed = pg.locator("[data-slot=texto-da-pagina] [data-slot=editor-rico-conteudo]");
    await ed.click();
    await pg.keyboard.type("O passo a passo nasceu no ");
    await pg.keyboard.type("@Onboarding do squad Pag");
    const menu = pg.locator("[data-slot=menu-editor]");
    await menu.locator("[role=option]", { hasText: "Onboarding do squad Pagamentos" }).first().waitFor();
    await pg.keyboard.press("Enter");
    await ed.locator('a[href="nexo:tarefa/' + idTarefa + '"]').waitFor();
    await pg.keyboard.type("e quem aprova é a ");
    await pg.keyboard.type("@Marina");
    await menu.locator("[role=option]", { hasText: "Marina" }).first().waitFor();
    await pg.keyboard.press("Enter");
    await pg.locator("[data-slot=pagina-situacao][data-situacao=salvo]").waitFor();
    const d = await dados();
    afirmar(d.paginas.items.length === 1, "a página não foi gravada sozinha");
    const p = d.paginas.items[0];
    afirmar(p.texto.includes("](nexo:tarefa/" + idTarefa + ")") && /\]\(nexo:pessoa\/Marina/.test(p.texto), "as citações não foram gravadas como links internos: " + p.texto);
    // a tarefa citada mostra quem aponta para ela, e o link leva de volta à página
    await pg.goto(B + "/tarefas/" + idTarefa);
    const citacao = pg.locator("[data-slot=citacoes] [data-slot=citacao]", { hasText: "Como pedir exceção" });
    await citacao.waitFor();
    await citacao.click();
    await pg.waitForURL("**/paginas");
    await pg.locator("[data-slot=item-pagina][data-ativa]", { hasText: "Como pedir exceção" }).waitFor();
    // a busca acha a página pelo texto
    await pg.goto(B + "/busca?q=" + encodeURIComponent("passo a passo nasceu"));
    await pg.locator("[data-slot=resultado][data-tipo=pagina]", { hasText: "Como pedir exceção" }).waitFor();
  });

  // ---------- documentação: árvore, abas, modelos, [[, leitura, quadro e lista ----------
  await etapa("documentação: modelo, subpágina, [[ que liga e cria, árvore, abas e busca por seção", async () => {
    await pg.goto(B + "/paginas");
    await pg.locator("[data-slot=explorador]").waitFor();
    const idDe = async (titulo) => (await dados()).paginas.items.find((p) => p.titulo === titulo)?.id;
    const idExcecao = await idDe("Como pedir exceção de vulnerabilidade");

    // página nova a partir de um modelo
    await pg.locator("[data-slot=nova-de-modelo]").click();
    await pg.locator("[data-modelo=guia]").click();
    const titulo = pg.getByLabel("Título da página");
    await pg.waitForFunction(() => document.querySelector("[data-slot=titulo-da-pagina]")?.value === "Como fazer ...");
    await titulo.fill("Guia do scan");
    await pg.locator("[data-slot=pagina-situacao][data-situacao=salvo]").waitFor();
    const idGuia = await idDe("Guia do scan");
    afirmar(idGuia, "a página do modelo não foi gravada com o título novo");
    const guia = (await dados()).paginas.items.find((p) => p.id === idGuia);
    afirmar(guia.icone === "lista" && guia.texto.includes("## Antes de começar") && guia.estado === "rascunho", "o modelo não trouxe ícone, texto e estado");

    // página dentro da página, e nela "[[" liga a uma que existe e cria uma que não existe
    await pg.locator("[data-slot=nova-subpagina]").click();
    await pg.waitForFunction(() => document.querySelector("[data-slot=titulo-da-pagina]")?.value === "");
    await titulo.fill("Instalar o agente");
    afirmar((await pg.locator("[data-slot=caminho-da-pagina]").innerText()).includes("Guia do scan"), "o caminho da página não mostra a página mãe");
    const ed = pg.locator("[data-slot=texto-da-pagina] [data-slot=editor-rico-conteudo]");
    await ed.click();
    await pg.keyboard.type("Antes, veja [[Como pedir exce");
    const menu = pg.locator("[data-slot=menu-editor]");
    await menu.locator("[role=option]", { hasText: "Como pedir exceção de vulnerabilidade" }).first().waitFor();
    await pg.keyboard.press("Enter");
    await ed.locator(`a[href="nexo:pagina/${idExcecao}"]`).waitFor();
    await pg.keyboard.type("e depois [[Lista de agentes homologados");
    await menu.locator("[data-item=nova]").waitFor();
    afirmar((await menu.locator("[role=option]").count()) === 1, "o menu de [[ ofereceu página errada para um título que não existe");
    await pg.keyboard.press("Enter");
    await pg.locator("[data-slot=pagina-situacao][data-situacao=salvo]").waitFor();
    await ateOsDados((d) => d.paginas.items.some((p) => p.titulo === "Lista de agentes homologados"), "o [[ não criou a página");
    let d = await dados();
    const instalar = d.paginas.items.find((p) => p.titulo === "Instalar o agente");
    const criada = d.paginas.items.find((p) => p.titulo === "Lista de agentes homologados");
    afirmar(instalar.paiId === idGuia, "a subpágina não ficou dentro da página mãe");
    afirmar(criada && criada.paiId === instalar.id, "a página criada por [[ não nasceu dentro da página em que foi citada");
    afirmar(instalar.texto.includes(`](nexo:pagina/${idExcecao})`) && instalar.texto.includes(`](nexo:pagina/${criada.id})`), "os links de [[ não foram gravados: " + instalar.texto);

    // árvore: níveis, recolher e abrir
    const item = (id) => pg.locator(`[data-slot=item-pagina][data-id="${id}"]`);
    afirmar((await item(instalar.id).getAttribute("data-nivel")) === "1" && (await item(criada.id).getAttribute("data-nivel")) === "2", "a árvore não mostra os níveis certos");
    await item(idGuia).getByRole("button", { name: "Recolher" }).click();
    await item(instalar.id).waitFor({ state: "detached" });
    await item(idGuia).getByRole("button", { name: "Abrir" }).click();
    await item(instalar.id).waitFor();

    // abas: cada página aberta ganha uma, e fechar tira
    await item(criada.id).click();
    await pg.locator(`[data-slot=aba-de-pagina][data-id="${criada.id}"][data-ativa]`).waitFor();
    const antes = await pg.locator("[data-slot=aba-de-pagina]").count();
    afirmar(antes >= 3, `esperava pelo menos 3 abas abertas, achei ${antes}`);
    await pg.locator(`[data-slot=aba-de-pagina][data-id="${criada.id}"] [data-slot=fechar-aba]`).click();
    await pg.waitForFunction((n) => document.querySelectorAll("[data-slot=aba-de-pagina]").length === n - 1, antes);
    // as abas voltam depois de recarregar
    await pg.reload();
    await pg.locator(`[data-slot=aba-de-pagina][data-id="${instalar.id}"]`).waitFor();

    // busca dentro da documentação: acha pela seção e abre nela
    await pg.locator("[data-slot=busca-paginas]").fill("resultado esperado");
    const achada = pg.locator("[data-slot=pagina-achada]", { hasText: "Guia do scan" });
    await achada.locator("[data-slot=trecho-achado]", { hasText: "Como saber se deu certo" }).click();
    await pg.locator(`[data-slot=editor-pagina][data-id="${idGuia}"]`).waitFor();
    await pg.locator("[data-slot=busca-paginas]").fill("");

    // arrastar na árvore: "Como pedir exceção" vai para dentro de "Guia do scan"
    const origem = await item(idExcecao).boundingBox();
    const destino = await item(idGuia).boundingBox();
    await pg.mouse.move(origem.x + 60, origem.y + origem.height / 2);
    await pg.mouse.down();
    await pg.mouse.move(origem.x + 70, origem.y + origem.height / 2 + 8, { steps: 4 });
    await pg.mouse.move(destino.x + 90, destino.y + destino.height / 2 + 4, { steps: 12 });
    await pg.mouse.up();
    await ateOsDados((d) => d.paginas.items.find((p) => p.id === idExcecao)?.paiId === idGuia, "arrastar não pôs a página dentro da outra");
    // a tela acompanha quando a resposta da gravação chega: espera por ela, em vez de olhar no mesmo instante
    await pg.locator(`[data-slot=item-pagina][data-id="${idExcecao}"][data-nivel="1"]`).waitFor();
    d = await dados();
    afirmar(d.paginas.items.length === 4, "arrastar mudou a quantidade de páginas");

    // ---- reorganizar sem tirar tudo do lugar (3.24.2): Guia > [Instalar > [Lista], Exceção] ----
    const filhas = (dd, mae) => dd.paginas.items.filter((p) => (p.paiId ?? null) === mae && !p.arquivadaEm).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)).map((p) => p.id);
    // arrastar para o terço de cima de uma linha põe ANTES dela, com a linha guia e o destino escrito
    {
      const o = await item(idExcecao).boundingBox();
      const alvo = await item(instalar.id).boundingBox();
      await pg.mouse.move(o.x + 60, o.y + o.height / 2);
      await pg.mouse.down();
      await pg.mouse.move(o.x + 70, o.y + o.height / 2 - 8, { steps: 4 });
      await pg.mouse.move(alvo.x + 90, alvo.y + 4, { steps: 12 });
      await pg.locator("[data-slot=soltar-antes]").waitFor();
      const escrito = await pg.locator("[data-slot=destino-do-arrasto]").innerText();
      afirmar(escrito.includes("antes de") && escrito.includes("Instalar o agente"), "o arrasto não disse para onde a página ia: " + escrito);
      await pg.mouse.up();
    }
    await ateOsDados((dd) => filhas(dd, idGuia).join() === [idExcecao, instalar.id].join(), "soltar no terço de cima não pôs a página antes da outra");
    // no terço de baixo de uma página fechada, a arrastada vai DEPOIS dela (aberta, viraria a primeira de dentro)
    {
      await pg.waitForTimeout(200); // o explorador (e o dnd-kit) ignora cliques logo depois de soltar um arrasto
      await item(instalar.id).getByRole("button", { name: "Recolher" }).click();
      await item(criada.id).waitFor({ state: "detached" });
      const o = await item(idExcecao).boundingBox();
      const alvo = await item(instalar.id).boundingBox();
      await pg.mouse.move(o.x + 60, o.y + o.height / 2);
      await pg.mouse.down();
      await pg.mouse.move(o.x + 70, o.y + o.height / 2 + 8, { steps: 4 });
      await pg.mouse.move(alvo.x + 90, alvo.y + alvo.height - 4, { steps: 12 });
      await pg.locator("[data-slot=soltar-depois]").waitFor();
      afirmar((await pg.locator("[data-slot=destino-do-arrasto]").innerText()).includes("depois de"), "o terço de baixo não disse depois de");
      await pg.mouse.up();
      await ateOsDados((dd) => filhas(dd, idGuia).join() === [instalar.id, idExcecao].join(), "soltar no terço de baixo não pôs a página depois da outra");
      await pg.waitForTimeout(200);
      await item(instalar.id).getByRole("button", { name: "Abrir" }).click();
      await item(criada.id).waitFor();
    }
    // pelo teclado: Alt+↑ sobe entre as irmãs, Alt+Shift+← tira de dentro da mãe, Ctrl Z volta; o foco fica na página
    await pg.waitForTimeout(200); // o explorador ignora cliques logo depois de soltar um arrasto
    await item(idExcecao).locator("[data-slot=nome-pagina]").focus();
    await pg.keyboard.press("Alt+ArrowUp");
    await ateOsDados((dd) => filhas(dd, idGuia).join() === [idExcecao, instalar.id].join(), "Alt+↑ não subiu a página");
    await pg.waitForFunction((id) => document.activeElement?.closest("[data-slot=item-pagina]")?.getAttribute("data-id") === id, idExcecao);
    await pg.keyboard.press("Alt+Shift+ArrowLeft");
    await ateOsDados((dd) => filhas(dd, null).join() === [idGuia, idExcecao].join(), "Alt+Shift+← não pôs a página logo depois da mãe");
    await pg.waitForFunction((id) => document.activeElement?.closest("[data-slot=item-pagina]")?.getAttribute("data-id") === id, idExcecao);
    // o disco fica certo um instante antes de a tela registrar a volta deste movimento: um Ctrl Z nesse
    // intervalo desfaz o movimento anterior (o Alt+↑). Uma pessoa não aperta tão rápido.
    await pg.waitForTimeout(300);
    await pg.keyboard.press("Control+z");
    await ateOsDados((dd) => filhas(dd, idGuia).join() === [idExcecao, instalar.id].join(), "Ctrl Z não desfez o movimento feito pelo teclado");
    // pelo menu: Mover > Para dentro de outra página... (a janela não oferece a própria página)
    const abrirMover = async (id) => {
      // o menu anterior some com uma animação curta: abrir outro antes disso deixa dois na tela por um instante
      await pg.locator("[data-slot=menu-mover-pagina]").first().waitFor({ state: "detached" });
      await item(id).click({ button: "right" });
      await pg.locator("[data-slot=menu-mover-pagina]").hover();
      await pg.locator("[data-acao=pagina-acima]").waitFor();
    };
    await abrirMover(idExcecao);
    await pg.locator("[data-acao=pagina-mover-para]").click();
    const janela = pg.locator("[data-slot=mover-pagina]");
    await janela.waitFor();
    afirmar((await janela.locator(`[data-destino="${idExcecao}"]`).count()) === 0, "a janela de mover ofereceu a própria página como destino");
    await janela.locator("input").fill("instalar");
    await janela.locator(`[data-destino="${instalar.id}"]`).click();
    await ateOsDados((dd) => filhas(dd, instalar.id).join() === [criada.id, idExcecao].join(), "a janela de mover não pôs a página no fim da escolhida");
    // Ordenar as de dentro de A a Z: "Como pedir exceção" vem antes de "Lista de agentes homologados"
    await abrirMover(instalar.id);
    await pg.locator("[data-acao=ordenar-dentro]").click();
    await ateOsDados((dd) => filhas(dd, instalar.id).join() === [idExcecao, criada.id].join(), "ordenar de A a Z não pôs as de dentro em ordem");
    // Para fora: logo depois da mãe, que deixa a árvore como estava antes destes passos
    await abrirMover(idExcecao);
    await pg.locator("[data-acao=pagina-fora]").click();
    await ateOsDados((dd) => filhas(dd, idGuia).join() === [instalar.id, idExcecao].join(), "Mover > Para fora não pôs a página logo depois da mãe");
    d = await dados();
    afirmar(d.paginas.items.length === 4, "reorganizar mudou a quantidade de páginas");
  });

  await etapa("documentação: ler com sumário, favoritar, quadro por estado, lista e arquivar", async () => {
    const d0 = await dados();
    const guia = d0.paginas.items.find((p) => p.titulo === "Guia do scan");
    await pg.locator(`[data-slot=item-pagina][data-id="${guia.id}"]`).click();
    const visao = pg.locator(`[data-slot=editor-pagina][data-id="${guia.id}"]`);
    await visao.waitFor();
    // modo leitura: títulos com âncora, sumário ao lado, anterior e próxima
    await pg.getByRole("radio", { name: "Ler" }).click();
    await pg.locator(`[data-slot=editor-pagina][data-id="${guia.id}"][data-modo=ler]`).waitFor();
    afirmar((await visao.locator("[data-slot=corpo-da-pagina] h2[id=antes-de-comecar]").count()) === 1, "o título não ganhou âncora no modo leitura");
    afirmar((await visao.locator("[data-slot=texto-da-pagina]").count()) === 0, "o editor continuou na tela no modo leitura");
    const itens = await visao.locator("[data-slot=item-do-sumario]").allInnerTexts();
    afirmar(itens.includes("Antes de começar") && itens.includes("Se der errado") && itens.length >= 6, "o sumário não lista os títulos da página: " + itens.join(" | "));
    afirmar((await visao.locator("[data-slot=paginas-de-dentro] button").count()) === 2, "a página não lista as páginas de dentro dela");
    await visao.locator("[data-slot=vizinhas]").waitFor();
    await pg.getByRole("radio", { name: "Editar" }).click();
    await visao.locator("[data-slot=texto-da-pagina]").waitFor();
    // só de abrir e trocar de modo, o texto não muda (o editor não regrava o Markdown do jeito dele)
    await pg.waitForTimeout(1800);
    afirmar((await dados()).paginas.items.find((p) => p.id === guia.id).texto === guia.texto, "abrir a página no editor mudou o texto guardado");

    // favorita aparece no topo do explorador
    await pg.locator("[data-slot=favoritar-pagina]").click();
    await pg.locator(`[data-slot=item-favorita][data-id="${guia.id}"]`).waitFor();

    // quadro: arrastar o cartão para "Pronta" muda o estado
    await pg.getByRole("radio", { name: "Quadro" }).click();
    await pg.locator("[data-slot=quadro-de-paginas]").waitFor();
    afirmar((await pg.locator("[data-slot=cartao-de-pagina]").count()) === 4, "o quadro não mostra um cartão por página");
    const cartao = await pg.locator(`[data-slot=cartao-de-pagina][data-id="${guia.id}"]`).boundingBox();
    const coluna = await pg.locator("[data-slot=coluna-de-paginas][data-estado=publicada]").boundingBox();
    await pg.mouse.move(cartao.x + 40, cartao.y + 20);
    await pg.mouse.down();
    await pg.mouse.move(cartao.x + 60, cartao.y + 30, { steps: 4 });
    await pg.mouse.move(coluna.x + coluna.width / 2, coluna.y + 120, { steps: 14 });
    await pg.mouse.up();
    await ateOsDados((d) => d.paginas.items.find((p) => p.id === guia.id)?.estado === "publicada", "arrastar no quadro não mudou o estado");
    await pg.locator(`[data-slot=coluna-de-paginas][data-estado=publicada] [data-slot=cartao-de-pagina][data-id="${guia.id}"]`).waitFor();

    // lista: filtra, ordena e abre
    // O dnd-kit engole qualquer clique da página nos 50 ms depois de soltar um cartão (é como ele evita o clique
    // do próprio arrasto). Ninguém clica tão rápido, mas o teste clicava: numa máquina rápida, o "Lista" abaixo
    // caía nessa janela e a visão não trocava. Espera a janela passar.
    await pg.waitForTimeout(150);
    await pg.getByRole("radio", { name: "Lista" }).click();
    await pg.locator("[data-slot=lista-de-paginas]").waitFor();
    afirmar((await pg.locator("[data-slot=linha-de-pagina]").count()) === 4, "a lista não mostra todas as páginas");
    await pg.getByLabel("Filtrar a lista de páginas").fill("pronta");
    await pg.waitForFunction(() => document.querySelectorAll("[data-slot=linha-de-pagina]").length === 1);
    await pg.locator("[data-slot=linha-de-pagina]").first().click();
    await pg.locator(`[data-slot=editor-pagina][data-id="${guia.id}"]`).waitFor();

    // arquivar leva junto o que está dentro; desarquivar traz a página de volta
    await pg.locator("[data-slot=editor-pagina]").getByRole("button", { name: "Mais ações da página" }).click();
    await pg.getByRole("menuitem", { name: "Arquivar" }).click();
    await pg.locator("[data-slot=ver-arquivadas]").waitFor();
    let d = await dados();
    afirmar(d.paginas.items.filter((p) => p.arquivadaEm).length === 4, "arquivar a página mãe não levou as páginas de dentro");
    afirmar((await pg.locator("[data-slot=arvore-de-paginas] [data-slot=item-pagina]").count()) === 0, "páginas arquivadas continuaram na árvore");
    for (const p of d.paginas.items) await pg.request.put(`${B}/api/paginas`, { data: { items: (await dados()).paginas.items.map((x) => ({ ...x, arquivadaEm: null })), revEsperada: (await (await pg.request.get(B + "/api/dados")).json()).paginas.rev } }).then(() => p);
    await pg.reload();
    await pg.locator("[data-slot=arvore-de-paginas] [data-slot=item-pagina]").first().waitFor();
    d = await dados();
    afirmar(d.paginas.items.every((p) => !p.arquivadaEm) && d.paginas.items.find((p) => p.titulo === "Instalar o agente").paiId === guia.id, "desarquivar perdeu a árvore");
  });

  // ---------- componentes do documento ----------
  await etapa("componentes: destaque, índice, código com linguagem, anexo e cartão vivo", async () => {
    await pg.goto(B + "/paginas");
    await pg.locator("[data-slot=nova-pagina]").click();
    const titulo = pg.getByLabel("Título da página");
    await pg.waitForFunction(() => document.querySelector("[data-slot=titulo-da-pagina]")?.value === "");
    await titulo.fill("Componentes do documento");
    const ed = pg.locator("[data-slot=texto-da-pagina] [data-slot=editor-rico-conteudo]");
    const menu = pg.locator("[data-slot=menu-editor]");
    // o menu "/" filtra por uma palavra só (espaço fecha o menu) e Enter escolhe o primeiro
    const bloco = async (busca, id) => {
      await pg.keyboard.type("/" + busca);
      await menu.locator(`[role=option][aria-selected=true][data-item=${id}]`).waitFor();
      await pg.keyboard.press("Enter");
      await menu.waitFor({ state: "detached" });
    };
    await ed.click();
    await bloco("indice", "indice");
    await ed.locator("p.marca-de-indice").waitFor();
    await pg.keyboard.press("Enter");
    await pg.keyboard.type("## Primeira parte");
    await pg.keyboard.press("Enter");
    // destaque: a citação ganha a cara do tipo, e a marca continua sendo texto comum
    await bloco("dica", "dica");
    await pg.keyboard.type("Use o atalho");
    await ed.locator("blockquote[data-destaque=dica] .marca-de-destaque").waitFor();
    await pg.keyboard.press("Enter");
    await pg.keyboard.press("Enter");
    // bloco que abre e fecha
    await bloco("recolher", "detalhes");
    await pg.keyboard.type("Ver os detalhes");
    await pg.keyboard.press("Enter");
    await pg.keyboard.type("Texto escondido");
    await pg.keyboard.press("Enter");
    await pg.keyboard.press("Enter");
    // código com linguagem
    await bloco("codigo", "codigo");
    await pg.keyboard.type("# comentario");
    await pg.locator("[data-slot=linguagem-do-codigo]").click();
    await pg.locator("[data-linguagem=bash]").click();
    await pg.keyboard.press("Control+End");
    await pg.keyboard.press("ArrowDown");
    await pg.keyboard.press("Control+Enter");
    // anexo: um arquivo qualquer vai para a pasta de dados e vira link
    await ed.click();
    await pg.keyboard.press("Control+End");
    await pg.locator("[data-slot=anexar-arquivo]").setInputFiles({ name: "Laudo final.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 teste") });
    await ed.locator('a[href^="arquivos/"]').waitFor();
    await pg.locator("[data-slot=pagina-situacao][data-situacao=salvo]").waitFor();
    let p = (await dados()).paginas.items.find((x) => x.titulo === "Componentes do documento");
    for (const trecho of ["[TOC", "## Primeira parte", "!DICA", "Use o atalho", "!DETALHES", "```bash", "# comentario", "](arquivos/"])
      afirmar(p.texto.includes(trecho), `o Markdown gravado não tem "${trecho}":\n${p.texto}`);
    // acrescenta, pelos dados, um link interno sozinho numa linha e um HTML colado dentro de um destaque
    const d = await (await pg.request.get(B + "/api/dados")).json();
    const textoFinal = p.texto + `\n\n[Tarefa citada](nexo:tarefa/${idTarefa})\n\n> [!PERIGO] Cuidado <img src=x onerror="window.__xss=2">\n> corpo\n`;
    await pg.request.put(`${B}/api/paginas`, { data: { items: d.paginas.items.map((x) => (x.id === p.id ? { ...x, texto: textoFinal } : x)), revEsperada: d.paginas.rev } });
    await pg.goto(B + "/paginas?p=" + p.id);
    await pg.getByRole("radio", { name: "Ler" }).click();
    const visao = pg.locator(`[data-slot=editor-pagina][data-id="${p.id}"][data-modo=ler]`);
    await visao.waitFor();
    await visao.locator("[data-slot=indice] button", { hasText: "Primeira parte" }).waitFor();
    await visao.locator("[data-slot=destaque][data-tipo=dica]", { hasText: "Use o atalho" }).waitFor();
    // abre e fecha: começa fechado
    const detalhes = visao.locator("[data-slot=destaque][data-tipo=detalhes]");
    afirmar((await detalhes.locator("[data-slot=destaque-corpo]").count()) === 0, "o bloco que abre e fecha deveria começar fechado");
    await detalhes.locator("[data-slot=destaque-titulo]").click();
    await detalhes.locator("[data-slot=destaque-corpo]", { hasText: "Texto escondido" }).waitFor();
    // código: linguagem no canto, cores e copiar
    const codigo = visao.locator("[data-slot=bloco-de-codigo][data-linguagem=bash]");
    await codigo.locator("[data-rc=comentario]", { hasText: "# comentario" }).waitFor();
    await codigo.locator("[data-slot=copiar-codigo]").click();
    afirmar((await pg.evaluate(() => navigator.clipboard.readText())) === "# comentario", "copiar o código não levou o texto do bloco");
    // anexo abre pela API local; cartão mostra o estado de agora da tarefa
    const anexo = visao.locator("a[data-slot=anexo]");
    afirmar((await anexo.getAttribute("href")).startsWith("/api/arquivos?p="), "o anexo não aponta para a pasta de dados");
    afirmar((await pg.request.get(B + (await anexo.getAttribute("href")))).ok(), "o arquivo anexado não foi servido");
    const cartao = visao.locator(`[data-slot=cartao-interno][data-tipo=tarefa]`);
    await cartao.waitFor();
    afirmar((await cartao.innerText()).includes("Onboarding do squad Pagamentos"), "o cartão não mostra o título de agora da tarefa");
    // HTML dentro de um destaque continua sendo texto
    await visao.locator("[data-slot=destaque][data-tipo=perigo]", { hasText: "<img src=x" }).waitFor();
    afirmar((await visao.locator("[data-slot=texto] img").count()) === 0 && !(await pg.evaluate(() => window.__xss)), "HTML dentro de um destaque foi interpretado");
    await pg.getByRole("radio", { name: "Editar" }).click();
    await pg.locator("[data-slot=texto-da-pagina]").waitFor();
    await pg.waitForTimeout(1800);
    p = (await dados()).paginas.items.find((x) => x.id === p.id);
    afirmar(p.texto === textoFinal, "abrir a página com componentes no editor mudou o texto guardado");
  });

  // ---------- página de vídeo ----------
  await etapa("página de vídeo: enviar, transcrição que acompanha, anotar o instante, capítulo e galeria", async () => {
    // um áudio de 40 segundos feito aqui mesmo (WAV, 8 kHz, mono): o player toca áudio e vídeo do mesmo jeito
    const wav = (segundos) => {
      const taxa = 8000;
      const n = taxa * segundos;
      const b = Buffer.alloc(44 + n, 128);
      b.write("RIFF", 0); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
      b.writeUInt32LE(taxa, 24); b.writeUInt32LE(taxa, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(n, 40);
      return b;
    };
    await pg.goto(B + "/paginas");
    await pg.locator("[data-slot=nova-de-modelo]").click();
    await pg.locator("[data-modelo=video]").click();
    await pg.locator("[data-slot=fonte-do-video]").waitFor();
    await pg.getByLabel("Título da página").fill("Gravação do alinhamento");
    await pg.locator("[data-slot=fonte-do-video] [data-slot=area-arquivo] input[type=file]").setInputFiles({ name: "alinhamento.wav", mimeType: "audio/wav", buffer: wav(40) });
    const tempo = pg.locator("[data-slot=player-tempo]");
    await pg.locator("[data-slot=player]").waitFor();
    await pg.waitForFunction(() => document.querySelector("[data-slot=player-tempo]")?.textContent?.includes("0:40"));

    // transcrição colada, com o tempo no começo de cada fala
    await pg.locator("[data-slot=colar-transcricao]").fill("[00:02] Marina: Vamos começar pelo scan.\n[00:10] Bruno: Três achados são críticos.\n[00:25] Marina: Triagem na quinta.");
    await pg.locator("[data-slot=usar-transcricao-colada]").click();
    await pg.locator("[data-slot=trecho]").nth(2).waitFor();
    afirmar((await pg.locator("[data-slot=trecho]").first().innerText()).includes("Marina"), "a transcrição não mostrou quem fala");

    // clicar numa fala leva o player até ela, e a fala passa a ser a de agora
    await pg.locator("[data-fala='1']").click();
    await pg.waitForFunction(() => /^0:1\d/.test(document.querySelector("[data-slot=player-tempo]")?.textContent ?? ""));
    await pg.locator("[data-fala='1'][data-agora]").waitFor();
    await pg.locator("[data-slot=player] [data-slot=player-tocar]").click({ force: true });
    await pg.waitForFunction(() => !document.querySelector("[data-slot=player]")?.hasAttribute("data-tocando"));

    // busca na transcrição
    await pg.locator("[data-slot=busca-na-transcricao]").fill("triagem");
    await pg.waitForFunction(() => document.querySelector("[data-slot=contagem-da-transcricao]")?.textContent === "1 de 1");
    await pg.locator("[data-slot=busca-na-transcricao]").fill("");

    // anotar neste instante e marcar um capítulo
    await pg.locator("[data-slot=anotar-instante]").click();
    await pg.locator('[data-slot=texto-da-pagina] a[href^="nexo:tempo/1"]').waitFor();
    await pg.locator("[data-slot=marcar-capitulo]").click();
    const nomeDoCapitulo = pg.getByLabel(/Nome do capítulo/);
    await nomeDoCapitulo.fill("Achados críticos");
    await nomeDoCapitulo.press("Enter");
    await pg.locator("[data-slot=player-marca]").waitFor();
    await pg.locator("[data-slot=pagina-situacao][data-situacao=salvo]").waitFor();

    const p = (await dados()).paginas.items.find((x) => x.titulo === "Gravação do alinhamento");
    afirmar(p && p.tipo === "video" && p.video.arquivo && p.video.transcricao && p.video.duracao === 40, "a página de vídeo não guardou o vídeo, a transcrição e a duração: " + JSON.stringify(p && p.video));
    afirmar(p.video.capitulos.length === 1 && p.video.capitulos[0].titulo === "Achados críticos" && p.video.capitulos[0].t >= 10 && p.video.capitulos[0].t <= 16, "o capítulo não foi gravado no instante certo");
    afirmar(/\]\(nexo:tempo\/1\d\)/.test(p.texto), "o instante anotado não foi para o texto: " + p.texto);
    const pedaco = await pg.request.get(`${B}/api/midia?p=${encodeURIComponent(p.video.arquivo)}`, { headers: { Range: "bytes=0-9" } });
    afirmar(pedaco.status() === 206 && (await pedaco.body()).length === 10, "o vídeo não foi servido em pedaços (Range)");

    // na leitura, o instante anotado é um botão que leva o player até lá
    await pg.locator("[data-slot=player-barra]").click({ position: { x: 2, y: 8 }, force: true });
    await pg.waitForFunction(() => (document.querySelector("[data-slot=player-tempo]")?.textContent ?? "").startsWith("0:00"));
    await pg.getByRole("radio", { name: "Ler" }).click();
    await pg.locator("[data-slot=texto] [data-slot=tempo]").first().click();
    await pg.waitForFunction(() => /^0:1\d/.test(document.querySelector("[data-slot=player-tempo]")?.textContent ?? ""));
    await pg.locator("[data-slot=player] [data-slot=player-tocar]").click({ force: true });
    await pg.getByRole("radio", { name: "Editar" }).click();

    // a galeria mostra a página de vídeo, com a duração
    await pg.getByRole("radio", { name: "Vídeos" }).click();
    const cartao = pg.locator(`[data-slot=cartao-de-video][data-id="${p.id}"]`);
    await cartao.waitFor();
    afirmar((await cartao.innerText()).includes("0:40") && (await cartao.innerText()).includes("transcrição"), "o cartão do vídeo não mostra a duração e a transcrição");
    await cartao.click();
    await pg.locator(`[data-slot=editor-pagina][data-id="${p.id}"][data-tipo=video] [data-slot=player]`).waitFor();
  });

  // ---------- mapa das páginas e histórico de versões ----------
  await etapa("mapa das páginas e histórico de versões", async () => {
    await pg.goto(B + "/paginas");
    await pg.getByRole("radio", { name: "Mapa" }).click();
    await pg.locator("[data-slot=mapa-de-paginas]").waitFor();
    const d = await dados();
    const ativas = d.paginas.items.filter((p) => !p.arquivadaEm);
    await pg.waitForFunction((n) => document.querySelectorAll("[data-slot=no-do-mapa][data-tipo=pagina]").length === n, ativas.length);
    afirmar((await pg.locator("[data-slot=ligacao-do-mapa]").count()) >= 3, "o mapa não desenhou as ligações entre as páginas");
    // as tarefas citadas entram quando pedidas
    afirmar((await pg.locator("[data-slot=no-do-mapa][data-tipo=tarefa]").count()) === 0, "tarefa apareceu no mapa sem ser pedida");
    await pg.getByText("Tarefas citadas").click();
    await pg.locator(`[data-slot=no-do-mapa][data-id="tarefa:${idTarefa}"]`).waitFor();
    // clicar num ponto abre a página
    const guia = ativas.find((p) => p.titulo === "Guia do scan");
    await pg.locator(`[data-slot=no-do-mapa][data-id="pagina:${guia.id}"]`).click();
    await pg.locator(`[data-slot=editor-pagina][data-id="${guia.id}"]`).waitFor();

    // histórico: escrever, apagar tudo sem querer e voltar ao que estava
    await pg.getByRole("radio", { name: "Editar" }).click();
    const ed = pg.locator("[data-slot=texto-da-pagina] [data-slot=editor-rico-conteudo]");
    await ed.click();
    await pg.keyboard.press("Control+End");
    await pg.keyboard.type(" Frase que não pode sumir.");
    const textoDoGuia = (d) => d.paginas.items.find((p) => p.id === guia.id).texto;
    await ateOsDados((d) => textoDoGuia(d).includes("Frase que não pode sumir."), "a frase nova não foi gravada");
    const antes = textoDoGuia(await dados());
    await pg.keyboard.press("Control+A");
    await pg.keyboard.press("Delete");
    await ateOsDados((d) => textoDoGuia(d).trim() === "", "apagar tudo não foi gravado");
    await pg.locator("[data-slot=abrir-historico]").click();
    await pg.locator("[data-slot=versao]").first().waitFor();
    await pg.locator("[data-slot=titulo-da-versao]", { hasText: "Guia do scan" }).waitFor();
    afirmar((await pg.locator("[data-slot=historico-de-versoes]").innerText()).includes("Frase que não pode sumir."), "a versão mais nova do histórico não é o texto de antes do apagão");
    // comparar com agora: o texto que sumiu aparece como linha que saiu
    await pg.getByRole("radio", { name: "Comparar com agora" }).click();
    await pg.locator("[data-slot=comparacao]").waitFor();
    afirmar((await pg.locator("[data-slot=linha-saiu]").allInnerTexts()).some((t) => t.includes("Frase que não pode sumir.")), "a comparação não mostrou o que saiu");
    await pg.getByRole("radio", { name: "Ver a versão" }).click();
    await pg.locator("[data-slot=restaurar-versao]").click();
    await ateOsDados((d) => textoDoGuia(d) === antes, "restaurar não devolveu o texto de antes");
    await ed.getByText("Frase que não pode sumir.").waitFor();
  });

  // ---------- rotina: blocos do dia, ponto, hora de sair e banco de horas ----------
  await etapa("rotina: entrada e hora de sair, blocos, hora extra, pausa, aviso, banco de horas e dia padrão", async () => {
    // Um navegador à parte, com o relógio na mão: o dia é fixado numa terça a sexta (para ontem também ser
    // dia útil) e a hora anda só quando o teste manda. setFixedTime fixa a data e deixa os temporizadores
    // e as animações andando.
    const p2 = (n) => String(n).padStart(2, "0");
    const base = new Date();
    // (e nunca o dia 1º, para ontem cair no mesmo mês)
    while (base.getDay() < 2 || base.getDay() > 5 || base.getDate() === 1) base.setDate(base.getDate() + 1);
    const noDia = (delta) => { const d = new Date(base); d.setDate(d.getDate() + delta); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
    const hojeR = noDia(0);
    const ontemR = noDia(-1);
    const as = (h, m) => { const d = new Date(base); d.setHours(h, m, 0, 0); return d; };
    // sem feriados (a etapa roda em qualquer dia do ano; o calendário deles está em testes/lancamentos.test.mjs) e cobrando desde ontem
    const JR = { "Content-Type": "application/json" };
    const comConfigR = async (mudanca) => {
      const j = (await (await pg.request.get(B + "/api/dados")).json()).jornada ?? { rev: 0, items: [] };
      const config = { ...(j.items.find((x) => x.id === "config") ?? { id: "config", tipo: "config" }), ...mudanca };
      afirmar((await pg.request.put(B + "/api/jornada", { headers: JR, data: { items: [config, ...j.items.filter((x) => x.id !== "config")], revEsperada: j.rev } })).ok(), "não consegui preparar a configuração da jornada");
    };
    await comConfigR({ feriados: false, lancarDesde: ontemR });
    const ctxR = await navegador.newContext({ viewport: { width: 1440, height: 900 }, locale: "pt-BR" });
    await ctxR.addInitScript(([v, vista]) => {
      try {
        localStorage.setItem("nexo:rotina", v);
        localStorage.setItem("nexo:boasVindas", JSON.stringify("feito")); // rodada sozinha numa pasta vazia, a janela pegaria o foco
        localStorage.setItem("nexo:novidadesVistas", JSON.stringify(vista));
      } catch {}
    }, [ROTINA_DESLIGADA, fs.readFileSync(path.join(__dirname, "../components/shell/Novidades.tsx"), "utf8").match(/VERSAO_NOVIDADES = "([^"]+)"/)[1]]);
    const r = await ctxR.newPage();
    const errosR = [];
    r.on("pageerror", (e) => errosR.push(String(e)));
    try {
      await r.clock.setFixedTime(as(10, 20));
      await r.goto(B + "/rotina");
      await r.locator(`[data-slot=rotina][data-data="${hojeR}"]`).waitFor();
      afirmar((await r.locator("[data-slot=painel-do-ponto]").getAttribute("data-estado")) === "sem-registro", "o dia deveria começar sem ponto");

      // o dia que ficou sem lançar aparece na faixa da semana, na lista e no menu
      await r.locator("[data-slot=falta-lancar]", { hasText: "Falta lançar 1 dia" }).waitFor();
      await r.locator(`[data-slot=dia-da-semana][data-data="${ontemR}"][data-situacao=faltando], [data-slot=dia-para-lancar]`).first().waitFor();

      // a conta anda para os dois lados antes de registrar: entrada → saída e saída → entrada (8h de trabalho + 1h de pausa)
      const entrei = r.getByLabel("Hora em que entrei");
      const querSair = r.getByLabel("Hora em que quero sair");
      await querSair.fill("1700");
      await querSair.press("Tab");
      const mostra = async (campo, valor) => {
        for (let i = 0; i < 40 && (await campo.inputValue()) !== valor; i++) await r.waitForTimeout(100);
        afirmar((await campo.inputValue()) === valor, `a conta da hora de sair devia mostrar ${valor}, e mostra ${await entrei.inputValue()} e ${await querSair.inputValue()}`);
      };
      await mostra(entrei, "08:00");
      await entrei.fill("812");
      await entrei.press("Tab");
      await mostra(querSair, "17:12");
      afirmar(!(await dados()).jornada.items.find((x) => x.id === hojeR)?.ponto?.entrada, "simular a hora de sair não deveria registrar a entrada");
      await r.locator("[data-slot=registrar-entrada]", { hasText: "08:12" }).click();
      await r.locator("[data-slot=saida-prevista]", { hasText: "17:12" }).waitFor();
      afirmar((await r.locator("[data-slot=conta-da-saida]").innerText()).includes("08:12 + 8h de trabalho + 1h de pausa (planejada)"), "a conta da hora de saída não está explicada");
      const diaR = async () => (await dados()).jornada.items.find((x) => x.id === hojeR);
      await ateOsDados((d) => d.jornada.items.find((x) => x.id === hojeR)?.ponto.entrada === "08:12", "a entrada não foi gravada");
      afirmar((await diaR()).jornadaMin === 480, "a jornada do dia não foi fixada na entrada");

      // blocos do dia
      const novoBloco = async (tipo, titulo, ini, fim) => {
        await r.locator("[data-slot=novo-bloco]").click();
        const f = r.locator("[data-slot=bloco-form]");
        await f.waitFor();
        await f.getByRole("radio", { name: tipo }).click();
        await f.locator("[data-slot=titulo-do-bloco]").fill(titulo);
        await f.getByLabel("Início do bloco").fill(ini);
        await f.getByLabel("Início do bloco").press("Tab");
        await f.getByLabel("Fim do bloco").fill(fim);
        await f.getByLabel("Fim do bloco").press("Tab");
        await r.locator("[data-slot=salvar-bloco]").click();
        await f.waitFor({ state: "detached" });
        await r.locator("[data-slot=bloco]", { hasText: titulo }).first().waitFor();
      };
      await novoBloco("Atividade", "Chamados da manhã", "815", "10:00");
      await novoBloco("Atividade", "Projeto do scan", "10:00", "12:00");
      await novoBloco("Pausa", "Almoço", "12:00", "13:00");
      await novoBloco("Atividade", "Chamados da tarde", "13:00", "16:30");
      await novoBloco("Atividade", "Janela de mudança", "16:30", "19:00");
      await ateOsDados((d) => d.jornada.items.find((x) => x.id === hojeR)?.blocos.length === 5, "os cinco blocos não foram gravados");
      afirmar((await diaR()).planejado === true, "o dia não ficou com plano próprio");

      // o bloco de agora, na linha do tempo e na barra superior
      afirmar((await r.locator("[data-slot=bloco][data-agora]").innerText()).includes("Projeto do scan"), "o bloco de agora não é o das 10:00");
      const ficha = await r.locator("[data-slot=ferramenta-rotina]").innerText();
      afirmar(ficha.includes("Projeto do scan") && ficha.includes("1h40"), "a barra superior não mostra o bloco de agora e quanto falta: " + ficha);

      // hora extra planejada: 9h45 de trabalho para 8h de jornada, e o bloco que passa do fim do expediente
      await r.locator("[data-slot=plano-extra]", { hasText: "1h45" }).waitFor();
      afirmar((await r.locator("[data-slot=fim-do-expediente]").innerText()).includes("17:12"), "o fim do expediente não está na linha do tempo");
      afirmar((await r.locator("[data-slot=bloco][data-extra]").count()) === 1, "só o bloco que passa do expediente deveria estar marcado como extra");
      afirmar((await r.locator("[data-slot=aviso-de-extra]").innerText()).includes("hora extra planejada"), "o aviso de hora extra planejada não apareceu");

      // arrastar um bloco muda o horário (de 5 em 5 minutos) e não abre o formulário
      const arrastado = r.locator("[data-slot=bloco]", { hasText: "Chamados da manhã" });
      await arrastado.scrollIntoViewIfNeeded();
      const cx = await arrastado.boundingBox();
      // a escala da linha do dia se ajusta à altura da janela: 50 minutos em píxeis
      const px = Number(await r.locator("[data-slot=area-dos-blocos]").getAttribute("data-px"));
      afirmar(px >= 0.9 && px <= 1.6, "a escala da linha do dia saiu da faixa: " + px);
      await r.mouse.move(cx.x + cx.width / 2, cx.y + 40);
      await r.mouse.down();
      await r.mouse.move(cx.x + cx.width / 2, cx.y + 10, { steps: 5 });
      await r.mouse.move(cx.x + cx.width / 2, cx.y + 40 - 50 * px, { steps: 5 });
      await r.mouse.up();
      await ateOsDados((d) => {
        const b = d.jornada.items.find((x) => x.id === hojeR)?.blocos.find((x) => x.titulo === "Chamados da manhã");
        return b?.inicio === "07:25" && b?.fim === "09:10";
      }, "arrastar o bloco 50 minutos para cima deveria levá-lo de 08:15 para 07:25");
      afirmar((await r.locator("[data-slot=bloco-form]").count()) === 0, "arrastar um bloco não deveria abrir o formulário");

      // editar um bloco pelo clique: encurta a janela, e o nome com HTML continua sendo texto
      await r.locator("[data-slot=bloco]", { hasText: "Janela de mudança" }).click();
      const f = r.locator("[data-slot=bloco-form]");
      await f.waitFor();
      await f.locator("[data-slot=titulo-do-bloco]").fill('Janela <img src=x onerror="window.__xss=3">');
      await f.getByLabel("Fim do bloco").fill("18:00");
      await f.getByLabel("Fim do bloco").press("Tab");
      await r.locator("[data-slot=salvar-bloco]").click();
      await f.waitFor({ state: "detached" });
      await r.locator("[data-slot=plano-extra]", { hasText: "45 min" }).waitFor();
      afirmar((await r.locator("[data-slot=linha-do-dia] img").count()) === 0 && (await r.evaluate(() => window.__xss)) === undefined, "HTML no nome do bloco foi interpretado");

      // marcar um bloco como cumprido
      const manha = r.locator("[data-slot=bloco]", { hasText: "Chamados da manhã" });
      await manha.hover();
      await manha.locator("[data-slot=bloco-feito]").click();
      await r.locator("[data-slot=bloco][data-feito]", { hasText: "Chamados da manhã" }).waitFor();

      // pausa de 45 minutos: a hora de saída acompanha (15 min mais cedo)
      await r.locator("[data-slot=sair-para-pausa]").click();
      await r.locator("[data-slot=em-pausa]").waitFor();
      await r.clock.setFixedTime(as(11, 5));
      await r.locator("[data-slot=voltar-da-pausa]").click();
      await r.locator("[data-slot=saida-prevista]", { hasText: "16:57" }).waitFor();
      afirmar((await r.locator("[data-slot=conta-da-saida]").innerText()).includes("45 min de pausa (registrada)"), "a pausa registrada não entrou na conta da saída");

      // o app avisa quando um bloco começa
      await r.clock.setFixedTime(as(12, 0));
      await r.evaluate(() => window.dispatchEvent(new Event("focus")));
      // (o de antes terminou nesse minuto sem resposta: é um aviso só, que pergunta como foi e já diz que é hora da pausa, 4.2)
      await r.locator("[data-sonner-toast]", { hasText: "Hora da pausa: Almoço" }).waitFor();

      // encerrar o dia: 17:27 − 08:12 − 45 min de pausa = 8h30, saldo de +0h30
      await r.clock.setFixedTime(as(17, 27));
      await r.evaluate(() => window.dispatchEvent(new Event("focus")));
      await r.locator("[data-slot=encerrar-o-dia]").click();
      // encerrar o dia de hoje abre o "Fechar o dia" com a daily pronta
      const fechar = r.locator("[data-ritual=fechar-dia]");
      await fechar.waitFor();
      afirmar((await fechar.locator("[data-slot=texto-daily]").innerText()).includes("O que vou fazer:"), "o fechamento do dia não mostrou a daily");
      afirmar((await fechar.locator("[data-slot=fechar-o-dia]").innerText()).trim() === "Fechar o dia", "com a saída já batida, o botão do fechamento deveria ser só \"Fechar o dia\"");
      await fechar.locator("[data-slot=fechar-o-dia]").click();
      await fechar.waitFor({ state: "detached" });
      await r.locator("[data-slot=painel-do-ponto][data-estado=fechado]").waitFor();
      await r.locator("[data-slot=saldo-do-dia]", { hasText: "+0h30" }).waitFor();
      const fechado = await diaR();
      afirmar(fechado.ponto.saida === "17:27" && fechado.ponto.pausas.length === 1 && fechado.ponto.pausas[0].fim === "11:05", "o ponto do dia não foi gravado como esperado: " + JSON.stringify(fechado.ponto));

      // ontem, informado depois: 08:00 a 16:00 sem pausa registrada desconta 1h, saldo de −1h00
      await r.getByRole("button", { name: "Dia anterior" }).click();
      await r.locator(`[data-slot=rotina][data-data="${ontemR}"]`).waitFor();
      await r.locator("[data-slot=ajustar-horarios]").click();
      const aj = r.locator("[data-slot=ajustar-ponto]");
      await aj.waitFor();
      await aj.getByLabel("Entrada", { exact: true }).fill("0800");
      await aj.getByLabel("Saída", { exact: true }).fill("1600");
      await aj.getByLabel("Saída", { exact: true }).press("Tab");
      await aj.locator("[data-slot=conta-do-ajuste]", { hasText: "7h trabalhadas" }).waitFor();
      afirmar((await aj.locator("[data-slot=conta-do-ajuste]").innerText()).includes("−1h00"), "a janela de ajustar não mostrou o saldo ao vivo");
      await r.locator("[data-slot=salvar-ponto]").click();
      await aj.waitFor({ state: "detached" });
      await r.locator("[data-slot=saldo-do-dia]", { hasText: "−1h00" }).waitFor();
      afirmar((await r.locator("[data-slot=ponto-trabalhado]").innerText()).includes("não registrada, descontada"), "a pausa não registrada deveria ter sido descontada");
      await r.locator("[data-slot=saldo-da-semana]", { hasText: "−0h30" }).waitFor();
      await r.locator("[data-slot=tudo-lancado]").waitFor();

      // a pausa dita só pela duração vale no lugar da planejada, e apagá-la volta à planejada
      await r.locator("[data-slot=ajustar-horarios]").click();
      await aj.waitFor();
      await aj.getByLabel("Pausa total", { exact: true }).fill("30");
      await aj.getByLabel("Pausa total", { exact: true }).press("Tab");
      await aj.locator("[data-slot=conta-do-ajuste]", { hasText: "−0h30" }).waitFor();
      await r.locator("[data-slot=salvar-ponto]").click();
      await aj.waitFor({ state: "detached" });
      await r.locator("[data-slot=saldo-do-dia]", { hasText: "−0h30" }).waitFor();
      await r.locator("[data-slot=ajustar-horarios]").click();
      await aj.waitFor();
      await aj.getByLabel("Pausa total", { exact: true }).fill("");
      await aj.getByLabel("Pausa total", { exact: true }).press("Tab");
      await r.locator("[data-slot=salvar-ponto]").click();
      await aj.waitFor({ state: "detached" });
      await r.locator("[data-slot=saldo-do-dia]", { hasText: "−1h00" }).waitFor();
      await ateOsDados((d) => d.jornada.items.find((x) => x.id === ontemR)?.pausaInformada === false, "apagar a pausa informada não voltou à planejada");

      // banco de horas: o mês e o acumulado
      await r.getByRole("radio", { name: "Banco de horas" }).click();
      await r.locator("[data-slot=banco-de-horas]").waitFor();
      await r.locator("[data-slot=banco-total]", { hasText: "−0h30" }).waitFor();
      await r.locator(`[data-slot=dia-do-mes][data-data="${ontemR}"][data-situacao=lancado]`, { hasText: "08:00 a 16:00" }).waitFor();
      await r.getByRole("radio", { name: "Tabela" }).click();
      afirmar((await r.locator(`[data-slot=linha-do-banco][data-data="${ontemR}"]`).getAttribute("data-estado")) === "fechado", "ontem não aparece fechado no banco de horas");
      await r.locator("[data-slot=copiar-banco]").click();
      await r.locator("[data-slot=menu-do-banco]").click();
      const [planilha] = await Promise.all([r.waitForEvent("download"), r.locator("[data-slot=baixar-csv]").click()]);
      const csv = fs.readFileSync(await planilha.path(), "utf8");
      afirmar(/^banco-de-horas-\d{4}-\d{2}\.csv$/.test(planilha.suggestedFilename()) && csv.includes("08:12;17:27"), "a planilha do mês não trouxe o dia: " + csv.slice(0, 300));

      // os dias que faltam, todos de uma vez: o jeito de sempre preenche, um vira folga, e dá para desfazer
      await comConfigR({ lancarDesde: noDia(-14) });
      await r.goto(B + "/rotina?lancar=1");
      const lote = r.locator("[data-slot=lancar-dias-janela]");
      await lote.waitFor();
      const linhasDoLote = lote.locator("[data-slot=linha-do-lancamento]");
      const quantos = await linhasDoLote.count();
      afirmar(quantos >= 5, "a janela de lançar devia listar os dias úteis das duas semanas: " + quantos);
      const primeiroDoLote = await linhasDoLote.first().getAttribute("data-data");
      await lote.locator("[data-slot=preencher-habitual]").click();
      await linhasDoLote.first().getByRole("button", { name: /foi folga$/ }).click();
      await r.locator("[data-slot=lancar-tudo]", { hasText: `${quantos} dias` }).click();
      await lote.waitFor({ state: "detached" });
      await ateOsDados((d) => d.jornada.items.find((x) => x.id === primeiroDoLote)?.folga === true && d.jornada.items.filter((x) => x.ponto?.entrada && x.ponto?.saida).length >= quantos + 1, "lançar os dias de uma vez não gravou todos");
      await r.locator("[data-slot=tudo-lancado]").waitFor();
      await r.locator("[data-sonner-toast]").getByRole("button", { name: "Desfazer" }).first().click();
      await r.locator("[data-slot=falta-lancar]", { hasText: `Faltam lançar ${quantos} dias` }).waitFor();
      await ateOsDados((d) => !d.jornada.items.find((x) => x.id === primeiroDoLote)?.folga, "desfazer não devolveu os dias");
      await comConfigR({ lancarDesde: ontemR });

      // a semana inteira em blocos: clicar no bloco edita, e o plano continua o mesmo
      await r.goto(B + "/rotina?v=semana");
      await r.locator("[data-slot=visao-semana]").waitFor();
      await r.locator("[data-slot=bloco-da-semana]", { hasText: "Projeto do scan" }).click();
      await r.locator("[data-slot=bloco-form]").waitFor();
      await r.keyboard.press("Escape");
      await r.locator("[data-slot=bloco-form]").waitFor({ state: "detached" });

      // dia padrão: um bloco que se repete aparece na semana que vem, e o dia de hoje (que já tem plano) não muda
      await r.getByRole("radio", { name: "Dia", exact: true }).click();
      await r.locator("[data-slot=abrir-dia-padrao]").click();
      const dp = r.locator("[data-slot=dia-padrao]");
      await dp.waitFor();
      await r.locator("[data-slot=padrao-nova-atividade]").click();
      await dp.locator("[data-slot=linha-do-padrao]").getByLabel("Nome do bloco").fill("Chamados de sempre");
      await r.locator("[data-slot=salvar-dia-padrao]").click();
      await dp.waitFor({ state: "detached" });
      await r.goto(B + "/rotina?d=" + noDia(7));
      await r.locator("[data-slot=selo-dia-padrao]").waitFor();
      await r.locator("[data-slot=linha-do-dia][data-padrao] [data-slot=bloco]", { hasText: "Chamados de sempre" }).waitFor();
      afirmar(!(await dados()).jornada.items.some((x) => x.id === noDia(7)), "ver um dia que segue o padrão não deveria gravar nada");
      afirmar((await diaR()).blocos.length === 5, "mexer no dia padrão mudou um dia que já tinha plano próprio");

      // a tela Hoje mostra o resumo do dia
      await r.goto(B + "/");
      await r.locator("[data-slot=cartao-da-rotina-ponto]", { hasText: "08:12 a 17:27" }).waitFor();
      afirmar(errosR.length === 0, "erro de JavaScript na rotina: " + errosR.join(" | "));
    } finally {
      await ctxR.close();
    }
  });

  // ---------- perguntar: conversa com o Copilot ----------
  await etapa("perguntar: conversar com o Copilot, colar a resposta em JSON, guardar como página e levar para a tarefa", async () => {
    await pg.locator("[data-slot=pagina] h1").first().click();
    await pg.keyboard.press("g");
    await pg.keyboard.press("u");
    await pg.waitForURL(/\/perguntar$/);
    await pg.locator("[data-slot=comecar-conversa]").waitFor();
    const pergunta = "O que ficou decidido no alinhamento do onboarding?";
    const campo = pg.locator("[data-slot=pergunta]");
    await campo.fill(pergunta);
    // F5 antes de mandar não perde a pergunta escrita
    await pg.reload();
    await campo.waitFor();
    afirmar((await campo.inputValue()) === pergunta, "a pergunta escrita se perdeu no F5");
    // o que vai para o Copilot: tirar uma fonte e pôr de volta
    await pg.locator("[data-slot=o-que-vai]").click();
    const fonte = pg.locator(`[data-slot=fonte][data-chave^="registro:${idDoModelo}:"]`).first();
    await fonte.waitFor();
    const chave = await fonte.getAttribute("data-chave");
    const total = await pg.locator("[data-slot=fonte]").count();
    if (total > 1) {
      const outra = pg.locator(`[data-slot=fonte]:not([data-chave="${chave}"])`).first();
      await outra.getByRole("checkbox").click();
      await pg.locator("[data-slot=fonte][data-fora]").waitFor();
      afirmar((await pg.locator("[data-slot=o-que-vai]").getAttribute("data-fontes")) === String(total - 1), "a fonte tirada continuou contando no prompt");
      await outra.getByRole("checkbox").click();
      await pg.locator("[data-slot=fonte][data-fora]").waitFor({ state: "detached" });
    }
    const rotulo = await pg.locator(`[data-slot=fonte][data-chave="${chave}"]`).getAttribute("data-rotulo");
    await pg.keyboard.press("Escape");
    // Enter manda: a pergunta entra na conversa, o prompt vai para a área de transferência e a tela espera a resposta
    await campo.press("Enter");
    await pg.waitForURL(/\/perguntar\?c=/);
    await pg.locator("[data-slot=pergunta-pendente]").waitFor();
    const prompt = await pg.evaluate(() => navigator.clipboard.readText());
    afirmar(prompt.includes(`Minha pergunta: ${pergunta}`) && prompt.includes("SOMENTE as fontes") && prompt.includes(`[${rotulo}] Reunião: Alinhamento do onboarding`), "o prompt não tem a pergunta, as regras e a fonte");
    afirmar(prompt.includes("Começar pelo squad de Pagamentos") && prompt.includes('"nexo": "conversa"'), "o prompt não tem o trecho da decisão ou o formato da resposta");
    afirmar((await campo.inputValue()) === "", "o campo não ficou vazio depois de mandar");
    let d = await dados();
    afirmar(d.conversas.items.length === 1 && d.conversas.items[0].mensagens.length === 1 && d.conversas.items[0].mensagens[0].fontes.some((f) => f.chave === chave && f.rotulo === rotulo), "a pergunta não foi gravada na conversa com as fontes mandadas");
    // colar o próprio prompt é recusado
    await pg.locator("[data-slot=conversa]").click({ position: { x: 20, y: 20 } });
    await pg.keyboard.press("Control+V");
    await pg.locator("[data-slot=pergunta-pendente]").waitFor();
    afirmar((await pg.locator("[data-slot=resposta-da-conversa]").count()) === 0, "o prompt colado de volta virou resposta");
    // F5 com a pergunta esperando: ela continua esperando, com o prompt
    await pg.reload();
    await pg.locator("[data-slot=pergunta-pendente]").waitFor();
    // a resposta em JSON, colada com Ctrl V em qualquer lugar da tela: a citação vira link interno; HTML não é interpretado
    const json = "```json\n" + JSON.stringify({
      nexo: "conversa",
      resposta: `Ficou decidido começar pelo squad de Pagamentos [${rotulo}]. <img src=x onerror="window.__xss=1">`,
      confianca: "alta",
      faltou: "",
      para_a_tarefa: { titulo: "Por onde começar o onboarding", resumo: "Começar pelo squad de Pagamentos.", decisoes: ["Começar pelo squad de Pagamentos"], proximos_passos: [{ texto: "Avisar o squad de Pagamentos", responsavel: "Marina", prazo: "" }], impedimentos: [] },
      perguntas_seguintes: ["Quem vai avisar o squad?"],
    }, null, 2) + "\n```";
    await pg.evaluate((t) => navigator.clipboard.writeText(t), json);
    await pg.locator("[data-slot=conversa]").click({ position: { x: 20, y: 20 } });
    await pg.keyboard.press("Control+V");
    const resposta = pg.locator("[data-slot=resposta-da-conversa]");
    await resposta.locator("[data-slot=link-interno]").first().waitFor();
    afirmar((await resposta.locator("img").count()) === 0 && !(await pg.evaluate(() => window.__xss)), "HTML da resposta colada foi interpretado");
    afirmar((await pg.locator("[data-slot=citada]").count()) === 1, "a fonte citada não apareceu na lista");
    afirmar((await pg.locator("[data-slot=pergunta-pendente]").count()) === 0, "a pergunta continuou esperando depois da resposta");
    await pg.locator("[data-slot=confianca]").waitFor();
    // F5 não perde a conversa
    await pg.reload();
    await resposta.locator("[data-slot=link-interno]").first().waitFor();
    // guardar como página
    await pg.locator("[data-slot=guardar-resposta]").click();
    await ateOsDados((x) => x.paginas.items.some((p) => p.titulo === pergunta), "a resposta não virou página");
    d = await dados();
    const pagina = d.paginas.items.find((x) => x.titulo === pergunta);
    afirmar(pagina.texto.includes(`[${rotulo}](nexo:tarefa/${idDoModelo})`) && pagina.texto.includes("**Fontes**"), "a página não tem as fontes ligadas");
    afirmar(!pagina.texto.includes("<img"), "o HTML colado foi gravado sem escapar na página");
    await pg.locator(`[data-slot=levado] a[href="/paginas?p=${pagina.id}"]`).waitFor();
    // levar para a tarefa: a tarefa mais citada já vem escolhida, com a decisão e o passo sugeridos
    await pg.locator("[data-slot=levar-para-tarefa]").click();
    const janela = pg.locator("[data-slot=levar-para-tarefa-janela]");
    await janela.waitFor();
    await janela.locator("[data-slot=decisoes-sugeridas] input").first().waitFor();
    afirmar((await janela.locator("[data-slot=decisoes-sugeridas] input").first().inputValue()) === "Começar pelo squad de Pagamentos", "a decisão sugerida não veio na prévia");
    afirmar((await janela.getByRole("combobox", { name: "Tarefa" }).innerText()).includes(d.tarefas.find((t) => t.id === idDoModelo).titulo), "a tarefa mais citada não veio escolhida");
    await pg.locator("[data-slot=guardar-na-tarefa]").click();
    await ateOsDados((x) => x.tarefas.some((t) => t.id === idDoModelo && t.registros.some((r) => r.conversaId)), "a resposta não foi para a linha do tempo da tarefa");
    d = await dados();
    const reg = d.tarefas.find((t) => t.id === idDoModelo).registros.find((r) => r.conversaId);
    afirmar(reg.conversaId === d.conversas.items[0].id && reg.titulo === "Por onde começar o onboarding" && reg.decisoes.includes("Começar pelo squad de Pagamentos"), "o registro levado não tem a conversa, o título e a decisão");
    afirmar(reg.proximosPassos.some((x) => x.texto === "Avisar o squad de Pagamentos" && x.responsavel === "Marina"), "o passo sugerido não foi para o registro");
    await pg.locator(`[data-slot=levado] a[href="/tarefas/${idDoModelo}?r=${reg.id}"]`).waitFor();
    // a pergunta seguinte: manda só a continuação, e o registro levado não volta como fonte nova
    await pg.locator("[data-slot=seguinte]").first().click();
    afirmar((await campo.inputValue()) === "Quem vai avisar o squad?", "a pergunta seguinte não foi para o campo");
    await campo.press("Enter");
    await pg.locator("[data-slot=pergunta-pendente]").waitFor();
    const segundo = await pg.evaluate(() => navigator.clipboard.readText());
    afirmar(segundo.startsWith("Continuando a nossa conversa") && !segundo.includes(`[${rotulo}] Reunião`), "a segunda pergunta mandou o prompt inteiro de novo");
    d = await dados();
    afirmar(!(d.conversas.items[0].mensagens.at(-1).fontes || []).some((f) => f.chave === `registro:${idDoModelo}:${reg.id}`), "o registro levado voltou como fonte da mesma conversa");
    // desistir devolve a pergunta para o campo
    await pg.locator("[data-slot=pergunta-pendente]").getByRole("button", { name: "Desistir" }).click();
    await pg.locator("[data-slot=pergunta-pendente]").waitFor({ state: "detached" });
    afirmar((await campo.inputValue()) === "Quem vai avisar o squad?", "desistir não devolveu a pergunta para o campo");
    await ateOsDados((x) => x.conversas.items[0].mensagens.length === 2, "desistir não tirou a pergunta da conversa");
  });

  // ---------- radar das frentes ----------
  await etapa("radar: saúde das frentes, filtro e status em texto", async () => {
    await pg.locator("[data-slot=pagina] h1").first().click();
    await pg.keyboard.press("g");
    await pg.keyboard.press("f");
    await pg.waitForURL(/\/radar$/);
    await pg.locator("[data-slot=frente]").first().waitFor();
    const d = await dados();
    const abertos = ["a_fazer", "em_andamento", "aguardando", "bloqueada"];
    const comAberta = new Set(d.tarefas.filter((t) => abertos.includes(t.status)).map((t) => (d.categorias.some((c) => c.id === t.categoriaId) ? t.categoriaId : "sem")));
    const esperadas = d.categorias.filter((c) => !c.arquivada || comAberta.has(c.id)).length + (comAberta.has("sem") ? 1 : 0);
    afirmar((await pg.locator("[data-slot=frente]").count()) === esperadas, "o radar não mostrou uma frente por categoria (mais a de tarefas sem categoria)");
    // toda frente tem um selo de saúde, e os números do topo somam as frentes com tarefa aberta
    afirmar((await pg.locator("[data-slot=frente] [data-slot=saude]").count()) === esperadas, "faltou o selo de saúde em alguma frente");
    const semAbertas = await pg.locator("[data-slot=frente][data-saude=sem_abertas]").count();
    // os números do topo contam animados até o valor: espera a soma fechar
    await pg.waitForFunction(
      (alvo) => [...document.querySelectorAll("[data-slot=estatistica]")].reduce((n, e) => n + Number(e.textContent.replace(/\D/g, "")), 0) === alvo,
      esperadas - semAbertas,
    ).catch(() => afirmar(false, "os contadores de saúde não batem com as frentes"));
    // filtrar por uma saúde que existe
    const saude = await pg.locator("[data-slot=frente]").first().getAttribute("data-saude");
    const quantas = await pg.locator(`[data-slot=frente][data-saude=${saude}]`).count();
    const nomes = { risco: "Em risco", atencao: "Pede atenção", parada: "Parada", em_dia: "Em dia" };
    if (nomes[saude]) {
      await pg.locator("[data-slot=estatistica]", { hasText: nomes[saude] }).click();
      await pg.waitForFunction((n) => document.querySelectorAll("[data-slot=frente]").length === n, quantas);
      await pg.getByRole("button", { name: "Mostrar todas" }).click();
      await pg.waitForFunction((n) => document.querySelectorAll("[data-slot=frente]").length === n, esperadas);
    }
    await pg.locator("[data-slot=copiar-status]").click();
    const texto = await pg.evaluate(() => navigator.clipboard.readText());
    // \r?\n: no Windows a área de transferência devolve as quebras de linha como CRLF
    afirmar(/^Status das frentes em \d\d\/\d\d\/\d\d\r?\n/.test(texto), "o status copiado não começa pelo título com a data");
    const comTarefa = d.categorias.find((c) => comAberta.has(c.id));
    afirmar(!comTarefa || texto.includes(`\n${comTarefa.nome}: `), "o status copiado não traz a frente que tem tarefa aberta");
    // o cartão leva para a categoria
    if (comTarefa) {
      await pg.locator("[data-slot=frente]", { hasText: comTarefa.nome }).first().getByRole("link", { name: comTarefa.nome }).click();
      await pg.waitForURL(new RegExp(`/categorias/${comTarefa.id}$`));
    }
  });

  // ---------- conquistas (gamificação) ----------
  await etapa("conquistas: nível, meta do dia, conquistas e desligar", async () => {
    await pg.locator("[data-slot=pagina] h1").first().click();
    await pg.keyboard.press("g");
    await pg.keyboard.press("q");
    await pg.waitForURL("**/conquistas");
    await pg.locator("[data-slot=cartao-nivel]").waitFor();
    // o placar bate com os dados: o XP mostrado é o mesmo que sai da conta feita aqui, direto da API
    const d = await dados();
    let xp = 0;
    for (const t of d.tarefas)
      for (const r of t.registros) {
        if (r.tipo === "marco") { if (r.alteracoes?.status?.para === "concluida") xp += 50; }
        else xp += (r.tipo === "reuniao" ? 20 : 15) + Math.min(60, r.duracaoMin || 0);
        xp += 10 * r.proximosPassos.filter((p) => p.feito && p.feitoEm).length;
      }
    afirmar(xp > 0, "o cenário do teste devia ter rendido algum XP");
    await pg.waitForFunction((esperado) => document.querySelector("[data-slot=xp]")?.textContent.trim() === String(esperado), xp);
    afirmar(Number(await pg.locator("[data-slot=nivel]").innerText()) >= 2, "com tudo o que o teste fez, o nível devia ter passado de 1");
    await pg.locator("[data-slot=conquista][data-id=passo-1][data-feita]").waitFor();
    await pg.locator("[data-slot=conquista][data-id=tarefa-1][data-feita]").waitFor();
    await pg.locator("[data-slot=conquista][data-id=foco-1][data-feita]").waitFor();
    afirmar((await pg.locator("[data-slot=conquista][data-id=passo-500][data-feita]").count()) === 0, "conquista distante apareceu como feita");
    await pg.locator("[data-slot=meta-do-dia]").getByText("Meta de hoje").waitFor();
    // o que já foi comemorado fica anotado no navegador (para não comemorar de novo)
    const visto = JSON.parse(await pg.evaluate(() => localStorage.getItem("nexo:jogoVisto")));
    afirmar(visto.conquistas.includes("passo-1") && visto.nivel >= 2, "as comemorações não foram anotadas: " + JSON.stringify(visto));
    // o placar fica à vista na barra lateral e na tela Hoje
    await pg.locator("[data-slot=lateral] [data-slot=nivel-lateral]").waitFor();
    await pg.goto(B + "/");
    await pg.locator("[data-slot=meta-hoje]").waitFor();
    // desligar esconde tudo, sem tocar nos dados
    await pg.goto(B + "/configuracoes?aba=aparencia");
    await pg.locator("[data-slot=painel-jogo]").getByRole("switch").first().click();
    await pg.locator("[data-slot=nivel-lateral]").waitFor({ state: "detached" });
    // com a gamificação desligada, a aba Conquistas some das abas de Acompanhar
    await pg.goto(B + "/radar");
    await pg.locator("[data-slot=abas-acompanhar]").waitFor();
    afirmar((await pg.locator("[data-slot=aba-acompanhar]").count()) === 5, "com as conquistas desligadas, as abas deviam ser cinco");
    afirmar((await pg.locator("[data-slot=aba-acompanhar][data-href='/conquistas']").count()) === 0, "a aba Conquistas apareceu com a gamificação desligada");
    await pg.goto(B + "/conquistas");
    await pg.locator("[data-slot=ligar-jogo]").click();
    await pg.locator("[data-slot=cartao-nivel]").waitFor();
    await pg.locator("[data-slot=lateral] [data-slot=nivel-lateral]").waitFor();
  });

  // ---------- Acompanhar: um item no menu, abas em comum e a última aba lembrada ----------
  await etapa("acompanhar: item único no menu, abas e última aba usada", async () => {
    await pg.goto(B + "/");
    await pg.locator("[data-slot=pagina]").first().waitFor();
    // pelo começo do texto: o item Acompanhar traz "(revisão semanal atrasada)" para leitor de tela
    const nav = (nome) => pg.locator("[data-slot=lateral] [data-slot=nav-item]", { hasText: new RegExp("^" + nome) });
    // no menu padrão as telas de acompanhar viram um item só
    await nav("Acompanhar").waitFor();
    for (const nome of ["Radar", "Diário", "Decisões", "Revisão semanal", "Relatórios", "Conquistas"])
      afirmar((await nav(nome).count()) === 0, `"${nome}" não devia aparecer solto no menu padrão`);
    // a última aba usada foi Conquistas (a etapa anterior terminou nela): o item abre nela
    await nav("Acompanhar").click();
    await pg.waitForURL("**/conquistas");
    await pg.locator("[data-slot=lateral] [data-slot=nav-item][data-ativo]", { hasText: "Acompanhar" }).waitFor();
    const abas = pg.locator("[data-slot=abas-acompanhar] [data-slot=aba-acompanhar]");
    afirmar((await abas.allInnerTexts()).map((t) => t.split("\n")[0].trim()).join(",") === "Radar,Diário,Decisões,Revisão,Relatórios,Conquistas", "as abas de Acompanhar não são as seis esperadas");
    afirmar((await pg.locator("[data-slot=aba-acompanhar][aria-current=page]").innerText()).startsWith("Conquistas"), "a aba da tela aberta não ficou marcada");
    // trocar de aba: o item continua marcado e passa a abrir a nova aba
    await pg.locator("[data-slot=aba-acompanhar][data-href='/relatorios']").click();
    await pg.waitForURL("**/relatorios");
    await pg.locator("[data-slot=lateral] [data-slot=nav-item][data-ativo]", { hasText: "Acompanhar" }).waitFor();
    await pg.goto(B + "/tarefas");
    await pg.locator("[data-slot=pagina]").first().waitFor();
    afirmar((await pg.locator("[data-slot=abas-acompanhar]").count()) === 0, "as abas de Acompanhar apareceram fora das telas de acompanhar");
    await nav("Acompanhar").click();
    await pg.waitForURL("**/relatorios");
    // os atalhos de cada tela continuam valendo
    await pg.locator("[data-slot=pagina] h1").first().click();
    await pg.keyboard.press("g");
    await pg.keyboard.press("s");
    await pg.waitForURL("**/revisao");
    afirmar((await pg.locator("[data-slot=aba-acompanhar][aria-current=page]").innerText()).startsWith("Revisão"), "G S não marcou a aba Revisão");
  });

  // ---------- confiança: saúde dos dados, restaurar backup e novidades ----------
  await etapa("configurações: verificar a saúde dos dados, restaurar um backup e ver as novidades", async () => {
    await pg.goto(`${B}/configuracoes`);
    await pg.locator("[data-slot=verificar-dados]").click();
    const saude = pg.locator("[data-slot=saude-dos-dados]");
    await saude.waitFor();
    const erros = await pg.locator("[data-slot=achado][data-gravidade=erro]").evaluateAll((els) => els.map((e) => e.textContent));
    afirmar(erros.length === 0, `a verificação acusou erro nos dados do teste: ${erros.join(" | ")}`);
    afirmar(/\d+ tarefas, \d+ registros/.test(await saude.innerText()), "a verificação não mostrou os números da pasta");

    // backup de agora, depois uma mudança, depois volta
    const antes = await dados();
    await pg.getByRole("button", { name: "Fazer backup agora" }).click();
    await pg.getByText("Backup manual criado.").waitFor();
    const alvo = antes.tarefas[0];
    const nova = { id: "e2erestaurar", titulo: "Criada depois do backup (e2e)" };
    await pg.request.put(`${B}/api/tarefas/${nova.id}`, { data: { tarefa: nova, revEsperada: null } });
    await pg.request.put(`${B}/api/tarefas/${alvo.id}`, { data: { tarefa: { ...alvo, titulo: "Mudou depois do backup (e2e)" }, revEsperada: alvo.rev } });
    await pg.locator("[data-slot=lista-backups]").click();
    const linha = pg.locator("[data-slot=backup]", { hasText: "manual-" }).first();
    await linha.locator("[data-slot=restaurar-backup]").click();
    const previa = pg.locator("[data-slot=previa-backup]");
    await previa.waitFor();
    const texto = await previa.innerText();
    afirmar(texto.includes("1 tarefa criada depois vai para a lixeira") && texto.includes(nova.titulo), `a prévia não avisou da tarefa que sai:\n${texto}`);
    afirmar(texto.includes("1 tarefa volta ao que era") && texto.includes(alvo.titulo), `a prévia não avisou da tarefa que volta:\n${texto}`);
    await pg.locator("[data-slot=confirmar-restauracao]").click();
    await pg.getByText(/Backup restaurado\. O estado anterior ficou guardado em _backups\/pre-restauracao-/).waitFor();
    const depois = await dados();
    afirmar(!depois.tarefas.some((t) => t.id === nova.id), "a tarefa criada depois do backup continuou na pasta");
    afirmar(depois.tarefas.find((t) => t.id === alvo.id).titulo === alvo.titulo, "a tarefa não voltou ao título do backup");
    afirmar(depois.tarefas.length === antes.tarefas.length, "a restauração mudou a quantidade de tarefas");
    // a foto do estado anterior aparece na lista, e a tarefa que saiu está na lixeira
    await pg.locator("[data-slot=backup]", { hasText: "pre-restauracao-" }).first().waitFor();
    await pg.getByText(nova.titulo).first().waitFor();

    await pg.locator("[data-slot=ver-novidades]").click();
    await pg.locator("[data-slot=novidades]").waitFor();
    afirmar((await pg.locator("[data-slot=novidades] li").count()) >= 6, "a janela de novidades veio vazia");
    // o que é desta versão vem em destaque; o histórico por versão abre ao clicar, um item por vez
    afirmar((await pg.locator("[data-slot=novidade-atual]").count()) >= 1, "a novidade desta versão não veio em destaque");
    afirmar((await pg.locator("[data-slot=versao-anterior]").count()) === 5, "o histórico devia abrir com as cinco versões mais recentes");
    await pg.locator("[data-slot=novidades-antigas]").click();
    afirmar((await pg.locator("[data-slot=versao-anterior]").count()) >= 10, "o histórico completo veio curto");
    const antigas = pg.locator("[data-slot=novidade-anterior]");
    await antigas.nth(0).click();
    await pg.locator("[data-slot=novidade-anterior][data-state=open]").waitFor();
    await antigas.nth(1).click();
    await pg.waitForFunction(() => document.querySelectorAll("[data-slot=novidade-anterior][data-state=open]").length === 1);
    afirmar((await antigas.nth(1).getAttribute("data-state")) === "open", "o segundo item do histórico não abriu");
    await pg.keyboard.press("Escape");
    await pg.locator("[data-slot=novidades]").waitFor({ state: "detached" });
    // as etapas seguintes contam com estar fora de Configurações (lá há um segundo seletor de tema)
    await pg.goto(`${B}/tarefas`);
    await pg.locator("[data-slot=pagina]").first().waitFor();
  });

  await etapa("personalizar: cor, item da lateral e ferramenta", async () => {
    await pg.locator("[data-slot=abrir-personalizar]").click();
    const painel = pg.locator("[data-slot=personalizar]");
    await painel.waitFor();
    const nav = (nome) => pg.locator("[data-slot=lateral] [data-slot=nav-item]", { hasText: new RegExp("^" + nome) });
    // separar as telas de acompanhar: as cinco voltam ao menu e o item "Acompanhar" sai
    await painel.getByRole("radio", { name: "Lateral" }).click();
    await nav("Acompanhar").waitFor();
    afirmar((await nav("Relatórios").count()) === 0, "Relatórios apareceu solto no menu padrão");
    await painel.getByRole("switch", { name: "Mostrar as telas de acompanhar separadas no menu" }).click();
    await nav("Relatórios").waitFor();
    await nav("Acompanhar").waitFor({ state: "detached" });
    afirmar(JSON.parse(await pg.evaluate(() => localStorage.getItem("nexo:moldura"))).acompanharSeparado === true, "a escolha de separar não foi guardada");
    // esconder um item de navegação e trazê-lo de volta
    await painel.getByRole("switch", { name: "Mostrar Relatórios" }).click();
    await nav("Relatórios").waitFor({ state: "detached" });
    afirmar(JSON.parse(await pg.evaluate(() => localStorage.getItem("nexo:moldura"))).ocultos.includes("/relatorios"), "o item escondido não foi guardado");
    await painel.getByRole("switch", { name: "Mostrar Relatórios" }).click();
    await nav("Relatórios").waitFor();
    // mudar a ordem pelo teclado: Notas sobe uma posição
    await painel.getByRole("button", { name: /^Mover Notas/ }).press("ArrowUp");
    await pg.waitForFunction(() => {
      const nomes = [...document.querySelectorAll("[data-slot=lateral] [data-slot=nav-item]")].map((e) => e.textContent);
      return nomes.findIndex((n) => n.startsWith("Notas")) < nomes.findIndex((n) => n.startsWith("Pendências"));
    });
    // ferramenta da barra superior
    await painel.getByRole("radio", { name: "Superior" }).click();
    await painel.getByRole("switch", { name: "Mostrar Data e agenda" }).click();
    await pg.locator("[data-slot=ferramenta-agenda]").waitFor({ state: "detached" });
    // ferramenta que mora no menu "Mais": escondida, some também de dentro dele
    await painel.getByRole("switch", { name: "Mostrar Atalhos" }).click();
    await pg.locator("[data-slot=menu-mais]").click();
    await pg.locator("[data-slot=mais-tela-cheia]").waitFor();
    afirmar((await pg.locator("[data-slot=mais-atalhos]").count()) === 0, "Atalhos escondido continuou no menu Mais");
    await pg.keyboard.press("Escape");
    await pg.locator("[data-slot=menu]").waitFor({ state: "detached" });
    // cor de destaque
    await painel.getByRole("radio", { name: "Aparência" }).click();
    await painel.getByRole("radio", { name: "Verde" }).click();
    await pg.waitForFunction(() => document.documentElement.style.getPropertyValue("--matiz") === "155");
    await painel.getByRole("radio", { name: "Redondos" }).click();
    await pg.waitForFunction(() => document.documentElement.style.getPropertyValue("--radius") === "1.05rem");
    // a escolha vale depois de recarregar, antes mesmo de o app montar
    await pg.reload();
    await pg.waitForFunction(() => document.documentElement.style.getPropertyValue("--matiz") === "155");
    await pg.locator("[data-slot=pagina]").first().waitFor();
    afirmar((await pg.locator("[data-slot=ferramenta-agenda]").count()) === 0, "a ferramenta escondida voltou depois de recarregar");
    // voltar tudo ao padrão: o perfil em uso e a aparência
    await pg.locator("[data-slot=abrir-personalizar]").click();
    // as mudanças feitas até aqui são do perfil em uso (Completo): o seletor mostra que ele foi mexido
    await pg.locator("[data-slot=seletor-perfil][data-perfil=completo][data-modificado]").waitFor();
    await voltarAoPadrao(painel);
    await pg.waitForFunction(() => document.documentElement.style.getPropertyValue("--matiz") === "205");
    await pg.locator("[data-slot=seletor-perfil][data-perfil=completo]:not([data-modificado])").waitFor();
    await pg.locator("[data-slot=ferramenta-agenda]").waitFor();
    // o padrão volta a juntar as telas de acompanhar
    await nav("Acompanhar").waitFor();
    afirmar((await nav("Relatórios").count()) === 0, "depois de voltar ao padrão, Relatórios continuou solto no menu");
    await painel.getByRole("button", { name: "Pronto" }).click();
    await painel.waitFor({ state: "detached" });
    // o menu "Mais" leva aos atalhos de novo e ao Personalizar
    await pg.locator("[data-slot=menu-mais]").click();
    await pg.locator("[data-slot=mais-atalhos]").click();
    await pg.getByRole("dialog").filter({ hasText: "Atalhos" }).first().waitFor();
    await pg.keyboard.press("Escape");
    await pg.locator("[data-slot=menu-mais]").click();
    await pg.locator("[data-slot=mais-personalizar]").click();
    await painel.waitFor();
    await painel.getByRole("button", { name: "Pronto" }).click();
    await painel.waitFor({ state: "detached" });
  });

  // ---------- personalização (3.13): temas prontos, cor livre, tons neutros, tela Hoje e código ----------
  await etapa("personalizar: temas prontos, cor livre, tela Hoje sob medida e código para outro computador", async () => {
    await pg.goto(B + "/");
    await pg.locator("[data-slot=hoje]").waitFor();
    const raiz = (fn, arg) => pg.waitForFunction(fn, arg);
    const blocos = () => pg.evaluate(() => [...document.querySelectorAll("[data-slot=hoje] [data-bloco]")].map((e) => e.dataset.bloco));
    // o botão da tela Hoje abre o painel já na aba dela
    await pg.locator("[data-acao=personalizar-hoje]").click();
    const painel = pg.locator("[data-slot=personalizar]");
    await painel.locator("[data-slot=aba-hoje]").waitFor();
    // nome na saudação
    await painel.getByLabel("Seu nome na saudação").fill("  Ana  ");
    await pg.keyboard.press("Enter");
    await pg.locator("[data-slot=pagina] h1", { hasText: /, Ana$/ }).waitFor();
    // esconder um bloco e mudar a ordem da coluna da direita e das listas recolhidas
    afirmar((await blocos()).includes("semana"), "a semana devia aparecer por padrão");
    await painel.getByRole("switch", { name: "Mostrar 7 dias" }).click();
    await pg.locator("[data-bloco=semana]").waitFor({ state: "detached" });
    await painel.getByRole("button", { name: /^Mover Progresso de hoje/ }).press("ArrowUp");
    await raiz(() => {
      const b = [...document.querySelectorAll("[data-slot=hoje] aside [data-bloco]")].map((e) => e.dataset.bloco);
      return b.indexOf("progresso") >= 0 && b.indexOf("progresso") < b.indexOf("rotina");
    });
    await painel.getByRole("button", { name: /^Mover Bloqueadas e paradas/ }).press("ArrowUp");
    await raiz(() => {
      const b = [...document.querySelectorAll("[data-slot=resto-do-dia] [data-bloco]")].map((e) => e.dataset.bloco);
      return b.indexOf("bloqueadas") >= 0 && b.indexOf("bloqueadas") < b.indexOf("aguardando");
    });
    // a sequência da coluna principal é fixa
    const ordemDoDia = (await blocos()).filter((b) => ["proxima", "foco", "captura", "precisa"].includes(b)).join();
    afirmar(ordemDoDia === "proxima,foco,captura,precisa", "a lista do dia está fora de ordem: " + ordemDoDia);
    // tema pronto: troca cor, fundo, escuro profundo e o próprio tema de uma vez
    await painel.getByRole("radio", { name: "Aparência" }).click();
    afirmar((await painel.locator("[data-tema-pronto]").count()) >= 8, "faltam temas prontos");
    await painel.locator("[data-tema-pronto=meia-noite]").click();
    await raiz(() => {
      const h = document.documentElement;
      return h.classList.contains("dark") && h.dataset.escuro === "profundo" && h.dataset.fundo === "aurora" && h.style.getPropertyValue("--matiz") === "252";
    });
    afirmar((await painel.locator("[data-tema-pronto=meia-noite]").getAttribute("aria-checked")) === "true", "o tema aplicado não ficou marcado");
    // a miniatura tem as cores do próprio tema: a do Papel continua clara com o app escuro
    const luz = await pg.evaluate(() => {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 1;
      const cx = cv.getContext("2d");
      const brilho = (el) => {
        cx.fillStyle = getComputedStyle(el).backgroundColor;
        cx.fillRect(0, 0, 1, 1);
        const [r, g, b] = cx.getImageData(0, 0, 1, 1).data;
        return r + g + b;
      };
      return { papel: brilho(document.querySelector("[data-tema-pronto=papel] .tema-claro")), app: brilho(document.body) };
    });
    afirmar(luz.papel > 600 && luz.app < 150, "a miniatura do tema claro não usou as cores dela: " + JSON.stringify(luz));
    // cor livre: parte da cor atual e aceita qualquer matiz, com a intensidade limitada
    await painel.locator("[data-acento=livre]").click();
    await painel.locator("[data-slot=cor-livre]").waitFor();
    await raiz(() => document.documentElement.style.getPropertyValue("--matiz") === "252");
    await painel.getByRole("slider", { name: "Matiz da cor de destaque" }).press("Home");
    await raiz(() => document.documentElement.style.getPropertyValue("--matiz") === "0");
    const croma = Number(await pg.evaluate(() => document.documentElement.style.getPropertyValue("--croma")));
    afirmar(croma > 0.3 && croma <= 1, "croma da cor livre fora da faixa: " + croma);
    afirmar((await painel.locator("[data-tema-pronto][aria-checked=true]").count()) === 0, "com a cor livre, nenhum tema pronto devia ficar marcado");
    await painel.getByRole("radio", { name: "Quentes" }).click();
    await raiz(() => document.documentElement.dataset.neutros === "quente");
    // copiar o código, voltar ao padrão e colar: tudo volta
    await painel.locator("[data-acao=copiar-personalizacao]").click();
    await pg.waitForFunction(async () => (await navigator.clipboard.readText()).includes('"personalizacao"'));
    const codigo = await pg.evaluate(() => navigator.clipboard.readText());
    afirmar(codigo.length < 3000 && JSON.parse(codigo).hoje.nome === "Ana", "o código copiado não traz a personalização");
    afirmar(JSON.parse(codigo).v === 2 && JSON.parse(codigo).perfis.ativo === "completo" && !("memoria" in JSON.parse(codigo).perfis), "o código não leva os perfis (ou leva a memória deles)");
    await voltarAoPadrao(painel);
    await raiz(() => document.documentElement.style.getPropertyValue("--matiz") === "205" && document.documentElement.dataset.neutros === "mar");
    await pg.locator("[data-bloco=semana]").waitFor();
    // o nome da saudação é da pessoa, não do perfil nem da aparência: nenhuma das duas voltas apaga
    afirmar((await pg.locator("[data-slot=pagina] h1").innerText()).includes("Ana"), "voltar ao padrão apagou o nome da saudação");
    await painel.getByRole("radio", { name: "Hoje", exact: true }).click();
    await painel.getByLabel("Seu nome na saudação").fill("");
    await pg.keyboard.press("Enter");
    await pg.waitForFunction(() => !document.querySelector("[data-slot=pagina] h1").innerText.includes("Ana"));
    await painel.getByRole("radio", { name: "Aparência" }).click();
    await painel.locator("[data-acao=colar-personalizacao]").click();
    const campo = pg.getByRole("textbox", { name: "Código de personalização" });
    await campo.fill("isto não é um código");
    await pg.locator("[data-acao=aplicar-personalizacao]").click();
    await pg.getByRole("alert").filter({ hasText: "código de personalização" }).waitFor();
    afirmar((await pg.evaluate(() => document.documentElement.style.getPropertyValue("--matiz"))) === "205", "um texto qualquer mudou a aparência");
    await campo.fill("segue o código:\n" + codigo);
    await pg.locator("[data-acao=aplicar-personalizacao]").click();
    await raiz(() => document.documentElement.style.getPropertyValue("--matiz") === "0" && document.documentElement.dataset.neutros === "quente" && document.documentElement.classList.contains("dark"));
    await pg.locator("[data-slot=pagina] h1", { hasText: /, Ana$/ }).waitFor();
    await pg.locator("[data-bloco=semana]").waitFor({ state: "detached" });
    // depois de recarregar, o script do <head> aplica a mesma coisa antes da primeira pintura
    await pg.reload();
    await pg.locator("[data-slot=hoje]").waitFor();
    const depois = await pg.evaluate(() => ({ ...document.documentElement.dataset, matiz: document.documentElement.style.getPropertyValue("--matiz") }));
    afirmar(depois.matiz === "0" && depois.neutros === "quente" && depois.escuro === "profundo", "a personalização não voltou depois de recarregar: " + JSON.stringify(depois));
    // deixa tudo como veio para as próximas etapas
    await pg.locator("[data-acao=personalizar-hoje]").click();
    await painel.getByLabel("Seu nome na saudação").fill("");
    await pg.keyboard.press("Enter");
    await voltarAoPadrao(painel);
    await painel.getByRole("radio", { name: "Sistema", exact: true }).click();
    await raiz(() => !document.documentElement.classList.contains("dark") && document.documentElement.style.getPropertyValue("--matiz") === "205");
    await painel.getByRole("button", { name: "Pronto" }).click();
    await painel.waitFor({ state: "detached" });
  });

  await etapa("tarefas: seleção em lote, desfazer com Ctrl Z, visão salva e teclado", async () => {
    await pg.goto(`${B}/tarefas`);
    await pg.locator("[data-slot=contador-tarefas]").waitFor();
    await pg.getByRole("radio", { name: "Grade" }).click();
    await pg.locator("[data-slot=selecionavel]").first().waitFor();
    const itens = pg.locator("[data-slot=selecionavel]");
    const n = await itens.count();
    afirmar(n >= 2, "deveria haver pelo menos duas tarefas abertas na lista");
    // teclado: J foca a primeira, X seleciona; Ctrl + clique seleciona outra sem abrir
    await pg.evaluate(() => document.activeElement?.blur());
    await pg.keyboard.press("j");
    await pg.keyboard.press("x");
    await itens.nth(1).locator("a[href]").first().click({ modifiers: ["Control"] });
    afirmar(new URL(pg.url()).pathname === "/tarefas", "Ctrl + clique abriu a tarefa em vez de selecionar");
    await pg.locator("[data-slot=contagem-lote]", { hasText: "2 tarefas" }).waitFor();
    const ids = await itens.evaluateAll((els) => els.filter((e) => e.dataset.selecionada).map((e) => e.dataset.id));
    const antes = Object.fromEntries((await dados()).tarefas.filter((t) => ids.includes(t.id)).map((t) => [t.id, t.prioridade]));
    await pg.locator("[data-slot=barra-lote]").getByRole("button", { name: "Prioridade" }).click();
    await pg.getByRole("menuitem", { name: "1", exact: true }).click();
    await ateOsDados((d) => ids.every((id) => d.tarefas.find((t) => t.id === id).prioridade === 1), "a prioridade em lote não foi gravada");
    // o desfazer entra na pilha quando as duas gravações voltam: o aviso com "Desfazer" é o sinal
    await pg.locator("[data-sonner-toast]", { hasText: "Prioridade 1 em 2 tarefas" }).waitFor();
    await pg.evaluate(() => document.activeElement?.blur());
    await pg.keyboard.press("Control+z");
    await ateOsDados((d) => ids.every((id) => d.tarefas.find((t) => t.id === id).prioridade === antes[id]), "Ctrl Z não desfez a prioridade em lote");
    await pg.keyboard.press("Escape");
    await pg.locator("[data-slot=barra-lote]").waitFor({ state: "detached" });
    // visão salva: ordenar por prazo, salvar, mudar e voltar pela paleta
    await pg.locator("[data-slot=ordenacao]").click();
    await pg.getByRole("menuitemradio", { name: "Prazo" }).click();
    await pg.locator("[data-slot=visoes-salvas]").click();
    await pg.locator("[data-slot=salvar-visao]").click();
    await pg.getByLabel("Nome da visão").fill("Abertas por prazo");
    await pg.keyboard.press("Enter");
    await pg.locator("[data-slot=visoes-salvas]", { hasText: "Abertas por prazo" }).waitFor();
    await pg.locator("[data-slot=ordenacao]").click();
    await pg.getByRole("menuitemradio", { name: "A-Z" }).click();
    await pg.locator("[data-slot=visoes-salvas]", { hasText: "Visões" }).waitFor();
    await pg.keyboard.press("Control+k");
    await dialogo().locator("input").first().fill("abertas por prazo");
    await pg.locator('[data-paleta-item^="visao:"]').first().click();
    await pg.locator("[data-slot=ordenacao][data-valor=prazo]").waitFor();
    await pg.locator("[data-slot=visoes-salvas]", { hasText: "Abertas por prazo" }).waitFor();
  });

  await etapa("busca e perguntar acham a fala dentro da transcrição do vídeo", async () => {
    await pg.goto(`${B}/busca?q=${encodeURIComponent("achados críticos")}`);
    const achado = pg.locator("[data-slot=resultado][data-tipo=video]").first();
    await achado.waitFor();
    afirmar((await achado.innerText()).includes("Bruno"), "o resultado do vídeo não mostra quem falou");
    afirmar(((await achado.locator("a").getAttribute("href")) || "").includes("&t=10"), "o resultado do vídeo não leva ao instante da fala");
  });

  await etapa("dependências, tarefa que se repete e falar com alguém", async () => {
    const d0 = await dados();
    const abertas = d0.tarefas.filter((t) => !["concluida", "cancelada"].includes(t.status));
    afirmar(abertas.length >= 2, "precisa de duas tarefas abertas");
    const [a, b] = abertas;
    // a depende de b; b ligar em a seria ciclo
    await pg.goto(`${B}/tarefas/${a.id}`);
    await pg.locator("[data-slot=dependencias] [data-slot=combobox]").click();
    await pg.keyboard.type(b.titulo.slice(0, 12));
    await pg.keyboard.press("Enter");
    await ateOsDados((d) => (d.tarefas.find((t) => t.id === a.id).dependeDe || []).includes(b.id), "a dependência não foi gravada");
    await pg.goto(`${B}/tarefas/${b.id}`);
    await pg.locator("[data-slot=segura]").waitFor();
    await pg.locator("[data-slot=dependencias] [data-slot=combobox]").click();
    await pg.keyboard.type(a.titulo.slice(0, 12));
    await pg.keyboard.press("Enter");
    await pg.getByText("criaria um ciclo").first().waitFor();
    // modelo que se repete todo dia: vira lembrete com "Criar agora" e "Pular esta vez"
    await pg.goto(`${B}/configuracoes?aba=trabalho`);
    await pg.locator("[data-slot=novo-modelo]").click();
    await pg.getByLabel("Nome do modelo").fill("Conferir os alertas");
    await pg.getByLabel("Como o modelo se repete").click();
    await pg.getByRole("option", { name: "A cada N dias" }).click();
    await pg.getByLabel("De quantos em quantos dias").fill("1");
    await pg.locator("[data-slot=salvar-modelo]").click();
    await ateOsDados((d) => d.modelos.items.some((m) => m.nome === "Conferir os alertas" && m.repetir?.tipo === "dias"), "a repetição do modelo não foi gravada");
    await pg.locator("[data-slot=sino]").click();
    const lembrete = pg.getByRole("button", { name: /Hora de criar a tarefa de sempre/ });
    await lembrete.waitFor();
    await pg.keyboard.press("Escape");
    // falar com: anota na pessoa e aparece na pauta da reunião com ela
    await pg.goto(`${B}/pessoas?p=${encodeURIComponent("Marina")}`);
    await pg.locator("[data-slot=falar-com]").waitFor();
    await pg.getByLabel("Novo assunto para falar com Marina").fill("Pedir o calendário de treinamentos");
    await pg.keyboard.press("Enter");
    await ateOsDados((d) => (d.assuntos?.items || []).some((x) => x.texto === "Pedir o calendário de treinamentos" && !x.resolvidoEm), "o assunto não foi gravado");
    await pg.goto(`${B}/tarefas/${a.id}/reuniao`);
    await pg.locator("[data-slot=reuniao] input[placeholder='Nome e Enter']").fill("Marina");
    await pg.keyboard.press("Enter");
    await pg.getByText("Para falar com Marina").first().waitFor();
    await pg.getByRole("button", { name: "Descartar reunião" }).click();
    await pg.getByRole("button", { name: "Descartar", exact: true }).click();
    await pg.locator("[data-slot=propriedades]").waitFor();
  });

  // ---------- links e documentos como material de trabalho (3.14) ----------
  await etapa("links e documentos: um link em duas tarefas, status de chamado, trava, página e folha ligadas", async () => {
    const d0 = await dados();
    const abertas = d0.tarefas.filter((t) => !["concluida", "cancelada"].includes(t.status));
    afirmar(abertas.length >= 2, "precisa de duas tarefas abertas");
    const [a, b] = abertas;
    const GUIA = "Guia de integração da Ferramenta X";
    const guia0 = d0.links.find((l) => l.titulo === GUIA);
    afirmar(guia0, "o link criado na etapa de links sumiu");
    const guia = (d) => d.links.find((l) => l.id === guia0.id);
    const painel = pg.locator("[data-slot=links-tarefa]");
    const linha = painel.locator("[data-slot=link]", { hasText: GUIA });
    // os menus fecham com animação: espera sumirem antes de abrir outro (senão o clique pega o menu fechando)
    const semMenu = () => pg.waitForFunction(() => !document.querySelector("[role=menu]"));
    const ligarDoBanco = async () => {
      await painel.locator("[data-slot=adicionar-referencia]").click();
      await pg.keyboard.type("Guia de integ");
      await pg.locator("[data-slot=ligar-link]", { hasText: GUIA }).click();
      await linha.waitFor();
    };

    // o mesmo link passa a servir às duas tarefas (antes só dava para uma)
    await pg.goto(`${B}/tarefas/${a.id}`);
    await ligarDoBanco();
    await ateOsDados((d) => guia(d).tarefaId === a.id && (guia(d).tarefaIds || []).join() === a.id, "o link não foi ligado à primeira tarefa");
    await pg.goto(`${B}/tarefas/${b.id}`);
    await ligarDoBanco();
    await ateOsDados((d) => (guia(d).tarefaIds || []).join() === `${a.id},${b.id}` && guia(d).tarefaId === a.id, "o link não ficou nas duas tarefas (o campo antigo tem que ser a primeira)");
    await linha.locator("[data-slot=tambem-em]", { hasText: "em mais 1 tarefa" }).waitFor();

    // status de chamado, pelo menu do link
    await linha.locator("[data-slot=link-menu]").click();
    await pg.locator("[data-slot=menu-status]").click();
    await pg.getByRole("menuitemradio", { name: "Aberto" }).click();
    await semMenu();
    await ateOsDados((d) => guia(d).estado === "aberto" && !!guia(d).estadoEm, "o status não foi gravado");
    await linha.locator("[data-slot=seletor-estado-link][data-estado=aberto]").waitFor();
    await linha.locator("[data-slot=resumo-estado]", { hasText: "Aberto hoje" }).waitFor();

    // travando esta tarefa (e só esta): faixa no cabeçalho e o impedimento na linha do tempo
    await linha.locator("[data-slot=link-menu]").click();
    await pg.getByRole("menuitemcheckbox", { name: "Está travando esta tarefa" }).click();
    await semMenu();
    await ateOsDados((d) => (guia(d).trava || []).join() === b.id, "a trava não foi gravada só para esta tarefa");
    await ateOsDados((d) => d.tarefas.find((t) => t.id === b.id).registros.some((r) => r.tipo === "impedimento" && r.titulo.includes(GUIA)), "o impedimento não foi para a linha do tempo");
    const faixa = pg.locator("[data-slot=faixa-travas]");
    await faixa.locator("[data-slot=trava]", { hasText: GUIA }).waitFor();
    await linha.locator("[data-slot=trava-link]").waitFor();
    await pg.locator("[data-slot=timeline]", { hasText: `Travada por “${GUIA}”` }).first().waitFor();

    // o chamado foi concluído: a faixa some e o link mostra que não trava mais
    await faixa.locator("[data-slot=seletor-estado-link]").click();
    await pg.getByRole("menuitemradio", { name: "Concluído" }).click();
    await semMenu();
    await ateOsDados((d) => guia(d).estado === "concluido", "o status concluído não foi gravado");
    await faixa.waitFor({ state: "detached" });
    await linha.locator("[data-slot=destravou-link]").waitFor();
    await linha.locator("[data-slot=seletor-estado-link][data-estado=concluido]").waitFor();

    // na tela de Links: as duas tarefas na linha e o filtro por status
    await pg.goto(B + "/links");
    const naLista = pg.locator("[data-slot=link]", { hasText: GUIA });
    await naLista.waitFor();
    afirmar((await naLista.locator("[data-slot=tarefa-do-link]").count()) === 2, "a tela de Links não mostra as duas tarefas do link");
    await naLista.locator("[data-slot=seletor-estado-link][data-estado=concluido]").waitFor();
    await pg.getByLabel("Filtrar por status").click();
    await pg.getByRole("option", { name: "Concluído" }).click();
    await pg.waitForFunction(() => document.querySelectorAll("[data-slot=link]").length === 1);
    await pg.getByLabel("Filtrar por status").click();
    await pg.getByRole("option", { name: "Em aberto" }).click();
    await pg.getByText("Nada encontrado").waitFor();

    // página nova para a tarefa: nasce ligada, e a própria página escolhe mais tarefas
    await pg.goto(`${B}/tarefas/${a.id}`);
    await painel.locator("[data-slot=adicionar-referencia]").click();
    await pg.locator("[data-slot=nova-pagina-da-tarefa]").click();
    await pg.waitForURL("**/paginas**");
    const daTarefa = (d) => d.paginas.items.find((p) => p.titulo === a.titulo && (p.tarefaIds || []).includes(a.id));
    await ateOsDados((d) => !!daTarefa(d), "a página não nasceu ligada à tarefa");
    const seletor = pg.locator("[data-slot=editor-pagina] [data-slot=seletor-de-tarefas]");
    await pg.locator('[data-slot=editor-pagina] [data-slot=seletor-de-tarefas][data-quantas="1"]').waitFor();
    await seletor.click();
    await pg.keyboard.type(b.titulo.slice(0, 14));
    await pg.keyboard.press("Enter");
    await ateOsDados((d) => (daTarefa(d).tarefaIds || []).join() === `${a.id},${b.id}`, "a página não ficou ligada às duas tarefas");
    await pg.keyboard.press("Escape");
    await pg.goto(`${B}/tarefas/${b.id}`);
    const paginaLigada = painel.locator("[data-slot=pagina-da-tarefa]", { hasText: a.titulo });
    await paginaLigada.waitFor();
    await paginaLigada.hover();
    await paginaLigada.getByRole("button", { name: /^Desvincular/ }).click();
    await ateOsDados((d) => (daTarefa(d).tarefaIds || []).join() === a.id, "a página não foi desvinculada só desta tarefa");

    // folha nova para a tarefa, citando o link do banco com @; depois ela vira página e leva tudo junto
    await painel.locator("[data-slot=adicionar-referencia]").click();
    await pg.locator("[data-slot=nova-folha-da-tarefa]").click();
    await pg.waitForURL("**/notas**");
    const folha = (d) => d.notas.items.find((n) => (n.tarefaIds || []).join() === b.id && !n.arquivadaEm);
    await ateOsDados((d) => !!folha(d), "a folha não nasceu ligada à tarefa");
    await pg.locator('[data-slot=editor-nota] [data-slot=seletor-de-tarefas][data-quantas="1"]').waitFor();
    const texto = pg.locator("[data-slot=texto-da-folha] [data-slot=editor-rico-conteudo]");
    await texto.click();
    await pg.keyboard.type("Seguir o ");
    await pg.keyboard.type("@Guia de integ");
    await pg.locator("[data-slot=menu-editor] [role=option]", { hasText: GUIA }).first().click();
    await texto.locator('a[href="https://exemplo.com/guia-ferramenta-x"]').waitFor();
    await pg.locator("[data-slot=nota-situacao][data-situacao=salvo]").waitFor();
    const idDaFolha = folha(await dados()).id;
    afirmar(folha(await dados()).texto.includes("](https://exemplo.com/guia-ferramenta-x)"), "o link do banco não entrou no texto como link de verdade");
    await pg.locator("[data-slot=contagem-de-palavras]").waitFor();
    await pg.locator("[data-slot=virar-pagina]").click();
    await pg.waitForURL("**/paginas**");
    await ateOsDados((d) => !!d.notas.items.find((n) => n.id === idDaFolha).arquivadaEm, "a folha que virou página não foi arquivada");
    const virou = (d) => d.paginas.items.find((p) => p.texto.includes("](https://exemplo.com/guia-ferramenta-x)") && (p.tarefaIds || []).join() === b.id);
    await ateOsDados((d) => !!virou(d), "a página criada da folha não levou o texto e a tarefa ligada");

    // Ctrl + clique num link do texto abre o destino (clique simples só põe o cursor)
    await pg.locator("[data-slot=editor-pagina]").waitFor();
    if (await pg.locator("[data-slot=editor-pagina][data-modo=ler]").count()) await pg.getByRole("radio", { name: "Editar" }).click();
    await pg.evaluate(() => { window.open = (u) => { window.__abriu = String(u); return null; }; });
    const noTexto = pg.locator('[data-slot=texto-da-pagina] a[href="https://exemplo.com/guia-ferramenta-x"]');
    await noTexto.click();
    afirmar(!(await pg.evaluate(() => window.__abriu)), "clique simples num link do editor não pode abrir nada");
    await noTexto.click({ modifiers: ["Control"] });
    await pg.waitForFunction(() => window.__abriu === "https://exemplo.com/guia-ferramenta-x");
    await pg.locator("[data-slot=pagina-situacao][data-situacao=salvo]").waitFor();
  });

  // ---------- ver arquivos por dentro do app (3.15) ----------
  await etapa("arquivos por dentro do app: planilha, CSV, Word, PowerPoint, PDF, Markdown, HTML como texto e ZIP", async () => {
    const { montarDocx, montarPdf, montarPptx, montarXlsx, montarZip } = await import("./zip-de-teste.mjs");
    const XSS = "<img src=x onerror=window.__xss=1>";
    const exemplos = [
      ["achados.xlsx", montarXlsx([
        { nome: "Achados", linhas: [["Id", "Título", "Aberta em", "% corrigido"], [1001, "Injeção de SQL em /busca", { v: 46344, s: 1 }, { v: 0.5, s: 2 }], [1002, XSS, { v: 46345, s: 1 }, { v: 0.125, s: 2 }], [1003, "Cabeçalho ausente", null, 1.5]] },
        { nome: "Resumo", linhas: [["Squad", "Abertos"], ["Pagamentos", 34]] },
      ]), "Planilha de achados"],
      // CSV em ANSI (como o Excel em português grava), com ponto e vírgula e um campo entre aspas
      ["chamados.csv", Buffer.from('Chamado;Assunto;Status\n4521;Janela de mudança;Concluído\n4544;"Usuário de serviço; teste";Aberto\n', "latin1"), "Chamados em CSV"],
      ["plano.docx", montarDocx('<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Plano de adoção</w:t></w:r></w:p><w:p><w:r><w:t>O scan roda na pipeline. ' + XSS.replace(/</g, "&lt;").replace(/>/g, "&gt;") + '</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Squad</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Prazo</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'), "Plano em Word"],
      ["kickoff.pptx", montarPptx([{ titulo: "Abertura do kickoff", linhas: ["Por que agora"] }, { titulo: "Cronograma", linhas: ["Piloto em novembro", "Treinamento"] }]), "Kickoff em PowerPoint"],
      ["laudo.pdf", montarPdf("Laudo de teste"), "Laudo em PDF"],
      ["LEIAME.md", Buffer.from("# Runbook de triagem\n\nComece pelos **críticos**.\n\n" + XSS + "\n"), "Runbook em Markdown"],
      ["relatorio.html", Buffer.from("<h1>Relatório exportado</h1>\n<script>window.__xss = 1</script>\n"), "Relatório em HTML"],
      ["evidencias.zip", montarZip({ "prints/": "", "prints/tela.png": Buffer.alloc(3000, 1), "logs/scan.log": "linha\n".repeat(50) }), "Evidências em ZIP"],
      ["antiga.xls", Buffer.from("planilha no formato antigo"), "Planilha antiga"],
    ];
    const novos = [];
    for (const [nome, bytes, titulo] of exemplos) {
      const r = await (await pg.request.post(B + "/api/arquivos", { multipart: { arquivo: { name: nome, mimeType: "application/octet-stream", buffer: Buffer.from(bytes) } } })).json();
      afirmar(r.arquivo, "o arquivo de exemplo não subiu: " + nome);
      novos.push({ id: "lver" + novos.length, tipo: "arquivo", titulo, arquivo: r.arquivo, nomeArquivo: r.nomeArquivo, tamanho: r.tamanho, descricao: "", tags: [], criadoEm: new Date().toISOString() });
    }
    const bruto = await (await pg.request.get(B + "/api/dados")).json();
    const gravou = await pg.request.put(B + "/api/links", { data: { items: [...bruto.links.items, ...novos], revEsperada: bruto.links.rev } });
    afirmar(gravou.ok(), "os links dos arquivos de exemplo não foram gravados");

    await pg.goto(B + "/links");
    const endereco = pg.url();
    const visor = pg.locator("[data-slot=visor-de-arquivo]");
    const abrir = async (titulo, jeito) => {
      await pg.locator("[data-slot=link]", { hasText: titulo }).locator("[data-slot=link-titulo]").click();
      await pg.locator(`[data-slot=visor-de-arquivo][data-jeito=${jeito}] [data-slot=visor-corpo][data-fase=pronto]`).waitFor();
      afirmar(pg.url() === endereco && (await ctx.pages()).length === 1, "abrir o arquivo não pode trocar de tela nem abrir outra aba: " + titulo);
    };
    const fecharVisor = async () => {
      await pg.keyboard.press("Escape");
      await visor.waitFor({ state: "detached" });
    };

    // planilha: abas, valores como se lê em português, célula inteira, filtro
    await abrir("Planilha de achados", "planilha");
    afirmar((await visor.locator("[data-slot=aba-da-planilha]").count()) === 2, "a planilha devia mostrar as duas abas");
    const celula = (ref) => visor.locator(`[data-slot=celula][data-ref=${ref}]`);
    afirmar((await celula("B2").innerText()) === "Injeção de SQL em /busca", "o texto da célula B2 não veio");
    afirmar((await celula("C2").innerText()) === "18/11/2026", "a data da planilha tem que aparecer como data, não como número: " + (await celula("C2").innerText()));
    afirmar((await celula("D2").innerText()) === "50%" && (await celula("D4").innerText()) === "1,5", "percentual e decimal têm que sair como se lê em português");
    afirmar((await celula("B3").innerText()) === XSS, "conteúdo com cara de HTML tem que aparecer como texto");
    await celula("B2").click();
    await visor.locator("[data-slot=celula-escolhida]", { hasText: "Injeção de SQL em /busca" }).waitFor();
    await visor.getByLabel("Filtrar as linhas da planilha").fill("cabecalho");
    await visor.locator("[data-slot=contagem-de-linhas]", { hasText: "1 de 3 linhas" }).waitFor();
    afirmar((await visor.locator("[data-slot=linha-da-planilha]").count()) === 2, "com o filtro, ficam o cabeçalho e a linha achada");
    await visor.locator("[data-slot=aba-da-planilha]", { hasText: "Resumo" }).click();
    await visor.locator("[data-slot=celula][data-ref=A2]", { hasText: "Pagamentos" }).waitFor();
    await fecharVisor();
    afirmar(await pg.locator("[data-slot=link-titulo]", { hasText: "Planilha de achados" }).evaluate((el) => el === document.activeElement), "ao fechar, o foco volta para o link do arquivo");

    // CSV em ANSI: acentos certos, separador achado, campo entre aspas inteiro
    await abrir("Chamados em CSV", "tabela");
    afirmar((await celula("C2").innerText()) === "Concluído" && (await celula("B2").innerText()) === "Janela de mudança", "os acentos do CSV em ANSI vieram errados");
    afirmar((await celula("B3").innerText()) === "Usuário de serviço; teste", "o campo entre aspas do CSV foi partido");
    await fecharVisor();

    // Word e PowerPoint: o texto, na ordem
    await abrir("Plano em Word", "documento");
    await visor.locator("[data-slot=visor-documento] h1", { hasText: "Plano de adoção" }).waitFor();
    await visor.locator("[data-slot=visor-documento] td", { hasText: "Prazo" }).waitFor();
    await visor.getByText("O scan roda na pipeline. " + XSS).waitFor();
    await fecharVisor();
    await abrir("Kickoff em PowerPoint", "slides");
    afirmar((await visor.locator("[data-slot=slide]").count()) === 2, "a apresentação devia ter dois slides");
    afirmar((await visor.locator("[data-slot=slide]").first().innerText()).includes("Abertura do kickoff"), "o primeiro slide tem que ser o primeiro da apresentação, não o primeiro arquivo");
    await fecharVisor();

    // PDF: embutido pelo leitor do navegador, só com o pedido do visor
    await abrir("Laudo em PDF", "pdf");
    const srcDoPdf = await visor.locator("iframe[data-slot=visor-pdf]").getAttribute("src");
    afirmar(/^\/api\/arquivos\?p=[^&]+&ver=1$/.test(srcDoPdf), "o PDF tem que ser pedido pela rota de anexos com ver=1: " + srcDoPdf);
    const cabDoPdf = (await pg.request.get(B + srcDoPdf)).headers();
    afirmar(cabDoPdf["content-security-policy"] === "frame-ancestors 'self'" && cabDoPdf["content-type"] === "application/pdf", "o PDF do visor veio com cabeçalhos errados");
    await fecharVisor();

    // Markdown desenhado pelo leitor do app (HTML dentro dele é texto) e o texto cru
    await abrir("Runbook em Markdown", "markdown");
    await visor.locator("[data-slot=visor-markdown] h1", { hasText: "Runbook de triagem" }).waitFor();
    await visor.locator("[data-slot=visor-markdown] strong", { hasText: "críticos" }).waitFor();
    await visor.getByRole("radio", { name: "Texto cru" }).click();
    await visor.locator("[data-slot=visor-codigo]", { hasText: "# Runbook de triagem" }).waitFor();
    await fecharVisor();

    // HTML anexado aparece como código-fonte: nada dele roda
    await abrir("Relatório em HTML", "texto");
    await visor.locator("[data-slot=visor-codigo]", { hasText: "<script>window.__xss = 1</script>" }).waitFor();
    afirmar((await visor.locator("[data-slot=visor-texto] h1").count()) === 0, "o HTML anexado não pode ser interpretado");
    await fecharVisor();

    // ZIP: a lista do que tem dentro
    await abrir("Evidências em ZIP", "zip");
    afirmar((await visor.locator("[data-slot=entrada-do-zip]").count()) === 2, "o ZIP devia listar os dois arquivos (a pasta não conta)");
    await visor.locator("[data-slot=entrada-do-zip]", { hasText: "logs/scan.log" }).waitFor();
    await fecharVisor();

    afirmar(!(await pg.evaluate(() => window.__xss)), "conteúdo de um arquivo anexado foi executado");

    // os anexos abertos direto no navegador vão em sandbox (a política das telas não passa por cima)
    const direto = (await pg.request.get(B + "/api/arquivos?p=" + encodeURIComponent(novos[6].arquivo))).headers();
    afirmar(/^sandbox/.test(direto["content-security-policy"] || "") && direto["x-frame-options"] === "DENY", "o anexo aberto direto tem que ir em sandbox: " + direto["content-security-policy"]);

    // formato antigo do Office não abre por dentro: o link segue (baixa) e um aviso diz o que fazer
    // (o teste segura a navegação do link depois de o app tratar o clique, para não baixar nada de verdade)
    await pg.evaluate(() => window.addEventListener("click", (e) => { window.__seguiuOLink = !e.defaultPrevented; e.preventDefault(); }, { once: true }));
    await pg.locator("[data-slot=link]", { hasText: "Planilha antiga" }).locator("[data-slot=link-titulo]").click();
    await pg.getByText("salve como .xlsx para ver aqui").waitFor();
    afirmar(await pg.evaluate(() => window.__seguiuOLink === true), "para o formato antigo, o link tem que seguir normalmente (baixar)");
    afirmar((await visor.count()) === 0, "planilha no formato antigo não abre o visor");
  });

  await etapa("criar sem sair de onde está: categoria, tarefa e tags na hora, menu Criar, paleta e a tela de tags", async () => {
    const d0 = await dados();
    const abertas = d0.tarefas.filter((t) => !["concluida", "cancelada"].includes(t.status));
    afirmar(abertas.length >= 2, "precisa de duas tarefas abertas");
    const comRegistro = abertas.find((t) => t.registros.some((r) => r.tipo !== "marco"));
    afirmar(comRegistro, "precisa de uma tarefa aberta com um registro");
    const a = comRegistro;
    const b = abertas.find((t) => t.id !== a.id);
    const tarefa = (d, id) => d.tarefas.find((t) => t.id === id);
    const cat = (d, nome) => d.categorias.find((c) => c.nome === nome);
    const semBalao = () => pg.waitForFunction(() => !document.querySelector("[data-radix-popper-content-wrapper]"));
    const aviso = (texto) => pg.locator("[data-sonner-toast]", { hasText: texto }).first();

    // ---- categoria que ainda não existe, criada da faixa de propriedades da tarefa (antes: ir à tela de Categorias) ----
    await pg.goto(`${B}/tarefas/${a.id}`);
    await pg.locator("[data-slot=prop-categoria]").click();
    await pg.keyboard.type("Fluxo sem sair");
    await pg.locator("[data-slot=criar-categoria]").click();
    await ateOsDados((d) => cat(d, "Fluxo sem sair") && tarefa(d, a.id).categoriaId === cat(d, "Fluxo sem sair").id, "a categoria criada no lugar não foi gravada na tarefa");
    await aviso("Categoria “Fluxo sem sair” criada").waitFor();
    afirmar(new URL(pg.url()).pathname === `/tarefas/${a.id}`, "criar a categoria tirou o usuário da tarefa");
    await pg.locator("[data-slot=prop-categoria]", { hasText: "Fluxo sem sair" }).waitFor();
    // digitar de novo o mesmo nome (com outra caixa) não duplica: a opção de criar nem aparece
    await pg.locator("[data-slot=prop-categoria]").click();
    await pg.keyboard.type("fluxo SEM sair");
    await pg.locator("[data-slot=lista-de-categorias] [role=option]", { hasText: "Fluxo sem sair" }).waitFor();
    afirmar((await pg.locator("[data-slot=criar-categoria]").count()) === 0, "ofereceu criar uma categoria que já existe");
    await pg.keyboard.press("Escape");
    await semBalao();

    // ---- depender de uma tarefa que ainda não está no app: ela nasce no seletor, na mesma categoria, já ligada ----
    await pg.getByRole("combobox", { name: "Ligar uma tarefa de que esta depende" }).click();
    await pg.keyboard.type("Liberar o acesso de leitura");
    await pg.getByRole("option", { name: /Criar .*Liberar o acesso de leitura/ }).click();
    await ateOsDados((d) => {
      const nova = d.tarefas.find((t) => t.titulo === "Liberar o acesso de leitura");
      return nova && (tarefa(d, a.id).dependeDe || []).includes(nova.id) && nova.categoriaId === tarefa(d, a.id).categoriaId && nova.registros.some((r) => r.tipo === "marco");
    }, "a tarefa criada no seletor de dependências não nasceu ligada (ou sem o marco de criação)");
    await semBalao();
    // o seletor devolve o foco a si mesmo quando a segunda gravação termina: se isso cair depois de a próxima
    // janela abrir, a lista dela fecha (foco fora). Uma pessoa não chega à próxima ação tão rápido.
    await pg.waitForTimeout(300);

    // ---- mover um registro para uma tarefa que ainda não existe ----
    const registro = a.registros.find((r) => r.tipo !== "marco");
    await pg.locator(`#reg-${registro.id} [data-slot=registro-menu]`).click();
    await pg.getByRole("menuitem", { name: /Mover para outra tarefa/ }).click();
    await dialogo().getByRole("combobox", { name: "Tarefa de destino" }).click();
    await pg.keyboard.type("Demanda que faltava cadastrar");
    await pg.getByRole("option", { name: /Criar .*Demanda que faltava cadastrar/ }).click();
    await dialogo().getByRole("combobox", { name: "Tarefa de destino" }).filter({ hasText: "Demanda que faltava cadastrar" }).waitFor();
    const antesDeMover = tarefa(await dados(), a.id).registros.length;
    await dialogo().locator("[data-slot=confirmar-mover]").click();
    await ateOsDados((d) => {
      const nova = d.tarefas.find((t) => t.titulo === "Demanda que faltava cadastrar");
      return nova && nova.registros.filter((r) => r.tipo !== "marco").length === 1 && tarefa(d, a.id).registros.length === antesDeMover - 1;
    }, "o registro não foi para a tarefa criada no seletor");

    // ---- menu "Criar" da barra lateral: categoria nova por cima da tela em que se está ----
    await pg.goto(`${B}/pendencias`);
    await pg.locator("[data-slot=criar-outra-coisa]").click();
    await pg.locator("[data-slot=criar-categoria]").click();
    await dialogo().locator("input").first().fill("Criada pelo menu");
    await pg.keyboard.press("Control+Enter");
    await ateOsDados((d) => !!cat(d, "Criada pelo menu"), "a categoria criada pelo menu da barra lateral não foi gravada");
    await dialogo().waitFor({ state: "detached" });
    afirmar(new URL(pg.url()).pathname === "/pendencias", "criar pelo menu tirou o usuário da tela");

    // ---- link novo pelo menu, com categoria e tarefa criadas dentro do próprio formulário ----
    await pg.locator("[data-slot=criar-outra-coisa]").click();
    await pg.locator("[data-slot=criar-link]").click();
    await dialogo().getByPlaceholder(/https/).first().fill("https://exemplo.local/padrao-de-acesso");
    await dialogo().getByRole("combobox", { name: "Vincular à categoria" }).click();
    await pg.keyboard.type("Acessos");
    await pg.locator("[data-slot=criar-categoria]").click();
    await dialogo().getByRole("combobox", { name: "Vincular à categoria" }).filter({ hasText: "Acessos" }).waitFor();
    await dialogo().getByRole("combobox", { name: "Usar nas tarefas" }).click();
    await pg.keyboard.type("Revisar o padrão de acesso");
    await pg.getByRole("option", { name: /Criar .*Revisar o padrão de acesso/ }).click();
    await ateOsDados((d) => d.tarefas.some((t) => t.titulo === "Revisar o padrão de acesso" && t.categoriaId === cat(d, "Acessos")?.id), "a tarefa criada no formulário de link não nasceu na categoria escolhida");
    await pg.keyboard.press("Escape");
    await semBalao();
    await dialogo().getByPlaceholder("Como você vai reconhecer isso depois").fill("Padrão de acesso");
    await pg.keyboard.press("Control+Enter");
    await ateOsDados((d) => {
      const l = d.links.find((x) => x.titulo === "Padrão de acesso");
      const t = d.tarefas.find((x) => x.titulo === "Revisar o padrão de acesso");
      return l && t && l.categoriaId === cat(d, "Acessos").id && (l.tarefaIds || []).join() === t.id;
    }, "o link criado pelo menu não ficou com a categoria e a tarefa criadas no formulário");

    // ---- paleta: criar página e chegar à tela de tags ----
    const nPaginas = (await dados()).paginas.items.length;
    await pg.keyboard.press("Control+k");
    await pg.locator("[data-slot=paleta] input").first().fill("nova pagina");
    await pg.locator('[data-paleta-item="criar:pagina"]').click();
    await pg.waitForURL(/\/paginas(\?|$)/);
    await ateOsDados((d) => d.paginas.items.length === nPaginas + 1, "a paleta não criou a página");
    await pg.keyboard.press("Control+k");
    await pg.locator("[data-slot=paleta] input").first().fill("gerenciar tags");
    await pg.locator('[data-paleta-item="acao:tags"]').click();
    await pg.waitForURL(/\/categorias\?aba=tags/);

    // ---- ações em lote: tag e categoria novas em duas tarefas de uma vez ----
    await pg.goto(`${B}/tarefas`);
    await pg.locator("[data-slot=contador-tarefas]").waitFor();
    await pg.getByRole("radio", { name: "Grade" }).click();
    const itens = pg.locator("[data-slot=selecionavel]");
    await itens.first().waitFor();
    await pg.evaluate(() => document.activeElement?.blur());
    await pg.keyboard.press("j");
    await pg.keyboard.press("x");
    await itens.nth(1).locator("a[href]").first().click({ modifiers: ["Control"] });
    await pg.locator("[data-slot=contagem-lote]", { hasText: "2 tarefas" }).waitFor();
    const ids = await itens.evaluateAll((els) => els.filter((e) => e.dataset.selecionada).map((e) => e.dataset.id));
    await pg.locator("[data-slot=lote-tags]").click();
    await pg.keyboard.type("Esteira");
    await pg.locator("[data-slot=criar-tag]").click();
    await ateOsDados((d) => ids.every((id) => tarefa(d, id).tags.includes("Esteira")), "a tag em lote não foi gravada nas duas tarefas");
    await pg.keyboard.press("Escape");
    await semBalao();
    await pg.locator("[data-slot=lote-categoria]").click();
    await pg.keyboard.type("Lote novo");
    await pg.locator("[data-slot=criar-categoria]").click();
    await ateOsDados((d) => cat(d, "Lote novo") && ids.every((id) => tarefa(d, id).categoriaId === cat(d, "Lote novo").id), "a categoria criada na barra de lote não foi para as duas tarefas");
    await aviso("2 tarefas em Lote novo").waitFor();
    // o balão da categoria ainda está saindo de cena: um Esc cedo demais fecha o balão, não a seleção (falhou assim na 3.40 e na 3.43)
    await semBalao();
    await pg.keyboard.press("Escape");
    await pg.locator("[data-slot=barra-lote]").waitFor({ state: "detached" });
    // e a categoria também muda pelo botão direito da tarefa
    await itens.filter({ has: pg.locator(`a[href="/tarefas/${ids[0]}"]`) }).first().click({ button: "right" });
    await pg.getByRole("menuitem", { name: "Categoria" }).click();
    await pg.getByRole("menuitemradio", { name: "Criada pelo menu" }).click();
    await ateOsDados((d) => tarefa(d, ids[0]).categoriaId === cat(d, "Criada pelo menu").id, "o submenu Categoria do menu da tarefa não gravou");

    // ---- a tela de tags: parecidas, juntar, desfazer, renomear e tirar de tudo ----
    // a segunda tarefa do lote ganha a mesma tag escrita no plural, pelo campo de tags da própria tarefa
    await pg.goto(`${B}/tarefas/${ids[1]}`);
    await pg.locator("[data-slot=prop-tags] button").first().click();
    await pg.keyboard.type("esteiras,");
    await ateOsDados((d) => tarefa(d, ids[1]).tags.includes("esteiras"), "a tag digitada na tarefa não foi gravada");
    // o campo sugere as tags do app inteiro (a do link entra na lista da tarefa)
    await pg.locator("[data-slot=gerenciar-tags]").click();
    await pg.waitForURL(/\/categorias\?aba=tags/);
    const grupo = pg.locator("[data-slot=tags-parecidas]", { hasText: "esteiras" });
    await grupo.waitFor();
    await grupo.locator("[data-slot=juntar-parecidas]", { hasText: "Esteira" }).click();
    await dialogo().getByRole("button", { name: "Juntar" }).click();
    await ateOsDados((d) => ids.every((id) => tarefa(d, id).tags.includes("Esteira")) && !d.tarefas.some((t) => t.tags.includes("esteiras")), "juntar as tags parecidas não gravou");
    afirmar(tarefa(await dados(), ids[1]).tags.filter((t) => t === "Esteira").length === 1, "juntar deixou a tag repetida no mesmo item");
    // pela chave, não pelo texto: o texto casa sem maiúsculas e por pedaço, e "esteiras" também tem "Esteira"
    await pg.locator("[data-slot=tag-aberta][data-tag=esteira]").waitFor();
    // desfazer devolve a grafia que cada item tinha
    await aviso("juntada em “Esteira”").waitFor();
    await pg.evaluate(() => document.activeElement?.blur());
    await pg.keyboard.press("Control+z");
    await ateOsDados((d) => tarefa(d, ids[1]).tags.includes("esteiras") && tarefa(d, ids[1]).tags.includes("Esteira"), "Ctrl Z não devolveu a tag que tinha sido juntada");
    // renomear para um nome que já existe avisa que vai juntar
    await pg.locator("[data-slot=tag-do-inventario][data-tag=esteiras]").click();
    await pg.locator("[data-slot=tag-aberta][data-tag=esteiras]").waitFor();
    await pg.locator("[data-slot=nome-da-tag]").fill("esteira");
    await pg.locator("[data-slot=renomear-tag]", { hasText: "Juntar" }).click();
    await dialogo().getByRole("button", { name: "Juntar" }).click();
    await ateOsDados((d) => !d.tarefas.some((t) => t.tags.includes("esteiras")), "renomear para uma tag que já existe não juntou as duas");
    // renomear de verdade: muda em todos os itens de uma vez, e o endereço acompanha
    // a tela troca para a tag juntada: digitar antes disso perderia o texto (trocar de tag recomeça o campo)
    await pg.locator("[data-slot=tag-aberta][data-tag=esteira]").waitFor();
    await pg.locator("[data-slot=nome-da-tag]").fill("  esteira de entrega, ");
    await pg.locator("[data-slot=renomear-tag]", { hasText: "Renomear" }).click();
    await ateOsDados((d) => ids.every((id) => tarefa(d, id).tags.includes("esteira de entrega")) && !d.tarefas.some((t) => t.tags.includes("Esteira")), "renomear a tag não gravou em todos os itens");
    await pg.waitForURL(/tag=esteira(%20|\+)de(%20|\+)entrega/);
    afirmar((await pg.locator("[data-slot=itens-da-tag][data-onde=Tarefas] li").count()) === 2, "a tag aberta deveria listar as duas tarefas");
    // tirar de tudo pede confirmação e tem volta pelo aviso
    await pg.locator("[data-slot=tirar-tag]").click();
    await dialogo().getByRole("button", { name: "Tirar a tag" }).click();
    await ateOsDados((d) => !d.tarefas.some((t) => t.tags.includes("esteira de entrega")), "tirar a tag de tudo não gravou");
    await aviso("Tag “esteira de entrega” tirada de 2 itens").getByRole("button", { name: "Desfazer" }).click();
    await ateOsDados((d) => ids.every((id) => tarefa(d, id).tags.includes("esteira de entrega")), "desfazer não devolveu a tag tirada");
    // nada do que não tinha a tag foi tocado: as outras tags continuam onde estavam
    const fim = await dados();
    afirmar(tarefa(fim, a.id).categoriaId === cat(fim, "Fluxo sem sair").id || ids.includes(a.id), "a categoria da primeira tarefa mudou sem ninguém pedir");
  });

  // ---------- 3.17 ----------
  await etapa("3.17: checklist da tarefa, e-mail colado, participante cadastrado, filtro por tag e importar um export", async () => {
    const J = { "Content-Type": "application/json" };
    const tarefa = (d, id) => d.tarefas.find((t) => t.id === id);
    const itens = (d, id) => (tarefa(d, id).checklist || []).map((i) => `${i.feito ? "x" : " "} ${i.texto}`).join("|");
    const aviso = (texto) => pg.locator("[data-sonner-toast]", { hasText: texto }).first();
    const contador = (n) => pg.locator("[data-slot=contador-tarefas]", { hasText: new RegExp(`^${n} de `) }).waitFor();

    // duas tarefas e uma página com tags, criadas pela API para a etapa não depender do que as outras deixaram
    for (const t of [
      { id: "e2e317a", titulo: "Tarefa do checklist 317", tags: ["tag317", "outra317"] },
      { id: "e2e317b", titulo: "Outra com a tag 317", tags: ["TAG317"] },
    ]) {
      afirmar((await pg.request.put(`${B}/api/tarefas/${t.id}`, { headers: J, data: { tarefa: t, revEsperada: null } })).ok(), "não consegui criar a tarefa da etapa");
    }
    const pags = (await dados()).paginas;
    afirmar(
      (await pg.request.put(`${B}/api/paginas`, { headers: J, data: { items: [...pags.items, { id: "pg317", titulo: "Página com a tag 317", texto: "texto", tags: ["tag317"] }], revEsperada: pags.rev } })).ok(),
      "não consegui criar a página da etapa",
    );

    // ---- checklist: Enter adiciona, colar uma lista cria um item por linha, marcar, editar no lugar e tirar com Desfazer ----
    await pg.goto(`${B}/tarefas/e2e317a`);
    await pg.locator("[data-slot=comecar-checklist]").click();
    const novo = pg.locator("[data-slot=novo-item-do-checklist]");
    await novo.fill("Pedir os acessos");
    await novo.press("Enter");
    await ateOsDados((d) => itens(d, "e2e317a") === "  Pedir os acessos", "o primeiro item do checklist não foi gravado");
    await pg.evaluate(() => navigator.clipboard.writeText("- Rodar o scan\n- [x] Agendar a abertura\n\n2. Treinar o squad"));
    await novo.focus();
    await pg.keyboard.press("Control+V");
    await ateOsDados((d) => itens(d, "e2e317a") === "  Pedir os acessos|  Rodar o scan|x Agendar a abertura|  Treinar o squad", "a lista colada não virou um item por linha");
    await pg.getByRole("checkbox", { name: "Marcar como feito: Pedir os acessos" }).click();
    await pg.locator("[data-slot=progresso-do-checklist]", { hasText: "2 de 4" }).waitFor();
    await pg.locator("[data-slot=texto-do-item]", { hasText: "Rodar o scan" }).click();
    await pg.getByLabel("Texto do item").fill("Rodar o primeiro scan");
    await pg.getByLabel("Texto do item").press("Enter");
    await ateOsDados((d) => itens(d, "e2e317a").includes("  Rodar o primeiro scan"), "a edição do item não foi gravada");
    await pg.getByRole("button", { name: "Ações do item: Treinar o squad" }).click();
    await pg.locator("[data-slot=tirar-item]").click();
    await ateOsDados((d) => tarefa(d, "e2e317a").checklist.length === 3, "o item não saiu do checklist");
    await aviso("Item tirado do checklist").getByRole("button", { name: "Desfazer" }).click();
    await ateOsDados((d) => itens(d, "e2e317a") === "x Pedir os acessos|  Rodar o primeiro scan|x Agendar a abertura|  Treinar o squad", "desfazer não devolveu o item");
    afirmar(tarefa(await dados(), "e2e317a").registros.every((r) => r.proximosPassos.length === 0), "item do checklist virou passo");

    // ---- e-mail colado: preenche título, data, hora e participantes; o texto entra sem virar formatação ----
    await pg.locator('[data-slot=registrar][data-tipo=reuniao]').click();
    await dialogo().locator("[data-slot=editor-registro]").waitFor();
    await pg.locator("[data-slot=colar-email-botao]").click();
    await pg.locator("[data-slot=colar-email]").getByLabel("Texto do e-mail").fill(
      "De: Otto Teste <otto.teste@exemplo.local>\nEnviada em: quinta-feira, 19 de novembro de 2026 14:32\nPara: Prado, Zuleica <zuleica.prado@exemplo.local>\nAssunto: RES: Acesso ao repositório 317\n\nOi.\n\n# não é título\n- nem lista\nLiberamos **até sexta**. <script>window.__vazou = 1</script>\n",
    );
    const lido = pg.locator("[data-slot=email-reconhecido]");
    await lido.getByText("Acesso ao repositório 317").waitFor();
    afirmar((await lido.innerText()).includes("19/11/26 14:32"), "a data do e-mail não foi lida");
    afirmar((await lido.innerText()).includes("Otto Teste, Zuleica Prado"), "as pessoas do e-mail não foram lidas (ou “Sobrenome, Nome” não foi desinvertido)");
    await pg.locator("[data-slot=trazer-email]").click();
    await pg.locator("[data-slot=colar-email]").waitFor({ state: "detached" });
    const ed = pg.locator("[data-slot=editor-registro]");
    await ed.locator("[data-slot=campo-chips] [data-slot=chip]", { hasText: "Zuleica Prado" }).waitFor();
    afirmar((await ed.locator("[data-foco-inicial]").inputValue()) === "Acesso ao repositório 317", "o assunto não virou o título");
    const anot = ed.locator("[data-slot=anotacoes] [data-slot=editor-rico-conteudo]");
    await anot.getByText("# não é título").waitFor();
    afirmar((await anot.locator("h1, h2, h3, ul, ol, script").count()) === 0, "o texto do e-mail virou formatação no editor");
    afirmar((await anot.innerText()).includes("<script>window.__vazou = 1</script>"), "a marcação do e-mail não ficou como texto");
    afirmar(!(await pg.evaluate(() => "__vazou" in window)), "script do e-mail foi executado");

    // ---- quem não está no cadastro entra com um clique, sem sair do registro ----
    const semCadastro = ed.locator('[data-slot=cadastrar-participante][data-nome="Zuleica Prado"]');
    await semCadastro.click();
    await ateOsDados((d) => d.pessoas.items.some((p) => p.nome === "Zuleica Prado" && p.origem === "registros"), "a pessoa não foi para o cadastro");
    await semCadastro.waitFor({ state: "detached" });
    await aviso("Zuleica Prado agora está no cadastro de pessoas").waitFor();
    await ed.locator('[data-slot=cadastrar-participante][data-nome="Otto Teste"]').waitFor();
    await dialogo().getByRole("button", { name: "Salvar registro" }).click();
    await pg.locator("[data-slot=editor-registro]").waitFor({ state: "detached" });
    await ateOsDados((d) => {
      const r = tarefa(d, "e2e317a").registros.find((x) => x.titulo === "Acesso ao repositório 317");
      return r && r.tipo === "nota" && r.data === "2026-11-19" && r.hora === "14:32" && r.participantes.join("|") === "Otto Teste|Zuleica Prado" && r.anotacoes.includes("\\# não é título") && r.anotacoes.includes("&lt;script>");
    }, "o registro com o e-mail não foi gravado como esperado");
    afirmar((await pg.locator("[data-slot=timeline] script").count()) === 0, "a linha do tempo desenhou marcação do e-mail");

    // ---- filtro por tag na lista de tarefas: uma tag, duas (precisa ter as duas), tirar pela etiqueta ----
    await pg.goto(`${B}/tarefas?status=todas`);
    await pg.locator("[data-slot=filtro-de-tags]").click();
    await pg.locator("[data-slot=opcao-de-tag]", { hasText: /^tag317/i }).click();
    await contador(2);
    afirmar(new URL(pg.url()).searchParams.getAll("tag").length === 1, "a tag escolhida não foi para o endereço");
    await pg.locator("[data-slot=opcao-de-tag]", { hasText: "outra317" }).click();
    await contador(1);
    await pg.keyboard.press("Escape");
    await pg.locator("[data-slot=filtro-de-tags][data-ativas='2']").waitFor();
    await pg.getByRole("button", { name: "Tirar o filtro tag outra317" }).click();
    await contador(2);
    // da aba Tags, "Ver na lista" abre a lista já filtrada
    await pg.goto(`${B}/categorias?aba=tags&tag=tag317`);
    await pg.locator("[data-slot=ver-na-lista]").first().click();
    await pg.waitForURL(/\/tarefas\?.*tag=tag317/i);
    await contador(2);
    // páginas: /paginas?tag= abre a Lista filtrada, e a tag da linha tira o filtro
    await pg.goto(`${B}/paginas?tag=tag317`);
    await pg.locator("[data-slot=lista-de-paginas] [data-slot=filtro-de-tags][data-ativas='1']").waitFor();
    await pg.waitForFunction(() => document.querySelectorAll("[data-slot=linha-de-pagina]").length === 1);
    afirmar((await pg.locator("[data-slot=linha-de-pagina]").innerText()).includes("Página com a tag 317"), "a lista de páginas não filtrou pela tag");
    await pg.locator("[data-slot=linha-de-pagina] [data-slot=tag][data-ativa]").click();
    await pg.waitForFunction(() => document.querySelectorAll("[data-slot=linha-de-pagina]").length > 1);

    // ---- importar um export: entra o que falta, o diferente fica como está (padrão) e nada é apagado ----
    const antes = await dados();
    const lixoAntes = (await (await pg.request.get(`${B}/api/lixeira`)).json()).itens.length;
    const arquivo = JSON.parse(await (await pg.request.get(`${B}/api/exportar`)).text());
    const doArquivo = arquivo.tarefas.find((t) => t.id === "e2e317a");
    doArquivo.titulo = "Título que veio do arquivo";
    doArquivo.atualizadaEm = "2020-01-01T00:00:00.000Z";
    arquivo.tarefas.push(
      { id: "e2e317novo", titulo: "Só existe no arquivo 317", criadaEm: "2026-11-01T10:00:00.000Z", atualizadaEm: "2026-11-01T10:00:00.000Z" },
      { id: "../fora317", titulo: "Sai da pasta" },
    );
    const entregar = async () => {
      await pg.locator("[data-slot=importar-export]").click();
      await pg.locator("[data-slot=importar-exportacao] input[type=file]").setInputFiles({ name: "nexo-export-317.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(arquivo)) });
    };
    await pg.goto(`${B}/configuracoes`);
    await entregar();
    await pg.locator("[data-slot=previa-importacao][data-entram='1'][data-conflitos='1']").waitFor();
    await pg.locator("[data-slot=previa-importacao]").getByText("ficou de fora").waitFor();
    afirmar(!tarefa(await dados(), "e2e317novo"), "a prévia da importação gravou alguma coisa");
    await pg.locator("[data-slot=confirmar-importacao]").click();
    await pg.locator("[data-slot=importar-exportacao]").waitFor({ state: "detached" });
    await ateOsDados(
      (d) => tarefa(d, "e2e317novo") && tarefa(d, "e2e317a").titulo === "Tarefa do checklist 317" && d.tarefas.length === antes.tarefas.length + 1,
      "importar (manter o daqui) não trouxe a tarefa nova ou mexeu na que já existia",
    );
    // de novo, agora escolhendo ficar com o do arquivo
    await entregar();
    await pg.locator("[data-slot=previa-importacao][data-entram='0'][data-conflitos='1']").waitFor();
    await pg.locator("[data-slot=modo-da-importacao]").getByText("O do arquivo").click();
    await pg.locator("[data-slot=modo-da-importacao] [role=status]", { hasText: "1 item daqui é trocado" }).waitFor();
    await pg.locator("[data-slot=confirmar-importacao]").click();
    await pg.locator("[data-slot=importar-exportacao]").waitFor({ state: "detached" });
    await ateOsDados((d) => tarefa(d, "e2e317a").titulo === "Título que veio do arquivo" && tarefa(d, "e2e317a").checklist.length === 4, "importar (o do arquivo) não trocou a tarefa");
    const fim = await dados();
    afirmar(antes.tarefas.every((t) => tarefa(fim, t.id)), "importar tirou uma tarefa que estava aqui");
    afirmar((await (await pg.request.get(`${B}/api/lixeira`)).json()).itens.length === lixoAntes, "importar mandou alguma coisa para a lixeira");
    const fotos = (await (await pg.request.get(`${B}/api/backup`)).json()).backups.filter((n) => n.startsWith("pre-importacao-"));
    afirmar(fotos.length === 2, "cada importação que grava deveria ter deixado a sua foto");
    // a foto aparece na lista de backups, como "antes de importar"
    await pg.locator("[data-slot=lista-backups]").click();
    await pg.locator("[data-slot=backup]", { hasText: "antes de importar" }).first().waitFor();
  });

  // ---------- 3.18 ----------
  await etapa("3.18: modelo com checklist e tarefa nova a partir de um e-mail", async () => {
    const itens = (t) => (t.checklist || []).map((i) => `${i.feito ? "x" : " "} ${i.texto}`).join("|");
    const colarEmail = async (texto, assunto) => {
      await pg.locator("[data-slot=tarefa-de-email]").click();
      await pg.getByLabel("Texto do e-mail").fill(texto);
      await pg.locator("[data-slot=email-reconhecido]").getByText(assunto).waitFor();
      await pg.locator("[data-slot=trazer-email]", { hasText: "Usar na tarefa" }).click();
      await pg.locator("[data-slot=colar-email]").waitFor({ state: "detached" });
    };

    // ---- o modelo ganha um checklist: um item por linha, sem marca de lista e sem repetir ----
    await pg.goto(`${B}/configuracoes?aba=trabalho`);
    await pg.locator("[data-slot=novo-modelo]").click();
    const fm = dialogo();
    await fm.getByLabel("Nome do modelo").fill("Modelo 318 com checklist");
    await fm.getByLabel("Título sugerido").fill("Onboarding 318 do squad ...");
    await fm.getByLabel("Passos de sempre").fill("Agendar a abertura 318");
    await fm.getByLabel("Checklist de sempre").fill("- Scan rodando 318\n- Gate configurado 318\n\n- scan RODANDO 318\nSquad treinado 318");
    await fm.locator("[data-slot=salvar-modelo]").click();
    await ateOsDados(
      (d) => (d.modelos.items.find((m) => m.nome === "Modelo 318 com checklist")?.checklist || []).join("|") === "Scan rodando 318|Gate configurado 318|Squad treinado 318",
      "o checklist do modelo não foi gravado como esperado",
    );
    const linha = pg.locator("[data-slot=modelo]", { hasText: "Modelo 318 com checklist" });
    await linha.getByText("checklist de 3 itens").waitFor();

    // ---- tarefa pelo modelo: um item desmarcado fica de fora, e o e-mail colado vira o primeiro registro ----
    await linha.locator("[data-slot=usar-modelo]").click();
    await dialogo().locator("[data-slot=form-tarefa]").waitFor();
    await pg.locator("[data-slot=checklist-do-modelo] label", { hasText: "Gate configurado 318" }).click();
    await colarEmail("De: Otto Teste <otto.teste@exemplo.local>\nEnviada em: 18/11/2026 09:15\nPara: Zuleica Prado\nAssunto: ENC: Pedido 318 de onboarding\n\nPrecisamos entrar na Ferramenta X.", "Pedido 318 de onboarding");
    await pg.locator("[data-slot=email-da-tarefa]", { hasText: "E-mail de Otto Teste, 18/11/26 09:15" }).waitFor();
    const titulo = pg.getByLabel("Título da tarefa");
    afirmar((await titulo.inputValue()) === "Onboarding 318 do squad ...", "o assunto do e-mail passou por cima do título que o modelo já tinha posto");
    await titulo.fill("Onboarding 318 do squad Cartões");
    await titulo.press("Enter");
    await pg.waitForURL(/\/tarefas\/t[a-z0-9]+$/);
    await ateOsDados((d) => {
      const t = d.tarefas.find((x) => x.titulo === "Onboarding 318 do squad Cartões");
      const doEmail = t?.registros.find((r) => r.titulo === "Pedido 318 de onboarding");
      return (
        !!doEmail && itens(t) === "  Scan rodando 318|  Squad treinado 318" &&
        doEmail.tipo === "nota" && doEmail.data === "2026-11-18" && doEmail.hora === "09:15" && doEmail.participantes.join("|") === "Otto Teste|Zuleica Prado" &&
        doEmail.anotacoes.includes("Precisamos entrar na Ferramenta X.") &&
        t.registros.some((r) => r.proximosPassos.some((p) => p.texto === "Agendar a abertura 318")) &&
        t.registros.some((r) => r.tipo === "marco" && r.titulo === "Tarefa criada")
      );
    }, "a tarefa do modelo não nasceu com o checklist escolhido, os passos e o e-mail como registro");
    await pg.locator("[data-slot=progresso-do-checklist]", { hasText: "0 de 2" }).waitFor();

    // ---- sem modelo: o assunto do e-mail vira o título, e dá para desistir do e-mail antes de salvar ----
    await pg.goto(B + "/tarefas");
    await pg.locator("[data-slot=pagina]").first().waitFor();
    await pg.locator("body").click({ position: { x: 5, y: 5 } }).catch(() => {});
    await pg.keyboard.press("n");
    await dialogo().locator("[data-slot=form-tarefa]").waitFor();
    const email = "De: Otto Teste <otto.teste@exemplo.local>\nEnviada em: 18/11/2026 09:15\nAssunto: RES: Demanda 318 que chegou por e-mail\n\nSegue o pedido.";
    await colarEmail(email, "Demanda 318 que chegou por e-mail");
    afirmar((await titulo.inputValue()) === "Demanda 318 que chegou por e-mail", "o assunto do e-mail não virou o título da tarefa");
    await pg.getByRole("button", { name: "Não usar este e-mail" }).click();
    await pg.locator("[data-slot=email-da-tarefa]").waitFor({ state: "detached" });
    await colarEmail(email, "Demanda 318 que chegou por e-mail");
    await titulo.press("Enter");
    await pg.waitForURL(/\/tarefas\/t[a-z0-9]+$/);
    await ateOsDados((d) => {
      const t = d.tarefas.find((x) => x.titulo === "Demanda 318 que chegou por e-mail");
      return !!t && itens(t) === "" && t.registros.filter((r) => r.tipo === "nota" && r.data === "2026-11-18" && r.participantes.join("|") === "Otto Teste").length === 1;
    }, "a tarefa criada só do e-mail não ficou como esperado");
  });

  await etapa("3.19: passos sem repetição (juntar, desfazer, separar, prevenção) e cobrança por pessoa", async () => {
    const J = { "Content-Type": "application/json" };
    const ID = "e2e319a";
    const aviso = (texto) => pg.locator("[data-sonner-toast]", { hasText: texto }).first();
    const tarefa = (d) => d.tarefas.find((t) => t.id === ID);
    const abertos = (d) => tarefa(d).registros.flatMap((r) => r.proximosPassos.filter((p) => !p.feito).map((p) => p.id)).sort().join(",");
    const juntados = (d) => tarefa(d).registros.flatMap((r) => (r.passosJuntados || []).map((p) => p.id)).sort().join(",");
    const passo = (id, texto, extra = {}) => ({ id, texto, feito: false, ...extra });

    // a folha organizada e a reunião do mesmo dia trouxeram os mesmos três passos (o defeito que a versão corrige)
    const nova = {
      id: ID, titulo: "Tarefa dos passos 319", status: "em_andamento",
      registros: [
        { id: "r319n", tipo: "nota", data: "2026-11-10", titulo: "Folha 319", proximosPassos: [passo("n1", "Validar o layout 319"), passo("n2", "Enviar a planilha 319", { responsavel: "Zuleica Prado" }), passo("n3", "Agendar a revisão 319")] },
        { id: "r319r", tipo: "reuniao", data: "2026-11-10", titulo: "Reunião 319", proximosPassos: [
          passo("m1", "Validar o layout 319."), passo("m2", "enviar a planilha 319", { responsavel: "Zuleica Prado" }), passo("m3", "Agendar a revisão 319"),
          passo("m4", "Agendar a revisão 319 com o time todo"),
        ] },
      ],
    };
    afirmar((await pg.request.put(`${B}/api/tarefas/${ID}`, { headers: J, data: { tarefa: nova, revEsperada: null } })).ok(), "não consegui criar a tarefa da etapa");

    // ---- o painel Pendências avisa, e a janela mostra os pares antes de juntar ----
    await pg.goto(`${B}/tarefas/${ID}`);
    const painel = pg.locator("[data-slot=aviso-repetidos]").first();
    await painel.getByText("3 passos repetidos e 1 par parecido").waitFor();
    await painel.locator("[data-slot=abrir-juntar]").click();
    const janela = dialogo();
    await janela.locator("[data-slot=juntar-passos]").waitFor();
    afirmar((await janela.locator("[data-slot=grupo-repetido]").count()) === 3, "a janela não listou os três passos repetidos");
    afirmar((await janela.locator("[data-slot=par-parecido]").count()) === 1, "a janela não mostrou o par parecido");
    // texto contido em outro nunca junta sozinho: "São diferentes" tira o par da lista e fica lembrado
    await janela.locator("[data-slot=sao-diferentes]").click();
    await janela.locator("[data-slot=par-parecido]").waitFor({ state: "detached" });
    afirmar(abertos(await dados()) === "m1,m2,m3,m4,n1,n2,n3", "dizer que são diferentes mexeu nos dados");
    await janela.locator("[data-slot=juntar-repetidos]").click();
    await ateOsDados((d) => abertos(d) === "m1,m2,m3,m4" && juntados(d) === "n1,n2,n3", "os repetidos não foram juntados (fica o da reunião, sai o da folha)");
    await pg.locator("[data-slot=juntar-passos]").waitFor({ state: "detached" });
    await pg.locator("[data-slot=aviso-repetidos]").waitFor({ state: "detached" });
    const guardado = tarefa(await dados()).registros.find((r) => r.id === "r319n").passosJuntados.find((p) => p.id === "n2");
    afirmar(guardado.juntadoCom.registroId === "r319r" && guardado.juntadoCom.passoId === "m2" && !!guardado.juntadoEm && guardado.responsavel === "Zuleica Prado", "a cópia juntada não guardou com quem nem quando");

    // ---- juntar tem Desfazer, e depois de desfazer o aviso volta (sem o par dispensado) ----
    await aviso("3 passos repetidos juntados").getByRole("button", { name: "Desfazer" }).click();
    await ateOsDados((d) => abertos(d) === "m1,m2,m3,m4,n1,n2,n3" && juntados(d) === "", "desfazer não devolveu os passos");
    await pg.locator("[data-slot=aviso-repetidos]").first().getByText(/^3 passos repetidos$/).waitFor();
    await pg.locator("[data-slot=abrir-juntar]").first().click();
    await dialogo().locator("[data-slot=juntar-repetidos]").click();
    await ateOsDados((d) => abertos(d) === "m1,m2,m3,m4" && juntados(d) === "n1,n2,n3", "juntar de novo não funcionou");

    // ---- a linha do tempo mostra o que foi juntado, e Separar devolve o passo ----
    const folha = pg.locator("[data-slot=registro]", { hasText: "Folha 319" });
    await folha.locator("[data-slot=registro-juntados] button", { hasText: "3 passos juntados com outros iguais" }).click();
    afirmar((await folha.locator("[data-slot=passo-juntado]").count()) === 3, "a linha do tempo não listou os três passos juntados");
    await folha.locator("[data-slot=passo-juntado]", { hasText: "Enviar a planilha 319" }).locator("[data-slot=separar-passo]").click();
    await ateOsDados((d) => abertos(d) === "m1,m2,m3,m4,n2" && juntados(d) === "n1,n3", "separar não devolveu o passo para as pendências");
    const voltou = tarefa(await dados()).registros.find((r) => r.id === "r319n").proximosPassos.find((p) => p.id === "n2");
    afirmar(voltou && !("juntadoEm" in voltou) && voltou.responsavel === "Zuleica Prado", "o passo separado não voltou como era");
    await pg.locator("[data-slot=aviso-repetidos]").first().getByText(/^1 passo repetido$/).waitFor();
    await pg.locator("[data-slot=abrir-juntar]").first().click();
    await dialogo().locator("[data-slot=juntar-repetidos]").click();
    await ateOsDados((d) => abertos(d) === "m1,m2,m3,m4", "o passo separado não foi juntado de novo");

    // ---- prevenção no registro: a resposta do Copilot traz um passo que já está em aberto ----
    await pg.locator("[data-slot=registrar][data-tipo=atividade]").click();
    const d = dialogo();
    await d.locator("[data-slot=editor-registro]").waitFor();
    await d.getByPlaceholder("Resumo em uma linha").fill("Atividade 319");
    await d.getByPlaceholder("Cole a resposta aqui...").fill("## RESUMO\nAndou.\n## PRÓXIMOS PASSOS\n- validar o layout 319\n- Passo inédito 319\n## PASSOS CONCLUÍDOS\nNenhum\n");
    await d.getByRole("button", { name: "Preencher campos com a resposta" }).click();
    await d.locator("[data-slot=passos-ja-abertos]").getByText("1 passo da resposta já está em aberto nesta tarefa e não foi criado de novo.").waitFor();
    const acoes = () => d.locator('[data-slot=editor-passo] input[aria-label="Ação"]').evaluateAll((els) => els.map((e) => e.value).join("|"));
    afirmar((await acoes()) === "Passo inédito 319", "o passo que já estava em aberto entrou de novo no registro: " + (await acoes()));
    // dá para incluir mesmo assim (e tirar de novo)
    await d.locator("[data-slot=passos-ja-abertos]").getByRole("button", { name: "Incluir mesmo assim" }).click();
    await d.locator("[data-slot=passos-ja-abertos]").waitFor({ state: "detached" });
    afirmar((await acoes()) === "Passo inédito 319|validar o layout 319", "incluir mesmo assim não trouxe o passo: " + (await acoes()));
    await d.locator("[data-slot=editor-passo]").nth(1).getByRole("button", { name: "Remover passo" }).click();
    await d.locator("[data-slot=editor-passo]").nth(1).waitFor({ state: "detached" });
    await d.getByRole("button", { name: "Salvar registro" }).click();
    await dialogo().waitFor({ state: "detached" }).catch(() => {});
    await ateOsDados((x) => {
      const reg = tarefa(x).registros.find((r) => r.titulo === "Atividade 319");
      return !!reg && reg.proximosPassos.map((p) => p.texto).join("|") === "Passo inédito 319";
    }, "o registro da atividade não ficou só com o passo novo");
    afirmar((await pg.locator("[data-slot=aviso-repetidos]").count()) === 0, "o registro novo criou um passo repetido");

    // ---- prevenção no modo reunião: o passo que já está em aberto é avisado e não é criado de novo ----
    await pg.goto(`${B}/tarefas/${ID}/reuniao`);
    await pg.locator("[data-slot=reuniao]").waitFor();
    const novoPasso = pg.locator("[data-slot=novo-passo]");
    await novoPasso.fill("Validar o layout 319");
    await novoPasso.press("Enter");
    await novoPasso.fill("Passo da reunião 319");
    await novoPasso.press("Enter");
    await novoPasso.fill("agendar a revisão 319");
    await novoPasso.press("Enter");
    afirmar((await pg.locator("[data-slot=passo-capturado]").count()) === 3, "os passos da reunião não foram capturados");
    afirmar((await pg.locator("[data-slot=passo-ja-aberto]").count()) === 2, "a reunião não avisou dos passos que já estão em aberto");
    // um deles o usuário quer mesmo de novo
    await pg.locator("[data-slot=passo-capturado]", { hasText: "agendar a revisão 319" }).getByRole("button", { name: "Criar mesmo assim" }).click();
    await pg.locator("[data-slot=passo-capturado]", { hasText: "agendar a revisão 319" }).locator("[data-slot=passo-ja-aberto]").waitFor({ state: "detached" });
    await pg.locator("[data-slot=encerrar-reuniao]").click();
    await pg.locator("[data-slot=ata]").waitFor();
    await aviso("1 passo já estava em aberto na tarefa e não foi repetido").waitFor();
    const reuniao = tarefa(await dados()).registros.at(-1);
    afirmar(
      reuniao.tipo === "reuniao" && reuniao.proximosPassos.map((p) => p.texto).join("|") === "Passo da reunião 319|agendar a revisão 319",
      "a reunião gravou o passo que já estava em aberto: " + reuniao.proximosPassos.map((p) => p.texto).join("|"),
    );
    // o que foi pedido de novo virou repetido de verdade: limpa pela tela de Pendências, no cabeçalho da tarefa
    await pg.goto(B + "/pendencias");
    await pg.getByRole("radio", { name: "Por tarefa" }).click();
    const grupo = pg.locator("[data-slot=grupo-pendencias]", { hasText: "Tarefa dos passos 319" });
    await grupo.locator("[data-slot=aviso-repetidos]", { hasText: "1 repetido" }).click();
    await dialogo().locator("[data-slot=juntar-repetidos]").click();
    await ateOsDados((x) => tarefa(x).registros.at(-1).proximosPassos.map((p) => p.texto).join("|") === "Passo da reunião 319", "juntar pelo cabeçalho do grupo não funcionou");
    await grupo.locator("[data-slot=aviso-repetidos]").waitFor({ state: "detached" });

    // ---- cobrança em lote: por pessoa, cada grupo tem a mensagem pronta ----
    await pg.getByRole("radio", { name: "Por pessoa" }).click();
    await pg.locator("[data-slot=lista-pendencias][data-agrupamento=pessoa]").waitFor();
    const daZuleica = pg.locator("[data-slot=grupo-pendencias]", { hasText: "Zuleica Prado" });
    await daZuleica.locator("[data-slot=copiar-mensagem]").click();
    await aviso("Mensagem para Zuleica Prado copiada").waitFor();
    const msg = (await pg.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
    afirmar(msg.startsWith("Pendências com Zuleica Prado:\n- "), "a mensagem de cobrança não começa pelo nome: " + msg);
    afirmar(/- enviar a planilha 319 \(Tarefa dos passos 319, desde [^)]+\)/.test(msg), "a mensagem não trouxe o passo com a tarefa e a data: " + msg);
    if (await pg.locator("[data-slot=copiar-todas]").count()) {
      await pg.locator("[data-slot=copiar-todas]").click();
      await aviso("mensagens copiadas").waitFor();
      const todas = (await pg.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
      afirmar(todas.includes("Pendências com Zuleica Prado:") && todas.split("Pendências com ").length > 2 && todas.includes("\n\nPendências com "), "copiar todas não juntou uma mensagem por pessoa");
    }
    await pg.getByRole("radio", { name: "Por tarefa" }).click();
    await pg.locator("[data-slot=lista-pendencias][data-agrupamento=tarefa]").waitFor();
  });

  await etapa("3.20: perfis de uso (trocar, lembrar, redefinir, salvar, código, tecla P, paleta e tela inicial)", async () => {
    const perfis = () => pg.evaluate(() => JSON.parse(localStorage.getItem("nexo:perfis")));
    const pref = (chave) => pg.evaluate((k) => JSON.parse(localStorage.getItem("nexo:" + k)), chave);
    const seletor = (id) => pg.locator(`[data-slot=seletor-perfil][data-perfil${id ? `=${id}` : ""}]`);
    const nav = (nome) => pg.locator("[data-slot=lateral] [data-slot=nav-item]", { hasText: new RegExp("^" + nome) });
    const menu = pg.locator("[data-slot=menu-perfis]");
    const painel = pg.locator("[data-slot=personalizar]");
    const lateralEstreita = (estreita) => pg.waitForFunction((e) => (document.querySelector("[data-slot=lateral]").getBoundingClientRect().width < 100) === e, estreita);
    const pelaTecla = async (numero) => {
      await pg.locator("body").click({ position: { x: 700, y: 5 } }).catch(() => {});
      await pg.evaluate(() => document.activeElement?.blur());
      await pg.keyboard.press("p");
      await menu.waitFor();
      await pg.keyboard.press(String(numero));
      await menu.waitFor({ state: "detached" });
    };

    await pg.goto(B + "/");
    await pg.locator("[data-slot=hoje]").waitFor();
    // as etapas anteriores voltaram tudo ao padrão: o perfil em uso é o Completo, sem mudanças
    await seletor("completo").waitFor();
    afirmar((await perfis()).ativo === "completo" && (await perfis()).proprios.length === 0, "o app não começou no perfil Completo");

    // ---- o menu mostra os cinco prontos; Gestão troca o menu, as barras, a tela Hoje e as visões ----
    await seletor().click();
    await menu.waitFor();
    afirmar((await menu.locator("[data-slot=opcao-perfil]").count()) === 5, "o menu não mostrou os cinco perfis prontos");
    afirmar((await menu.locator("[data-slot=perfil-redefinir]").getAttribute("data-disabled")) !== null, "Redefinir devia estar desligado num perfil sem mudanças");
    await menu.locator("[data-slot=opcao-perfil][data-perfil=gestao]").click();
    await seletor("gestao").waitFor();
    await nav("Radar").waitFor();
    await nav("Relatórios").waitFor();
    await nav("Notas").waitFor({ state: "detached" });
    await nav("Acompanhar").waitFor({ state: "detached" });
    await pg.locator("[data-slot=hoje] [data-bloco=captura]").waitFor({ state: "detached" });
    afirmar((await pref("visaoTarefas")) === "quadro" && (await pref("agrupamentoPendencias")) === "pessoa" && (await pref("telaInicial")) === "/radar", "o perfil Gestão não ajustou as visões e a tela inicial");
    afirmar(Object.keys((await perfis()).memoria).join() === "completo", "sair do Completo não guardou como ele estava");

    // ---- mexer no perfil pelo painel: a faixa diz de quem é a mudança e o seletor marca que foi mexido ----
    await seletor().click();
    await menu.locator("[data-slot=perfil-gerenciar]").click();
    await painel.locator("[data-slot=aba-perfis]").waitFor();
    afirmar((await painel.locator("[data-slot=cartao-perfil]").count()) === 5, "a aba Perfis não mostrou os cinco cartões");
    await painel.locator("[data-slot=cartao-perfil][data-perfil=gestao][data-em-uso]").waitFor();
    afirmar((await painel.locator("[data-slot=miniatura-perfil]").count()) === 5, "faltou a miniatura de algum perfil");
    await painel.getByRole("radio", { name: "Lateral" }).click();
    await painel.locator("[data-slot=faixa-do-perfil]", { hasText: "Gestão" }).waitFor();
    await painel.getByRole("switch", { name: "Mostrar Diário" }).click();
    await nav("Diário").waitFor({ state: "detached" });
    await pg.locator("[data-slot=seletor-perfil][data-perfil=gestao][data-modificado]").waitFor();

    // ---- trocar para o Foco pelo cartão: barra lateral recolhida e sem barra de status ----
    await painel.getByRole("radio", { name: "Perfis" }).click();
    await painel.locator("[data-slot=cartao-perfil][data-perfil=foco] [data-slot=usar-perfil]").click();
    await seletor("foco").waitFor();
    await lateralEstreita(true);
    await pg.locator("[data-slot=barra-status]").waitFor({ state: "detached" });
    afirmar((await pref("soMeus")) === true && (await pref("visaoTarefas")) === "lista", "o perfil Foco não ajustou as visões");
    await painel.getByRole("button", { name: "Pronto" }).click();
    await painel.waitFor({ state: "detached" });

    // ---- tecla P e o número: volta para Gestão, que lembra como foi deixada (sem o Diário) ----
    await pelaTecla(4);
    await seletor("gestao").waitFor();
    await lateralEstreita(false);
    await nav("Radar").waitFor();
    afirmar((await nav("Diário").count()) === 0, "o perfil Gestão não lembrou como foi deixado");
    await pg.locator("[data-slot=seletor-perfil][data-perfil=gestao][data-modificado]").waitFor();

    // ---- redefinir volta ao original, e tem Desfazer ----
    await seletor().click();
    await menu.locator("[data-slot=perfil-redefinir]").click();
    await nav("Diário").waitFor();
    await pg.locator("[data-slot=seletor-perfil][data-perfil=gestao]:not([data-modificado])").waitFor();
    await pg.locator("[data-sonner-toast]", { hasText: "Perfil Gestão redefinido" }).getByRole("button", { name: "Desfazer" }).click();
    await nav("Diário").waitFor({ state: "detached" });

    // ---- salvar o arranjo de agora como perfil próprio: ele passa a ser o perfil em uso, e Gestão volta a ser como era ----
    await seletor().click();
    await menu.locator("[data-slot=perfil-salvar-como]").click();
    await dialogo().getByLabel("Nome do perfil").fill("  Perfil 320  ");
    await dialogo().locator("[data-slot=confirmar-nome-do-perfil]").click();
    await pg.locator("[data-slot=seletor-perfil]:not([data-modificado])", { hasText: "Perfil 320" }).waitFor();
    const comProprio = await perfis();
    afirmar(comProprio.proprios.length === 1 && comProprio.proprios[0].nome === "Perfil 320" && comProprio.proprios[0].base === "gestao" && comProprio.ativo === comProprio.proprios[0].id, "o perfil próprio não foi salvo como esperado");
    afirmar(comProprio.proprios[0].arranjo.moldura.ocultos.includes("/diario") && !("largura" in comProprio.proprios[0].arranjo.moldura) && !("nome" in comProprio.proprios[0].arranjo.hoje), "o arranjo salvo não é o de agora (ou levou a largura ou o nome)");
    afirmar(!("gestao" in comProprio.memoria), "as mudanças que viraram o perfil novo ficaram também na memória do Gestão");

    // ---- código de um perfil: copiar e colar acrescenta um perfil à lista, sem trocar o que está em uso ----
    await seletor().click();
    await menu.locator("[data-slot=perfil-gerenciar]").click();
    const cartaoProprio = painel.locator("[data-slot=cartao-perfil]", { hasText: "Perfil 320" }).first();
    await cartaoProprio.locator("[data-slot=menu-do-perfil]").click();
    await pg.locator("[data-slot=copiar-codigo-do-perfil]").click();
    await pg.waitForFunction(async () => (await navigator.clipboard.readText()).includes('"nexo":"perfil"'));
    const codigo = await pg.evaluate(() => navigator.clipboard.readText());
    afirmar(codigo.length < 3000 && !codigo.includes('"tema"') && !codigo.includes('"largura"'), "o código do perfil leva o que não devia: " + codigo.slice(0, 200));
    await painel.locator("[data-slot=colar-codigo-do-perfil]").click();
    const campo = pg.getByRole("textbox", { name: "Código do perfil" });
    await campo.fill("isto não é um código");
    await pg.locator("[data-slot=aplicar-codigo-do-perfil]").click();
    await pg.getByRole("alert").filter({ hasText: "código de perfil" }).waitFor();
    await campo.fill("segue o perfil: " + codigo);
    await pg.locator("[data-slot=aplicar-codigo-do-perfil]").click();
    await painel.locator("[data-slot=cartao-perfil]", { hasText: "Perfil 320 (2)" }).waitFor();
    const comDois = await perfis();
    afirmar(comDois.proprios.length === 2 && comDois.ativo === comProprio.ativo, "colar um código trocou o perfil em uso (ou não acrescentou o perfil)");

    // ---- excluir um perfil próprio tem Desfazer; excluir o que está em uso leva para o pronto de origem ----
    await painel.locator("[data-slot=cartao-perfil]", { hasText: "Perfil 320 (2)" }).locator("[data-slot=menu-do-perfil]").click();
    await pg.locator("[data-slot=excluir-perfil]").click();
    await pg.waitForFunction(() => JSON.parse(localStorage.getItem("nexo:perfis")).proprios.length === 1);
    await pg.locator("[data-sonner-toast]", { hasText: "Perfil “Perfil 320 (2)” excluído" }).getByRole("button", { name: "Desfazer" }).click();
    await pg.waitForFunction(() => JSON.parse(localStorage.getItem("nexo:perfis")).proprios.length === 2);
    await painel.locator("[data-slot=cartao-perfil][data-em-uso]").locator("[data-slot=menu-do-perfil]").click();
    await pg.locator("[data-slot=excluir-perfil]").click();
    await seletor("gestao").waitFor();
    await nav("Diário").waitFor();
    await painel.getByRole("button", { name: "Pronto" }).click();
    await painel.waitFor({ state: "detached" });

    // ---- a tela inicial do perfil vale ao abrir o app; clicar em Hoje continua indo para Hoje ----
    await pg.evaluate(() => sessionStorage.removeItem("nexo:sessao"));
    await pg.goto(B + "/");
    await pg.waitForURL(/\/radar$/);
    await nav("Hoje").click();
    await pg.waitForURL(B + "/");
    await pg.locator("[data-slot=hoje]").waitFor();
    // quem abre um endereço direto fica onde pediu
    await pg.evaluate(() => sessionStorage.removeItem("nexo:sessao"));
    await pg.goto(B + "/tarefas");
    await pg.locator("[data-slot=pagina]").first().waitFor();
    afirmar(new URL(pg.url()).pathname === "/tarefas", "a tela inicial do perfil passou por cima de um endereço direto");

    // ---- paleta: "Perfil: Completo" ----
    await pg.keyboard.press("Control+k");
    await pg.locator("[data-slot=paleta] input").first().fill("perfil completo");
    await pg.locator('[data-paleta-item="perfil:completo"]').click();
    await seletor("completo").waitFor();
    await nav("Acompanhar").waitFor();
    await nav("Notas").waitFor();

    // ---- a escolha vale depois de recarregar; e o seletor escondido não tira a tecla P (ela abre a aba Perfis) ----
    await pelaTecla(3);
    await seletor("reunioes").waitFor();
    await pg.reload();
    await seletor("reunioes").waitFor();
    afirmar((await pref("agrupamentoPendencias")) === "pessoa", "o perfil Reuniões não ficou depois de recarregar");
    await pelaTecla(1);
    await seletor("completo").waitFor();

    // deixa tudo como veio para as próximas etapas: sem perfis próprios, sem memórias e com as visões padrão
    await pg.evaluate(() => {
      localStorage.setItem("nexo:perfis", JSON.stringify({ v: 1, ativo: "completo", proprios: [], memoria: {} }));
      for (const k of ["visaoTarefas", "agrupamentoPendencias", "soMeus", "telaInicial", "moldura", "telaHoje", "lateralRecolhida"]) localStorage.removeItem("nexo:" + k);
    });
    await pg.reload();
    await pg.locator("[data-slot=seletor-perfil][data-perfil=completo]:not([data-modificado])").waitFor();
  });

  await etapa("3.21: próxima ação (reunião de agora, passo do foco, Agora não) e reuniões de hoje com pauta e modo reunião", async () => {
    // Um navegador à parte, com o relógio na mão (como a etapa da rotina): o dia é uma terça a sexta da semana
    // que vem, às 10:00, para a reunião das 09:30 estar acontecendo de forma determinística.
    const J = { "Content-Type": "application/json" };
    const p2 = (n) => String(n).padStart(2, "0");
    const base = new Date();
    base.setDate(base.getDate() + 7);
    while (base.getDay() < 2 || base.getDay() > 5 || base.getDate() === 1) base.setDate(base.getDate() + 1);
    const dia = `${base.getFullYear()}-${p2(base.getMonth() + 1)}-${p2(base.getDate())}`;
    const as = (h, m) => { const d = new Date(base); d.setHours(h, m, 0, 0); return d; };
    const ID = "e2e321a";

    // a tarefa em foco naquele dia, com um passo do usuário, e a rotina do dia com duas reuniões
    const tarefa = {
      id: ID, titulo: "Tarefa da próxima ação 321", status: "em_andamento", prioridade: 6, focoEm: dia,
      registros: [{ id: "r321", tipo: "nota", data: dia, titulo: "Combinado", proximosPassos: [{ id: "p321", texto: "Passo 321 do foco", feito: false }] }],
    };
    afirmar((await pg.request.put(`${B}/api/tarefas/${ID}`, { headers: J, data: { tarefa, revEsperada: null } })).ok(), "não consegui criar a tarefa da etapa");
    const jornada = (await dados()).jornada;
    const blocos = [
      { id: "bl321r", tipo: "atividade", titulo: "Reunião 321", inicio: "09:30", fim: "10:30", reuniao: { participantes: ["Otto Teste", "Zuleica Prado"], tarefaId: ID } },
      { id: "bl321c", tipo: "atividade", titulo: "Café 321", inicio: "15:00", fim: "15:30", reuniao: { participantes: [] } },
    ];
    const itens = [...jornada.items.filter((x) => x.id !== dia), { id: dia, tipo: "dia", data: dia, planejado: true, blocos }];
    afirmar((await pg.request.put(`${B}/api/jornada`, { headers: J, data: { items: itens, revEsperada: jornada.rev } })).ok(), "não consegui montar a rotina da etapa");
    const gravado = (await dados()).jornada.items.find((x) => x.id === dia).blocos;
    afirmar(gravado[0].reuniao.tarefaId === ID && gravado[0].reuniao.participantes.join("|") === "Otto Teste|Zuleica Prado" && gravado[1].reuniao.tarefaId === null, "a reunião do bloco não foi gravada como campo do bloco");

    const ctxP = await navegador.newContext({ viewport: { width: 1440, height: 900 }, locale: "pt-BR", permissions: ["clipboard-read", "clipboard-write"] });
    await ctxP.addInitScript((v) => {
      try {
        localStorage.setItem("nexo:rotina", v);
        localStorage.setItem("nexo:novidadesVistas", JSON.stringify("99.0"));
      } catch {}
    }, ROTINA_DESLIGADA);
    const p = await ctxP.newPage();
    p.setDefaultTimeout(T);
    const errosP = [];
    p.on("pageerror", (e) => errosP.push(String(e)));
    const proxima = p.locator("[data-slot=proxima-acao]");
    const titulo = () => p.locator("[data-slot=proxima-acao-titulo]").innerText();
    try {
      const em = (trecho) => { passoAtual = "3.21: " + trecho; };
      em("abrir a tela Hoje com o relógio fixo");
      await p.clock.setFixedTime(as(10, 0));
      await p.goto(B + "/");
      await p.locator("[data-slot=hoje]").waitFor();
      // Navegador novo: o aviso "O Nexo chegou à versão..." apareceria por 15 segundos por cima dos outros avisos
      // (e do Desfazer que esta etapa clica). O app marca a versão como vista na primeira abertura; recarregar tira o aviso.
      await p.waitForFunction(() => !(localStorage.getItem("nexo:novidadesVistas") || "99.0").includes("99.0"));
      await p.reload();
      await p.locator("[data-slot=hoje]").waitFor();

      // ---- 1. a reunião que está acontecendo vem antes de tudo ----
      em("reunião em andamento como próxima ação");
      await p.locator("[data-slot=proxima-acao][data-tipo=reuniao_agora]").waitFor();
      afirmar((await titulo()) === "Reunião: Reunião 321", "a próxima ação não é a reunião em andamento: " + (await titulo()));
      afirmar((await p.locator("[data-slot=proxima-acao-motivo]").innerText()).includes("Começou às 09:30 e vai até as 10:30.") && (await p.locator("[data-slot=proxima-acao] [data-slot=participantes-da-reuniao]").innerText()).includes("Zuleica Prado"), "a próxima ação não diz quando é a reunião e com quem");
      afirmar((await p.locator("[data-slot=proxima-acao-botao]").innerText()) === "Entrar no modo reunião", "o botão da reunião em andamento não é o de entrar");
      // o bloco fica no topo da tela, antes da captura
      const ordem = await p.evaluate(() => [...document.querySelectorAll("[data-slot=hoje] [data-bloco]")].map((e) => e.dataset.bloco));
      afirmar(ordem[0] === "proxima", "a próxima ação não é o primeiro bloco da tela Hoje: " + ordem.join(","));

      // ---- reuniões de hoje: a de agora no topo, com a pauta; a outra na lista, com o aviso de que falta a tarefa ----
      em("reuniões de hoje e pauta");
      const reunioes = p.locator("[data-bloco=foco] [data-slot=reuniao-de-hoje]");
      afirmar((await reunioes.count()) === 1 && (await reunioes.first().getAttribute("data-momento")) === "depois", "a lista do dia devia ter só a reunião que ainda vem (a de agora está no topo)");
      afirmar((await reunioes.first().innerText()).includes("Sem tarefa"), "a reunião sem tarefa não avisou que falta ligar uma");
      await p.locator("[data-slot=proxima-acao] [data-slot=pauta-da-reuniao]").click();
      const pauta = p.locator("[data-slot=texto-da-pauta]");
      await pauta.getByText("Pauta: Tarefa da próxima ação 321").waitFor();
      afirmar((await pauta.innerText()).includes("- Passo 321 do foco"), "a pauta não trouxe o passo em aberto da tarefa");
      await p.locator("[data-slot=copiar-pauta]").click();
      await p.waitForFunction(async () => (await navigator.clipboard.readText()).startsWith("Pauta: Tarefa da próxima ação 321"));
      await p.keyboard.press("Escape");
      await pauta.waitFor({ state: "detached" });

      // ---- o balão do Foco usa a mesma conta ----
      em("balão do Foco");
      await p.locator("[data-slot=ferramenta-foco]").click();
      await p.locator("[data-slot=foco-proxima-acao]", { hasText: "Reunião: Reunião 321" }).waitFor();
      await p.keyboard.press("Escape");

      // ---- entrar no modo reunião: o título e os participantes do bloco já vêm, sem criar rascunho antes da hora ----
      em("modo reunião pelo bloco");
      await p.locator("[data-slot=proxima-acao-botao]").click();
      await p.waitForURL(/\/tarefas\/e2e321a\/reuniao\?bloco=bl321r$/);
      await p.locator("[data-slot=reuniao]").waitFor();
      await p.waitForFunction(() => document.querySelector('[aria-label="Título da reunião"]')?.value === "Reunião 321");
      await p.locator("[data-slot=reuniao]").getByText("Otto Teste").first().waitFor();
      await p.locator("[data-slot=reuniao]").getByText("Zuleica Prado").first().waitFor();
      await p.waitForTimeout(400);
      afirmar((await p.evaluate((id) => localStorage.getItem("nexo:reuniao:" + id), ID)) === null, "abrir a reunião pelo bloco criou um rascunho antes de qualquer coisa ser escrita");
      // escrever qualquer coisa já guarda, com o que veio do bloco
      await p.locator("[data-slot=novo-passo]").fill("Passo anotado na reunião 321");
      await p.locator("[data-slot=novo-passo]").press("Enter");
      await p.waitForFunction((id) => (localStorage.getItem("nexo:reuniao:" + id) || "").includes("Otto Teste"), ID);
      await p.evaluate((id) => localStorage.removeItem("nexo:reuniao:" + id), ID);

      // ---- "Agora não" dispensa a sugestão por hoje; o passo do foco tem o botão de concluir, com Desfazer ----
      em("Agora não até o passo do foco");
      await p.goto(B + "/");
      await p.locator("[data-slot=proxima-acao][data-tipo=reuniao_agora]").waitFor();
      let achou = false;
      for (let i = 0; i < 30 && !achou; i++) {
        const chave = await proxima.getAttribute("data-chave");
        if ((await titulo()) === "Passo 321 do foco") { achou = true; break; }
        await p.locator("[data-slot=agora-nao]").click();
        await p.waitForFunction((c) => document.querySelector("[data-slot=proxima-acao]")?.getAttribute("data-chave") !== c, chave);
        if ((await proxima.getAttribute("data-vazio")) !== null) break;
      }
      afirmar(achou, "o passo do foco não apareceu como próxima ação depois de dispensar as anteriores");
      afirmar((await proxima.getAttribute("data-tipo")) === "passo" && (await p.locator("[data-slot=proxima-acao-botao]").innerText()) === "Concluir o passo", "o passo do foco não veio com o botão de concluir");
      const feito = (d) => d.tarefas.find((t) => t.id === ID).registros[0].proximosPassos[0].feito;
      await p.locator("[data-slot=proxima-acao-botao]").click();
      await ateOsDados((d) => feito(d) === true, "concluir pela próxima ação não gravou o passo");
      // o aviso com "Desfazer" aparece; com o relógio parado deste navegador ele não para de animar, então a volta
      // é pelo Ctrl Z, que é o mesmo desfazer (o clique no aviso é coberto pelas etapas que não mexem no relógio)
      await p.locator("[data-sonner-toast]", { hasText: "Passo concluído" }).waitFor();
      await p.evaluate(() => document.activeElement?.blur());
      await p.keyboard.press("Control+z");
      await ateOsDados((d) => feito(d) === false, "desfazer não reabriu o passo concluído pela próxima ação");

      // ---- dispensar tudo não muda nada nas tarefas, e "Mostrar de novo" traz as sugestões de volta ----
      em("dispensar tudo e mostrar de novo");
      for (let i = 0; i < 40 && (await proxima.getAttribute("data-vazio")) === null; i++) {
        const chave = await proxima.getAttribute("data-chave");
        await p.locator("[data-slot=agora-nao]").click();
        await p.waitForFunction((c) => document.querySelector("[data-slot=proxima-acao]")?.getAttribute("data-chave") !== c, chave);
      }
      await p.locator("[data-slot=proxima-acao][data-vazio]").getByText("Você dispensou as sugestões de agora").waitFor();
      afirmar(feito(await dados()) === false, "dispensar sugestões mexeu na tarefa");
      await p.locator("[data-slot=mostrar-sugestoes]").click();
      await p.locator("[data-slot=proxima-acao][data-tipo=reuniao_agora]").waitFor();

      // ---- o bloco pode ser escondido em Personalizar > Hoje ----
      em("esconder os blocos em Personalizar");
      await p.locator("[data-acao=personalizar-hoje]").click();
      const painel = p.locator("[data-slot=personalizar]");
      await painel.getByRole("switch", { name: "Mostrar Agora" }).click();
      await p.locator("[data-bloco=proxima]").waitFor({ state: "detached" });
      // esconder o topo não esconde a reunião: ela volta para a lista
      await reunioes.nth(1).waitFor();
      await painel.getByRole("switch", { name: "Mostrar Agora" }).click();
      await p.locator("[data-bloco=proxima]").waitFor();
      await reunioes.nth(1).waitFor({ state: "detached" });
      await painel.getByRole("button", { name: "Pronto" }).click();
      await painel.waitFor({ state: "detached" });

      // ---- quinze minutos antes da outra reunião, o app avisa e a próxima ação passa a ser prepará-la ----
      em("aviso de 15 minutos");
      await p.clock.setFixedTime(as(14, 45));
      await p.evaluate(() => window.dispatchEvent(new Event("focus")));
      await p.locator("[data-sonner-toast]", { hasText: "Reunião em 15 min: Café 321" }).waitFor();
      await p.locator("[data-slot=proxima-acao][data-tipo=reuniao_em_breve]").waitFor();
      afirmar((await titulo()) === "Preparar a reunião: Café 321", "a próxima ação não passou a ser a reunião que vai começar");

      // ---- o formulário do bloco marca a reunião, com participantes e tarefa ----
      em("formulário do bloco de reunião");
      await p.goto(B + "/rotina");
      await p.locator(`[data-slot=rotina][data-data="${dia}"]`).waitFor();
      await p.locator("[data-slot=bloco]", { hasText: "Café 321" }).click();
      const f = p.locator("[data-slot=bloco-form]");
      await f.waitFor();
      afirmar((await f.getByRole("switch", { name: "É uma reunião" }).getAttribute("data-state")) === "checked", "o formulário não mostrou que o bloco é uma reunião");
      const chips = f.locator("[data-slot=reuniao-do-bloco] [data-slot=campo-chips] input").first();
      await chips.fill("Otto Teste");
      await chips.press("Enter");
      // a lista de sugestões de nomes fica aberta enquanto o campo tem foco e cobre o seletor de baixo: sai do campo antes
      await chips.press("Tab");
      await f.getByRole("combobox", { name: "Tarefa da reunião" }).click();
      await p.getByRole("option", { name: /Tarefa da próxima ação 321/ }).click();
      await p.locator("[data-slot=salvar-bloco]").click();
      await f.waitFor({ state: "detached" });
      await ateOsDados((d) => {
        const b = d.jornada.items.find((x) => x.id === dia)?.blocos.find((x) => x.id === "bl321c");
        return !!b?.reuniao && b.reuniao.participantes.join("|") === "Otto Teste" && b.reuniao.tarefaId === ID;
      }, "os participantes e a tarefa da reunião não foram gravados pelo formulário");
      // desligar "É uma reunião" tira o campo do bloco
      await p.locator("[data-slot=bloco]", { hasText: "Café 321" }).click();
      await f.waitFor();
      await f.getByRole("switch", { name: "É uma reunião" }).click();
      await p.locator("[data-slot=salvar-bloco]").click();
      await f.waitFor({ state: "detached" });
      await ateOsDados((d) => !("reuniao" in (d.jornada.items.find((x) => x.id === dia)?.blocos.find((x) => x.id === "bl321c") ?? { reuniao: 1 })), "desligar a reunião não tirou o campo do bloco");
      afirmar(errosP.length === 0, "erro de página na etapa da próxima ação: " + errosP.join(" | "));
    } finally {
      await ctxP.close();
    }
  });

  await etapa("3.22: ajuda desta tela (tecla ?) e mostrar na tela em cada tela que tem alvo", async () => {
    const ajuda = pg.locator("[data-slot=ajuda]");
    const idDaTarefa = (await dados()).tarefas.find((t) => t.status !== "concluida").id;
    const telas = [["/", "/"], ["/tarefas", "/tarefas"], [`/tarefas/${idDaTarefa}`, "/tarefas/[id]"], ["/rotina", "/rotina"], ["/pendencias", "/pendencias"], ["/categorias", "/categorias"], ["/perguntar", "/perguntar"]];
    let mostrados = 0;
    for (const [endereco, rota] of telas) {
      await pg.goto(B + endereco);
      await pg.locator("[data-slot=pagina]").first().waitFor();
      await pg.locator("body").click({ position: { x: 700, y: 5 } }).catch(() => {});
      await pg.evaluate(() => document.activeElement?.blur());
      await pg.keyboard.press("?");
      await pg.locator(`[data-slot=ajuda][data-rota="${rota}"]`).waitFor();
      afirmar((await ajuda.locator("[data-slot=ajuda-como] li").count()) >= 2, `a ajuda de ${rota} não disse como usar`);
      // todo alvo de "mostrar na tela" existe de verdade nesta tela
      const botoes = ajuda.locator("[data-slot=ajuda-mostrar] button");
      const quantos = await botoes.count();
      afirmar(quantos > 0, `a ajuda de ${rota} devia ter o que mostrar na tela`);
      for (let i = 0; i < quantos; i++) {
        const rotulo = await botoes.nth(i).innerText();
        await botoes.nth(i).click();
        await pg.locator("[data-slot=holofote-balao]").waitFor();
        afirmar((await pg.locator("[data-slot=holofote][data-achou]").count()) === 1, `"${rotulo.trim()}" não foi achado na tela ${rota}`);
        await pg.locator("[data-slot=holofote-entendi]").click();
        await pg.locator("[data-slot=holofote]").waitFor({ state: "detached" });
        mostrados++;
      }
      // a ajuda não trava a tela: a mesma tecla fecha
      await pg.evaluate(() => document.activeElement?.blur());
      await pg.keyboard.press("?");
      await ajuda.waitFor({ state: "detached" });
    }
    afirmar(mostrados >= 10, "poucos alvos de mostrar na tela foram conferidos: " + mostrados);
    // os atalhos gerais, os desta tela e o glossário
    await pg.goto(B + "/tarefas");
    await pg.locator("[data-slot=pagina]").first().waitFor();
    await pg.evaluate(() => document.activeElement?.blur());
    await pg.keyboard.press("?");
    await ajuda.waitFor();
    afirmar((await ajuda.locator("[data-slot=ajuda-atalhos] li").count()) >= 20, "a lista de atalhos gerais veio curta");
    await ajuda.getByText("Atalhos desta tela").waitFor();
    await ajuda.locator("[data-slot=ajuda-glossario]").click();
    await ajuda.getByText("Lembrete de voltar").waitFor();
    // com o painel aberto ao lado, a barra superior encolhe e continua inteira: o sino e o "Mais" não ficam cortados (3.24)
    await pg.waitForFunction(() => {
      const barra = document.querySelector("[data-slot=barra-superior]");
      const painel = document.querySelector("[data-slot=ajuda]");
      const mais = document.querySelector("[data-slot=menu-mais]");
      return barra && painel && mais && barra.scrollWidth <= barra.clientWidth + 1 && mais.getBoundingClientRect().right <= painel.getBoundingClientRect().left + 1;
    }).catch(() => { throw new Error("com a ajuda aberta, a barra superior transbordou (o sino ou o menu Mais ficou cortado)"); });
    // com a ajuda aberta os atalhos continuam valendo (N abre a nova tarefa)
    await pg.evaluate(() => document.activeElement?.blur());
    await pg.keyboard.press("n");
    await dialogo().locator("[data-slot=form-tarefa]").waitFor();
    await pg.keyboard.press("Escape");
    await pg.locator("[data-slot=form-tarefa]").waitFor({ state: "detached" });
    await ajuda.getByRole("button", { name: "Fechar", exact: true }).last().click();
    await ajuda.waitFor({ state: "detached" });
  });

  await etapa("3.23: decisões (tela, filtros, link de volta, categoria), tempo por status, espera média e resumo sem IA", async () => {
    const J = { "Content-Type": "application/json" };
    const p2 = (n) => String(n).padStart(2, "0");
    // n dias atrás, no fuso de quem roda. Os carimbos são do começo do dia: assim "há 4 dias" não depende da hora do teste.
    const quando = (n) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(0, 5, 0, 0); return d; };
    const dia = (n) => { const d = quando(n); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
    const marco = (id, n, de, para) => ({ id, tipo: "marco", data: dia(n), titulo: para, criadoEm: quando(n).toISOString(), alteracoes: { status: { de, para } } });
    const CAT = "c323";

    const cats = (await (await pg.request.get(B + "/api/dados")).json()).categorias;
    afirmar((await pg.request.put(`${B}/api/categorias`, { headers: J, data: { items: [...cats.items, { id: CAT, nome: "Categoria 323", cor: "#3b82f6" }], revEsperada: cats.rev } })).ok(), "não consegui criar a categoria da etapa");
    // três tarefas que nasceram há 12 dias e esperaram por terceiros 2, 4 e 6 dias; a terceira está bloqueada há 4
    const tarefas = [
      {
        id: "t323a", titulo: "Tarefa 323 alfa", categoriaId: CAT, status: "em_andamento", prioridade: 7, criadaEm: quando(12).toISOString(),
        registros: [
          marco("m323a1", 12, "", "a_fazer"), marco("m323a2", 10, "a_fazer", "aguardando"), marco("m323a3", 8, "aguardando", "em_andamento"),
          {
            id: "r323a", tipo: "reuniao", data: dia(5), titulo: "Reunião 323", participantes: ["Otto Teste"], criadoEm: quando(5).toISOString(),
            decisoes: "- Decisão 323 alfa\n- Decisão 323 beta", impedimentos: "Falta a aprovação 323",
            proximosPassos: [{ id: "p323", texto: "Passo 323 em aberto", feito: false, prazo: dia(-2) }],
          },
          { id: "r323b", tipo: "decisao", data: dia(2), titulo: "Decisão 323 gama", criadoEm: quando(2).toISOString() },
          { id: "r323c", tipo: "atividade", data: dia(1), titulo: "Atividade 323 sem decisão", criadoEm: quando(1).toISOString() },
        ],
      },
      {
        id: "t323b", titulo: "Tarefa 323 beta", categoriaId: CAT, status: "em_andamento", prioridade: 5, criadaEm: quando(12).toISOString(),
        registros: [marco("m323b1", 12, "", "a_fazer"), marco("m323b2", 10, "a_fazer", "aguardando"), marco("m323b3", 6, "aguardando", "em_andamento")],
      },
      {
        id: "t323c", titulo: "Tarefa 323 gama", categoriaId: CAT, status: "bloqueada", prioridade: 9, criadaEm: quando(12).toISOString(),
        registros: [marco("m323c1", 12, "", "a_fazer"), marco("m323c2", 10, "a_fazer", "aguardando"), marco("m323c3", 4, "aguardando", "bloqueada")],
      },
    ];
    for (const t of tarefas) afirmar((await pg.request.put(`${B}/api/tarefas/${t.id}`, { headers: J, data: { tarefa: t, revEsperada: null } })).ok(), `não consegui criar ${t.id}`);
    // no Windows a área de transferência devolve as quebras de linha como CRLF
    const copiado = async () => (await pg.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");

    // ----- a tela de Decisões: é uma das abas de Acompanhar, chega filtrada por ?cat= e tem o atalho G I -----
    await pg.goto(`${B}/decisoes?cat=${CAT}`);
    await pg.locator("[data-slot=lista-decisoes]").waitFor();
    afirmar((await pg.locator("[data-slot=aba-acompanhar][aria-current=page]").innerText()).startsWith("Decisões"), "Decisões não é a aba marcada de Acompanhar");
    await pg.waitForFunction(() => document.querySelector("[data-slot=total-decisoes]")?.getAttribute("data-total") === "3");
    const textos = await pg.locator("[data-slot=decisao] p:first-child").allInnerTexts();
    afirmar(textos.join("|") === "Decisão 323 gama|Decisão 323 alfa|Decisão 323 beta", `as decisões da categoria não são as esperadas, da mais nova para a mais antiga: ${textos.join("|")}`);
    afirmar((await pg.locator("[data-slot=decisao]", { hasText: "Decisão 323 alfa" }).innerText()).includes("com Otto Teste"), "a decisão não mostra quem estava");
    // busca: sem acento e sem maiúsculas
    await pg.getByRole("textbox", { name: "Buscar nas decisões" }).fill("decisao BETA");
    await pg.waitForFunction(() => document.querySelector("[data-slot=total-decisoes]")?.getAttribute("data-total") === "1");
    await pg.locator("[data-slot=copiar-decisoes]").click();
    await pg.waitForFunction(async () => (await navigator.clipboard.readText()).startsWith("Decisões (com o filtro da tela) (1):"));
    afirmar(/- \d\d\/\d\d: Decisão 323 beta \[Tarefa 323 alfa, com Otto Teste\]/.test(await copiado()), `o texto copiado das decisões não é o esperado: ${await copiado()}`);
    await pg.getByRole("textbox", { name: "Buscar nas decisões" }).fill("");
    await pg.waitForFunction(() => document.querySelector("[data-slot=total-decisoes]")?.getAttribute("data-total") === "3");
    // o nome da tarefa leva ao registro em que a decisão foi tomada
    await pg.locator("[data-slot=decisao]", { hasText: "Decisão 323 gama" }).locator("[data-slot=decisao-origem]").click();
    await pg.waitForURL("**/tarefas/t323a?r=r323b");
    await pg.locator("#reg-r323b").waitFor();

    // ----- a tarefa: tempo em cada status e "só com decisões" na linha do tempo -----
    const tempo = pg.locator("[data-slot=tempo-por-status]");
    await tempo.waitFor();
    afirmar((await tempo.locator("[data-slot=neste-status]").innerText()) === "Em andamento", "o resumo não diz em que status a tarefa está");
    afirmar((await tempo.innerText()).includes("há 8 dias"), `o resumo não diz há quanto tempo a tarefa está no status: ${await tempo.innerText()}`);
    afirmar((await tempo.locator("[data-slot=tempo-no-status][data-status=aguardando]").innerText()).includes("2 dias"), "o tempo aguardando terceiros não é de 2 dias");
    afirmar((await tempo.locator("[data-slot=tempo-no-status][data-status=a_fazer]").innerText()).includes("2 dias"), "o tempo a fazer não é de 2 dias");
    afirmar((await tempo.locator("[data-slot=tempo-estimado]").count()) === 0, "a conta foi dada como estimada com todos os marcos no lugar");
    const naLinha = () => pg.locator("[data-slot=tarefa-principal] [data-slot=registro]").count();
    afirmar((await naLinha()) === 6, `a linha do tempo não tem os seis registros: ${await naLinha()}`);
    const soDecisoes = pg.locator("[data-slot=so-decisoes]");
    afirmar((await soDecisoes.getAttribute("aria-pressed")) === "false", "o botão de só decisões nasceu ligado");
    await soDecisoes.click();
    await pg.waitForFunction(() => document.querySelectorAll("[data-slot=tarefa-principal] [data-slot=registro]").length === 2);
    afirmar((await soDecisoes.getAttribute("aria-pressed")) === "true", "o botão de só decisões não diz que está ligado");
    afirmar((await pg.locator("#reg-r323a").count()) === 1 && (await pg.locator("#reg-r323b").count()) === 1, "só com decisões não mostrou a reunião com decisões e o registro do tipo decisão");
    // cruza com o filtro de tipo: reuniões com decisão é uma só
    await pg.getByRole("radiogroup", { name: "Filtrar a linha do tempo" }).getByRole("radio", { name: "Reuniões" }).click();
    await pg.waitForFunction(() => document.querySelectorAll("[data-slot=tarefa-principal] [data-slot=registro]").length === 1);
    await pg.getByRole("radiogroup", { name: "Filtrar a linha do tempo" }).getByRole("radio", { name: "Marcos" }).click();
    await pg.getByText("Nenhum registro deste tipo com decisão").waitFor();
    await pg.getByRole("button", { name: "Mostrar tudo" }).click();
    await pg.waitForFunction(() => document.querySelectorAll("[data-slot=tarefa-principal] [data-slot=registro]").length === 6);
    afirmar((await soDecisoes.getAttribute("aria-pressed")) === "false", "Mostrar tudo não desligou o só decisões");
    // a barra da linha do tempo continua numa linha só (3.7)
    afirmar((await pg.locator("[data-slot=timeline-barra]").evaluate((b) => new Set([...b.children].map((c) => Math.round(c.getBoundingClientRect().top + c.getBoundingClientRect().height / 2))).size)) === 1, "a barra da linha do tempo quebrou em duas linhas");

    // ----- a categoria: o painel de decisões leva à tela já filtrada -----
    await pg.goto(`${B}/categorias/${CAT}`);
    await pg.locator("[data-slot=decisoes-da-categoria]").waitFor();
    afirmar((await pg.locator("[data-slot=decisao-da-categoria]").count()) === 3, "o painel da categoria não tem as três decisões");
    await pg.locator("[data-slot=ver-decisoes]").click();
    await pg.waitForURL(`**/decisoes?cat=${CAT}`);
    await pg.waitForFunction(() => document.querySelector("[data-slot=total-decisoes]")?.getAttribute("data-total") === "3");
    await pg.locator("[data-slot=pagina] h1").first().click();
    await pg.goto(B + "/tarefas");
    await pg.locator("[data-slot=pagina]").first().waitFor();
    await pg.locator("[data-slot=pagina] h1").first().click();
    await pg.keyboard.press("g");
    await pg.keyboard.press("i");
    await pg.waitForURL("**/decisoes");

    // ----- o Radar: a espera média da categoria -----
    await pg.goto(B + "/radar");
    const frente = pg.locator("[data-slot=frente]", { hasText: "Categoria 323" });
    await frente.waitFor();
    afirmar((await frente.locator("[data-slot=espera-media]").innerText()).includes("4 dias aguardando retorno (3 tarefas)"), `a espera média da categoria não é a esperada: ${await frente.locator("[data-slot=espera-media]").innerText()}`);

    // ----- Relatórios: o resumo sem IA, o roteiro do 1:1 e a espera do período -----
    await pg.evaluate((cat) => localStorage.setItem("nexo:relatorio", JSON.stringify({ periodo: "7", inicio: "", fim: "", categoria: cat, agrupar: "dia" })), CAT);
    await pg.goto(B + "/relatorios");
    await pg.locator("[data-slot=painel-relatorio]").waitFor();
    afirmar((await pg.locator("[data-slot=espera-do-periodo]").innerText()).includes("4 dias aguardando retorno (3 tarefas)"), "Relatórios não mostra a espera média das tarefas do período");
    await pg.locator("[data-slot=copiar-resumo]").click();
    await pg.waitForFunction(async () => (await navigator.clipboard.readText()).startsWith("Resumo de "));
    const resumo = await copiado();
    for (const trecho of ["(Categoria 323)", "Andou (1):", "- Tarefa 323 alfa: 3 registros.", "Travado ou esperando (1):\n- Tarefa 323 gama: bloqueada há 4 dias", "Decisões (3):", ": Decisão 323 gama [Tarefa 323 alfa]", "Meus próximos passos:\n- Passo 323 em aberto (Tarefa 323 alfa, até "])
      afirmar(resumo.includes(trecho), `o resumo copiado não tem "${trecho}":\n${resumo}`);
    afirmar(!resumo.includes("—") && !resumo.includes("**"), "o resumo copiado tem travessão ou marcação");
    await pg.locator("[data-slot=preparar-1a1]").click();
    const texto1a1 = dialogo().locator("[data-slot=texto-1a1]");
    await texto1a1.waitFor();
    const roteiro = await texto1a1.innerText();
    for (const trecho of ["Para o 1:1, de ", "O que andou:", "O que travou:", "O que precisa de decisão ou de ajuda:", "- Tarefa 323 alfa: Falta a aprovação 323", "Decisões que já foram tomadas:", "O que vem agora:"])
      afirmar(roteiro.includes(trecho), `o roteiro do 1:1 não tem "${trecho}":\n${roteiro}`);
    await dialogo().locator("[data-slot=copiar-1a1]").click();
    await texto1a1.waitFor({ state: "detached" });
    afirmar((await copiado()).startsWith("Para o 1:1, de "), "o roteiro do 1:1 não foi para a área de transferência");
    await pg.evaluate(() => localStorage.removeItem("nexo:relatorio"));
  });

  // ---------- citar com # (3.25) ----------
  await etapa("3.25: # nas anotações cita link ou documento da tarefa, Enter não cria, título com # continua e link novo guarda e cita", async () => {
    const d0 = await dados();
    const GUIA = "Guia de integração da Ferramenta X";
    const guia = d0.links.find((l) => l.titulo === GUIA);
    afirmar(guia && (guia.tarefaIds || []).length >= 2, "o link da etapa de links não está em duas tarefas");
    const laudo = d0.links.find((l) => l.titulo === "Laudo em PDF");
    afirmar(laudo && laudo.tipo === "arquivo", "o documento de exemplo da etapa de arquivos sumiu");
    const idT = guia.tarefaIds[1];
    const URL_NOVA = "https://exemplo.local/chamados/4521";
    await pg.goto(`${B}/tarefas/${idT}`);
    await pg.locator("[data-slot=registrar][data-tipo=atividade]").click();
    const d = dialogo();
    await d.locator("[data-slot=editor-registro]").waitFor();
    await d.getByPlaceholder("Resumo em uma linha").fill("Revisei o guia com o chamado");
    const texto = d.locator("[data-slot=anotacoes] [data-slot=editor-rico-conteudo]");
    const menu = pg.locator("[data-slot=menu-editor]");
    await texto.click();

    // "#" abre só links e documentos, os desta tarefa primeiro
    await pg.keyboard.type("Segui o #");
    await menu.waitFor();
    afirmar((await menu.getAttribute("aria-label")) === "Links e documentos", "o menu do # não diz o que lista");
    afirmar((await menu.locator("[role=option]").first().textContent()).includes("Desta tarefa"), "o que é da tarefa não veio primeiro no #");
    await pg.keyboard.type("integ guia");
    await menu.locator(`[data-item="link:${guia.id}"]`).waitFor();
    await pg.keyboard.press("Enter");
    await texto.locator(`a[href="${guia.url}"]`, { hasText: GUIA }).waitFor();
    await menu.waitFor({ state: "detached" });

    // documento do banco (arquivo): aparece no # e também no @ (da 3.14 à 3.24 o @ não achava nenhum)
    await pg.keyboard.type("e o @Laudo em");
    await menu.locator(`[data-item="link:${laudo.id}"]`).waitFor();
    for (let i = 0; i < "@Laudo em".length; i++) await pg.keyboard.press("Backspace");
    await menu.waitFor({ state: "detached" });
    await pg.keyboard.type("#Laudo em");
    await menu.locator(`[data-item="link:${laudo.id}"]`).waitFor();
    await pg.keyboard.press("Enter");
    await texto.locator('a[href^="arquivos/"]', { hasText: "Laudo em PDF" }).waitFor();

    // "chamado #4521" e Enter: só o "Novo link" casa, e ele não é escolhido pelo Enter sozinho (a linha quebra)
    await pg.keyboard.type("no chamado #4521");
    await menu.locator('[data-item="novo-link"][data-fraco]').waitFor();
    afirmar((await menu.locator("[role=option]").count()) === 1, "#4521 não devia casar com nenhum link");
    await pg.keyboard.press("Enter");
    await menu.waitFor({ state: "detached" });
    afirmar((await pg.locator("[data-slot=link-form]").count()) === 0, "o Enter depois de #4521 abriu o formulário de link");
    await texto.locator("p", { hasText: "no chamado #4521" }).waitFor();

    // "# " no começo da linha continua sendo título
    await pg.keyboard.type("# Pendências do guia");
    await texto.locator("h1", { hasText: "Pendências do guia" }).waitFor();
    await pg.keyboard.press("Enter");

    // um endereço depois do "#": com a seta e Enter, guarda no banco (já nesta tarefa) e cita no lugar
    await pg.keyboard.type("Aberto em #" + URL_NOVA);
    const novo = menu.locator('[data-item="novo-link"]');
    await novo.waitFor();
    afirmar((await novo.textContent()).includes("exemplo.local/chamados/4521"), "o item de guardar não mostra o endereço digitado");
    await pg.keyboard.press("ArrowDown");
    await pg.keyboard.press("Enter");
    const form = pg.locator("[data-slot=link-form]");
    await form.waitFor();
    afirmar((await form.getByPlaceholder("https://...").inputValue()) === URL_NOVA, "o endereço digitado não veio para o formulário");
    await form.getByPlaceholder("Como você vai reconhecer isso depois").fill("Chamado 4521");
    // Ctrl Enter salva o link, e só o link: a janela do registro continua aberta
    await form.getByPlaceholder("Como você vai reconhecer isso depois").press("Control+Enter");
    await form.waitFor({ state: "detached" });
    await ateOsDados((x) => x.links.some((l) => l.url === URL_NOVA && l.titulo === "Chamado 4521" && (l.tarefaIds || []).includes(idT)), "o link novo não foi guardado na tarefa");
    await texto.locator(`a[href="${URL_NOVA}"]`, { hasText: "Chamado 4521" }).waitFor();
    await d.locator("[data-slot=editor-registro]").waitFor();
    afirmar(!(await dados()).tarefas.find((t) => t.id === idT).registros.some((r) => r.titulo === "Revisei o guia com o chamado"), "o Ctrl Enter do formulário de link salvou o registro junto");

    // salva o registro: os três ficam nas anotações e aparecem como links na linha do tempo
    await texto.press("Control+Enter");
    await dialogo().waitFor({ state: "detached" }).catch(() => {});
    await ateOsDados((x) => {
      const r = x.tarefas.find((t) => t.id === idT).registros.find((y) => y.titulo === "Revisei o guia com o chamado");
      return !!r && r.anotacoes.includes(`](${guia.url})`) && r.anotacoes.includes(`](${URL_NOVA})`) && /\]\(arquivos\/\d{4}\//.test(r.anotacoes) && r.anotacoes.includes("#4521");
    }, "as anotações não guardaram os links citados com #");
    const card = pg.locator("[data-slot=registro]", { hasText: "Revisei o guia com o chamado" });
    await card.locator(`a[href="${URL_NOVA}"]`).waitFor();
    await card.locator("[data-slot=anexo]", { hasText: "Laudo em PDF" }).waitFor();
  });

  // ---------- panorama da tarefa (3.26) ----------
  await etapa("3.26: panorama da IA (gerar, prévia ao colar, partes, virar passo, anterior, formato antigo e texto hostil)", async () => {
    const J = { "Content-Type": "application/json" };
    const ID = "te2epanorama";
    const agora = new Date().toISOString();
    const d0 = new Date();
    const hoje = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, "0")}-${String(d0.getDate()).padStart(2, "0")}`;
    const nova = {
      id: ID, rev: 0, titulo: "Panorama no e2e: adoção da Ferramenta X", descricao: "", categoriaId: null, status: "em_andamento", prioridade: 6, prazo: null, tags: [],
      criadaEm: agora, atualizadaEm: agora,
      registros: [{
        id: "rpan1", tipo: "reuniao", data: hoje, titulo: "Alinhamento com o squad", participantes: ["Bruno"], anotacoes: "Falta o acesso ao ambiente.",
        resumoIA: "", decisoes: "", impedimentos: "", criadoEm: agora, atualizadoEm: agora,
        proximosPassos: [{ id: "ppan1", texto: "Liberar acesso ao ambiente de testes", feito: false, responsavel: "Bruno" }],
      }],
    };
    afirmar((await pg.request.put(`${B}/api/tarefas/${ID}`, { headers: J, data: { tarefa: nova, revEsperada: null } })).ok(), "não consegui criar a tarefa da etapa");
    await pg.goto(`${B}/tarefas/${ID}`);

    // sem panorama: uma linha com "Gerar", e ela é a primeira da lateral
    const cartao = pg.locator("[data-slot=panorama-tarefa]");
    await pg.locator("[data-slot=panorama-tarefa][data-estado=vazio]").waitFor();
    afirmar(await pg.evaluate(() => document.querySelector("[data-slot=tarefa-lateral] [data-slot=lateral] > *")?.getAttribute("data-slot") === "panorama"), "o panorama não é o primeiro da lateral");
    await cartao.locator("[data-slot=gerar-panorama]").click();

    // o prompt pede o JSON e leva os passos com o dono
    const d = dialogo();
    await d.getByRole("button", { name: "Copiar prompt" }).click();
    const prompt = await pg.evaluate(() => navigator.clipboard.readText());
    afirmar(prompt.includes('"nexo": "panorama"') && prompt.includes("[P1] Liberar acesso ao ambiente de testes (responsável: Bruno"), "o prompt não leva o formato ou os passos com o código e o dono");
    // 3.34: a conferência dos passos vai no prompt e volta na resposta, para os códigos (P1, P2...) valerem
    const REF = (/"ref": "([a-z0-9]+)"/.exec(prompt) || [])[1];
    afirmar(REF, "o prompt não leva a conferência dos passos");
    const campo = d.getByLabel("Resposta do Copilot");
    const salvar = d.locator("[data-slot=salvar-resposta]");
    const XSS = "<img src=x onerror=window.__xss=1>";
    const RESP = {
      nexo: "panorama", saude: "risco", motivo: "Sem o acesso, nada anda.", situacao: `O squad está parado esperando o acesso. ${XSS}`,
      marcos: [{ data: hoje, texto: "Alinhamento com o squad" }],
      ref: REF,
      // o passo vem com o código e o texto reescrito (o caso que fazia o panorama repetir passo), mais uma espera e algo que ainda não é passo
      pendencias: [
        { passo: "P1", tipo: "passo", texto: "Destravar com a plataforma a entrada no ambiente", responsavel: "Bruno" },
        { passo: "", tipo: "retorno", texto: "Resposta do jurídico sobre o contrato", responsavel: "Ana" },
        { passo: "", tipo: "outro", texto: "Definir quem aprova a entrada em produção", responsavel: "" },
      ],
      riscos: [{ texto: "O piloto pode atrasar", gravidade: "alta" }],
      proximos_passos: [{ texto: "Cobrar o Bruno sobre o acesso ao ambiente", responsavel: "Eu" }],
      perguntas: ["Quem aprova o acesso?"], mudancas: [],
      mensagem: "O piloto está parado esperando o acesso ao ambiente de testes.",
    };
    const json = "Aqui está o panorama:\n```json\n" + JSON.stringify(RESP, null, 2) + "\n```";

    // cortado (com conversa antes): avisa e não deixa guardar
    await campo.fill(json.slice(0, 220));
    await d.locator("[data-slot=previa-panorama][data-ok=nao]").waitFor();
    afirmar(await salvar.isDisabled(), "resposta cortada não pode ser guardada");
    // o formato antigo, copiado sem ## nem marcadores, é lido pelos títulos
    await campo.fill("SITUAÇÃO ATUAL\nParado.\nPENDÊNCIAS E RESPONSÁVEIS\nLiberar acesso (responsável: Bruno)");
    await d.locator("[data-slot=previa-panorama][data-formato=titulos]").waitFor();
    // o formato do Nexo: a prévia diz o que reconheceu
    await campo.fill(json);
    await d.locator("[data-slot=previa-panorama][data-formato=json]").waitFor();
    const previa = await d.locator("[data-slot=previa-panorama]").textContent();
    afirmar(previa.includes("3 itens do que falta") && previa.includes("1 é um passo que já está na tarefa"), "a prévia não diz o que reconheceu nem o que ligou: " + previa);
    await salvar.click();

    // guardou: a janela abre sozinha, com cada parte no seu lugar
    const janela = pg.locator("[data-slot=janela-panorama]");
    await janela.waitFor();
    await ateOsDados((x) => x.tarefas.find((t) => t.id === ID).panoramaIA?.estrutura?.saude === "risco", "o panorama não foi guardado com as partes");
    await janela.locator("[data-slot=saude-panorama][data-saude=risco]").first().waitFor();
    await janela.getByText(XSS, { exact: false }).waitFor();
    afirmar(!(await pg.evaluate(() => window.__xss)), "texto da resposta não pode virar HTML");
    afirmar((await janela.locator("[data-secao=situacao] img").count()) === 0, "a imagem da resposta não pode ser desenhada");
    // 3.34, "O que falta": o passo ligado pelo código aparece como o passo da tarefa (com o texto dele, não o da IA),
    // a espera fica rotulada e só o que ainda não é passo oferece "Virar passo"
    await ateOsDados((x) => { const it = x.tarefas.find((t) => t.id === ID).panoramaIA.estrutura.pendencias[0]; return it.passo?.passoId === "ppan1" && !("apelido" in it); }, "a ligação com o passo não foi guardada");
    const falta = janela.locator("[data-secao=pendencias] [data-slot=o-que-falta]");
    await falta.locator("[data-slot=passo-da-tarefa]", { hasText: "Liberar acesso ao ambiente de testes" }).waitFor();
    afirmar((await falta.locator("[data-slot=passo-da-tarefa]").count()) === 1, "o passo ligado tinha que aparecer uma vez");
    await falta.locator("[data-slot=falta-espera][data-tipo=retorno]", { hasText: "Resposta do jurídico" }).waitFor();
    afirmar((await falta.locator("[data-slot=virar-passo]").count()) === 1, "só o que ainda não é passo oferece virar passo");
    await falta.locator("[data-slot=falta-sem-passo] [data-slot=virar-passo]").click();
    await ateOsDados((x) => x.tarefas.find((t) => t.id === ID).registros.some((r) => r.proximosPassos.some((p) => p.texto === "Definir quem aprova a entrada em produção" && !p.feito)), "o que faltava não virou passo");
    await falta.locator("[data-slot=passo-da-tarefa]", { hasText: "Definir quem aprova a entrada em produção" }).waitFor();
    afirmar((await falta.locator("[data-slot=virar-passo]").count()) === 0, "o que virou passo não pode oferecer virar passo de novo");
    // a sugestão vira passo (e passa a ser passo)
    await janela.locator("[data-secao=proximos] [data-slot=virar-passo]").click();
    await ateOsDados((x) => x.tarefas.find((t) => t.id === ID).registros.some((r) => r.titulo.startsWith("Próximos passos do panorama")
      && r.proximosPassos.some((p) => p.texto === "Cobrar o Bruno sobre o acesso ao ambiente" && p.responsavel === "Eu" && !p.feito)), "a sugestão não virou passo");
    await janela.locator("[data-secao=proximos] [data-slot=ja-e-passo]").waitFor();
    // a mensagem para o gestor, em texto simples
    await janela.locator("[data-slot=copiar-mensagem]").click();
    await pg.waitForFunction((m) => navigator.clipboard.readText().then((t) => t === m), RESP.mensagem);
    // o marco leva à linha do tempo (a janela fecha antes)
    await janela.locator("[data-slot=ver-marco]").first().click();
    await janela.waitFor({ state: "detached" });

    // o cartão: com as partes e a saúde; virar passo não deixou o panorama "desatualizado"
    await pg.locator("[data-slot=panorama-tarefa][data-estado=partes][data-saude=risco]").waitFor();
    afirmar((await cartao.locator("[data-slot=panorama-desatualizado]").count()) === 0, "virar passo deixou o panorama desatualizado");
    await cartao.locator("[data-slot=contagens-panorama] [data-secao=riscos]").click();
    await janela.waitFor();
    await pg.keyboard.press("Escape");
    await janela.waitFor({ state: "detached" });

    // gerar de novo, pelo menu do Copilot: o de agora fica guardado como anterior
    await pg.locator("[data-slot=copilot-tarefa]").click();
    await pg.locator("[data-acao=gerar-panorama]").click();
    await dialogo().getByLabel("Resposta do Copilot").fill(JSON.stringify({ ...RESP, saude: "em_dia", situacao: "O acesso saiu.", mudancas: ["O acesso foi liberado"] }));
    await dialogo().locator("[data-slot=previa-panorama][data-formato=json]").waitFor();
    await dialogo().locator("[data-slot=salvar-resposta]").click();
    await janela.waitFor();
    await ateOsDados((x) => {
      const t = x.tarefas.find((y) => y.id === ID);
      return t.panoramaIA?.estrutura?.saude === "em_dia" && t.panoramasAnteriores?.[0]?.estrutura?.saude === "risco";
    }, "o panorama anterior não foi guardado");
    await janela.locator("[data-secao=mudancas]").waitFor();
    await janela.getByLabel("Qual panorama ver").click();
    await pg.getByRole("option", { name: /^Anterior/ }).click();
    // a lista de opções fecha com animação: o Esc antes disso fecharia só ela
    await pg.locator("[role=listbox]").waitFor({ state: "detached" });
    await janela.locator("[data-slot=panorama-anterior]").waitFor();
    afirmar((await janela.locator("[data-slot=virar-passo]").count()) === 0, "panorama anterior não oferece virar passo");
    await pg.keyboard.press("Escape");
    await janela.waitFor({ state: "detached" });
    // "Ver o último panorama" no menu do Copilot
    await pg.locator("[data-slot=copilot-tarefa]").click();
    await pg.locator("[data-acao=ver-panorama]").click();
    await janela.waitFor();
    await pg.keyboard.press("Escape");
    await janela.waitFor({ state: "detached" });

    // panorama de antes da 3.26 (só texto, no formato antigo): aparece em partes, sem migração
    const t = (await dados()).tarefas.find((x) => x.id === ID);
    const velho = { ...t, panoramaIA: { texto: "SITUAÇÃO ATUAL\nParado esperando o acesso.\nPENDÊNCIAS E RESPONSÁVEIS\nLiberar acesso (responsável: Bruno)\nMENSAGEM DE STATUS\nParado.", geradoEm: new Date().toISOString() }, panoramasAnteriores: [] };
    afirmar((await pg.request.put(`${B}/api/tarefas/${ID}`, { headers: J, data: { tarefa: velho, revEsperada: t.rev } })).ok(), "não consegui gravar o panorama antigo");
    await pg.reload();
    await pg.locator("[data-slot=panorama-tarefa][data-estado=partes]").waitFor();
    await pg.locator("[data-slot=abrir-panorama]").click();
    await janela.locator("[data-secao=pendencias]").waitFor();
    await pg.keyboard.press("Escape");
    await janela.waitFor({ state: "detached" });
  });

  // ---------- conflito e volta do foco (3.27) ----------
  await etapa("3.27: mudança feita em outro lugar não faz perder o clique, e a volta do foco traz o que mudou", async () => {
    const J = { "Content-Type": "application/json" };
    const ID = "te2econflito";
    const agora = new Date().toISOString();
    const nova = { id: ID, rev: 0, titulo: "Conflito no e2e", descricao: "", categoriaId: null, status: "a_fazer", prioridade: 5, prazo: null, tags: [], registros: [], criadaEm: agora, atualizadaEm: agora };
    let r = await pg.request.put(`${B}/api/tarefas/${ID}`, { headers: J, data: { tarefa: nova, revEsperada: null } });
    afirmar(r.ok(), "não consegui criar a tarefa da etapa");
    await pg.goto(`${B}/tarefas/${ID}`);
    await pg.getByRole("heading", { name: "Conflito no e2e" }).waitFor();

    // "outra aba" grava uma tag: a tela continua com a revisão de antes
    const outra = async (fn) => {
      const t = (await dados()).tarefas.find((x) => x.id === ID);
      const resp = await pg.request.put(`${B}/api/tarefas/${ID}`, { headers: J, data: { tarefa: fn(t), revEsperada: t.rev } });
      afirmar(resp.ok(), "a gravação da outra aba falhou");
    };
    await outra((t) => ({ ...t, tags: ["de-outra-aba"] }));
    conflitoEsperado = true;

    // o clique aqui leva 409, mas é aplicado de novo sobre a versão nova: as duas mudanças ficam
    await pg.locator("[data-slot=seletor-status]").first().click();
    await pg.getByRole("menuitemradio", { name: "Em andamento" }).click();
    await pg.locator("[data-sonner-toast]", { hasText: "Sua mudança foi aplicada sobre a versão mais nova" }).waitFor();
    await ateOsDados((d) => { const t = d.tarefas.find((x) => x.id === ID); return t.status === "em_andamento" && t.tags.includes("de-outra-aba"); }, "o status e a tag da outra aba não ficaram os dois");
    await pg.locator("[data-slot=registro]", { hasText: "Em andamento" }).first().waitFor();
    conflitoEsperado = false;

    // voltar o foco sem nada mudado lá fora não relê a pasta
    await pg.waitForTimeout(1500); // a marca da pasta é atualizada depois das gravações deste app
    let leituras = 0;
    const contar = (req) => { if (req.url().endsWith("/api/dados")) leituras++; };
    pg.on("request", contar);
    await pg.evaluate(() => window.dispatchEvent(new Event("focus")));
    await pg.waitForTimeout(800);
    afirmar(leituras === 0, `voltar o foco sem mudança releu a pasta (${leituras} leituras)`);

    // mudou lá fora: a volta do foco traz o título novo, sem F5
    await outra((t) => ({ ...t, titulo: "Título vindo de outra aba" }));
    await pg.waitForTimeout(5200); // uma conferência a cada 5 s, no máximo
    await pg.evaluate(() => window.dispatchEvent(new Event("focus")));
    await pg.getByRole("heading", { name: "Título vindo de outra aba" }).waitFor();
    pg.off("request", contar);
    afirmar(leituras >= 1, "a volta do foco não releu a pasta");
  });

  await etapa("3.27: cópia extra fora do OneDrive em Configurações (escolher, copiar, desligar)", async () => {
    const pasta = path.join(require("os").tmpdir(), `nexo-e2e-copia-${Date.now()}`);
    await pg.goto(`${B}/configuracoes`);
    const bloco = pg.locator("[data-slot=copia-extra]");
    await bloco.waitFor();
    afirmar((await bloco.getAttribute("data-ligada")) === "nao", "a cópia extra devia começar desligada");
    await bloco.locator("[data-slot=caminho-copia-extra]").fill(pasta);
    await bloco.locator("[data-slot=usar-copia-extra]").click();
    await bloco.locator("[data-slot=ultima-copia-extra][data-ok=sim]").waitFor({ timeout: 20000 });
    afirmar(fs.existsSync(path.join(pasta, "backups")), "a pasta da cópia extra não recebeu a foto dos dados");
    await bloco.locator("[data-slot=copiar-agora]").click();
    await pg.locator("[data-sonner-toast]", { hasText: "Cópia extra feita" }).first().waitFor();
    await bloco.getByRole("button", { name: "Desligar" }).click();
    await pg.getByRole("button", { name: "Desligar", exact: true }).last().click();
    await pg.locator("[data-slot=copia-extra][data-ligada=nao]").waitFor();
    fs.rmSync(pasta, { recursive: true, force: true });
  });

  await etapa("3.28: Configurações em abas, prompt em partes no limite do Copilot e colar o que copiei", async () => {
    // abas: cada painel na sua, e o endereço diz qual está aberta
    await pg.goto(`${B}/configuracoes`);
    await pg.locator("[data-slot=aba-configuracoes][data-aba=dados] [data-slot=copia-extra]").waitFor();
    afirmar((await pg.locator("[data-slot=painel-jogo]").count()) === 0, "a aba Dados mostrou o painel das conquistas");
    await pg.getByRole("radio", { name: "Trabalho" }).click();
    await pg.waitForURL(/aba=trabalho/);
    await pg.locator("[data-slot=aba-configuracoes][data-aba=trabalho] [data-slot=novo-modelo]").waitFor();
    afirmar((await pg.locator("[data-slot=copia-extra]").count()) === 0, "a aba Trabalho mostrou a cópia extra");
    // o limite do Copilot: 4.000 caracteres
    await pg.locator("[data-slot=limite-copilot-config]").getByRole("combobox").click();
    await pg.getByRole("option", { name: "4.000 caracteres" }).click();
    afirmar((await pg.evaluate(() => localStorage.getItem("nexo:limiteCopilot"))) === "4000", "o limite do Copilot não foi guardado");
    await pg.getByRole("radio", { name: "Aparência" }).click();
    await pg.locator("[data-slot=aba-configuracoes][data-aba=aparencia] [data-slot=painel-jogo]").waitFor();

    // o prompt do relatório passa do limite: vai em partes, cada uma dentro dele, e só a última pede a resposta
    await pg.goto(`${B}/relatorios`);
    const partes = pg.locator("[data-slot=prompt-em-partes]");
    await partes.waitFor();
    const n = Number(await partes.getAttribute("data-partes"));
    afirmar(n >= 2, "o prompt grande devia ir em partes");
    await partes.locator("[data-parte='1']").click();
    const primeira = await pg.evaluate(() => navigator.clipboard.readText());
    afirmar(primeira.startsWith(`Vou mandar um pedido em ${n} partes`) && primeira.length <= 4000, "a primeira parte não avisa ou passa do limite");
    await partes.locator(`[data-parte='${n}']`).click();
    const ultima = await pg.evaluate(() => navigator.clipboard.readText());
    afirmar(ultima.startsWith(`Parte ${n} de ${n} (a última)`) && ultima.length <= 4000, "a última parte não pede a resposta ou passa do limite");

    // colar o que copiei: com o prompt ainda copiado, recusa; com a resposta, traz para o campo
    const t = (await dados()).tarefas.find((x) => x.status !== "concluida" && x.status !== "cancelada");
    await pg.goto(`${B}/tarefas/${t.id}`);
    await pg.locator("[data-slot=copilot-tarefa]").click();
    await pg.getByRole("menuitem", { name: /Panorama da tarefa|Gerar o panorama de novo/ }).click();
    const d = dialogo();
    const campo = d.getByLabel("Resposta do Copilot");
    await campo.waitFor();
    await pg.evaluate(() => navigator.clipboard.writeText("Parte 1 de 3. Continue guardando, sem responder."));
    await d.locator("[data-slot=colar-do-copilot]").click();
    await pg.locator("[data-sonner-toast]", { hasText: "ainda é o prompt" }).first().waitFor();
    afirmar((await campo.inputValue()) === "", "colou o próprio prompt no lugar da resposta");
    await pg.evaluate(() => navigator.clipboard.writeText("## SITUAÇÃO ATUAL\nTudo andando.\n## MENSAGEM DE STATUS\nSegue."));
    await d.locator("[data-slot=colar-do-copilot]").click();
    await pg.waitForFunction(() => document.querySelector("[role=dialog] [aria-label='Resposta do Copilot']")?.value.includes("Tudo andando"));
    await campo.fill("");
    await d.getByRole("button", { name: "Fechar" }).first().click();
    await d.waitFor({ state: "detached" });
    await pg.evaluate(() => localStorage.removeItem("nexo:limiteCopilot"));
  });

  await etapa("3.29: diagrama Mermaid na página, baixar páginas (juntas, separadas, PDF) e biblioteca de prompts", async () => {
    // ---- diagrama: um que desenha e um com erro, numa página com uma filha ----
    const d0 = await (await pg.request.get(B + "/api/dados")).json();
    const mae = { id: "pge2e329", titulo: "Processo 3.29", categoriaId: null, tags: [],
      texto: "Antes do desenho.\n\n```mermaid\nflowchart TD\n  A[Pedido] --> B{Completo?}\n  B -->|Sim| C[Analisar]\n```\n\n```mermaid\nisto nao e um diagrama\n```\n\nVeja [o detalhe](nexo:pagina/pge2e329f)." };
    const filha = { id: "pge2e329f", titulo: "Detalhe 3.29", paiId: mae.id, categoriaId: null, tags: [], texto: "Volte ao [processo](nexo:pagina/pge2e329)." };
    await pg.request.put(`${B}/api/paginas`, { data: { items: [...d0.paginas.items, mae, filha], revEsperada: d0.paginas.rev } });
    await pg.goto(B + "/paginas?p=" + mae.id);
    await pg.getByRole("radio", { name: "Ler" }).click();
    const visao = pg.locator(`[data-slot=editor-pagina][data-id="${mae.id}"][data-modo=ler]`);
    await visao.waitFor();
    const desenho = visao.locator("[data-slot=diagrama][data-pronto] [data-slot=diagrama-desenho] img");
    await desenho.waitFor({ timeout: 20000 });
    afirmar((await desenho.getAttribute("src")).startsWith("data:image/svg+xml;base64,"), "o diagrama não virou uma imagem");
    await visao.locator("[data-slot=diagrama][data-erro] [data-slot=diagrama-erro]").waitFor();
    afirmar((await visao.locator("svg").filter({ has: pg.locator("foreignObject, script") }).count()) === 0, "o SVG do diagrama entrou como marcação na tela");
    // no editor, a prévia aparece embaixo do código e o texto guardado não muda
    await pg.getByRole("radio", { name: "Editar" }).click();
    await pg.locator("[data-slot=previa-diagrama] img").first().waitFor({ timeout: 20000 });
    await pg.waitForTimeout(1800);
    afirmar((await dados()).paginas.items.find((x) => x.id === mae.id).texto === mae.texto, "abrir o diagrama no editor mudou o texto guardado");

    // ---- baixar: a janela já vem com a página aberta e as de dentro ----
    const lerDownload = async (dl) => fs.readFileSync(await dl.path());
    await pg.locator("[data-slot=baixar-paginas-topo]").click();
    const janela = pg.locator("[data-slot=janela-baixar]");
    await janela.waitFor();
    const caixa = (id) => janela.locator(`[data-slot=baixar-arvore] label[data-pagina="${id}"] button[role=checkbox]`);
    afirmar((await caixa(mae.id).getAttribute("data-state")) === "checked" && (await caixa(filha.id).getAttribute("data-state")) === "checked", "a página aberta e a de dentro deviam vir marcadas");
    await caixa(filha.id).click();
    afirmar((await caixa(mae.id).getAttribute("data-state")) === "indeterminate", "com só a mãe marcada, a caixa dela devia ficar no meio");
    await caixa(mae.id).click();
    afirmar((await caixa(filha.id).getAttribute("data-state")) === "checked", "marcar a pasta devia marcar as de dentro");
    await janela.getByRole("radio", { name: "HTML" }).click();
    let [dl] = await Promise.all([pg.waitForEvent("download"), pg.locator("[data-slot=baixar-paginas]").click()]);
    afirmar(dl.suggestedFilename() === "Processo 3.29.html", `nome do arquivo junto: ${dl.suggestedFilename()}`);
    let html = (await lerDownload(dl)).toString("utf8");
    afirmar(html.includes("<h1>Processo 3.29</h1>") && html.includes("<h1>Detalhe 3.29</h1>"), "as duas páginas deviam estar no arquivo");
    afirmar(html.includes('class="capa"') && html.includes('href="#pg-pge2e329f"'), "faltou a capa ou o link entre as páginas");
    afirmar(html.includes('<figure class="diagrama"><img src="data:image/svg+xml;base64,'), "o diagrama não foi junto como imagem");
    afirmar(!/<script/i.test(html), "o arquivo baixado tem script");
    await janela.waitFor({ state: "detached" });
    // separadas: um .zip com a filha na pasta da mãe
    await pg.locator("[data-slot=baixar-paginas-topo]").click();
    await janela.waitFor();
    await janela.getByRole("radio", { name: "HTML" }).click();
    await janela.getByRole("radio", { name: "Um por página" }).click();
    [dl] = await Promise.all([pg.waitForEvent("download"), pg.locator("[data-slot=baixar-paginas]").click()]);
    afirmar(dl.suggestedFilename() === "Processo 3.29.zip", `nome do .zip: ${dl.suggestedFilename()}`);
    const zip = await lerDownload(dl);
    afirmar(zip.subarray(0, 2).toString("latin1") === "PK" && zip.includes(Buffer.from("Processo 3.29/Detalhe 3.29.html")), "o .zip não tem a filha dentro da pasta da mãe");
    await janela.waitFor({ state: "detached" });
    // PDF (3.30.1): sai pela janela de imprimir do próprio navegador, de um quadro isolado. Aqui a janela é de
    // mentira: o print() do quadro anota o que seria impresso, o isolamento e o título da tela na hora (é dele que a
    // janela de imprimir tira o nome do PDF), e avisa o fim como o navegador avisa.
    await pg.evaluate(() => {
      window.__impressoes = [];
      const pegar = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow").get;
      Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
        configurable: true,
        get() {
          const w = pegar.call(this);
          if (w && this.dataset.slot === "quadro-de-impressao" && !w.__nexoTeste) {
            w.__nexoTeste = true;
            const quadro = this;
            w.print = () => {
              window.__impressoes.push({ titulo: document.title, html: quadro.srcdoc, sandbox: quadro.getAttribute("sandbox") });
              w.dispatchEvent(new Event("afterprint"));
            };
          }
          return w;
        },
      });
    });
    const impressoes = () => pg.evaluate(() => window.__impressoes);
    const tituloDaTela = await pg.title();
    // uma página pelo menu dela
    await pg.locator(`[data-slot=editor-pagina][data-id="${mae.id}"]`).getByRole("button", { name: "Mais ações da página" }).first().click();
    await pg.locator("[data-slot=menu-baixar-pagina]").hover();
    await pg.locator("[data-acao=baixar-pdf]").click();
    await pg.waitForFunction(() => window.__impressoes.length === 1, null, { timeout: 20000 });
    let [imp] = await impressoes();
    afirmar(imp.titulo === "Processo 3.29", `a janela de imprimir sugeriria outro nome: ${imp.titulo}`);
    afirmar(imp.sandbox === "allow-same-origin allow-modals", `o quadro de imprimir tem que ficar isolado, sem scripts: ${imp.sandbox}`);
    afirmar(imp.html.includes("<h1>Processo 3.29</h1>") && !imp.html.includes("<h1>Detalhe 3.29</h1>"), "o PDF de uma página levou outra junto");
    afirmar(imp.html.includes("counter(pages)") && !/<script/i.test(imp.html), "a folha para imprimir veio sem o número da página ou com script");
    await pg.locator("[data-slot=quadro-de-impressao]").waitFor({ state: "detached" });
    afirmar((await pg.title()) === tituloDaTela, `o título da tela não voltou depois de imprimir: ${await pg.title()}`);
    afirmar(!(await pg.request.get(`${B}/api/exportar/paginas?verificar=pdf`)).ok(), "a pergunta pelo navegador do servidor não devia existir mais");
    // um por página: a fila abre a janela de imprimir uma vez para cada página, a cada clique
    await pg.locator("[data-slot=baixar-paginas-topo]").click();
    await janela.waitFor();
    await janela.getByRole("radio", { name: "PDF" }).click();
    await janela.locator("[data-slot=dica-do-pdf]").waitFor();
    await janela.getByRole("radio", { name: "Um por página" }).click();
    await pg.locator("[data-slot=baixar-paginas]").click();
    const fila = pg.locator("[data-slot=fila-de-pdfs]");
    await fila.waitFor();
    afirmar((await fila.locator("li").count()) === 2, "a fila devia ter as duas páginas");
    await pg.locator("[data-slot=salvar-proximo-pdf]").click();
    await pg.waitForFunction(() => window.__impressoes.length === 2, null, { timeout: 20000 });
    await fila.locator(`li[data-pagina="${mae.id}"][data-feito]`).waitFor();
    await pg.locator("[data-slot=salvar-proximo-pdf]", { hasText: "2 de 2" }).click();
    await pg.waitForFunction(() => window.__impressoes.length === 3, null, { timeout: 20000 });
    const [, primeiro, segundo] = await impressoes();
    afirmar(primeiro.titulo === "Processo 3.29" && segundo.titulo === "Detalhe 3.29", `nomes na fila: ${primeiro.titulo} / ${segundo.titulo}`);
    afirmar(segundo.html.includes("<h1>Detalhe 3.29</h1>") && !segundo.html.includes("<h1>Processo 3.29</h1>"), "cada PDF da fila devia ter só a sua página");
    await pg.locator("[data-slot=concluir-fila]").click();
    await fila.waitFor({ state: "detached" });

    // ---- prompts (3.30, estúdio): um modelo pela galeria, os campos com tipo no Usar e copiar ----
    await pg.goto(`${B}/prompts`);
    if (!((await dados()).prompts?.items ?? []).length) {
      // pasta sem prompts: a galeria aparece na própria tela
      await pg.locator("[data-slot=estudio-vazio] [data-slot=galeria-de-prompts]").waitFor();
    }
    await pg.locator("[data-slot=novo-prompt]").click();
    const galeria = dialogo();
    afirmar((await galeria.locator("[data-modelo]").count()) >= 20, "a galeria devia ter o em branco e os modelos");
    await galeria.locator("[data-modelo=mp-email]").click();
    await galeria.locator("[data-slot=previa-do-modelo][data-modelo=mp-email]").waitFor();
    await galeria.locator("[data-slot=usar-modelo]").click();
    const editor = pg.locator("[data-slot=editor-prompt]");
    // o modelo abre pronto para usar: o formulário dos campos e a prévia
    await editor.locator("[data-slot=painel-de-uso]").waitFor();
    await ateOsDados((x) => (x.prompts?.items ?? []).some((p) => p.modeloId === "mp-email" && (p.variaveis ?? []).length >= 4), "o prompt do modelo não foi gravado com os campos");
    const campoUso = (chave) => editor.locator(`[data-slot=campo-de-uso][data-variavel="${chave}"]`);
    afirmar((await campoUso("prazo").getAttribute("data-tipo")) === "data", "o prazo do modelo devia ser um campo de data");
    afirmar((await campoUso("tom").getAttribute("data-tipo")) === "escolha", "o tom do modelo devia ser uma escolha");
    afirmar((await campoUso("historico").getAttribute("data-tipo")) === "longo", "o histórico do modelo devia ser um texto longo");
    afirmar((await campoUso("tom").locator('[data-opcao=cordial][aria-checked=true]').count()) === 1, "o tom devia começar no valor padrão");
    // sem o campo obrigatório, copiar não copia: mostra o que falta
    await editor.locator("[data-slot=copiar-prompt-guardado][data-falta]").click();
    await campoUso("objetivo").and(pg.locator("[data-atencao]")).waitFor();
    await campoUso("para quem").locator("input").fill("o squad de Pagamentos");
    await campoUso("objetivo").locator("input").fill("confirmar a janela de deploy");
    await campoUso("tom").locator("[data-opcao=formal]").click();
    await campoUso("prazo").getByRole("button", { name: "Hoje" }).click();
    afirmar((await editor.locator("[data-slot=previa-do-prompt]").innerText()).includes("Tom formal"), "a prévia não mostrou a opção escolhida");
    await editor.locator("[data-slot=copiar-prompt-guardado]").first().click();
    const copiado = await pg.evaluate(() => navigator.clipboard.readText());
    afirmar(copiado.includes("e-mail para o squad de Pagamentos") && copiado.includes("Tom formal"), "copiar devia trocar os campos preenchidos");
    afirmar(/prazo \(\d{2}\/\d{2}\/\d{2}\)/.test(copiado) && !copiado.includes("{{prazo}}"), "a data devia entrar no formato do dia");
    afirmar(copiado.includes("{{histórico}}"), "o campo vazio devia ir como está, entre chaves");
    await ateOsDados((x) => x.prompts.items.find((p) => p.modeloId === "mp-email")?.usos === 1, "copiar não contou o uso");

    // ---- em branco: abre no Escrever; conferência, um campo de escolha, o {{ que completa e melhorar com o Copilot ----
    await pg.locator("[data-slot=novo-prompt]").click();
    await dialogo().locator("[data-modelo=branco]").click();
    // o prompt novo abre na hora (o editor do anterior sai da tela antes de a gravação voltar)
    await pg.locator("[data-slot=item-prompt][data-ativo]", { hasText: "Prompt sem nome" }).waitFor();
    await pg.locator("[data-slot=editor-prompt][data-modo=escrever]").waitFor();
    await pg.getByLabel("Nome do prompt").fill("Resumo para o comitê");
    const texto = editor.locator("[data-slot=texto-do-prompt]");
    await texto.fill("Resuma esse texto");
    await editor.locator("[data-slot=aba-conferencia]").click();
    await editor.locator("[data-slot=nota-do-prompt][data-nivel=comecando]").waitFor();
    await editor.locator("[data-slot=item-conferencia][data-item=formato] button").first().click();
    await editor.locator("[data-slot=acrescentar-trecho]").click();
    await editor.locator("[data-slot=item-conferencia][data-item=formato][data-ok]").waitFor();
    await editor.locator("[data-slot=situacao-prompt][data-situacao=salvo]").waitFor();
    await ateOsDados((x) => {
      const ps = x.prompts?.items ?? [];
      return ps.some((p) => p.titulo === "Resumo para o comitê" && !p.modeloId) && ps.some((p) => p.modeloId === "mp-email" && p.titulo !== "Resumo para o comitê");
    }, "o nome e o texto deviam ir para o prompt novo, não para o do modelo");
    // Inserir campo: uma escolha com duas opções
    await texto.focus();
    await pg.keyboard.press("Control+End");
    await pg.keyboard.type("\nUse um tom ");
    await editor.locator("[data-slot=inserir-campo]").click();
    const balaoCampo = pg.locator("[data-slot=popover]").last();
    await balaoCampo.locator("#nome-campo-novo").fill("tom da resposta");
    await balaoCampo.locator("button[role=combobox]").click();
    await pg.getByRole("option", { name: "Escolha", exact: true }).click();
    const opcoesCampo = balaoCampo.locator("[data-slot=campo-chips] input");
    for (const o of ["direto", "formal"]) { await opcoesCampo.fill(o); await opcoesCampo.press("Enter"); }
    await balaoCampo.locator("[data-slot=confirmar-campo]").click();
    afirmar((await texto.inputValue()).endsWith("Use um tom {{tom da resposta}}"), "o campo devia entrar onde estava o cursor");
    await editor.locator("[data-slot=aba-campos]").click();
    await editor.locator('[data-slot=item-de-campo][data-campo="tom da resposta"][data-tipo=escolha]').waitFor();
    // digitar {{ abre a lista dos campos; Enter completa
    await texto.focus();
    await pg.keyboard.press("Control+End");
    await pg.keyboard.type(". De novo: {{tom d");
    await pg.locator('[data-slot=lista-de-campos] [data-campo="tom da resposta"]').waitFor();
    await pg.keyboard.press("Enter");
    afirmar((await texto.inputValue()).endsWith("De novo: {{tom da resposta}}"), "o Enter na lista devia completar o campo");
    await editor.locator("[data-slot=situacao-prompt][data-situacao=salvo]").waitFor();
    await ateOsDados((x) => {
      const p = x.prompts.items.find((y) => y.titulo === "Resumo para o comitê");
      const d = (p?.variaveis ?? []).find((v) => v.chave === "tom da resposta");
      return d?.tipo === "escolha" && d.opcoes?.join() === "direto,formal";
    }, "o tipo e as opções do campo novo não foram gravados");
    // no Usar, o campo novo é uma escolha
    await editor.getByRole("radio", { name: "Usar" }).click();
    await campoUso("tom da resposta").locator("[data-opcao=formal]").click();
    afirmar((await editor.locator("[data-slot=previa-do-prompt]").innerText()).includes("Use um tom formal"), "a escolha não entrou na prévia");
    await editor.getByRole("radio", { name: "Escrever" }).click();

    await editor.locator("[data-slot=melhorar-prompt]").click();
    const melhorar = dialogo();
    await melhorar.getByLabel("Resposta do Copilot").fill(
      "## PROMPT MELHORADO\n```text\nAja como analista.\n\n## Tarefa\nResuma o texto abaixo em 5 tópicos para o comitê quinzenal, no tom {{tom da resposta}}.\n\n## Material\n\"\"\"\n{{texto}}\n\"\"\"\n```\n## O QUE MUDOU\n- Deu um papel\n- Separou o material\n## PERGUNTAS\n- Para quem é o resumo?",
    );
    await melhorar.locator("[data-slot=previa-melhoria]").waitFor();
    await melhorar.locator("[data-slot=salvar-resposta]").click();
    await melhorar.waitFor({ state: "detached" });
    await ateOsDados((x) => {
      const p = x.prompts.items.find((y) => y.titulo === "Resumo para o comitê");
      return p?.texto.startsWith("Aja como analista.") && p.anteriores?.length === 1 && p.anteriores[0].texto.startsWith("Resuma esse texto")
        && (p.variaveis ?? []).some((v) => v.chave === "tom da resposta" && v.tipo === "escolha");
    }, "melhorar devia trocar o texto, guardar o de antes e manter o tipo dos campos");
    await editor.locator("[data-slot=menu-do-prompt]").click();
    await pg.locator("[data-slot=versoes-do-prompt]").click();
    await dialogo().locator("[data-slot=restaurar-versao-prompt]").waitFor();
    await fecharDialogo();

    // ---- criar com o Copilot: o pedido, a resposta colada e o prompt guardado com os campos ----
    await pg.locator("[data-slot=menu-da-biblioteca]").click();
    await pg.getByRole("menuitem", { name: "Criar com o Copilot" }).click();
    const criarCopilot = dialogo();
    await criarCopilot.locator("#criar-o-que").fill("Tirar das anotações de uma reunião as pendências de cada pessoa");
    await criarCopilot.getByLabel("Resposta do Copilot").fill(
      "Claro!\n\nNOME\nPendências por pessoa\n\nPARA QUE SERVE\nTirar das anotações o que cada um ficou de fazer.\n\nPROMPT\n```\nAja como secretário de reunião.\n\n## Tarefa\nListe as pendências por pessoa, no tom {{tom: direto | cordial}}.\n\n## Material\n\"\"\"\n{{anotações}}\n\"\"\"\n```\n\nPERGUNTAS\n- Quer prazos?",
    );
    await criarCopilot.locator("[data-slot=previa-prompt-criado]").waitFor();
    await criarCopilot.locator("[data-slot=salvar-resposta]").click();
    await criarCopilot.waitFor({ state: "detached" });
    await pg.locator("[data-slot=item-prompt][data-ativo]", { hasText: "Pendências por pessoa" }).waitFor();
    await ateOsDados((x) => {
      const p = x.prompts.items.find((y) => y.titulo === "Pendências por pessoa");
      return p?.texto.includes("{{tom}}") && !p.texto.includes("{{tom:") && (p.variaveis ?? []).some((v) => v.chave === "tom" && v.opcoes?.join() === "direto,cordial");
    }, "o prompt criado devia guardar a escolha como campo, sem as opções no texto");

    // ---- baixar para compartilhar e importar: o igual fica de fora, o novo entra ----
    await editor.locator("[data-slot=menu-do-prompt]").click();
    const [dlPrompt] = await Promise.all([pg.waitForEvent("download"), pg.locator("[data-slot=baixar-prompt]").click()]);
    const arquivoPrompt = JSON.parse((await lerDownload(dlPrompt)).toString("utf8"));
    afirmar(arquivoPrompt.nexo === "nexo-prompts" && arquivoPrompt.prompts.length === 1 && arquivoPrompt.prompts[0].titulo === "Pendências por pessoa", "o arquivo baixado não tem o prompt");
    afirmar(!JSON.stringify(arquivoPrompt).includes('"id"'), "o arquivo para compartilhar não devia levar ids");
    arquivoPrompt.prompts.push({ ...arquivoPrompt.prompts[0], titulo: "Pendências do comitê", texto: `${arquivoPrompt.prompts[0].texto}\nSó do comitê.` });
    await pg.locator("[data-slot=menu-da-biblioteca]").click();
    await pg.locator("[data-slot=importar-prompts]").click();
    const importar = dialogo();
    await importar.locator("[data-slot=area-arquivo] input[type=file]").setInputFiles({ name: "prompts.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(arquivoPrompt)) });
    await importar.locator("[data-slot=lista-importacao]").waitFor();
    afirmar((await importar.locator("[data-slot=lista-importacao] li").count()) === 1, "o prompt igual ao daqui devia ficar de fora");
    await importar.locator("[data-slot=confirmar-importacao]").click();
    await importar.waitFor({ state: "detached" });
    await ateOsDados((x) => x.prompts.items.filter((p) => p.titulo.startsWith("Pendências")).length === 2, "importar devia somar só o prompt novo");

    // a busca acha o prompt e leva até ele
    await pg.goto(`${B}/busca?q=quinzenal`);
    const achado = pg.locator("[data-slot=resultado][data-tipo=prompt]");
    await achado.waitFor();
    await achado.locator("a").first().click();
    await pg.waitForURL(/\/prompts/);
    await pg.locator("[data-slot=item-prompt][data-ativo]", { hasText: "Resumo para o comitê" }).waitFor();
  });

  await etapa("3.31: desenho SVG no registro (visor, colar código, deixar como código) e linha do tempo recolhível", async () => {
    const J = { "Content-Type": "application/json" };
    const ID = "te2elinha";
    const agora = new Date().toISOString();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="90" viewBox="0 0 240 90"><title>Fluxo e2e</title><rect width="240" height="90" fill="#fff"/><rect x="10" y="25" width="90" height="40" rx="6" fill="#e0e7ff"/></svg>';
    const up = await (await pg.request.post(B + "/api/arquivos", { multipart: { arquivo: { name: "fluxo-e2e.svg", mimeType: "image/svg+xml", buffer: Buffer.from(svg) } } })).json();
    afirmar(up.arquivo && up.arquivo.endsWith(".svg"), "o SVG não subiu");
    const servido = await pg.request.get(`${B}/api/arquivos?p=${encodeURIComponent(up.arquivo)}`);
    afirmar(servido.headers()["content-type"].startsWith("image/svg+xml") && /sandbox; default-src 'none'/.test(servido.headers()["content-security-policy"]), "o SVG devia ser servido como imagem, fechado");
    const longo = Array.from({ length: 30 }, (_, i) => `- Item ${i + 1} da revisão do fluxo de exceções com o squad`).join("\n");
    const reg = (id, data, x) => ({ id, tipo: "reuniao", data, titulo: "", participantes: [], anotacoes: "", resumoIA: "", decisoes: "", impedimentos: "", proximosPassos: [], criadoEm: agora, atualizadoEm: agora, ...x });
    const nova = {
      id: ID, rev: 0, titulo: "Linha do tempo recolhível no e2e", descricao: "", categoriaId: null, status: "em_andamento", prioridade: 5, prazo: null, tags: [],
      criadaEm: agora, atualizadaEm: agora,
      registros: [
        reg("rlin1", "2026-10-01", { titulo: "Revisão grande", participantes: ["Ana", "Bruno"], anotacoes: `${longo}\n\npalavra-escondida-e2e\n\n![Fluxo e2e](arquivos/${up.arquivo})`,
          proximosPassos: [{ id: "plin1", texto: "Mandar o fluxo", feito: true }, { id: "plin2", texto: "Revisar as exceções", feito: false }] }),
        reg("rlin2", "2026-10-05", { tipo: "atividade", titulo: "Ajuste pequeno", anotacoes: "Troquei o limite." }),
        reg("rlin3", "2026-10-09", { tipo: "nota", titulo: "Mais recente", anotacoes: "O squad confirmou." }),
      ],
    };
    afirmar((await pg.request.put(`${B}/api/tarefas/${ID}`, { headers: J, data: { tarefa: nova, revEsperada: null } })).ok(), "não consegui criar a tarefa da etapa");
    await pg.goto(`${B}/tarefas/${ID}`);
    const card = (id) => pg.locator(`#reg-${id}`);
    const forma = (id) => card(id).getAttribute("data-forma");
    const ateForma = async (id, f, msg) => { for (let i = 0; i < 40 && (await forma(id)) !== f; i++) await pg.waitForTimeout(100); afirmar((await forma(id)) === f, `${msg} (está ${await forma(id)})`); };
    await card("rlin1").waitFor();
    afirmar((await pg.locator("[data-slot=timeline-exibicao]").getAttribute("data-modo")) === "completos", "o padrão devia ser os registros completos");
    afirmar((await forma("rlin1")) === "inteiro" && (await forma("rlin2")) === "inteiro", "completos: todos inteiros");

    // o desenho aparece como imagem (nunca como marcação) e abre no visor
    const desenho = card("rlin1").locator('img[alt="Fluxo e2e"]');
    await desenho.scrollIntoViewIfNeeded();
    afirmar((await desenho.getAttribute("src")).includes(".svg"), "o desenho não está no registro");
    afirmar((await card("rlin1").locator("svg rect[fill='#e0e7ff']").count()) === 0, "o SVG entrou como marcação");
    await desenho.click();
    await pg.locator("[data-slot=visor-imagem]").waitFor();
    await pg.keyboard.press("Escape");
    await pg.locator("[data-slot=visor-imagem]").waitFor({ state: "detached" });

    // compactos: uma linha por registro, com ícones; o mais recente fica aberto
    const barra = pg.locator("[data-slot=timeline-barra]");
    const painel = pg.locator("[data-slot=timeline-exibicao-painel]");
    await pg.locator("[data-slot=timeline-exibicao]").click();
    await painel.locator("[data-slot=modo-da-linha][data-modo=compactos]").click();
    await ateForma("rlin1", "linha", "compactos: o registro antigo devia virar uma linha");
    afirmar((await forma("rlin3")) === "inteiro", "o mais recente devia continuar aberto");
    afirmar((await card("rlin1").locator("[data-indicador=imagens]").count()) === 1 && (await card("rlin1").locator("[data-indicador=passos]").innerText()) === "1/2",
      "a linha devia mostrar os ícones de imagem e de passos");
    await pg.waitForTimeout(400);
    afirmar((await card("rlin1").locator("[data-slot=registro-corpo]").getAttribute("hidden")) === "until-found", "o corpo recolhido devia ficar hidden=until-found (o Ctrl F acha)");
    const alturaLinha = (await card("rlin1").boundingBox()).height;
    afirmar(alturaLinha < 56, `a linha compacta está alta demais: ${alturaLinha}`);
    // "Recolher todos" e "Abrir todos"
    await painel.locator("[data-slot=recolher-todos]").click();
    await ateForma("rlin3", "linha", "recolher todos devia recolher o mais recente também");
    await painel.locator("[data-slot=abrir-todos]").click();
    await ateForma("rlin1", "inteiro", "abrir todos devia abrir o grande");
    await painel.locator("[data-slot=recolher-todos]").click();
    await ateForma("rlin1", "linha", "recolher de novo");
    await pg.keyboard.press("Escape");
    // o Ctrl F do navegador avisa com beforematch: o card abre sozinho
    await card("rlin1").locator("[data-slot=registro-corpo]").evaluate((e) => e.dispatchEvent(new Event("beforematch")));
    await ateForma("rlin1", "inteiro", "achar o texto com o Ctrl F devia abrir o card");
    // clicar na linha abre; a seta recolhe
    await card("rlin2").locator("h3").click();
    await ateForma("rlin2", "inteiro", "clicar na linha devia abrir o card");
    await card("rlin2").locator("[data-slot=registro-alternar]").click();
    await ateForma("rlin2", "linha", "a seta devia recolher");

    // prévia: o grande é cortado na altura, com "Mostrar tudo"
    await pg.locator("[data-slot=timeline-exibicao]").click();
    await painel.locator("[data-slot=modo-da-linha][data-modo=previa]").click();
    await pg.keyboard.press("Escape");
    await ateForma("rlin1", "previa", "prévia: o grande devia ficar em prévia");
    afirmar((await card("rlin1").getAttribute("data-cortado")) !== null, "o grande devia estar cortado");
    // a altura anima (a máquina pode estar lenta): espera assentar antes de medir
    const alturaDoCorpo = async () => (await card("rlin1").locator("[data-slot=registro-corpo]").boundingBox()).height;
    let corpoH = await alturaDoCorpo();
    for (let i = 0; i < 30 && Math.abs(corpoH - 200) >= 3; i++) { await pg.waitForTimeout(100); corpoH = await alturaDoCorpo(); }
    afirmar(Math.abs(corpoH - 200) < 3, `a prévia média devia ter 200 px: ${corpoH}`);
    afirmar((await card("rlin2").getAttribute("data-cortado")) === null, "o pequeno cabe inteiro na prévia, sem corte");
    await card("rlin1").locator("[data-slot=registro-mostrar-tudo]").click();
    await ateForma("rlin1", "inteiro", "Mostrar tudo devia abrir o card");
    afirmar(Math.round((await barra.boundingBox()).height) <= 48, "a barra da linha do tempo devia caber numa linha com o botão novo");
    // a preferência fica, e outra visita começa com as escolhas do zero
    await pg.reload();
    await card("rlin1").waitFor();
    afirmar((await pg.locator("[data-slot=timeline-exibicao]").getAttribute("data-modo")) === "previa", "o jeito de mostrar devia ficar guardado");
    await ateForma("rlin1", "previa", "depois de recarregar, o grande volta à prévia");

    // colar o código de um desenho nas anotações vira imagem; o aviso deixa voltar a código, com a janela aberta
    await pg.locator("[data-slot=registrar][data-tipo=atividade]").click();
    const editor = dialogo().locator(".ProseMirror").first();
    await editor.click();
    await pg.evaluate((codigo) => {
      const dt = new DataTransfer();
      dt.setData("text/plain", codigo);
      document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    }, '<svg viewBox="0 0 100 40"><title>Colado</title><rect width="100" height="40" fill="#dcfce7"/></svg>');
    await dialogo().locator('.ProseMirror img[src*=".svg"]').waitFor({ timeout: 8000 });
    afirmar((await dialogo().locator('.ProseMirror img[alt="Colado"]').count()) === 1, "o desenho colado devia levar o título como descrição");
    await pg.locator("[data-sonner-toast] button", { hasText: "Deixar como código" }).click();
    await dialogo().locator(".ProseMirror pre").waitFor();
    afirmar((await dialogo().locator('.ProseMirror img[src*=".svg"]').count()) === 0, "deixar como código devia tirar a imagem");
    afirmar((await dialogo().count()) === 1, "clicar no aviso fechou a janela do registro");
    await pg.keyboard.press("Escape");

    // volta ao padrão para as próximas etapas
    await pg.evaluate(() => localStorage.removeItem("nexo:linhaDoTempo"));
  });

  // ---------- passo no lugar (3.34) ----------
  await etapa("3.34: passo editado no lugar (texto, responsável), passo solto, descartar e restaurar, na tarefa e em Pendências", async () => {
    const J = { "Content-Type": "application/json" };
    const ID = "te2epassos";
    const agora = new Date().toISOString();
    const d0 = new Date();
    const hoje = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, "0")}-${String(d0.getDate()).padStart(2, "0")}`;
    const nova = {
      id: ID, rev: 0, titulo: "Passos no lugar no e2e", descricao: "", categoriaId: null, status: "em_andamento", prioridade: 5, prazo: null, tags: [],
      criadaEm: agora, atualizadaEm: agora,
      registros: [{
        id: "rpl1", tipo: "reuniao", data: hoje, titulo: "Combinado com o squad", participantes: ["Bruno"], anotacoes: "", resumoIA: "", decisoes: "", impedimentos: "",
        criadoEm: agora, atualizadoEm: agora,
        proximosPassos: [{ id: "ppl1", texto: "Mandar o cronograma", feito: false, responsavel: "" }, { id: "ppl2", texto: "Pedir a janela de mudança", feito: false, responsavel: "Bruno" }],
      }],
    };
    afirmar((await pg.request.put(`${B}/api/tarefas/${ID}`, { headers: J, data: { tarefa: nova, revEsperada: null } })).ok(), "não consegui criar a tarefa da etapa");
    const aTarefa = async () => (await dados()).tarefas.find((t) => t.id === ID);
    const oPasso = async (id) => (await aTarefa()).registros.flatMap((r) => r.proximosPassos).find((p) => p.id === id);
    await pg.goto(`${B}/tarefas/${ID}`);
    const lateral = pg.locator("[data-slot=tarefa-lateral]");
    const linha = (id) => lateral.locator(`[data-slot=passo-da-tarefa][data-passo=${id}]`);

    // o texto: um clique edita, Enter guarda; Esc desiste sem gravar
    await linha("ppl1").locator("[data-slot=texto-do-passo]").click();
    const campo = linha("ppl1").locator("[data-slot=campo-do-passo]");
    await campo.fill("Mandar o cronograma revisado para o squad");
    await campo.press("Enter");
    await ateOsDados((x) => x.tarefas.find((t) => t.id === ID).registros[0].proximosPassos[0].texto === "Mandar o cronograma revisado para o squad", "o texto do passo não foi gravado");
    afirmar((await oPasso("ppl1")).id === "ppl1" && !(await oPasso("ppl1")).feito, "editar não pode trocar o passo por outro");
    await linha("ppl1").locator("[data-slot=texto-do-passo]").click();
    await campo.fill("Isto não é para ficar");
    await campo.press("Escape");
    await linha("ppl1").locator("[data-slot=texto-do-passo]", { hasText: "Mandar o cronograma revisado para o squad" }).waitFor();
    afirmar((await oPasso("ppl1")).texto === "Mandar o cronograma revisado para o squad", "Esc gravou o texto que foi abandonado");
    // texto hostil é só texto
    await linha("ppl2").locator("[data-slot=menu-do-passo]").click();
    await pg.locator("[data-slot=editar-passo]").click();
    await linha("ppl2").locator("[data-slot=campo-do-passo]").fill("Pedir a janela <img src=x onerror=window.__xss34=1>");
    await linha("ppl2").locator("[data-slot=campo-do-passo]").press("Enter");
    await ateOsDados((x) => x.tarefas.find((t) => t.id === ID).registros[0].proximosPassos[1].texto.includes("<img"), "o texto com marcação não foi gravado como texto");
    afirmar(!(await pg.evaluate(() => window.__xss34)), "o texto do passo não pode virar HTML");
    afirmar((await lateral.locator("[data-slot=passo-da-tarefa] img").count()) === 0, "o texto do passo não pode desenhar imagem");

    // o responsável: escolhe da lista, digita um nome novo, e tira
    await linha("ppl1").locator("[data-slot=responsavel-do-passo]").click();
    await pg.getByRole("option", { name: "Bruno", exact: true }).click();
    await ateOsDados((x) => x.tarefas.find((t) => t.id === ID).registros[0].proximosPassos[0].responsavel === "Bruno", "o responsável não foi gravado");
    await linha("ppl1").locator("[data-slot=responsavel-do-passo]").click();
    await pg.getByPlaceholder("Buscar ou digitar um nome...").fill("Carla Dias");
    await pg.getByRole("option", { name: /Carla Dias/ }).click();
    await ateOsDados((x) => x.tarefas.find((t) => t.id === ID).registros[0].proximosPassos[0].responsavel === "Carla Dias", "o nome digitado não virou o responsável");
    await linha("ppl1").locator("[data-slot=responsavel-do-passo]").click();
    await pg.getByRole("option", { name: /Sem responsável/ }).click();
    await ateOsDados((x) => !x.tarefas.find((t) => t.id === ID).registros[0].proximosPassos[0].responsavel, "não deu para tirar o responsável");

    // passo solto: nasce numa nota do dia, sem registro por trás; o repetido é avisado em vez de criado
    const novo = lateral.locator("[data-slot=campo-novo-passo]");
    await novo.fill("Avisar o gestor da data");
    await novo.press("Enter");
    await ateOsDados((x) => x.tarefas.find((t) => t.id === ID).registros.some((r) => r.tipo === "nota" && r.titulo.startsWith("Passos anotados em") && r.proximosPassos.some((p) => p.texto === "Avisar o gestor da data" && !p.feito)), "o passo solto não foi criado");
    afirmar((await novo.inputValue()) === "", "o campo do novo passo tinha que esvaziar");
    await novo.fill("avisar o gestor da data.");
    await novo.press("Enter");
    await pg.locator("[data-sonner-toast]", { hasText: "já está em aberto" }).waitFor();
    afirmar((await aTarefa()).registros.flatMap((r) => r.proximosPassos).filter((p) => /avisar o gestor/i.test(p.texto)).length === 1, "o passo repetido foi criado sem perguntar");
    await novo.fill("");

    // descartar: sai das pendências, fica guardado no registro e não vira "feito"; o aviso desfaz
    await linha("ppl2").locator("[data-slot=menu-do-passo]").click();
    await pg.locator("[data-slot=descartar-passo]").click();
    await ateOsDados((x) => { const r = x.tarefas.find((t) => t.id === ID).registros[0]; return !r.proximosPassos.some((p) => p.id === "ppl2") && (r.passosDescartados || []).some((p) => p.id === "ppl2" && !p.feito && p.descartadoEm); }, "o passo descartado não ficou guardado");
    await linha("ppl2").waitFor({ state: "detached" });
    await pg.locator("[data-sonner-toast]", { hasText: "Passo descartado" }).getByRole("button", { name: "Desfazer" }).click();
    await ateOsDados((x) => { const r = x.tarefas.find((t) => t.id === ID).registros[0]; return r.proximosPassos.some((p) => p.id === "ppl2" && !p.feito) && !(r.passosDescartados || []).length; }, "o desfazer não devolveu o passo");
    await linha("ppl2").waitFor();
    // de novo, e agora restaura pela linha do tempo
    await linha("ppl2").locator("[data-slot=menu-do-passo]").click();
    await pg.locator("[data-slot=descartar-passo]").click();
    await linha("ppl2").waitFor({ state: "detached" });
    const guardados = pg.locator("[data-slot=timeline] [data-slot=registro-descartados]");
    await guardados.getByRole("button", { name: /1 passo descartado/ }).click();
    await guardados.locator("[data-slot=passo-descartado]", { hasText: "Pedir a janela" }).waitFor();
    afirmar((await guardados.locator("img").count()) === 0, "o passo guardado não pode desenhar imagem");
    // descartado não é pendência: a tela de Pendências não o mostra
    const resposta = await (await pg.request.get(`${B}/api/dados`)).json();
    afirmar(!JSON.stringify(resposta.tarefas.find((t) => t.id === ID).registros.map((r) => r.proximosPassos)).includes("ppl2"), "descartado continuou entre os passos");
    await guardados.locator("[data-slot=restaurar-passo]").click();
    await ateOsDados((x) => x.tarefas.find((t) => t.id === ID).registros[0].proximosPassos.some((p) => p.id === "ppl2" && !p.feito), "restaurar não devolveu o passo");
    await linha("ppl2").waitFor();

    // em Pendências: a mesma edição na linha, e "Adicionar passo" no pé do grupo da tarefa
    await pg.goto(`${B}/pendencias`);
    const pend = pg.locator("[data-slot=pendencia][data-passo=ppl1]");
    await pend.locator("[data-slot=texto-do-passo]").click();
    await pend.locator("[data-slot=campo-do-passo]").fill("Mandar o cronograma final");
    await pend.locator("[data-slot=campo-do-passo]").press("Enter");
    await ateOsDados((x) => x.tarefas.find((t) => t.id === ID).registros[0].proximosPassos[0].texto === "Mandar o cronograma final", "a edição em Pendências não foi gravada");
    await pend.locator("[data-slot=responsavel-do-passo]").click();
    await pg.getByRole("option", { name: "Bruno", exact: true }).click();
    await ateOsDados((x) => x.tarefas.find((t) => t.id === ID).registros[0].proximosPassos[0].responsavel === "Bruno", "o responsável não foi gravado em Pendências");
    const grupo = pg.locator("[data-slot=grupo-pendencias]", { hasText: "Passos no lugar no e2e" });
    await grupo.locator("[data-slot=abrir-novo-passo]").click();
    await grupo.locator("[data-slot=campo-novo-passo]").fill("Confirmar a sala");
    await grupo.locator("[data-slot=campo-novo-passo]").press("Enter");
    await ateOsDados((x) => x.tarefas.find((t) => t.id === ID).registros.some((r) => r.proximosPassos.some((p) => p.texto === "Confirmar a sala")), "o passo novo de Pendências não foi criado");
    await pg.locator("[data-slot=pendencia]", { hasText: "Confirmar a sala" }).waitFor();
    // descartar pela linha de Pendências
    await pend.locator("[data-slot=menu-do-passo]").click();
    await pg.locator("[data-slot=descartar-passo]").click();
    await pend.waitFor({ state: "detached" });
    await ateOsDados((x) => (x.tarefas.find((t) => t.id === ID).registros[0].passosDescartados || []).some((p) => p.id === "ppl1"), "descartar em Pendências não guardou o passo");
  });

  await etapa("3.35: assistentes do Copilot (limpar pendências, destravar, quebrar a tarefa e planejar a semana)", async () => {
    const J = { "Content-Type": "application/json" };
    const agora = new Date().toISOString();
    const d0 = new Date();
    const hoje = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, "0")}-${String(d0.getDate()).padStart(2, "0")}`;
    const criar = async (t) => afirmar((await pg.request.put(`${B}/api/tarefas/${t.id}`, { headers: J, data: { tarefa: { rev: 0, descricao: "", categoriaId: null, tags: [], criadaEm: agora, atualizadaEm: agora, ...t }, revEsperada: null } })).ok(), `não consegui criar ${t.id}`);
    const registro = (id, titulo, passos, extra = {}) => ({ id, tipo: "reuniao", data: hoje, titulo, participantes: ["Bruno"], anotacoes: "", resumoIA: "", decisoes: "", impedimentos: "", criadoEm: agora, atualizadoEm: agora, proximosPassos: passos, ...extra });
    const passo = (id, texto, responsavel = "") => ({ id, texto, feito: false, responsavel });
    const aTarefa = async (id) => (await dados()).tarefas.find((t) => t.id === id);
    // a janela inteira (com o rodapé, que fica fora do corpo), achada pelo corpo dela
    const janela = (slot) => pg.locator("[role=dialog]", { has: pg.locator(`[data-slot=${slot}]`) });
    // o prompt é lido da prévia ("Ver"), que mostra o texto inteiro mesmo quando ele vai em partes
    const oPrompt = async (slot) => {
      const j = janela(slot);
      await j.getByRole("button", { name: "Ver", exact: true }).click();
      const texto = await j.locator("[data-slot=previa-prompt]").innerText();
      await j.getByRole("button", { name: "Esconder", exact: true }).click();
      return texto;
    };
    const aRef = (prompt) => (/"ref": "([^"]+)"/.exec(prompt) || [])[1];
    const colar = async (slot, obj) => janela(slot).locator("[data-slot=resposta-do-assistente]").fill(typeof obj === "string" ? obj : "Claro! Aqui está:\n```json\n" + JSON.stringify(obj, null, 2) + "\n```");
    const previa = (slot) => janela(slot).locator("[data-slot=previa-do-assistente]");

    // ---------- limpar pendências ----------
    const L = "te2elimpar";
    await criar({
      id: L, titulo: "Limpeza no e2e", status: "em_andamento", prioridade: 6, prazo: null,
      registros: [
        registro("rlp1", "Kickoff", [passo("plp1", "Pedir acesso ao ambiente de testes", "Bruno"), passo("plp2", "Solicitar o acesso ao ambiente", "Bruno"), passo("plp3", "ver isso"), passo("plp4", "Enviar o cronograma"), passo("plp5", "Montar a planilha antiga")]),
      ],
    });
    await pg.goto(`${B}/tarefas/${L}`);
    await pg.locator("[data-slot=tarefa-lateral] [data-slot=limpar-com-copilot]").click();
    await previa("limpar-pendencias").and(pg.locator("[data-estado=vazia]")).waitFor();
    afirmar(await janela("limpar-pendencias").locator("[data-slot=aplicar-limpeza]").isDisabled(), "aplicar tinha que estar desligado sem resposta");
    const pl = await oPrompt("limpar-pendencias");
    afirmar(pl.includes("[P1] Pedir acesso ao ambiente de testes") && pl.includes("[P5] Montar a planilha antiga") && pl.includes('"nexo": "limpeza"') && aRef(pl), "o prompt da limpeza não levou os passos com código e a conferência");
    // o próprio prompt colado de volta e uma resposta de outra lista são recusados
    await colar("limpar-pendencias", pl);
    await janela("limpar-pendencias").locator("[data-slot=erro-leitura]").waitFor();
    await colar("limpar-pendencias", { nexo: "limpeza", ref: "outra", juntar: [], reescrever: [{ passo: "P3", texto: "x" }], descartar: [], ja_feitos: [] });
    await janela("limpar-pendencias").locator("[data-slot=erro-leitura]", { hasText: "outra lista" }).waitFor();
    await colar("limpar-pendencias", {
      nexo: "limpeza", ref: aRef(pl),
      juntar: [{ passos: ["P1", "P2"], fica: "P1", motivo: "É o mesmo pedido <img src=x onerror=window.__xss35=1>" }],
      reescrever: [{ passo: "[P3]", texto: "Conferir o relatório do scan com o squad", motivo: "Não dizia o quê." }, { passo: "P99", texto: "passo que não existe" }],
      ja_feitos: [{ passo: "P4", motivo: "O registro seguinte diz que foi enviado." }],
      descartar: [{ passo: "P5", motivo: "A planilha foi trocada pelo painel." }],
      observacoes: "Dois passos estão sem responsável.",
    });
    await previa("limpar-pendencias").and(pg.locator("[data-estado=ok]")).waitFor();
    const prop = (tipo) => janela("limpar-pendencias").locator(`[data-slot=proposta][data-tipo=${tipo}]`);
    afirmar((await janela("limpar-pendencias").locator("[data-slot=proposta]").count()) === 4, "eram 4 propostas na prévia da limpeza");
    afirmar((await prop("juntar").getAttribute("data-marcado")) && (await prop("reescrever").getAttribute("data-marcado")), "juntar e reescrever vêm marcados");
    afirmar(!(await prop("feito").getAttribute("data-marcado")) && !(await prop("descartar").getAttribute("data-marcado")), "concluir e descartar não podem vir marcados");
    afirmar(!(await pg.evaluate(() => window.__xss35)) && (await janela("limpar-pendencias").locator("img").count()) === 0, "o motivo do Copilot não pode virar HTML");
    await janela("limpar-pendencias").locator("[data-slot=avisos-leitura]").waitFor();
    // o texto novo se ajusta antes de aplicar; "já feito" é marcado à mão; "descartar" fica de fora
    await prop("reescrever").locator("[data-slot=texto-novo-do-passo]").fill("Conferir o relatório do scan com o squad de Pagamentos");
    await prop("feito").getByRole("checkbox").click();
    await janela("limpar-pendencias").locator("[data-slot=aplicar-limpeza]", { hasText: "Aplicar 3 mudanças" }).click();
    await pg.locator("[data-sonner-toast]", { hasText: "Pendências limpas" }).waitFor();
    await janela("limpar-pendencias").waitFor({ state: "detached" });
    let t = await aTarefa(L);
    let r = t.registros.find((x) => x.id === "rlp1");
    afirmar(!r.proximosPassos.some((p) => p.id === "plp2") && (r.passosJuntados || []).some((p) => p.id === "plp2"), "o passo repetido tinha que sair para passosJuntados");
    afirmar(r.proximosPassos.find((p) => p.id === "plp3").texto === "Conferir o relatório do scan com o squad de Pagamentos", "o passo não foi reescrito com o texto ajustado");
    afirmar(r.proximosPassos.find((p) => p.id === "plp4").feito, "o passo marcado como já feito não foi concluído");
    afirmar(r.proximosPassos.some((p) => p.id === "plp5" && !p.feito) && !(r.passosDescartados || []).length, "a proposta desmarcada não pode ser aplicada");
    // desfazer devolve a tarefa inteira
    await pg.locator("[data-sonner-toast]", { hasText: "Pendências limpas" }).getByRole("button", { name: "Desfazer" }).click();
    await ateOsDados((x) => {
      const rr = x.tarefas.find((y) => y.id === L).registros.find((y) => y.id === "rlp1");
      return rr.proximosPassos.length === 5 && rr.proximosPassos.every((p) => !p.feito) && rr.proximosPassos.find((p) => p.id === "plp3").texto === "ver isso";
    }, "desfazer a limpeza não devolveu os passos");

    // ---------- destravar ----------
    const D = "te2edestravar";
    await criar({
      id: D, titulo: "Destravar no e2e", status: "bloqueada", prioridade: 7, prazo: null,
      checklist: [{ id: "ckd1", texto: "Listar os servidores", feito: false }],
      registros: [registro("rds1", "Pedido de janela", [passo("pds1", "Aprovar a janela de manutenção", "Bruno")])],
    });
    await pg.goto(`${B}/tarefas/${D}`);
    await pg.locator("[data-slot=copilot-tarefa]").click();
    await pg.locator("[data-acao=destravar]").click();
    const jd = janela("destravar");
    await jd.locator("[data-slot=motivos-de-travar] button", { hasText: "Dependo de alguém que não responde" }).click();
    afirmar((await jd.locator("[data-slot=onde-travou]").inputValue()).includes("Dependo de alguém"), "o atalho não preencheu onde travou");
    await jd.locator("[data-slot=ja-tentei]").fill("Mandei duas mensagens no canal.");
    const pd = await oPrompt("destravar");
    afirmar(pd.includes("Dependo de alguém que não responde.") && pd.includes("Mandei duas mensagens no canal.") && pd.includes("Aprovar a janela de manutenção") && pd.includes('"nexo": "destravar"'), "o prompt do destravar não levou o que foi escrito e os passos");
    // o que foi escrito sobrevive a um F5: fecha, recarrega e reabre
    await pg.reload();
    await pg.locator("[data-slot=tarefa-lateral] [data-slot=checklist-com-copilot]").click();
    afirmar((await janela("destravar").locator("[data-slot=ja-tentei]").inputValue()) === "Mandei duas mensagens no canal.", "o rascunho do destravar não voltou depois do F5");
    await colar("destravar", {
      nexo: "destravar",
      diagnostico: "Falta um dono para a aprovação.",
      etapas: [{ texto: "Listar os servidores.", detalhe: "Já estava no checklist." }, { texto: "Escrever o pedido em 5 linhas", detalhe: "O que muda e quando." }, { texto: "Propor duas datas", detalhe: "" }],
      depende_de_alguem: [{ texto: "Aprovar a janela de manutenção", responsavel: "Bruno", prazo: null }, { texto: "Confirmar o congelamento de mudanças", responsavel: "Carla Dias", prazo: "2031-02-30" }],
      perguntas: [{ pergunta: "Quem aprova quando o dono está fora?", para_quem: "Carla Dias" }, { pergunta: "Existe congelamento no fim do mês?", para_quem: "" }],
      se_nao_der: "Levar para a reunião semanal.",
    });
    await previa("destravar").and(pg.locator("[data-estado=ok]")).waitFor();
    afirmar((await jd.locator("[data-slot=etapa]").count()) === 3 && (await jd.locator("[data-slot=etapa]", { hasText: "Já está no checklist" }).count()) === 1, "a etapa que já está no checklist tinha que aparecer avisada");
    afirmar((await jd.locator("[data-slot=pedido]", { hasText: "Já é um passo em aberto" }).count()) === 1, "o pedido que já é passo tinha que aparecer avisado");
    await jd.locator("[data-slot=etapa]", { hasText: "Propor duas datas" }).getByRole("checkbox").click();
    await jd.locator("[data-slot=aplicar-destravar]").click();
    await pg.locator("[data-sonner-toast]", { hasText: "Caminho guardado na tarefa" }).waitFor();
    await ateOsDados((x) => x.tarefas.find((y) => y.id === D).registros.some((y) => y.titulo.startsWith("Destravar:")), "o registro do destravar não foi criado");
    t = await aTarefa(D);
    afirmar(t.checklist.length === 2 && t.checklist[1].texto === "Escrever o pedido em 5 linhas", "só a etapa nova e marcada entra no checklist");
    r = t.registros.find((x) => x.titulo.startsWith("Destravar:"));
    afirmar(r.tipo === "nota" && r.resumoIA === "Falta um dono para a aprovação." && r.anotacoes.includes("Mandei duas mensagens") && r.anotacoes.includes("Propor duas datas") && r.anotacoes.includes("Levar para a reunião semanal"), "o registro tinha que guardar o caminho inteiro e o que foi escrito");
    afirmar(r.proximosPassos.length === 1 && r.proximosPassos[0].texto === "Confirmar o congelamento de mudanças" && r.proximosPassos[0].responsavel === "Carla Dias" && !r.proximosPassos[0].prazo, "só o pedido novo vira passo, e a data impossível não entra");
    const assuntos = (await dados()).assuntos.items.filter((a) => a.tarefaId === D);
    afirmar(assuntos.length === 1 && assuntos[0].pessoa === "Carla Dias" && assuntos[0].texto.startsWith("Quem aprova"), "a pergunta com destinatário tinha que virar assunto para falar");
    afirmar(!(await pg.evaluate((id) => localStorage.getItem("nexo:destravar:" + id), D)), "o rascunho do destravar tinha que sumir ao aplicar");
    await pg.locator("[data-slot=item-do-checklist]", { hasText: "Escrever o pedido em 5 linhas" }).waitFor();

    // ---------- quebrar em tarefas menores ----------
    const Q = "te2equebrar";
    await criar({
      id: Q, titulo: "Quebrar no e2e", status: "em_andamento", prioridade: 8, prazo: null, tags: ["onboarding"],
      registros: [registro("rqb1", "Kickoff", [passo("pqb1", "Liberar os acessos", "Bruno"), passo("pqb2", "Ligar o repositório piloto"), passo("pqb3", "Reportar para a gestão")])],
    });
    await pg.goto(`${B}/tarefas/${Q}`);
    await pg.locator("[data-slot=copilot-tarefa]").click();
    await pg.locator("[data-acao=quebrar]").click();
    const pq = await oPrompt("quebrar-tarefa");
    afirmar(pq.includes("[P1]") && pq.includes("Liberar os acessos") && pq.includes('"nexo": "quebrar"') && aRef(pq), "o prompt de quebrar não levou os passos com código");
    await colar("quebrar-tarefa", { nexo: "quebrar", ref: aRef(pq), tarefas: [{ ref: "N1", titulo: "Só uma", passos: [], como_fazer: [] }] });
    await janela("quebrar-tarefa").locator("[data-slot=erro-leitura]").waitFor();
    await colar("quebrar-tarefa", {
      nexo: "quebrar", ref: aRef(pq), por_que: "São três ritmos diferentes.",
      tarefas: [
        { ref: "N1", titulo: "Acessos do squad no e2e", descricao: "Tudo o que depende de acesso.", prioridade: 9, prazo: null, depende_de: [], passos: ["P1"], como_fazer: ["Conferir a lista", "Abrir o pedido"] },
        { ref: "N2", titulo: "Repositórios do squad no e2e", descricao: "", prioridade: 99, prazo: "2031-02-30", depende_de: ["N1", "N3"], passos: ["P2", "P1"], como_fazer: ["Escolher o piloto"] },
        { ref: "N3", titulo: "Treino do squad no e2e", descricao: "", prioridade: 5, prazo: null, depende_de: ["N2"], passos: [], como_fazer: [] },
      ],
      fica_na_original: "O reporte para a gestão.",
    });
    await previa("quebrar-tarefa").and(pg.locator("[data-estado=ok]")).waitFor();
    const jq = janela("quebrar-tarefa");
    afirmar((await jq.locator("[data-slot=parte]").count()) === 3, "eram 3 partes na prévia");
    await jq.getByRole("checkbox", { name: "Criar a tarefa: Treino do squad no e2e" }).click();
    await jq.locator("[data-slot=aplicar-quebra]", { hasText: "Criar 2 tarefas" }).click();
    await pg.locator("[data-sonner-toast]", { hasText: "2 tarefas criadas" }).waitFor();
    const todas = (await dados()).tarefas;
    const n1 = todas.find((x) => x.titulo === "Acessos do squad no e2e");
    const n2 = todas.find((x) => x.titulo === "Repositórios do squad no e2e");
    afirmar(n1 && n2 && !todas.some((x) => x.titulo === "Treino do squad no e2e"), "só as partes marcadas viram tarefa");
    afirmar(n1.status === "a_fazer" && n1.prioridade === 9 && n1.tags.includes("onboarding") && n1.checklist.length === 2, "a tarefa nova tinha que nascer com prioridade, tags e checklist");
    afirmar(n2.prioridade === 8 && !n2.prazo && n2.dependeDe.length === 1 && n2.dependeDe[0] === n1.id, "prioridade torta vira a da original, data impossível não entra e a dependência é só da parte que existe");
    afirmar(n1.registros.some((x) => x.proximosPassos.some((p) => p.texto === "Liberar os acessos" && p.responsavel === "Bruno" && !p.feito)), "o passo movido tinha que estar em aberto na tarefa nova, com o dono");
    afirmar(n2.registros.flatMap((x) => x.proximosPassos).length === 1, "um passo atribuído a duas partes fica só na primeira");
    t = await aTarefa(Q);
    r = t.registros.find((x) => x.id === "rqb1");
    afirmar(r.proximosPassos.length === 1 && r.proximosPassos[0].id === "pqb3", "os passos movidos tinham que sair das pendências da original");
    afirmar((r.passosDescartados || []).length === 2 && r.passosDescartados.every((p) => p.movidoPara && [n1.id, n2.id].includes(p.movidoPara.tarefaId)), "o passo movido fica guardado no registro com o endereço novo");
    afirmar(t.dependeDe.includes(n1.id) && t.dependeDe.includes(n2.id), "a original tinha que passar a esperar as menores");
    afirmar(t.registros.some((x) => x.titulo === "Quebrada em 2 tarefas menores" && x.anotacoes.includes(`nexo:tarefa/${n1.id}`)), "faltou o registro da quebra com os links");
    // na linha do tempo, o passo movido leva à tarefa nova em vez de oferecer restaurar
    const movidos = pg.locator("[data-slot=registro-descartados]", { hasText: "2 passos foram para outra tarefa" });
    await movidos.locator("button").first().click();
    afirmar((await movidos.locator("[data-slot=passo-movido]").count()) === 2 && (await movidos.locator("[data-slot=restaurar-passo]").count()) === 0, "o passo movido não pode oferecer restaurar enquanto a outra tarefa existe");
    await movidos.locator("[data-slot=ir-para-o-passo]", { hasText: "Acessos do squad no e2e" }).first().click();
    await pg.waitForURL((u) => u.pathname === `/tarefas/${n1.id}`);
    await pg.locator("[data-slot=passo-da-tarefa]", { hasText: "Liberar os acessos" }).first().waitFor();

    // ---------- planejar a semana ----------
    await pg.goto(B + "/");
    await pg.locator("[data-bloco=semana]").click();
    await pg.locator("[data-slot=planejar-semana-botao]").click();
    const js = janela("planejar-semana");
    // a semana que vem tem sempre os cinco dias de trabalho pela frente
    await js.getByRole("radio", { name: "Semana que vem" }).click();
    const ps = await oPrompt("planejar-semana");
    afirmar(ps.includes('"nexo": "semana"') && ps.includes("Limpeza no e2e") && aRef(ps), "o prompt da semana não levou as tarefas abertas");
    const diasDoPlano = [...ps.split("=== DIAS A PLANEJAR ===")[1].split("===")[0].matchAll(/^(\d{4}-\d{2}-\d{2}) /gm)].map((m) => m[1]);
    afirmar(diasDoPlano.length === 5, "a semana que vem tinha que oferecer cinco dias de trabalho, vieram " + diasDoPlano.length);
    const apelido = (titulo) => new RegExp(`\\[(T\\d+)\\] ${titulo}`).exec(ps)[1];
    const [tA, tB, tC] = [apelido("Limpeza no e2e"), apelido("Destravar no e2e"), apelido("Quebrar no e2e")];
    await colar("planejar-semana", {
      nexo: "semana", ref: aRef(ps), resumo: "Começo pela limpeza.",
      dias: [
        { data: diasDoPlano[0], foco: [{ tarefa: tA, o_que_fazer: "Fechar os passos repetidos", por_que: "É rápido." }, { tarefa: "T999", o_que_fazer: "não existe" }] },
        { data: diasDoPlano[1], foco: [{ tarefa: tB, o_que_fazer: "Cobrar a aprovação", por_que: "Está bloqueada." }, { tarefa: tA, o_que_fazer: "repetida" }] },
        { data: "2020-01-01", foco: [{ tarefa: tC, o_que_fazer: "dia que não foi oferecido" }] },
      ],
      fica_para_depois: [{ tarefa: tC, motivo: "Depende das menores." }],
      riscos: ["A aprovação não tem data."],
    });
    await previa("planejar-semana").and(pg.locator("[data-estado=ok]")).waitFor();
    afirmar((await js.locator("[data-slot=foco-planejado]").count()) === 2, "só os dois focos válidos entram na prévia");
    afirmar((await js.locator("[data-slot=avisos-leitura] li").count()) >= 2, "a tarefa que não existe, a repetida e o dia de fora tinham que virar aviso");
    // troca o dia de uma tarefa antes de aplicar
    await js.locator("[data-slot=foco-planejado]", { hasText: "Destravar no e2e" }).getByRole("combobox").click();
    await pg.getByRole("option").nth(2).click();
    await js.locator(`[data-slot=foco-planejado][data-data="${diasDoPlano[2]}"]`, { hasText: "Destravar no e2e" }).waitFor();
    await js.locator("[data-slot=aplicar-semana]", { hasText: "Aplicar o foco de 2 tarefas" }).click();
    await pg.locator("[data-sonner-toast]", { hasText: "Semana planejada" }).waitFor();
    await ateOsDados((x) => x.tarefas.find((y) => y.id === L).focoEm === diasDoPlano[0] && x.tarefas.find((y) => y.id === D).focoEm === diasDoPlano[2], "o foco não foi gravado no dia de cada tarefa");
    afirmar(!(await aTarefa(Q)).focoEm, "a tarefa que ficou para depois não pode ganhar foco");
    const plano = await pg.evaluate(() => JSON.parse(localStorage.getItem("nexo:planoDaSemana")));
    afirmar(plano && plano.v === 1 && plano.itens.length === 2 && plano.itens.some((i) => i.oQue === "Cobrar a aprovação"), "o plano não foi guardado no navegador");
    // o plano guardado abre da tela Hoje, e copia em texto
    await pg.locator("[data-slot=ver-plano]").click();
    await pg.locator("[data-slot=plano-da-semana] [data-slot=plano-item]", { hasText: "Fechar os passos repetidos" }).waitFor();
    afirmar((await pg.locator("[data-slot=plano-da-semana] [data-slot=plano-dia]").count()) === 5, "o plano tinha que mostrar os cinco dias");
    await dialogo().locator("[data-slot=copiar-plano]").click();
    const textoDoPlano = await pg.evaluate(() => navigator.clipboard.readText());
    afirmar(textoDoPlano.startsWith("Plano de ") && textoDoPlano.includes("Limpeza no e2e: Fechar os passos repetidos") && textoDoPlano.includes("Riscos da semana"), "o plano copiado não veio em texto");
    await pg.keyboard.press("Escape");
    // plano torto no navegador é ignorado (entrada não confiável)
    await pg.evaluate(() => localStorage.setItem("nexo:planoDaSemana", JSON.stringify({ v: 1, dias: ["<script>"], itens: [{ tarefaId: "../x", data: "ontem" }] })));
    await pg.reload();
    await pg.locator("[data-slot=planejar-semana-botao]").waitFor();
    afirmar((await pg.locator("[data-slot=ver-plano]").count()) === 0, "um plano torto no navegador não pode aparecer");
    await pg.evaluate(() => localStorage.removeItem("nexo:planoDaSemana"));
    // a paleta abre o assistente de qualquer tela
    await pg.keyboard.press("Control+k");
    await pg.keyboard.type("limpar pendências");
    await pg.locator("[data-paleta-item='copilot:limpar']").click();
    await janela("limpar-pendencias").waitFor();
    await pg.keyboard.press("Escape");
    await janela("limpar-pendencias").waitFor({ state: "detached" });
  });

  await etapa("3.36: Assistente (o que mudou, nada mudou, um prompt só, prévia com atualizações e plano, plano de hoje)", async () => {
    const J = { "Content-Type": "application/json" };
    const agora = new Date().toISOString();
    const dia = (delta) => { const d = new Date(); d.setDate(d.getDate() + delta); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
    const hoje = dia(0);
    const antigo = new Date(Date.now() - 20 * 864e5).toISOString();
    const criar = async (t) => afirmar((await pg.request.put(`${B}/api/tarefas/${t.id}`, { headers: J, data: { tarefa: { rev: 0, descricao: "", categoriaId: null, tags: [], criadaEm: antigo, atualizadaEm: antigo, ...t }, revEsperada: null } })).ok(), `não consegui criar ${t.id}`);
    const registro = (id, titulo, passos) => ({ id, tipo: "atividade", data: dia(-20), titulo, participantes: [], anotacoes: "", resumoIA: "", decisoes: "", impedimentos: "", criadoEm: antigo, atualizadoEm: antigo, proximosPassos: passos });
    const aTarefa = async (id) => (await dados()).tarefas.find((t) => t.id === id);
    const [A, Bt, C] = ["te2ediaa", "te2ediab", "te2ediac"];
    await criar({ id: A, titulo: "Dia no e2e A", status: "em_andamento", prioridade: 9, prazo: dia(-1), registros: [registro("rda1", "Começo", [{ id: "pda1", texto: "Enviar o relatório do e2e", feito: false, responsavel: "" }])] });
    await criar({ id: Bt, titulo: "Dia no e2e B", status: "a_fazer", prioridade: 5, prazo: null, registros: [], criadaEm: agora, atualizadaEm: agora });
    await criar({ id: C, titulo: "Dia no e2e C", status: "em_andamento", prioridade: 8, prazo: dia(-2), registros: [registro("rdc1", "Começo", [])] });

    // a tela está no menu e o atalho G B leva até ela
    // (desde a 4.5, o "Começar o dia" de uma etapa anterior já deixou um plano guardado: aqui o dia ainda não começou)
    await esvaziarAssistente();
    await pg.goto(B + "/tarefas");
    await pg.locator("[data-slot=pagina]").first().waitFor();
    await pg.evaluate(() => { localStorage.removeItem("nexo:planoDoDia"); localStorage.removeItem("nexo:assistente-dia"); localStorage.removeItem("nexo:fechamentoDoDia"); });
    await pg.evaluate(() => document.activeElement?.blur());
    await pg.keyboard.press("g");
    await pg.keyboard.press("b");
    await pg.waitForURL("**/assistente");
    const tela = pg.locator("[data-slot=assistente][data-modo=comecar]");
    await tela.waitFor();
    await pg.locator("[data-slot=lateral] a[href='/assistente']").waitFor();
    if (await tela.locator("[data-acao=mostrar-mais]").count()) await tela.locator("[data-acao=mostrar-mais]").click();
    const item = (id) => tela.locator(`[data-slot=conferir-item][data-tarefa=${id}]`);
    await item(A).waitFor();
    afirmar((await item(A).innerText()).includes("Prazo venceu"), "a tarefa com prazo vencido não disse por que o app perguntou");
    afirmar((await item(Bt).count()) === 0, "tarefa em dia não entra na lista do que conferir");

    // "Nada mudou": conferida hoje, sem registro novo, e sai da lista
    const registrosDeC = (await aTarefa(C)).registros.length;
    await item(C).locator("[data-acao=nada-mudou]").click();
    await ateOsDados((x) => x.tarefas.find((t) => t.id === C).conferidaEm === hoje, "o Nada mudou não gravou o dia da conferência");
    await item(C).waitFor({ state: "detached" });
    afirmar((await aTarefa(C)).registros.length === registrosDeC, "conferir não pode criar registro");

    // o que é escrito fica guardado: F5 não perde
    await item(A).locator("[data-slot=conferir-texto]").fill("Mandei o relatório ontem. Agora espero o aceite do Bruno.");
    await pg.waitForFunction(() => (localStorage.getItem("nexo:assistente-dia") || "").includes("Mandei o relatório"));
    await pg.reload();
    await tela.waitFor();
    if (await tela.locator("[data-acao=mostrar-mais]").count()) await tela.locator("[data-acao=mostrar-mais]").click();
    afirmar((await item(A).locator("[data-slot=conferir-texto]").inputValue()).includes("Mandei o relatório"), "o texto escrito sumiu com o F5");

    // contar sobre uma tarefa que o app não perguntou, e as outras coisas
    await tela.getByRole("combobox", { name: "Contar sobre outra tarefa" }).click();
    await pg.keyboard.type("Dia no e2e B");
    await pg.getByRole("option", { name: /Dia no e2e B/ }).click();
    await item(Bt).locator("[data-slot=conferir-texto]").fill("Comecei o rascunho.");
    await tela.locator("[data-slot=outras-coisas]").fill("Pediram um resumo até sexta.");
    await tela.locator("[data-acao=ir-ao-copilot]").click();
    await tela.locator("[data-etapa='2'][data-estado=atual]").waitFor();
    afirmar((await tela.locator("[data-etapa='1'] [data-slot=resumo-da-etapa]").innerText()).includes("2 tarefas com novidade"), "o resumo da etapa 1 não contou as duas tarefas");

    // o prompt: um só, com o que foi contado, os passos com código e a conferência
    await tela.getByRole("button", { name: "Ver", exact: true }).click();
    const prompt = await tela.locator("[data-slot=previa-prompt]").innerText();
    await tela.getByRole("button", { name: "Esconder", exact: true }).click();
    const ref = (/"ref": "([^"]+)"/.exec(prompt) || [])[1];
    const apelido = (titulo) => (new RegExp(`\\[(T\\d+)\\] ${titulo}`).exec(prompt) || [])[1];
    const [tA, tB, tC] = [apelido("Dia no e2e A"), apelido("Dia no e2e B"), apelido("Dia no e2e C")];
    const pA = (/\[(P\d+)\] Enviar o relatório do e2e/.exec(prompt) || [])[1];
    afirmar(ref && tA && tB && tC && pA && prompt.includes('"nexo": "dia"') && prompt.includes("Mandei o relatório ontem") && prompt.includes("Pediram um resumo até sexta") && prompt.includes("=== MEU DIA ==="),
      "o prompt do dia não levou as tarefas, o que foi contado, os passos com código e a conferência");
    const colar = async (obj) => tela.locator("[data-slot=resposta-do-assistente]").fill(typeof obj === "string" ? obj : "Aqui está o seu dia:\n```json\n" + JSON.stringify(obj, null, 2) + "\n```");

    // o próprio prompt colado de volta e a resposta de outra lista são recusados
    await colar(prompt);
    await tela.locator("[data-slot=erro-leitura]").waitFor();
    await colar({ nexo: "dia", ref: "outra", atualizacoes: [], plano: [{ tarefa: tA, o_que_fazer: "x" }] });
    await tela.locator("[data-slot=erro-leitura]").waitFor();
    afirmar((await tela.locator("[data-etapa='3'][data-estado=atual]").count()) === 0, "resposta recusada não pode abrir a prévia");

    await colar({
      nexo: "dia", ref,
      atualizacoes: [
        { tarefa: tA, titulo: "Relatório enviado, falta o aceite", resumo: "O relatório foi enviado ontem. Falta o aceite do Bruno.", decisoes: [], passos_concluidos: [pA, "P99"],
          proximos_passos: [{ texto: "Cobrar o aceite do relatório", responsavel: "", prazo: dia(2) }, { texto: "Enviar o relatório do e2e", responsavel: "", prazo: null }], impedimentos: [], status: "aguardando", esperando: { quem: "Bruno", o_que: "o aceite do relatório" } },
        { tarefa: tB, titulo: "Rascunho começado", resumo: "O rascunho foi começado.", decisoes: [], passos_concluidos: [], proximos_passos: [], impedimentos: [], status: null },
        // de uma tarefa de que nada foi contado e que as outras coisas não citam pelo nome: entra como vinda de "outras coisas"
        { tarefa: "T999", titulo: "não existe", resumo: "x" },
      ],
      plano: [
        { tarefa: tA, o_que_fazer: "Cobrar o aceite do Bruno", por_que: "O prazo venceu ontem.", inicio: "22:00", fim: "22:30" },
        { tarefa: tB, o_que_fazer: "Fechar o rascunho", por_que: "Está começado.", inicio: "25:00", fim: "26:00" },
        { tarefa: "T999", o_que_fazer: "não existe" },
        { tarefa: tA, o_que_fazer: "repetida" },
      ],
      fica_para_depois: [{ tarefa: tC, motivo: "Conferida hoje, nada mudou." }],
      resumo: "Hoje é cobrar o aceite.", avisos: ["O Bruno pode demorar."],
    });
    const previa = tela.locator("[data-slot=previa-do-dia]");
    await previa.waitFor();
    const at = (id) => previa.locator(`[data-slot=atualizacao][data-tarefa=${id}]`);
    afirmar((await previa.locator("[data-slot=atualizacao]").count()) === 2 && (await previa.locator("[data-slot=item-proposto]").count()) === 2, "a prévia tinha que trazer duas atualizações e dois itens de plano");
    afirmar((await previa.locator("[data-slot=avisos-leitura] li").count()) >= 2, "a tarefa que não existe e a repetida tinham que virar aviso");
    afirmar((await at(A).locator("[data-slot=voce-escreveu]").innerText()).includes("Mandei o relatório ontem"), "a prévia não mostrou o que o usuário escreveu");
    // concluir o passo e mudar o status vêm desmarcados; o passo que já existe não entra de novo
    afirmar((await at(A).locator("[data-slot=concluir-passo][data-marcado]").count()) === 0 && (await at(A).locator("[data-slot=mudar-status][data-marcado]").count()) === 0, "concluir passo e mudar status têm que vir desmarcados");
    afirmar((await at(A).locator("[data-slot=passo-novo][data-marcado]").count()) === 1 && (await at(A).locator("[data-slot=passo-novo]", { hasText: "já está em aberto" }).count()) === 1, "o passo repetido tinha que vir avisado e fora");
    afirmar((await previa.locator("[data-slot=item-proposto][data-tarefa=" + Bt + "] [data-slot=horario]").count()) === 0, "hora que não existe não pode aparecer");
    // nada foi gravado até aqui
    afirmar((await aTarefa(A)).registros.length === 1 && !(await aTarefa(A)).focoEm, "a prévia não pode gravar nada");
    // F5 com a resposta colada: volta direto para a prévia
    await pg.reload();
    await previa.waitFor();
    await at(A).locator("[data-slot=concluir-passo] [data-slot=checkbox]").click();
    await at(A).locator("[data-slot=mudar-status] [data-slot=checkbox]").click();
    afirmar((await previa.locator("[data-slot=o-que-muda]").innerText()).includes("1 mudança de status"), "o rodapé não disse o que muda");
    await previa.locator("[data-acao=aplicar-o-dia]", { hasText: "Aplicar e começar o dia" }).click();
    await pg.locator("[data-slot=assistente][data-modo=plano] [data-slot=plano-do-dia]").waitFor();
    await pg.locator("[data-sonner-toast]", { hasText: "Dia começado" }).waitFor();

    // o que foi gravado: um registro por tarefa com o texto do usuário, o passo concluído, o status, a espera e o foco
    await ateOsDados((x) => x.tarefas.find((t) => t.id === A).registros.length === 3 && x.tarefas.find((t) => t.id === Bt).focoEm === hoje, "as atualizações e o foco não foram gravados");
    const a = await aTarefa(A);
    const novo = a.registros.find((r) => r.titulo === "Relatório enviado, falta o aceite");
    afirmar(novo && novo.tipo === "atividade" && novo.data === hoje && novo.anotacoes.includes("Mandei o relatório ontem") && novo.resumoIA.includes("Falta o aceite"), "o registro não guardou o texto do usuário e o resumo");
    afirmar(novo.proximosPassos.length === 1 && novo.proximosPassos[0].texto === "Cobrar o aceite do relatório" && novo.proximosPassos[0].prazo === dia(2), "só o passo novo tinha que entrar");
    afirmar(a.registros[0].proximosPassos[0].feito === true, "o passo marcado para concluir não foi concluído");
    afirmar(a.status === "aguardando" && a.esperando && a.esperando.quem === "Bruno" && a.focoEm === hoje, "o status, a espera e o foco de A não foram gravados");
    const b = await aTarefa(Bt);
    afirmar(b.registros.some((r) => r.anotacoes === "Comecei o rascunho.") && b.status === "a_fazer", "a atualização de B não foi gravada como devia");
    // o plano fica no navegador; o que virou registro sai do rascunho e o que não virou continua
    const guardado = await pg.evaluate(() => ({ plano: JSON.parse(localStorage.getItem("nexo:planoDoDia")), rascunho: JSON.parse(localStorage.getItem("nexo:assistente-dia") || "null"), rotina: JSON.parse(localStorage.getItem("nexo:rotina") || "{}") }));
    afirmar(guardado.plano && guardado.plano.v === 1 && guardado.plano.data === hoje && guardado.plano.itens.length === 2 && guardado.plano.itens[0].inicio === "22:00" && guardado.plano.itens[1].inicio === null, "o plano de hoje não foi guardado no navegador");
    afirmar(guardado.rascunho && guardado.rascunho.outras === "Pediram um resumo até sexta." && !guardado.rascunho.textos[A] && !guardado.rascunho.resposta, "o rascunho tinha que ficar só com o que não virou registro");
    afirmar(guardado.rotina.ultimoPlanejamento === hoje, "aplicar o plano conta como ter planejado o dia");

    // o plano de hoje: os itens na ordem, o passo marcável, o horário que vira bloco da rotina, copiar
    const plano = pg.locator("[data-slot=plano-do-dia]");
    afirmar((await plano.locator("[data-slot=item-do-dia]").count()) === 2 && (await plano.locator("[data-slot=resumo-do-plano]").innerText()).includes("cobrar o aceite"), "o plano de hoje não mostrou os dois itens e o resumo");
    afirmar((await plano.locator(`[data-slot=item-do-dia][data-tarefa=${A}]`).innerText()).includes("Cobrar o aceite do relatório"), "o passo novo não apareceu no item do plano");
    await plano.locator(`[data-slot=item-do-dia][data-tarefa=${A}] [data-acao=reservar-na-rotina]`).click();
    await plano.locator(`[data-slot=item-do-dia][data-tarefa=${A}] [data-slot=na-rotina]`).waitFor();
    await ateOsDados((x) => (x.jornada?.items ?? []).some((d) => d.id === hoje && (d.blocos ?? []).some((bl) => bl.tarefaId === A && bl.inicio === "22:00" && bl.fim === "22:30")), "o horário do plano não virou bloco da rotina");
    await pg.locator("[data-acao=copiar-plano]").click();
    await pg.locator("[data-sonner-toast]", { hasText: "Plano de hoje copiado" }).waitFor();
    // concluir a tarefa pelo plano: o item fica como feito
    await plano.locator(`[data-slot=item-do-dia][data-tarefa=${Bt}] [data-slot=seletor-status]`).click();
    await pg.getByRole("menuitemradio", { name: "Concluída" }).click();
    await plano.locator(`[data-slot=item-do-dia][data-tarefa=${Bt}][data-feita]`).waitFor();
    afirmar((await plano.locator("[data-slot=plano-feitas]").innerText()).includes("1 de 2"), "o plano não contou a tarefa concluída");

    // atualizar e replanejar volta às etapas (agora no momento "durante o dia", 3.37), com o caminho de volta; F5 abre no plano
    await pg.locator("[data-acao=refazer-o-plano]").click();
    const durante = pg.locator("[data-slot=assistente][data-modo=durante]");
    await durante.waitFor();
    afirmar((await durante.locator("[data-slot=outras-coisas]").inputValue()) === "Pediram um resumo até sexta.", "o que não virou registro tinha que continuar escrito");
    await pg.locator("[data-acao=voltar-ao-plano]").click();
    await plano.waitFor();
    await pg.reload();
    await plano.waitFor();
    // a ajuda da tela acha o que mostra
    await pg.evaluate(() => document.activeElement?.blur());
    await pg.keyboard.press("?");
    await pg.locator('[data-slot=ajuda][data-rota="/assistente"]').waitFor();
    await pg.locator("[data-slot=ajuda] [data-slot=ajuda-mostrar] button").first().click();
    await pg.locator("[data-slot=holofote-balao]").waitFor();
    afirmar((await pg.locator("[data-slot=holofote][data-achou]").count()) === 1, "a ajuda do Assistente não achou o que mostrar");
    await pg.locator("[data-slot=holofote-entendi]").click();
    await pg.evaluate(() => document.activeElement?.blur());
    await pg.keyboard.press("?");
    await pg.locator("[data-slot=ajuda]").waitFor({ state: "detached" });

    // um plano torto no navegador não aparece, e o de outro dia não vale
    await esvaziarAssistente();
    await pg.evaluate(() => localStorage.setItem("nexo:planoDoDia", JSON.stringify({ v: 1, data: "ontem", itens: [{ tarefaId: "../x", oQue: "<script>" }] })));
    await pg.reload();
    await tela.waitFor();
    await pg.evaluate((d) => localStorage.setItem("nexo:planoDoDia", JSON.stringify({ v: 1, data: d, feitoEm: "", resumo: "", alertas: [], itens: [{ tarefaId: "te2ediaa", oQue: "de ontem", porQue: "", inicio: null, fim: null }], depois: [] })), dia(-1));
    await pg.reload();
    await tela.waitFor();
    // "Nada mudou" também está no menu da tarefa, e some depois de usado no dia
    await pg.goto(`${B}/tarefas/${A}`);
    await pg.locator("[data-slot=propriedades]").waitFor();
    await pg.locator("button[aria-label='Mais ações da tarefa']").first().click();
    await pg.locator("[data-acao=conferir]").click();
    await ateOsDados((x) => x.tarefas.find((t) => t.id === A).conferidaEm === hoje, "o Nada mudou do menu da tarefa não gravou");
    await esvaziarAssistente();
    await pg.evaluate(() => { localStorage.removeItem("nexo:planoDoDia"); localStorage.removeItem("nexo:assistente-dia"); });
  });

  await etapa("3.37: Assistente durante o dia e no fim dele (aconteceu uma coisa, plano refeito, fechar o dia, daily, manhã seguinte)", async () => {
    const J = { "Content-Type": "application/json" };
    const agora = new Date().toISOString();
    const dia = (delta) => { const d = new Date(); d.setDate(d.getDate() + delta); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
    const hoje = dia(0);
    const criar = async (t) => afirmar((await pg.request.put(`${B}/api/tarefas/${t.id}`, { headers: J, data: { tarefa: { rev: 0, descricao: "", categoriaId: null, tags: [], registros: [], prazo: null, criadaEm: agora, atualizadaEm: agora, ...t }, revEsperada: null } })).ok(), `não consegui criar ${t.id}`);
    const aTarefa = async (id) => (await dados()).tarefas.find((t) => t.id === id);
    const [A, Bt, C] = ["te2e37a", "te2e37b", "te2e37c"];
    await criar({ id: A, titulo: "Momento do e2e A", status: "em_andamento", prioridade: 9, focoEm: hoje });
    await criar({ id: Bt, titulo: "Momento do e2e B", status: "em_andamento", prioridade: 7, focoEm: hoje });
    await criar({ id: C, titulo: "Momento do e2e C", status: "a_fazer", prioridade: 6 });
    const limpar = async () => { await esvaziarAssistente(); await pg.evaluate(() => { for (const k of ["nexo:planoDoDia", "nexo:assistente-dia", "nexo:fechamentoDoDia"]) localStorage.removeItem(k); }); };
    const guardado = () => pg.evaluate(() => ({ plano: JSON.parse(localStorage.getItem("nexo:planoDoDia") || "null"), fechamento: JSON.parse(localStorage.getItem("nexo:fechamentoDoDia") || "null"), rascunho: JSON.parse(localStorage.getItem("nexo:assistente-dia") || "null"), rotina: JSON.parse(localStorage.getItem("nexo:rotina") || "{}") }));
    const modo = (m) => pg.locator(`[data-slot=assistente][data-modo=${m}]`);
    const lerPrompt = async (tela) => {
      await tela.getByRole("button", { name: "Ver", exact: true }).click();
      const prompt = await tela.locator("[data-slot=previa-prompt]").innerText();
      await tela.getByRole("button", { name: "Esconder", exact: true }).click();
      return { prompt, ref: (/"ref": "([^"]+)"/.exec(prompt) || [])[1], apelido: (titulo) => (new RegExp(`\\[(T\\d+)\\] ${titulo}`).exec(prompt) || [])[1] };
    };
    const colar = (tela, obj) => tela.locator("[data-slot=resposta-do-assistente]").fill("Aqui está:\n```json\n" + JSON.stringify(obj, null, 2) + "\n```");

    // o dia já começou: um plano de hoje com A e B
    await pg.goto(B + "/assistente");
    await pg.locator("[data-slot=assistente]").waitFor();
    await limpar();
    await pg.evaluate(([d, a, b]) => localStorage.setItem("nexo:planoDoDia", JSON.stringify({ v: 1, data: d, feitoEm: new Date().toISOString(), resumo: "Plano do e2e.", alertas: [], depois: [],
      itens: [{ tarefaId: a, oQue: "Fazer A", porQue: "", inicio: null, fim: null }, { tarefaId: b, oQue: "Fazer B", porQue: "", inicio: null, fim: null }] })), [hoje, A, Bt]);
    await pg.reload();
    const plano = pg.locator("[data-slot=plano-do-dia]");
    await plano.waitFor();
    afirmar(await pg.locator("[data-acao=levar-a-novidade]").isDisabled(), "sem nada escrito, não há o que levar ao Copilot");
    // B é concluída durante a manhã
    await plano.locator(`[data-slot=item-do-dia][data-tarefa=${Bt}] [data-slot=seletor-status]`).click();
    await pg.getByRole("menuitemradio", { name: "Concluída" }).click();
    await plano.locator(`[data-slot=item-do-dia][data-tarefa=${Bt}][data-feita]`).waitFor();

    // "Contar novidade" de uma tarefa do plano: ela vem primeiro, com o campo pronto, e sem "Nada mudou" (está em dia)
    await plano.locator(`[data-slot=item-do-dia][data-tarefa=${A}] [data-acao=contar-novidade-da-tarefa]`).click();
    await modo("durante").waitFor();
    afirmar((await pg.locator("[data-slot=momento-do-dia]").innerText()).includes("Atualizando o plano de hoje"), "o cabeçalho não disse que o plano está sendo atualizado");
    const itemA = modo("durante").locator(`[data-slot=conferir-item][data-tarefa=${A}]`);
    await itemA.waitFor();
    afirmar((await modo("durante").locator("[data-slot=conferir-item]").first().getAttribute("data-tarefa")) === A, "a tarefa pedida tinha que vir primeiro");
    afirmar((await itemA.innerText()).includes("Está no plano de hoje") && (await itemA.locator("[data-acao=nada-mudou]").count()) === 0, "tarefa do plano em dia não é desatualizada: não tem Nada mudou");
    await pg.locator("[data-acao=voltar-ao-plano]").click();
    await plano.waitFor();

    // o campo rápido: o que é escrito fica guardado (F5) e vai direto para a etapa do Copilot
    await pg.locator("[data-slot=aconteceu-texto]").fill("Chegou um pedido urgente em Momento do e2e C. Passa na frente de A.");
    await pg.waitForFunction(() => (localStorage.getItem("nexo:assistente-dia") || "").includes("pedido urgente"));
    await pg.reload();
    await plano.waitFor();
    afirmar((await pg.locator("[data-slot=aconteceu-texto]").inputValue()).includes("pedido urgente"), "a novidade escrita sumiu com o F5");
    await pg.locator("[data-acao=levar-a-novidade]").click();
    const durante = modo("durante");
    await durante.locator("[data-etapa='2'][data-estado=atual]").waitFor();
    const pd = await lerPrompt(durante);
    const [dA, dB, dC] = [pd.apelido("Momento do e2e A"), pd.apelido("Momento do e2e B"), pd.apelido("Momento do e2e C")];
    afirmar(pd.ref && dA && dC && pd.prompt.includes('"nexo": "dia"') && pd.prompt.includes("=== O PLANO DE HOJE ATÉ AGORA ===") && pd.prompt.includes("pedido urgente") && pd.prompt.includes("=== COMO REPLANEJAR ==="),
      "o prompt do meio do dia não levou o plano, a novidade e as regras de replanejar");
    afirmar(/Momento do e2e B[^\n]*(feita|concluída)/i.test(pd.prompt.split("=== O PLANO DE HOJE ATÉ AGORA ===")[1].split("===")[0]), "o prompt não disse que B já foi feita");
    // a resposta do fechamento não serve aqui, nem a de outra conferência
    await colar(durante, { nexo: "fechar", ref: pd.ref, atualizacoes: [], amanha: [{ tarefa: dA, o_que_fazer: "x" }], daily: { fiz: ["x"] } });
    await durante.locator("[data-slot=erro-leitura]").waitFor();
    await colar(durante, { nexo: "dia", ref: "outra", atualizacoes: [], plano: [{ tarefa: dA, o_que_fazer: "x" }] });
    await durante.locator("[data-slot=erro-leitura]").waitFor();
    await colar(durante, {
      nexo: "dia", ref: pd.ref,
      atualizacoes: [{ tarefa: dC, titulo: "Pedido urgente recebido", resumo: "Chegou um pedido urgente e ele passa na frente.", decisoes: [], passos_concluidos: [], proximos_passos: [{ texto: "Entregar o pedido urgente do e2e", responsavel: "", prazo: null }], impedimentos: [], status: null, esperando: null }],
      plano: [{ tarefa: dC, o_que_fazer: "Atender o pedido urgente", por_que: "Chegou agora e é para hoje.", inicio: null, fim: null }, ...(dB ? [{ tarefa: dB, o_que_fazer: "já feita" }] : [])],
      fica_para_depois: [{ tarefa: dA, motivo: "Cedeu o lugar ao pedido urgente." }],
      resumo: "O resto do dia é do pedido urgente.", avisos: [],
    });
    const previa = durante.locator("[data-slot=previa-do-dia]");
    await previa.waitFor();
    // a prévia: o que entra, o que sai (marcado, com o motivo) e a nota do que já foi feito
    afirmar((await previa.locator("[data-slot=plano-proposto]").innerText()).includes("Resto do dia"), "a prévia do meio do dia tinha que se chamar Resto do dia");
    afirmar((await previa.locator(`[data-slot=item-proposto][data-tarefa=${C}][data-marcado]`).count()) === 1 && (await previa.locator(`[data-slot=item-proposto][data-tarefa=${Bt}]`).count()) === 0, "o resto do dia tinha que trazer C e não a tarefa já concluída");
    const sai = previa.locator(`[data-slot=sai-do-plano][data-tarefa=${A}]`);
    afirmar((await sai.getAttribute("data-marcado")) !== null && (await sai.innerText()).includes("Cedeu o lugar"), "a tarefa que sai do plano tinha que vir marcada, com o motivo");
    afirmar((await previa.locator("[data-slot=ja-feitas]").count()) === 1, "a prévia não avisou que a tarefa já feita continua no plano");
    // desmarcada, a tarefa continua no plano; marcada de novo, sai
    await sai.locator("[data-slot=checkbox]").click();
    afirmar(!(await previa.locator("[data-slot=o-que-muda]").innerText()).includes("fora do foco"), "com a saída desmarcada, o rodapé não pode falar em tirar do foco");
    await sai.locator("[data-slot=checkbox]").click();
    afirmar((await previa.locator("[data-slot=o-que-muda]").innerText()).includes("1 tarefa fora do foco de hoje"), "o rodapé não disse o que sai do foco");
    afirmar((await aTarefa(A)).focoEm === hoje && !(await aTarefa(C)).focoEm, "a prévia não pode gravar nada");
    await previa.locator("[data-acao=aplicar-o-dia]", { hasText: "Aplicar e seguir o dia" }).click();
    await plano.waitFor();
    await ateOsDados((x) => !x.tarefas.find((t) => t.id === A).focoEm && x.tarefas.find((t) => t.id === C).focoEm === hoje, "o foco não acompanhou o plano refeito");
    const c1 = await aTarefa(C);
    const novoC = c1.registros.find((r) => r.titulo === "Pedido urgente recebido");
    afirmar(novoC && novoC.data === hoje && novoC.anotacoes.includes("pedido urgente") && novoC.proximosPassos.length === 1, "a novidade não virou registro com o texto do usuário e o passo novo");
    let g = await guardado();
    afirmar(g.plano && g.plano.refeitoEm && g.plano.itens.map((i) => i.tarefaId).join() === [Bt, C].join() && g.plano.depois.some((d) => d.tarefaId === A), "o plano refeito tinha que ficar com a tarefa feita, a nova e a que saiu em Fica para depois");
    afirmar(!g.rascunho || (!g.rascunho.outras && !g.rascunho.resposta), "a novidade que virou registro tinha que sair do rascunho");
    afirmar((await pg.locator("[data-slot=momento-do-dia]").innerText()).includes("refeito às"), "o cabeçalho não disse que o plano foi refeito");
    afirmar((await plano.locator("[data-slot=item-do-dia]").count()) === 2 && (await plano.locator(`[data-slot=item-do-dia][data-tarefa=${Bt}][data-feita]`).count()) === 1, "o plano refeito não mostrou a tarefa feita e a nova");

    // fechar o dia: outro prompt, outro contrato
    // 4.5: o botão abre a mesma janela de sempre, já no jeito do Copilot, e dali o fluxo continua aqui
    await pg.locator("[data-acao=fechar-o-dia]").click();
    await pg.locator("[data-ritual=fechar-dia] [data-jeito=copilot][aria-checked=true]").waitFor();
    await pg.locator("[data-acao=fechar-com-o-copilot]").click();
    const fim = modo("fim");
    await fim.waitFor();
    afirmar((await pg.locator("[data-slot=momento-do-dia]").innerText()).includes("Fechando o dia"), "o cabeçalho não disse que o dia está sendo fechado");
    afirmar((await fim.locator("[data-acao=fechar-sem-copilot]").count()) === 1, "o fechamento sem o Copilot tinha que estar à mão");
    await fim.locator("[data-slot=outras-coisas]").fill("Entreguei o pedido urgente de Momento do e2e C no fim da tarde.");
    await fim.locator("[data-acao=ir-ao-copilot]").click();
    await fim.locator("[data-etapa='2'][data-estado=atual]").waitFor();
    const pf = await lerPrompt(fim);
    const [fA, fC] = [pf.apelido("Momento do e2e A"), pf.apelido("Momento do e2e C")];
    afirmar(pf.ref && pf.ref !== pd.ref && fA && fC && pf.prompt.includes('"nexo": "fechar"') && pf.prompt.includes("=== O PRÓXIMO DIA DE TRABALHO ===") && pf.prompt.includes("=== COMO ESCREVER A DAILY ===") && pf.prompt.includes("Pedido urgente recebido"),
      "o prompt do fim do dia não levou o contrato do fechamento, o próximo dia e o que já está registrado de hoje");
    // a resposta de "começar o dia" não fecha o dia
    await colar(fim, { nexo: "dia", ref: pf.ref, atualizacoes: [], plano: [{ tarefa: fA, o_que_fazer: "x" }] });
    await fim.locator("[data-slot=erro-leitura]").waitFor();
    await colar(fim, {
      nexo: "fechar", ref: pf.ref,
      atualizacoes: [{ tarefa: fC, titulo: "Pedido urgente entregue", resumo: "O pedido urgente foi entregue no fim da tarde.", decisoes: [], passos_concluidos: [], proximos_passos: [], impedimentos: [], status: "concluida", esperando: null }],
      amanha: [{ tarefa: fA, o_que_fazer: "Retomar A de onde parou", por_que: "Ficou de fora hoje.", inicio: "09:00", fim: "10:00" }, { tarefa: "T999", o_que_fazer: "não existe" }],
      fica_para_depois: [{ tarefa: fC, motivo: "Entregue, falta só o aceite." }],
      resumo: "O pedido urgente saiu. A fica para o próximo dia.",
      daily: { fiz: ["Entreguei o pedido urgente do e2e", "Concluí B"], vou_fazer: ["Retomar A"], impedimentos: [] },
    });
    const previaFim = fim.locator("[data-slot=previa-do-dia]");
    await previaFim.waitFor();
    afirmar((await previaFim.locator("[data-slot=item-proposto]").count()) === 1 && (await previaFim.locator("[data-slot=item-proposto] [data-slot=horario]").count()) === 0, "o que fica para o próximo dia não tem horário, e a tarefa que não existe não entra");
    afirmar((await previaFim.locator("[data-slot=daily-proposta]").innerText()).includes("Entreguei o pedido urgente do e2e") && (await previaFim.locator("[data-slot=mudar-status][data-marcado]").count()) === 0, "a prévia do fechamento tinha que mostrar a daily, com a mudança de status desmarcada");
    afirmar((await previaFim.locator("[data-slot=o-que-muda]").innerText()).includes("o fechamento do dia guardado"), "o rodapé não disse que o fechamento fica guardado");
    await previaFim.locator("[data-acao=aplicar-o-dia]", { hasText: "Aplicar e fechar o dia" }).click();
    const fechado = pg.locator("[data-slot=assistente][data-modo=fechado] [data-slot=dia-fechado]");
    await fechado.waitFor();
    g = await guardado();
    const f = g.fechamento;
    afirmar(f && f.v === 1 && f.data === hoje && f.proximo > hoje && f.amanha.length === 1 && f.amanha[0].tarefaId === A && f.daily.fiz.length === 2 && f.depois.some((d) => d.tarefaId === C), "o fechamento não foi guardado no navegador como devia");
    await ateOsDados((x) => x.tarefas.find((t) => t.id === A).focoEm === f.proximo, "o que ficou para o próximo dia de trabalho não virou foco dele");
    const c2 = await aTarefa(C);
    afirmar(c2.registros.some((r) => r.titulo === "Pedido urgente entregue" && r.anotacoes.includes("Entreguei o pedido urgente")) && c2.status === "a_fazer", "a atualização do fechamento tinha que virar registro, sem mudar o status que ficou desmarcado");
    afirmar((await pg.locator("[data-slot=momento-do-dia]").innerText()).includes("Dia fechado às"), "o cabeçalho não disse que o dia foi fechado");
    afirmar((await fechado.locator("[data-slot=texto-daily]").innerText()).includes("Entreguei o pedido urgente do e2e") && (await fechado.locator(`[data-slot=para-amanha] [data-tarefa=${A}]`).count()) === 1 && (await fechado.locator("[data-slot=resumo-do-fechamento]").innerText()).includes("pedido urgente saiu"),
      "o dia fechado não mostrou o resumo, a daily e o que ficou para o próximo dia");
    await pg.locator("[data-acao=copiar-daily]").click();
    await pg.locator("[data-sonner-toast]", { hasText: "Daily copiada" }).waitFor();
    // reabrir mostra o plano; o fechamento continua guardado e F5 abre nele
    await pg.locator("[data-acao=reabrir-o-dia]").click();
    await plano.waitFor();
    await pg.locator("[data-acao=ver-o-fechamento]").click();
    await fechado.waitFor();
    await pg.reload();
    await fechado.waitFor();

    // a manhã seguinte (simulada: o fechamento passa a ser de ontem e o foco deixado, de hoje)
    const a1 = await aTarefa(A);
    afirmar((await pg.request.put(`${B}/api/tarefas/${A}`, { headers: J, data: { tarefa: { ...a1, focoEm: hoje }, revEsperada: a1.rev } })).ok(), "não consegui trazer o foco de A para hoje");
    await esvaziarAssistente();
    await pg.evaluate(([fech, ontem, d]) => {
      localStorage.setItem("nexo:fechamentoDoDia", JSON.stringify({ ...fech, data: ontem, proximo: d }));
      localStorage.removeItem("nexo:planoDoDia");
      localStorage.setItem("nexo:rotina", JSON.stringify({ ultimoPlanejamento: "", ultimaRevisao: "", abrirSozinho: false }));
    }, [f, dia(-1), hoje]);
    await pg.reload();
    const manha = modo("comecar");
    await manha.waitFor();
    const deixado = manha.locator("[data-slot=deixado-no-fechamento]");
    await deixado.waitFor();
    afirmar((await deixado.innerText()).includes("Momento do e2e A") && (await deixado.innerText()).includes("Retomar A de onde parou"), "a manhã seguinte não mostrou o que foi deixado");
    await deixado.locator("[data-acao=copiar-daily-deixada]").click();
    await pg.locator("[data-sonner-toast]", { hasText: "Daily copiada" }).waitFor();
    // quem leva ao Copilot manda junto o que deixou
    await manha.locator("[data-acao=ir-ao-copilot]").click();
    await manha.locator("[data-etapa='2'][data-estado=atual]").waitFor();
    const pm = await lerPrompt(manha);
    afirmar(pm.prompt.includes("O QUE EU DEIXEI PARA HOJE AO FECHAR O DIA") && pm.prompt.includes("Retomar A de onde parou") && pm.prompt.includes('"nexo": "dia"'), "o prompt da manhã não levou o que foi deixado no fechamento");
    await pg.reload();
    await deixado.waitFor();
    // ou começa direto com o que deixou, sem o Copilot
    await deixado.locator("[data-acao=usar-o-deixado]").click();
    await plano.waitFor();
    g = await guardado();
    afirmar(g.plano && g.plano.data === hoje && g.plano.itens.length === 1 && g.plano.itens[0].tarefaId === A && g.plano.itens[0].oQue === "Retomar A de onde parou" && g.rotina.ultimoPlanejamento === hoje, "começar com o que foi deixado não montou o plano de hoje");
    afirmar((await pg.locator("[data-acao=copiar-daily-pronta]").count()) === 1, "a daily de ontem tinha que continuar à mão no plano");

    // a paleta e o ritual sem IA levam ao fechamento com o Copilot
    await pg.goto(B + "/tarefas");
    await pg.locator("[data-slot=pagina]").first().waitFor();
    await pg.keyboard.press("Control+k");
    await pg.keyboard.type("fechar o dia com o copilot");
    await pg.locator("[data-paleta-item='acao:fechar-dia']").click();
    await pg.locator("[data-ritual=fechar-dia] [data-jeito=copilot]").click();
    await pg.locator("[data-acao=fechar-com-o-copilot]").click();
    await pg.waitForURL("**/assistente");
    await modo("fim").waitFor();
    await pg.locator("[data-acao=voltar-ao-plano]").click();
    await plano.waitFor();
    await pg.keyboard.press("Control+k");
    await pg.keyboard.type("aconteceu uma coisa");
    await pg.locator("[data-paleta-item='copilot:aconteceu']").click();
    await modo("durante").waitFor();
    await pg.goto(B + "/tarefas");
    await pg.locator("[data-slot=pagina]").first().waitFor();
    await pg.evaluate(() => document.activeElement?.blur());
    await pg.keyboard.press("Shift+D");
    const ritual = pg.locator("[data-ritual=fechar-dia]");
    await ritual.waitFor();
    await ritual.locator("[data-jeito=copilot]").click();
    await ritual.locator("[data-acao=fechar-com-o-copilot]").click();
    await pg.waitForURL("**/assistente");
    await modo("fim").waitFor();
    await ritual.waitFor({ state: "detached" });

    // o que vem do navegador é conferido: fechamento torto não aparece, e resposta colada de outro momento não é retomada
    await esvaziarAssistente();
    await pg.evaluate((d) => {
      localStorage.setItem("nexo:fechamentoDoDia", JSON.stringify({ v: 1, data: d, proximo: "../x", feitoEm: "<script>", resumo: 7, daily: "x", amanha: [{ tarefaId: "../../etc", oQue: "<img>" }], depois: "y" }));
      localStorage.setItem("nexo:assistente-dia", JSON.stringify({ em: new Date().toISOString(), textos: {}, escolhidas: [], outras: "", resposta: "{}", momento: "__proto__" }));
    }, hoje);
    await pg.reload();
    await fechado.waitFor();
    afirmar((await fechado.locator("[data-slot=para-amanha]").count()) === 0 && !(await fechado.innerText()).includes("<img>"), "um fechamento torto não pode mostrar item nem marcação");
    await pg.evaluate(() => localStorage.setItem("nexo:fechamentoDoDia", JSON.stringify({ v: 2, data: "hoje" })));
    await pg.reload();
    await plano.waitFor();
    await limpar();
  });

  await etapa("3.38: hábito (dia começado e fechado, em dia, sequência, conquista) e revisar a semana com o Copilot", async () => {
    const J = { "Content-Type": "application/json" };
    const agora = new Date().toISOString();
    const p2 = (n) => String(n).padStart(2, "0");
    const dia = (delta) => { const d = new Date(); d.setDate(d.getDate() + delta); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
    const em = (delta) => { const d = new Date(); d.setDate(d.getDate() + delta); return d.toISOString(); };
    const hoje = dia(0);
    const criar = async (t) => afirmar((await pg.request.put(`${B}/api/tarefas/${t.id}`, { headers: J, data: { tarefa: { rev: 0, descricao: "", categoriaId: null, tags: [], registros: [], prazo: null, criadaEm: agora, atualizadaEm: agora, ...t }, revEsperada: null } })).ok(), `não consegui criar ${t.id}`);
    const bruto = async () => (await pg.request.get(B + "/api/dados")).json();
    const aTarefa = async (id) => (await bruto()).tarefas.find((t) => t.id === id);
    const diaDeHoje = async () => ((await bruto()).jornada?.items ?? []).find((x) => x.id === hoje) ?? {};
    const ate = async (cond, msg) => { for (let i = 0; i < 40; i++) { if (await cond()) return; await pg.waitForTimeout(250); } throw new Error(msg); };
    const limpar = async () => { await esvaziarAssistente(); await pg.evaluate(() => { for (const k of ["nexo:planoDoDia", "nexo:assistente-dia", "nexo:fechamentoDoDia", "nexo:revisaoDaSemana", "nexo:revisaoEmPagina"]) localStorage.removeItem(k); }); };

    // as etapas anteriores já começaram e fecharam o dia: as marcas de hoje são zeradas, e os três dias de trabalho anteriores ficam inteiros
    const uteis = [];
    for (let d = -1; uteis.length < 3; d--) { const s = new Date(`${dia(d)}T12:00:00`).getDay(); if (s >= 1 && s <= 5) uteis.push(dia(d)); }
    const j0 = (await bruto()).jornada ?? { rev: 0, items: [] };
    const doDia = (d) => j0.items.find((x) => x.id === d) ?? { id: d, data: d };
    const itens = [
      ...j0.items.filter((x) => x.id !== hoje && !uteis.includes(x.id)),
      ...uteis.map((d) => ({ ...doDia(d), planejouEm: `${d}T11:00:00.000Z`, fechouEm: `${d}T20:00:00.000Z` })),
      { ...doDia(hoje), planejouEm: "", fechouEm: "" },
    ];
    afirmar((await pg.request.put(B + "/api/jornada", { headers: J, data: { items: itens, revEsperada: j0.rev } })).ok(), "não consegui preparar a jornada");
    afirmar(!(await diaDeHoje()).planejouEm && !(await diaDeHoje()).fechouEm, "as marcas de hoje deviam ter sido zeradas (carimbo vazio não é marca)");
    const gravado = ((await bruto()).jornada.items.find((x) => x.id === uteis[0]) ?? {});
    afirmar(gravado.planejouEm === `${uteis[0]}T11:00:00.000Z` && gravado.fechouEm === `${uteis[0]}T20:00:00.000Z`, "as marcas do dia não foram gravadas como vieram");

    const [X, Y] = ["te2e38x", "te2e38y"];
    await criar({ id: X, titulo: "Hábito do e2e X", status: "em_andamento", prioridade: 8, focoEm: hoje, registros: [
      { id: "r38x1", tipo: "atividade", data: dia(-1), titulo: "Avanço do e2e", anotacoes: "", resumoIA: "", decisoes: "", impedimentos: "", participantes: [], criadoEm: em(-1), atualizadoEm: em(-1),
        proximosPassos: [{ id: "p38x1", texto: "Passo feito do e2e", feito: true, feitoEm: em(-1) }, { id: "p38x2", texto: "Passo aberto do e2e", feito: false }] },
    ] });
    await criar({ id: Y, titulo: "Hábito do e2e Y", status: "aguardando", prioridade: 6, criadaEm: em(-20), atualizadaEm: em(-15), esperas: [{ id: "es38", quem: "Carla", oQue: "retorno do e2e", desde: dia(-15) }], registros: [
      { id: "r38y1", tipo: "atividade", data: dia(-15), titulo: "Pedido do e2e", anotacoes: "", resumoIA: "", decisoes: "", impedimentos: "", participantes: [], proximosPassos: [], criadoEm: em(-15), atualizadoEm: em(-15) },
    ] });

    // ---------- o dia começado: o painel Hábito e o "em dia" ----------
    await pg.goto(B + "/assistente");
    await pg.locator("[data-slot=assistente]").waitFor();
    await limpar();
    await pg.evaluate(([d, x]) => localStorage.setItem("nexo:planoDoDia", JSON.stringify({ v: 1, data: d, feitoEm: new Date().toISOString(), resumo: "Plano do e2e.", alertas: [], depois: [], itens: [{ tarefaId: x, oQue: "Fazer X", porQue: "", inicio: null, fim: null }] })), [hoje, X]);
    await pg.reload();
    await pg.locator("[data-slot=plano-do-dia]").waitFor();
    const habito = pg.locator("[data-slot=habito]");
    await habito.waitFor();
    const emDia = pg.locator("[data-slot=em-dia]").first();
    const contar = async () => ({ emDia: Number(await emDia.getAttribute("data-em-dia")), abertas: Number(await emDia.getAttribute("data-abertas")) });
    const abertasNosDados = (await bruto()).tarefas.filter((t) => ["a_fazer", "em_andamento", "aguardando", "bloqueada"].includes(t.status)).length;
    const antes = await contar();
    afirmar(antes.abertas === abertasNosDados && antes.emDia < antes.abertas, `o "em dia" devia contar as ${abertasNosDados} abertas, com a Y desatualizada: ${JSON.stringify(antes)}`);
    afirmar((await pg.locator("[data-slot=para-atualizar]").innerText()).includes("Hábito do e2e Y") || antes.abertas - antes.emDia > 4, "a tarefa parada devia estar na lista do que atualizar");
    afirmar(/3 dias seguidos/.test(await habito.locator("xpath=ancestor::section[1]").locator("[data-slot=sequencia-do-habito]").innerText()), "três dias de trabalho inteiros seguidos deviam aparecer como sequência");
    const celula = (qual) => pg.locator(`[data-slot=ritmo-dos-dias] [data-dia="${hoje}"][data-${qual}]`);
    afirmar((await celula("planejou").count()) === 0 && (await celula("fechou").count()) === 0, "hoje ainda não foi começado nem fechado");
    afirmar((await pg.locator(`[data-slot=ritmo-dos-dias] [data-dia="${uteis[0]}"][data-planejou]`).count()) === 1 && (await pg.locator(`[data-slot=ritmo-dos-dias] [data-dia="${uteis[0]}"][data-fechou]`).count()) === 1, "o dia de trabalho anterior devia aparecer começado e fechado");

    // "Nada mudou" (aqui pela API) põe a tarefa em dia
    const y0 = await aTarefa(Y);
    afirmar((await pg.request.put(`${B}/api/tarefas/${Y}`, { headers: J, data: { tarefa: { ...y0, conferidaEm: hoje }, revEsperada: y0.rev } })).ok(), "não consegui conferir a tarefa");
    await pg.reload();
    await habito.waitFor();
    const depois = await contar();
    afirmar(depois.emDia === antes.emDia + 1 && depois.abertas === antes.abertas, `conferir a tarefa devia subir o "em dia" em um: ${JSON.stringify(antes)} -> ${JSON.stringify(depois)}`);

    // ---------- os rituais sem o Copilot também marcam o dia ----------
    await pg.locator("body").click({ position: { x: 5, y: 5 } }).catch(() => {});
    await pg.keyboard.press("d");
    let ritual = pg.locator("[data-ritual=planejar-dia]");
    await ritual.locator("[data-slot=ritual-conteudo]").waitFor();
    await pg.keyboard.press("Escape");
    await ritual.waitFor({ state: "detached" });
    await pg.waitForTimeout(600);
    afirmar(!(await diaDeHoje()).planejouEm, "sair do Começar o dia no meio não conta como dia começado");
    await pg.keyboard.press("d");
    await ritual.locator("[data-slot=ritual-conteudo]").waitFor();
    for (let i = 0; i < 6; i++) {
      const b = ritual.locator("[data-acao=ritual-avancar]");
      if (!(await b.count())) break;
      const txt = await b.innerText();
      await b.click();
      if (/Começar o dia|Guardar o plano/.test(txt)) break;
      await pg.waitForTimeout(250);
    }
    await ritual.waitFor({ state: "detached" });
    await ate(async () => !!(await diaDeHoje()).planejouEm, "ir até o fim do Começar o dia devia marcar o dia como começado");
    const comecou = (await diaDeHoje()).planejouEm;
    afirmar(!(await diaDeHoje()).fechouEm, "começar o dia não fecha o dia");
    await celula("planejou").waitFor();

    await pg.evaluate(() => document.activeElement?.blur());
    await pg.keyboard.press("Shift+D");
    ritual = pg.locator("[data-ritual=fechar-dia]");
    await ritual.waitFor();
    await ritual.locator("[data-jeito=eu]").click(); // o jeito usado por último (na 3.37, com o Copilot) fica lembrado
    await ritual.locator("[data-slot=fechar-o-dia]").click();
    await ritual.waitFor({ state: "detached" });
    await ate(async () => !!(await diaDeHoje()).fechouEm, "o Fechar o dia sem o Copilot devia marcar o dia como fechado");
    afirmar((await diaDeHoje()).planejouEm === comecou, "a hora em que o dia começou não muda ao fechar");
    await celula("fechou").waitFor();
    await ate(async () => /4 dias seguidos/.test(await pg.locator("[data-slot=sequencia-do-habito]").innerText().catch(() => "")), "com hoje começado e fechado, a sequência devia ir a 4 dias");
    afirmar(/Ainda sem revisão/.test(await pg.locator("[data-slot=linha-da-revisao]").innerText()), "sem revisão guardada, o painel devia dizer isso");

    await pg.goto(B + "/conquistas");
    await pg.locator("[data-slot=conquista][data-id=habito-1][data-feita]").waitFor();
    afirmar((await pg.locator("[data-slot=conquista][data-id=habito-5][data-feita]").count()) === 0 && /4 de 5/.test(await pg.locator("[data-slot=conquista][data-id=habito-5]").innerText()), "a conquista de cinco dias devia estar em 4 de 5");

    // ---------- revisar a semana com o Copilot ----------
    await pg.goto(B + "/revisao");
    await pg.locator("[data-slot=revisao-guardada][data-vazia]").waitFor();
    await pg.locator("[data-slot=revisao-abertura] [data-acao=revisar-a-semana]").click();
    const janela = pg.locator("[data-slot=revisar-semana]");
    await janela.waitFor();
    await janela.getByRole("button", { name: "Ver", exact: true }).click();
    const prompt = await janela.locator("[data-slot=previa-prompt]").innerText();
    await janela.getByRole("button", { name: "Esconder", exact: true }).click();
    const ref = (/"ref": "([^"]+)"/.exec(prompt) || [])[1];
    const apelido = (titulo) => (new RegExp(`\\[(T\\d+)\\] ${titulo}`).exec(prompt) || [])[1];
    afirmar(prompt.includes('"nexo": "revisao"') && ref && apelido("Hábito do e2e X") && apelido("Hábito do e2e Y"), "o prompt devia levar o formato, a conferência e as duas tarefas com código");
    afirmar(/=== O QUE TEVE MOVIMENTO ===[\s\S]*Hábito do e2e X/.test(prompt) && /=== O QUE ESTÁ TRAVADO AGORA ===[\s\S]*Hábito do e2e Y: aguardando Carla/.test(prompt), "o prompt devia dizer o que andou e o que está travado");
    afirmar(/=== MEU RITMO ===\nDos \d+ dias de trabalho do período, comecei o dia planejando em \d+ e fechei o dia em \d+\./.test(prompt) && !prompt.includes("—"), "o prompt devia levar os dias começados e fechados, sem travessão");
    const guardar = pg.locator("[data-slot=guardar-revisao]");
    const colar = (obj) => janela.locator("[data-slot=resposta-do-assistente]").fill("Aqui está:\n```json\n" + JSON.stringify(obj, null, 2) + "\n```");
    const erro = janela.locator("[data-slot=previa-do-assistente]");

    // resposta de outro pedido, de outro período e o próprio prompt: nada a guardar
    await colar({ nexo: "semana", ref, dias: [] });
    await janela.getByText(/outro pedido \(planejar a semana\)/).first().waitFor();
    afirmar(await guardar.isDisabled(), "resposta de outro pedido não pode ser guardada");
    await colar({ nexo: "revisao", ref: "nzzzz", resumo: "x", andou: [], emperrou: [], mudar: [] });
    await janela.getByText(/outro período ou outra lista/).first().waitFor();
    afirmar(await guardar.isDisabled(), "resposta de outro período não pode ser guardada");
    await janela.locator("[data-slot=resposta-do-assistente]").fill(prompt);
    await janela.getByText(/Isto é o prompt/).first().waitFor();
    void erro;

    const resposta = {
      nexo: "revisao", ref,
      resumo: "Semana do e2e <img src=x onerror=alert(1)> com a X andando.",
      andou: [{ tarefa: apelido("Hábito do e2e X"), o_que: "Teve um passo concluído." }, { tarefa: "T99", o_que: "Tarefa inventada." }],
      emperrou: [{ tarefa: apelido("Hábito do e2e Y"), por_que: "Aguardando a Carla há duas semanas.", sugestao: "Cobrar a Carla do e2e" }],
      mudar: [{ o_que: "Fechar o dia do e2e todos os dias", por_que: "Faltou em alguns." }],
      sobre_o_combinado: "",
      status: "concluida", prazo: "2020-01-01",
    };
    await colar(resposta);
    await janela.locator("[data-slot=revisao-emperrou] [data-slot=item-da-revisao]").waitFor();
    afirmar((await janela.locator("[data-slot=revisao-andou] [data-slot=item-da-revisao]").count()) === 1, "a tarefa inventada não entra na revisão");
    afirmar((await janela.locator("img").count()) === 0 && (await janela.locator("[data-slot=resumo-da-revisao]").innerText()).includes("<img src=x"), "marcação na resposta fica como texto");
    afirmar(/citava.* tarefa|citavam tarefas/.test(await janela.innerText()), "a prévia devia avisar da tarefa que não está na lista");
    afirmar((await guardar.innerText()).trim() === "Guardar a revisão", "nenhuma sugestão vem marcada");
    const sugestao = janela.locator("[data-slot=sugestao-da-revisao]", { hasText: "Cobrar a Carla do e2e" });
    await sugestao.getByRole("checkbox").click();
    afirmar(/Guardar e criar 1 passo/.test(await guardar.innerText()), "a sugestão marcada devia aparecer no botão");
    afirmar((await janela.locator("[data-slot=revisao-em-pagina]").getByRole("switch").getAttribute("aria-checked")) === "true", "guardar como página vem ligado");
    const paginasAntes = ((await bruto()).paginas?.items ?? []).length;
    await guardar.click();
    await janela.waitFor({ state: "detached" });
    await ate(async () => ((await aTarefa(Y)).registros ?? []).some((r) => (r.proximosPassos ?? []).some((p) => p.texto === "Cobrar a Carla do e2e" && !p.feito)), "a sugestão marcada devia ter virado passo em aberto da tarefa");
    const y = await aTarefa(Y);
    afirmar(y.status === "aguardando" && y.prazo === null && y.prioridade === 6, "a revisão não muda status, prazo nem prioridade");
    const paginas = (await bruto()).paginas.items;
    const mae = paginas.find((p) => p.titulo === "Revisões da semana" && !p.paiId);
    const pagina = paginas.find((p) => mae && p.paiId === mae.id && /^Revisão da semana de /.test(p.titulo));
    afirmar(paginas.length === paginasAntes + 2 && mae && pagina, "a revisão devia ter virado uma página dentro de Revisões da semana");
    afirmar(pagina.texto.includes(`](nexo:tarefa/${X})`) && pagina.texto.includes("## O que emperrou") && pagina.texto.includes("Fechar o dia do e2e todos os dias"), "a página devia ter as três partes e o link interno da tarefa");
    const guardada = await pg.evaluate(() => ({ r: JSON.parse(localStorage.getItem("nexo:revisaoDaSemana") || "null"), rotina: JSON.parse(localStorage.getItem("nexo:rotina") || "{}") }));
    afirmar(guardada.r?.v === 1 && guardada.r.ate === hoje && guardada.r.paginaId === pagina.id && guardada.r.emperrou.length === 1 && !("status" in guardada.r), `a revisão devia ficar guardada no navegador: ${JSON.stringify(guardada.r)}`);
    afirmar(guardada.rotina.ultimaRevisao === hoje, "revisar com o Copilot conta como revisão da semana");

    // a tela Revisão mostra a revisão guardada, com o caminho para a página
    const naTela = pg.locator("[data-slot=revisao-guardada]:not([data-vazia])");
    await naTela.waitFor();
    const textoNaTela = await naTela.innerText();
    afirmar(textoNaTela.includes("Hábito do e2e X") && textoNaTela.includes("Cobrar a Carla do e2e") && textoNaTela.includes("Fechar o dia do e2e todos os dias") && (await naTela.locator("img").count()) === 0, "a revisão guardada devia aparecer inteira, sem marcação interpretada");
    afirmar((await pg.locator("[data-acao=abrir-pagina-da-revisao]").getAttribute("href")) === `/paginas?p=${pagina.id}`, "o botão devia levar à página da revisão");

    // revisar de novo: a sugestão já é passo, a mesma página é atualizada e, sem a página, nada novo é criado
    await pg.locator("[data-slot=revisao-abertura] [data-acao=revisar-a-semana]").click();
    await janela.waitFor();
    await colar({ ...resposta, resumo: "Semana do e2e refeita." });
    await janela.locator("[data-slot=revisao-emperrou] [data-slot=item-da-revisao]").waitFor();
    afirmar((await janela.locator("[data-slot=sugestao-da-revisao]").getByRole("checkbox").count()) === 0 && /Já é um passo em aberto/.test(await janela.locator("[data-slot=sugestao-da-revisao]").innerText()), "sugestão que já é passo em aberto não pode virar passo de novo");
    await guardar.click();
    await janela.waitFor({ state: "detached" });
    await ate(async () => ((await bruto()).paginas.items.find((p) => p.id === pagina.id)?.texto ?? "").startsWith("Semana do e2e refeita."), "revisar de novo o mesmo período devia atualizar a mesma página");
    afirmar((await bruto()).paginas.items.length === paginasAntes + 2, "revisar de novo não cria outra página");
    await pg.locator("[data-slot=revisao-abertura] [data-acao=revisar-a-semana]").click();
    await janela.waitFor();
    await colar({ ...resposta, resumo: "Semana do e2e sem página." });
    await janela.locator("[data-slot=revisao-em-pagina]").getByRole("switch").click();
    await guardar.click();
    await janela.waitFor({ state: "detached" });
    await ate(async () => (await pg.evaluate(() => JSON.parse(localStorage.getItem("nexo:revisaoDaSemana") || "null")?.resumo)) === "Semana do e2e sem página.", "a revisão sem página devia ficar só no navegador");
    afirmar(!(await pg.evaluate(() => "paginaId" in JSON.parse(localStorage.getItem("nexo:revisaoDaSemana")))) && (await bruto()).paginas.items.find((p) => p.id === pagina.id).texto.startsWith("Semana do e2e refeita."), "com a chave desligada, a página não é tocada");
    afirmar((await pg.locator("[data-acao=abrir-pagina-da-revisao]").count()) === 0, "sem página, não há botão para abri-la");

    // no Assistente, o painel Hábito diz que a semana foi revisada; pela paleta, a janela abre de qualquer tela
    await pg.goto(B + "/assistente");
    await pg.locator("[data-slot=linha-da-revisao]").waitFor();
    afirmar(/Semana revisada hoje/.test(await pg.locator("[data-slot=linha-da-revisao]").innerText()), "o painel Hábito devia dizer que a semana foi revisada hoje");
    await pg.keyboard.press("Control+k");
    await pg.keyboard.type("revisar a semana");
    await pg.locator("[data-paleta-item='copilot:revisao']").click();
    await janela.waitFor();
    await pg.keyboard.press("Escape");
    await janela.waitFor({ state: "detached" });

    // o que vem do navegador é conferido: revisão torta não aparece, e a que tem marcação aparece como texto
    await esvaziarAssistente();
    await pg.evaluate(() => localStorage.setItem("nexo:revisaoDaSemana", JSON.stringify({ v: 1, de: "ontem", ate: "../x", resumo: "torta" })));
    await pg.goto(B + "/revisao");
    await pg.locator("[data-slot=revisao-guardada][data-vazia]").waitFor();
    await pg.evaluate(([d, x]) => localStorage.setItem("nexo:revisaoDaSemana", JSON.stringify({ v: 1, de: d, ate: d, feitaEm: "<script>", resumo: "<img src=x onerror=alert(1)>", paginaId: "../../x",
      andou: [{ tarefaId: "../../etc", oQue: "caminho" }, { tarefaId: x, oQue: "<b>negrito</b>" }], emperrou: "x", mudar: [{ oQue: 7 }], sobreOCombinado: { a: 1 } })), [hoje, X]);
    await pg.reload();
    await naTela.waitFor();
    afirmar((await naTela.locator("img, b:not([class])").count()) === 0 && (await naTela.innerText()).includes("<b>negrito</b>") && !(await naTela.innerText()).includes("caminho"), "revisão guardada com marcação e id torto: só texto, e o item de id torto fica de fora");
    afirmar((await pg.locator("[data-acao=abrir-pagina-da-revisao]").count()) === 0, "id de página torto não vira link");
    await pg.locator("[data-acao=esquecer-revisao]").click();
    await pg.locator("[data-slot=revisao-guardada][data-vazia]").waitFor();
    await limpar();
  });

  // ---------- 3.43: porta do agente ----------
  await etapa("3.43: porta do agente (ligar na tela, o agente muda, a tela aberta vê chegar, registro assinado, desfazer, desligar)", async () => {
    const J = { "Content-Type": "application/json" };
    const agente = (ferramenta, argumentos) => pg.request.post(`${B}/api/agente`, { headers: J, data: { ferramenta, argumentos, agente: "Devin" } });
    await pg.goto(`${B}/configuracoes?aba=agente`);
    const painel = pg.locator("[data-slot=painel-agente]");
    await painel.waitFor();
    afirmar((await painel.getAttribute("data-ligado")) === "nao", "a porta do agente devia começar desligada");
    afirmar((await painel.locator("[data-slot=como-ligar-o-agente]").count()) === 0, "o texto para o agente aparece com a porta desligada");
    afirmar((await agente("resumo", {})).status() === 403, "com a porta desligada o agente conseguiu ler");

    // ligar: só aqui, na tela
    await painel.getByRole("switch").click();
    await pg.locator("[data-slot=painel-agente][data-ligado=sim]").waitFor();
    const instrucoes = await painel.locator("[data-slot=como-ligar-o-agente]").innerText();
    afirmar(instrucoes.includes("docs/agente.md") && instrucoes.includes("scripts/nexo.mjs"), "o texto para colar no agente não diz onde está o guia nem como chamar");

    // o agente cria uma tarefa: a tela aberta fica sabendo sem F5, com o aviso e a linha em "O que o agente fez"
    let r = await agente("criar_tarefa", { titulo: "Tarefa criada pelo agente", prioridade: 7, passos: [{ texto: "Passo do agente", responsavel: "Ana" }] });
    afirmar(r.ok(), "o agente não conseguiu criar a tarefa");
    const ID = (await r.json()).tarefa.id;
    await pg.locator("[data-sonner-toast]", { hasText: 'Devin: Criou a tarefa "Tarefa criada pelo agente"' }).waitFor({ timeout: 15000 });
    await painel.locator("[data-slot=acao-do-agente]", { hasText: 'Criou a tarefa "Tarefa criada pelo agente"' }).waitFor();
    afirmar((await dados()).tarefas.some((t) => t.id === ID && t.rev === 1 && t.registros[0].tipo === "marco"), "a tarefa do agente não nasceu pela gravação normal");

    // na tarefa aberta, o registro do agente chega sozinho, assinado, e o aviso desfaz
    await pg.goto(`${B}/tarefas/${ID}`);
    await pg.getByRole("heading", { name: "Tarefa criada pelo agente" }).waitFor();
    await pg.waitForTimeout(2500); // a tela pega a batida de agora antes de o agente mexer de novo
    r = await agente("registrar", { tarefa: ID, tipo: "reuniao", titulo: "Reunião contada ao agente", anotacoes: "<img src=x onerror=alert(1)> combinamos o piloto", proximos_passos: ["Passo do agente", "Marcar o treinamento"] });
    afirmar(r.ok(), "o agente não conseguiu registrar");
    const resposta = await r.json();
    afirmar(resposta.passos_criados.length === 1 && resposta.passos_que_ja_existiam[0] === "Passo do agente", "o passo que já estava em aberto foi criado de novo");
    const registro = pg.locator("[data-slot=registro]", { hasText: "Reunião contada ao agente" });
    await registro.waitFor({ timeout: 15000 });
    await registro.locator("[data-slot=registro-agente]", { hasText: "Escrito por Devin" }).waitFor();
    afirmar((await registro.locator("img").count()) === 0, "HTML mandado pelo agente virou imagem na linha do tempo");
    const aviso = pg.locator("[data-sonner-toast]", { hasText: 'Devin: Registrou "Reunião contada ao agente"' });
    await aviso.waitFor();
    await aviso.getByRole("button", { name: "Desfazer" }).click();
    await pg.locator("[data-sonner-toast]", { hasText: "Desfeito. Ficou como estava antes do agente." }).waitFor();
    await registro.waitFor({ state: "detached" });
    await ateOsDados((d) => { const t = d.tarefas.find((x) => x.id === ID); return !t.registros.some((x) => x.titulo === "Reunião contada ao agente"); }, "o registro do agente continuou depois de desfazer");

    // o dono mexe na tarefa: a ação antiga do agente não passa por cima
    r = await agente("mudar_status", { tarefa: ID, status: "em_andamento" });
    const acao = (await r.json()).acao;
    await pg.locator("[data-slot=registro]", { hasText: "Em andamento" }).first().waitFor({ timeout: 15000 });
    await pg.locator("[data-slot=seletor-status]").first().click();
    await pg.getByRole("menuitemradio", { name: "Bloqueada" }).click();
    await ateOsDados((d) => d.tarefas.find((x) => x.id === ID).status === "bloqueada", "o status escolhido pelo dono não foi gravado");
    r = await pg.request.post(`${B}/api/agente/atividade`, { headers: J, data: { acao: "desfazer", id: acao } });
    afirmar(r.status() === 400 && (await r.json()).erro.includes("mudou depois"), "desfazer passou por cima da mudança do dono");
    afirmar((await dados()).tarefas.find((x) => x.id === ID).status === "bloqueada", "o status do dono foi perdido");

    // a lista mostra o que foi desfeito, e desligar fecha a porta
    await pg.goto(`${B}/configuracoes?aba=agente`);
    await painel.locator("[data-slot=acao-do-agente][data-desfeita=sim]", { hasText: "Reunião contada ao agente" }).waitFor();
    await painel.getByRole("switch").click();
    await pg.locator("[data-slot=painel-agente][data-ligado=nao]").waitFor();
    afirmar((await agente("resumo", {})).status() === 403, "com a porta desligada de novo o agente conseguiu ler");
    afirmar((await painel.locator("[data-slot=acao-do-agente]").count()) >= 3, "desligar a porta escondeu o que o agente fez");
  });

  await etapa("3.44: o agente toca o dia (plano e fechamento na pasta, a tela aberta vê chegar, ponto, rotina e pessoas)", async () => {
    const J = { "Content-Type": "application/json" };
    const agente = (ferramenta, argumentos) => pg.request.post(`${B}/api/agente`, { headers: J, data: { ferramenta, argumentos, agente: "Devin" } });
    const bruto = async () => (await pg.request.get(B + "/api/dados")).json();
    const guardadoNaPasta = async (tipo) => ((await bruto()).assistente?.items ?? []).find((x) => x.id === tipo);
    const dia = (delta) => { const d = new Date(); d.setDate(d.getDate() + delta); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
    const hoje = dia(0);
    const limpar = async () => { await esvaziarAssistente(); await pg.evaluate(() => { for (const k of ["nexo:planoDoDia", "nexo:assistente-dia", "nexo:fechamentoDoDia"]) localStorage.removeItem(k); }); };
    await pg.goto(`${B}/configuracoes?aba=agente`);
    const painel = pg.locator("[data-slot=painel-agente]");
    await painel.waitFor();
    if ((await painel.getAttribute("data-ligado")) === "nao") await painel.getByRole("switch").click();
    await pg.locator("[data-slot=painel-agente][data-ligado=sim]").waitFor();

    let r = await agente("criar_tarefa", { titulo: "Dia do agente A", prioridade: 9 });
    const A = (await r.json()).tarefa.id;
    r = await agente("criar_tarefa", { titulo: "Dia do agente B", prioridade: 6 });
    const Bt = (await r.json()).tarefa.id;

    // o dono está com o Assistente aberto, sem plano; o agente guarda o plano e a tela mostra sem F5
    await pg.goto(B + "/assistente");
    await pg.locator("[data-slot=assistente]").waitFor();
    await limpar();
    await pg.reload();
    await pg.locator("[data-slot=assistente][data-modo=comecar]").waitFor();
    await pg.waitForTimeout(2500); // a tela pega a batida de agora antes de o agente mexer
    r = await agente("planejar_o_dia", { itens: [{ tarefa: A, o_que_fazer: "Fechar o piloto do agente", por_que: "foi o combinado", inicio: "22:10", fim: "22:40" }, { tarefa: "Dia do agente B", o_que_fazer: "Ler a minuta" }], resumo: "Dia combinado com o agente.", reservar_na_rotina: true });
    afirmar(r.ok(), `o agente não conseguiu guardar o plano: ${await r.text()}`);
    const plano = pg.locator("[data-slot=plano-do-dia]");
    await plano.waitFor({ timeout: 15000 });
    afirmar((await plano.innerText()).includes("Fechar o piloto do agente") && (await plano.innerText()).includes("Dia do agente B"), "o plano do agente devia aparecer com os dois itens");
    afirmar(/por Devin/.test(await pg.locator("[data-slot=momento-do-dia]").innerText()), "a tela devia dizer que o plano foi guardado pelo agente");
    afirmar((await pg.evaluate(() => localStorage.getItem("nexo:planoDoDia"))) === null, "o plano do agente está só na pasta: é dela que a tela lê");
    let d = await dados();
    afirmar(d.tarefas.find((t) => t.id === A).focoEm === hoje && d.tarefas.find((t) => t.id === Bt).focoEm === hoje, "as tarefas do plano deviam ser foco de hoje");
    let doDia = ((await bruto()).jornada?.items ?? []).find((x) => x.id === hoje);
    afirmar(doDia && doDia.planejouEm && doDia.blocos.some((b) => b.tarefaId === A && b.inicio === "22:10" && b.fim === "22:40"), "o dia devia estar começado e com o bloco reservado");
    afirmar((await guardadoNaPasta("plano")).por === "Devin", "o plano da pasta devia estar assinado pelo agente");

    // plano refeito: o que saiu deixa de ser foco de hoje; item com campo de fora é recusado sem gravar nada
    r = await agente("planejar_o_dia", { itens: [{ tarefa: A, o_que_fazer: "x", prioridade: "10" }] });
    afirmar(r.status() === 400 && (await r.json()).erro.includes("que não existe"), "campo de fora num item do plano devia ser recusado");
    r = await agente("planejar_o_dia", { itens: [{ tarefa: A, o_que_fazer: "Só o piloto do agente" }] });
    afirmar(r.ok() && (await r.json()).refeito === true, "planejar de novo devia refazer o plano");
    await ateOsDados((x) => x.tarefas.find((t) => t.id === Bt).focoEm !== hoje && x.tarefas.find((t) => t.id === A).focoEm === hoje, "a tarefa que saiu do plano devia deixar de ser foco de hoje");
    await pg.waitForFunction(() => document.querySelector("[data-slot=plano-do-dia]")?.textContent.includes("Só o piloto do agente"), null, { timeout: 15000 });

    // o dono refaz pela tela o que o agente guardou? Aqui só confere que o que a tela grava tira a assinatura:
    // gravar a coleção como a tela grava (por vazio) e ver que a pasta não diz mais "Devin"
    const as = (await bruto()).assistente;
    afirmar((await pg.request.put(`${B}/api/assistente`, { headers: J, data: { items: as.items.map((i) => (i.id === "plano" ? { ...i, por: "", atualizadoEm: new Date().toISOString() } : i)), revEsperada: as.rev } })).ok(), "não consegui regravar o plano como a tela");
    afirmar(!("por" in (await guardadoNaPasta("plano"))), "o que a tela regrava não continua assinado pelo agente");

    // ponto, rotina e pessoas pela porta
    r = await agente("bater_ponto", { marca: "entrada", hora: "7:58" });
    afirmar(r.ok() && (await r.json()).ponto.entrada === "07:58", "o agente devia registrar a entrada");
    r = await agente("bater_ponto", { marca: "saida", hora: "07:00" });
    afirmar(r.status() === 400 && (await r.json()).erro.includes("depois da entrada"), "saída antes da entrada devia ser recusada");
    r = await agente("guardar_pessoa", { nome: "Carla do Agente", cargo: "Tech lead", area: "squad de Pagamentos" });
    afirmar(r.ok() && (await r.json()).criada === true, "o agente devia cadastrar a pessoa");
    r = await agente("guardar_pessoa", { nome: "carla do agente", ajuda_com: "Acesso ao repositório" });
    afirmar(r.ok() && (await r.json()).criada === false, "a mesma pessoa não pode ser cadastrada de novo");
    const pessoas = (await bruto()).pessoas.items.filter((p) => p.nome === "Carla do Agente");
    afirmar(pessoas.length === 1 && pessoas[0].cargo === "Tech lead" && pessoas[0].ajudaCom === "Acesso ao repositório", "completar o cadastro não pode apagar o que já estava");
    await pg.goto(B + "/rotina");
    await pg.locator("[data-slot=pagina]").first().waitFor();
    await pg.getByText("07:58").first().waitFor();

    // fechar o dia: a tela do Assistente abre no dia fechado, assinado; o foco vai para o próximo dia de trabalho
    await pg.goto(B + "/assistente");
    await plano.waitFor();
    await pg.waitForTimeout(2500);
    r = await agente("fechar_o_dia", { resumo: "Dia fechado pelo agente.", fiz: ["Fechei o piloto do agente"], vou_fazer: ["Ler a minuta"], amanha: [{ tarefa: Bt, o_que_fazer: "Ler a minuta do agente" }] });
    afirmar(r.ok(), `o agente não conseguiu fechar o dia: ${await r.text()}`);
    const fechou = await r.json();
    afirmar(fechou.daily_em_texto.includes("Fechei o piloto do agente") && fechou.proximo_dia_de_trabalho > hoje, "fechar o dia devia devolver a daily e o próximo dia de trabalho");
    const fechado = pg.locator("[data-slot=dia-fechado]");
    await fechado.waitFor({ timeout: 15000 });
    afirmar((await fechado.innerText()).includes("Dia fechado pelo agente.") && (await fechado.innerText()).includes("Ler a minuta do agente"), "o dia fechado devia mostrar o resumo e o que ficou para o próximo dia");
    afirmar(/Dia fechado às .*por Devin/.test(await pg.locator("[data-slot=momento-do-dia]").innerText()), "a tela devia dizer que o agente fechou o dia");
    await ateOsDados((x) => x.tarefas.find((t) => t.id === Bt).focoEm === fechou.proximo_dia_de_trabalho, "o que ficou para o próximo dia devia virar foco desse dia");
    doDia = ((await bruto()).jornada?.items ?? []).find((x) => x.id === hoje);
    afirmar(doDia.fechouEm, "o dia devia estar marcado como fechado");
    r = await agente("planejar_o_dia", { itens: [{ tarefa: A, o_que_fazer: "x" }] });
    afirmar(r.status() === 400 && (await r.json()).erro.includes("já foi fechado"), "com o dia fechado, o agente não pode refazer o plano");
    r = await agente("ver_dia", {});
    afirmar((await r.json()).fechado === true, "ver_dia devia dizer que o dia está fechado");

    // desfazer o fechamento volta o plano; e o que está na pasta é conferido como o que vinha do navegador
    r = await pg.request.post(`${B}/api/agente/atividade`, { headers: J, data: { acao: "desfazer", id: fechou.acao } });
    afirmar(r.ok(), `desfazer o fechamento falhou: ${await r.text()}`);
    await plano.waitFor({ timeout: 15000 });
    const torto = (await bruto()).assistente;
    afirmar((await pg.request.put(`${B}/api/assistente`, { headers: J, data: { items: [{ id: "plano", tipo: "plano", atualizadoEm: new Date(Date.now() + 60000).toISOString(), valor: { v: 1, data: hoje, feitoEm: "<script>", resumo: "<img src=x onerror=alert(1)>", alertas: "x", depois: 7, itens: [{ tarefaId: "../../etc", oQue: "caminho" }, { tarefaId: A, oQue: "<b>negrito</b>" }] } }], revEsperada: torto.rev } })).ok(), "não consegui gravar o plano torto");
    await pg.reload();
    await plano.waitFor();
    afirmar((await plano.locator("img, b:not([class])").count()) === 0 && (await plano.innerText()).includes("<b>negrito</b>") && !(await plano.innerText()).includes("caminho"), "plano torto na pasta: só texto, e o item de id torto fica de fora");

    await limpar();
    await pg.goto(`${B}/configuracoes?aba=agente`);
    await painel.locator("[data-slot=acao-do-agente]", { hasText: "Fechou o dia" }).first().waitFor();
    await painel.locator("[data-slot=acao-do-agente]", { hasText: "Começou o dia com um plano de 2 tarefas" }).first().waitFor();
    await painel.getByRole("switch").click();
    await pg.locator("[data-slot=painel-agente][data-ligado=nao]").waitFor();
  });

  await etapa("3.45: você no comando (a caixa do agente na tela Hoje, responder com um clique, o agente só propõe, aprovar e recusar)", async () => {
    const J = { "Content-Type": "application/json" };
    const agente = (ferramenta, argumentos) => pg.request.post(`${B}/api/agente`, { headers: J, data: { ferramenta, argumentos, agente: "Devin" } });
    const bruto = async () => (await pg.request.get(B + "/api/dados")).json();
    const naCaixa = async () => (await bruto()).caixa?.items ?? [];
    await pg.goto(`${B}/configuracoes?aba=agente`);
    const painel = pg.locator("[data-slot=painel-agente]");
    await painel.waitFor();
    if ((await painel.getAttribute("data-ligado")) === "nao") await painel.getByRole("switch").click();
    await pg.locator("[data-slot=painel-agente][data-ligado=sim]").waitFor();
    const modo = painel.locator("[data-slot=modo-do-agente]");
    afirmar((await modo.getAttribute("data-modo")) === "direto", "o agente devia começar gravando direto");

    // o dono está na tela Hoje; o agente não sabe onde encaixar uma coisa e pergunta, com uma saída pronta
    await pg.goto(B + "/");
    await pg.locator("[data-slot=pagina]").first().waitFor();
    await pg.waitForTimeout(2500); // a tela pega a batida de agora antes de o agente mexer
    let r = await agente("perguntar_ao_dono", {
      pergunta: "Onde guardo o pedido do squad de Cartões? <img src=x onerror=alert(1)>",
      contexto: "Pediram para entrar no piloto.",
      opcoes: [{ rotulo: "Criar uma tarefa", ferramenta: "criar_tarefa", argumentos: { titulo: "Cartões no piloto (caixa)" } }, { rotulo: "Deixar para depois" }],
    });
    afirmar(r.ok(), `o agente não conseguiu perguntar: ${await r.text()}`);
    await pg.locator("[data-sonner-toast]", { hasText: "Devin deixou uma pergunta para você" }).waitFor({ timeout: 15000 });
    const bloco = pg.locator("[data-bloco=agente]");
    const pergunta = bloco.locator("[data-slot=item-da-caixa][data-tipo=pergunta]");
    await pergunta.waitFor({ timeout: 15000 });
    afirmar((await pergunta.locator("[data-slot=texto-da-pergunta]").innerText()).includes("<img src=x"), "a pergunta do agente devia aparecer como texto");
    afirmar((await bloco.locator("img").count()) === 0, "HTML mandado pelo agente virou imagem na caixa");
    afirmar(!(await dados()).tarefas.some((t) => t.titulo === "Cartões no piloto (caixa)"), "a opção pronta rodou antes de o dono escolher");
    await pergunta.locator("[data-slot=opcao-da-pergunta]", { hasText: "Criar uma tarefa" }).click();
    await pg.locator("[data-sonner-toast]", { hasText: "Respondido." }).waitFor();
    await pergunta.waitFor({ state: "detached" });
    await ateOsDados((d) => d.tarefas.some((t) => t.titulo === "Cartões no piloto (caixa)"), "escolher a opção devia criar a tarefa");
    let itens = await naCaixa();
    afirmar(itens.some((i) => i.tipo === "pergunta" && i.resolucao === "respondida" && i.resposta === "Criar uma tarefa" && i.acaoId), "a pergunta devia ficar respondida, com a opção e a ação que ela gerou");

    // o resumo do que o agente fez hoje, com Desfazer ali mesmo
    const feito = bloco.locator("[data-slot=agente-fez-hoje]");
    await feito.waitFor();
    afirmar(/fez \d+ mudanças? hoje/.test(await feito.locator("[data-slot=frase-do-agente]").innerText()), "o bloco devia dizer quantas mudanças o agente fez hoje");
    await feito.locator("[data-slot=frase-do-agente]").click();
    const linha = feito.locator("[data-slot=feito-pelo-agente]", { hasText: 'Criou a tarefa "Cartões no piloto (caixa)"' });
    await linha.waitFor();
    afirmar((await linha.innerText()).includes("você aprovou"), "a mudança que veio de uma opção devia dizer que foi o dono quem aprovou");
    afirmar((await feito.locator("[data-slot=feito-pelo-agente]", { hasText: "Perguntou ao dono" }).count()) === 0, "uma pergunta não é mudança: não entra no que o agente fez hoje");
    await linha.locator("[data-slot=desfazer-do-dia]").click();
    await pg.locator("[data-sonner-toast]", { hasText: "Desfeito. Ficou como estava antes do agente." }).waitFor();
    await ateOsDados((d) => !d.tarefas.some((t) => t.titulo === "Cartões no piloto (caixa)"), "desfazer pelo bloco devia tirar a tarefa");

    // pergunta sem opção: o dono escreve a resposta
    r = await agente("perguntar_ao_dono", { pergunta: "Qual é o prazo do piloto de Cartões?" });
    afirmar(r.ok(), "o agente não conseguiu fazer a segunda pergunta");
    const segunda = bloco.locator("[data-slot=item-da-caixa][data-tipo=pergunta]", { hasText: "Qual é o prazo" });
    await segunda.waitFor({ timeout: 15000 });
    await segunda.locator("[data-slot=escrever-resposta]").click();
    await segunda.getByLabel("Sua resposta para o agente").fill("Fim do mês.");
    await segunda.locator("[data-slot=enviar-resposta]").click();
    await segunda.waitFor({ state: "detached" });
    r = await agente("caixa_de_entrada", {});
    afirmar(JSON.stringify(await r.json()).includes("Fim do mês."), "o agente devia ler a resposta escrita pelo dono");

    // o agente só propõe: quem liga é o dono, na tela
    await pg.goto(`${B}/configuracoes?aba=agente`);
    await modo.getByText("O agente só propõe", { exact: true }).click();
    await pg.locator("[data-slot=modo-do-agente][data-modo=propor]").waitFor();
    const quantas = (await dados()).tarefas.length;
    await pg.waitForTimeout(2500);
    r = await agente("criar_tarefa", { titulo: "Tarefa que o agente propôs", prioridade: 8, passos: ["Passo proposto"] });
    afirmar(r.ok(), `a proposta falhou: ${await r.text()}`);
    const p1 = await r.json();
    afirmar(p1.gravado === false && p1.proposta && p1.tarefa.id, "no modo só propor, a resposta devia dizer que nada foi gravado e trazer a proposta");
    r = await agente("registrar", { tarefa: p1.tarefa.id, tipo: "reuniao", titulo: "Reunião da proposta", anotacoes: "Combinamos o piloto." });
    afirmar(r.ok() && (await r.json()).gravado === false, "registrar numa tarefa que só existe na proposta devia virar proposta também");
    afirmar((await dados()).tarefas.length === quantas, "o agente gravou mesmo no modo só propor");
    await pg.locator("[data-sonner-toast]", { hasText: /Devin (propôs uma mudança|deixou 2 itens esperando você)/ }).first().waitFor({ timeout: 15000 });
    const esperando = pg.locator("[data-slot=esperando-voce]");
    const propostas = esperando.locator("[data-slot=item-da-caixa][data-tipo=proposta]");
    await pg.waitForFunction(() => document.querySelectorAll("[data-slot=item-da-caixa][data-tipo=proposta]").length === 2, null, { timeout: 15000 });
    afirmar((await propostas.first().locator("[data-slot=pedido-da-proposta]").innerText()).startsWith('Criar a tarefa "Tarefa que o agente propôs"'), "a proposta devia aparecer como um pedido (Criar a tarefa...)");
    await propostas.first().locator("[data-slot=detalhes-da-proposta]").click();
    await propostas.first().getByText("Passo proposto").waitFor();
    r = await agente("ver_tarefa", { tarefa: p1.tarefa.id });
    afirmar(r.ok() && JSON.stringify(await r.json()).includes("Reunião da proposta"), "o agente devia ler já contando com o que propôs");

    // aprovar tudo de uma vez: entra pela gravação normal, com o id que o agente recebeu
    await esperando.locator("[data-slot=aprovar-todas]").click();
    await pg.locator("[data-sonner-toast]", { hasText: "2 propostas aprovadas e gravadas." }).waitFor();
    await ateOsDados((d) => { const t = d.tarefas.find((x) => x.id === p1.tarefa.id); return !!t && t.prioridade === 8 && t.registros.some((x) => x.titulo === "Reunião da proposta" && x.viaAgente === "Devin"); }, "aprovar devia gravar a tarefa e o registro, com o id prometido");
    afirmar((await propostas.count()) === 0, "as propostas aprovadas deviam sair da caixa");
    await painel.locator("[data-slot=acao-do-agente]", { hasText: 'Registrou "Reunião da proposta"' }).first().waitFor();

    // recusar: nada é gravado, e o agente fica sabendo
    r = await agente("adicionar_passo", { tarefa: p1.tarefa.id, texto: "Passo que o dono recusa" });
    afirmar(r.ok() && (await r.json()).gravado === false, "o passo devia virar proposta");
    await propostas.first().waitFor({ timeout: 15000 });
    await propostas.first().locator("[data-slot=recusar-proposta]").click();
    await pg.locator("[data-sonner-toast]", { hasText: "Proposta recusada. Nada foi gravado." }).waitFor();
    await propostas.first().waitFor({ state: "detached" });
    afirmar(!JSON.stringify((await dados()).tarefas.find((x) => x.id === p1.tarefa.id)).includes("Passo que o dono recusa"), "a proposta recusada foi gravada");
    r = await agente("caixa_de_entrada", {});
    afirmar(JSON.stringify(await r.json()).includes('"resolucao":"recusada"'), "o agente devia ler que a proposta foi recusada");
    await esperando.locator("[data-slot=resolvidos-da-caixa]").getByText("Já resolvidos").click();
    await esperando.getByText(/recusada/).first().waitFor();

    // de volta ao modo direto, e a porta fechada
    await modo.getByText("O agente grava direto", { exact: true }).click();
    await pg.locator("[data-slot=modo-do-agente][data-modo=direto]").waitFor();
    r = await agente("adicionar_passo", { tarefa: p1.tarefa.id, texto: "Passo gravado direto" });
    afirmar(r.ok() && (await r.json()).gravado !== false, "de volta ao modo direto, o agente devia gravar na hora");
    await painel.getByRole("switch").click();
    await pg.locator("[data-slot=painel-agente][data-ligado=nao]").waitFor();
  });

  // ---------- pontas do backlog (3.46) ----------
  await etapa("3.46: pontas do backlog (avisos calmos no Assistente e no Radar, mover um passo entre tarefas, etapa que vira passo, bloco cumprido que vira registro)", async () => {
    const J = { "Content-Type": "application/json" };
    const A = "te2e46a";
    const Bd = "te2e46b";
    const agora = new Date().toISOString();
    const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
    const hoje = dia(0);
    const antigo = `${dia(-12)}T12:00:00.000Z`;
    const base = { rev: 0, descricao: "", categoriaId: null, status: "em_andamento", prioridade: 9, tags: [], criadaEm: antigo, atualizadaEm: antigo };
    const origem = {
      ...base, id: A, titulo: "Origem das pontas (3.46)", prazo: dia(-3),
      checklist: [{ id: "ck46a", texto: "Ler o guia de instalação (3.46)", feito: false }, { id: "ck46b", texto: "Montar o ambiente (3.46)", feito: true }],
      registros: [{
        id: "r46a", tipo: "reuniao", data: dia(-12), titulo: "Combinado antigo", participantes: ["Bruno"], anotacoes: "", resumoIA: "", decisoes: "", impedimentos: "", criadoEm: antigo, atualizadoEm: antigo,
        proximosPassos: [{ id: "p46a", texto: "Pedir o acesso ao ambiente (3.46)", feito: false, responsavel: "Bruno", prazo: dia(-2) }, { id: "p46b", texto: "Escrever o roteiro (3.46)", feito: false, responsavel: "" }],
      }],
    };
    const destino = { ...base, id: Bd, titulo: "Destino das pontas (3.46)", prioridade: 4, prazo: null, registros: [] };
    for (const t of [origem, destino]) afirmar((await pg.request.put(`${B}/api/tarefas/${t.id}`, { headers: J, data: { tarefa: t, revEsperada: null } })).ok(), "não consegui criar as tarefas da etapa");
    const a = async () => (await dados()).tarefas.find((t) => t.id === A);
    const b = async () => (await dados()).tarefas.find((t) => t.id === Bd);
    const abertos = (t) => t.registros.flatMap((r) => r.proximosPassos.filter((p) => !p.feito));

    // ---- avisos calmos no Assistente: um selo só (o motivo mais grave), o resto em texto calmo ----
    await esvaziarAssistente();
    await pg.goto(B + "/");
    await pg.evaluate(() => { for (const k of ["nexo:planoDoDia", "nexo:assistente-dia", "nexo:fechamentoDoDia"]) localStorage.removeItem(k); });
    const bruto = async () => (await pg.request.get(B + "/api/dados")).json();
    const j0 = (await bruto()).jornada ?? { rev: 0, items: [] };
    const doDia = j0.items.find((x) => x.id === hoje) ?? { id: hoje, data: hoje, blocos: [] };
    const blocoNovo = { id: "bl46", tipo: "tarefa", tarefaId: A, titulo: "Testar a integração (3.46)", inicio: "06:00", fim: "06:45", nota: "Rodei o roteiro inteiro <img src=x onerror=window.__xss46=1>", feito: false };
    const itens = [...j0.items.filter((x) => x.id !== hoje), { ...doDia, planejado: true, planejouEm: "", fechouEm: "", blocos: [...(doDia.blocos ?? []).filter((x) => x.id !== "bl46"), blocoNovo] }];
    afirmar((await pg.request.put(B + "/api/jornada", { headers: J, data: { items: itens, revEsperada: j0.rev } })).ok(), "não consegui preparar a rotina da etapa");
    await pg.goto(B + "/assistente");
    const item = pg.locator(`[data-slot=conferir-item][data-tarefa=${A}]`);
    await item.waitFor({ timeout: 15000 });
    const sinais = item.locator("[data-slot=sinal]");
    afirmar((await sinais.count()) >= 2, "a tarefa com prazo estourado e passo atrasado devia ter mais de um motivo");
    afirmar((await item.locator("[data-slot=sinal][data-principal]").count()) === 1, "só um motivo é o principal");
    afirmar((await sinais.first().getAttribute("data-principal")) === "" && (await sinais.first().getAttribute("data-gravidade")) === "critico", "o motivo mais grave devia vir primeiro");
    afirmar((await item.locator("[data-slot=sinal] [data-slot=badge]").count()) === 1 && (await item.locator("[data-slot=sinal][data-principal] [data-slot=badge]").count()) === 1, "só o motivo principal é selo");
    afirmar((await item.innerText()).includes("Pedir o acesso ao ambiente (3.46)"), "o passo atrasado devia aparecer nos motivos");

    // ---- e no Radar: só o primeiro motivo de cada categoria leva a cor ----
    await pg.goto(B + "/radar");
    await pg.locator("[data-slot=frente]").first().waitFor();
    const frentes = await pg.locator("[data-slot=frente]").evaluateAll((els) => els.map((e) => ({ motivos: e.querySelectorAll("[data-slot=motivo-da-frente]").length, principais: e.querySelectorAll("[data-slot=motivo-da-frente][data-principal]").length })));
    afirmar(frentes.some((f) => f.motivos > 0), "o Radar devia ter ao menos uma categoria com motivo");
    afirmar(frentes.every((f) => (f.motivos > 0 ? f.principais === 1 : f.principais === 0)), `cada categoria do Radar com motivo devia ter um principal: ${JSON.stringify(frentes)}`);

    // ---- mover um passo para outra tarefa, com volta ----
    await pg.goto(`${B}/tarefas/${A}`);
    const lateral = pg.locator("[data-slot=tarefa-lateral]");
    const linha = (id) => lateral.locator(`[data-slot=passo-da-tarefa][data-passo=${id}]`);
    await linha("p46a").locator("[data-slot=menu-do-passo]").click();
    await pg.locator("[data-slot=mover-passo]").click();
    await dialogo().getByRole("combobox", { name: "Tarefa de destino" }).click();
    await pg.keyboard.type("Destino das pontas");
    await pg.getByRole("option", { name: /Destino das pontas \(3\.46\)/ }).first().click();
    await dialogo().locator("[data-slot=confirmar-mover-passo]").click();
    await ateOsDados((d) => abertos(d.tarefas.find((t) => t.id === Bd)).some((p) => p.texto === "Pedir o acesso ao ambiente (3.46)"), "o passo não entrou na tarefa de destino");
    // são duas gravações, o destino primeiro: a origem vem logo depois
    await ateOsDados((d) => !abertos(d.tarefas.find((t) => t.id === A)).some((p) => p.id === "p46a"), "o passo movido continuou em aberto na origem");
    let ta = await a();
    let tb = await b();
    afirmar(!abertos(ta).some((p) => p.id === "p46a"), "o passo movido continuou em aberto na origem");
    const guardado = (ta.registros.find((r) => r.id === "r46a").passosDescartados ?? []).find((p) => p.id === "p46a");
    const chegou = abertos(tb).find((p) => p.texto === "Pedir o acesso ao ambiente (3.46)");
    afirmar(guardado && guardado.movidoPara && guardado.movidoPara.tarefaId === Bd && guardado.movidoPara.passoId === chegou.id, "a origem devia guardar para onde o passo foi");
    afirmar(chegou.responsavel === "Bruno" && chegou.prazo === dia(-2), "o passo devia chegar com o responsável e o prazo");
    await linha("p46a").waitFor({ state: "detached" });
    const aviso = pg.locator("[data-sonner-toast]", { hasText: "Passo movido" });
    await aviso.waitFor();
    await aviso.getByRole("button", { name: "Desfazer" }).click();
    await ateOsDados((d) => abertos(d.tarefas.find((t) => t.id === A)).some((p) => p.id === "p46a") && !abertos(d.tarefas.find((t) => t.id === Bd)).length, "desfazer devia devolver o passo à origem e tirá-lo do destino");
    await linha("p46a").waitFor();

    // ---- a etapa do checklist vira passo ----
    const etapaDoChecklist = pg.locator("[data-slot=item-do-checklist]", { hasText: "Ler o guia de instalação (3.46)" });
    await etapaDoChecklist.locator("[data-slot=menu-do-item]").click();
    await pg.locator("[data-slot=item-vira-passo]").click();
    await ateOsDados((d) => { const t = d.tarefas.find((x) => x.id === A); return !(t.checklist ?? []).some((i) => i.id === "ck46a") && abertos(t).some((p) => p.texto === "Ler o guia de instalação (3.46)"); }, "a etapa devia sair do checklist e virar passo em aberto");
    await etapaDoChecklist.waitFor({ state: "detached" });
    await lateral.locator("[data-slot=passo-da-tarefa]", { hasText: "Ler o guia de instalação (3.46)" }).waitFor();
    ta = await a();
    afirmar((ta.checklist ?? []).some((i) => i.id === "ck46b" && i.feito), "a etapa feita devia continuar no checklist");
    // etapa feita não vira passo
    await pg.locator("[data-slot=item-do-checklist]", { hasText: "Montar o ambiente (3.46)" }).locator("[data-slot=menu-do-item]").click();
    afirmar((await pg.locator("[data-slot=item-vira-passo]").getAttribute("data-disabled")) !== null, "etapa feita não devia poder virar passo");
    await pg.keyboard.press("Escape");

    // ---- o bloco cumprido da rotina vira registro da tarefa ----
    await pg.goto(B + "/rotina");
    const bloco = pg.locator("[data-slot=bloco]", { hasText: "Testar a integração (3.46)" }).first();
    await bloco.waitFor();
    const antes = (await a()).registros.length;
    await bloco.locator("[data-slot=bloco-feito]").click();
    const cumprido = pg.locator("[data-sonner-toast]", { hasText: "Bloco cumprido." });
    await cumprido.waitFor();
    afirmar((await a()).registros.length === antes, "marcar o bloco não devia criar o registro sozinho");
    await cumprido.getByRole("button", { name: "Virar registro" }).click();
    await ateOsDados((d) => d.tarefas.find((t) => t.id === A).registros.some((r) => r.titulo === "Testar a integração (3.46)"), "o bloco devia virar um registro da tarefa");
    const reg = (await a()).registros.find((r) => r.titulo === "Testar a integração (3.46)");
    afirmar(reg.tipo === "atividade" && reg.data === hoje && reg.hora === "06:00" && reg.duracaoMin === 45 && reg.anotacoes.includes("Rodei o roteiro inteiro"), `o registro do bloco veio torto: ${JSON.stringify(reg)}`);
    await ateOsDados(() => true, "");
    const gravado = async () => ((await bruto()).jornada.items.find((x) => x.id === hoje).blocos ?? []).find((x) => x.id === "bl46");
    for (let i = 0; i < 40 && (await gravado()).registroId !== reg.id; i++) await pg.waitForTimeout(250);
    afirmar((await gravado()).registroId === reg.id && (await gravado()).feito === true, "o bloco devia guardar o registro em que virou");
    // de novo não repete: o formulário diz que já virou
    await pg.locator("[data-slot=bloco]", { hasText: "Testar a integração (3.46)" }).first().click();
    const f = pg.locator("[data-slot=bloco-form]");
    await f.waitFor();
    await f.locator("[data-slot=bloco-registrado]").waitFor();
    afirmar((await f.locator("[data-slot=bloco-vira-registro]").count()) === 0, "bloco que já virou registro não devia oferecer de novo");
    await pg.keyboard.press("Escape");
    await f.waitFor({ state: "detached" });
    // o registro está na linha do tempo, e a observação hostil é só texto
    await pg.goto(`${B}/tarefas/${A}`);
    await pg.locator(`#reg-${reg.id}`).waitFor();
    afirmar((await pg.locator(`#reg-${reg.id} img`).count()) === 0 && !(await pg.evaluate(() => window.__xss46)), "a observação do bloco virou HTML na linha do tempo");
  });

  // ---------- o dia que se corrige (4.2) ----------
  await etapa("4.2: como foi o bloco (aviso, fiz, continuar, não deu que remarca, desfazer), cobrar o que é de outro e planejado e feito", async () => {
    const J = { "Content-Type": "application/json" };
    const p2 = (n) => String(n).padStart(2, "0");
    const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
    // uma terça bem à frente, com o relógio na mão, para não disputar o dia com as outras etapas
    const base = new Date();
    base.setDate(base.getDate() + 21);
    while (base.getDay() !== 2) base.setDate(base.getDate() + 1);
    const amanha = new Date(base); amanha.setDate(amanha.getDate() + 1);
    const [H, Am] = [iso(base), iso(amanha)];
    const as = (h, m) => { const d = new Date(base); d.setHours(h, m, 0, 0); return d; };
    const bruto = async () => (await pg.request.get(B + "/api/dados")).json();
    const antes = (await bruto()).jornada ?? { rev: 0, items: [] };
    const agora = new Date().toISOString();
    const T = "te2e42";
    const tarefa = {
      rev: 0, id: T, titulo: "Tarefa do dia que se corrige (4.2)", descricao: "", categoriaId: null, status: "em_andamento", prioridade: 10, prazo: null, tags: [], focoEm: H, criadaEm: agora, atualizadaEm: agora,
      registros: [{ id: "r42", tipo: "reuniao", data: H, titulo: "Combinado", participantes: ["Bruno"], anotacoes: "", resumoIA: "", decisoes: "", impedimentos: "", criadoEm: agora, atualizadoEm: agora,
        proximosPassos: [{ id: "p42", texto: "Liberar a porta no firewall (4.2)", feito: false, responsavel: "Bruno", prazo: H }] }],
    };
    afirmar((await pg.request.put(`${B}/api/tarefas/${T}`, { headers: J, data: { tarefa, revEsperada: null } })).ok(), "não consegui criar a tarefa da etapa");
    const bl = (id, inicio, fim, titulo, mais = {}) => ({ id, inicio, fim, titulo, tipo: "atividade", ...mais });
    const dia = { id: H, data: H, tipo: "dia", planejado: true, folga: false, obs: "", ponto: { entrada: "08:00", saida: "", pausas: [] }, jornadaMin: 480, pausaMin: 60, criadoEm: agora, atualizadoEm: agora, blocos: [
      bl("b42a", "08:00", "09:00", 'Fila <img src=x onerror="window.__xss42=1">'), bl("b42b", "09:00", "10:00", "Roteiro (4.2)", { tipo: "tarefa", tarefaId: T }), bl("b42c", "10:00", "10:30", "Alinhamento (4.2)", { reuniao: { participantes: ["Bruno"] } }),
      bl("b42d", "14:00", "16:30", "Relatório (4.2)"),
    ] };
    const config = { ...(antes.items.find((x) => x.id === "config") ?? { id: "config", tipo: "config" }), feriados: false, lancarDesde: H, padrao: {} };
    afirmar((await pg.request.put(B + "/api/jornada", { headers: J, data: { items: [config, dia, ...antes.items.filter((x) => !["config", H, Am].includes(x.id))], revEsperada: antes.rev } })).ok(), "não consegui preparar a rotina da etapa");
    const blocosDe = async (d) => ((await bruto()).jornada.items.find((x) => x.id === d)?.blocos ?? []);
    const ate = async (fn, msg) => { for (let i = 0; i < 40; i++) { if (await fn()) return; await pg.waitForTimeout(150); } afirmar(false, msg); };

    // o aviso de "o que há de novo" cobriria o que se clica aqui: a versão de agora já foi vista
    const versaoVista = require("fs").readFileSync(require("path").join(__dirname, "../components/shell/Novidades.tsx"), "utf8").match(/VERSAO_NOVIDADES = "([^"]+)"/)[1];
    const ctx = await navegador.newContext({ viewport: { width: 1440, height: 900 }, locale: "pt-BR", permissions: ["clipboard-read", "clipboard-write"] });
    await ctx.addInitScript((v) => { try {
      localStorage.setItem("nexo:rotina", v[0]);
      localStorage.setItem("nexo:boasVindas", JSON.stringify("feito"));
      localStorage.setItem("nexo:novidadesVistas", JSON.stringify(v[1]));
    } catch {} }, [ROTINA_DESLIGADA, versaoVista]);
    const r = await ctx.newPage();
    const erros = [];
    r.on("pageerror", (e) => erros.push(String(e)));
    const foco = () => r.evaluate(() => window.dispatchEvent(new Event("focus")));
    try {
      // ---- o aviso do fim: um só, que pergunta e já diz o que começa ----
      await r.clock.setFixedTime(as(10, 0));
      await r.goto(B + "/rotina");
      const aviso = r.locator("[data-sonner-toast]", { hasText: "Terminou: Roteiro (4.2)" });
      await aviso.waitFor();
      afirmar((await aviso.innerText()).includes("Agora: Alinhamento (4.2), até as 10:30"), "o aviso do fim devia dizer o que começa");
      afirmar((await r.locator("[data-sonner-toast]", { hasText: /^Agora: Alinhamento/ }).count()) === 0, "o começo do bloco seguinte não devia virar um segundo aviso");
      await aviso.locator("[data-desfecho=continuar]").waitFor();
      afirmar((await r.locator("[data-slot=bloco][data-sem-resposta]").count()) === 2, "os dois blocos terminados deviam estar marcados como sem resposta");
      // "Não deu" pelo aviso: vai para o próximo vago (10:30), e o original fica
      await aviso.locator("[data-desfecho=nao_deu]").click();
      await aviso.waitFor({ state: "detached" });
      await ate(async () => (await blocosDe(H)).length === 5, "não deu devia criar a cópia no próximo horário livre");
      let l = await blocosDe(H);
      const original = l.find((b) => b.id === "b42b");
      const copia = l.find((b) => b.titulo === "Roteiro (4.2)" && b.id !== "b42b");
      afirmar(original.naoDeu && original.naoDeu.para.blocoId === copia.id && copia.inicio === "10:30" && copia.fim === "11:30" && !copia.naoDeu, `o bloco não foi remarcado como devia: ${JSON.stringify(l)}`);
      await r.locator("[data-slot=bloco][data-nao-deu]", { hasText: "foi para 10:30" }).waitFor();
      // desfazer tira a cópia e devolve a pergunta
      await r.locator("[data-sonner-toast]", { hasText: "foi para hoje às 10:30" }).getByRole("button", { name: "Desfazer" }).click();
      await ate(async () => { const x = await blocosDe(H); return x.length === 4 && !x.find((b) => b.id === "b42b").naoDeu; }, "desfazer devia tirar a cópia e a marca");

      // ---- fiz, no painel da Rotina: bloco de tarefa oferece virar registro ----
      const lista = r.locator("[data-slot=pagina] [data-slot=lista-como-foi]");
      await lista.locator("li[data-id=b42b] [data-desfecho=fiz]").click();
      const cumprido = r.locator("[data-sonner-toast]", { hasText: "cumprido" });
      await cumprido.getByRole("button", { name: "Virar registro" }).waitFor();
      await ate(async () => (await blocosDe(H)).find((b) => b.id === "b42b").feito === true, "fiz devia marcar o bloco como cumprido");
      await lista.locator("li[data-id=b42b]").waitFor({ state: "detached" });

      // ---- na tela Hoje: uma pergunta por vez; reunião só pergunta se aconteceu ----
      await r.clock.setFixedTime(as(10, 40));
      await r.goto(B + "/");
      const faixa = r.locator("[data-slot=proxima-acao] [data-slot=como-foi]");
      await faixa.waitFor();
      afirmar((await faixa.getAttribute("data-id")) === "b42a" && (await faixa.innerText()).includes("e mais 1"), "a faixa devia começar pelo bloco mais antigo e contar o outro");
      afirmar((await r.locator("[data-slot=como-foi] img").count()) === 0 && !(await r.evaluate(() => window.__xss42)), "HTML no nome do bloco foi interpretado");
      await faixa.locator("[data-desfecho=fiz]").click();
      await r.locator("[data-slot=como-foi][data-id=b42c]").waitFor();
      afirmar((await faixa.locator("[data-desfecho=continuar]").count()) === 0 && (await faixa.innerText()).includes("Não aconteceu"), "reunião não estica: só aconteceu ou não aconteceu");
      await faixa.locator("[data-desfecho=nao_deu]").click();
      await ate(async () => { const x = (await blocosDe(H)).find((b) => b.id === "b42c"); return x.naoDeu && !x.naoDeu.para; }, "reunião que não aconteceu não devia ser remarcada");
      await faixa.waitFor({ state: "detached" });

      // ---- cobrar: o passo do Bruno não é "concluir" ----
      // a tarefa é foco de hoje, então o pedido está na linha dela, em Depois ou em Agora (4.4), não em Se sobrar tempo
      const linha = r.locator(`main [data-tarefa=${T}]`, { has: r.locator("[data-slot=meta-da-tarefa]") }).first();
      await linha.locator("[data-acao=cobrar-da-linha]").waitFor();
      afirmar((await r.locator("[data-slot=se-sobrar]", { hasText: "Tarefa do dia que se corrige (4.2)" }).count()) === 0, "a tarefa que está no dia não devia aparecer também em Se sobrar tempo");
      await linha.locator("[data-acao=cobrar-da-linha]").click();
      const copiado = r.locator("[data-sonner-toast]", { hasText: "Mensagem para Bruno copiada" });
      await copiado.waitFor();
      afirmar((await r.evaluate(() => navigator.clipboard.readText())).includes("Liberar a porta no firewall (4.2)"), "a mensagem de cobrança devia dizer do que se trata");
      await copiado.getByRole("button", { name: "Já cobrei" }).click();
      await ate(async () => { const t = (await dados()).tarefas.find((x) => x.id === T); return t.registros.flatMap((x) => x.proximosPassos).find((p) => p.id === "p42").cobradoEm === H && t.registros.some((x) => x.titulo.startsWith("Cobrei Bruno")); }, "já cobrei devia anotar no passo e na linha do tempo");

      // ---- fechar o dia: planejado e feito, com o que falta resolvido ali ----
      await r.clock.setFixedTime(as(16, 40));
      await foco();
      await r.keyboard.press("Shift+D");
      const fechar = r.locator("[data-ritual=fechar-dia]");
      const plano = fechar.locator("[data-slot=planejado-e-feito]");
      await plano.waitFor();
      afirmar((await plano.locator("[data-slot=planejado-feitos]").innerText()).startsWith("2 de 4"), "a conta do planejado e feito está errada: " + (await plano.innerText()));
      afirmar((await plano.locator("[data-slot=fechamento-nao-deu]").innerText()).includes("Alinhamento (4.2)"), "o que não deu devia aparecer no fechamento");
      // sem lugar hoje (sai às 17:00): vai para amanhã, em outro dia, com um desfazer só
      await plano.locator("li[data-id=b42d] [data-desfecho=nao_deu]").click();
      await ate(async () => (await blocosDe(Am)).some((b) => b.titulo === "Relatório (4.2)"), "sem espaço hoje, o bloco devia ir para o próximo dia de trabalho");
      await plano.locator("[data-slot=fechamento-nao-deu] li", { hasText: "Relatório (4.2)" }).getByRole("link").waitFor();
      afirmar((await plano.locator("[data-slot=lista-como-foi]").count()) === 0, "sem bloco esperando, a lista devia sumir");
      afirmar(erros.length === 0, "erro na página: " + erros.join(" | "));
    } finally {
      await ctx.close();
      // devolve a rotina como estava, para as etapas seguintes
      const j = (await bruto()).jornada;
      await pg.request.put(B + "/api/jornada", { headers: J, data: { items: antes.items, revEsperada: j.rev } });
    }
  });

  // ---------- o dia que cabe (4.3) ----------
  await etapa("4.3: o dia que cabe (tamanho do passo, tempo do foco, a barra, deixar para depois, reservar horários e a meta pelos focos)", async () => {
    const J = { "Content-Type": "application/json" };
    const p2 = (n) => String(n).padStart(2, "0");
    const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
    // uma quarta bem à frente, com o relógio na mão, para não disputar o dia com as outras etapas
    const base = new Date();
    base.setDate(base.getDate() + 35);
    while (base.getDay() !== 3) base.setDate(base.getDate() + 1);
    const H = iso(base);
    const as = (h, m) => { const d = new Date(base); d.setHours(h, m, 0, 0); return d; };
    const bruto = async () => (await pg.request.get(B + "/api/dados")).json();
    const antes = (await bruto()).jornada ?? { rev: 0, items: [] };
    const agora = new Date().toISOString();
    const passo = (id, texto, mais = {}) => ({ id, texto, feito: false, responsavel: "Eu", prazo: null, ...mais });
    const criar = async (id, titulo, prioridade, passos) => {
      const tarefa = { rev: 0, id, titulo, descricao: "", categoriaId: null, status: "em_andamento", prioridade, prazo: null, tags: [], focoEm: H, criadaEm: agora, atualizadaEm: agora,
        registros: [{ id: `r${id}`, tipo: "nota", data: "2026-01-05", titulo: "Combinado", participantes: [], anotacoes: "", resumoIA: "", decisoes: "", impedimentos: "", criadoEm: agora, atualizadoEm: agora, proximosPassos: passos }] };
      afirmar((await pg.request.put(`${B}/api/tarefas/${id}`, { headers: J, data: { tarefa, revEsperada: null } })).ok(), "não consegui criar a tarefa " + id);
    };
    await criar("te2e43a", 'Guia rápido (4.3) <img src=x onerror="window.__xss43=1">', 9, [passo("p43a", "Escrever o guia (4.3)"), passo("p43c", "Aprovar o guia (4.3)", { responsavel: "Bruno" })]);
    await criar("te2e43b", "Painel novo (4.3)", 3, [passo("p43b", "Desenhar o painel (4.3)")]);
    const bl = (id, inicio, fim, titulo) => ({ id, inicio, fim, titulo, tipo: "atividade" });
    // das 13:00 às 17:00 (4h), com um compromisso de 1h30: sobram 2h30
    const dia = { id: H, data: H, tipo: "dia", planejado: true, folga: false, obs: "", ponto: { entrada: "08:00", saida: "", pausas: [{ inicio: "12:00", fim: "13:00" }] }, jornadaMin: 480, pausaMin: 60, criadoEm: agora, atualizadoEm: agora,
      blocos: [bl("b43a", "15:00", "16:30", "Reunião geral (4.3)")] };
    const config = { ...(antes.items.find((x) => x.id === "config") ?? { id: "config", tipo: "config" }), feriados: false, lancarDesde: H, padrao: {} };
    afirmar((await pg.request.put(B + "/api/jornada", { headers: J, data: { items: [config, dia, ...antes.items.filter((x) => !["config", H].includes(x.id))], revEsperada: antes.rev } })).ok(), "não consegui preparar a rotina da etapa");
    const tarefaDe = async (id) => (await bruto()).tarefas.find((t) => t.id === id);
    const passoDe = async (t, p) => (await tarefaDe(t)).registros.flatMap((r) => r.proximosPassos).find((x) => x.id === p);
    const ate = async (fn, msg) => { for (let i = 0; i < 40; i++) { if (await fn()) return; await pg.waitForTimeout(150); } afirmar(false, msg); };
    const versaoVista = require("fs").readFileSync(require("path").join(__dirname, "../components/shell/Novidades.tsx"), "utf8").match(/VERSAO_NOVIDADES = "([^"]+)"/)[1];
    const ctx = await navegador.newContext({ viewport: { width: 1440, height: 900 }, locale: "pt-BR" });
    await ctx.addInitScript((v) => { try {
      localStorage.setItem("nexo:rotina", v[0]);
      localStorage.setItem("nexo:boasVindas", JSON.stringify("feito"));
      localStorage.setItem("nexo:novidadesVistas", JSON.stringify(v[1]));
      localStorage.setItem("nexo:jornadaAvisos", "false");
    } catch {} }, [ROTINA_DESLIGADA, versaoVista]);
    const r = await ctx.newPage();
    const erros = [];
    r.on("pageerror", (e) => erros.push(String(e)));
    try {
      // ---- tamanho no passo: só no que é do usuário ----
      await r.clock.setFixedTime(as(13, 0));
      await r.goto(B + "/tarefas/te2e43a");
      const doPasso = (texto) => r.locator("[data-slot=pendencias] [data-slot=passo], [data-slot=pagina] aside [data-slot=passo]").filter({ hasText: texto }).first();
      await doPasso("Escrever o guia (4.3)").locator("[data-slot=seletor-tamanho]").click();
      await r.locator("[data-slot=balao-tamanho] [data-tamanho='60']").click();
      await ate(async () => (await passoDe("te2e43a", "p43a")).tamanhoMin === 60, "o tamanho do passo não foi gravado");
      afirmar((await doPasso("Aprovar o guia (4.3)").locator("[data-slot=seletor-tamanho]").count()) === 0, "passo de outra pessoa não devia pedir tamanho");

      // ---- a barra na tela Hoje: 1h dos passos + 1h de palpite em 2h30 livres ----
      await r.goto(B + "/");
      const barra = r.locator("[data-slot=pagina] [data-slot=carga-do-dia]").first();
      await barra.waitFor();
      afirmar((await barra.getAttribute("data-estado")) === "cabe" && (await barra.locator("[data-slot=carga-titulo]").innerText()) === "Cabe: sobram 30 min", "a conta da barra está errada: " + (await barra.innerText()));
      afirmar((await barra.locator("[data-slot=carga-avisos]").innerText()).includes("1 foco está no palpite de 1h"), "a barra devia dizer que um foco está no palpite");
      afirmar(!(await r.evaluate(() => window.__xss43)), "HTML no título da tarefa foi interpretado");

      // ---- planejar o dia: o tempo muda ali, a barra responde e a saída tem nome ----
      await r.keyboard.press("d");
      const ritual = r.locator("[data-ritual=planejar-dia]");
      await ritual.waitFor();
      await ritual.getByRole("button", { name: /^Continuar/ }).click();
      const viva = ritual.locator("[data-slot=carga-do-dia]");
      await viva.waitFor();
      const linha = ritual.locator("[data-slot=tempo-da-opcao]", { hasText: "palpite" });
      await linha.locator("[data-slot=seletor-tamanho]").click();
      await r.locator("[data-slot=balao-tamanho] [data-tamanho='240']").click();
      await ritual.locator("[data-slot=carga-do-dia][data-estado=nao-cabe]").waitFor();
      await ate(async () => { const t = (await tarefaDe("te2e43b")).tempoDoFoco; return t && t.data === H && t.min === 240; }, "o tempo do foco não foi gravado");
      afirmar((await viva.locator("[data-slot=carga-titulo]").innerText()) === "Não cabe: passa 2h30", "devia dizer quanto passa: " + (await viva.innerText()));
      afirmar((await viva.locator("[data-slot=carga-saida]").innerText()).includes("Painel novo (4.3)"), "devia dizer qual tarefa deixar para depois");
      await viva.locator("[data-slot=deixar-foco]").click();
      await ritual.locator("[data-slot=carga-do-dia][data-estado=cabe]").waitFor();
      await ate(async () => !(await tarefaDe("te2e43b")).focoEm, "tirar dos focos devia desmarcar a tarefa");

      // ---- pronto: reservar o horário do foco que ficou ----
      await ritual.getByRole("button", { name: /^Continuar/ }).click();
      await ritual.locator("[data-etapa='2']").waitFor();
      await viva.locator("[data-slot=reservar-focos]").click();
      await ritual.locator("[data-slot=horario-do-foco]", { hasText: "13:00 às 14:00" }).waitFor();
      const blocos = (await bruto()).jornada.items.find((x) => x.id === H).blocos;
      afirmar(blocos.length === 2 && blocos.some((b) => b.tarefaId === "te2e43a" && b.tipo === "tarefa" && b.inicio === "13:00" && b.fim === "14:00"), "o bloco reservado está errado: " + JSON.stringify(blocos));
      await r.locator("[data-sonner-toast]").getByRole("button", { name: "Desfazer" }).first().waitFor();
      await ritual.getByRole("button", { name: /^Começar o dia/ }).click();
      await ritual.waitFor({ state: "detached" });

      // ---- a meta é o foco: o passo de outra tarefa não bate, o do foco bate ----
      const progresso = r.locator("[data-slot=meta-hoje]");
      await progresso.scrollIntoViewIfNeeded();
      afirmar((await progresso.innerText()).includes("Falta 1 foco andar"), "a meta devia ser o foco: " + (await progresso.innerText()));
      await r.goto(B + "/tarefas/te2e43a");
      await doPasso("Escrever o guia (4.3)").getByRole("checkbox").click();
      await ate(async () => (await passoDe("te2e43a", "p43a")).feito, "o passo do foco devia ficar feito");
      await r.goto(B + "/");
      await r.locator("[data-slot=meta-hoje]", { hasText: "O foco de hoje andou" }).waitFor();

      // ---- na Rotina a mesma conta, sem foco sobrando ----
      await r.goto(B + "/rotina");
      await r.locator("[data-slot=pagina] [data-slot=carga-do-dia]").first().waitFor();
      afirmar((await r.locator("[data-slot=focos-sem-horario]").count()) === 0, "o foco que já tem horário não devia pedir outro");
      afirmar(erros.length === 0, "erro na página: " + erros.join(" | "));
    } finally {
      await ctx.close();
      const j = (await bruto()).jornada;
      await pg.request.put(B + "/api/jornada", { headers: J, data: { items: antes.items, revEsperada: j.rev } });
      for (const id of ["te2e43a", "te2e43b"]) await pg.request.delete(`${B}/api/tarefas/${id}`);
    }
  });

  // ---------- Hoje como uma lista só (4.4) ----------
  await etapa("4.4: Hoje é uma lista só (Agora, Depois e Se sobrar tempo, cada tarefa uma vez, a hora sugerida que reserva e o resto recolhido)", async () => {
    const J = { "Content-Type": "application/json" };
    const p2 = (n) => String(n).padStart(2, "0");
    const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
    const base = new Date();
    base.setDate(base.getDate() + 42);
    while (base.getDay() !== 3) base.setDate(base.getDate() + 1);
    const H = iso(base);
    const as = (h, m) => { const d = new Date(base); d.setHours(h, m, 0, 0); return d; };
    const bruto = async () => (await pg.request.get(B + "/api/dados")).json();
    const antes = (await bruto()).jornada ?? { rev: 0, items: [] };
    const agora = new Date().toISOString();
    const passo = (id, texto, mais = {}) => ({ id, texto, feito: false, responsavel: "Eu", prazo: null, ...mais });
    const criar = async (id, titulo, prioridade, passos, mais = {}) => {
      const tarefa = { rev: 0, id, titulo, descricao: "", categoriaId: null, status: "em_andamento", prioridade, prazo: null, tags: [], focoEm: H, criadaEm: agora, atualizadaEm: agora, ...mais,
        registros: [{ id: `r${id}`, tipo: "nota", data: "2026-01-05", titulo: "Combinado", participantes: [], anotacoes: "", resumoIA: "", decisoes: "", impedimentos: "", criadoEm: agora, atualizadoEm: agora, proximosPassos: passos }] };
      afirmar((await pg.request.put(`${B}/api/tarefas/${id}`, { headers: J, data: { tarefa, revEsperada: null } })).ok(), "não consegui criar a tarefa " + id);
    };
    await criar("te2e44a", 'Guia da lista (4.4) <img src=x onerror="window.__xss44=1">', 9, [passo("p44a", "Escrever o guia (4.4)", { tamanhoMin: 60 }), passo("p44b", "Revisar o guia (4.4)")]);
    await criar("te2e44b", "Painel da lista (4.4)", 5, [passo("p44c", "Desenhar o painel (4.4)")]);
    await criar("te2e44c", "Atrasada fora do dia (4.4)", 10, [passo("p44d", "Responder a atrasada (4.4)")], { focoEm: null, prazo: iso(new Date(base.getTime() - 2 * 86400000)) });
    const bl = (id, inicio, fim, titulo, mais = {}) => ({ id, inicio, fim, titulo, tipo: "atividade", ...mais });
    const dia = { id: H, data: H, tipo: "dia", planejado: true, folga: false, obs: "", ponto: { entrada: "08:00", saida: "", pausas: [] }, jornadaMin: 480, pausaMin: 60, criadoEm: agora, atualizadoEm: agora,
      blocos: [bl("b44r", "09:45", "10:30", "Conversa do guia (4.4)", { reuniao: { participantes: ["Bruno"], tarefaId: "te2e44a" } }), bl("b44p", "12:00", "13:00", "Almoço", { tipo: "pausa" }),
        bl("b44b", "14:00", "15:00", "", { tipo: "tarefa", tarefaId: "te2e44b" }), bl("b44c", "16:00", "16:30", "", { tipo: "tarefa", tarefaId: "te2e44b" })] };
    const config = { ...(antes.items.find((x) => x.id === "config") ?? { id: "config", tipo: "config" }), feriados: false, lancarDesde: H, padrao: {} };
    afirmar((await pg.request.put(B + "/api/jornada", { headers: J, data: { items: [config, dia, ...antes.items.filter((x) => !["config", H].includes(x.id))], revEsperada: antes.rev } })).ok(), "não consegui preparar a rotina da etapa");
    const ate = async (fn, msg) => { for (let i = 0; i < 40; i++) { if (await fn()) return; await pg.waitForTimeout(150); } afirmar(false, msg); };
    const versaoVista = require("fs").readFileSync(require("path").join(__dirname, "../components/shell/Novidades.tsx"), "utf8").match(/VERSAO_NOVIDADES = "([^"]+)"/)[1];
    const ctx = await navegador.newContext({ viewport: { width: 1440, height: 900 }, locale: "pt-BR" });
    await ctx.addInitScript((v) => { try {
      localStorage.setItem("nexo:rotina", v[0]);
      localStorage.setItem("nexo:boasVindas", JSON.stringify("feito"));
      localStorage.setItem("nexo:novidadesVistas", JSON.stringify(v[1]));
      localStorage.setItem("nexo:jornadaAvisos", "false");
    } catch {} }, [ROTINA_DESLIGADA, versaoVista]);
    const r = await ctx.newPage();
    const erros = [];
    r.on("pageerror", (e) => erros.push(String(e)));
    try {
      await r.clock.setFixedTime(as(10, 0));
      await r.goto(B + "/");
      // ---- Agora é a reunião; a tarefa dela tem a própria linha, com a hora em que caberia ----
      await r.locator("[data-slot=proxima-acao][data-tipo=reuniao_agora]", { hasText: "Conversa do guia (4.4)" }).waitFor();
      const lista = r.locator("[data-slot=lista-do-dia]");
      const linhaA = lista.locator("li[data-tarefa=te2e44a]");
      await linhaA.waitFor();
      afirmar((await linhaA.getAttribute("data-hora")) === "10:30" && (await linhaA.getAttribute("data-sugerido")) !== null, "o foco sem hora devia ser sugerido às 10:30, depois da reunião: " + (await linhaA.getAttribute("data-hora")));
      const ordem = await lista.locator("> li").evaluateAll((els) => els.filter((e) => e.dataset.hora).map((e) => `${e.dataset.hora} ${e.dataset.tipo}`));
      afirmar(ordem.join() === "10:30 tarefa,12:00 pausa,14:00 tarefa,16:00 repete", "a lista não está na ordem da hora: " + ordem.join());
      afirmar((await r.locator("[data-slot=frase-do-dia]").innerText()).includes("pela frente, até as 17:00"), "a frase do topo devia dizer o que há pela frente e até quando");
      // ---- a hora sugerida reserva onde diz ----
      await linhaA.locator("[data-slot=hora-sugerida]").click();
      await ate(async () => (await bruto()).jornada.items.find((x) => x.id === H).blocos.some((b) => b.tarefaId === "te2e44a" && b.inicio === "10:30" && b.fim === "11:30"), "clicar na hora sugerida devia reservar das 10:30 às 11:30");
      await lista.locator("li[data-tarefa=te2e44a]:not([data-sugerido])").waitFor();
      // ---- os passos: um à vista, o resto num clique; marcar ali grava ----
      afirmar((await linhaA.locator("[data-slot=passo]").count()) === 1, "só o próximo passo devia estar à vista");
      await linhaA.locator("[data-slot=mais-passos]").click();
      await linhaA.locator("[data-slot=passo]", { hasText: "Revisar o guia (4.4)" }).getByRole("checkbox").click();
      await ate(async () => (await bruto()).tarefas.find((t) => t.id === "te2e44a").registros[0].proximosPassos.find((x) => x.id === "p44b").feito, "marcar o passo na lista não gravou");
      // ---- a atrasada que não é foco está em Se sobrar tempo e vem para hoje com um clique ----
      const mais = r.getByRole("button", { name: /^Mostrar mais \d+ tarefa/ });
      if (await mais.count()) await mais.click();
      const fora = r.locator("[data-slot=se-sobrar] [data-slot=lembrete]", { hasText: "Atrasada fora do dia (4.4)" });
      await fora.waitFor();
      // cada tarefa tem uma linha só na tela
      const linhas = await r.locator("[data-slot=hoje] [data-tarefa]").evaluateAll((els) => els.map((e) => e.dataset.tarefa).filter(Boolean));
      afirmar(new Set(linhas).size === linhas.length, "há tarefa em mais de um lugar da tela Hoje: " + linhas.join());
      await fora.locator("[data-acao=trazer-para-hoje]").click();
      await ate(async () => (await bruto()).tarefas.find((t) => t.id === "te2e44c").focoEm === H, "trazer para hoje devia pôr a tarefa no foco");
      await lista.locator("li[data-tarefa=te2e44c]").waitFor();
      await fora.waitFor({ state: "detached" });
      // ---- o resto, numa linha: abre embaixo, um por vez, e fica como estava depois do F5 ----
      afirmar((await r.locator("[data-slot=resto-aberto]").count()) === 0, "o resto do dia devia nascer recolhido");
      await r.locator("[data-bloco=feito]").click();
      await r.locator("[data-slot=feito-hoje]", { hasText: "Guia da lista (4.4)" }).waitFor();
      await r.locator("[data-bloco=semana]").click();
      await r.locator("[data-slot=resto-aberto][data-parte=semana]").waitFor();
      await r.locator("[data-slot=feito-hoje]").waitFor({ state: "detached" });
      await r.reload();
      await r.locator("[data-slot=resto-aberto][data-parte=semana]").waitFor();
      // ---- a folha não ganha rolagem escondida (texto só para leitor de tela solto na lista já fez isso) ----
      const folha = await r.locator("[data-slot=folha]").evaluate((e) => e.scrollHeight - e.clientHeight);
      afirmar(folha <= 1, `a folha tem ${folha}px de rolagem escondida`);
      afirmar(!(await r.evaluate(() => window.__xss44)), "HTML no título da tarefa foi interpretado");
      afirmar(erros.length === 0, "erro na página: " + erros.join(" | "));
    } finally {
      await ctx.close();
      const j = (await bruto()).jornada;
      await pg.request.put(B + "/api/jornada", { headers: J, data: { items: antes.items, revEsperada: j.rev } });
      for (const id of ["te2e44a", "te2e44b", "te2e44c"]) await pg.request.delete(`${B}/api/tarefas/${id}`);
    }
  });

  // ---------- uma porta e os atrasados aos poucos (4.5) ----------
  await etapa("4.5: uma porta para começar e fechar o dia, cinco atrasados por dia e Pendências com decisão em lote", async () => {
    const J = { "Content-Type": "application/json" };
    const p2 = (n) => String(n).padStart(2, "0");
    const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
    const base = new Date();
    base.setDate(base.getDate() + 70);
    while (base.getDay() !== 3) base.setDate(base.getDate() + 1);
    const H = iso(base);
    const dias = (n) => iso(new Date(base.getFullYear(), base.getMonth(), base.getDate() + n, 12));
    const as = (h, m) => { const d = new Date(base); d.setHours(h, m, 0, 0); return d; };
    const bruto = async () => (await pg.request.get(B + "/api/dados")).json();
    const ate = async (fn, msg) => { for (let i = 0; i < 40; i++) { if (await fn()) return; await pg.waitForTimeout(150); } afirmar(false, msg); };
    // as outras etapas deixam tarefas abertas: aqui elas ficam de lado, para a conta dos atrasados ser só a desta etapa
    const deAntes = (await bruto()).tarefas.filter((t) => !["concluida", "cancelada"].includes(t.status));
    for (const t of deAntes) await pg.request.put(`${B}/api/tarefas/${t.id}`, { headers: J, data: { tarefa: { ...t, status: "cancelada" }, revEsperada: t.rev } });
    const jornadaAntes = (await bruto()).jornada ?? { rev: 0, items: [] };
    const agora = new Date().toISOString();
    const passo = (id, texto, prazo, mais = {}) => ({ id, texto, feito: false, responsavel: "Eu", prazo, ...mais });
    const criar = async (id, titulo, prioridade, passos) => {
      const tarefa = { rev: 0, id, titulo, descricao: "", categoriaId: null, status: "em_andamento", prioridade, prazo: null, tags: [], criadaEm: agora, atualizadaEm: agora,
        registros: [{ id: `r${id}`, tipo: "nota", data: "2026-01-05", titulo: "Combinado", participantes: [], anotacoes: "", resumoIA: "", decisoes: "", impedimentos: "", criadoEm: agora, atualizadoEm: agora, proximosPassos: passos }] };
      afirmar((await pg.request.put(`${B}/api/tarefas/${id}`, { headers: J, data: { tarefa, revEsperada: null } })).ok(), "não consegui criar a tarefa " + id);
    };
    const vivos = Array.from({ length: 8 }, (_, i) => passo(`p45v${i}`, `Atrasado vivo ${i} (4.5)`, dias(-3 - i)));
    const antigos = Array.from({ length: 14 }, (_, i) => passo(`p45a${i}`, i ? `Atrasado antigo ${i} (4.5)` : 'Antigo <img src=x onerror="window.__xss45=1"> (4.5)', dias(-60 - i)));
    await criar("te2e45a", "Frente com atraso (4.5)", 9, vivos);
    await criar("te2e45b", "Frente esquecida (4.5)", 4, antigos);
    const passos = async (t) => (await bruto()).tarefas.find((x) => x.id === t).registros.flatMap((x) => x.proximosPassos);
    const versaoVista = fs.readFileSync(path.join(__dirname, "../components/shell/Novidades.tsx"), "utf8").match(/VERSAO_NOVIDADES = "([^"]+)"/)[1];
    const ctx = await navegador.newContext({ viewport: { width: 1440, height: 900 }, locale: "pt-BR" });
    await ctx.addInitScript((v) => { try {
      if (localStorage.getItem("nexo:rotina")) return;
      localStorage.setItem("nexo:rotina", v[0]);
      localStorage.setItem("nexo:boasVindas", JSON.stringify("feito"));
      localStorage.setItem("nexo:novidadesVistas", JSON.stringify(v[1]));
      localStorage.setItem("nexo:jornadaAvisos", "false");
    } catch {} }, [ROTINA_DESLIGADA, versaoVista]);
    const r = await ctx.newPage();
    const erros = [];
    r.on("pageerror", (e) => erros.push(String(e)));
    try {
      await r.clock.setSystemTime(as(9, 0));
      await r.goto(B + "/");
      await r.locator("[data-slot=pagina]").first().waitFor();
      afirmar((await r.getByText("Planejar o dia", { exact: true }).count()) === 0, "o ritual tinha que ter um nome só: Começar o dia");

      // ---- cinco por dia, e o resto dito em voz baixa ----
      await r.keyboard.press("d");
      const ritual = r.locator("[data-ritual=planejar-dia]");
      await ritual.locator("[data-slot=pendencia]").first().waitFor();
      await ate(async () => (await ritual.locator("[data-slot=decisao]").count()) === 5, "o Começar o dia devia trazer cinco atrasados, não a pilha inteira");
      afirmar((await ritual.locator("[data-slot=pendencias-resolvidas]").innerText()).includes("0 de 5"), "a conta devia ser do lote do dia");
      afirmar((await ritual.locator("[data-slot=esperam-a-vez]").innerText()).includes("17"), "faltou dizer quantos esperam a vez: " + (await ritual.locator("[data-slot=barra-do-lote]").innerText()));
      // ---- fazer hoje: o que ficou para trás entra no plano, à vista, e dá para voltar atrás (4.6) ----
      const daFrente = async () => (await bruto()).tarefas.find((x) => x.id === "te2e45a");
      const primeiro = ritual.locator("[data-slot=decisao]").first();
      const textoDoPasso = (await primeiro.innerText()).split("\n")[0].trim();
      const eraPara = (await passos("te2e45a")).find((x) => x.texto === textoDoPasso)?.prazo;
      afirmar(!!eraPara && eraPara < H, "a etapa precisa de um passo atrasado na primeira linha: " + textoDoPasso);
      afirmar((await ritual.locator("[data-slot=barra-do-plano]").count()) === 0, "sem nada escolhido, a linha do plano não aparece");
      await primeiro.locator("[data-acao=fazer-hoje]").click();
      await ate(async () => { const t = await daFrente(); return t.focoEm === H && (await passos("te2e45a")).find((x) => x.texto === textoDoPasso).prazo === H; }, "Fazer hoje devia pôr o passo para hoje e a tarefa no plano");
      await ritual.locator("[data-slot=pendencias-resolvidas]", { hasText: "1 de 5" }).waitFor();
      await ritual.locator("[data-slot=barra-do-plano][data-total='1']", { hasText: "Frente com atraso (4.5)" }).waitFor();
      afirmar((await primeiro.getAttribute("data-no-plano")) === "true", "a linha devia dizer que está no plano de hoje");
      await ritual.locator("[data-acao=ritual-avancar]").click();
      await ritual.locator("[data-jeito=eu]").click();
      await ritual.locator("[data-slot=opcao-foco][data-tarefa=te2e45a][aria-checked=true] [data-slot=trazida-para-hoje]").waitFor();
      await ritual.locator("[data-acao=ritual-avancar]").click();
      await ritual.locator("[data-slot=recuperadas]", { hasText: "1 tarefa que estava para trás" }).waitFor();
      await ritual.locator("[data-slot=foco-escolhido]", { hasText: textoDoPasso }).waitFor();
      await ritual.locator("[data-slot=ritual-etapa]").first().click();
      await primeiro.locator("[data-acao=fazer-hoje][aria-pressed=true]").click();
      await ate(async () => { const t = await daFrente(); return !t.focoEm && (await passos("te2e45a")).find((x) => x.texto === textoDoPasso).prazo === eraPara; }, "tirar do plano devia devolver a data de antes");
      await ritual.locator("[data-slot=pendencias-resolvidas]", { hasText: "0 de 5" }).waitFor();
      await ritual.locator("[data-slot=barra-do-plano]").waitFor({ state: "detached" });
      // os cinco para hoje, com um desfazer só
      await ritual.locator("[data-acao=lote-hoje]").click();
      await ate(async () => (await passos("te2e45a")).concat(await passos("te2e45b")).filter((x) => x.prazo === H).length === 5 && (await daFrente()).focoEm === H, "Fazer hoje em lote devia trazer os cinco");
      await r.locator("[data-sonner-toast]").getByRole("button", { name: "Desfazer" }).first().click();
      await ate(async () => !(await daFrente()).focoEm && (await passos("te2e45a")).every((x) => x.prazo < H), "desfazer devia tirar os cinco do plano");
      await ritual.locator("[data-slot=pendencias-resolvidas]", { hasText: "0 de 5" }).waitFor();
      // ---- os cinco de uma vez, com um desfazer só ----
      const deAgora = async () => JSON.stringify([...(await passos("te2e45a")), ...(await passos("te2e45b"))].map((x) => x.prazo));
      const foto = await deAgora();
      await ritual.locator("[data-acao=lote-espalhar]").click();
      await ate(async () => (await passos("te2e45a")).concat(await passos("te2e45b")).filter((x) => x.prazo >= H).length === 5, "espalhar devia remarcar os cinco do dia");
      const datas = (await passos("te2e45a")).concat(await passos("te2e45b")).filter((x) => x.prazo >= H).map((x) => new Date(x.prazo + "T12:00").getDay());
      afirmar(datas.every((d) => d >= 1 && d <= 5), "espalhar só usa dia de trabalho");
      await ritual.locator("[data-slot=pendencias-resolvidas]", { hasText: "5 de 5" }).waitFor();
      await r.locator("[data-sonner-toast]").getByRole("button", { name: "Desfazer" }).first().click();
      await ate(async () => (await deAgora()) === foto, "desfazer devia devolver os cinco como estavam");
      await ritual.locator("[data-acao=lote-sem-data]").click();
      await ate(async () => (await passos("te2e45a")).concat(await passos("te2e45b")).filter((x) => !x.prazo).length === 5, "tirar a data devia valer para os cinco");

      await ritual.locator("[data-slot=pendencias-resolvidas]", { hasText: "5 de 5" }).waitFor();

      // ---- um jeito ou o outro, na mesma janela; o escolhido fica ----
      await r.keyboard.press("Enter");
      await ritual.locator("[data-slot=jeito]").waitFor();
      await ritual.locator("[data-jeito=copilot]").click();
      await ritual.locator("[data-slot=com-o-copilot]").waitFor();
      await ritual.locator("[data-jeito=eu]").click();
      await ritual.locator("[data-slot=opcao-foco]").first().click();
      await ate(async () => (await bruto()).tarefas.some((t) => t.focoEm === H), "escolher o foco não gravou");
      await ritual.locator("[data-acao=ritual-avancar]").click();
      await ritual.locator("[data-acao=ritual-avancar]", { hasText: "Começar o dia" }).click();
      await ritual.waitFor({ state: "detached" });
      const plano = async () => (await bruto()).assistente?.items.find((x) => x.id === "plano")?.valor;
      await ate(async () => (await plano())?.data === H, "começar sem o Copilot devia guardar o plano de hoje");
      await r.goto(B + "/assistente");
      await r.locator("[data-slot=plano-do-dia] [data-slot=item-do-dia]").first().waitFor();

      // ---- de novo no mesmo dia: é rever o plano, já na segunda etapa ----
      await r.evaluate(() => document.activeElement?.blur());
      await r.keyboard.press("d");
      await ritual.getByRole("heading", { name: "Rever o plano" }).waitFor();
      await ritual.locator("[data-slot=jeito]").waitFor();
      await r.keyboard.press("Escape");
      await ritual.waitFor({ state: "detached" });

      // ---- Pendências: o teto, o recorte pelo selo e o grupo inteiro de uma vez ----
      await r.goto(B + "/pendencias");
      const grupo = r.locator("[data-slot=grupo-pendencias]", { hasText: "Frente esquecida (4.5)" });
      await grupo.waitFor();
      afirmar((await grupo.locator("[data-slot=pendencia]").count()) === 5, "o grupo devia mostrar cinco e guardar o resto");
      await grupo.locator("[data-slot=mostrar-mais-passos]").click();
      await ate(async () => (await grupo.locator("[data-slot=pendencia]").count()) === 14, "mostrar os outros devia abrir o grupo inteiro");
      await r.locator("[data-slot=ver-atrasados]").click();
      await r.waitForURL("**/pendencias?ver=atrasados");
      await r.locator("[data-slot=lista-pendencias][data-agrupamento=prazo]").waitFor();
      const velhos = r.locator("[data-slot=grupo-pendencias][data-grupo='f:antigos']");
      await velhos.waitFor();
      const quantos = (await passos("te2e45b")).filter((x) => x.prazo).length;
      await r.locator("[data-acao=selecionar-varios]").click();
      await velhos.locator("[data-slot=escolher-grupo]").click();
      const barra = r.locator("[data-slot=barra-da-selecao]");
      await barra.locator(`[data-slot=contagem-lote][data-n='${quantos}']`).waitFor();
      afirmar((await velhos.locator("[data-slot=pendencia]").count()) < quantos, "a etapa precisa de linhas escondidas para provar que o grupo pega todas");
      await barra.locator("[data-acao=lote-descartar]").click();
      const confirma = r.getByRole("alertdialog");
      await r.waitForTimeout(300);
      if (await confirma.count()) await confirma.getByRole("button", { name: /Descartar/ }).click();
      const naLista = async () => (await passos("te2e45b")).filter((x) => x.prazo).length;
      await ate(async () => (await naLista()) === 0, "descartar o grupo devia valer também para os escondidos");
      const reg = (await bruto()).tarefas.find((x) => x.id === "te2e45b").registros[0];
      afirmar((reg.passosDescartados ?? []).length === quantos, "o passo descartado fica guardado no registro");
      await r.locator("[data-sonner-toast]").getByRole("button", { name: "Desfazer" }).first().click();
      await ate(async () => (await naLista()) === quantos, "desfazer devia trazer todos de volta");
      await r.keyboard.press("Escape");
      await barra.waitFor({ state: "detached" });
      await r.locator("[data-slot=recorte]").click();
      await r.waitForURL((u) => u.pathname === "/pendencias" && !u.search);
      await r.locator("[data-slot=lista-pendencias][data-agrupamento=tarefa]").waitFor();

      // ---- pelo endereço dos antigos a seleção já vem ligada, e sair do recorte a desliga ----
      await r.goto(B + "/pendencias?ver=antigos");
      await barra.waitFor();
      afirmar((await r.locator("[data-slot=grupo-pendencias]").count()) === 1, "o recorte dos antigos devia mostrar só o grupo deles");
      await r.locator("[data-slot=recorte]").click();
      await barra.waitFor({ state: "detached" });

      // ---- fechar o dia sem o Copilot deixa o fechamento guardado ----
      await r.clock.setSystemTime(as(17, 30));
      await r.evaluate(() => { window.dispatchEvent(new Event("focus")); document.activeElement?.blur(); });
      await r.keyboard.press("Shift+D");
      const fechar = r.locator("[data-ritual=fechar-dia]");
      await fechar.locator("[data-jeito=eu][aria-checked=true]").waitFor();
      await fechar.locator("[data-slot=fechar-o-dia]").click();
      await fechar.waitFor({ state: "detached" });
      await ate(async () => (await bruto()).assistente?.items.find((x) => x.id === "fechamento")?.valor?.data === H, "fechar sem o Copilot devia guardar o fechamento");
      afirmar(!(await r.evaluate(() => window.__xss45)), "HTML no texto do passo foi interpretado");
      afirmar(erros.length === 0, "erro na página: " + erros.join(" | "));
    } finally {
      await ctx.close();
      const d = await bruto();
      await pg.request.put(B + "/api/jornada", { headers: J, data: { items: jornadaAntes.items, revEsperada: d.jornada.rev } });
      for (const id of ["te2e45a", "te2e45b"]) await pg.request.delete(`${B}/api/tarefas/${id}`);
      for (const t of deAntes) { const x = d.tarefas.find((y) => y.id === t.id); if (x) await pg.request.put(`${B}/api/tarefas/${t.id}`, { headers: J, data: { tarefa: { ...x, status: t.status }, revEsperada: x.rev } }); }
    }
  });

  await etapa("imprimir a tarefa: a folha aparece só na impressão", async () => {
    const t = (await dados()).tarefas[0];
    await pg.goto(`${B}/tarefas/${t.id}`);
    await pg.locator("[data-slot=propriedades]").waitFor();
    await pg.evaluate(() => { window.print = () => { window.__imprimiu = (window.__imprimiu || 0) + 1; }; });
    await pg.locator("button[aria-label='Mais ações da tarefa']").first().click();
    await pg.getByRole("menuitem", { name: "Imprimir ou salvar em PDF" }).click();
    await pg.waitForFunction(() => window.__imprimiu === 1);
    afirmar((await pg.locator("[data-impressao]").innerText()).includes(t.titulo), "a folha de impressão não tem a tarefa");
    await pg.emulateMedia({ media: "print" });
    afirmar(await pg.locator("[data-impressao]").isVisible(), "a folha não aparece na impressão");
    afirmar(!(await pg.locator("[data-slot=app]").isVisible()), "o app aparece junto na impressão");
    await pg.emulateMedia({ media: "screen" });
    await pg.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    await pg.locator("[data-impressao]").waitFor({ state: "detached" });
  });

  // ---------- tema ----------
  await etapa("tema escuro", async () => {
    await pg.locator("[data-slot=menu-mais]").click();
    await pg.getByRole("menuitemradio", { name: "Escuro" }).click();
    await pg.waitForFunction(() => document.documentElement.classList.contains("dark"));
    await pg.locator("[data-slot=menu]").waitFor({ state: "detached" });
  });

  await navegador.close();
}

main()
  .then(() => {
    if (erros.length) {
      console.error("FALHOU: erros no console do navegador:\n" + erros.join("\n"));
      process.exit(1);
    }
    console.log("TUDO OK");
  })
  .catch((e) => {
    console.error(`FALHOU em "${passoAtual}": ${e.message}`);
    if (erros.length) console.error("Erros do console:\n" + erros.join("\n"));
    process.exit(1);
  });
