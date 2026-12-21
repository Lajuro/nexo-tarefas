import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import {
  AssuntoParaFalar, Categoria, Colecao, Conversa, Dados, EstadoApp, ItemDaCaixa, ItemDaJornada, ItemDoAssistente, LinkDoc, Modelo, Nota, Pagina, Pessoa, PromptGuardado, Tarefa, Time, ID_VALIDO,
  agoraISO, hojeISO, slugify, normalizarCategoria, normalizarItemDaJornada, normalizarLink, normalizarModelo, normalizarNota, normalizarPagina, normalizarPessoa, normalizarTarefa,
  normalizarAssunto, normalizarConversa, normalizarItemDaCaixa, normalizarItemDoAssistente, normalizarPromptGuardado, normalizarTime,
} from "./tipos";
import {
  type ArquivoExportado, type DadosDaqui, type GrupoDaPrevia, type ModoDeImportacao, type ResumoDoGrupo,
  colecaoComPlano, gruposTravados, lerExportacao, planoDaImportacao, previaDaImportacao, resumoDaPrevia,
} from "./importar-dados";
import { gerarExemplo } from "./exemplo";
import { MIGRACOES, SCHEMA_APP } from "./migracoes";
import { tarefaParaMarkdown } from "./markdown";

/*
  COMO OS DADOS FICAM GUARDADOS (pasta escolhida, ex.: OneDrive\Nexo)

  nexo.json              -> versão do formato dos dados (schemaVersion)
  categorias.json        -> categorias
  links.json             -> banco de links e documentos
  pessoas.json           -> pessoas cadastradas (ausente = nenhuma)
  times.json             -> times, com responsáveis e membros (ausente = nenhum)
  notas.json             -> folhas do bloco de notas (ausente = nenhuma)
  modelos.json           -> modelos de tarefa (ausente = nenhum)
  jornada.json           -> rotina do dia em blocos, ponto e a configuração da jornada (ausente = nada)
  paginas.json           -> páginas de conhecimento (ausente = nenhuma)
  assuntos.json          -> assuntos para falar com alguém na próxima conversa (ausente = nenhum)
  prompts.json           -> biblioteca de prompts para o Copilot (ausente = nenhum)
  conversas.json         -> conversas com o Copilot, do Perguntar (ausente = nenhuma)
  assistente.json        -> o plano de hoje, o fechamento do dia e a revisão da semana (3.44; ausente = nada)
  caixa.json             -> a caixa do agente: o que um agente de IA perguntou e propôs ao dono (3.45; ausente = nada)
  tarefas/<id>.json      -> uma tarefa por arquivo, com toda a timeline dentro
  arquivos/AAAA/...      -> documentos anexados (nunca são sobrescritos)
  markdown/*.md          -> espelho legível das tarefas (gerado, pode apagar)
  _backups/AAAA-MM-DD/   -> foto diária dos JSON (mantém as últimas 45)
  _backups/pre-migracao-xx, pre-restauracao-xx, pre-importacao-xx e manual-xx -> nunca são apagadas automaticamente
  _lixeira/              -> nada é apagado de verdade, vem pra cá

  O código do app NUNCA fica nessa pasta, e a configuração (qual pasta usar)
  fica em ~/.nexo/config.json. Atualizar o app não encosta em nada disso.
*/

/** Coleções gravadas como arquivo único { rev, items } na raiz da pasta de dados. */
export const COLECOES = ["categorias", "links", "pessoas", "times", "notas", "modelos", "paginas", "jornada", "assuntos", "prompts", "conversas", "assistente", "caixa"] as const;
export type NomeColecao = (typeof COLECOES)[number];
/** Coleções novas: cada item precisa ter id válido (ID_VALIDO) e único para ser gravado. */
const COLECOES_COM_ID_ESTRITO: NomeColecao[] = ["pessoas", "times", "notas", "modelos", "paginas", "jornada", "assuntos", "prompts", "conversas", "assistente", "caixa"];

const CONFIG_DIR = path.join(os.homedir(), ".nexo");
const CONFIG_FILE = path.join(CONFIG_DIR, "config.json");
const BACKUPS_DIARIOS_MANTIDOS = 45;

export class ErroConflito extends Error {}
export class ErroSomenteLeitura extends Error {}

// ---------- configuração ----------

/** O que fica em ~/.nexo/config.json. `exemplo` só existe enquanto o usuário está vendo os dados de exemplo (3.22). */
interface Config { dataDir?: string; exemplo?: { dir?: string; desde?: string } | null; copiaExtra?: { dir?: string } | null; [k: string]: unknown }

async function lerConfig(): Promise<Config> {
  try {
    const c = JSON.parse(await fs.readFile(CONFIG_FILE, "utf8"));
    return c && typeof c === "object" && !Array.isArray(c) ? c : {};
  } catch {
    return {};
  }
}

/** A pasta do exemplo em uso, se houver: só vale com uma pasta de dados de verdade já escolhida, e sempre dentro de ~/.nexo. */
function pastaDoExemplo(cfg: Config): string | null {
  const dir = cfg.exemplo && typeof cfg.exemplo === "object" ? cfg.exemplo.dir : null;
  if (!cfg.dataDir || typeof dir !== "string" || !dir) return null;
  const resolvida = path.resolve(dir);
  // o config é um arquivo que o usuário pode editar: uma pasta de exemplo fora de ~/.nexo não é pasta de exemplo
  return resolvida.startsWith(path.resolve(CONFIG_DIR) + path.sep) && path.basename(resolvida).startsWith("exemplo-") ? resolvida : null;
}

export async function obterDataDir(): Promise<{ dir: string | null; origem: EstadoApp["origem"] }> {
  if (process.env.NEXO_DATA_DIR) return { dir: process.env.NEXO_DATA_DIR, origem: "env" };
  const cfg = await lerConfig();
  // vendo o exemplo: o app lê e grava na pasta do exemplo; a pasta de verdade continua guardada no config, intocada
  const exemplo = pastaDoExemplo(cfg);
  if (exemplo) return { dir: exemplo, origem: "config" };
  return cfg.dataDir ? { dir: cfg.dataDir, origem: "config" } : { dir: null, origem: null };
}

export function sugestaoDataDir() {
  const base =
    process.env.OneDriveCommercial || process.env.OneDrive || path.join(os.homedir(), "Documents");
  return path.join(base, "Nexo");
}

