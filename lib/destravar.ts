// Destravar (3.35): "não sei como seguir nesta tarefa".
//
// O usuário conta onde travou e o que já tentou; o prompt leva isso com a tarefa inteira (linha do tempo, passos
// em aberto, o que ela espera e quem aparece nela) e o Copilot devolve um caminho em etapas pequenas, o que
// depende de outra pessoa e as perguntas que faltam responder. Na volta, depois da prévia:
//   - as etapas viram o CHECKLIST da tarefa (o "como fazer": coisas que o próprio usuário faz, sem dono nem prazo);
//   - o que depende de alguém vira PASSO (tem responsável e prazo, aparece em Pendências);
//   - as perguntas com destinatário viram assuntos para falar com a pessoa (assuntos.json, 3.8);
//   - e tudo fica num registro da linha do tempo ("Destravar: ..."), com o que o usuário escreveu e o caminho
//     inteiro, para o plano não depender do checklist para existir.
// O contrato está em FORMATO; se mudar, mude o prompt, o leitor e testes/assistentes.test.mjs juntos.

import { type Objeto, campo, dataValida, linha, lista, lerRaiz, obj, paragrafo, vazio } from "./assistente";
import { assuntoNovo } from "./assuntos";
import { checklistDe, textoDoItem, vagasNoChecklist } from "./checklist";
import { ORCAMENTO_DA_LINHA_DO_TEMPO, esperasDaTarefa, linhaDoTempoNoPrompt } from "./panorama";
import { chaveDoPasso, nomeDoResponsavel, separarPassosNovos, textoDePasso } from "./passos";
import { cabecalhoTarefa, quemSouEu } from "./prompts";
import {
  type AssuntoParaFalar, type Categoria, type LinkDoc, type Pessoa, type Registro, type Tarefa, agoraISO, formatarData, hojeISO, normalizarPasso,
  normalizarRegistro, novoId, ordenarRegistros, passosAbertos,
} from "./tipos";

// ---------- o pedido ----------

export interface PedidoDeDestravar {
  /** Onde travou, nas palavras do usuário. */
  onde: string;
  /** O que já foi tentado. */
  tentei: string;
}

export const MAX_TEXTO_DO_PEDIDO = 4000;

/** Atalhos para quem não sabe nem dizer onde travou: um clique preenche o campo. */
export const MOTIVOS_DE_TRAVAR = [
  "Não sei por onde começar.",
  "É grande demais: não sei qual é o próximo pedaço.",
  "Dependo de alguém que não responde.",
  "Falta uma informação ou uma decisão que não é minha.",
  "Não sei fazer a parte técnica.",
  "Não sei o que é esperado como resultado.",
] as const;

export interface PessoaNoPrompt { nome: string; papel: string }

export interface ContextoDoDestravar {
  tarefas: Tarefa[];
  links: LinkDoc[];
  /** Quem aparece na tarefa ou pode ajudar na categoria dela, com o que se sabe de cada um. */
  pessoas?: PessoaNoPrompt[];
  hoje?: string;
}

const FORMATO = `Responda SÓ com um bloco de código json, sem texto antes nem depois, assim:
\`\`\`json
{
  "nexo": "destravar",
  "diagnostico": "por que travou e qual é a saída mais provável, em 2 a 4 frases",
  "etapas": [{ "texto": "ação curta que EU faço, começando com um verbo", "detalhe": "como fazer, se ajudar; senão vazio" }],
  "depende_de_alguem": [{ "texto": "o que pedir ou cobrar", "responsavel": "quem", "prazo": "AAAA-MM-DD ou null" }],
  "perguntas": [{ "pergunta": "o que ainda preciso descobrir", "para_quem": "nome de quem pode responder, ou vazio" }],
  "se_nao_der": "um plano B em uma frase, ou vazio"
}
\`\`\`
Lista sem nada = [].`;

