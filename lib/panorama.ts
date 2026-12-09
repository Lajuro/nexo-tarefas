// Panorama da tarefa (3.26): o prompt para o Copilot, a leitura da resposta colada e o que se faz com ela.
//
// Até a 3.25 o panorama era um texto só: o prompt pedia seções em Markdown, mas copiar a resposta do Copilot
// tira os "##" e os marcadores, e o app guardava tudo como veio, sem saber o que era pendência, risco ou mensagem.
// Agora:
//   1. o prompt pede um JSON num bloco de código (como o bloco de notas): o botão de copiar do bloco preserva tudo;
//   2. o leitor aceita esse JSON e também o formato antigo por títulos, com ou sem "##" (o que já estava guardado
//      passa a aparecer separado em partes, sem migração);
//   3. o panorama guarda as partes (`estrutura`) e, ao lado, um Markdown com tudo em `texto`, que é o que uma
//      versão antiga do app, o espelho .md, a busca e o Perguntar leem;
//   4. gerar de novo não apaga o anterior: ele vai para `panoramasAnteriores`.
//
// A resposta colada é entrada não confiável: tudo passa por normalizarEstruturaDoPanorama() (lib/tipos.ts),
// com listas fechadas, datas de calendário de verdade e teto de tamanho e de quantidade.
// Se mudar o formato pedido, mude o prompt, o leitor e testes/panorama.test.mjs juntos.

import { dependenciasDe } from "./dependencias";
import { esperasDe } from "./espera";
import { dataLocal, ultimaAtividade } from "./lembretes";
import { resumoDoEstado, travasDaTarefa } from "./links";
import { extrairJson } from "./notas";
import { type PassoNaTarefa, passoJaAberto, passosDescartadosDe, passosJuntadosDe, separarPassosNovos } from "./passos";
import { cabecalhoTarefa, linhaRegistro, quemSouEu } from "./prompts";
import { tempoPorStatus } from "./tempo-status";
import { paraTextoPlano } from "./texto-rico";
import {
  type Categoria, GRAVIDADES_DO_RISCO, type LinkDoc, MAX_PANORAMAS_ANTERIORES, type PanoramaDaTarefa, type PanoramaEstruturado,
  type Passo, type PassoDescartado, type PendenciaDoPanorama, type Pessoa, type RefDePasso, type Registro, SAUDES_DO_PANORAMA,
  type SaudeDoPanorama, type SugestaoDoPanorama, type Tarefa, type TipoDeFalta, agoraISO, dataDoPanorama, diasAte,
  formatarData, gravidadeDoTexto, hojeISO, nomeStatus, normalizarEstruturaDoPanorama, normalizarPasso, normalizarRegistro, novoId,
  ordenarRegistros, passosAbertos, saudeDoTexto, semAcento, vazioDoPanorama,
} from "./tipos";

export const nomeDaSaude = (s: SaudeDoPanorama | null | undefined) => SAUDES_DO_PANORAMA.find((x) => x.id === s)?.nome ?? "";
export const nomeDaGravidade = (g: string | null | undefined) => GRAVIDADES_DO_RISCO.find((x) => x.id === g)?.nome ?? "";

// ---------- o prompt ----------

/** Quanto da linha do tempo vai no prompt: acima disso, os registros mais antigos são resumidos (o Copilot do navegador corta entrada longa). */
export const ORCAMENTO_DA_LINHA_DO_TEMPO = 11_000;
/** Os registros mais recentes vão sempre inteiros. */
const SEMPRE_INTEIROS = 6;

export interface PromptDoPanorama {
  prompt: string;
  /** Registros antigos que foram no prompt só com o resumo, para caber. */
  resumidos: number;
  /** Registros antigos que ficaram de fora, para caber. */
  omitidos: number;
}

const diasAtras = (n: number) => (n <= 0 ? "hoje" : n === 1 ? "ontem" : `há ${n} dias`);

/** A linha do tempo no prompt, dentro do orçamento: inteira; se não couber, o mais antigo resumido; se ainda não couber, o mais antigo de fora. */
export function linhaDoTempoNoPrompt(regs: Registro[], orcamento: number) {
  const linhas = regs.map((r) => ({ texto: linhaRegistro(r, true), resumido: false }));
  const tamanho = () => linhas.reduce((n, l) => n + l.texto.length + 2, 0);
  for (let i = 0; i < linhas.length - SEMPRE_INTEIROS && tamanho() > orcamento; i++) {
    linhas[i] = { texto: linhaRegistro(regs[i], false), resumido: true };
  }
  let omitidos = 0;
  while (tamanho() > orcamento && linhas.length > SEMPRE_INTEIROS) {
    linhas.shift();
    omitidos++;
  }
  const corpo = linhas.map((l) => l.texto).join("\n\n");
  return {
    texto: (omitidos ? `(${omitidos} ${omitidos === 1 ? "registro mais antigo ficou" : "registros mais antigos ficaram"} de fora para caber; o que importa deles está nos marcos de status e nos passos)\n\n` : "") + (corpo || "Sem registros."),
    resumidos: linhas.filter((l) => l.resumido).length,
    omitidos,
  };
}