async function definirDataDirSemFila(dirBruto: string) {
  const dir = path.resolve(dirBruto.trim().replace(/^["']|["']$/g, ""));
  // A pasta de dados nunca fica dentro da pasta do app: atualizar o app espelha essa pasta e apagaria os dados.
  const app = path.resolve(/*turbopackIgnore: true*/ process.cwd());
  if (dir === app || dir.startsWith(app + path.sep)) {
    throw new Error("A pasta de dados não pode ficar dentro da pasta do app: uma atualização do Nexo apagaria tudo. Escolha outra, de preferência no OneDrive.");
  }
  await fs.mkdir(dir, { recursive: true });
  // testa se dá pra escrever lá
  const teste = path.join(dir, `.teste-escrita-${process.pid}`);
  await fs.writeFile(teste, "ok");
  await fs.unlink(teste);
  await fs.mkdir(CONFIG_DIR, { recursive: true });
  const cfg = await lerConfig();
  // escolher uma pasta é "usar os meus dados": se o app estava no exemplo, sai dele
  const { exemplo: _exemplo, ...semExemplo } = cfg;
  await escreverAtomico(CONFIG_FILE, JSON.stringify({ ...semExemplo, dataDir: dir }, null, 2));
  preparos.clear();
  return dir;
}

// ---------- dados de exemplo (3.22) ----------

/**
 * Passa a mostrar os dados de exemplo. Eles são montados numa pasta NOVA e separada (~/.nexo/exemplo-<carimbo>),
 * com o importador da 3.17, e o config passa a apontar para ela. A pasta de dados de verdade não é lida, escrita
 * nem movida: só o endereço dela continua guardado no config, para a volta.
 */
async function entrarNoExemploSemFila() {
  if (process.env.NEXO_DATA_DIR) throw new Error("O exemplo não está disponível com a pasta fixada pela variável NEXO_DATA_DIR.");
  const cfg = await lerConfig();
  if (!cfg.dataDir) throw new Error("Escolha a pasta dos seus dados antes de abrir o exemplo.");
  if (pastaDoExemplo(cfg)) return;
  const dir = path.join(CONFIG_DIR, `exemplo-${carimbo()}`);
  await fs.mkdir(dir, { recursive: true });
  await escreverAtomico(CONFIG_FILE, JSON.stringify({ ...cfg, exemplo: { dir, desde: agoraISO() } }, null, 2));
  preparos.clear();
  try {
    await pastaPronta();
    await importarExportacao(JSON.stringify(gerarExemplo(hojeISO())), "arquivo");
  } catch (e) {
    // não deu para montar o exemplo: volta para os dados de verdade, como se nada tivesse acontecido
    await escreverAtomico(CONFIG_FILE, JSON.stringify(cfg, null, 2));
    preparos.clear();
    throw e;
  }
}

/** Volta para os dados de verdade. A pasta do exemplo fica onde está: o app não apaga pasta nenhuma. */
async function sairDoExemploSemFila() {
  // com a pasta fixada por variável o exemplo nem abre: não há o que desfazer, e o config não é deste servidor
  if (process.env.NEXO_DATA_DIR) return;
  const cfg = await lerConfig();
  if (!cfg.exemplo) return;
  const { exemplo: _exemplo, ...resto } = cfg;
  await escreverAtomico(CONFIG_FILE, JSON.stringify(resto, null, 2));
  preparos.clear();
}

// ---------- fila de escrita ----------

/*
  Toda gravação na pasta de dados passa por esta fila, uma de cada vez, neste processo. Sem ela, dois pedidos
  que chegam juntos (duas abas, ou a janela do app e uma aba) conferiam a revisão ao mesmo tempo, os dois
  passavam, e um gravava por cima do outro sem aviso: medido na 3.27, 2 em 40 pares. Conferir a revisão e gravar
  agora acontecem sem ninguém no meio. A fila é reentrante (uma gravação que chama outra, como entrar no exemplo,
  que importa, não espera por si mesma). Envio de anexo e de vídeo fica fora: grava sempre um arquivo novo,
  com "wx", e pode levar minutos.
*/
// Fica em globalThis porque o Next pode carregar este módulo mais de uma vez no mesmo processo (uma cópia por
// rota): uma fila por cópia deixaria, por exemplo, restaurar um backup e gravar uma tarefa correrem juntos.
const ESCRITA = ((globalThis as { __nexoEscrita?: { dentro: AsyncLocalStorage<true>; fila: Promise<unknown> } }).__nexoEscrita ??= {
  dentro: new AsyncLocalStorage<true>(),
  fila: Promise.resolve(),
});

export function emFila<T>(fn: () => Promise<T>): Promise<T> {
  if (ESCRITA.dentro.getStore()) return fn();
  const vez = ESCRITA.fila.then(() => ESCRITA.dentro.run(true, fn));
  ESCRITA.fila = vez.catch(() => {});
  return vez;
}

function naFila<A extends unknown[], R>(fn: (...a: A) => Promise<R>): (...a: A) => Promise<R> {
  return (...a: A) => emFila(() => fn(...a));
}

// ---------- escrita segura ----------

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function escreverAtomico(arquivo: string, conteudo: string | Buffer) {
  await fs.mkdir(path.dirname(arquivo), { recursive: true });
  // o sufixo aleatório impede dois temporários com o mesmo nome no mesmo milissegundo
  const tmp = `${arquivo}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  await fs.writeFile(tmp, conteudo);
  // OneDrive/antivírus às vezes seguram o arquivo por alguns ms: tenta de novo.
  for (let i = 0; i < 8; i++) {
    try {
      await fs.rename(tmp, arquivo);
      return;
    } catch (e) {
      if (i === 7) {
        await fs.copyFile(tmp, arquivo);
        await fs.unlink(tmp).catch(() => {});
        return;
      }
      await espera(120 * (i + 1));
    }
  }
}

async function lerJson<T>(arquivo: string, padrao: T): Promise<T> {
  let txt: string;
  try {
    txt = await fs.readFile(arquivo, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return padrao;
    throw e;
  }
  try {
    return JSON.parse(txt.replace(/^﻿/, "")) as T;
  } catch {
    // Nunca trata arquivo corrompido como vazio: isso apagaria dados no próximo save.
    throw new Error(
      `O arquivo ${arquivo} não é um JSON válido. Nada foi alterado. Restaure uma cópia de _backups.`,
    );
  }
}

const json = (o: unknown) => JSON.stringify(o, null, 2) + "\n";

// ---------- preparo da pasta, migrações e backups ----------

interface Meta {
  app: string;
  schemaVersion: number;
  criadoEm: string;
  [k: string]: unknown;
}

type Preparo = { dir: string; schemaDados: number; somenteLeitura: boolean };
const preparos = new Map<string, Promise<Preparo>>();

async function preparar(dir: string): Promise<Preparo> {
  await fs.mkdir(path.join(dir, "tarefas"), { recursive: true });
  const metaPath = path.join(dir, "nexo.json");
  let meta = await lerJson<Meta | null>(metaPath, null);
  if (!meta) {
    meta = { app: "nexo", schemaVersion: SCHEMA_APP, criadoEm: agoraISO() };
    await escreverAtomico(metaPath, json(meta));
  }
  const versao = Number(meta.schemaVersion) || 1;
  if (versao > SCHEMA_APP) {
    // Dados criados por uma versão mais nova do app: abre só para leitura.
    return { dir, schemaDados: versao, somenteLeitura: true };
  }
  if (versao < SCHEMA_APP) {
    await snapshot(dir, `pre-migracao-v${versao}-para-v${SCHEMA_APP}-${carimbo()}`);
    for (const m of MIGRACOES.filter((m) => m.de >= versao && m.de < SCHEMA_APP)) {
      await m.executar(dir, { lerJson, escreverAtomico });
    }
    meta = { ...meta, schemaVersion: SCHEMA_APP, migradoEm: agoraISO() };
    await escreverAtomico(metaPath, json(meta));
  }
  return { dir, schemaDados: SCHEMA_APP, somenteLeitura: false };
}

export async function pastaPronta(): Promise<Preparo> {
  const { dir } = await obterDataDir();
  if (!dir) throw new Error("Pasta de dados ainda não configurada.");
  let p = preparos.get(dir);
  if (!p) {
    p = preparar(dir);
    preparos.set(dir, p);
    p.catch(() => preparos.delete(dir));
  }
  return p;
}

async function paraEscrita(): Promise<string> {
  const p = await pastaPronta();
  if (p.somenteLeitura) {
    throw new ErroSomenteLeitura(
      "Estes dados foram gravados por uma versão mais nova do Nexo. Atualize o app antes de editar.",
    );
  }
  await backupDiario(p.dir);
  return p.dir;
}

function carimbo() {
  return new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
}

async function snapshot(dir: string, nome: string) {
  const destino = path.join(dir, "_backups", nome);
  if (existsSync(destino)) return destino;
  await fs.mkdir(destino, { recursive: true });
  for (const f of ["nexo.json", ...COLECOES.map((c) => `${c}.json`)]) {
    if (existsSync(path.join(dir, f))) await fs.copyFile(path.join(dir, f), path.join(destino, f));
  }
  if (existsSync(path.join(dir, "tarefas"))) {
    await fs.cp(path.join(dir, "tarefas"), path.join(destino, "tarefas"), {
      recursive: true,
      filter: (src) => !src.endsWith(".tmp"),
    });
  }
  return destino;
}

let ultimoDiaBackup = "";
// O envio de anexos fica fora da fila de escrita: duas primeiras gravações do dia ao mesmo tempo esperam a mesma foto.
const fotosDoDia = ((globalThis as { __nexoFotos?: Map<string, Promise<void>> }).__nexoFotos ??= new Map<string, Promise<void>>());
function backupDiario(dir: string): Promise<void> {
  const chave = `${dir}|${hojeISO()}`;
  if (ultimoDiaBackup === chave) return Promise.resolve();
  let p = fotosDoDia.get(chave);
  if (!p) {
    p = fazerBackupDiario(dir, chave).finally(() => fotosDoDia.delete(chave));
    fotosDoDia.set(chave, p);
  }
  return p;
}

async function fazerBackupDiario(dir: string, chave: string) {
  const hoje = chave.slice(chave.lastIndexOf("|") + 1);
  await snapshot(dir, hoje);
  // a cópia extra (fora do OneDrive) vai junto, sem segurar a gravação que disparou o backup
  void fazerCopiaExtra().catch(() => {});
  ultimoDiaBackup = chave;
  // poda só os backups diários antigos (manuais e pré-migração ficam para sempre)
  const pasta = path.join(dir, "_backups");
  const diarios = (await fs.readdir(pasta)).filter((n) => /^\d{4}-\d{2}-\d{2}$/.test(n)).sort();
  for (const velho of diarios.slice(0, Math.max(0, diarios.length - BACKUPS_DIARIOS_MANTIDOS))) {
    await fs.rm(path.join(pasta, velho), { recursive: true, force: true });
  }
}

async function backupManualSemFila() {
  const p = await pastaPronta();
  return snapshot(p.dir, `manual-${carimbo()}`);
}

export async function listarBackups() {
  const p = await pastaPronta();
  const pasta = path.join(p.dir, "_backups");
  if (!existsSync(pasta)) return [];
  return (await fs.readdir(pasta)).sort().reverse();
}

// ---------- estado ----------

export async function estadoApp(): Promise<EstadoApp> {
  const { dir, origem } = await obterDataDir();
  const cfg = origem === "config" ? await lerConfig() : {};
  const noExemplo = !!dir && pastaDoExemplo(cfg) === dir;
  const base: EstadoApp = {
    configurado: Boolean(dir),
    dataDir: dir,
    sugestao: sugestaoDataDir(),
    origem,
    schemaApp: SCHEMA_APP,
    schemaDados: null,
    somenteLeitura: false,
    erro: null,
    exemplo: noExemplo,
    pastaReal: noExemplo ? cfg.dataDir ?? null : null,
  };
  if (!dir) return base;
  try {
    const p = await pastaPronta();
    return { ...base, schemaDados: p.schemaDados, somenteLeitura: p.somenteLeitura };
  } catch (e) {
    return { ...base, erro: (e as Error).message };
  }
}

// ---------- leitura ----------

export async function lerTudo(): Promise<Dados> {
  const { dir } = await pastaPronta();
  const avisos: string[] = [];
  const pastaTarefas = path.join(dir, "tarefas");
  const nomes = (await fs.readdir(pastaTarefas)).filter((n) => n.endsWith(".json"));
  const tarefas: Tarefa[] = [];
  const vistos = new Map<string, string>();
  for (const nome of nomes) {
    try {
      const bruto = await lerJson<Partial<Tarefa>>(path.join(pastaTarefas, nome), {});
      const t = normalizarTarefa(bruto);
      const esperado = `${t.id}.json`;
      if (vistos.has(t.id)) {
        avisos.push(
          `Os arquivos "${vistos.get(t.id)}" e "${nome}" têm a mesma tarefa (provável conflito do OneDrive). Usei "${esperado}". Confira o outro na pasta tarefas.`,
        );
        if (nome !== esperado) continue;
        const i = tarefas.findIndex((x) => x.id === t.id);
        tarefas.splice(i, 1);
      } else if (nome !== esperado) {
        avisos.push(`O arquivo "${nome}" tem um nome diferente do esperado ("${esperado}").`);
      }
      vistos.set(t.id, nome);
      tarefas.push(t);
    } catch (e) {
      avisos.push((e as Error).message);
    }
  }
  const categorias = await lerColecao<Categoria>(dir, "categorias", normalizarCategoria, avisos);
  const links = await lerColecao<LinkDoc>(dir, "links", normalizarLink, avisos);
  const pessoas = await lerColecao<Pessoa>(dir, "pessoas", normalizarPessoa, avisos);
  const times = await lerColecao<Time>(dir, "times", normalizarTime, avisos);
  const notas = await lerColecao<Nota>(dir, "notas", normalizarNota, avisos);
  const modelos = await lerColecao<Modelo>(dir, "modelos", normalizarModelo, avisos);
  const paginas = await lerColecao<Pagina>(dir, "paginas", normalizarPagina, avisos);
  const jornada = await lerColecao<ItemDaJornada>(dir, "jornada", normalizarItemDaJornada, avisos);
  const assuntos = await lerColecao<AssuntoParaFalar>(dir, "assuntos", normalizarAssunto, avisos);
  const prompts = await lerColecao<PromptGuardado>(dir, "prompts", normalizarPromptGuardado, avisos);
  const conversas = await lerColecao<Conversa>(dir, "conversas", normalizarConversa, avisos);
  const assistente = await lerColecao<ItemDoAssistente>(dir, "assistente", normalizarItemDoAssistente, avisos);
  const caixa = await lerColecao<ItemDaCaixa>(dir, "caixa", normalizarItemDaCaixa, avisos);
  return { tarefas, categorias, links, pessoas, times, notas, modelos, paginas, jornada, assuntos, prompts, conversas, assistente, caixa, avisos };
}

/**
 * Marca da pasta: um resumo de nome, tamanho e data de cada arquivo de dados (tarefas e coleções), sem ler o
 * conteúdo. Muda quando algo é gravado, por este app, por outra aba ou pelo OneDrive trazendo o que foi feito
 * em outro PC. A interface compara a marca ao voltar o foco e relê a pasta só quando ela mudou (3.27).
 */
export async function marcaDaPasta(): Promise<string> {
  const { dir } = await pastaPronta();
  const partes: string[] = [];
  const pastaTarefas = path.join(dir, "tarefas");
  const nomes = existsSync(pastaTarefas) ? (await fs.readdir(pastaTarefas)).filter((n) => n.endsWith(".json")).sort() : [];
  const arquivos = [...COLECOES.map((c) => `${c}.json`), "nexo.json", ...nomes.map((n) => `tarefas/${n}`)];
  await Promise.all(
    arquivos.map(async (rel, i) => {
      try {
        const st = await fs.stat(path.join(dir, rel));
        partes[i] = `${rel}|${st.size}|${Math.round(st.mtimeMs)}`;
      } catch {
        partes[i] = `${rel}|-`;
      }
    }),
  );
  return createHash("sha1").update(partes.join("\n")).digest("hex").slice(0, 16);
}

async function lerColecao<T>(
  dir: string,
  nome: string,
  norm: (x: Partial<T>) => T,
  avisos: string[],
): Promise<Colecao<T>> {
  try {
    const c = await lerJson<Colecao<Partial<T>>>(path.join(dir, `${nome}.json`), { rev: 0, items: [] });
    return { ...c, rev: Number(c.rev) || 0, items: (c.items || []).map(norm) };
  } catch (e) {
    avisos.push((e as Error).message);
    // marca rev -1 para a interface não deixar salvar por cima de um arquivo ilegível
    return { rev: -1, items: [] };
  }
}

/** Só a caixa do agente (3.45), sem ler o resto da pasta: a tela Hoje pergunta por ela toda vez que abre. */
export async function lerCaixaDoAgente(): Promise<Colecao<ItemDaCaixa>> {
  const { dir } = await pastaPronta();
  return lerColecao<ItemDaCaixa>(dir, "caixa", normalizarItemDaCaixa, []);
}

// ---------- escrita: tarefas ----------

async function salvarTarefaSemFila(recebida: Partial<Tarefa>, revEsperada: number | null): Promise<Tarefa> {
  const dir = await paraEscrita();
  if (!recebida.id || !ID_VALIDO.test(recebida.id)) throw new Error("ID de tarefa inválido.");
  const arq = path.join(dir, "tarefas", `${recebida.id}.json`);
  const existente = await lerJson<Partial<Tarefa> | null>(arq, null);
  const revAtual = existente ? Number(existente.rev) || 0 : 0;
  if (existente && revEsperada !== revAtual) {
    throw new ErroConflito("Esta tarefa foi alterada em outro lugar (outra aba ou outro PC).");
  }
  if (!existente && revEsperada) {
    throw new ErroConflito("Esta tarefa não existe mais na pasta (foi excluída em outro lugar).");
  }
  // mescla: campos que esta versão do app não conhece são preservados
  const nova = normalizarTarefa({
    ...(existente || {}),
    ...recebida,
    rev: revAtual + 1,
    atualizadaEm: agoraISO(),
  });
  await escreverAtomico(arq, json(nova));
  await escreverMarkdown(dir, nova).catch(() => {});
  return nova;
}

async function moverTarefaParaLixeiraSemFila(id: string) {
  const dir = await paraEscrita();
  if (!ID_VALIDO.test(id)) throw new Error("ID inválido.");
  const origem = path.join(dir, "tarefas", `${id}.json`);
  if (!existsSync(origem)) return null;
  const destino = path.join(dir, "_lixeira", `tarefa-${id}-${carimbo()}.json`);
  await fs.mkdir(path.dirname(destino), { recursive: true });
  await fs.copyFile(origem, destino);
  await fs.unlink(origem);
  await removerMarkdown(dir, id).catch(() => {});
  /** O nome na lixeira: é o que "Desfazer" manda de volta para restaurar. */
  return path.basename(destino);
}

export async function listarLixeira() {
  const { dir } = await pastaPronta();
  const pasta = path.join(dir, "_lixeira");
  if (!existsSync(pasta)) return [];
  const out: { arquivo: string; titulo: string; tipo: string }[] = [];
  for (const n of (await fs.readdir(pasta)).sort().reverse()) {
    if (!n.endsWith(".json")) continue;
    try {
      const j = await lerJson<Record<string, unknown>>(path.join(pasta, n), {});
      out.push({
        arquivo: n,
        tipo: n.startsWith("tarefa-") ? "tarefa" : n.split("-")[0],
        titulo: typeof j.titulo === "string" ? j.titulo : n,
      });
    } catch {
      out.push({ arquivo: n, tipo: "?", titulo: n });
    }
  }
  return out;
}

async function restaurarDaLixeiraSemFila(arquivo: string) {
  const dir = await paraEscrita();
  if (!/^tarefa-[a-zA-Z0-9_-]+\.json$/.test(arquivo)) throw new Error("Só tarefas podem ser restauradas por aqui.");
  const origem = path.join(dir, "_lixeira", arquivo);
  const t = normalizarTarefa(await lerJson<Partial<Tarefa>>(origem, {}));
  const destino = path.join(dir, "tarefas", `${t.id}.json`);
  if (existsSync(destino)) throw new Error("Já existe uma tarefa ativa com esse ID.");
  await escreverAtomico(destino, json(t));
  await fs.unlink(origem);
  await escreverMarkdown(dir, t).catch(() => {});
  return t;
}

// ---------- escrita: coleções (categorias, links, pessoas, times) ----------

async function salvarColecaoSemFila<T extends { id: string }>(
  nome: NomeColecao,
  items: Partial<T>[],
  revEsperada: number,
  norm: (x: Partial<T>) => T,
): Promise<Colecao<T>> {
  if (COLECOES_COM_ID_ESTRITO.includes(nome)) {
    const vistos = new Set<string>();
    for (const i of items) {
      if (!i || typeof i !== "object" || typeof i.id !== "string" || !ID_VALIDO.test(i.id)) {
        throw new Error(`ID inválido na lista de ${nome}.`);
      }
      if (vistos.has(i.id)) throw new Error(`ID repetido na lista de ${nome}: ${i.id}.`);
      vistos.add(i.id);
    }
  }
  const dir = await paraEscrita();
  const arq = path.join(dir, `${nome}.json`);
  const atual = await lerJson<Colecao<Partial<T>>>(arq, { rev: 0, items: [] });
  const revAtual = Number(atual.rev) || 0;
  if (revEsperada !== revAtual) {
    throw new ErroConflito(`A lista de ${nome} mudou em outro lugar (outra aba ou outro PC).`);
  }
  const porId = new Map((atual.items || []).map((i) => [i.id as string, i]));
  const novos = items.map((i) => norm({ ...(porId.get(i.id as string) || {}), ...i }));
  const idsNovos = new Set(novos.map((i) => i.id));
  const removidos = (atual.items || []).filter((i) => !idsNovos.has(i.id as string));
  if (removidos.length) {
    await escreverAtomico(
      path.join(dir, "_lixeira", `${nome}-removidos-${carimbo()}.json`),
      json({ removidosEm: agoraISO(), items: removidos }),
    );
  }
  const col: Colecao<T> = { ...atual, rev: revAtual + 1, items: novos };
  await escreverAtomico(arq, json(col));
  return col;
}

/**
 * Espelho das páginas de conhecimento em markdown/paginas/<slug>--<id>.md: se o app morrer, os documentos
 * continuam legíveis no Windows. Só regrava o arquivo cujo conteúdo mudou e apaga o espelho de página removida.
 * Falha aqui nunca derruba a gravação (o dado de verdade já está em paginas.json).
 */
async function espelharPaginasSemFila(paginas: Pagina[]) {
  try {
    const { dir } = await pastaPronta();
    const pasta = path.join(dir, "markdown", "paginas");
    await fs.mkdir(pasta, { recursive: true });
    const esperados = new Map<string, string>();
    for (const p of paginas) {
      const corpo = `# ${p.titulo || "Página sem título"}\n\n${p.texto.replace(/(!\[[^\]]*\]\()(arquivos\/)/g, "$1../../$2")}\n`;
      esperados.set(`${slugify(p.titulo || "pagina")}--${p.id}.md`, corpo);
    }
    for (const nome of await fs.readdir(pasta)) if (nome.endsWith(".md") && !esperados.has(nome)) await fs.unlink(path.join(pasta, nome));
    for (const [nome, corpo] of esperados) {
      const arq = path.join(pasta, nome);
      const atual = existsSync(arq) ? await fs.readFile(arq, "utf8") : null;
      if (atual !== corpo) await escreverAtomico(arq, corpo);
    }
  } catch {
    // o espelho é conveniência: não vale interromper quem está escrevendo
  }
}

// ---------- arquivos anexados ----------

export async function salvarArquivo(nomeOriginal: string, conteudo: Buffer) {
  const dir = await paraEscrita();
  const ano = String(new Date().getFullYear());
  const limpo = nomeOriginal.replace(/[^a-zA-Z0-9._ -]/g, "_").replace(/\s+/g, " ").slice(-120) || "arquivo";
  const nome = `${Date.now().toString(36)}-${limpo}`;
  const rel = `${ano}/${nome}`;
  const destino = path.join(dir, "arquivos", ano, nome);
  await fs.mkdir(path.dirname(destino), { recursive: true });
  await fs.writeFile(destino, conteudo, { flag: "wx" }); // nunca sobrescreve
  return { arquivo: rel, nomeArquivo: nomeOriginal, tamanho: conteudo.length };
}

export async function caminhoArquivo(rel: string) {
  const { dir } = await pastaPronta();
  const base = path.resolve(dir, "arquivos");
  const alvo = path.resolve(base, rel);
  if (!alvo.startsWith(base + path.sep)) throw new Error("Caminho inválido.");
  return alvo;
}

// ---------- baixar páginas (3.29) ----------
// Só lê. Quem monta o HTML é lib/exportar-paginas.ts; o PDF é esse HTML impresso pelo navegador do usuário.

/** As páginas e as categorias, para montar o arquivo baixado. Recusa se paginas.json estiver ilegível. */
export async function lerPaginasParaBaixar(): Promise<{ paginas: Pagina[]; categorias: Categoria[] }> {
  const { dir } = await pastaPronta();
  const avisos: string[] = [];
  const paginas = await lerColecao<Pagina>(dir, "paginas", normalizarPagina, avisos);
  if (paginas.rev < 0) throw new Error(avisos[0] ?? "O arquivo das páginas está ilegível.");
  const categorias = await lerColecao<Categoria>(dir, "categorias", normalizarCategoria, []);
  return { paginas: paginas.items, categorias: categorias.items };
}

/** Teto de uma imagem anexada dentro do arquivo baixado, e da soma de todas. */
export const TETO_DA_IMAGEM_BAIXADA = 15 * 1024 * 1024;
export const TETO_DAS_IMAGENS_BAIXADAS = 80 * 1024 * 1024;

/**
 * As imagens anexadas (caminhos dentro de arquivos/), como data: para irem dentro do arquivo baixado. PNG, JPG,
 * GIF, WebP e, desde a 3.31, SVG (numa <img>, que não roda nada; ver tipoDaImagem em lib/exportar-paginas.ts). A
 * que falta, passa do teto ou tem outro tipo fica de fora, e o texto mostra "[imagem]" no lugar.
 */
export async function lerImagensParaBaixar(rels: string[], tipoDe: (rel: string) => string | null): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  let soma = 0;
  for (const rel of rels) {
    const tipo = tipoDe(rel);
    if (!tipo || out.has(rel)) continue;
    try {
      const alvo = await caminhoArquivo(rel);
      const st = await fs.stat(alvo);
      if (!st.isFile() || st.size > TETO_DA_IMAGEM_BAIXADA || soma + st.size > TETO_DAS_IMAGENS_BAIXADAS) continue;
      const dados = await fs.readFile(alvo);
      soma += dados.length;
      out.set(rel, `data:${tipo};base64,${dados.toString("base64")}`);
    } catch {
      // anexo que sumiu ou caminho estranho: a imagem fica de fora
    }
  }
  return out;
}