export function promptDestravar(t: Tarefa, cat: Categoria | undefined, pedido: PedidoDeDestravar, ctx: ContextoDoDestravar): string {
  const hoje = ctx.hoje ?? hojeISO();
  const linhaDoTempo = linhaDoTempoNoPrompt(ordenarRegistros(t.registros), ORCAMENTO_DA_LINHA_DO_TEMPO);
  const abertos = passosAbertos(t);
  const esperas = esperasDaTarefa(t, ctx.tarefas, ctx.links);
  const pessoas = (ctx.pessoas ?? []).slice(0, 25);
  const onde = pedido.onde.trim().slice(0, MAX_TEXTO_DO_PEDIDO);
  const tentei = pedido.tentei.trim().slice(0, MAX_TEXTO_DO_PEDIDO);
  return `Você é meu assistente de organização de trabalho. Estou travado numa tarefa e não sei como seguir. Com o contexto abaixo, me devolva um caminho em etapas pequenas para eu sair do lugar ainda hoje.
${quemSouEu()}
Hoje é ${formatarData(hoje)}.

=== TAREFA ===
${cabecalhoTarefa(t, cat)}

=== ONDE TRAVEI ===
${onde || "Não sei dizer onde travei. Só não sei como seguir a partir daqui."}

=== O QUE JÁ TENTEI ===
${tentei || "Nada ainda, ou não anotei."}

=== LINHA DO TEMPO DA TAREFA ===
${linhaDoTempo.texto}

=== PASSOS QUE JÁ ESTÃO EM ABERTO (não repita nenhum) ===
${abertos.length ? abertos.map((x) => `- ${x.passo.texto} (${x.passo.responsavel?.trim() ? `responsável: ${x.passo.responsavel}` : "comigo"}${x.passo.prazo ? `; prazo ${formatarData(x.passo.prazo)}` : ""})`).join("\n") : "Nenhum"}

=== O QUE A TAREFA ESPERA DE FORA ===
${esperas.length ? esperas.map((l) => `- ${l}`).join("\n") : "Nada registrado"}

=== PESSOAS QUE APARECEM NESTA TAREFA OU PODEM AJUDAR ===
${pessoas.length ? pessoas.map((p) => `- ${p.nome}${p.papel ? ` (${p.papel})` : ""}`).join("\n") : "Ninguém registrado"}

=== O QUE EU QUERO ===
- diagnostico: por que isto travou e qual é a saída mais provável. Seja direto, sem rodeio.
- etapas: de 3 a 8 etapas pequenas, na ordem, cada uma algo que EU faço sozinho. A primeira tem que ser a menor ação possível: algo que dê para fazer hoje em até 15 minutos. Em "detalhe", diga como fazer quando isso ajudar (o que abrir, o que escrever, o que conferir).
- depende_de_alguem: o que eu preciso pedir ou cobrar de outra pessoa para destravar. Use só nomes que aparecem no contexto; se não der para saber quem, deixe "responsavel" vazio.
- perguntas: o que eu ainda preciso descobrir e para quem perguntar.
- se_nao_der: o que fazer se esse caminho não funcionar.

Regras:
- Responda em português do Brasil, de forma objetiva.
- Use SOMENTE o contexto acima. Não invente nome, data, sistema nem fato. Se faltar informação para decidir, isso vira uma pergunta.
- Não repita um passo que já está em aberto. Se o caminho passa por ele, diga isso na etapa ("Fazer o passo já anotado: ...").
- Nada de etapa genérica como "alinhar com o time": diga com quem e sobre o quê.

=== FORMATO DA RESPOSTA ===
${FORMATO}`;
}

// ---------- a resposta colada ----------

export interface EtapaDoCaminho { chave: string; texto: string; detalhe: string }
export interface PassoDoCaminho { chave: string; texto: string; responsavel: string; prazo: string | null }
export interface PerguntaDoCaminho { chave: string; pergunta: string; paraQuem: string }

export interface LeituraDoDestravar {
  ok: boolean;
  erro: string;
  diagnostico: string;
  etapas: EtapaDoCaminho[];
  passos: PassoDoCaminho[];
  perguntas: PerguntaDoCaminho[];
  planoB: string;
  avisos: string[];
}

export const MAX_ETAPAS = 15;
const MAX_PASSOS = 10;
const MAX_PERGUNTAS = 10;

const itensDe = (v: unknown, max: number) => lista(v, max).map((x) => (typeof x === "string" ? ({ texto: x, pergunta: x } as Objeto) : obj(x))).filter((x): x is Objeto => !!x);

