// Limpar pendências com o Copilot (3.35).
//
// A lista de passos em aberto envelhece: o mesmo combinado anotado em duas reuniões com palavras diferentes,
// passo que ninguém entende mais ("ver isso com o time"), passo que deixou de fazer sentido, passo que já foi
// feito e ninguém marcou. A 3.19 junta o que é IGUAL e a 3.34 deixa editar e descartar à mão; aqui o Copilot lê
// a lista inteira, com o que aconteceu por último em cada tarefa, e PROPÕE o que juntar, reescrever, descartar
// e o que parece já feito. Cada proposta aparece na prévia e só vale se o usuário deixar marcada.
//
// Como no panorama (3.34), cada passo vai com um código ([P1], [P2]...) e uma conferência (`ref`): a resposta
// fala dos passos pelo código, e o app liga pelo código, sem adivinhar pelo texto. O código só existe entre o
// prompt e a colagem. O contrato está em FORMATO; se mudar, mude o prompt, o leitor e testes/assistentes.test.mjs.

import { comPassoAlternado } from "./acoes";
import { type Objeto, campo, codigo, linha, lista, lerRaiz, obj, paragrafo, refDosIds, vazio } from "./assistente";
import { apelidosDasTarefas } from "./notas";
import { abertosEmOrdem, chaveDoPasso, comPassoDescartado, comPassoEditado, comPassoJuntado, textoDePasso } from "./passos";
import { quemSouEu, semImagens } from "./prompts";
import { paraTextoPlano } from "./texto-rico";
import { type Categoria, type Passo, type Registro, type Tarefa, diasAte, formatarData, hojeISO, nomeStatus, ordenarRegistros, tipoInfo } from "./tipos";

// ---------- o que entra na limpeza ----------

export interface PassoParaLimpar {
  /** O código do passo no prompt: "P1", "P2"... */
  codigo: string;
  tarefa: Tarefa;
  registro: Registro;
  passo: Passo;
}

/** A foto do que foi para o prompt: as tarefas (com o apelido), os passos (com o código) e a conferência. */
export interface Faxina {
  tarefas: { apelido: string; tarefa: Tarefa }[];
  passos: PassoParaLimpar[];
  ref: string;
}

/**
 * Os passos em aberto das tarefas abertas, com o código de cada um. A ordem é fixa (as tarefas pela criação,
 * os passos do registro mais antigo para o mais novo), para o mesmo conjunto dar sempre os mesmos códigos.
 * Tarefa sem passo em aberto fica de fora.
 */
export function passosParaLimpar(tarefas: Tarefa[]): Faxina {
  const comPassos = apelidosDasTarefas(tarefas).map(({ tarefa }) => ({ tarefa, abertos: abertosEmOrdem(tarefa) })).filter((x) => x.abertos.length);
  const passos: PassoParaLimpar[] = [];
  for (const { tarefa, abertos } of comPassos) for (const x of abertos) passos.push({ codigo: `P${passos.length + 1}`, tarefa, registro: x.registro, passo: x.passo });
  return {
    tarefas: comPassos.map(({ tarefa }, i) => ({ apelido: `T${i + 1}`, tarefa })),
    passos,
    ref: refDosIds(passos.map((p) => `${p.tarefa.id}/${p.registro.id}/${p.passo.id}`)),
  };
}

// ---------- o prompt ----------

const curto = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** Um registro numa linha: o que aconteceu, as decisões e os passos que ele já tem como feitos. */
function registroNoPrompt(r: Registro, max: number): string {
  const corpo = paraTextoPlano(r.resumoIA || semImagens(r.anotacoes)).replace(/\s+/g, " ").trim();
  const partes = [
    `[${formatarData(r.data)}] ${tipoInfo(r.tipo).nome}${r.titulo ? `: ${r.titulo}` : ""}`,
    corpo ? curto(corpo, max) : "",
    r.decisoes && !vazio(r.decisoes) ? `Decisões: ${curto(r.decisoes.replace(/\s+/g, " "), 240)}` : "",
    r.impedimentos && !vazio(r.impedimentos) ? `Impedimentos: ${curto(r.impedimentos.replace(/\s+/g, " "), 160)}` : "",
  ].filter(Boolean);
  const feitos = r.proximosPassos.filter((p) => p.feito).map((p) => curto(p.texto, 120));
  if (feitos.length) partes.push(`Passos já feitos: ${feitos.join("; ")}`);
  return partes.join(" | ");
}