/** O que a tarefa espera de fora: retorno de alguém, outras tarefas, chamados que a travam. */
export function esperasDaTarefa(t: Tarefa, tarefas: Tarefa[], links: LinkDoc[]) {
  const L: string[] = [];
  for (const e of esperasDe(t))
    L.push(`Esperando retorno${e.quem ? ` de ${e.quem}` : ""}${e.oQue ? `: ${e.oQue}` : ""} (desde ${formatarData(e.desde)}${e.cobradoEm ? `; última cobrança em ${formatarData(e.cobradoEm)}` : ""})`);
  const dep = dependenciasDe(t, tarefas);
  if (dep.abertas.length) L.push(`Depende de (ainda abertas): ${dep.abertas.map((d) => `"${d.titulo}" (${nomeStatus(d.status)})`).join("; ")}`);
  if (dep.fechadas.length) L.push(`Dependências já concluídas: ${dep.fechadas.map((d) => `"${d.titulo}"`).join("; ")}`);
  const travas = travasDaTarefa(links, t.id);
  if (travas.length) L.push(`Travada por: ${travas.map((l) => `"${l.titulo}"${resumoDoEstado(l) ? ` (${resumoDoEstado(l)})` : ""}`).join("; ")}`);
  return L;
}

// ----- os códigos dos passos (3.34) -----
//
// Até a 3.33 os passos em aberto iam para o prompt como texto puro e, na volta, o app tentava adivinhar pelo
// texto se um item do panorama já era passo. O Copilot quase sempre reescreve ("Cobrar a Marina sobre o acesso"
// volta como "Pedir retorno da Marina quanto à liberação"), a comparação falhava e o "Virar passo" aparecia para
// algo que já era passo: era assim que o panorama criava passo repetido.
// Agora cada passo vai com um código ([P1], [P2]...), como as tarefas no bloco de notas ([T1]), e a resposta
// devolve o código quando fala de um passo que existe. O app liga pelo código, sem adivinhar.

export interface PassoComApelido extends PassoNaTarefa { apelido: string }

/** Os passos em aberto com o código de cada um, na ordem em que vão para o prompt. */
export function apelidosDosPassos(t: Tarefa): PassoComApelido[] {
  return passosAbertos(t).map((x, i) => ({ ...x, apelido: `P${i + 1}` }));
}

/**
 * A conferência dos códigos: um resumo curto dos passos em aberto, na ordem. Vai no prompt e volta na resposta.
 * Se um passo foi concluído, criado ou descartado entre copiar o prompt e colar a resposta, P3 já não é o mesmo
 * passo: o resumo muda e os códigos da resposta deixam de valer (o app volta a procurar pelo texto).
 */
export function refDosPassos(t: Tarefa): string {
  const s = passosAbertos(t).map((x) => `${x.registro.id}/${x.passo.id}`).join("|");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `n${(h >>> 0).toString(36)}`;
}

export function passosNoPrompt(t: Tarefa, hoje: string) {
  const ab = apelidosDosPassos(t);
  if (!ab.length) return "Nenhum";
  return ab
    .map(({ passo, registro, apelido }) => {
      const extras = [
        passo.responsavel ? `responsável: ${passo.responsavel}` : "sem responsável",
        passo.prazo ? `prazo: ${formatarData(passo.prazo)}${passo.prazo < hoje ? " (vencido)" : ""}` : "",
        `aberto desde ${formatarData(registro.data)}`,
      ].filter(Boolean);
      return `[${apelido}] ${passo.texto} (${extras.join("; ")})`;
    })
    .join("\n");
}

/** O panorama anterior, curto: o bastante para a IA dizer o que mudou. */
function anteriorNoPrompt(p: PanoramaDaTarefa) {
  const e = estruturaDoPanorama(p);
  if (!e) return paraTextoPlano(p.texto).slice(0, 1500);
  return [
    e.saude ? `Saúde: ${nomeDaSaude(e.saude)}${e.motivo ? `. ${e.motivo}` : ""}` : "",
    e.situacao ? `Situação: ${paraTextoPlano(e.situacao).replace(/\n+/g, " ")}` : "",
    e.pendencias.length ? `Pendências: ${e.pendencias.map((x) => x.texto).join("; ")}` : "",
    e.riscos.length ? `Riscos: ${e.riscos.map((x) => x.texto).join("; ")}` : "",
  ].filter(Boolean).join("\n").slice(0, 2500);
}