// ---------- espelho em markdown ----------

async function removerMarkdown(dir: string, id: string) {
  const pasta = path.join(dir, "markdown");
  if (!existsSync(pasta)) return;
  for (const n of await fs.readdir(pasta)) if (n.endsWith(`--${id}.md`)) await fs.unlink(path.join(pasta, n));
}

async function escreverMarkdown(dir: string, t: Tarefa) {
  // O espelho é só leitura para humanos: se categorias.json estiver ilegível, a tarefa é espelhada assim mesmo,
  // sem o nome da categoria. (Isso não toca no arquivo de categorias, que continua protegido contra sobrescrita.)
  let cat: Categoria | undefined;
  try {
    const cats = await lerJson<Colecao<Categoria>>(path.join(dir, "categorias.json"), { rev: 0, items: [] });
    cat = cats.items?.find((c) => c.id === t.categoriaId);
  } catch {
    cat = undefined;
  }
  await removerMarkdown(dir, t.id);
  await escreverAtomico(
    path.join(dir, "markdown", `${slugify(t.titulo)}--${t.id}.md`),
    tarefaParaMarkdown(t, cat?.nome),
  );
}

// ---------- restaurar um backup ----------

/** Nomes de pasta que o app cria em _backups. Qualquer outra coisa não é restaurada por aqui. */
const NOME_DE_BACKUP = /^(\d{4}-\d{2}-\d{2}|(manual|pre-migracao|pre-restauracao|pre-importacao)-[a-zA-Z0-9-]{1,80})$/;