const FORMATO = `Responda SÓ com um bloco de código json, sem texto antes nem depois, assim:
\`\`\`json
{
  "nexo": "limpeza",
  "ref": "REF",
  "juntar": [{ "passos": ["P1", "P4"], "fica": "P1", "motivo": "por que são o mesmo passo" }],
  "reescrever": [{ "passo": "P2", "texto": "o passo escrito de novo, em uma frase", "motivo": "o que estava vago" }],
  "descartar": [{ "passo": "P3", "motivo": "qual registro mostra que não vai mais ser feito" }],
  "ja_feitos": [{ "passo": "P5", "motivo": "onde está escrito que foi feito" }],
  "observacoes": "algo que eu deva saber sobre a lista, em até duas frases, ou vazio"
}
\`\`\`
Lista sem nada = []. Copie o valor de "ref" exatamente como está.`;

export interface PromptDaLimpeza { prompt: string; faxina: Faxina }

/** O prompt da limpeza. `tarefas` é o escopo: uma tarefa (a página dela) ou todas as que estão na lista de Pendências. */
export function promptLimpeza(tarefas: Tarefa[], categorias: Categoria[], hoje = hojeISO()): PromptDaLimpeza {
  const faxina = passosParaLimpar(tarefas);
  const uma = faxina.tarefas.length === 1;
  // quanto do histórico de cada tarefa vai: com uma tarefa, cabe mais; com muitas, o essencial
  const [quantos, tamanho] = uma ? [8, 500] : faxina.tarefas.length <= 6 ? [4, 320] : [3, 220];
  const blocos = faxina.tarefas.map(({ apelido, tarefa: t }) => {
    const cat = categorias.find((c) => c.id === t.categoriaId);
    const regs = ordenarRegistros(t.registros).filter((r) => r.tipo !== "marco");
    const ultimos = regs.slice(-quantos);
    const dela = faxina.passos.filter((p) => p.tarefa.id === t.id);
    return [
      `[${apelido}] ${t.titulo} (${[cat?.nome || "sem categoria", nomeStatus(t.status), `prioridade ${t.prioridade}/10`, t.prazo ? `prazo ${formatarData(t.prazo)}` : ""].filter(Boolean).join("; ")})`,
      ultimos.length
        ? `Últimos registros${regs.length > ultimos.length ? ` (os ${ultimos.length} mais recentes de ${regs.length})` : ""}:\n${ultimos.map((r) => `  ${registroNoPrompt(r, tamanho)}`).join("\n")}`
        : "Sem registros.",
      `Passos em aberto:\n${dela
        .map(({ codigo: c, passo, registro }) => {
          const d = diasAte(registro.data);
          const idade = d != null && d < 0 ? `, há ${-d} ${d === -1 ? "dia" : "dias"}` : "";
          const extras = [
            `responsável: ${passo.responsavel?.trim() || "eu"}`,
            passo.prazo ? `prazo: ${formatarData(passo.prazo)}` : "",
            `anotado em ${formatarData(registro.data)}${idade}`,
          ].filter(Boolean);
          return `  [${c}] ${passo.texto} (${extras.join("; ")})`;
        })
        .join("\n")}`,
    ].join("\n");
  });

  const prompt = `Você é meu assistente de organização de trabalho. Abaixo estão os passos em aberto ${uma ? "de uma tarefa" : `de ${faxina.tarefas.length} tarefas`}, cada um com um código ([P1], [P2]...), e o que aconteceu por último ${uma ? "nela" : "em cada uma"}. Quero limpar essa lista: tirar repetição, deixar cada passo claro e achar o que já não faz sentido. Você só PROPÕE: eu confiro cada proposta antes de qualquer mudança.
${quemSouEu()}
Hoje é ${formatarData(hoje)}.

=== TAREFAS E PASSOS EM ABERTO ===
${blocos.join("\n\n")}

=== O QUE PROCURAR ===
1. juntar: dois ou mais passos DA MESMA TAREFA que são a mesma ação escrita de jeitos diferentes. Diga qual fica (o mais claro e completo). Passos de tarefas diferentes nunca se juntam.
2. reescrever: passo vago, comprido demais ou que não diz a ação ("ver isso", "acesso"). Escreva de novo em uma frase curta que começa com um verbo e diz o quê e com quem. Use só o que está no passo e nos registros da tarefa: não invente nome, data nem fato. Passo que já está claro fica como está.
3. descartar: passo que não vai mais ser feito, porque os registros mostram que a decisão mudou, a demanda foi cancelada ou outro caminho foi escolhido.
4. ja_feitos: passo que os registros mostram que já aconteceu (um registro mais novo conta que foi feito, ou há um passo igual entre os "Passos já feitos").

Regras:
- Na dúvida, não proponha. Passo que está certo fica de fora da resposta.
- Cada passo aparece no máximo uma vez. A única exceção: o passo que fica de uma junção também pode ser reescrito.
- Use os códigos exatamente como estão. Não crie passo novo nem mude responsável ou prazo.
- Passo antigo não é motivo para descartar: vale só o que os registros dizem.
- Motivo em uma frase curta, em português do Brasil, dizendo de onde você tirou.

=== FORMATO DA RESPOSTA ===
${FORMATO.replace("REF", faxina.ref)}`;
  return { prompt, faxina };
}