export function promptPanorama(
  t: Tarefa, cat?: Categoria,
  ctx: { tarefas?: Tarefa[]; links?: LinkDoc[]; hoje?: string; agora?: Date | string | number } = {},
): PromptDoPanorama {
  const hoje = ctx.hoje ?? hojeISO();
  const agora = ctx.agora ?? new Date();
  const linha = linhaDoTempoNoPrompt(ordenarRegistros(t.registros), ORCAMENTO_DA_LINHA_DO_TEMPO);
  const ult = ultimaAtividade(t);
  const ate = diasAte(t.prazo);
  const tempo = tempoPorStatus(t, agora);
  const sobre = [
    `Criada em: ${formatarData(dataLocal(t.criadaEm))}`,
    `Última atividade: ${formatarData(ult)} (${diasAtras(-(diasAte(ult) ?? 0))})`,
    `No status "${nomeStatus(t.status)}" ${diasAtras(Math.floor(tempo.noStatusAtualHa))}${tempo.estimado ? " (estimado)" : ""}`,
    t.prazo && ate !== null ? `O prazo ${ate < 0 ? `venceu ${diasAtras(-ate)}` : ate === 0 ? "vence hoje" : `vence em ${ate} ${ate === 1 ? "dia" : "dias"}`}` : "",
    ...esperasDaTarefa(t, ctx.tarefas ?? [], ctx.links ?? []),
  ].filter(Boolean);
  const anterior = t.panoramaIA;

  const prompt = `Você é meu assistente de acompanhamento de demandas. Hoje é ${formatarData(hoje)}. Com base em tudo o que está abaixo, monte o panorama desta tarefa.
${quemSouEu()}
=== TAREFA ===
${cabecalhoTarefa(t, cat)}
${sobre.join("\n")}

=== LINHA DO TEMPO (do mais antigo para o mais recente) ===
${linha.texto}

=== PASSOS EM ABERTO (cada um com o seu código) ===
${passosNoPrompt(t, hoje)}
${anterior ? `
=== PANORAMA ANTERIOR (${formatarData(dataLocal(anterior.geradoEm))}) ===
${anteriorNoPrompt(anterior)}
` : ""}
=== COMO RESPONDER ===
Responda SOMENTE com um bloco de código JSON, sem nenhum texto antes ou depois, exatamente neste formato:

\`\`\`json
{
  "nexo": "panorama",
  "ref": "${refDosPassos(t)}",
  "saude": "em_dia | atencao | risco",
  "motivo": "uma frase dizendo por que essa saúde",
  "situacao": "onde a tarefa está hoje, em 3 a 5 frases",
  "marcos": [
    { "data": "AAAA-MM-DD", "texto": "o que aconteceu e mudou o rumo" }
  ],
  "pendencias": [
    { "passo": "P1", "tipo": "passo | retorno | dependencia | outro", "texto": "o que falta", "responsavel": "Nome", "prazo": "AAAA-MM-DD" }
  ],
  "riscos": [
    { "texto": "o que pode atrasar ou dar errado", "gravidade": "alta | media | baixa" }
  ],
  "proximos_passos": [
    { "texto": "ação concreta, começando por um verbo", "responsavel": "Nome" }
  ],
  "perguntas": ["o que os registros não respondem e vale eu perguntar"],
  "mudancas": ["o que mudou desde o panorama anterior"],
  "mensagem": "parágrafo curto, pronto para eu mandar ao meu gestor"
}
\`\`\`

Regras:
- Português do Brasil, frases curtas e objetivas.
- Use SOMENTE o que está acima. Não invente nomes, datas, prazos ou fatos. O que não souber fica de fora: lista vazia [] ou texto vazio "".
- "saude": "em_dia" quando a tarefa anda sem problema; "atencao" quando algo pede cuidado (prazo perto, retorno demorando, passo parado há muito tempo); "risco" quando o prazo venceu, a tarefa está bloqueada ou não há caminho claro.
- "ref": copie exatamente como está acima.
- "pendencias": o que falta para a tarefa andar e com quem está. Cada item tem um "tipo":
  - "passo": é um dos PASSOS EM ABERTO. Ponha em "passo" o código dele ("P1"). Cada passo em aberto que ainda vale entra UMA vez só, mesmo que você escreva o texto com outras palavras.
  - "retorno": alguém ficou de responder ou entregar algo e isso não é um passo em aberto. "passo": "".
  - "dependencia": depende de outra tarefa ou de um chamado. "passo": "".
  - "outro": falta e ninguém anotou como passo. "passo": "".
  Prazo só se estiver escrito acima; senão, "".
- "proximos_passos": de 1 a 5 ações NOVAS. Nunca repita nem reescreva um passo em aberto aqui: se a ideia já é um dos passos com código, ela fica de fora. Cada uma começa por um verbo ("Enviar", "Agendar", "Cobrar").
- "responsavel": o nome como aparece nos registros; quando for eu, "Eu"; se ninguém assumiu, "".
- "marcos": só o que mudou o rumo (até 8), com a data do registro, do mais antigo para o mais recente.
- "riscos": o que pode atrasar ou dar errado, cada um com a gravidade.
- "perguntas": o que os registros não respondem e vale eu perguntar a alguém.
- "mudancas": ${anterior ? "compare com o panorama anterior acima e diga o que mudou (saúde, pendências resolvidas, riscos novos)." : "deixe a lista vazia (não há panorama anterior)."}
- "mensagem": sem markdown, sem saudação e sem assinatura, em até 5 frases: onde está, o que falta e se preciso de ajuda.
- Datas sempre no formato AAAA-MM-DD.
- Não use aspas duplas dentro dos textos (use aspas simples), para o JSON não quebrar.`;
  return { prompt, resumidos: linha.resumidos, omitidos: linha.omitidos };
}

// ---------- ler a resposta ----------

export type FormatoDoPanorama = "json" | "titulos" | "livre";
export interface LeituraDoPanorama {
  /** false: não dá para guardar (vazio, grande demais, JSON cortado ou sem as partes). */
  ok: boolean;
  erro: string;
  formato: FormatoDoPanorama | null;
  estrutura: PanoramaEstruturado | null;
  /** O que foi deixado de fora ou ajustado, para o usuário saber. */
  avisos: string[];
}

export const MAX_RESPOSTA_DO_PANORAMA = 60_000;

const LISTAS: [string[], keyof PanoramaEstruturado, number, string][] = [
  [["marcos", "linha_do_tempo"], "marcos", 30, "marcos"],
  [["pendencias"], "pendencias", 30, "pendências"],
  [["riscos", "riscos_e_impedimentos"], "riscos", 20, "riscos"],
  [["proximos_passos", "proximosPassos", "proximos", "sugestoes"], "proximos", 20, "próximos passos"],
  [["perguntas"], "perguntas", 15, "perguntas"],
  [["mudancas", "o_que_mudou"], "mudancas", 15, "mudanças"],
];

/**
 * Lê a resposta colada. Com a tarefa, liga os códigos dos passos ([P1]) aos passos de verdade (ligarPassos) e
 * avisa o que não deu para ligar; sem ela, só lê (os códigos ficam como vieram).
 */
export function lerPanorama(resposta: string, t?: Tarefa, pessoas: Pessoa[] = []): LeituraDoPanorama {
  const lido = lerSemLigar(resposta);
  if (!t || !lido.estrutura) return lido;
  const ligado = ligarPassos(lido.estrutura, t, pessoas);
  return { ...lido, estrutura: ligado.estrutura, avisos: [...lido.avisos, ...ligado.avisos] };
}

