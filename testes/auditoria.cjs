// Auditoria visual (3.24): abre cada tela em 1366x768, nos dois temas, e mede o que dá para medir sem olho humano.
// Também abre as janelas e os painéis de uso mais comum (nova tarefa, ajuda, paleta, perfis, Personalizar, sino, começar e fechar o dia nos dois jeitos, baixar páginas, novo prompt, os assistentes do Copilot (com a revisão da semana, 3.38) e, no Assistente, a etapa do Copilot e a prévia do dia com uma resposta colada, de manhã, durante o dia e no fim dele).
//
// O que acusa, em cada tela:
//   - rolagem horizontal da página e barra superior transbordando (o sino e o "Mais" ficariam cortados);
//   - atributo title (dica nativa do navegador, proibida: use Dica);
//   - botão, link ou campo sem nome acessível;
//   - título da tela cortado, travessão no texto, imagem sem alt;
//   - texto com contraste abaixo de 4,5:1 (3:1 no texto grande), medido contra o fundo de verdade;
//   - erro de script ou de console.
// O texto por cima do céu da tela Hoje (horizonte do dia, 4.0) é medido à parte, na foto: ver medirOCeu().
// Fundo com gradiente ou imagem e texto esmaecido de propósito (opacidade) ficam de fora: não dá para medir.
// É uma régua, não um teste de comportamento: o que ela não vê (alinhamento, hierarquia, gosto) continua pedindo as fotos.
//
// Uso (num servidor de teste, NUNCA no de uso diário), com o cenário de testes/semear.mjs numa pasta descartável:
//   NEXO_URL=http://127.0.0.1:3312 node testes/auditoria.cjs [trecho do nome da tela | abertos]
// As fotos e o relatorio.txt vão para NEXO_AUDITORIA_SAIDA (padrão: uma pasta "nexo-auditoria" na pasta temporária do sistema).
// Sai com código 1 se houver algum achado. Precisa do Playwright para Node, achado por NODE_PATH, como o e2e.
const { chromium } = require("playwright");
const fs = require("fs");
const os = require("os");
const path = require("path");

const B = process.env.NEXO_URL;
if (!B || /:3210(\D|$)/.test(B)) {
  console.error("Informe NEXO_URL com o endereço de um servidor de teste (nunca o 3210, que é o de uso diário).");
  process.exit(2);
}
const SAIDA = process.env.NEXO_AUDITORIA_SAIDA || path.join(os.tmpdir(), "nexo-auditoria");
fs.mkdirSync(SAIDA, { recursive: true });
const filtro = process.argv[2] || "";
// a versão das novidades que o app tem agora: marcada como vista, para o aviso de novidades não cobrir a tela
const VERSAO = (fs.readFileSync(path.join(__dirname, "..", "components", "shell", "Novidades.tsx"), "utf8").match(/VERSAO_NOVIDADES = "([^"]+)"/) || [])[1] || "";

const hoje = (() => { const d = new Date(); const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; })();

// Leva o "Começar o dia" do Assistente até a etapa do Copilot, contando algo sobre a primeira tarefa da lista de conferir.

// A caixa do agente (3.45) cheia, pela própria página (ligar a porta e trocar o modo só valem vindos da tela): uma
// mudança gravada direto (para "fez hoje"), uma pergunta com opções e, no modo em que o agente só propõe, duas propostas.
async function encherACaixa(pg) {
  await pg.evaluate(async () => {
    const J = { "Content-Type": "application/json" };
    const p = (u, c) => fetch(u, { method: "POST", headers: J, body: JSON.stringify(c) }).then((r) => r.json());
    const agente = (ferramenta, argumentos) => p("/api/agente", { ferramenta, argumentos, agente: "Agente de exemplo" });
    await p("/api/agente/atividade", { acao: "ligar" });
    const caixa = await (await fetch("/api/agente/caixa")).json();
    if (caixa.pendentes.filter((i) => i.tipo === "proposta").length >= 2) return;
    await p("/api/agente/atividade", { acao: "modo", modo: "direto" });
    await agente("anotar", { texto: "Anotação deixada pelo agente, para a auditoria." });
    await agente("perguntar_ao_dono", {
      pergunta: "O squad de Cartões pediu para entrar no piloto. Onde guardo isso?", contexto: "Pedido feito na conversa de hoje, sem data combinada.",
      opcoes: [{ rotulo: "Criar uma tarefa", ferramenta: "criar_tarefa", argumentos: { titulo: "Cartões no piloto" } }, { rotulo: "Anotar numa folha", ferramenta: "anotar", argumentos: { texto: "Cartões quer entrar no piloto." } }, { rotulo: "Deixar para depois" }],
    });
    await p("/api/agente/atividade", { acao: "modo", modo: "propor" });
    await agente("criar_tarefa", { titulo: "Preparar o treinamento do squad de Cartões", prioridade: 6, passos: ["Reservar a sala", "Mandar o convite"] });
    await agente("anotar", { texto: "Lembrar de pedir a lista de participantes." });
  });
}
async function esvaziarACaixa(pg) {
  await pg.evaluate(async () => {
    const J = { "Content-Type": "application/json" };
    const p = (u, c) => fetch(u, { method: "POST", headers: J, body: JSON.stringify(c) }).then((r) => r.json());
    await p("/api/agente/caixa", { acao: "recusar_todas" });
    const caixa = await (await fetch("/api/agente/caixa")).json();
    for (const i of caixa.pendentes) if (i.tipo === "pergunta") await p("/api/agente/caixa", { acao: "dispensar", id: i.id });
    await p("/api/agente/atividade", { acao: "modo", modo: "direto" });
    await p("/api/agente/atividade", { acao: "desligar" });
  });
}

