#!/usr/bin/env node
// nexo: o Nexo pela linha de comando, para um agente de IA (Devin, Claude Code, Codex...) usar em nome do dono.
// Fala com o Nexo que está aberto NESTA máquina (http://127.0.0.1:3210) pela porta do agente (/api/agente).
// Não tem dependência: só o Node que já roda o Nexo. O guia de uso para o agente é docs/agente.md.
//
//   node scripts/nexo.mjs                         ajuda, com o guia e as ferramentas
//   node scripts/nexo.mjs estado                  o Nexo está aberto? a porta do agente está ligada?
//   node scripts/nexo.mjs ferramentas [nome]      as ferramentas (ou uma, com os parâmetros), em JSON
//   node scripts/nexo.mjs <ferramenta> --parametro valor ...
//   node scripts/nexo.mjs <ferramenta> --json '{ "parametro": "valor" }'     (ou --json @arquivo.json, ou --json - para ler da entrada)
//   node scripts/nexo.mjs mcp                     servidor MCP (stdio), para agentes que usam esse protocolo
//
// Variáveis: NEXO_URL (padrão http://127.0.0.1:3210) e NEXO_AGENTE (o nome com que o agente assina o que faz).
// A saída é sempre JSON. Deu errado: { "erro": "..." } e código de saída 1.

import { readFileSync, realpathSync } from "node:fs";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

const URL_PADRAO = "http://127.0.0.1:3210";
const base = () => (process.env.NEXO_URL || URL_PADRAO).replace(/\/+$/, "");
const versao = (() => {
  try {
    return JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version || "0";
  } catch {
    return "0";
  }
})();

class Falha extends Error {}

async function pedir(caminho, corpo) {
  let r;
  try {
    r = await fetch(base() + caminho, corpo === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  } catch {
    throw new Falha(`Não consegui falar com o Nexo em ${base()}. Ele está aberto? Suba com "npm start" na pasta do Nexo (ou aponte NEXO_URL para onde ele está).`);
  }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Falha(j?.erro || `O Nexo respondeu ${r.status}.`);
  if (!j || typeof j !== "object") throw new Falha("O Nexo respondeu algo que não é JSON. A versão dele tem a porta do agente (3.43 ou mais nova)?");
  return j;
}

const manifesto = () => pedir("/api/agente");
const chamar = (ferramenta, argumentos, agente) => pedir("/api/agente", { ferramenta, argumentos, agente: agente || process.env.NEXO_AGENTE || "Agente" });

// ---------- argumentos da linha de comando ----------

function lerEntrada() {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

/** --chave valor, --chave=valor, --chave (vira true), a mesma chave repetida (vira lista) e --json com um objeto inteiro. */
export function argumentosDaLinha(partes) {
  const args = {};
  const por = (chave, valor) => {
    const k = chave.replace(/-/g, "_");
    if (k in args) args[k] = [...(Array.isArray(args[k]) ? args[k] : [args[k]]), valor];
    else args[k] = valor;
  };
  for (let i = 0; i < partes.length; i++) {
    const p = partes[i];
    if (!p.startsWith("--") || p.length < 3) throw new Falha(`Não entendi "${p}". Parâmetros são --nome valor (veja "ferramentas <nome>").`);
    const igual = p.indexOf("=");
    const chave = p.slice(2, igual > 0 ? igual : undefined);
    const temValor = igual > 0 || (i + 1 < partes.length && !/^--[a-zA-Z]/.test(partes[i + 1]));
    const valor = igual > 0 ? p.slice(igual + 1) : temValor ? partes[++i] : true;
    if (chave === "json") {
      const texto = valor === "-" ? lerEntrada() : typeof valor === "string" && valor.startsWith("@") ? readFileSync(valor.slice(1), "utf8") : String(valor);
      let objeto;
      try {
        objeto = JSON.parse(texto);
      } catch {
        throw new Falha("O que veio em --json não é JSON válido.");
      }
      if (!objeto || typeof objeto !== "object" || Array.isArray(objeto)) throw new Falha("--json precisa ser um objeto: { \"parametro\": \"valor\" }.");
      Object.assign(args, objeto);
    } else {
      por(chave, valor);
    }
  }
  return args;
}

// ---------- ajuda ----------

function linhaDosParametros(f) {
  const obrigatorios = new Set(f.parametros.required || []);
  return Object.entries(f.parametros.properties || {}).map(([nome, p]) => {
    const tipo = p.enum ? p.enum.join(" | ") : p.type === "array" ? "lista" : p.type === "integer" ? "número" : p.type === "boolean" ? "true | false" : "texto";
    return `      --${nome}${obrigatorios.has(nome) ? " (obrigatório)" : ""}: ${p.description} [${tipo}]`;
  });
}

async function ajuda() {
  const linhas = [
    `nexo ${versao}: o Nexo pela linha de comando, para um agente de IA usar em nome do dono.`,
    "",
    "  node scripts/nexo.mjs estado",
    "  node scripts/nexo.mjs ferramentas [nome]",
    "  node scripts/nexo.mjs <ferramenta> --parametro valor ...        (ou --json '{...}', --json @arquivo.json, --json -)",
    "  node scripts/nexo.mjs mcp                                       (servidor MCP por stdio)",
    "",
    `  Nexo em ${base()} (mude com NEXO_URL). Assine o que faz com NEXO_AGENTE=<seu nome>.`,
    "  O guia inteiro para o agente está em docs/agente.md.",
    "",
  ];
  try {
    const m = await manifesto();
    linhas.push(m.ligado ? "A porta do agente está LIGADA." : `A porta do agente está DESLIGADA. ${m.como_ligar || ""}`, "", m.guia, "", "Ferramentas:");
    for (const f of m.ferramentas) linhas.push(`  ${f.nome}${f.muda ? "" : "  (só lê)"}`, `      ${f.descricao}`, ...linhaDosParametros(f));
  } catch (e) {
    linhas.push(e.message);
  }
  process.stdout.write(linhas.join("\n") + "\n");
}

// ---------- MCP (stdio) ----------
// O mínimo do protocolo: initialize, ping, tools/list e tools/call, uma mensagem JSON por linha.

const VERSOES_DO_MCP = ["2025-06-18", "2025-03-26", "2024-11-05"];

async function mcp() {
  let agente = process.env.NEXO_AGENTE || "";
  const responder = (id, resultado) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result: resultado }) + "\n");
  const recusar = (id, codigo, mensagem) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, error: { code: codigo, message: mensagem } }) + "\n");
  for await (const linha of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    if (!linha.trim()) continue;
    let m;
    try {
      m = JSON.parse(linha);
    } catch {
      recusar(null, -32700, "JSON inválido.");
      continue;
    }
    if (!m || typeof m !== "object" || m.id === undefined || m.id === null) continue; // notificação: nada a responder
    try {
      if (m.method === "initialize") {
        if (!agente && typeof m.params?.clientInfo?.name === "string") agente = m.params.clientInfo.name;
        const pedida = m.params?.protocolVersion;
        const guia = await manifesto().then((x) => x.guia, () => "");
        responder(m.id, { protocolVersion: VERSOES_DO_MCP.includes(pedida) ? pedida : VERSOES_DO_MCP[0], capabilities: { tools: {} }, serverInfo: { name: "nexo", version: versao }, instructions: guia });
      } else if (m.method === "ping") {
        responder(m.id, {});
      } else if (m.method === "tools/list") {
        const { ferramentas } = await manifesto();
        responder(m.id, { tools: ferramentas.map((f) => ({ name: f.nome, description: f.descricao, inputSchema: f.parametros, annotations: { readOnlyHint: !f.muda } })) });
      } else if (m.method === "tools/call") {
        try {
          const r = await chamar(m.params?.name, m.params?.arguments ?? {}, agente);
          responder(m.id, { content: [{ type: "text", text: JSON.stringify(r, null, 2) }], isError: false });
        } catch (e) {
          responder(m.id, { content: [{ type: "text", text: e.message }], isError: true });
        }
      } else {
        recusar(m.id, -32601, `Método não atendido: ${String(m.method).slice(0, 60)}`);
      }
    } catch (e) {
      recusar(m.id, -32603, e.message);
    }
  }
}