function lerSemLigar(resposta: string): LeituraDoPanorama {
  const falha = (erro: string): LeituraDoPanorama => ({ ok: false, erro, formato: null, estrutura: null, avisos: [] });
  const texto = (resposta || "").replace(/\r/g, "").trim();
  if (!texto) return falha("Cole a resposta do Copilot.");
  if (texto.length > MAX_RESPOSTA_DO_PANORAMA) return falha("A resposta colada é grande demais para um panorama. Copie só o bloco de código que o Copilot devolveu.");

  const json = extrairJson(texto);
  if (json !== undefined) {
    const raiz = json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : null;
    const dentro = raiz && raiz.panorama && typeof raiz.panorama === "object" && !Array.isArray(raiz.panorama) ? (raiz.panorama as Record<string, unknown>) : raiz;
    const estrutura = normalizarEstruturaDoPanorama(dentro);
    if (!estrutura) return falha('O JSON não tem as partes do panorama (situação, pendências, riscos...). Peça ao Copilot para seguir o formato do prompt e cole de novo.');
    const avisos: string[] = [];
    for (const [chaves, , max, nome] of LISTAS) {
      const lista = chaves.map((c) => dentro?.[c]).find(Array.isArray) as unknown[] | undefined;
      if (lista && lista.length > max) avisos.push(`A resposta trouxe ${lista.length} ${nome}; ficaram as primeiras ${max}.`);
    }
    if (dentro && dentro.saude !== undefined && !estrutura.saude && !vazioDoPanorama(String(dentro.saude ?? "")))
      avisos.push(`Não reconheci a saúde "${String(dentro.saude).slice(0, 40)}". O panorama ficou sem ela.`);
    return { ok: true, erro: "", formato: "json", estrutura, avisos };
  }
  // parece um JSON, mas não fecha: quase sempre a resposta veio cortada. Vale também com conversa antes
  // ("Aqui está o panorama:"): sem isto, o leitor por títulos tomaria as linhas do JSON por títulos.
  if (pareceJson(texto))
    return falha("O JSON parece ter vindo cortado (ou com uma vírgula a mais). Use o botão de copiar do bloco de código no Copilot, ou peça para ele repetir só o JSON.");

  const titulos = lerPorTitulos(texto);
  if (titulos) return { ok: true, erro: "", formato: "titulos", estrutura: titulos, avisos: [] };
  return {
    ok: true, erro: "", formato: "livre", estrutura: null,
    avisos: ["Não reconheci as partes do panorama. Ele vai ser guardado como texto, do jeito que veio."],
  };
}

/** Um bloco ```json, ou chaves do panorama entre aspas seguidas de ":" (o formato do prompt). */
const pareceJson = (t: string) => /```\s*json/i.test(t) || /^\s*\{/.test(t) || /"(nexo|saude|motivo|situacao|marcos|pendencias|riscos|proximos_passos|perguntas|mensagem)"\s*:/.test(t);

// ----- o formato por títulos (o do prompt antigo, ou o Copilot respondendo em texto) -----

type Parte = "saude" | "situacao" | "marcos" | "pendencias" | "riscos" | "proximos" | "perguntas" | "mudancas" | "mensagem";
const TITULOS: Record<string, Parte> = {
  "saude": "saude", "saude da tarefa": "saude",
  "situacao atual": "situacao", "situacao": "situacao", "onde a tarefa esta": "situacao",
  "linha do tempo resumida": "marcos", "linha do tempo": "marcos", "marcos": "marcos", "marcos principais": "marcos",
  "pendencias e responsaveis": "pendencias", "pendencias": "pendencias", "o que falta": "pendencias",
  "riscos e impedimentos": "riscos", "riscos": "riscos", "impedimentos": "riscos", "riscos e pontos de atencao": "riscos",
  "sugestao de proximos passos": "proximos", "sugestoes de proximos passos": "proximos", "proximos passos": "proximos",
  "proximos passos sugeridos": "proximos", "sugestoes": "proximos",
  "perguntas": "perguntas", "perguntas em aberto": "perguntas", "o que perguntar": "perguntas",
  "o que mudou": "mudancas", "mudancas": "mudancas", "o que mudou desde o ultimo panorama": "mudancas", "o que mudou desde o panorama anterior": "mudancas",
  "mensagem de status": "mensagem", "mensagem": "mensagem", "mensagem para o gestor": "mensagem", "status para o gestor": "mensagem",
};

/** Tira o que enfeita o começo e o fim de um título: "##", "**", "1.", emoji, ":". */
const chaveDoTitulo = (s: string) =>
  semAcento(s.replace(/\*\*|__/g, "")).replace(/^[^a-z]+/, "").replace(/[^a-z]+$/, "").replace(/\s+/g, " ").trim();

/** A parte de um título conhecido (hasOwn: um título "constructor" não pode achar nada pela cadeia de protótipos). */
const parteDoTitulo = (s: string): Parte | undefined => { const k = chaveDoTitulo(s); return Object.hasOwn(TITULOS, k) ? TITULOS[k] : undefined; };

/** A linha abre uma seção? Devolve a parte e o que veio na mesma linha depois do ":" ("Saúde: Em risco"). */
function tituloDaLinha(linha: string): { parte: Parte; resto: string } | null {
  const l = linha.trim();
  // linha de JSON ("saude": "risco",) ou de código nunca é título
  if (!l || l.length > 120 || /^["'{}[\]`]/.test(l)) return null;
  const inteira = parteDoTitulo(l);
  if (inteira && l.length <= 60) return { parte: inteira, resto: "" };
  const dois = l.indexOf(":");
  if (dois > 0 && dois <= 50) {
    const parte = parteDoTitulo(l.slice(0, dois));
    if (parte) return { parte, resto: l.slice(dois + 1).replace(/^[\s*_]+/, "").trim() };
  }
  return null;
}