// ---------- a resposta colada ----------

export type TipoDeAcao = "juntar" | "reescrever" | "descartar" | "feito";

export interface AcaoDaLimpeza {
  chave: string;
  tipo: TipoDeAcao;
  /** O passo da ação. Em "juntar", é o que fica. */
  passo: PassoParaLimpar;
  /** Só em "juntar": os passos que saem (ficam guardados no registro de cada um, como na 3.19). */
  saem: PassoParaLimpar[];
  /** Só em "reescrever": o texto novo. */
  texto: string;
  motivo: string;
}

export interface LeituraDaLimpeza {
  ok: boolean;
  erro: string;
  acoes: AcaoDaLimpeza[];
  observacoes: string;
  avisos: string[];
}

export const MAX_ACOES_DA_LIMPEZA = 200;

const ainda = (tarefas: Tarefa[], p: PassoParaLimpar) =>
  !!tarefas.find((t) => t.id === p.tarefa.id)?.registros.find((r) => r.id === p.registro.id)?.proximosPassos.some((x) => x.id === p.passo.id && !x.feito);

/**
 * Lê a resposta da limpeza. `faxina` é a foto do que foi para o prompt (os códigos saem dela); `agora` são as
 * tarefas como estão neste instante: proposta sobre passo que já não está em aberto fica de fora, com aviso.
 * Só devolve propostas: não grava nada.
 */
