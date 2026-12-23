// Listas de seleção que aparecem inteiras: abre cada tela e cada janela do app em 1366x768, abre um por um tudo o
// que mostra uma lista para escolher (seletores, menus, balões, calendário, campos com sugestão e os menus "/", "@"
// e "#" do editor) e confere que a lista aparece de verdade:
//   - inteira dentro da janela do navegador;
//   - sem nada por cima e sem ser cortada por quem está em volta (os quatro cantos e o meio respondem pela lista);
//   - mostrando pelo menos três opções (ou todas, se tiver menos), e a primeira inteira.
// Foi escrito porque listas dentro de janelas ficavam escondidas: desenhadas dentro do modal, eram cortadas pela
// borda dele. Os gatilhos são achados sozinhos (aria-haspopup, role=combobox, campos com sugestão, editores), então
// um formulário novo já é coberto se a tela dele estiver na lista CONTEXTOS abaixo.
//
// Uso (num servidor de teste, NUNCA no de uso diário), com o cenário de testes/semear.mjs numa pasta descartável:
//   NEXO_URL=http://127.0.0.1:3312 node testes/listas.cjs [trecho do nome do contexto]
// Com vírgulas, a lista é de nomes inteiros ("rotina,notas,link"): serve para dividir a suíte em partes, cada uma no seu servidor.
// Acrescenta à pasta 30 categorias e 40 pessoas (ids com "lst"), para as listas ficarem longas como no uso real.
// Sai com código 1 se alguma lista não aparecer inteira. Fotos dos casos ruins em NEXO_LISTAS_SAIDA.
const { chromium } = require("playwright");
const fs = require("fs");
const os = require("os");
const path = require("path");

const B = process.env.NEXO_URL;
if (!B || /:3210(\D|$)/.test(B)) {
  console.error("Informe NEXO_URL com o endereço de um servidor de teste (nunca o 3210, que é o de uso diário).");
  process.exit(2);
}
const SAIDA = process.env.NEXO_LISTAS_SAIDA || path.join(os.tmpdir(), "nexo-listas");
fs.mkdirSync(SAIDA, { recursive: true });
const filtro = process.argv[2] || "";
const VERSAO = (fs.readFileSync(path.join(__dirname, "..", "components", "shell", "Novidades.tsx"), "utf8").match(/VERSAO_NOVIDADES = "([^"]+)"/) || [])[1] || "";
const hoje = (() => { const d = new Date(); const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; })();
const J = { "Content-Type": "application/json" };