async function pastaDoBackup(dir: string, nome: string): Promise<string> {
  if (typeof nome !== "string" || !NOME_DE_BACKUP.test(nome)) throw new Error("Nome de backup inválido.");
  const base = path.resolve(dir, "_backups");
  const pasta = path.resolve(base, nome);
  if (!pasta.startsWith(base + path.sep)) throw new Error("Nome de backup inválido.");
  const st = await fs.stat(pasta).catch(() => null);
  if (!st?.isDirectory()) throw new Error("Este backup não existe mais na pasta de dados.");
  return pasta;
}

interface ConteudoDoBackup {
  schemaVersion: number;
  /** id -> tarefa como está no backup (objeto bruto, com os campos que este app não conhece). */
  tarefas: Map<string, Record<string, unknown>>;
  /** Só as coleções que existem no backup. */
  colecoes: Map<NomeColecao, Colecao<Record<string, unknown>>>;
}

/** Lê o backup inteiro e confere tudo ANTES de qualquer escrita: se algo estiver ilegível, a restauração nem começa. */
async function lerBackup(pasta: string): Promise<ConteudoDoBackup> {
  const meta = await lerJson<Meta | null>(path.join(pasta, "nexo.json"), null);
  const schemaVersion = Number(meta?.schemaVersion) || 1;
  const tarefas = new Map<string, Record<string, unknown>>();
  const pastaTarefas = path.join(pasta, "tarefas");
  if (existsSync(pastaTarefas)) {
    const nomes = (await fs.readdir(pastaTarefas)).filter((n) => n.endsWith(".json")).sort();
    for (const nome of nomes) {
      const bruto = await lerJson<Record<string, unknown> | null>(path.join(pastaTarefas, nome), null);
      if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) throw new Error(`O arquivo ${nome} do backup não tem uma tarefa.`);
      const id = bruto.id;
      if (typeof id !== "string" || !ID_VALIDO.test(id)) throw new Error(`O arquivo ${nome} do backup tem uma tarefa com ID inválido.`);
      // cópia de conflito do OneDrive dentro do backup: vale o arquivo com o nome certo
      if (tarefas.has(id) && nome !== `${id}.json`) continue;
      tarefas.set(id, bruto);
    }
  }
  const colecoes = new Map<NomeColecao, Colecao<Record<string, unknown>>>();
  for (const nome of COLECOES) {
    const arq = path.join(pasta, `${nome}.json`);
    if (!existsSync(arq)) continue;
    const c = await lerJson<Colecao<Record<string, unknown>> | null>(arq, null);
    if (!c || typeof c !== "object" || !Array.isArray(c.items)) throw new Error(`O arquivo ${nome}.json do backup não tem o formato esperado.`);
    colecoes.set(nome, c);
  }
  return { schemaVersion, tarefas, colecoes };
}

export interface PreviaDoBackup {
  nome: string;
  schemaVersion: number;
  /** Dá para restaurar com esta versão do app? */
  restauravel: boolean;
  motivo: string | null;
  tarefasNoBackup: number;
  /** Tarefas que existem hoje e não estão no backup: vão para a lixeira. */
  saem: { id: string; titulo: string }[];
  /** Tarefas que estão no backup e não existem hoje: voltam. */
  voltam: { id: string; titulo: string }[];
  /** Tarefas que existem nos dois e estão diferentes: voltam ao que eram. */
  mudam: { id: string; titulo: string }[];
  colecoes: { nome: NomeColecao; noBackup: number | null; agora: number | null }[];
}

const tituloDe = (t: Record<string, unknown> | Partial<Tarefa>) => (typeof t.titulo === "string" && t.titulo ? t.titulo : "(sem título)");
/** O que importa numa tarefa para dizer se ela mudou: tudo menos o número da revisão e o carimbo de gravação. */
const miolo = (t: Record<string, unknown>) => JSON.stringify({ ...t, rev: 0, atualizadaEm: "" });

/** O que mudaria se este backup fosse restaurado. Só lê. */
export async function previaDoBackup(nome: string): Promise<PreviaDoBackup> {
  const { dir } = await pastaPronta();
  const backup = await lerBackup(await pastaDoBackup(dir, nome));
  const atuais = new Map<string, Record<string, unknown>>();
  const ilegiveis: string[] = [];
  for (const arq of (await fs.readdir(path.join(dir, "tarefas"))).filter((n) => n.endsWith(".json"))) {
    try {
      const t = await lerJson<Record<string, unknown> | null>(path.join(dir, "tarefas", arq), null);
      if (t && typeof t.id === "string") atuais.set(t.id, t);
    } catch {
      ilegiveis.push(arq);
    }
  }
  const colecoes: PreviaDoBackup["colecoes"] = [];
  for (const c of COLECOES) {
    let agora: number | null = null;
    try {
      const atual = await lerJson<Colecao<unknown> | null>(path.join(dir, `${c}.json`), null);
      agora = atual ? (atual.items || []).length : 0;
    } catch {
      agora = null; // ilegível hoje
    }
    colecoes.push({ nome: c, noBackup: backup.colecoes.has(c) ? backup.colecoes.get(c)!.items.length : null, agora });
  }
  const maisNovo = backup.schemaVersion > SCHEMA_APP;
  return {
    nome,
    schemaVersion: backup.schemaVersion,
    restauravel: !maisNovo,
    motivo: maisNovo ? "Este backup foi feito por uma versão mais nova do Nexo. Atualize o app antes de restaurá-lo." : null,
    tarefasNoBackup: backup.tarefas.size,
    saem: [...atuais].filter(([id]) => !backup.tarefas.has(id)).map(([id, t]) => ({ id, titulo: tituloDe(t) })),
    voltam: [...backup.tarefas].filter(([id]) => !atuais.has(id)).map(([id, t]) => ({ id, titulo: tituloDe(t) })),
    mudam: [...backup.tarefas].filter(([id, t]) => atuais.has(id) && miolo(atuais.get(id)!) !== miolo(t)).map(([id, t]) => ({ id, titulo: tituloDe(t) })),
    colecoes,
  };
}

/**
 * Volta os dados ao que eram num backup.
 * - Antes de tudo, tira uma foto do estado de agora em _backups/pre-restauracao-<carimbo> (nunca é podada):
 *   restaurar também tem volta.
 * - O backup é lido e conferido inteiro antes da primeira escrita.
 * - Tarefa que existe hoje e não está no backup vai para a lixeira (restaurável), não é apagada.
 * - Coleção que não existe no backup (backup de versão antiga) fica como está.
 * - A revisão de tudo o que é regravado sobe além da atual: uma aba aberta com dados velhos recebe 409 e recarrega,
 *   em vez de gravar por cima do que foi restaurado.
 * - Anexos (arquivos/) não entram em backup e nunca são apagados: os links continuam valendo.
 */