export function lerLimpeza(resposta: string, faxina: Faxina, agora: Tarefa[], prompt?: string): LeituraDaLimpeza {
  const falha = (erro: string): LeituraDaLimpeza => ({ ok: false, erro, acoes: [], observacoes: "", avisos: [] });
  const lido = lerRaiz(resposta, "limpeza", prompt);
  if (!lido.ok) return falha(lido.erro);
  const raiz = lido.raiz;
  const ref = linha(raiz.ref, 40);
  if (ref && ref !== faxina.ref)
    return falha("Esta resposta foi feita para outra lista de passos (a lista mudou, ou o prompt é de outra janela). Copie o prompt de novo, cole no Copilot e traga a resposta nova.");

  const porCodigo = new Map(faxina.passos.map((p) => [p.codigo, p]));
  const avisos: string[] = [];
  if (!ref) avisos.push("A resposta veio sem a conferência da lista. Confira, em cada proposta, se o passo mostrado é mesmo o que o Copilot quis dizer.");
  /** o que cada passo já virou nesta resposta: sai (juntado em outro), fica (recebeu outros), fim (feito ou descartado), texto (reescrito) */
  const usados = new Map<string, Set<"sai" | "fica" | "fim" | "texto">>();
  const usar = (c: string, papel: "sai" | "fica" | "fim" | "texto") => usados.set(c, new Set([...(usados.get(c) ?? []), papel]));
  let fora = 0;
  let sumiram = 0;
  const acoes: AcaoDaLimpeza[] = [];
  const achar = (v: unknown) => {
    const c = codigo(v, "P");
    const p = c ? porCodigo.get(c) : undefined;
    if (!p) return null;
    if (!ainda(agora, p)) { sumiram++; return null; }
    return p;
  };
  const itens = (nomes: string[]) => lista(campo(raiz, nomes), MAX_ACOES_DA_LIMPEZA).map(obj).filter((x): x is Objeto => !!x);
  const motivoDe = (o: Objeto) => linha(campo(o, ["motivo", "porque", "por_que", "razao"]), 300);

  for (const o of itens(["juntar", "juntos", "repetidos"])) {
    const codigos = [...new Set(lista(campo(o, ["passos", "codigos", "itens"]), 20).map((v) => codigo(v, "P")).filter(Boolean))];
    const todos = codigos.map((c) => achar(c)).filter((p): p is PassoParaLimpar => !!p);
    const ficaDito = codigo(campo(o, ["fica", "manter", "mantem"]), "P");
    const fica = todos.find((p) => p.codigo === ficaDito) ?? todos[0];
    // só passos da mesma tarefa, e nenhum que já tenha entrado em outra proposta
    const saem = fica ? todos.filter((p) => p !== fica && p.tarefa.id === fica.tarefa.id && !usados.has(p.codigo)) : [];
    if (!fica || !saem.length || usados.get(fica.codigo)?.has("sai") || usados.get(fica.codigo)?.has("fim")) { fora++; continue; }
    if (todos.some((p) => p.tarefa.id !== fica.tarefa.id)) fora++;
    usar(fica.codigo, "fica");
    for (const p of saem) usar(p.codigo, "sai");
    acoes.push({ chave: `juntar:${fica.codigo}`, tipo: "juntar", passo: fica, saem, texto: "", motivo: motivoDe(o) });
  }
  for (const [nomes, tipo] of [[["ja_feitos", "feitos", "ja_feito", "concluidos"], "feito"], [["descartar", "descartados"], "descartar"]] as const) {
    for (const o of itens([...nomes])) {
      const p = achar(campo(o, ["passo", "codigo"]));
      if (!p || usados.has(p.codigo)) { fora++; continue; }
      usar(p.codigo, "fim");
      acoes.push({ chave: `${tipo}:${p.codigo}`, tipo, passo: p, saem: [], texto: "", motivo: motivoDe(o) });
    }
  }
  for (const o of itens(["reescrever", "reescritos", "editar"])) {
    const p = achar(campo(o, ["passo", "codigo"]));
    const texto = textoDePasso(campo(o, ["texto", "novo", "novo_texto"]));
    const papeis = p ? usados.get(p.codigo) : undefined;
    if (!p || !texto || vazio(texto) || papeis?.has("sai") || papeis?.has("fim") || papeis?.has("texto")) { fora++; continue; }
    // texto que não muda nada de verdade não é proposta
    if (chaveDoPasso(texto) === chaveDoPasso(p.passo.texto)) continue;
    usar(p.codigo, "texto");
    acoes.push({ chave: `reescrever:${p.codigo}`, tipo: "reescrever", passo: p, saem: [], texto, motivo: motivoDe(o) });
  }

  if (sumiram) avisos.push(sumiram === 1 ? "1 proposta falava de um passo que já não está em aberto: ficou de fora." : `${sumiram} propostas falavam de passos que já não estão em aberto: ficaram de fora.`);
  if (fora - sumiram > 0) {
    const n = fora - sumiram;
    avisos.push(n === 1
      ? "1 proposta ficou de fora: citava um código que não existe, juntava passos de tarefas diferentes ou repetia um passo de outra proposta."
      : `${n} propostas ficaram de fora: citavam um código que não existe, juntavam passos de tarefas diferentes ou repetiam um passo de outra proposta.`);
  }
  return { ok: true, erro: "", acoes, observacoes: paragrafo(raiz.observacoes, 600), avisos };
}