const semMarcador = (l: string) => l.replace(/\*\*|__/g, "").replace(/^\s*(?:[-*•▪◦·–]|\d+[.)])\s+/, "").trim();
const DATA_NO_COMECO = /^\[?(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}\/\d{2,4})\]?\s*[:\-–—]?\s*/;

function itemDePendencia(l: string) {
  let texto = l;
  let responsavel = "";
  let prazo = "";
  texto = texto.replace(/\(\s*prazo\s*:?\s*([^)]+)\)/i, (_m, p: string) => { prazo = p.trim(); return ""; });
  texto = texto.replace(/\(\s*respons[aá]vel\s*:\s*([^)]+)\)/i, (_m, r: string) => { responsavel = r.trim(); return ""; });
  if (!responsavel) texto = texto.replace(/\s[-–—]\s*respons[aá]vel\s*:\s*(.+)$/i, (_m, r: string) => { responsavel = r.trim(); return ""; });
  return { texto: texto.trim().replace(/[\s;,.]+$/, ""), responsavel, prazo };
}

function itemDeRisco(l: string) {
  let gravidade = "";
  let texto = l.replace(/\(\s*gravidade\s*:?\s*([^)]+)\)/i, (_m, g: string) => { gravidade = g; return ""; });
  const prefixo = /^\[?\s*(alta|alto|m[eé]dia|m[eé]dio|baixa|baixo)\s*\]?\s*[:\-–—\]]\s*/i.exec(texto) ?? /^\[\s*(alta|alto|m[eé]dia|m[eé]dio|baixa|baixo)\s*\]\s*/i.exec(texto);
  if (prefixo && !gravidade) { gravidade = prefixo[1]; texto = texto.slice(prefixo[0].length); }
  return { texto: texto.trim(), gravidade: gravidadeDoTexto(gravidade) ?? "" };
}

/** "Em risco: o prazo venceu" ou "Pede atenção. O retorno está demorando." */
function saudeDaLinha(texto: string) {
  const l = texto.replace(/\*\*|__/g, "").trim();
  const corte = /[:.\-–—,(]/.exec(l);
  const cabeca = corte ? l.slice(0, corte.index) : l;
  const saude = saudeDoTexto(cabeca);
  if (!saude) return { saude: null as SaudeDoPanorama | null, motivo: l };
  return { saude, motivo: (corte ? l.slice(corte.index + 1) : "").replace(/^[\s:.\-–—,]+/, "").replace(/\)\s*$/, "").trim() };
}

/** Lê o formato por títulos. Precisa achar pelo menos duas partes, para não confundir com um texto qualquer. */
export function lerPorTitulos(texto: string): PanoramaEstruturado | null {
  const partes: Partial<Record<Parte, string[]>> = {};
  let atual: Parte | null = null;
  for (const linha of texto.replace(/\r/g, "").split("\n")) {
    const t = tituloDaLinha(linha);
    if (t) {
      atual = t.parte;
      partes[atual] = partes[atual] ?? [];
      if (t.resto) partes[atual]!.push(t.resto);
      continue;
    }
    if (atual) partes[atual]!.push(linha);
  }
  const achadas = (Object.keys(partes) as Parte[]).filter((p) => (partes[p] ?? []).some((l) => !vazioDoPanorama(semMarcador(l))));
  if (achadas.length < 2) return null;
  const linhas = (p: Parte) => (partes[p] ?? []).map(semMarcador).filter((l) => l && !vazioDoPanorama(l));
  const bloco = (p: Parte) => (partes[p] ?? []).map((l) => l.replace(/^\s*>\s?/, "").trimEnd()).join("\n").trim();
  const saude = saudeDaLinha(linhas("saude").join(" "));
  return normalizarEstruturaDoPanorama({
    saude: saude.saude,
    motivo: saude.saude ? saude.motivo : "",
    situacao: [saude.saude ? "" : saude.motivo, bloco("situacao")].filter(Boolean).join("\n"),
    marcos: linhas("marcos").map((l) => {
      const m = DATA_NO_COMECO.exec(l);
      return m ? { data: dataDoPanorama(m[1]), texto: l.slice(m[0].length) || l } : { data: null, texto: l };
    }),
    pendencias: linhas("pendencias").map(itemDePendencia).map((p) => ({ ...p, prazo: dataDoPanorama(p.prazo) })),
    riscos: linhas("riscos").map(itemDeRisco),
    proximos: linhas("proximos").map(itemDePendencia).map(({ texto: tx, responsavel }) => ({ texto: tx, responsavel })),
    perguntas: linhas("perguntas"),
    mudancas: linhas("mudancas"),
    mensagem: bloco("mensagem"),
  });
}

// ---------- o panorama como texto ----------

const comDono = (responsavel: string, prazo?: string | null) =>
  `${responsavel ? ` (responsável: ${responsavel})` : ""}${prazo ? ` (prazo: ${formatarData(prazo)})` : ""}`;