async function restaurarBackupSemFila(nome: string) {
  const dir = await paraEscrita();
  const pasta = await pastaDoBackup(dir, nome);
  const backup = await lerBackup(pasta);
  if (backup.schemaVersion > SCHEMA_APP) throw new Error("Este backup foi feito por uma versão mais nova do Nexo. Atualize o app antes de restaurá-lo.");

  const foto = path.basename(await snapshot(dir, `pre-restauracao-${carimbo()}`));

  // 1) o que está no backup volta (tarefas e coleções)
  const pastaTarefas = path.join(dir, "tarefas");
  const revDe = async (arq: string) => {
    try {
      return Number((await lerJson<{ rev?: unknown } | null>(arq, null))?.rev) || 0;
    } catch {
      return 0; // ilegível hoje: é justamente o caso em que restaurar mais ajuda
    }
  };
  const restauradas: Tarefa[] = [];
  for (const [id, bruta] of backup.tarefas) {
    const arq = path.join(pastaTarefas, `${id}.json`);
    const t = normalizarTarefa({ ...bruta, rev: Math.max(Number(bruta.rev) || 0, await revDe(arq)) + 1 } as Partial<Tarefa>);
    await escreverAtomico(arq, json(t));
    restauradas.push(t);
  }
  const colecoesRestauradas: NomeColecao[] = [];
  for (const [nomeCol, col] of backup.colecoes) {
    const arq = path.join(dir, `${nomeCol}.json`);
    await escreverAtomico(arq, json({ ...col, rev: Math.max(Number(col.rev) || 0, await revDe(arq)) + 1 }));
    colecoesRestauradas.push(nomeCol);
  }

  // 2) só depois, o que não existia no backup sai para a lixeira
  const paraLixeira: string[] = [];
  for (const arqNome of (await fs.readdir(pastaTarefas)).filter((n) => n.endsWith(".json"))) {
    const arq = path.join(pastaTarefas, arqNome);
    let id = arqNome.replace(/\.json$/, "");
    try {
      const t = await lerJson<{ id?: unknown } | null>(arq, null);
      if (typeof t?.id === "string") id = t.id;
    } catch {
      // ilegível: sai do caminho do mesmo jeito, e continua guardado na lixeira e na foto
    }
    if (backup.tarefas.has(id) && arqNome === `${id}.json`) continue;
    const destino = path.join(dir, "_lixeira", `tarefa-${ID_VALIDO.test(id) ? id : "ilegivel"}-${carimbo()}${paraLixeira.length ? `-${paraLixeira.length}` : ""}.json`);
    await fs.mkdir(path.dirname(destino), { recursive: true });
    await fs.copyFile(arq, destino);
    await fs.unlink(arq);
    if (ID_VALIDO.test(id)) await removerMarkdown(dir, id).catch(() => {});
    paraLixeira.push(id);
  }

  // 3) se o backup é de um formato mais antigo, a versão volta junto e a migração roda na próxima leitura
  if (backup.schemaVersion < SCHEMA_APP && existsSync(path.join(pasta, "nexo.json"))) {
    await fs.copyFile(path.join(pasta, "nexo.json"), path.join(dir, "nexo.json"));
  }
  preparos.delete(dir);

  // 4) espelhos em Markdown (conveniência: falha aqui não desfaz nada)
  for (const t of restauradas) await escreverMarkdown(dir, t).catch(() => {});
  if (backup.colecoes.has("paginas")) await espelharPaginas(backup.colecoes.get("paginas")!.items.map((p) => normalizarPagina(p as Partial<Pagina>)));

  return { backup: nome, foto, tarefas: restauradas.length, paraLixeira: paraLixeira.length, colecoes: colecoesRestauradas };
}

// ---------- importar um arquivo exportado (nexo-export-*.json) ----------

/** O que está na pasta hoje, como está no disco, para comparar com o arquivo. Coleção ilegível vem como null. */
async function lerDaqui(dir: string): Promise<DadosDaqui> {
  const tarefas: Record<string, unknown>[] = [];
  const pastaTarefas = path.join(dir, "tarefas");
  for (const nome of (await fs.readdir(pastaTarefas)).filter((n) => n.endsWith(".json")).sort()) {
    const id = nome.replace(/\.json$/, "");
    try {
      const t = await lerJson<Record<string, unknown> | null>(path.join(pastaTarefas, nome), null);
      // cópia de conflito do OneDrive ("t1-NOMEDOPC.json") não é a tarefa: vale o arquivo com o nome certo
      if (t && typeof t.id === "string" && nome === `${t.id}.json`) tarefas.push(t);
    } catch {
      // arquivo de tarefa ilegível: conta como "está aqui e é diferente", para só ser trocado se o usuário escolher
      if (ID_VALIDO.test(id)) tarefas.push({ id, ilegivel: true });
    }
  }
  const aqui = { tarefas } as DadosDaqui;
  for (const c of COLECOES) {
    try {
      const col = await lerJson<Colecao<Record<string, unknown>> | null>(path.join(dir, `${c}.json`), null);
      aqui[c] = col && Array.isArray(col.items) ? col.items : [];
    } catch {
      aqui[c] = null;
    }
  }
  return aqui;
}

/** Dá para importar este arquivo com esta versão do app? Devolve o motivo quando não dá. */
function porQueNaoImporta(arquivo: ArquivoExportado, previa: GrupoDaPrevia[]): string | null {
  if (arquivo.schema !== null && arquivo.schema > SCHEMA_APP) return "Este arquivo foi exportado por uma versão mais nova do Nexo. Atualize o app antes de importar.";
  if (arquivo.schema !== null && arquivo.schema < SCHEMA_APP) return "Este arquivo é de um formato de dados mais antigo. Abra os dados originais com esta versão do Nexo e exporte de novo.";
  const travados = gruposTravados(previa);
  if (travados.length) return `Nesta pasta, ${travados.map((g) => `${g}.json`).join(", ")} não ${travados.length === 1 ? "pôde ser lido" : "puderam ser lidos"}. Restaure um backup antes de importar.`;
  return null;
}

/** Quantos anexos os links do arquivo citam e não estão na pasta arquivos/ (o export não leva os anexos). */
async function anexosQueFaltam(dir: string, arquivo: ArquivoExportado): Promise<number> {
  const base = path.resolve(dir, "arquivos");
  let faltam = 0;
  for (const l of arquivo.grupos.links.slice(0, 20_000)) {
    const rel = typeof l.arquivo === "string" ? l.arquivo : "";
    if (!rel) continue;
    const alvo = path.resolve(base, rel);
    if (!alvo.startsWith(base + path.sep) || !existsSync(alvo)) faltam++;
  }
  return faltam;
}

export interface PreviaDeImportar {
  exportadoEm: string | null;
  schema: number | null;
  importavel: boolean;
  motivo: string | null;
  /** Itens do arquivo deixados de fora por não terem um id que sirva. */
  ignorados: number;
  grupos: ResumoDoGrupo[];
  anexosQueFaltam: number;
}

/** O que mudaria se este arquivo fosse importado. Só lê. */
export async function previaDeImportar(texto: string): Promise<PreviaDeImportar> {
  const { dir } = await pastaPronta();
  const arquivo = lerExportacao(texto);
  const previa = previaDaImportacao(arquivo, await lerDaqui(dir));
  const motivo = porQueNaoImporta(arquivo, previa);
  return {
    exportadoEm: arquivo.exportadoEm,
    schema: arquivo.schema,
    importavel: !motivo,
    motivo,
    ignorados: arquivo.ignorados,
    grupos: resumoDaPrevia(previa),
    anexosQueFaltam: await anexosQueFaltam(dir, arquivo),
  };
}

/**
 * Traz para a pasta o que está num arquivo exportado.
 * - Importar soma: o que não existe aqui entra; nada daqui é apagado nem vai para a lixeira.
 * - Mesmo id nos dois lados com conteúdo diferente: o `modo` decide (manter o daqui, o mais recente, ou o do arquivo).
 * - O arquivo é lido e conferido inteiro antes da primeira escrita, e antes dela o estado de agora vai para
 *   _backups/pre-importacao-<carimbo> (nunca é podado): importar também tem volta, por "Restaurar".
 * - A revisão do que é gravado sobe além da atual, para uma aba aberta com dados velhos receber 409.
 * - Anexos (arquivos/) não fazem parte do export: os links continuam apontando para o caminho de sempre.
 */
async function importarExportacaoSemFila(texto: string, modo: ModoDeImportacao) {
  const dir = await paraEscrita();
  const arquivo = lerExportacao(texto);
  const aqui = await lerDaqui(dir);
  const motivo = porQueNaoImporta(arquivo, previaDaImportacao(arquivo, aqui));
  if (motivo) throw new Error(motivo);

  const plano = planoDaImportacao(arquivo, aqui, modo);
  const entraram = plano.reduce((n, p) => n + p.entram.length, 0);
  const trocados = plano.reduce((n, p) => n + p.trocam.length, 0);
  const mantidos = plano.reduce((n, p) => n + p.mantidos, 0);
  if (!entraram && !trocados) return { foto: null, entraram, trocados, mantidos, ignorados: arquivo.ignorados };

  // snapshot() não copia de novo se a pasta já existe: duas importações no mesmo segundo ganhariam a mesma foto,
  // e a segunda ficaria sem a volta dela. Por isso o nome é sempre de uma pasta que ainda não existe.
  let nomeDaFoto = `pre-importacao-${carimbo()}`;
  for (let n = 2; existsSync(path.join(dir, "_backups", nomeDaFoto)); n++) nomeDaFoto = `pre-importacao-${carimbo()}-${n}`;
  const foto = path.basename(await snapshot(dir, nomeDaFoto));
  const revDe = async (arq: string) => {
    try {
      return Number((await lerJson<{ rev?: unknown } | null>(arq, null))?.rev) || 0;
    } catch {
      return 0; // ilegível hoje: o usuário escolheu trocar pelo do arquivo, e o que estava aqui ficou na foto
    }
  };

  const gravadas: Tarefa[] = [];
  let paginasMudaram = false;
  for (const p of plano) {
    if (!p.entram.length && !p.trocam.length) continue;
    if (p.grupo === "tarefas") {
      for (const bruta of [...p.entram, ...p.trocam]) {
        const arq = path.join(dir, "tarefas", `${bruta.id as string}.json`);
        const t = normalizarTarefa({ ...bruta, rev: Math.max(Number(bruta.rev) || 0, await revDe(arq)) + 1 } as Partial<Tarefa>);
        await escreverAtomico(arq, json(t));
        gravadas.push(t);
      }
      continue;
    }
    const arq = path.join(dir, `${p.grupo}.json`);
    const atual = await lerJson<Colecao<Record<string, unknown>>>(arq, { rev: 0, items: [] });
    const items = colecaoComPlano(Array.isArray(atual.items) ? atual.items : [], p);
    await escreverAtomico(arq, json({ ...atual, rev: (Number(atual.rev) || 0) + 1, items }));
    if (p.grupo === "paginas") {
      paginasMudaram = true;
      await espelharPaginas(items.map((x) => normalizarPagina(x as Partial<Pagina>)));
    }
  }

  // espelhos em Markdown (conveniência: falha aqui não desfaz nada)
  for (const t of gravadas) await escreverMarkdown(dir, t).catch(() => {});
  return { foto, entraram, trocados, mantidos, ignorados: arquivo.ignorados, paginas: paginasMudaram };
}