async function irAoCopilotDoDia(pg) {
  await pg.goto(B + "/assistente");
  const tela = pg.locator("[data-slot=assistente][data-modo=comecar]");
  await tela.waitFor();
  await tela.locator("[data-slot=conferir-texto]").first().fill("O time respondeu e pediu mais uma semana.");
  await tela.locator("[data-acao=ir-ao-copilot]").click();
  await tela.locator("[data-etapa='2'][data-estado=atual]").waitFor();
  return tela;
}

// Desde a 3.44 o plano e o fechamento moram na pasta (assistente.json) e o navegador é espelho: para um estado posto
// só no localStorage valer, a pasta tem que estar sem eles.
const esvaziarAssistente = async (pg) => { const d = await (await pg.request.get(B + "/api/dados")).json(); if ((d.assistente?.items ?? []).length) await pg.request.put(B + "/api/assistente", { headers: { "Content-Type": "application/json" }, data: { items: [], revEsperada: d.assistente.rev } }); };

// Do plano de hoje guardado, abre "Atualizar e replanejar" ou "Fechar o dia" (3.37) e leva até a etapa do Copilot.
// Devolve a tela e o prompt, de onde saem a conferência e os códigos das tarefas.
async function irAoCopilotComPlano(pg, plano, acao, momento) {
  await pg.goto(B + "/assistente");
  await pg.evaluate((p) => localStorage.setItem("nexo:planoDoDia", JSON.stringify(p)), plano);
  await pg.reload();
  await pg.locator("[data-slot=assistente][data-modo=plano]").waitFor();
  await pg.locator(`[data-acao=${acao}]`).click();
  if (acao === "fechar-o-dia") await pg.locator("[data-acao=fechar-com-o-copilot]").click(); // 4.5: o fechamento passa pela janela Fechar o dia
  const tela = pg.locator(`[data-slot=assistente][data-modo=${momento}]`);
  await tela.waitFor();
  await tela.locator("[data-slot=outras-coisas]").fill("Pediram um levantamento para hoje e ele passou na frente.");
  await tela.locator("[data-acao=ir-ao-copilot]").click();
  await tela.locator("[data-etapa='2'][data-estado=atual]").waitFor();
  await tela.getByRole("button", { name: "Ver", exact: true }).click();
  const prompt = await tela.locator("[data-slot=previa-prompt]").innerText();
  await tela.getByRole("button", { name: "Esconder", exact: true }).click();
  return { tela, prompt, ref: (/"ref": "([^"]+)"/.exec(prompt) || [])[1], codigo: (titulo) => (new RegExp(`\\[(T\\d+)\\] ${titulo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).exec(prompt) || [])[1] };
}