/** O Markdown com tudo: é o `texto` guardado (o que versões antigas, o espelho, a busca e o Perguntar leem). O leitor por títulos o lê de volta. */
export function panoramaEmMarkdown(e: PanoramaEstruturado): string {
  const L: string[] = [];
  const lista = (titulo: string, itens: string[]) => { if (itens.length) L.push(`### ${titulo}`, "", ...itens.map((i) => `- ${i}`), ""); };
  if (e.saude) L.push(`**Saúde:** ${nomeDaSaude(e.saude)}${e.motivo ? `. ${e.motivo}` : ""}`, "");
  if (e.situacao) L.push("### Situação atual", "", e.situacao, "");
  lista("O que mudou", e.mudancas);
  lista("Marcos", e.marcos.map((m) => (m.data ? `${formatarData(m.data)}: ${m.texto}` : m.texto)));
  lista("Pendências", e.pendencias.map((p) => `${p.texto}${comDono(p.responsavel, p.prazo)}`));
  lista("Riscos", e.riscos.map((r) => (r.gravidade ? `${nomeDaGravidade(r.gravidade)}: ${r.texto}` : r.texto)));
  lista("Próximos passos sugeridos", e.proximos.map((p) => `${p.texto}${comDono(p.responsavel)}`));
  lista("Perguntas em aberto", e.perguntas);
  if (e.mensagem) L.push("### Mensagem de status", "", e.mensagem, "");
  return L.join("\n").trim();
}

/** Texto simples para colar num e-mail ou no Teams: sem marcação, com os títulos em linha própria. */
export function textoDoPanorama(e: PanoramaEstruturado, sobre: { titulo: string; geradoEm: string }): string {
  const L: string[] = [`Panorama: ${sobre.titulo} (${formatarData(dataLocal(sobre.geradoEm))})`];
  const plano = (s: string) => paraTextoPlano(s).trim();
  const lista = (titulo: string, itens: string[]) => { if (itens.length) L.push("", titulo, ...itens.map((i) => `- ${plano(i)}`)); };
  if (e.saude) L.push(`Saúde: ${nomeDaSaude(e.saude)}${e.motivo ? `. ${plano(e.motivo)}` : ""}`);
  if (e.situacao) L.push("", "Situação atual", plano(e.situacao));
  lista("O que mudou", e.mudancas);
  lista("Marcos", e.marcos.map((m) => (m.data ? `${formatarData(m.data)}: ${m.texto}` : m.texto)));
  lista("Pendências", e.pendencias.map((p) => `${p.texto}${comDono(p.responsavel, p.prazo)}`));
  lista("Riscos", e.riscos.map((r) => (r.gravidade ? `${nomeDaGravidade(r.gravidade)}: ${r.texto}` : r.texto)));
  lista("Próximos passos sugeridos", e.proximos.map((p) => `${p.texto}${comDono(p.responsavel)}`));
  lista("Perguntas em aberto", e.perguntas);
  if (e.mensagem) L.push("", "Mensagem de status", plano(e.mensagem));
  return L.join("\n");
}

// ---------- o panorama guardado ----------

const lidos = new WeakMap<object, PanoramaEstruturado | null>();
/**
 * As partes de um panorama guardado. Panorama de antes da 3.26 (só `texto`) é lido pelos títulos na hora:
 * o que foi colado com o prompt antigo aparece separado em partes sem precisar de migração.
 */
export function estruturaDoPanorama(p: PanoramaDaTarefa | null | undefined): PanoramaEstruturado | null {
  if (!p) return null;
  if (p.estrutura) return p.estrutura;
  if (lidos.has(p)) return lidos.get(p)!;
  const e = p.texto ? lerPorTitulos(p.texto) : null;
  lidos.set(p, e);
  return e;
}

const contaRegistros = (t: Tarefa) => t.registros.filter((r) => r.tipo !== "marco").length;

/** O panorama que a resposta colada vira. Sem partes reconhecíveis, guarda o texto como veio (era assim até a 3.25). */
export function panoramaDaResposta(t: Tarefa, resposta: string, agora = agoraISO()): PanoramaDaTarefa {
  const bruto = (resposta || "").replace(/\r/g, "").trim().slice(0, MAX_RESPOSTA_DO_PANORAMA);
  const { estrutura } = lerPanorama(bruto, t);
  const base = { geradoEm: agora, registros: contaRegistros(t), registroId: null };
  return estrutura ? { ...base, texto: panoramaEmMarkdown(estrutura), estrutura, bruto } : { ...base, texto: bruto, estrutura: null };
}

/** Guarda o panorama novo; o que estava vai para o começo dos anteriores (até MAX_PANORAMAS_ANTERIORES). */
export function comPanorama(t: Tarefa, novo: PanoramaDaTarefa): Tarefa {
  const anteriores = [t.panoramaIA, ...(t.panoramasAnteriores ?? [])].filter((p): p is PanoramaDaTarefa => !!p).slice(0, MAX_PANORAMAS_ANTERIORES);
  return { ...t, panoramaIA: novo, panoramasAnteriores: anteriores };
}

/**
 * Registros que entraram depois do panorama (os que dizem que ele está velho). O registro em que entram os
 * passos criados pelo próprio panorama não conta: virar passo não pode deixar o panorama "desatualizado".
 */
export function registrosDepoisDoPanorama(t: Tarefa, p: PanoramaDaTarefa | null | undefined): number {
  if (!p?.geradoEm) return 0;
  return t.registros.filter((r) => r.tipo !== "marco" && r.id !== p.registroId && r.criadoEm > p.geradoEm).length;
}

// ---------- ligar os códigos da resposta aos passos da tarefa (3.34) ----------

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * Troca os códigos que vieram na resposta ("P3") pela ligação com o passo de verdade. Os códigos só valem se
 * os passos em aberto são os mesmos de quando o prompt foi copiado (a conferência `ref`); senão, nenhum é
 * usado e a tela procura cada item pelo texto, como antes. Código que não existe fica sem ligação.
 * Na saída não sobra código nem conferência: o que fica guardado é só a ligação.
 */