// ---------- verificação de integridade (só leitura) ----------

/** O que existe no disco e os dados não contam: usado por lib/integridade.ts. */
export async function inventarioDaPasta() {
  const { dir } = await pastaPronta();
  const listar = async (pasta: string) => (existsSync(pasta) ? fs.readdir(pasta, { withFileTypes: true }) : []);

  const anexos: { rel: string; tamanho: number }[] = [];
  for (const ano of await listar(path.join(dir, "arquivos"))) {
    if (!ano.isDirectory()) continue;
    for (const f of await listar(path.join(dir, "arquivos", ano.name))) {
      if (!f.isFile()) continue;
      const st = await fs.stat(path.join(dir, "arquivos", ano.name, f.name)).catch(() => null);
      anexos.push({ rel: `${ano.name}/${f.name}`, tamanho: st?.size ?? 0 });
    }
  }

  const raiz = (await listar(dir)).filter((f) => f.isFile()).map((f) => f.name);
  const tarefas = (await listar(path.join(dir, "tarefas"))).filter((f) => f.isFile()).map((f) => f.name);
  let bytes = 0;
  let maior = { nome: "", bytes: 0 };
  for (const n of tarefas.filter((x) => x.endsWith(".json"))) {
    const st = await fs.stat(path.join(dir, "tarefas", n)).catch(() => null);
    bytes += st?.size ?? 0;
    if ((st?.size ?? 0) > maior.bytes) maior = { nome: n, bytes: st?.size ?? 0 };
  }
  for (const n of raiz.filter((x) => x.endsWith(".json"))) bytes += (await fs.stat(path.join(dir, n)).catch(() => null))?.size ?? 0;

  const lixeira = (await listar(path.join(dir, "_lixeira"))).map((f) => f.name);
  const backups = (await listar(path.join(dir, "_backups"))).filter((f) => f.isDirectory()).map((f) => f.name).sort();
  const espelhos = (await listar(path.join(dir, "markdown"))).filter((f) => f.isFile() && f.name.endsWith(".md")).map((f) => f.name);
  return { anexos, raiz, tarefas, bytes, maior, lixeira, backups, espelhos };
}

// ---------- mídia das páginas de vídeo ----------
// Vídeo e áudio são grandes: entram em disco em pedaços (nunca inteiros na memória) e saem em pedaços,
// com suporte a "Range", que é o que deixa o player pular para qualquer ponto.

const TIPOS_DE_MIDIA: Record<string, string> = {
  ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".ogv": "video/ogg", ".mov": "video/quicktime", ".mkv": "video/x-matroska",
  ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".wav": "audio/wav", ".ogg": "audio/ogg", ".oga": "audio/ogg", ".opus": "audio/ogg", ".flac": "audio/flac",
};
export const TETO_DE_MIDIA = 4 * 1024 * 1024 * 1024;
const tipoDeMidia = (arquivo: string) => TIPOS_DE_MIDIA[path.extname(arquivo).toLowerCase()];

/**
 * Grava um vídeo ou áudio na pasta de dados, lendo o corpo do pedido aos poucos. Nunca sobrescreve.
 * `anunciado` é o tamanho que o navegador disse que ia mandar (Content-Length): se chegar outra coisa, o envio
 * foi cortado no caminho e nada fica gravado (até a 3.24.1 o proxy cortava em 10 MB e o vídeo era gravado assim).
 */
export async function salvarMidia(nomeOriginal: string, corpo: ReadableStream<Uint8Array> | null, anunciado: number | null = null) {
  const dir = await paraEscrita();
  if (!corpo) throw new Error("Nenhum arquivo enviado.");
  if (!tipoDeMidia(nomeOriginal)) throw new Error("Esse tipo de arquivo não é aceito como vídeo. Use MP4, WebM, MOV, MKV, MP3, M4A, WAV ou OGG.");
  const ano = String(new Date().getFullYear());
  const limpo = nomeOriginal.replace(/[^a-zA-Z0-9._ -]/g, "_").replace(/\s+/g, " ").slice(-120) || "video";
  const nome = `${Date.now().toString(36)}-${limpo}`;
  const destino = path.join(dir, "arquivos", ano, nome);
  await fs.mkdir(path.dirname(destino), { recursive: true });
  const arquivo = await fs.open(destino, "wx"); // nunca sobrescreve
  let tamanho = 0;
  try {
    const leitor = corpo.getReader();
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      tamanho += value.byteLength;
      if (tamanho > TETO_DE_MIDIA) throw new Error("Arquivo grande demais (o limite é 4 GB). Deixe o vídeo numa pasta do computador e aponte para ele, sem copiar.");
      await arquivo.write(value);
    }
    if (anunciado != null && tamanho !== anunciado)
      throw new Error(`O vídeo chegou incompleto (${tamanho} de ${anunciado} bytes) e não foi gravado. Tente enviar de novo.`);
    await arquivo.close();
  } catch (e) {
    // envio interrompido ou grande demais: não fica um arquivo pela metade na pasta
    await arquivo.close().catch(() => {});
    await fs.unlink(destino).catch(() => {});
    throw e;
  }
  if (!tamanho) {
    await fs.unlink(destino).catch(() => {});
    throw new Error("O arquivo chegou vazio.");
  }
  return { arquivo: `${ano}/${nome}`, nomeArquivo: nomeOriginal, tamanho };
}

/**
 * Abre um vídeo para tocar: `rel` é um arquivo de arquivos/; `paginaId` é o vídeo que a página aponta num
 * caminho deste computador. O caminho vem do que está gravado na página, nunca do pedido, e só toca arquivo
 * com extensão de vídeo ou áudio.
 */
export async function abrirMidia(ref: { rel?: string | null; paginaId?: string | null }, faixa: string | null) {
  let alvo: string;
  if (ref.rel) alvo = await caminhoArquivo(ref.rel);
  else {
    const { dir } = await pastaPronta();
    if (!ref.paginaId || !ID_VALIDO.test(ref.paginaId)) throw new Error("Vídeo não informado.");
    const paginas = await lerJson<Colecao<Partial<Pagina>>>(path.join(dir, "paginas.json"), { rev: 0, items: [] });
    const pagina = (paginas.items || []).find((p) => p.id === ref.paginaId);
    const caminho = pagina ? normalizarPagina(pagina).video?.caminho : undefined;
    if (!caminho) throw new Error("Esta página não aponta para um vídeo deste computador.");
    alvo = path.resolve(caminho);
  }
  const tipo = tipoDeMidia(alvo);
  if (!tipo) throw new Error("Esse arquivo não é um vídeo nem um áudio que o Nexo saiba tocar.");
  const st = await fs.stat(alvo).catch(() => null);
  if (!st?.isFile()) throw new Error("O arquivo do vídeo não foi encontrado neste computador.");

  // "bytes=inicio-fim", "bytes=inicio-" ou "bytes=-ultimos"
  let inicio = 0;
  let fim = st.size - 1;
  let parcial = false;
  const m = /^bytes=(\d*)-(\d*)$/.exec((faixa || "").trim());
  if (m && (m[1] || m[2])) {
    if (m[1]) {
      inicio = Number(m[1]);
      if (m[2]) fim = Math.min(Number(m[2]), st.size - 1);
    } else inicio = Math.max(0, st.size - Number(m[2]));
    if (!Number.isFinite(inicio) || !Number.isFinite(fim) || inicio > fim || inicio >= st.size) return { tipo, tamanho: st.size, foraDaFaixa: true as const };
    parcial = true;
  }
  const { createReadStream } = await import("node:fs");
  return { tipo, tamanho: st.size, inicio, fim, parcial, foraDaFaixa: false as const, fluxo: createReadStream(alvo, { start: inicio, end: fim }) };
}

// ---------- histórico de versões das páginas ----------
// Antes de uma página mudar, o texto que ela tinha é guardado em _historico/paginas/<id>/<carimbo>.json.
// Uma versão por "sessão de edição": enquanto a última guardada tiver menos de 10 minutos, as gravações
// automáticas seguintes não criam outra. A exceção é o corte grande (apagar boa parte do texto de uma vez):
// esse guarda a versão na hora, porque é justamente o acidente que o histórico existe para desfazer.
// Só mudança de texto conta: renomear a página não gasta a versão da sessão.
// Ficam as 40 mais recentes de cada página.

const ESPERA_ENTRE_VERSOES_MS = 10 * 60 * 1000;
const VERSOES_POR_PAGINA = 40;
const VERSAO_VALIDA = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}$/;
/** Perdeu de uma vez pelo menos 30% do texto (e não só meia dúzia de letras). */
const corteGrande = (antigo: string, novo: string) => antigo.length - novo.length >= 40 && antigo.length - novo.length >= antigo.length * 0.3;
const dataDaVersao = (v: string) => new Date(`${v.slice(0, 10)}T${v.slice(11).replace(/-/g, ":")}Z`).getTime();