// A auditoria roda dentro da página. Só mede: não muda nada.
const AUDITORIA = () => {
  const visivel = (e) => {
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const s = getComputedStyle(e);
    if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0) return false;
    return true;
  };
  const onde = (e) => {
    const slot = e.closest("[data-slot]")?.getAttribute("data-slot") || "";
    return `${e.tagName.toLowerCase()}${slot ? `[${slot}]` : ""} "${(e.innerText || e.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 50)}"`;
  };
  const achados = [];
  // 1. rolagem horizontal da página
  if (document.documentElement.scrollWidth > innerWidth + 1) achados.push(`rolagem horizontal: ${document.documentElement.scrollWidth} > ${innerWidth}`);
  // 1b. a barra superior não pode transbordar (o sino e o Mais ficariam cortados)
  const barraTopo = document.querySelector("[data-slot=barra-superior]");
  if (barraTopo && barraTopo.scrollWidth > barraTopo.clientWidth + 1) achados.push(`barra superior transborda: ${barraTopo.scrollWidth} > ${barraTopo.clientWidth}`);
  // 2. dica nativa do navegador (atributo title) é proibida
  for (const e of document.querySelectorAll("[title]")) if (e.tagName !== "IFRAME" && visivel(e)) achados.push(`atributo title: ${onde(e)}`);
  // 3. controle sem nome acessível
  for (const e of document.querySelectorAll("button, a[href], [role=button], [role=switch], [role=checkbox], input, textarea, select")) {
    if (!visivel(e) || e.closest("[aria-hidden=true]")) continue;
    const nome = (e.getAttribute("aria-label") || "").trim() || (e.getAttribute("aria-labelledby") ? "x" : "") || (e.innerText || "").trim() || (e.getAttribute("placeholder") || "").trim() || (e.labels && e.labels.length ? "x" : "") || (e.querySelector("img[alt]:not([alt=''])") ? "x" : "");
    if (!nome && e.getAttribute("type") !== "hidden" && e.getAttribute("tabindex") !== "-1") achados.push(`sem nome acessível: ${onde(e)} ${e.outerHTML.slice(0, 90)}`);
  }
  // 4. título da tela cortado
  for (const e of document.querySelectorAll("[data-slot=pagina] h1")) if (visivel(e) && e.scrollWidth > e.clientWidth + 1) achados.push(`título cortado: ${onde(e)}`);
  // 5. travessão no texto da interface
  const texto = document.body.innerText;
  const i = texto.indexOf("—");
  if (i >= 0) achados.push(`travessão no texto: "...${texto.slice(Math.max(0, i - 30), i + 30).replace(/\s+/g, " ")}..."`);
  // 6. imagem sem alt
  for (const e of document.querySelectorAll("img:not([alt])")) if (visivel(e)) achados.push(`imagem sem alt: ${onde(e)}`);
  // 7. contraste dos selos e do texto pequeno: cor do texto contra o fundo de verdade (composto pelos ancestrais)
  const tela = document.createElement("canvas");
  tela.width = tela.height = 1;
  const ctx = tela.getContext("2d", { willReadFrequently: true });
  const rgba = (cor) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = "#000"; ctx.fillStyle = cor; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const sobre = (cima, baixo) => { const a = cima[3]; return [cima[0] * a + baixo[0] * (1 - a), cima[1] * a + baixo[1] * (1 - a), cima[2] * a + baixo[2] * (1 - a), 1]; };
  const fundoDe = (e) => {
    const pilha = [];
    for (let x = e; x; x = x.parentElement) {
      const s = getComputedStyle(x);
      if (s.backgroundImage && s.backgroundImage !== "none") return null; // gradiente ou imagem: não dá para medir
      const c = rgba(s.backgroundColor);
      if (c[3] > 0) pilha.push(c);
      if (c[3] >= 0.999) break;
    }
    let base = [255, 255, 255, 1];
    for (const c of pilha.reverse()) base = sobre(c, base);
    return base;
  };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const baixos = new Map();
  const caminhante = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = caminhante.nextNode(); n; n = caminhante.nextNode()) {
    const t = n.nodeValue.trim();
    const e = n.parentElement;
    if (t.length < 2 || !e || !visivel(e) || e.closest("[aria-hidden=true], [disabled], [aria-disabled=true], [data-disabled], .sr-only, kbd")) continue;
    if (e.closest("[data-slot=barra-superior][data-ceu], [data-slot=cabecalho-texto]") && document.querySelector("[data-slot=horizonte]")) continue; // por cima do céu: medirOCeu()
    const s = getComputedStyle(e);
    let op = 1;
    for (let x = e; x; x = x.parentElement) op *= Number(getComputedStyle(x).opacity);
    if (op < 0.99) continue; // texto esmaecido de propósito (concluído, desligado)
    const fundo = fundoDe(e);
    if (!fundo) continue;
    const cor = sobre(rgba(s.color), fundo);
    const a = lum(cor), b = lum(fundo);
    const razao = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const grande = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && Number(s.fontWeight) >= 700);
    if (razao < (grande ? 3 : 4.5)) {
      const chave = `${e.closest("[data-slot]")?.getAttribute("data-slot") || e.tagName}|${s.color}|${Math.round(razao * 10) / 10}`;
      if (!baixos.has(chave)) baixos.set(chave, `contraste ${razao.toFixed(2)}:1 (${s.fontSize}): ${onde(e)}`);
    }
  }
  achados.push(...[...baixos.values()].slice(0, 12));
  return achados;
};