export function ligarPassos(e: PanoramaEstruturado, t: Tarefa, _pessoas: Pessoa[] = []): { estrutura: PanoramaEstruturado; avisos: string[] } {
  const porApelido = new Map(apelidosDosPassos(t).map((x) => [x.apelido, x]));
  const citados = [...e.pendencias, ...e.proximos].filter((x) => x.apelido);
  const valem = !e.ref || e.ref === refDosPassos(t);
  const semDono = new Set<string>();
  const ligar = <T extends PendenciaDoPanorama | SugestaoDoPanorama>(item: T): T => {
    const { apelido, ...resto } = item;
    if (!apelido) return item;
    const alvo = valem ? porApelido.get(apelido) : undefined;
    if (alvo) return { ...resto, passo: { registroId: alvo.registro.id, passoId: alvo.passo.id } } as unknown as T;
    if (valem) semDono.add(apelido);
    // sem a ligação, "tipo: passo" não diz nada: a tela decide pelo texto
    const { tipo: _tipo, ...semTipo } = resto as unknown as PendenciaDoPanorama;
    return semTipo as unknown as T;
  };
  const { ref: _ref, ...semRef } = e;
  const estrutura: PanoramaEstruturado = { ...semRef, pendencias: e.pendencias.map(ligar), proximos: e.proximos.map(ligar) };
  const avisos: string[] = [];
  if (citados.length && !valem)
    avisos.push("Os passos em aberto mudaram depois que este prompt foi copiado, então os códigos da resposta (P1, P2...) não valem mais. Cada item vai ser comparado com os passos pelo texto. Para ligar com certeza, copie o prompt de novo.");
  if (semDono.size)
    avisos.push(`A resposta citou ${plural(semDono.size, "código de passo que não existe", "códigos de passo que não existem")} (${[...semDono].join(", ")}). ${semDono.size === 1 ? "Esse item ficou" : "Esses itens ficaram"} sem ligação com um passo.`);
  return { estrutura, avisos };
}

/** Onde um passo citado pelo panorama está agora. */
export type DestinoDoPasso =
  | { estado: "aberto" | "feito"; registro: Registro; passo: Passo }
  | { estado: "descartado"; registro: Registro; passo: PassoDescartado }
  | null;

/** Segue a ligação até o passo, onde ele estiver: nos passos do registro, descartado, ou juntado com outro (aí vale o que ficou). */
export function passoDaRef(t: Tarefa, ref: RefDePasso | undefined, saltos = 0): DestinoDoPasso {
  if (!ref) return null;
  const registro = t.registros.find((r) => r.id === ref.registroId);
  if (!registro) return null;
  const passo = registro.proximosPassos.find((p) => p.id === ref.passoId);
  if (passo) return { estado: passo.feito ? "feito" : "aberto", registro, passo };
  const descartado = passosDescartadosDe(registro).find((p) => p.id === ref.passoId);
  if (descartado) return { estado: "descartado", registro, passo: descartado };
  const juntado = passosJuntadosDe(registro).find((p) => p.id === ref.passoId);
  if (juntado?.juntadoCom && saltos < 5) return passoDaRef(t, juntado.juntadoCom, saltos + 1);
  return null;
}

/** Um item de "O que falta" pronto para a tela: o que ele é e, quando fala de um passo, onde o passo está. */
export interface FaltaNaTela {
  chave: string;
  tipo: TipoDeFalta;
  item: PendenciaDoPanorama;
  /** O passo de que o item fala (pela ligação guardada ou, em panorama antigo, pelo texto). */
  destino: DestinoDoPasso;
}

export interface OQueFalta {
  /** Os itens que são passos da tarefa, cada passo uma vez. */
  passos: FaltaNaTela[];
  /** Retornos esperados e dependências: faltam, mas não são passo. */
  esperas: FaltaNaTela[];
  /** Falta e ainda não é passo: os únicos que oferecem "Virar passo". */
  semPasso: FaltaNaTela[];
  /** Passos em aberto de que o panorama não falou (os criados depois dele, ou os que a IA deixou de fora). */
  naoCitados: PassoNaTarefa[];
}

/**
 * "O que falta" separado pelo que cada item é. O que é passo aparece como o passo de verdade (uma vez, mesmo
 * que a IA o tenha citado duas com palavras diferentes); o resto fica com o tipo que a IA deu.
 * Panorama de antes da 3.34 não tem ligação nem tipo: o item é comparado com os passos em aberto pelo texto.
 */
export function oQueFalta(t: Tarefa, e: PanoramaEstruturado, pessoas: Pessoa[] = []): OQueFalta {
  const out: OQueFalta = { passos: [], esperas: [], semPasso: [], naoCitados: [] };
  const vistos = new Set<string>();
  e.pendencias.forEach((item, i) => {
    const chave = `f${i}`;
    let destino = passoDaRef(t, item.passo);
    if (!destino) {
      const pelo = passoCorrespondente(t, item, pessoas);
      if (pelo) destino = { estado: "aberto", ...pelo };
    }
    if (destino) {
      if (vistos.has(destino.passo.id)) return;
      vistos.add(destino.passo.id);
      out.passos.push({ chave, tipo: "passo", item, destino });
      return;
    }
    const tipo: TipoDeFalta = item.tipo === "retorno" || item.tipo === "dependencia" ? item.tipo : "outro";
    (tipo === "outro" ? out.semPasso : out.esperas).push({ chave, tipo, item, destino: null });
  });
  out.naoCitados = passosAbertos(t).filter((x) => !vistos.has(x.passo.id));
  return out;
}

