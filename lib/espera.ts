// "Esperando quem?": quando a tarefa está aguardando terceiros, o app guarda de quem e o quê, conta os dias e
// ajuda a cobrar. Desde a 3.32 uma tarefa pode esperar mais de uma pessoa, cada uma sobre um assunto
// (tarefa.esperas; tarefa.esperando é sempre a primeira). Funções puras, usadas na tela, nos lembretes e nos textos.

import { type Espera, type Passo, type Tarefa, diasAte, formatarData, mesmaEspera, normalizarEsperas } from "./tipos";

/**
 * As esperas da tarefa, na ordem em que foram anotadas. Lê também dado de antes da 3.32 (só `esperando`) e um
 * objeto em que só o `esperando` mudou (como uma versão antiga faria): aí vale a mesma regra da leitura do disco.
 */
export function esperasDe(t: Pick<Tarefa, "esperas" | "esperando">): Espera[] {
  if (!Array.isArray(t.esperas)) return t.esperando ? [t.esperando] : [];
  if (t.esperando === undefined || t.esperando === t.esperas[0] || mesmaEspera(t.esperando ?? null, t.esperas[0] ?? null)) return t.esperas;
  return normalizarEsperas(t);
}

/** As esperas que valem agora: só enquanto a tarefa está em "aguardando". */
export const esperasAtivas = (t: Tarefa): Espera[] => (t.status === "aguardando" ? esperasDe(t) : []);

/** Dias desde a última cobrança (ou desde que a espera começou). */
export function diasDaEspera(e: Espera): number {
  const d = diasAte(e.cobradoEm || e.desde);
  return d === null ? 0 : Math.max(0, -d);
}

/** A espera há mais tempo sem retorno (empate: a anotada primeiro). null se a tarefa não espera ninguém agora. */
export function esperaMaisAntiga(t: Tarefa): Espera | null {
  let melhor: Espera | null = null;
  for (const e of esperasAtivas(t)) if (!melhor || diasDaEspera(e) > diasDaEspera(melhor)) melhor = e;
  return melhor;
}

/** Dias da espera mais antiga sem retorno. null se a tarefa não está esperando ninguém. */
export function diasEsperando(t: Tarefa): number | null {
  const e = esperaMaisAntiga(t);
  return e ? diasDaEspera(e) : null;
}

/** "Marina: liberar o acesso ao repositório", "Marina" ou "liberar o acesso". */
export const resumoDaEspera = (e: Espera): string => [e.quem, e.oQue].filter(Boolean).join(": ");

/** Todas as esperas numa linha: "Marina: o acesso; Bruno: o laudo". */
export function resumoEspera(t: Pick<Tarefa, "esperas" | "esperando">): string {
  return esperasDe(t).map(resumoDaEspera).filter(Boolean).join("; ");
}

/** "Ana", "Ana e Bruno", "Ana, Bruno e Carla" (cada nome uma vez; quem não tem nome não entra). */
export function nomesEsperados(lista: Espera[]): string {
  const nomes = [...new Set(lista.map((e) => e.quem.trim()).filter(Boolean))];
  return nomes.length <= 1 ? nomes.join("") : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
}

/** "desde 10/11 · cobrado em 13/11". */
export function historicoDaEspera(e: Espera): string {
  return [`desde ${formatarData(e.desde, false)}`, e.cobradoEm ? `cobrado em ${formatarData(e.cobradoEm, false)}` : ""].filter(Boolean).join(" · ");
}

/** O histórico da primeira espera (o jeito de antes da 3.32). */
export function historicoEspera(t: Tarefa): string {
  const e = esperasDe(t)[0];
  return e ? historicoDaEspera(e) : "";
}

/** "Marina: o acesso (desde 01/11, cobrado em 05/11)". Com `ano`, a data vai completa (textos que saem do app). */
export function linhaDaEspera(e: Espera, ano = false): string {
  const datas = [`desde ${formatarData(e.desde, ano)}`, e.cobradoEm ? `cobrado em ${formatarData(e.cobradoEm, ano)}` : ""].filter(Boolean).join(", ");
  return `${resumoDaEspera(e) || "retorno"} (${datas})`;
}

/**
 * O que fica escrito quando as esperas deixam de valer (a tarefa saiu de "aguardando", ou foi juntada):
 * uma frase com uma espera, uma lista com mais.
 */
export function notaDasEsperas(lista: Espera[]): string {
  if (!lista.length) return "";
  if (lista.length === 1) return `Estava esperando ${linhaDaEspera(lista[0])}.`;
  return ["Estava esperando:", ...lista.map((e) => `- ${linhaDaEspera(e)}`)].join("\n");
}

const JA_FALAMOS = " Sei que já falamos disso, mas ainda preciso desse retorno para seguir.";
const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? "";

/**
 * Mensagem pronta para colar no chat ou no e-mail. Curta e educada, sem inventar nada:
 * só usa o que o usuário escreveu (quem, o quê) e o título da tarefa. Sem `espera`, a primeira.
 */
export function mensagemCobranca(t: Tarefa, espera?: Espera | null): string {
  const e = espera ?? esperasDe(t)[0];
  const nome = e?.quem ? primeiroNome(e.quem) : "";
  const saudacao = nome ? `Oi, ${nome}! Tudo bem?` : "Oi! Tudo bem?";
  const assunto = e?.oQue
    ? `Passando para saber de: ${e.oQue}.`
    : `Passando para saber se tem novidade sobre "${t.titulo}".`;
  const contexto = e?.oQue ? ` É sobre "${t.titulo}".` : "";
  const jaCobrou = e?.cobradoEm ? JA_FALAMOS : "";
  return `${saudacao} ${assunto}${contexto}${jaCobrou} Consegue me dar uma posição? Agradeço desde já!`;
}

/** A mesma mensagem para um passo que ficou com outra pessoa (4.2): o texto do passo, o prazo que passou e a tarefa. */
export function mensagemCobrancaDoPasso(t: Pick<Tarefa, "titulo">, p: Pick<Passo, "texto" | "responsavel" | "prazo" | "cobradoEm">): string {
  const nome = primeiroNome(p.responsavel ?? "");
  const d = diasAte(p.prazo);
  const prazo = p.prazo && d !== null ? (d < 0 ? ` Era para ${formatarData(p.prazo, false)}.` : d === 0 ? " Era para hoje." : ` O combinado é ${formatarData(p.prazo, false)}.`) : "";
  const texto = p.texto.replace(/\s+/g, " ").trim().replace(/[.!?;:]+$/, "");
  return `${nome ? `Oi, ${nome}! Tudo bem?` : "Oi! Tudo bem?"} Passando para saber de: ${texto}. É sobre "${t.titulo}".${prazo}${p.cobradoEm ? JA_FALAMOS : ""} Consegue me dar uma posição? Agradeço desde já!`;
}