/** Chamada antes de gravar as páginas: guarda como estava cada página que vai mudar. Nunca impede a gravação. */
async function guardarVersoesDasPaginasSemFila(novas: Partial<Pagina>[]) {
  try {
    const { dir } = await pastaPronta();
    const atual = await lerJson<Colecao<Partial<Pagina>>>(path.join(dir, "paginas.json"), { rev: 0, items: [] });
    const porId = new Map(novas.filter((p) => p && typeof p.id === "string").map((p) => [p.id as string, p]));
    for (const antiga of atual.items || []) {
      const id = antiga.id;
      if (typeof id !== "string" || !ID_VALIDO.test(id)) continue;
      const nova = porId.get(id);
      // página em branco ainda não tem o que guardar; quem não mudou de texto também não
      const antes = str(antiga.texto);
      if (!nova || !antes.trim()) continue;
      if (typeof nova.texto !== "string" || nova.texto === antes) continue;
      const pasta = path.join(dir, "_historico", "paginas", id);
      const versoes = existsSync(pasta) ? (await fs.readdir(pasta)).filter((n) => VERSAO_VALIDA.test(n.replace(/\.json$/, ""))).sort() : [];
      const ultima = versoes.at(-1)?.replace(/\.json$/, "");
      if (ultima && Date.now() - dataDaVersao(ultima) < ESPERA_ENTRE_VERSOES_MS && !corteGrande(antes, nova.texto)) continue;
      const arquivo = path.join(pasta, `${carimbo()}.json`);
      // duas gravações no mesmo segundo: a primeira guardou o estado mais antigo, que é o que vale
      if (existsSync(arquivo)) continue;
      await escreverAtomico(arquivo, json({ titulo: str(antiga.titulo), texto: antes, atualizadaEm: str(antiga.atualizadaEm), guardadaEm: agoraISO() }));
      for (const velha of versoes.slice(0, Math.max(0, versoes.length + 1 - VERSOES_POR_PAGINA))) await fs.unlink(path.join(pasta, velha)).catch(() => {});
    }
  } catch {
    // o histórico é uma rede a mais: falha aqui não pode impedir o usuário de salvar
  }
}

const str = (x: unknown) => (typeof x === "string" ? x : "");

async function pastaDoHistorico(paginaId: string) {
  const { dir } = await pastaPronta();
  if (!ID_VALIDO.test(paginaId)) throw new Error("Página inválida.");
  return path.join(dir, "_historico", "paginas", paginaId);
}

/** As versões guardadas de uma página, da mais nova para a mais antiga. */
export async function listarVersoes(paginaId: string) {
  const pasta = await pastaDoHistorico(paginaId);
  if (!existsSync(pasta)) return [];
  const out: { versao: string; titulo: string; palavras: number; guardadaEm: string }[] = [];
  for (const n of (await fs.readdir(pasta)).sort().reverse()) {
    const versao = n.replace(/\.json$/, "");
    if (!VERSAO_VALIDA.test(versao)) continue;
    try {
      const v = await lerJson<{ titulo?: unknown; texto?: unknown; guardadaEm?: unknown }>(path.join(pasta, n), {});
      out.push({ versao, titulo: str(v.titulo), palavras: (str(v.texto).match(/\S+/g) ?? []).length, guardadaEm: str(v.guardadaEm) || new Date(dataDaVersao(versao)).toISOString() });
    } catch {
      // versão ilegível não aparece na lista (o arquivo continua na pasta)
    }
  }
  return out;
}

export async function lerVersao(paginaId: string, versao: string) {
  const pasta = await pastaDoHistorico(paginaId);
  if (!VERSAO_VALIDA.test(versao)) throw new Error("Versão inválida.");
  const v = await lerJson<{ titulo?: unknown; texto?: unknown; guardadaEm?: unknown } | null>(path.join(pasta, `${versao}.json`), null);
  if (!v) throw new Error("Esta versão não existe mais.");
  return { versao, titulo: str(v.titulo), texto: str(v.texto), guardadaEm: str(v.guardadaEm) };
}

// ---------- cópia extra, fora da pasta de dados (3.27) ----------

/*
  Os backups diários moram dentro da pasta de dados, que normalmente está no OneDrive: se a pasta for apagada ou a
  sincronização estragar algo, eles vão junto. A cópia extra é uma pasta escolhida em cada PC (de preferência no
  disco local, fora do OneDrive) que recebe, uma vez por dia, a foto dos dados e os anexos que ainda não tem.
  Regras: (1) a pasta fica no config deste PC, não nos dados; (2) dentro dela o app só escreve em backups/ e
  arquivos/, e só apaga as fotos diárias mais antigas de backups/ (nomes AAAA-MM-DD); (3) a foto do dia é montada
  numa pasta temporária e só depois troca a de mesmo dia; (4) vídeos e áudios ficam de fora (são grandes, e o
  original costuma estar com você); (5) o exemplo nunca é copiado; (6) falhar aqui nunca impede uma gravação.
*/
const ESTADO_DA_COPIA = path.join(CONFIG_DIR, "copia-extra.json");
const COPIAS_EXTRAS_MANTIDAS = 30;

export interface UltimaCopiaExtra { em: string; ok: boolean; erro?: string; dir?: string; tarefas?: number; anexos?: number; anexosNovos?: number }
export interface EstadoDaCopiaExtra { dir: string | null; pareceOneDrive: boolean; ultima: UltimaCopiaExtra | null; disponivel: boolean }