/** Lê a resposta do Destravar. Só devolve a leitura: quem grava é a tela, depois da prévia. */
export function lerDestravar(resposta: string, prompt?: string): LeituraDoDestravar {
  const falha = (erro: string): LeituraDoDestravar => ({ ok: false, erro, diagnostico: "", etapas: [], passos: [], perguntas: [], planoB: "", avisos: [] });
  const lido = lerRaiz(resposta, "destravar", prompt);
  if (!lido.ok) return falha(lido.erro);
  const r = lido.raiz;
  const diagnostico = paragrafo(campo(r, ["diagnostico", "diagnóstico", "analise", "resumo"]), 1500);
  const etapas = itensDe(campo(r, ["etapas", "caminho", "passos_meus"]), MAX_ETAPAS)
    .map((o, i) => ({ chave: `e${i}`, texto: textoDoItem(campo(o, ["texto", "etapa", "acao"])), detalhe: paragrafo(campo(o, ["detalhe", "como", "como_fazer"]), 600) }))
    .filter((e) => !vazio(e.texto));
  const passos = itensDe(campo(r, ["depende_de_alguem", "depende_de_alguém", "pedir", "cobrar"]), MAX_PASSOS)
    .map((o, i) => ({ chave: `p${i}`, texto: textoDePasso(campo(o, ["texto", "acao", "pedido"])), responsavel: nomeDoResponsavel(campo(o, ["responsavel", "responsável", "quem"])), prazo: dataValida(o.prazo) }))
    .filter((p) => !vazio(p.texto))
    .map((p) => ({ ...p, responsavel: vazio(p.responsavel) ? "" : p.responsavel }));
  const perguntas = itensDe(campo(r, ["perguntas", "duvidas", "dúvidas"]), MAX_PERGUNTAS)
    .map((o, i) => ({ chave: `q${i}`, pergunta: linha(campo(o, ["pergunta", "texto"]), 400), paraQuem: nomeDoResponsavel(campo(o, ["para_quem", "paraQuem", "quem", "para"])) }))
    .filter((p) => !vazio(p.pergunta))
    .map((p) => ({ ...p, paraQuem: vazio(p.paraQuem) ? "" : p.paraQuem }));
  const planoB = linha(campo(r, ["se_nao_der", "plano_b", "planoB"]), 500);
  if (!diagnostico && !etapas.length && !passos.length && !perguntas.length)
    return falha("O JSON veio sem diagnóstico, etapas, pedidos nem perguntas. Peça ao Copilot para seguir o formato do prompt e cole de novo.");
  const avisos: string[] = [];
  if (!etapas.length) avisos.push("O Copilot não devolveu etapas: só o que depende de outras pessoas e as perguntas.");
  return { ok: true, erro: "", diagnostico, etapas, passos, perguntas, planoB: vazio(planoB) ? "" : planoB, avisos };
}

// ---------- o que entra na tarefa ----------

export interface EscolhasDoDestravar {
  /** Chaves das etapas que entram no checklist. */
  etapas: readonly string[];
  /** Chaves do que depende de alguém e vira passo. */
  passos: readonly string[];
  /** Chaves das perguntas que viram assunto para falar com a pessoa. */
  perguntas: readonly string[];
}

/** O que já vem marcado: tudo. As perguntas só viram assunto quando dizem para quem. */
export function escolhasIniciais(l: LeituraDoDestravar): EscolhasDoDestravar {
  return { etapas: l.etapas.map((e) => e.chave), passos: l.passos.map((p) => p.chave), perguntas: l.perguntas.filter((p) => p.paraQuem).map((p) => p.chave) };
}

/** As etapas que já estão no checklist da tarefa (mesmo texto, sem contar acento, maiúsculas e pontuação): não entram de novo. */
export function etapasQueJaEstao(t: Tarefa, l: LeituraDoDestravar): string[] {
  const no = new Set(checklistDe(t).map((i) => chaveDoPasso(i.texto)));
  return l.etapas.filter((e) => no.has(chaveDoPasso(e.texto))).map((e) => e.chave);
}

/** O que depende de alguém e já é passo em aberto na tarefa (mesmo texto e mesmo dono): não entra de novo. */
export function passosQueJaEstao(t: Tarefa, l: LeituraDoDestravar, pessoas: Pessoa[] = []): string[] {
  const { jaExistiam } = separarPassosNovos(t, l.passos, pessoas);
  return jaExistiam.map((p) => p.chave);
}