/** Uma sugestão pronta para a tela: se ela já é (ou já virou) um passo, qual. */
export interface SugestaoNaTela { chave: string; item: SugestaoDoPanorama; destino: DestinoDoPasso }

export function sugestoesNaTela(t: Tarefa, e: PanoramaEstruturado, pessoas: Pessoa[] = []): SugestaoNaTela[] {
  return e.proximos.map((item, i) => {
    let destino = passoDaRef(t, item.passo);
    if (!destino) {
      const pelo = passoCorrespondente(t, item, pessoas);
      if (pelo) destino = { estado: "aberto", ...pelo };
    }
    return { chave: `s${i}`, item, destino };
  });
}

/** Quantos itens de "O que falta" ainda faltam de verdade (o passo já feito ou descartado não conta). */
export const quantoFalta = (f: OQueFalta) => f.passos.filter((x) => x.destino?.estado === "aberto").length + f.esperas.length + f.semPasso.length;

// ---------- virar passo ----------

/** Palavras de ligação ficam de fora da comparação: a IA reescreve "Liberar acesso" como "Liberar o acesso". */
const LIGACAO = new Set(["o", "a", "os", "as", "um", "uma", "de", "da", "do", "das", "dos", "e", "em", "no", "na", "nos", "nas", "ao", "aos", "para", "pra", "com", "por", "que"]);
const normal = (s: string) => semAcento(paraTextoPlano(s)).replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter((w) => w && !LIGACAO.has(w)).join(" ");

/**
 * O passo em aberto da tarefa que corresponde a um item do panorama: o mesmo passo (texto igual, mesmo dono)
 * ou um texto que contém o outro (a IA costuma reescrever um pouco). O menor precisa ter 12 letras, para
 * "Enviar" não casar com tudo.
 */
export function passoCorrespondente(t: Tarefa, item: { texto: string; responsavel?: string }, pessoas: Pessoa[] = []) {
  const igual = passoJaAberto(t, item.texto, item.responsavel, pessoas);
  if (igual) return igual;
  const a = normal(item.texto);
  if (!a) return undefined;
  return passosAbertos(t).find(({ passo }) => {
    const b = normal(passo.texto);
    if (!b) return false;
    if (a === b) return true;
    const [menor, maior] = a.length <= b.length ? [a, b] : [b, a];
    return menor.length >= 12 && maior.includes(menor);
  });
}

export const tituloDosPassosDoPanorama = (p: PanoramaDaTarefa) => `Próximos passos do panorama de ${formatarData(dataLocal(p.geradoEm) || hojeISO())}`;

/**
 * Põe um item do panorama como passo da tarefa. Os passos de um mesmo panorama entram num registro só (o
 * primeiro cria a nota, os outros entram nela). Se o passo já está em aberto, devolve a mesma tarefa.
 */
export function comPassoDoPanorama(
  t: Tarefa, item: { texto: string; responsavel?: string }, pessoas: Pessoa[] = [], agora = agoraISO(), hoje = hojeISO(),
): Tarefa {
  const p = t.panoramaIA;
  if (!p || !item.texto.trim()) return t;
  if (!separarPassosNovos(t, [item], pessoas).entram.length || passoCorrespondente(t, item, pessoas)) return t;
  const passo: Passo = normalizarPasso({ id: novoId("p"), texto: paraTextoPlano(item.texto).trim(), feito: false, ...(item.responsavel ? { responsavel: item.responsavel } : {}) });
  const alvo = p.registroId ? t.registros.find((r) => r.id === p.registroId) : undefined;
  if (alvo) {
    return {
      ...t,
      registros: t.registros.map((r) => (r.id === alvo.id ? { ...r, proximosPassos: [...r.proximosPassos, passo], atualizadoEm: agora } : r)),
      panoramaIA: comItemLigado(p, item, { registroId: alvo.id, passoId: passo.id }),
    };
  }
  const registro = normalizarRegistro({
    id: novoId("r"), tipo: "nota", data: hoje, titulo: tituloDosPassosDoPanorama(p),
    anotacoes: "Sugeridos pelo panorama da IA e escolhidos por mim.",
    proximosPassos: [passo], criadoEm: agora, atualizadoEm: agora,
  });
  return { ...t, registros: [...t.registros, registro], panoramaIA: { ...comItemLigado(p, item, { registroId: registro.id, passoId: passo.id }), registroId: registro.id } };
}

/**
 * Anota no panorama que um item dele virou este passo (3.34). Sem isto, o "Já é passo" dependia de o texto
 * continuar igual: bastava corrigir o texto do passo para a sugestão oferecer "Virar passo" de novo.
 * Panorama guardado só como texto (de antes da 3.26) não tem onde anotar: continua pelo texto.
 */
function comItemLigado(p: PanoramaDaTarefa, item: { texto: string }, passo: RefDePasso): PanoramaDaTarefa {
  const e = p.estrutura;
  if (!e) return p;
  let feito = false;
  const marcar = <T extends { texto: string; passo?: RefDePasso }>(x: T): T => {
    if (feito || x.passo || x.texto !== item.texto) return x;
    feito = true;
    return { ...x, passo };
  };
  const proximos = e.proximos.map(marcar);
  const pendencias = e.pendencias.map(marcar);
  return feito ? { ...p, estrutura: { ...e, proximos, pendencias } } : p;
}

/** O registro da linha do tempo de uma data (para o marco levar até ele): o que não é marco primeiro. */
export function registroDoDia(t: Tarefa, data: string | null): Registro | undefined {
  if (!data) return undefined;
  const doDia = t.registros.filter((r) => r.data === data);
  return doDia.find((r) => r.tipo !== "marco") ?? doDia[0];
}