/** A pasta escolhida, conferida: nunca a pasta de dados, nada dentro dela, nem dentro da pasta do app. */
function conferirPastaExtra(bruta: string, dados: string | null): string {
  const dir = path.resolve(bruta.trim().replace(/^["']|["']$/g, ""));
  if (!bruta.trim()) throw new Error("Escreva o caminho da pasta.");
  const dentro = (a: string, b: string) => a === b || a.startsWith(b + path.sep);
  if (dados && (dentro(dir, path.resolve(dados)) || dentro(path.resolve(dados), dir)))
    throw new Error("A cópia extra precisa ficar fora da pasta de dados (e a pasta de dados fora dela): senão ela some junto com os dados.");
  const app = path.resolve(/*turbopackIgnore: true*/ process.cwd());
  if (dentro(dir, app)) throw new Error("A cópia extra não pode ficar dentro da pasta do app: uma atualização do Nexo a apagaria.");
  if (dentro(dir, path.resolve(CONFIG_DIR))) throw new Error("Escolha uma pasta fora da configuração do Nexo.");
  return dir;
}

function pareceOneDrive(dir: string) {
  const bases = [process.env.OneDrive, process.env.OneDriveCommercial, process.env.OneDriveConsumer].filter(Boolean) as string[];
  return /onedrive/i.test(dir) || bases.some((b) => path.resolve(dir).toLowerCase().startsWith(path.resolve(b).toLowerCase()));
}

async function lerUltimaCopia(): Promise<UltimaCopiaExtra | null> {
  try {
    const j = JSON.parse(await fs.readFile(ESTADO_DA_COPIA, "utf8"));
    return j && typeof j === "object" && typeof j.em === "string" ? (j as UltimaCopiaExtra) : null;
  } catch {
    return null;
  }
}

export async function estadoDaCopiaExtra(): Promise<EstadoDaCopiaExtra> {
  const cfg = await lerConfig();
  const dir = cfg.copiaExtra && typeof cfg.copiaExtra.dir === "string" && cfg.copiaExtra.dir ? cfg.copiaExtra.dir : null;
  const { dir: dados } = await obterDataDir();
  return { dir, pareceOneDrive: dir ? pareceOneDrive(dir) : false, ultima: await lerUltimaCopia(), disponivel: !!dados && !(dados && pastaDoExemplo(cfg) === dados) };
}

/** Escolhe (ou tira, com null) a pasta da cópia extra deste PC. Confere que dá para escrever lá antes de guardar. */
async function definirCopiaExtraSemFila(bruta: string | null) {
  const cfg = await lerConfig();
  await fs.mkdir(CONFIG_DIR, { recursive: true });
  if (bruta === null) {
    const { copiaExtra: _c, ...resto } = cfg;
    await escreverAtomico(CONFIG_FILE, JSON.stringify(resto, null, 2));
    return estadoDaCopiaExtra();
  }
  const { dir: dados } = await obterDataDir();
  const dir = conferirPastaExtra(bruta, dados);
  await fs.mkdir(dir, { recursive: true });
  const teste = path.join(dir, `.teste-escrita-${process.pid}`);
  await fs.writeFile(teste, "ok");
  await fs.unlink(teste);
  await escreverAtomico(CONFIG_FILE, JSON.stringify({ ...cfg, copiaExtra: { dir } }, null, 2));
  return estadoDaCopiaExtra();
}

const COPIA_EM_ANDAMENTO = ((globalThis as { __nexoCopiaExtra?: { atual: Promise<UltimaCopiaExtra | null> | null } }).__nexoCopiaExtra ??= { atual: null });

/** Faz a cópia extra agora (a do dia é trocada). Sem pasta escolhida, ou vendo o exemplo, não faz nada e devolve null. */
export function fazerCopiaExtra(): Promise<UltimaCopiaExtra | null> {
  if (COPIA_EM_ANDAMENTO.atual) return COPIA_EM_ANDAMENTO.atual;
  const p = copiarParaFora().finally(() => { COPIA_EM_ANDAMENTO.atual = null; });
  COPIA_EM_ANDAMENTO.atual = p;
  return p;
}

async function copiarParaFora(): Promise<UltimaCopiaExtra | null> {
  const cfg = await lerConfig();
  const escolhida = cfg.copiaExtra && typeof cfg.copiaExtra.dir === "string" ? cfg.copiaExtra.dir : "";
  if (!escolhida) return null;
  const { dir: dados } = await obterDataDir();
  if (!dados || pastaDoExemplo(cfg) === dados) return null;
  let ultima: UltimaCopiaExtra;
  try {
    const extra = conferirPastaExtra(escolhida, dados);
    const pastaFotos = path.join(extra, "backups");
    await fs.mkdir(pastaFotos, { recursive: true });
    // 1. a foto do dia, montada ao lado e trocada no fim
    const hoje = hojeISO();
    const parcial = path.join(pastaFotos, `.${hoje}-${process.pid}-${Math.random().toString(36).slice(2, 8)}.parcial`);
    await fs.mkdir(parcial, { recursive: true });
    for (const f of ["nexo.json", ...COLECOES.map((c) => `${c}.json`)]) {
      if (existsSync(path.join(dados, f))) await fs.copyFile(path.join(dados, f), path.join(parcial, f));
    }
    let tarefas = 0;
    if (existsSync(path.join(dados, "tarefas"))) {
      await fs.mkdir(path.join(parcial, "tarefas"), { recursive: true });
      for (const n of await fs.readdir(path.join(dados, "tarefas"))) {
        if (!n.endsWith(".json")) continue;
        await fs.copyFile(path.join(dados, "tarefas", n), path.join(parcial, "tarefas", n));
        tarefas++;
      }
    }
    const final = path.join(pastaFotos, hoje);
    await fs.rm(final, { recursive: true, force: true });
    await fs.rename(parcial, final);
    // sobras de uma cópia interrompida
    for (const n of await fs.readdir(pastaFotos)) if (n.endsWith(".parcial")) await fs.rm(path.join(pastaFotos, n), { recursive: true, force: true }).catch(() => {});
    // 2. poda: só as fotos diárias, as mais antigas
    const fotos = (await fs.readdir(pastaFotos)).filter((n) => /^\d{4}-\d{2}-\d{2}$/.test(n)).sort();
    for (const velha of fotos.slice(0, Math.max(0, fotos.length - COPIAS_EXTRAS_MANTIDAS))) await fs.rm(path.join(pastaFotos, velha), { recursive: true, force: true });
    // 3. os anexos que a cópia ainda não tem (anexo nunca muda: o nome é único e a gravação é "wx")
    let anexos = 0;
    let anexosNovos = 0;
    const origemAnexos = path.join(dados, "arquivos");
    const percorrer = async (rel: string) => {
      const aqui = path.join(origemAnexos, rel);
      for (const e of await fs.readdir(aqui, { withFileTypes: true })) {
        const r = path.join(rel, e.name);
        if (e.isDirectory()) { await percorrer(r); continue; }
        if (!e.isFile() || e.name.endsWith(".tmp") || tipoDeMidia(e.name)) continue;
        anexos++;
        const destino = path.join(extra, "arquivos", r);
        const st = await fs.stat(path.join(origemAnexos, r));
        const ja = await fs.stat(destino).catch(() => null);
        if (ja && ja.size === st.size) continue;
        await fs.mkdir(path.dirname(destino), { recursive: true });
        const tmp = `${destino}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
        await fs.copyFile(path.join(origemAnexos, r), tmp);
        await fs.rename(tmp, destino);
        anexosNovos++;
      }
    };
    if (existsSync(origemAnexos)) await percorrer("");
    ultima = { em: agoraISO(), ok: true, dir: extra, tarefas, anexos, anexosNovos };
  } catch (e) {
    ultima = { em: agoraISO(), ok: false, dir: escolhida, erro: (e as Error).message };
  }
  await fs.mkdir(CONFIG_DIR, { recursive: true }).catch(() => {});
  await escreverAtomico(ESTADO_DA_COPIA, JSON.stringify(ultima, null, 2)).catch(() => {});
  return ultima;
}

// ---------- porta do agente (3.43) ----------
// O interruptor mora em ~/.nexo/config.json (é deste PC, como a cópia extra), e o registro do que o agente fez
// mora na pasta de dados, em _historico/agente/: um arquivo por ação, com a foto do que havia antes. É a rede
// para desfazer; como o histórico das páginas, não entra nos backups.

export interface MudancaDoAgente {
  tipo: "tarefa" | "colecao";
  id: string;
  colecao?: NomeColecao;
  /** Como estava antes (null = não existia). */
  antes: unknown;
  /** Tarefa: a revisão que a ação gravou. Só desfaz se ainda for a de agora (ou se o conteúdo for o mesmo, pela marca). */
  revDepois?: number;
  /** Tarefa: resumo do conteúdo que a ação deixou (sem a revisão e a data de gravação). */
  marcaDepois?: string;
  /** Item de coleção: como a ação o deixou. Só desfaz se ainda estiver assim. */
  depois?: unknown;
}

export interface AcaoDoAgente {
  id: string;
  em: string;
  agente: string;
  ferramenta: string;
  resumo: string;
  alvo?: { tarefaId?: string; rota?: string };
  mudancas: MudancaDoAgente[];
  desfeitaEm?: string | null;
  desfeitaPor?: string | null;
  /** 3.45: a ação nasceu de uma proposta ou de uma opção da caixa do agente, e foi o dono quem mandou aplicar. */
  aprovadaPeloDono?: boolean;
}

/** direto: o agente grava na hora (e tudo pode ser desfeito). propor: o agente só prepara, e o dono aprova na tela (3.45). */
export type ModoDoAgente = "direto" | "propor";
export interface EstadoDoAgente { ligado: boolean; desde: string | null; porVariavel: boolean; modo: ModoDoAgente }

const MAX_ACOES_DO_AGENTE = 200;
const ARQUIVO_DE_ACAO = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-([a-zA-Z0-9_-]{1,80})\.json$/;

/** O agente só mexe com o interruptor ligado (Configurações > Agente) ou com NEXO_AGENTE_LIGADO=1 no servidor. */
export async function estadoDoAgente(): Promise<EstadoDoAgente> {
  const a = (await lerConfig()).agente;
  const o = a && typeof a === "object" ? (a as { ligado?: unknown; desde?: unknown; modo?: unknown }) : {};
  // o modo é escolha do dono neste PC e vale também com a porta ligada pela variável (só "propor" liga; o resto é direto)
  const modo: ModoDoAgente = o.modo === "propor" ? "propor" : "direto";
  if (/^(1|true|sim)$/i.test(process.env.NEXO_AGENTE_LIGADO || "")) return { ligado: true, desde: null, porVariavel: true, modo };
  return { ligado: o.ligado === true, desde: typeof o.desde === "string" ? o.desde : null, porVariavel: false, modo };
}

async function gravarAgenteNaConfig(agente: { ligado?: boolean; desde?: string; modo?: ModoDoAgente }) {
  const cfg = await lerConfig();
  await fs.mkdir(CONFIG_DIR, { recursive: true });
  const { agente: _a, ...resto } = cfg;
  // nada a guardar (desligada e no modo padrão): a chave sai, como antes da 3.45
  const guardar = { ...(agente.ligado ? { ligado: true, desde: agente.desde ?? agoraISO() } : {}), ...(agente.modo === "propor" ? { modo: "propor" } : {}) };
  await escreverAtomico(CONFIG_FILE, JSON.stringify(Object.keys(guardar).length ? { ...resto, agente: guardar } : resto, null, 2));
}

async function definirAgenteSemFila(ligado: boolean): Promise<EstadoDoAgente> {
  const antes = await estadoDoAgente();
  await gravarAgenteNaConfig({ ligado, modo: antes.modo });
  return estadoDoAgente();
}

/** Troca o modo da porta (3.45). Não liga nem desliga: o modo fica guardado mesmo com a porta desligada. */
async function definirModoDoAgenteSemFila(modo: ModoDoAgente): Promise<EstadoDoAgente> {
  const a = (await lerConfig()).agente;
  const o = a && typeof a === "object" ? (a as { ligado?: unknown; desde?: unknown }) : {};
  await gravarAgenteNaConfig({ ligado: o.ligado === true, desde: typeof o.desde === "string" ? o.desde : undefined, modo: modo === "propor" ? "propor" : "direto" });
  return estadoDoAgente();
}

async function pastaDasAcoes(): Promise<string> {
  const { dir } = await pastaPronta();
  return path.join(dir, "_historico", "agente");
}

async function arquivosDeAcao(pasta: string): Promise<string[]> {
  if (!existsSync(pasta)) return [];
  return (await fs.readdir(pasta)).filter((n) => ARQUIVO_DE_ACAO.test(n)).sort().reverse();
}

/** Guarda a ação com as fotos de antes e poda as mais antigas. Quem chama decide o que fazer se falhar. */
async function guardarAcaoDoAgenteSemFila(acao: AcaoDoAgente): Promise<void> {
  if (!ID_VALIDO.test(acao.id)) throw new Error("ID de ação inválido.");
  const pasta = await pastaDasAcoes();
  const nomes = await arquivosDeAcao(pasta);
  const existente = nomes.find((n) => n.match(ARQUIVO_DE_ACAO)?.[1] === acao.id);
  const nome = existente ?? `${new Date().toISOString().replace(/[:.]/g, "-")}-${acao.id}.json`;
  await escreverAtomico(path.join(pasta, nome), json(acao));
  for (const velho of nomes.slice(MAX_ACOES_DO_AGENTE)) await fs.unlink(path.join(pasta, velho)).catch(() => {});
}

/** As ações mais recentes, inteiras (com as fotos). Arquivo ilegível é pulado: o registro é rede, não dado. */
export async function lerAcoesDoAgente(limite = 50): Promise<AcaoDoAgente[]> {
  const pasta = await pastaDasAcoes();
  const acoes: AcaoDoAgente[] = [];
  for (const nome of (await arquivosDeAcao(pasta)).slice(0, Math.max(1, Math.min(MAX_ACOES_DO_AGENTE, limite)))) {
    try {
      const a = await lerJson<Partial<AcaoDoAgente> | null>(path.join(pasta, nome), null);
      if (a && typeof a.id === "string" && ID_VALIDO.test(a.id) && Array.isArray(a.mudancas)) acoes.push(a as AcaoDoAgente);
    } catch {
      // segue para a próxima
    }
  }
  return acoes;
}

export async function lerAcaoDoAgente(id: string): Promise<AcaoDoAgente | null> {
  if (!ID_VALIDO.test(id)) return null;
  const pasta = await pastaDasAcoes();
  const nome = (await arquivosDeAcao(pasta)).find((n) => n.match(ARQUIVO_DE_ACAO)?.[1] === id);
  if (!nome) return null;
  const a = await lerJson<Partial<AcaoDoAgente> | null>(path.join(pasta, nome), null);
  return a && a.id === id && Array.isArray(a.mudancas) ? (a as AcaoDoAgente) : null;
}

// ---------- o que grava, sempre pela fila ----------

export const definirDataDir = naFila(definirDataDirSemFila);
export const entrarNoExemplo = naFila(entrarNoExemploSemFila);
export const sairDoExemplo = naFila(sairDoExemploSemFila);
export const backupManual = naFila(backupManualSemFila);
export const salvarTarefa = naFila(salvarTarefaSemFila);
export const moverTarefaParaLixeira = naFila(moverTarefaParaLixeiraSemFila);
export const restaurarDaLixeira = naFila(restaurarDaLixeiraSemFila);
export const salvarColecao = naFila(salvarColecaoSemFila);
export const espelharPaginas = naFila(espelharPaginasSemFila);
export const restaurarBackup = naFila(restaurarBackupSemFila);
export const importarExportacao = naFila(importarExportacaoSemFila);
export const guardarVersoesDasPaginas = naFila(guardarVersoesDasPaginasSemFila);
export const definirCopiaExtra = naFila(definirCopiaExtraSemFila);
export const definirAgente = naFila(definirAgenteSemFila);
export const definirModoDoAgente = naFila(definirModoDoAgenteSemFila);
export const guardarAcaoDoAgente = naFila(guardarAcaoDoAgenteSemFila);