const curto = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

export const tituloDoDestravar = (pedido: PedidoDeDestravar) => {
  const onde = pedido.onde.replace(/\s+/g, " ").trim().replace(/\.$/, "");
  return onde ? `Destravar: ${curto(onde, 80)}` : "Destravar";
};

/** O texto do registro: o que o usuário escreveu e o caminho inteiro, em Markdown. */
export function anotacoesDoDestravar(l: LeituraDoDestravar, pedido: PedidoDeDestravar): string {
  const L: string[] = [];
  if (pedido.onde.trim()) L.push(`**Onde travei:** ${pedido.onde.trim()}`);
  if (pedido.tentei.trim()) L.push(`**O que já tentei:** ${pedido.tentei.trim()}`);
  if (l.etapas.length) L.push(`**Caminho sugerido pelo Copilot:**\n${l.etapas.map((e, i) => `${i + 1}. ${e.texto}${e.detalhe ? `\n   ${e.detalhe.replace(/\n+/g, " ")}` : ""}`).join("\n")}`);
  if (l.perguntas.length) L.push(`**Perguntas a fazer:**\n${l.perguntas.map((p) => `- ${p.pergunta}${p.paraQuem ? ` (para ${p.paraQuem})` : ""}`).join("\n")}`);
  if (l.planoB) L.push(`**Se não der:** ${l.planoB}`);
  return L.join("\n\n");
}

export interface ResultadoDoDestravar {
  tarefa: Tarefa;
  registroId: string;
  /** Quantas etapas entraram no checklist (as repetidas e as que passam do teto ficam de fora). */
  etapas: number;
  /** Quantos passos foram criados. */
  passos: number;
}

/**
 * A tarefa com o resultado do Destravar: as etapas escolhidas no fim do checklist, o que depende de alguém como
 * passos de um registro novo, e o registro com tudo o que foi escrito e respondido. Não repete item do checklist
 * nem passo em aberto. O registro entra sempre (é ele que guarda o que o usuário escreveu).
 */
export function comDestravado(
  t: Tarefa, l: LeituraDoDestravar, pedido: PedidoDeDestravar, escolhas: EscolhasDoDestravar, pessoas: Pessoa[] = [], hoje = hojeISO(), agora = agoraISO(),
): ResultadoDoDestravar {
  const jaNoChecklist = new Set(etapasQueJaEstao(t, l));
  const vistas = new Set<string>();
  const etapas = l.etapas
    .filter((e) => escolhas.etapas.includes(e.chave) && !jaNoChecklist.has(e.chave))
    .filter((e) => {
      const k = chaveDoPasso(e.texto);
      if (vistas.has(k)) return false;
      vistas.add(k);
      return true;
    })
    .slice(0, vagasNoChecklist(t));
  const { entram } = separarPassosNovos(t, l.passos.filter((p) => escolhas.passos.includes(p.chave)), pessoas);
  const registro: Registro = normalizarRegistro({
    id: novoId("r"), tipo: "nota", data: hoje, titulo: tituloDoDestravar(pedido), anotacoes: anotacoesDoDestravar(l, pedido), resumoIA: l.diagnostico,
    proximosPassos: entram.map((p) => normalizarPasso({ id: novoId("p"), texto: p.texto, feito: false, responsavel: p.responsavel, prazo: p.prazo })),
    criadoEm: agora, atualizadoEm: agora,
  });
  return {
    tarefa: {
      ...t,
      registros: [...t.registros, registro],
      ...(etapas.length ? { checklist: [...checklistDe(t), ...etapas.map((e) => ({ id: novoId("ck"), texto: e.texto, feito: false, feitoEm: null }))] } : {}),
    },
    registroId: registro.id,
    etapas: etapas.length,
    passos: entram.length,
  };
}

/** As perguntas escolhidas que dizem para quem: cada uma vira um assunto para falar com a pessoa, ligado à tarefa. */
export function assuntosDoDestravar(l: LeituraDoDestravar, escolhas: EscolhasDoDestravar, tarefaId: string): AssuntoParaFalar[] {
  return l.perguntas.filter((p) => p.paraQuem && escolhas.perguntas.includes(p.chave)).map((p) => assuntoNovo(p.paraQuem, p.pergunta, tarefaId));
}