// O céu muda de cor com a hora, e o texto fica por cima de um desenho, então a conta é na foto: acerta o relógio da
// página em cada hora, guarda a cor de cada texto, apaga os textos, fotografa e compara com o que ficou atrás (o
// pixel mais desfavorável, fora os 5% extremos: estrelas e bordas).
const HORAS_DO_CEU = ["03:10", "06:15", "08:20", "10:30", "14:30", "17:20", "18:30", "20:15"];
async function medirOCeu(navegador, tema, hora) {
  const ctx = await navegador.newContext({ viewport: { width: 1366, height: 768 }, locale: "pt-BR" });
  await ctx.addInitScript(([t, v]) => {
    localStorage.setItem("nexo:tema", JSON.stringify(t));
    localStorage.setItem("nexo:novidadesVistas", JSON.stringify(v));
    localStorage.setItem("nexo:boasVindas", JSON.stringify("feito"));
    localStorage.setItem("nexo:jornadaAvisos", JSON.stringify(false));
    localStorage.setItem("nexo:rotina", JSON.stringify({ ultimoPlanejamento: "", ultimaRevisao: "", abrirSozinho: false }));
  }, [tema, VERSAO]);
  const pg = await ctx.newPage();
  try {
    const d = new Date();
    d.setHours(Number(hora.slice(0, 2)), Number(hora.slice(3)), 0, 0);
    await pg.clock.install({ time: d });
    await pg.goto(B + "/");
    await pg.locator("[data-slot=horizonte]").waitFor();
    await pg.clock.runFor(2500);
    await pg.addStyleTag({ content: "*,*::before,*::after{transition:none!important}" });
    await pg.waitForTimeout(400);
    const textos = await pg.evaluate(() => {
      const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const lista = [];
      for (const raiz of document.querySelectorAll("[data-slot=barra-superior], [data-slot=cabecalho-texto], [data-slot=horizonte]")) {
        const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) {
          const e = n.parentElement;
          const f = document.createRange();
          f.selectNodeContents(n);
          const q = f.getBoundingClientRect();
          if (n.nodeValue.trim().length < 2 || q.width < 2 || q.height < 4 || e.closest(".sr-only, kbd")) continue;
          const s = getComputedStyle(e);
          c.clearRect(0, 0, 1, 1); c.fillStyle = s.color; c.fillRect(0, 0, 1, 1);
          lista.push({ texto: n.nodeValue.trim().slice(0, 40), x: q.x, y: q.y, w: q.width, h: q.height, cor: [...c.getImageData(0, 0, 1, 1).data], grande: parseFloat(s.fontSize) >= 24 });
        }
      }
      return lista;
    });
    await pg.addStyleTag({ content: "*{-webkit-text-fill-color:transparent!important;text-shadow:none!important}" });
    await pg.waitForTimeout(150);
    const foto = (await pg.screenshot()).toString("base64");
    return await pg.evaluate(async ([foto, textos]) => {
      const im = new Image();
      im.src = "data:image/png;base64," + foto;
      await im.decode();
      const tela = document.createElement("canvas");
      tela.width = im.width; tela.height = im.height;
      const c = tela.getContext("2d", { willReadFrequently: true });
      c.drawImage(im, 0, 0);
      const lum = (p) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(p[0]) + 0.7152 * f(p[1]) + 0.0722 * f(p[2]); };
      const achados = [];
      if (textos.length < 12) achados.push(`o céu tem só ${textos.length} textos para medir`);
      for (const t of textos) {
        const d = c.getImageData(Math.max(0, Math.floor(t.x)), Math.floor(t.y), Math.ceil(t.w), Math.ceil(t.h)).data;
        const razoes = [];
        for (let i = 0; i < d.length; i += 16) {
          const fundo = [d[i], d[i + 1], d[i + 2]], op = t.cor[3] / 255;
          const a = lum(t.cor.slice(0, 3).map((v, j) => v * op + fundo[j] * (1 - op))), b = lum(fundo);
          razoes.push((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
        }
        const razao = razoes.sort((x, y) => x - y)[Math.floor(razoes.length * 0.05)];
        if (razao < (t.grande ? 3 : 4.5)) achados.push(`contraste ${razao.toFixed(2)}:1 por cima do céu: "${t.texto}"`);
      }
      return achados;
    }, [foto, textos]);
  } catch (e) { return [`não mediu: ${String(e.message).split("\n")[0]}`]; } finally { await ctx.close(); }
}