// ---------- entrada ----------

async function principal(argv) {
  const [comando, ...resto] = argv;
  if (!comando || comando === "ajuda" || comando === "--help" || comando === "-h") return ajuda();
  if (comando === "--version" || comando === "-v") return void process.stdout.write(versao + "\n");
  if (comando === "mcp") return mcp();
  const sair = (objeto) => process.stdout.write(JSON.stringify(objeto, null, 2) + "\n");
  if (comando === "estado") {
    const { ferramentas, guia: _guia, ...m } = await manifesto();
    return sair({ ...m, endereco: base(), ferramentas: ferramentas.length });
  }
  if (comando === "ferramentas") {
    const { ferramentas } = await manifesto();
    if (!resto[0]) return sair(ferramentas.map((f) => ({ nome: f.nome, muda: f.muda, descricao: f.descricao })));
    const f = ferramentas.find((x) => x.nome === resto[0]);
    if (!f) throw new Falha(`Não existe a ferramenta "${resto[0]}". As que existem: ${ferramentas.map((x) => x.nome).join(", ")}.`);
    return sair(f);
  }
  return sair(await chamar(comando.replace(/-/g, "_"), argumentosDaLinha(resto)));
}

// Só roda quando é o arquivo chamado (os testes importam argumentosDaLinha sem disparar nada).
const chamadoDireto = (() => {
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
})();

if (chamadoDireto) {
  principal(process.argv.slice(2)).catch((e) => {
    process.stdout.write(JSON.stringify({ erro: e instanceof Falha ? e.message : `Erro inesperado: ${e?.message || e}` }, null, 2) + "\n");
    process.exitCode = 1;
  });
}