// ---------- aplicar ----------

/** A ordem em que a prévia mostra os tipos, com o nome de cada grupo. */
export const GRUPOS_DA_LIMPEZA: { tipo: TipoDeAcao; titulo: string; explicacao: string }[] = [
  { tipo: "juntar", titulo: "Juntar", explicacao: "O mesmo passo anotado mais de uma vez. O que sai fica guardado no registro dele, e dá para separar." },
  { tipo: "reescrever", titulo: "Reescrever", explicacao: "O passo continua o mesmo, com o texto mais claro. Você pode ajustar o texto antes de aplicar." },
  { tipo: "feito", titulo: "Parece já feito", explicacao: "O histórico da tarefa indica que isto já aconteceu. Marcar conclui o passo." },
  { tipo: "descartar", titulo: "Descartar", explicacao: "Não vai mais ser feito. O passo sai das pendências e fica guardado no registro, com volta." },
];

/** O que já vem marcado na prévia: juntar e reescrever (não tiram nada da lista). Concluir e descartar, o usuário decide. */
export const marcadaDeInicio = (a: AcaoDaLimpeza) => a.tipo === "juntar" || a.tipo === "reescrever";

/**
 * Aplica numa tarefa as ações escolhidas (as que são dela). `textos` traz o texto de cada "reescrever" como o
 * usuário deixou na prévia. Cada ação usa a mesma função de quando é feita à mão (editar, juntar, concluir,
 * descartar), então o que já não vale (passo concluído nesse meio tempo) simplesmente não muda nada.
 * Devolve a MESMA tarefa quando nada mudou.
 */
export function comLimpeza(t: Tarefa, acoes: readonly AcaoDaLimpeza[], textos: Readonly<Record<string, string>> = {}): Tarefa {
  let atual = t;
  const dela = acoes.filter((a) => a.passo.tarefa.id === t.id);
  const ref = (p: PassoParaLimpar) => ({ registroId: p.registro.id, passoId: p.passo.id });
  for (const a of dela) if (a.tipo === "reescrever") atual = comPassoEditado(atual, a.passo.registro.id, a.passo.passo.id, { texto: textos[a.chave] ?? a.texto });
  for (const a of dela) if (a.tipo === "juntar") for (const sai of a.saem) atual = comPassoJuntado(atual, ref(a.passo), ref(sai));
  // concluir só o que ainda está em aberto (comPassoAlternado regravaria a data de um passo já feito)
  const emAberto = (p: PassoParaLimpar) => !!atual.registros.find((r) => r.id === p.registro.id)?.proximosPassos.some((x) => x.id === p.passo.id && !x.feito);
  for (const a of dela) if (a.tipo === "feito" && emAberto(a.passo)) atual = comPassoAlternado(atual, a.passo.registro.id, a.passo.passo.id, true);
  for (const a of dela) if (a.tipo === "descartar") atual = comPassoDescartado(atual, a.passo.registro.id, a.passo.passo.id);
  return atual;
}

/** "2 passos juntados, 1 reescrito e 1 descartado": o que foi aplicado, para o aviso. */
export function resumoDaLimpeza(acoes: readonly AcaoDaLimpeza[]): string {
  const n = (tipo: TipoDeAcao) => acoes.filter((a) => a.tipo === tipo).reduce((s, a) => s + (tipo === "juntar" ? a.saem.length : 1), 0);
  const partes = [
    n("juntar") ? `${n("juntar")} ${n("juntar") === 1 ? "passo juntado" : "passos juntados"}` : "",
    n("reescrever") ? `${n("reescrever")} ${n("reescrever") === 1 ? "reescrito" : "reescritos"}` : "",
    n("feito") ? `${n("feito")} ${n("feito") === 1 ? "concluído" : "concluídos"}` : "",
    n("descartar") ? `${n("descartar")} ${n("descartar") === 1 ? "descartado" : "descartados"}` : "",
  ].filter(Boolean);
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}` : partes[0] ?? "";
}