(async () => {
  const dados = await (await fetch(B + "/api/dados")).json();
  if (!dados.tarefas || !dados.tarefas.length) {
    console.error("A pasta de dados do servidor está vazia. Rode antes: NEXO_URL=" + B + " node testes/semear.mjs");
    process.exit(2);
  }
  // Chromium do Playwright; sem ele, o Chrome; sem ele, o Edge (como no e2e)
  let navegador;
  for (const channel of [undefined, "chrome", "msedge"]) {
    try { navegador = await chromium.launch({ args: ["--no-sandbox"], channel }); break; } catch {}
  }
  if (!navegador) throw new Error("Não achei Chromium, Chrome nem Edge para abrir.");
  const cat = (dados.categorias.items || dados.categorias)[0];
  const tarefa = dados.tarefas.find((t) => t.id === "tdemo1") || dados.tarefas[0];
  const pessoa = ((dados.pessoas && dados.pessoas.items) || [])[0];
  const abertas = dados.tarefas.filter((t) => !["concluida", "cancelada"].includes(t.status));
  const noFoco = abertas.filter((t) => t.focoEm === hoje);
  const foraDoFoco = abertas.filter((t) => t.focoEm !== hoje);
  const PLANO_DO_DIA = {
    v: 1, data: hoje, feitoEm: new Date().toISOString(), resumo: "O onboarding vence em dois dias: comece por ele. A trilha pode esperar a tarde.",
    alertas: ["A tarde tem pouco tempo livre."],
    itens: [...noFoco.slice(0, 2), ...foraDoFoco.slice(0, 1)].map((t, i) => ({ tarefaId: t.id, oQue: "Fechar o que está em aberto e registrar o resultado.", porQue: "É o que vence primeiro.", inicio: i === 0 ? "22:00" : null, fim: i === 0 ? "22:45" : null })),
    depois: foraDoFoco.slice(1, 2).map((t) => ({ tarefaId: t.id, motivo: "Não tem prazo esta semana." })),
  };
  // o dia fechado com o Copilot (3.37): o resumo, o que foi levado para o próximo dia e a daily
  const diaAntes = (() => { const d = new Date(); d.setDate(d.getDate() - 1); const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; })();
  const diaDepois = (() => { const d = new Date(); d.setDate(d.getDate() + 1); const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; })();
  const FECHAMENTO = {
    v: 1, data: hoje, proximo: diaDepois, feitoEm: new Date().toISOString(), resumo: "Dia de entrega: o que vencia hoje saiu. O onboarding ficou para amanhã.",
    daily: { fiz: ["Fechei a revisão que vencia hoje", "Mandei o levantamento pedido"], vouFazer: ["Agendar a sessão de triagem"], impedimentos: ["A janela de manutenção segue sem data"] },
    amanha: abertas.slice(0, 2).map((t) => ({ tarefaId: t.id, oQue: "Retomar de onde parou.", porQue: "Ficou de fora hoje e o prazo está perto." })),
    depois: abertas.slice(2, 3).map((t) => ({ tarefaId: t.id, motivo: "Continua bloqueada." })),
  };
  // a revisão da semana guardada (3.38): o que andou, o que emperrou e o que mudar, na abertura da tela Revisão
  const seteAntes = (() => { const d = new Date(); d.setDate(d.getDate() - 6); const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; })();
  const REVISAO = {
    v: 1, de: seteAntes, ate: hoje, feitaEm: new Date().toISOString(), resumo: "Semana de entregas pequenas e uma frente parada esperando retorno.",
    andou: abertas.slice(0, 2).map((t) => ({ tarefaId: t.id, oQue: "Avançou com dois registros e um passo concluído." })),
    emperrou: abertas.slice(2, 4).map((t) => ({ tarefaId: t.id, porQue: "Ficou a semana toda sem registro.", sugestao: "Pedir a data da janela para o time de plataforma" })),
    mudar: [{ oQue: "Fechar o dia também na sexta", porQue: "Foi o dia que ficou sem fechamento." }, { oQue: "Cobrar retorno no terceiro dia", porQue: "Duas esperas passaram de uma semana." }],
    sobreOCombinado: "Do que foi combinado na revisão anterior, o planejamento de manhã aconteceu em quatro dos cinco dias.",
  };
  // o último dia útil que ficou sem lançar (o cenário deixa um): a janela de lançar no lugar do ponto (4.1)
  const comEntrada = new Set((dados.jornada?.items ?? []).filter((x) => x.ponto?.entrada).map((x) => x.id));
  const semLancar = (() => {
    const d = new Date();
    for (let i = 0; i < 30; i++) {
      d.setDate(d.getDate() - 1);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      if (d.getDay() % 6 !== 0 && !comEntrada.has(iso)) return iso;
    }
    return hoje;
  })();
  const ROTAS = [
    ["hoje", "/"],
    // o Assistente (3.36) nos dois modos: começar o dia (sem plano) e o plano de hoje (com um plano guardado: duas tarefas no foco, uma que saiu e uma que ficou para depois)
    ["assistente", "/assistente"], ["assistente-plano", "/assistente", { "nexo:planoDoDia": PLANO_DO_DIA }],
    // 3.37: o dia fechado, e a manhã seguinte a um fechamento (o cartão "Você deixou para hoje")
    ["assistente-fechado", "/assistente", { "nexo:planoDoDia": PLANO_DO_DIA, "nexo:fechamentoDoDia": FECHAMENTO }],
    ["assistente-manha-seguinte", "/assistente", { "nexo:fechamentoDoDia": { ...FECHAMENTO, data: diaAntes, proximo: hoje } }],
    ["tarefas", "/tarefas"], ["tarefas-lista", "/tarefas", { "nexo:visaoTarefas": "lista" }], ["tarefas-quadro", "/tarefas", { "nexo:visaoTarefas": "quadro" }],
    ["tarefa", `/tarefas/${tarefa.id}`], ["reuniao", `/tarefas/${tarefa.id}/reuniao`], ["rotina", "/rotina"], ["rotina-semana", "/rotina?v=semana"], ["rotina-sem-lancar", `/rotina?d=${semLancar}`], ["rotina-lote", "/rotina?lancar=1"], ["banco", "/rotina?v=banco"], ["banco-tabela", "/rotina?v=banco", { "nexo:bancoVisao": "tabela" }], ["pendencias", "/pendencias"], ["notas", "/notas"],
    ["paginas", "/paginas"], ["perguntar", "/perguntar"], ["prompts", "/prompts"], ["categorias", "/categorias"], ["tags", "/categorias?aba=tags"], ["categoria", `/categorias/${cat.id}`],
    ["pessoas", "/pessoas"], ...(pessoa ? [["pessoa", `/pessoas?p=${encodeURIComponent(pessoa.nome)}`]] : []), ["links", "/links"],
    ["radar", "/radar"], ["diario", "/diario"], ["decisoes", "/decisoes"], ["revisao", "/revisao"], ["revisao-guardada", "/revisao", { "nexo:revisaoDaSemana": REVISAO }], ["relatorios", "/relatorios"], ["conquistas", "/conquistas"],
    ["configuracoes", "/configuracoes"], ["configuracoes-trabalho", "/configuracoes?aba=trabalho"], ["configuracoes-aparencia", "/configuracoes?aba=aparencia"], ["busca", "/busca?q=scan"],
  ].filter(([nome]) => !filtro || nome.includes(filtro));

  const relatorio = [];
  for (const tema of ["dark", "light"]) {
    const ctx = await navegador.newContext({ viewport: { width: 1366, height: 768 }, locale: "pt-BR", colorScheme: tema });
    await ctx.addInitScript(([h, t, v]) => {
      try {
        localStorage.setItem("nexo:rotina", JSON.stringify({ ultimoPlanejamento: h, ultimaRevisao: h, abrirSozinho: false }));
        localStorage.setItem("nexo:novidadesVistas", JSON.stringify(v));
        localStorage.setItem("nexo:boasVindas", JSON.stringify("feito"));
        localStorage.setItem("nexo:tema", JSON.stringify(t));
        // Sem os avisos da rotina: o aviso de um bloco acabando aparece conforme a hora em que o teste roda e cobre o canto da tela.
        localStorage.setItem("nexo:jornadaAvisos", JSON.stringify(false));
      } catch {}
    }, [hoje, tema === "dark" ? "escuro" : "claro", VERSAO]);
    const pg = await ctx.newPage();
    const errosDaPagina = [];
    pg.on("pageerror", (e) => errosDaPagina.push(`pageerror: ${e.message}`));
    pg.on("console", (m) => { if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) errosDaPagina.push(`console: ${m.text().slice(0, 200)}`); });
    for (const [nome, rota, prefs] of ROTAS) {
      errosDaPagina.length = 0;
      await pg.goto(B + rota);
      if (prefs) {
        await pg.evaluate((extra) => { for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v)); }, prefs);
        errosDaPagina.length = 0;
        await pg.reload();
      }
      await pg.locator("[data-slot=pagina], [data-slot=app] main").first().waitFor({ timeout: 15000 }).catch(() => {});
      await pg.waitForTimeout(1200);
      const achados = await pg.evaluate(AUDITORIA).catch((e) => [`a auditoria falhou: ${e.message}`]);
      await pg.screenshot({ path: path.join(SAIDA, `${nome}-${tema === "dark" ? "escuro" : "claro"}.png`) });
      const temaAplicado = await pg.evaluate(() => document.documentElement.classList.contains("dark") ? "escuro" : "claro");
      relatorio.push({ tela: nome, tema: temaAplicado, achados: [...errosDaPagina, ...achados] });
      for (const k of Object.keys(prefs || {})) await pg.evaluate((c) => localStorage.removeItem(c), k);
    }
    const ABERTOS = [
      ["nova-tarefa", async () => { await pg.keyboard.press("n"); await pg.locator("[data-slot=form-tarefa]").waitFor(); }],
      ["ajuda", async () => { await pg.keyboard.press("?"); await pg.locator("[data-slot=ajuda]").waitFor(); }],
      ["paleta", async () => { await pg.keyboard.press("Control+k"); await pg.locator("[cmdk-root], [data-slot=paleta]").first().waitFor(); }],
      ["perfis", async () => { await pg.keyboard.press("p"); await pg.locator("[role=menu]").first().waitFor(); }],
      ["personalizar", async () => { await pg.locator("[data-slot=menu-mais]").click(); await pg.getByRole("menuitem", { name: /Personalizar/ }).click(); await pg.waitForTimeout(600); }],
      ["sino", async () => { await pg.getByRole("button", { name: /Lembretes|lembretes|Notifica/ }).first().click(); await pg.waitForTimeout(400); }],
      ["planejar", async () => { await pg.keyboard.press("d"); await pg.locator("[role=dialog]").first().waitFor(); }],
      // 4.6: um atrasado no plano de hoje (a marca na linha e a linha do plano no rodapé)
      ["planejar-fazer-hoje", async () => {
        // cada tema roda sobre os mesmos dados: o atraso é posto de novo, numa tarefa que já é foco
        const t = (await (await fetch(B + "/api/dados")).json()).tarefas.find((x) => x.id === noFoco[0].id);
        await fetch(`${B}/api/tarefas/${t.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tarefa: { ...t, prazo: "2026-01-05" }, revEsperada: t.rev }) });
        await pg.reload();
        await pg.locator("[data-slot=pagina]").first().waitFor();
        await pg.keyboard.press("d");
        await pg.locator("[role=dialog] [data-acao=fazer-hoje]").first().waitFor();
        await pg.locator("[role=dialog] [data-acao=fazer-hoje][aria-pressed=false]").first().click();
        await pg.locator("[role=dialog] [data-acao=fazer-hoje][aria-pressed=true]").first().waitFor();
        await pg.locator("[role=dialog] [data-slot=barra-do-plano]").waitFor();
      }],
      // 4.5: os dois jeitos de começar e de fechar, e a decisão em lote de Pendências
      ...[["comecar-focos", "nexo:planejar-dia", { etapa: 1, jeito: "eu" }], ["comecar-copilot", "nexo:planejar-dia", { etapa: 1, jeito: "copilot" }], ["fechar-eu", "nexo:fechar-dia", { jeito: "eu" }], ["fechar-copilot", "nexo:fechar-dia", { jeito: "copilot" }]].map(([nome, ev, detail]) => [
        nome, async () => { await pg.evaluate(([e, d]) => window.dispatchEvent(new CustomEvent(e, { detail: d })), [ev, detail]); await pg.locator("[role=dialog] [data-slot=jeito]").waitFor(); },
      ]),
      ["pendencias-lote", async () => { await pg.goto(B + "/pendencias"); await pg.locator("[data-acao=selecionar-varios]").click(); await pg.locator("[data-slot=escolher-grupo]").first().click(); await pg.locator("[data-slot=barra-da-selecao] [data-slot=acoes-em-lote]").waitFor(); }],
      ["baixar-paginas", async () => { await pg.goto(B + "/paginas"); await pg.locator("[data-slot=baixar-paginas-topo]").click(); await pg.locator("[data-slot=baixar-arvore]").waitFor(); }],
      ["novo-prompt", async () => { await pg.goto(B + "/prompts"); await pg.locator("[data-slot=novo-prompt]").click(); await pg.locator("[data-slot=galeria-de-prompts]").first().waitFor(); }],
      // os assistentes do Copilot (3.35) e a revisão da semana (3.38): as janelas como abrem (o prompt à esquerda, a prévia vazia à direita)
      ...[["limpar", { tipo: "limpar" }, "limpar-pendencias"], ["destravar", { tipo: "destravar", tarefaId: tarefa.id }, "destravar"], ["quebrar", { tipo: "quebrar", tarefaId: tarefa.id }, "quebrar-tarefa"], ["semana", { tipo: "semana" }, "planejar-semana"], ["revisao", { tipo: "revisao" }, "revisar-semana"]].map(([nome, pedido, slot]) => [
        "assistente-" + nome,
        async () => { await pg.evaluate((x) => window.dispatchEvent(new CustomEvent("nexo:assistente", { detail: x })), pedido); await pg.locator(`[data-slot=${slot}]`).first().waitFor(); },
      ]),
      // começar o dia (3.36): a etapa do Copilot e a prévia com uma resposta colada (o que foi escrito é rascunho do navegador, apagado no fim)
      ["dia-copilot", async () => { await irAoCopilotDoDia(pg); }],
      ["dia-previa", async () => {
        const tela = await irAoCopilotDoDia(pg);
        await tela.getByRole("button", { name: "Ver", exact: true }).click();
        const prompt = await tela.locator("[data-slot=previa-prompt]").innerText();
        await tela.getByRole("button", { name: "Esconder", exact: true }).click();
        const ref = (/"ref": "([^"]+)"/.exec(prompt) || [])[1];
        const contada = (/=== O QUE EU CONTEI ===\s*\[(T\d+)\]/.exec(prompt) || [])[1];
        const passo = (/\[(P\d+)\]/.exec(prompt.split("=== O QUE EU CONTEI ===")[1] || "") || [])[1];
        const outras = [...new Set([...prompt.split("=== O QUE EU CONTEI ===")[0].matchAll(/\[(T\d+)\]/g)].map((m) => m[1]))].filter((t) => t !== contada);
        await tela.locator("[data-slot=resposta-do-assistente]").fill("```json\n" + JSON.stringify({
          nexo: "dia", ref,
          atualizacoes: [{ tarefa: contada, titulo: "Retorno recebido", resumo: "O time respondeu e pediu mais uma semana.", decisoes: ["Esperar a resposta final"], passos_concluidos: passo ? [passo] : [],
            proximos_passos: [{ texto: "Cobrar a resposta final", responsavel: "", prazo: null }], impedimentos: ["Depende do time"], status: "aguardando", esperando: { quem: "o time", o_que: "a resposta final" } }],
          plano: [contada, ...outras.slice(0, 2)].map((t, i) => ({ tarefa: t, o_que_fazer: "Fechar o que está em aberto.", por_que: "É o que vence primeiro.", inicio: i === 0 ? "22:00" : null, fim: i === 0 ? "22:45" : null })),
          fica_para_depois: outras.slice(2, 3).map((t) => ({ tarefa: t, motivo: "Sem prazo esta semana." })),
          resumo: "Dia curto: comece pelo que vence.", avisos: ["A tarde tem pouco tempo livre."],
        }) + "\n```");
        // resposta que dá para ler leva a tela sozinha para a prévia
        await tela.locator("[data-etapa='3'][data-estado=atual] [data-slot=previa-do-dia]").waitFor();
      }],
      // 3.37: a prévia do "Atualizar e replanejar" (o resto do dia, o que sai do plano) e a do "Fechar o dia" (para amanhã e a daily)
      ["dia-durante-previa", async () => {
        const { tela, ref, codigo } = await irAoCopilotComPlano(pg, PLANO_DO_DIA, "refazer-o-plano", "durante");
        const [fica, sai, entra] = [noFoco[0], noFoco[1], foraDoFoco[1] || foraDoFoco[0]].map((t) => codigo(t.titulo));
        await tela.locator("[data-slot=resposta-do-assistente]").fill("```json\n" + JSON.stringify({
          nexo: "dia", ref,
          atualizacoes: [{ tarefa: entra, titulo: "Levantamento pedido para hoje", resumo: "Pediram um levantamento para hoje.", decisoes: ["Passa na frente"], passos_concluidos: [], proximos_passos: [{ texto: "Montar o levantamento", responsavel: "", prazo: null }], impedimentos: [], status: null, esperando: null }],
          plano: [{ tarefa: entra, o_que_fazer: "Montar o levantamento e enviar.", por_que: "Foi pedido para hoje.", inicio: "22:00", fim: "22:45" }, { tarefa: fica, o_que_fazer: "Fechar o que está em aberto.", por_que: "Continua sendo o que vence primeiro.", inicio: null, fim: null }],
          fica_para_depois: [{ tarefa: sai, motivo: "O levantamento ocupou o horário dela." }],
          resumo: "A tarde é do levantamento.", avisos: ["Sobra pouco tempo para o resto."],
        }) + "\n```");
        await tela.locator("[data-etapa='3'][data-estado=atual] [data-slot=previa-do-dia] [data-slot=saem-do-plano]").waitFor();
      }],
      ["dia-fim-previa", async () => {
        const { tela, ref, codigo } = await irAoCopilotComPlano(pg, PLANO_DO_DIA, "fechar-o-dia", "fim");
        const [a, b2, c] = [noFoco[0], noFoco[1], foraDoFoco[0]].map((t) => codigo(t.titulo));
        await tela.locator("[data-slot=resposta-do-assistente]").fill("```json\n" + JSON.stringify({
          nexo: "fechar", ref,
          atualizacoes: [{ tarefa: c, titulo: "Levantamento enviado", resumo: "O levantamento foi enviado no fim da tarde.", decisoes: [], passos_concluidos: [], proximos_passos: [], impedimentos: [], status: null, esperando: null }],
          amanha: [{ tarefa: a, o_que_fazer: "Retomar de onde parou.", por_que: "Ficou de fora hoje." }, { tarefa: b2, o_que_fazer: "Escrever o roteiro.", por_que: "Sem prazo perto, mas parada." }],
          fica_para_depois: [{ tarefa: c, motivo: "Já foi entregue." }],
          resumo: "O levantamento saiu. O resto fica para amanhã.",
          daily: { fiz: ["Enviei o levantamento pedido"], vou_fazer: ["Retomar o que ficou de fora", "Escrever o roteiro"], impedimentos: [] },
        }) + "\n```");
        await tela.locator("[data-etapa='3'][data-estado=atual] [data-slot=previa-do-dia] [data-slot=daily-proposta]").waitFor();
      }],
      // 3.45: a caixa do agente na tela Hoje (uma pergunta com opções, duas propostas, o que o agente fez hoje) e em Configurações > Agente
      ["agente-caixa", async () => {
        await encherACaixa(pg);
        await pg.reload();
        const bloco = pg.locator("[data-bloco=agente]");
        await bloco.locator("[data-slot=item-da-caixa][data-tipo=proposta]").first().waitFor();
        await bloco.locator("[data-slot=detalhes-da-proposta]").first().click();
        await bloco.locator("[data-slot=frase-do-agente]").click();
        await bloco.locator("[data-slot=feito-pelo-agente]").first().waitFor();
      }],
      ["agente-configuracoes", async () => {
        await encherACaixa(pg);
        await pg.goto(B + "/configuracoes?aba=agente");
        await pg.locator("[data-slot=esperando-voce] [data-slot=item-da-caixa]").first().waitFor();
        await pg.locator("[data-slot=modo-do-agente][data-modo=propor]").waitFor();
      }],
    ].filter(([nome]) => !filtro || nome.includes(filtro) || filtro === "abertos");
    for (const [nome, abrir] of ABERTOS) {
      errosDaPagina.length = 0;
      let achados = [];
      try {
        await pg.goto(B + "/");
        await pg.locator("[data-slot=pagina]").first().waitFor();
        await pg.waitForTimeout(600);
        await pg.locator("[data-slot=pagina] h1").first().click();
        await abrir();
        await pg.waitForTimeout(700);
        achados = await pg.evaluate(AUDITORIA);
        await pg.screenshot({ path: path.join(SAIDA, `aberto-${nome}-${tema === "dark" ? "escuro" : "claro"}.png`) });
      } catch (e) { achados = [`não abriu: ${String(e.message).split("\n")[0]}`]; }
      relatorio.push({ tela: "aberto: " + nome, tema: tema === "dark" ? "escuro" : "claro", achados: [...errosDaPagina, ...achados] });
      await esvaziarAssistente(pg).catch(() => {});
      await pg.evaluate(() => { for (const k of ["nexo:assistente-dia", "nexo:planoDoDia", "nexo:fechamentoDoDia"]) localStorage.removeItem(k); }).catch(() => {});
    }
    await esvaziarACaixa(pg).catch(() => {});
    await ctx.close();
    if (!filtro || "ceu".includes(filtro)) {
      const nome = tema === "dark" ? "escuro" : "claro";
      for (let i = 0; i < HORAS_DO_CEU.length; i += 4) {
        const grupo = HORAS_DO_CEU.slice(i, i + 4);
        const medidas = await Promise.all(grupo.map((h) => medirOCeu(navegador, nome, h)));
        grupo.forEach((h, k) => relatorio.push({ tela: `céu às ${h}`, tema: nome, achados: medidas[k] }));
      }
    }
  }
  await navegador.close();
  const linhas = [];
  for (const r of relatorio) { linhas.push(`## ${r.tela} (${r.tema}): ${r.achados.length ? r.achados.length + " achados" : "limpo"}`); for (const a of r.achados) linhas.push(`  - ${a}`); }
  fs.writeFileSync(path.join(SAIDA, "relatorio.txt"), linhas.join("\n") + "\n");
  const comAchado = relatorio.filter((r) => r.achados.length);
  console.log(linhas.join("\n"));
  console.log(`\n${relatorio.length} telas e estados auditados, ${comAchado.length} com achado. Fotos e relatório em ${SAIDA}`);
  process.exit(comAchado.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