async function pedir(caminho, init) {
  const r = await fetch(B + caminho, init);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${caminho}: ${r.status} ${JSON.stringify(j).slice(0, 200)}`);
  return j;
}

/** Listas longas como no uso real: 30 categorias e 40 pessoas a mais (só se ainda não estão lá). */
async function alongar(dados) {
  const agora = new Date().toISOString();
  const cats = dados.categorias.items;
  if (!cats.some((c) => c.id.startsWith("lst"))) {
    const cores = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6"];
    const novas = Array.from({ length: 30 }, (_, i) => ({ id: `lstcat${i}`, nome: `Assunto de teste ${String(i + 1).padStart(2, "0")}`, descricao: "", cor: cores[i % cores.length], criadaEm: agora, atualizadaEm: agora }));
    await pedir("/api/categorias", { method: "PUT", headers: J, body: JSON.stringify({ items: [...cats, ...novas], revEsperada: dados.categorias.rev }) });
  }
  const pessoas = dados.pessoas?.items ?? [];
  if (!pessoas.some((p) => p.id.startsWith("lst"))) {
    const nomes = ["Ana", "Bruno", "Carla", "Diego", "Elisa", "Fábio", "Gina", "Heitor", "Iara", "João"];
    const sobre = ["Teste", "Prado", "Lima", "Souza"];
    const novas = Array.from({ length: 40 }, (_, i) => ({ id: `lstpe${i}`, nome: `${nomes[i % 10]} ${sobre[Math.floor(i / 10)]} ${i + 1}`, apelidos: [], email: "", cargo: "", area: "", ajudaCom: "", anotacoes: "", categoriaIds: [], tags: [], criadaEm: agora, atualizadaEm: agora }));
    await pedir("/api/pessoas", { method: "PUT", headers: J, body: JSON.stringify({ items: [...pessoas, ...novas], revEsperada: dados.pessoas?.rev ?? 0 }) });
  }
  // um prompt na biblioteca (3.29), para a tela de Prompts abrir o editor e a janela de melhorar
  const prompts = dados.prompts?.items ?? [];
  if (!prompts.some((p) => p.id === "lstpr1")) {
    const novo = { id: "lstpr1", titulo: "Resumo de teste", quando: "Para a lista de testes", texto: "Aja como analista.\n\nResuma o texto abaixo em tópicos para {{quem}}.\n\n\"\"\"\n{{texto}}\n\"\"\"", tags: [], criadoEm: agora, atualizadoEm: agora };
    await pedir("/api/prompts", { method: "PUT", headers: J, body: JSON.stringify({ items: [novo, ...prompts], revEsperada: dados.prompts?.rev ?? 0 }) });
  }
  // um prompt com campos de tipo (3.30): escolha longa (vira lista), tarefa, página, data e várias opções
  const atuais = (await pedir("/api/dados")).prompts ?? { rev: 0, items: [] };
  if (!atuais.items.some((p) => p.id === "lstpr2")) {
    const opcoes = ["Fluxograma", "Sequência", "Classes", "Estados", "Entidades e relações", "Gantt", "Linha do tempo", "Mapa mental", "Jornada"];
    const novo = {
      id: "lstpr2", titulo: "Campos de teste", quando: "Para a lista de testes", tags: [], criadoEm: agora, atualizadoEm: agora,
      texto: "Aja como analista.\n\nDesenhe um {{tipo de diagrama}} da {{tarefa}} até {{prazo}}, com {{partes}}.\n\nVeja também {{página}}.",
      variaveis: [
        { chave: "tipo de diagrama", tipo: "escolha", opcoes },
        { chave: "tarefa", tipo: "tarefa" },
        { chave: "pagina", tipo: "pagina" },
        { chave: "prazo", tipo: "data" },
        { chave: "partes", tipo: "varias", opcoes: ["riscos", "donos", "prazos"] },
      ],
    };
    await pedir("/api/prompts", { method: "PUT", headers: J, body: JSON.stringify({ items: [novo, ...atuais.items], revEsperada: atuais.rev ?? 0 }) });
  }
}

// ---------- o que roda dentro da página ----------

/** Marca os gatilhos de lista do escopo com data-lista-n e devolve a descrição de cada um. */
const MARCAR = (escopoSel) => {
  const visivel = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  const escopo = escopoSel === "dialogo"
    ? [...document.querySelectorAll("[role=dialog], [role=alertdialog]")].filter((d) => !d.closest("[data-radix-popper-content-wrapper]") && visivel(d)).pop()
    : document.querySelector(escopoSel);
  if (!escopo) return null;
  for (const e of document.querySelectorAll("[data-lista-n]")) e.removeAttribute("data-lista-n");
  const achados = [];
  const nome = (e) => (e.getAttribute("aria-label") || e.innerText || e.getAttribute("placeholder") || e.closest("[data-slot]")?.getAttribute("data-slot") || "").replace(/\s+/g, " ").trim().slice(0, 60);
  const add = (e, tipo) => {
    if (!visivel(e) || e.disabled || e.getAttribute("aria-disabled") === "true" || e.hasAttribute("data-lista-n")) return;
    e.setAttribute("data-lista-n", String(achados.length));
    achados.push({ n: achados.length, tipo, nome: nome(e) || e.tagName.toLowerCase() });
  };
  for (const e of escopo.querySelectorAll("button[aria-haspopup], [role=combobox]:not(input)")) add(e, "clique");
  for (const e of escopo.querySelectorAll("[data-slot=campo-chips] input, [data-slot=campo-sugestoes] input")) add(e, "foco");
  for (const e of escopo.querySelectorAll(".ProseMirror[contenteditable=true]")) add(e, "editor");
  return achados;
};

/** Mede as listas abertas agora (as que não existiam antes de abrir). */
const MEDIR = (antes) => {
  const visivel = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05; };
  const listas = [
    ...[...document.querySelectorAll("[data-radix-popper-content-wrapper] > *")].filter((e) => e.getAttribute("role") !== "tooltip" && !e.querySelector("[role=tooltip]") && !e.matches("[data-side][data-state=delayed-open], [data-state=instant-open]")),
    ...document.querySelectorAll("[data-slot=menu-editor], [role=listbox]"),
  ].filter((e, i, todos) => visivel(e) && todos.indexOf(e) === i && !antes.includes(e.getAttribute("data-medida") || "") && !todos.some((o) => o !== e && o.contains(e) && visivel(o)));
  const dialogoNovo = [...document.querySelectorAll("[role=dialog], [role=alertdialog]")].some((d) => !d.closest("[data-radix-popper-content-wrapper]") && visivel(d) && !d.hasAttribute("data-lista-dialogo"));
  const resultado = [];
  for (const lista of listas) {
    lista.setAttribute("data-medida", String(Math.random()));
    const r = lista.getBoundingClientRect();
    const problemas = [];
    if (r.top < -1 || r.left < -1 || r.bottom > innerHeight + 1 || r.right > innerWidth + 1)
      problemas.push(`sai da janela (topo ${Math.round(r.top)}, base ${Math.round(r.bottom)} de ${innerHeight}, esquerda ${Math.round(r.left)}, direita ${Math.round(r.right)} de ${innerWidth})`);
    const dentro = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && (lista === e || lista.contains(e)); };
    const xs = [r.left + 6, r.right - 6], ys = [r.top + 6, r.bottom - 6];
    const pontos = [[xs[0], ys[0]], [xs[1], ys[0]], [xs[0], ys[1]], [xs[1], ys[1]], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]];
    const cobertos = pontos.filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && !dentro(x, y));
    if (cobertos.length) {
      const [x, y] = cobertos[0];
      const e = document.elementFromPoint(x, y);
      problemas.push(`cortada ou coberta em ${cobertos.length} de 5 pontos (por ${e ? `${e.tagName.toLowerCase()}${e.closest("[data-slot]") ? `[${e.closest("[data-slot]").getAttribute("data-slot")}]` : ""}` : "nada"})`);
    }
    const opcoes = [...lista.querySelectorAll("[role=option], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [cmdk-item]")].filter(visivel);
    const caixa = { top: Math.max(r.top, 0), bottom: Math.min(r.bottom, innerHeight) };
    // a área de rolagem da lista, se houver: uma opção abaixo dela é só "role para ver", não escondida
    const aVista = opcoes.filter((o) => { const q = o.getBoundingClientRect(); return q.top >= caixa.top - 1 && q.bottom <= caixa.bottom + 1 && dentro(q.left + q.width / 2, q.top + q.height / 2); });
    const minimo = Math.min(3, opcoes.length);
    if (aVista.length < minimo) problemas.push(`só ${aVista.length} de ${opcoes.length} opções à vista (o mínimo é ${minimo})`);
    // quem rola dentro da lista (ela mesma ou uma parte dela, como a lista de um campo de busca)
    const rola = [lista, ...lista.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY));
    let rolagem = null;
    if (rola) {
      const q = rola.getBoundingClientRect();
      rola.setAttribute("data-rolagem", lista.getAttribute("data-medida"));
      rolagem = { id: lista.getAttribute("data-medida"), x: q.left + q.width / 2, y: q.top + Math.min(q.height / 2, 60) };
    }
    resultado.push({ tipo: lista.getAttribute("role") || lista.getAttribute("data-slot") || lista.tagName.toLowerCase(), altura: Math.round(r.height), opcoes: opcoes.length, problemas, rolagem });
  }
  return { listas: resultado, dialogoNovo };
};

// ---------- os lugares que o teste abre ----------

function contextos(d) {
  const t = d.tarefas.find((x) => x.status === "em_andamento" && x.registros.some((r) => r.tipo !== "marco")) || d.tarefas[0];
  const reg = t.registros.find((r) => r.tipo !== "marco") || t.registros[0];
  const cat = d.categorias.items[0];
  const pagina = (d.paginas?.items ?? [])[0];
  const evento = (nome, detalhe) => async (pg) => { await pg.evaluate(([n, x]) => window.dispatchEvent(new CustomEvent(n, { detail: x })), [nome, detalhe]); await pg.locator("[role=dialog]").first().waitFor(); };
  const tela = (rota, escopo = "main") => ({ rota, escopo });
  // o plano de hoje do Assistente tem um espelho no navegador: põe (ou tira) e recarrega a tela
  const esvaziarAssistente = async (pg) => { const d = await (await pg.request.get(B + "/api/dados")).json(); if ((d.assistente?.items ?? []).length) await pg.request.put(B + "/api/assistente", { headers: { "Content-Type": "application/json" }, data: { items: [], revEsperada: d.assistente.rev } }); };
  const planoDoDia = (plano) => async (pg) => {
    await esvaziarAssistente(pg); // desde a 3.44 o plano mora na pasta e o navegador é espelho
    await pg.evaluate((p) => { localStorage.removeItem("nexo:fechamentoDoDia"); localStorage.removeItem("nexo:assistente-dia"); if (p) localStorage.setItem("nexo:planoDoDia", JSON.stringify(p)); else localStorage.removeItem("nexo:planoDoDia"); }, plano);
    await pg.reload();
    await pg.locator(`[data-slot=assistente][data-modo=${plano ? "plano" : "comecar"}]`).waitFor();
  };
  const PLANO = { v: 1, data: hoje, feitoEm: new Date().toISOString(), resumo: "Plano de teste.", alertas: [], depois: [],
    itens: d.tarefas.filter((x) => x.focoEm === hoje && !["concluida", "cancelada"].includes(x.status)).slice(0, 3).map((x) => ({ tarefaId: x.id, oQue: "Seguir", porQue: "É foco de hoje.", inicio: null, fim: null })) };
  // os outros dois momentos do dia (3.37) abrem a partir do plano de hoje, pelo botão do cabeçalho
  const momentoDoDia = (acao, modo) => async (pg) => {
    await planoDoDia(PLANO)(pg);
    await pg.locator(`[data-acao=${acao}]`).click();
    if (acao === "fechar-o-dia") await pg.locator("[data-acao=fechar-com-o-copilot]").click(); // 4.5: o fechamento passa pela janela Fechar o dia
    await pg.locator(`[data-slot=assistente][data-modo=${modo}]`).waitFor();
  };
  return [
    // telas (o que abre lista direto nelas)
    { nome: "hoje", ...tela("/") },
    { nome: "barra-superior", ...tela("/", "[data-slot=barra-superior]") },
    { nome: "barra-lateral", ...tela("/", "[data-slot=lateral]") },
    // o Assistente (3.36): começar o dia (o seletor de "Contar sobre outra tarefa") e o plano de hoje (status e menus de cada tarefa do plano)
    { nome: "assistente", rota: "/assistente", escopo: "main", abrir: planoDoDia(null) },
    { nome: "assistente-plano", rota: "/assistente", escopo: "main", abrir: planoDoDia(PLANO) },
    // 3.37: "Atualizar e replanejar" e "Fechar o dia" (o seletor de "Contar sobre outra tarefa" e o menu de cada tarefa da lista)
    { nome: "assistente-durante", rota: "/assistente", escopo: "main", abrir: momentoDoDia("refazer-o-plano", "durante") },
    { nome: "assistente-fim", rota: "/assistente", escopo: "main", abrir: momentoDoDia("fechar-o-dia", "fim") },
    { nome: "tarefas", ...tela("/tarefas") },
    { nome: "tarefas-lote", rota: "/tarefas", escopo: "[data-slot=barra-lote]", abrir: async (pg) => { await pg.locator("[data-slot=pagina] h1").click(); await pg.keyboard.press("Control+a"); await pg.locator("[data-slot=barra-lote]").waitFor(); } },
    { nome: "tarefa", ...tela(`/tarefas/${t.id}`) },
    { nome: "modo-reuniao", ...tela(`/tarefas/${t.id}/reuniao`) },
    { nome: "rotina", ...tela("/rotina") },
    { nome: "rotina-semana", ...tela("/rotina?v=semana") },
    { nome: "banco", ...tela("/rotina?v=banco") },
    { nome: "pendencias", ...tela("/pendencias") },
    // 4.5: escolher vários e a barra de lote (remarcar, passar para)
    { nome: "pendencias-lote", rota: "/pendencias", escopo: "[data-slot=barra-da-selecao]", abrir: async (pg) => { await pg.locator("[data-acao=selecionar-varios]").click(); await pg.locator("[data-slot=escolher-pendencia]").first().click(); await pg.locator("[data-slot=barra-da-selecao] [data-slot=acoes-em-lote]").waitFor(); } },
    { nome: "notas", ...tela("/notas") },
    ...(pagina ? [{ nome: "pagina", ...tela(`/paginas?p=${pagina.id}`) }] : []),
    { nome: "perguntar", ...tela("/perguntar?q=scan") },
    { nome: "prompts", ...tela("/prompts?p=lstpr1") },
    { nome: "prompt-usar", ...tela("/prompts?p=lstpr2&modo=usar") },
    { nome: "prompt-escrever", ...tela("/prompts?p=lstpr2&modo=escrever") },
    { nome: "categorias", ...tela("/categorias") },
    { nome: "categoria", ...tela(`/categorias/${cat.id}`) },
    { nome: "pessoas", ...tela("/pessoas") },
    { nome: "links", ...tela("/links") },
    { nome: "radar", ...tela("/radar") },
    { nome: "diario", ...tela("/diario") },
    { nome: "decisoes", ...tela("/decisoes") },
    { nome: "revisao", ...tela("/revisao") },
    { nome: "relatorios", ...tela("/relatorios") },
    { nome: "busca", ...tela("/busca?q=scan") },
    { nome: "config-dados", ...tela("/configuracoes") },
    { nome: "config-trabalho", ...tela("/configuracoes?aba=trabalho") },
    { nome: "config-aparencia", ...tela("/configuracoes?aba=aparencia") },
    { nome: "personalizar", rota: "/", escopo: "[data-slot=personalizar]", abrir: async (pg) => { await pg.evaluate(() => window.dispatchEvent(new CustomEvent("nexo:personalizar", { detail: {} }))); await pg.locator("[data-slot=personalizar]").waitFor(); await pg.waitForTimeout(500); } },
    // janelas
    { nome: "nova-tarefa", rota: "/", escopo: "dialogo", abrir: evento("nexo:nova-tarefa", { categoriaId: null }) },
    { nome: "registro", rota: `/tarefas/${t.id}`, escopo: "dialogo", abrir: async (pg) => { await pg.locator("[data-slot=timeline-barra]").getByRole("button", { name: /Reunião/ }).first().click(); await pg.locator("[role=dialog]").first().waitFor(); } },
    { nome: "registro-existente", rota: `/tarefas/${t.id}?r=${reg.id}`, escopo: "dialogo", abrir: async (pg) => { await pg.locator(`[data-registro="${reg.id}"], [data-id="${reg.id}"]`).first().hover().catch(() => {}); await pg.locator("[data-slot=registro-menu]").first().click(); await pg.getByRole("menuitem", { name: /Editar/ }).click(); await pg.locator("[role=dialog]").first().waitFor(); } },
    { nome: "link", rota: "/links", escopo: "dialogo", abrir: evento("nexo:criar", { tipo: "link" }) },
    { nome: "pessoa", rota: "/pessoas", escopo: "dialogo", abrir: evento("nexo:criar", { tipo: "pessoa" }) },
    { nome: "time", rota: "/pessoas", escopo: "dialogo", abrir: evento("nexo:criar", { tipo: "time" }) },
    { nome: "categoria-form", rota: "/categorias", escopo: "dialogo", abrir: evento("nexo:criar", { tipo: "categoria" }) },
    { nome: "modelo", rota: "/configuracoes?aba=trabalho", escopo: "dialogo", abrir: evento("nexo:modelo", {}) },
    { nome: "esperando", rota: `/tarefas/${t.id}`, escopo: "dialogo", abrir: evento("nexo:esperando", { tarefaId: t.id }) },
    { nome: "falar-com", rota: `/tarefas/${t.id}`, escopo: "dialogo", abrir: evento("nexo:assunto", { tarefaId: t.id }) },
    { nome: "mover-registro", rota: `/tarefas/${t.id}`, escopo: "dialogo", abrir: evento("nexo:mover-ou-juntar", { tipo: "mover", tarefaId: t.id, registroId: reg.id }) },
    { nome: "juntar", rota: `/tarefas/${t.id}`, escopo: "dialogo", abrir: evento("nexo:mover-ou-juntar", { tipo: "juntar", tarefaId: t.id }) },
    { nome: "planejar-dia", rota: "/", escopo: "dialogo", abrir: evento("nexo:planejar-dia", {}) },
    { nome: "planejar-dia-focos", rota: "/", escopo: "dialogo", abrir: evento("nexo:planejar-dia", { etapa: 1, jeito: "eu" }) },
    { nome: "fechar-dia", rota: "/", escopo: "dialogo", abrir: evento("nexo:fechar-dia", {}) },
    { nome: "bloco", rota: "/rotina", escopo: "dialogo", abrir: async (pg) => { await pg.locator("[data-slot=novo-bloco]").click(); await pg.locator("[role=dialog]").first().waitFor(); } },
    { nome: "dia-padrao", rota: "/rotina", escopo: "dialogo", abrir: async (pg) => { await pg.locator("[data-slot=abrir-dia-padrao]").click(); await pg.locator("[role=dialog]").first().waitFor(); } },
    { nome: "folga", rota: "/rotina?v=banco", escopo: "dialogo", abrir: async (pg) => { await pg.locator("[data-slot=marcar-ferias]").click(); await pg.locator("[role=dialog]").first().waitFor(); } },
    { nome: "jornada", rota: "/rotina", escopo: "dialogo", abrir: async (pg) => { await pg.locator("[data-slot=abrir-config-jornada]").click(); await pg.locator("[role=dialog]").first().waitFor(); } },
    { nome: "ajustar-ponto", rota: "/rotina", escopo: "dialogo", abrir: async (pg) => { await pg.locator("[data-slot=ajustar-horarios]").click(); await pg.locator("[role=dialog]").first().waitFor(); } },
    ...(pagina ? [{ nome: "baixar-paginas", rota: `/paginas?p=${pagina.id}`, escopo: "dialogo", abrir: evento("nexo:baixar-paginas", [pagina.id]) }] : []),
    { nome: "novo-prompt", rota: "/prompts?p=lstpr1", escopo: "dialogo", abrir: async (pg) => { await pg.locator("[data-slot=novo-prompt]").click(); await pg.locator("[role=dialog]").first().waitFor(); } },
    { nome: "melhorar-prompt", rota: "/prompts?p=lstpr1", escopo: "dialogo", abrir: async (pg) => { await pg.locator("[data-slot=melhorar-prompt]").click(); await pg.locator("[role=dialog]").first().waitFor(); } },
    { nome: "criar-prompt-copilot", rota: "/prompts?p=lstpr1", escopo: "dialogo", abrir: async (pg) => { await pg.locator("[data-slot=menu-da-biblioteca]").click(); await pg.getByRole("menuitem", { name: "Criar com o Copilot" }).click(); await pg.locator("[role=dialog]").first().waitFor(); } },
    { nome: "importar-prompts", rota: "/prompts?p=lstpr1", escopo: "dialogo", abrir: async (pg) => { await pg.locator("[data-slot=menu-da-biblioteca]").click(); await pg.locator("[data-slot=importar-prompts]").click(); await pg.locator("[role=dialog]").first().waitFor(); } },
    // os assistentes do Copilot (3.35): as três janelas como abrem e a da semana com uma resposta colada, para os seletores de dia entrarem
    { nome: "assistente-limpar", rota: "/pendencias", escopo: "dialogo", abrir: evento("nexo:assistente", { tipo: "limpar" }) },
    { nome: "assistente-destravar", rota: `/tarefas/${t.id}`, escopo: "dialogo", abrir: evento("nexo:assistente", { tipo: "destravar", tarefaId: t.id }) },
    { nome: "assistente-quebrar", rota: `/tarefas/${t.id}`, escopo: "dialogo", abrir: evento("nexo:assistente", { tipo: "quebrar", tarefaId: t.id }) },
    {
      nome: "assistente-semana", rota: "/", escopo: "dialogo",
      abrir: async (pg) => {
        await evento("nexo:assistente", { tipo: "semana" })(pg);
        const j = pg.locator("[role=dialog]", { has: pg.locator("[data-slot=planejar-semana]") });
        await j.getByRole("radio", { name: "Semana que vem" }).click();
        await j.getByRole("button", { name: "Ver", exact: true }).click();
        const prompt = await j.locator("[data-slot=previa-prompt]").innerText();
        await j.getByRole("button", { name: "Esconder", exact: true }).click();
        const ref = (/"ref": "([^"]+)"/.exec(prompt) || [])[1];
        const dias = [...prompt.split("=== DIAS A PLANEJAR ===")[1].split("===")[0].matchAll(/^(\d{4}-\d{2}-\d{2}) /gm)].map((m) => m[1]);
        const resposta = { nexo: "semana", ref, resumo: "Plano de teste.", dias: [{ data: dias[0], foco: [{ tarefa: "T1", o_que_fazer: "Começar", por_que: "É a primeira." }, { tarefa: "T2", o_que_fazer: "Seguir", por_que: "Vem depois." }] }], fica_para_depois: [], riscos: [] };
        await j.locator("[data-slot=resposta-do-assistente]").fill("```json\n" + JSON.stringify(resposta) + "\n```");
        await j.locator("[data-slot=foco-planejado]").first().waitFor();
      },
    },
    // revisar a semana com o Copilot (3.38): a janela como abre (o seletor do limite, quando o prompt passa dele)
    { nome: "assistente-revisao", rota: "/revisao", escopo: "dialogo", abrir: evento("nexo:assistente", { tipo: "revisao" }) },
    { nome: "importar-pessoas", rota: "/pessoas", escopo: "dialogo", abrir: async (pg) => { await pg.getByRole("button", { name: /Importar do Outlook/ }).first().click(); await pg.locator("[role=dialog]").first().waitFor(); } },
  ].filter((c) => !filtro || filtro.split(",").some((f) => (filtro.includes(",") ? c.nome === f : c.nome.includes(f))));
}

// ---------- abrir um gatilho, medir e fechar ----------

async function abrirGatilho(pg, g) {
  const alvo = pg.locator(`[data-lista-n="${g.n}"]`);
  if (!(await alvo.count())) return false;
  if (g.tipo === "clique") await alvo.click({ timeout: 4000 });
  else if (g.tipo === "foco") { await alvo.click({ timeout: 4000 }); await pg.keyboard.type("a"); await pg.keyboard.press("Backspace"); }
  else return false;
  await pg.waitForTimeout(350);
  return true;
}

async function medirAgora(pg) {
  return pg.evaluate(MEDIR, await pg.evaluate(() => [...document.querySelectorAll("[data-medida]")].map((e) => e.getAttribute("data-medida"))).catch(() => []));
}

(async () => {
  let dados = await pedir("/api/dados");
  if (!dados.tarefas?.length) {
    console.error("A pasta de dados do servidor está vazia. Rode antes: NEXO_URL=" + B + " node testes/semear.mjs");
    process.exit(2);
  }
  await alongar(dados);
  dados = await pedir("/api/dados");

  let navegador;
  for (const channel of [undefined, "chrome", "msedge"]) {
    try { navegador = await chromium.launch({ args: ["--no-sandbox"], channel }); break; } catch {}
  }
  if (!navegador) throw new Error("Não achei Chromium, Chrome nem Edge para abrir.");
  const ctx = await navegador.newContext({ viewport: { width: 1366, height: 768 }, locale: "pt-BR" });
  await ctx.addInitScript(([h, v]) => {
    try {
      localStorage.setItem("nexo:rotina", JSON.stringify({ ultimoPlanejamento: h, ultimaRevisao: h, abrirSozinho: false }));
      localStorage.setItem("nexo:novidadesVistas", JSON.stringify(v));
      localStorage.setItem("nexo:boasVindas", JSON.stringify("feito"));
      localStorage.setItem("nexo:tarefaMaisOpcoes", JSON.stringify(true));
      // Sem os avisos da rotina: o aviso de um bloco acabando aparece conforme a hora em que o teste roda e cobre o canto da tela.
      localStorage.setItem("nexo:jornadaAvisos", JSON.stringify(false));
    } catch {}
  }, [hoje, VERSAO]);
  const pg = await ctx.newPage();
  pg.setDefaultTimeout(8000);

  const relatorio = [];
  let medidas = 0;
  let rolagens = 0;
  for (const c of contextos(dados)) {
    // abre o contexto do zero: a tela e, se for o caso, a janela; devolve os gatilhos marcados
    const preparar = async () => {
      await pg.goto(B + c.rota);
      await pg.locator("[data-slot=pagina]").first().waitFor({ timeout: 15000 }).catch(() => {});
      await pg.waitForTimeout(500);
      if (c.abrir) await c.abrir(pg);
      if (c.escopo === "dialogo") await pg.evaluate(() => { for (const d of document.querySelectorAll("[role=dialog], [role=alertdialog]")) d.setAttribute("data-lista-dialogo", ""); });
      await pg.waitForTimeout(300);
      // abre o que está recolhido (seções do formulário, "Mais opções"), para os campos de dentro entrarem
      for (let i = 0; i < 6; i++) {
        const abriu = await pg.evaluate((sel) => {
          const escopo = sel === "dialogo" ? [...document.querySelectorAll("[data-lista-dialogo]")].pop() : document.querySelector(sel);
          const b = escopo && [...escopo.querySelectorAll("button[data-state=closed][aria-controls]:not([aria-haspopup])")].find((x) => x.getBoundingClientRect().height > 0);
          if (b) { b.click(); return true; }
          return false;
        }, c.escopo);
        if (!abriu) break;
        await pg.waitForTimeout(250);
      }
      return pg.evaluate(MARCAR, c.escopo);
    };
    let gatilhos;
    try { gatilhos = await preparar(); } catch (e) { relatorio.push({ c: c.nome, g: "(abrir)", problemas: [`não abriu: ${String(e.message).split("\n")[0]}`] }); continue; }
    if (!gatilhos) { relatorio.push({ c: c.nome, g: "(abrir)", problemas: ["o lugar não apareceu"] }); continue; }
    const nGatilhos = gatilhos.length;
    for (let i = 0; i < nGatilhos; i++) {
      let g = gatilhos[i];
      // o lugar mudou (uma janela fechou, a tela trocou)? abre de novo e acha o mesmo gatilho pela posição
      const ok = await pg.locator(`[data-lista-n="${g.n}"]`).count().catch(() => 0);
      if (!ok || (c.escopo === "dialogo" && !(await pg.locator("[data-lista-dialogo]").count()))) {
        gatilhos = (await preparar().catch(() => null)) || [];
        g = gatilhos[i];
        if (!g) continue;
      }
      const medir = async (rotulo) => {
        const m = await medirAgora(pg).catch(() => ({ listas: [], dialogoNovo: false }));
        for (const l of m.listas) {
          medidas++;
          // lista comprida: a roda do mouse tem que rolar (dentro de uma janela, o Radix bloqueia a roda fora dela)
          if (l.rolagem && !l.problemas.length) {
            // lista que já abre no fim (o seletor de hora vazio abre na hora de agora: depois das 20h, a coluna das
            // horas nasce rolada até o fim) volta ao começo antes, senão a roda não teria para onde rolar
            const antes = await pg.evaluate((id) => {
              const e = document.querySelector(`[data-rolagem="${id}"]`);
              if (!e) return -1;
              if (e.scrollTop > 0 && e.scrollTop >= e.scrollHeight - e.clientHeight - 2) e.scrollTop = 0;
              return e.scrollTop;
            }, l.rolagem.id);
            await pg.mouse.move(l.rolagem.x, l.rolagem.y);
            await pg.mouse.wheel(0, 240);
            await pg.waitForTimeout(250);
            const depois = await pg.evaluate((id) => document.querySelector(`[data-rolagem="${id}"]`)?.scrollTop ?? -1, l.rolagem.id);
            rolagens++;
            if (antes >= 0 && depois >= 0 && depois <= antes) l.problemas.push("a roda do mouse não rola a lista");
            await pg.evaluate((id) => { const e = document.querySelector(`[data-rolagem="${id}"]`); if (e) e.scrollTop = 0; }, l.rolagem.id).catch(() => {});
          }
          if (l.problemas.length) {
            const foto = path.join(SAIDA, `${c.nome}-${relatorio.length}.png`);
            await pg.screenshot({ path: foto }).catch(() => {});
            relatorio.push({ c: c.nome, g: rotulo, problemas: l.problemas, foto, lista: `${l.tipo}, ${l.opcoes} opções, ${l.altura}px` });
          }
        }
        return m;
      };
      // o Esc tem que fechar só a lista: numa janela, ela continua aberta (o Esc do Radix vem antes do campo)
      const conferirEsc = async (rotulo, m) => {
        if (c.escopo !== "dialogo" || !m.listas.length) return;
        await pg.waitForTimeout(200);
        if (!(await pg.locator("[data-lista-dialogo][data-state=open]").count()))
          relatorio.push({ c: c.nome, g: rotulo, problemas: ["o Esc fechou a janela inteira, não só a lista"] });
      };
      try {
        if (g.tipo === "editor") {
          for (const tecla of ["/", "@", "#"]) {
            const rotulo = `editor "${g.nome.slice(0, 30)}" ${tecla}`;
            await pg.locator(`[data-lista-n="${g.n}"]`).click({ timeout: 4000 });
            await pg.keyboard.press("Control+End");
            await pg.keyboard.press("Enter");
            await pg.keyboard.type(tecla);
            await pg.waitForTimeout(400);
            const m = await medir(rotulo);
            await pg.keyboard.press("Escape");
            await conferirEsc(rotulo, m);
            if (c.escopo === "dialogo" && !(await pg.locator("[data-lista-dialogo][data-state=open]").count())) break;
            await pg.keyboard.press("Backspace");
            await pg.keyboard.press("Backspace");
          }
          continue;
        }
        if (!(await abrirGatilho(pg, g))) continue;
        const rotulo = `${g.tipo} "${g.nome}"`;
        const m = await medir(rotulo);
        // um menu com submenus: abre cada submenu também
        const subs = await pg.locator("[data-radix-popper-content-wrapper] [role=menuitem][aria-haspopup=menu]").count().catch(() => 0);
        for (let s = 0; s < subs; s++) {
          const sub = pg.locator("[data-radix-popper-content-wrapper] [role=menuitem][aria-haspopup=menu]").nth(s);
          const nomeSub = ((await sub.innerText().catch(() => "")) || "").trim().slice(0, 30);
          await sub.hover().catch(() => {});
          await pg.keyboard.press("ArrowRight").catch(() => {});
          await pg.waitForTimeout(350);
          await medir(`${rotulo} > "${nomeSub}"`);
          await pg.keyboard.press("ArrowLeft").catch(() => {});
          await pg.waitForTimeout(150);
        }
        // um Esc só: fecha a lista ou, se o gatilho abriu outra janela, essa janela (os gatilhos dela são de outro contexto)
        await pg.keyboard.press("Escape");
        await pg.waitForTimeout(150);
        if (!m.dialogoNovo) await conferirEsc(rotulo, m);
      } catch (e) {
        if (process.env.NEXO_LISTAS_DEPURAR) console.error(e.message);
        const linhas = String(e.message).replace(/\x1b\[[0-9;]*m/g, "").split("\n");
        const ultima = [...linhas].reverse().find((l) => /^\s*-/.test(l));
        relatorio.push({ c: c.nome, g: `${g.tipo} "${g.nome}"`, problemas: [`não consegui abrir: ${linhas[0].slice(0, 100)}${ultima ? ` (${ultima.trim().slice(2, 160)})` : ""}`], aviso: true });
        await pg.keyboard.press("Escape").catch(() => {});
      }
    }
    console.log(`${c.nome}: ${nGatilhos} gatilhos`);
  }
  await navegador.close();

  const ruins = relatorio.filter((r) => !r.aviso);
  const avisos = relatorio.filter((r) => r.aviso);
  const linhas = [];
  for (const r of ruins) linhas.push(`FALHA ${r.c} / ${r.g}${r.lista ? ` (${r.lista})` : ""}: ${r.problemas.join("; ")}${r.foto ? `\n      foto: ${r.foto}` : ""}`);
  for (const r of avisos) linhas.push(`aviso ${r.c} / ${r.g}: ${r.problemas.join("; ")}`);
  fs.writeFileSync(path.join(SAIDA, "relatorio.txt"), linhas.join("\n") + "\n");
  console.log("\n" + linhas.join("\n"));
  console.log(`\n${medidas} listas medidas (${rolagens} compridas, roladas com a roda do mouse), ${ruins.length} com problema, ${avisos.length} gatilhos que não abriram. Relatório em ${path.join(SAIDA, "relatorio.txt")}`);
  process.exit(ruins.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
