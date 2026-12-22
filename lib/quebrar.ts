// Quebrar uma tarefa grande em tarefas menores (3.35).
//
// O prompt leva a tarefa inteira (linha do tempo, passos em aberto com código, checklist, o que ela espera) e o
// Copilot propõe de 2 a 8 tarefas menores: o que é cada uma, em que ordem (quem depende de quem), quais passos
// em aberto da original pertencem a cada uma e como fazer. Na volta, depois da prévia:
//   - cada proposta escolhida vira uma TAREFA NOVA na mesma categoria, com o checklist ("como fazer") e uma nota
//     dizendo de onde veio; as dependências entre elas viram `dependeDe` (3.8);
//   - os passos em aberto atribuídos a ela MUDAM de tarefa: na original eles saem das pendências e ficam
//     guardados no registro, como "movido para" (PassoDescartado com `movidoPara`); na nova, entram como passos
//     em aberto. Nada é apagado, e o mesmo passo não fica nas duas;
//   - a original continua existindo, passa a depender das menores (se o usuário deixar) e ganha um registro
//     com a lista do que nasceu dela.
// Os ids são sempre gerados aqui. O contrato está em FORMATO; se mudar, mude o prompt, o leitor e
// testes/assistentes.test.mjs juntos.

import { type Objeto, campo, codigo, dataValida, linha, lista, lerRaiz, obj, paragrafo, vazio } from "./assistente";
import { textoDoItem } from "./checklist";
import { MAX_DEPENDENCIAS } from "./dependencias";
import { ORCAMENTO_DA_LINHA_DO_TEMPO, apelidosDosPassos, esperasDaTarefa, linhaDoTempoNoPrompt, passosNoPrompt, refDosPassos } from "./panorama";
import { chaveDoPasso, comPassoMovido } from "./passos";
import { cabecalhoTarefa, quemSouEu } from "./prompts";
import {
  type Categoria, type LinkDoc, MAX_ITENS_NO_CHECKLIST, type Passo, type Registro, type Tarefa, agoraISO, formatarData, hojeISO, normalizarPasso,
  normalizarRegistro, normalizarTarefa, novoId, ordenarRegistros,
} from "./tipos";

export const MIN_PARTES = 2;
export const MAX_PARTES = 8;

const FORMATO = `Responda SÓ com um bloco de código json, sem texto antes nem depois, assim:
\`\`\`json
{
  "nexo": "quebrar",
  "ref": "REF",
  "por_que": "a lógica da divisão, em uma ou duas frases",
  "tarefas": [
    {
      "ref": "N1",
      "titulo": "título curto, que diz o resultado",
      "descricao": "o que é e como eu sei que terminou, em até 3 frases",
      "prioridade": 7,
      "prazo": "AAAA-MM-DD ou null",
      "depende_de": [],
      "passos": ["P1"],
      "como_fazer": ["etapa curta, começando com um verbo"]
    },
    { "ref": "N2", "titulo": "", "descricao": "", "prioridade": 5, "prazo": null, "depende_de": ["N1"], "passos": [], "como_fazer": [] }
  ],
  "fica_na_original": "o que continua sendo da tarefa original depois da divisão (acompanhar, fechar, reportar), em uma frase"
}
\`\`\`
Lista sem nada = []. Copie o valor de "ref" exatamente como está.`;

export function promptQuebrar(t: Tarefa, cat: Categoria | undefined, ctx: { tarefas: Tarefa[]; links: LinkDoc[]; hoje?: string }): string {
  const hoje = ctx.hoje ?? hojeISO();
  const linhaDoTempo = linhaDoTempoNoPrompt(ordenarRegistros(t.registros), ORCAMENTO_DA_LINHA_DO_TEMPO);
  const esperas = esperasDaTarefa(t, ctx.tarefas, ctx.links);
  return `Você é meu assistente de organização de trabalho. A tarefa abaixo ficou grande demais para eu tocar como uma coisa só. Proponha como quebrar em tarefas menores, cada uma com um resultado claro, que eu consiga começar e terminar. Você só PROPÕE: eu confiro antes de criar qualquer coisa.
${quemSouEu()}
Hoje é ${formatarData(hoje)}.

=== TAREFA ===
${cabecalhoTarefa(t, cat)}

=== LINHA DO TEMPO ===
${linhaDoTempo.texto}

=== PASSOS EM ABERTO (cada um com o seu código) ===
${passosNoPrompt(t, hoje)}

=== O QUE A TAREFA ESPERA DE FORA ===
${esperas.length ? esperas.map((l) => `- ${l}`).join("\n") : "Nada registrado"}

=== COMO QUEBRAR ===
- De ${MIN_PARTES} a ${MAX_PARTES} tarefas. Cada uma é um pedaço com começo e fim, não uma etapa solta: se cabe numa linha de checklist, é etapa de outra tarefa, não tarefa.
- Título curto que diz o resultado ("Acesso ao repositório liberado"), não a atividade ("Ver acesso").
- "depende_de": as tarefas desta lista que precisam terminar antes (pelo "ref": N1, N2...). Só quando a ordem é obrigatória. Não feche ciclo.
- "passos": os códigos dos passos em aberto que pertencem a essa tarefa. Cada passo vai para UMA tarefa só. Passo que é da tarefa como um todo não entra em nenhuma: fica na original.
- "como_fazer": de 2 a 6 etapas curtas que EU faço, na ordem. Não repita aqui o que já é passo.
- "prioridade" de 1 a 10 (10 é a mais urgente); na dúvida, a da tarefa original. "prazo" só se o contexto der uma data; nunca depois do prazo da original.
- O que já foi feito não vira tarefa.

Regras:
- Responda em português do Brasil.
- Use SOMENTE o contexto acima. Não invente pessoa, sistema, data nem fato.

=== FORMATO DA RESPOSTA ===
${FORMATO.replace("REF", refDosPassos(t))}`;
}

// ---------- a resposta colada ----------

export interface ParteProposta {
  chave: string;
  /** O "ref" que a IA deu (N1, N2...), só para ligar as dependências dentro da resposta. */
  ref: string;
  titulo: string;
  descricao: string;
  prioridade: number;
  prazo: string | null;
  /** Chaves das outras partes de que esta depende. */
  dependeDe: string[];
  /** Os passos em aberto da original que mudam para esta parte. */
  passos: { registroId: string; passoId: string; texto: string }[];
  comoFazer: string[];
}

export interface LeituraDaQuebra {
  ok: boolean;
  erro: string;
  porQue: string;
  partes: ParteProposta[];
  ficaNaOriginal: string;
  avisos: string[];
}

/** `de` depende (direta ou indiretamente) de `ate`, pelas dependências já aceitas? */
function alcanca(deps: Map<string, string[]>, de: string, ate: string, vistos = new Set<string>()): boolean {
  if (de === ate) return true;
  if (vistos.has(de)) return false;
  vistos.add(de);
  return (deps.get(de) ?? []).some((x) => alcanca(deps, x, ate, vistos));
}

/** Lê a resposta. `t` é a tarefa como está agora: os códigos dos passos só valem se a conferência (`ref`) bater. */
export function lerQuebra(resposta: string, t: Tarefa, prompt?: string): LeituraDaQuebra {
  const falha = (erro: string): LeituraDaQuebra => ({ ok: false, erro, porQue: "", partes: [], ficaNaOriginal: "", avisos: [] });
  const lido = lerRaiz(resposta, "quebrar", prompt);
  if (!lido.ok) return falha(lido.erro);
  const r = lido.raiz;
  const avisos: string[] = [];
  const brutas = lista(campo(r, ["tarefas", "partes", "subtarefas"]), MAX_PARTES + 4).map(obj).filter((x): x is Objeto => !!x);
  const ref = linha(r.ref, 40);
  const codigosValem = !!ref && ref === refDosPassos(t);
  const porCodigo = new Map(apelidosDosPassos(t).map((x) => [x.apelido, x]));
  const citouPassos = brutas.some((o) => lista(campo(o, ["passos", "codigos"]), 60).length > 0);
  if (citouPassos && !codigosValem)
    avisos.push(ref
      ? "Os passos da tarefa mudaram depois que o prompt foi copiado: os códigos da resposta não valem mais, e nenhum passo muda de tarefa. Para mover os passos, copie o prompt de novo."
      : "A resposta veio sem a conferência dos passos: por segurança, nenhum passo muda de tarefa.");

  const passosUsados = new Set<string>();
  let passosRepetidos = 0;
  const partes: ParteProposta[] = [];
  const refs = new Map<string, string>();
  const dependenciasDitas = new Map<string, string[]>();
  for (const o of brutas) {
    const titulo = linha(campo(o, ["titulo", "título", "nome"]), 200);
    if (vazio(titulo)) continue;
    if (partes.length >= MAX_PARTES) { avisos.push(`A resposta trouxe mais de ${MAX_PARTES} tarefas: as que passaram ficaram de fora.`); break; }
    const chave = `n${partes.length + 1}`;
    const refDela = codigo(campo(o, ["ref", "codigo", "id"]), "N") || `N${partes.length + 1}`;
    if (!refs.has(refDela)) refs.set(refDela, chave);
    dependenciasDitas.set(chave, lista(campo(o, ["depende_de", "dependeDe", "depois_de"]), 10).map((v) => codigo(v, "N")).filter(Boolean));
    const passos: ParteProposta["passos"] = [];
    if (codigosValem)
      for (const v of lista(campo(o, ["passos", "codigos"]), 60)) {
        const x = porCodigo.get(codigo(v, "P"));
        if (!x) continue;
        const k = `${x.registro.id}/${x.passo.id}`;
        if (passosUsados.has(k)) { passosRepetidos++; continue; }
        passosUsados.add(k);
        passos.push({ registroId: x.registro.id, passoId: x.passo.id, texto: x.passo.texto });
      }
    const prioridade = Number(o.prioridade);
    const prazo = dataValida(o.prazo);
    const vistas = new Set(passos.map((p) => chaveDoPasso(p.texto)));
    const comoFazer = lista(campo(o, ["como_fazer", "comoFazer", "etapas", "checklist"]), 12)
      .map((v) => textoDoItem(obj(v) ? campo(obj(v)!, ["texto", "etapa"]) : v))
      .filter((s) => {
        const k = chaveDoPasso(s);
        if (!k || vazio(s) || vistas.has(k)) return false;
        vistas.add(k);
        return true;
      });
    partes.push({
      chave, ref: refDela, titulo, descricao: paragrafo(campo(o, ["descricao", "descrição", "o_que_e"]), 1200),
      prioridade: Number.isFinite(prioridade) && prioridade >= 1 && prioridade <= 10 ? Math.round(prioridade) : t.prioridade,
      // prazo de uma parte nunca passa do prazo da tarefa de onde ela saiu
      prazo: prazo && t.prazo && prazo > t.prazo ? t.prazo : prazo,
      dependeDe: [], passos, comoFazer,
    });
  }
  if (partes.length < MIN_PARTES)
    return falha(partes.length ? "A resposta trouxe uma tarefa só: isso não é quebrar. Peça ao Copilot pelo menos duas e cole de novo." : "A resposta não trouxe nenhuma tarefa com título. Peça ao Copilot para seguir o formato do prompt e cole de novo.");

  // dependências: só entre as partes da resposta, sem depender de si mesma e sem fechar ciclo
  const aceitas = new Map<string, string[]>();
  let ciclos = 0;
  for (const p of partes) {
    for (const dito of dependenciasDitas.get(p.chave) ?? []) {
      const alvo = refs.get(dito);
      if (!alvo || alvo === p.chave || !partes.some((x) => x.chave === alvo) || p.dependeDe.includes(alvo)) continue;
      if (alcanca(aceitas, alvo, p.chave)) { ciclos++; continue; }
      p.dependeDe.push(alvo);
      aceitas.set(p.chave, [...(aceitas.get(p.chave) ?? []), alvo]);
    }
  }
  if (ciclos) avisos.push(ciclos === 1 ? "1 dependência ficou de fora porque fecharia um ciclo (uma tarefa esperando por ela mesma)." : `${ciclos} dependências ficaram de fora porque fechariam um ciclo.`);
  if (passosRepetidos) avisos.push(passosRepetidos === 1 ? "1 passo foi atribuído a duas tarefas: fica na primeira." : `${passosRepetidos} passos foram atribuídos a mais de uma tarefa: cada um fica na primeira.`);
  return { ok: true, erro: "", porQue: paragrafo(campo(r, ["por_que", "porque", "logica"]), 600), partes, ficaNaOriginal: linha(campo(r, ["fica_na_original", "original"]), 400), avisos };
}

// ---------- criar ----------

export interface EscolhasDaQuebra {
  /** Chaves das partes que viram tarefa. */
  partes: readonly string[];
  /** A original passa a depender das tarefas novas. */
  originalEspera: boolean;
  /** Os passos atribuídos mudam de tarefa (se não, ficam todos na original). */
  moverPassos: boolean;
}

export interface ResultadoDaQuebra {
  /** As tarefas a criar, já com as dependências entre elas. */
  novas: Tarefa[];
  /** A transformação da original: os passos movidos, a dependência das novas e o registro da quebra. Use dentro de atualizarTarefa. */
  naOriginal: (t: Tarefa) => Tarefa;
  /** Quantos passos mudam de tarefa. */
  movidos: number;
}

export const tituloDaQuebra = (n: number) => `Quebrada em ${n} tarefas menores`;

/**
 * Monta as tarefas novas e o que muda na original. Função pura: quem grava é a tela (cria as novas e, só depois
 * de todas existirem, mexe na original; se uma criação falhar, a original fica como estava).
 */
export function quebraDaTarefa(original: Tarefa, l: LeituraDaQuebra, escolhas: EscolhasDaQuebra, hoje = hojeISO(), agora = agoraISO()): ResultadoDaQuebra {
  const escolhidas = l.partes.filter((p) => escolhas.partes.includes(p.chave));
  const idDe = new Map(escolhidas.map((p) => [p.chave, novoId("t")]));
  /** onde cada passo movido vai parar: o registro e o passo novos, na tarefa nova */
  const destinos: { registroId: string; passoId: string; para: { tarefaId: string; registroId: string; passoId: string } }[] = [];
  const achar = (ref: { registroId: string; passoId: string }): Passo | undefined =>
    original.registros.find((r) => r.id === ref.registroId)?.proximosPassos.find((p) => p.id === ref.passoId && !p.feito);

  const novas = escolhidas.map((p) => {
    const id = idDe.get(p.chave)!;
    const notaId = novoId("r");
    const passos: Passo[] = [];
    if (escolhas.moverPassos)
      for (const ref of p.passos) {
        const antigo = achar(ref);
        if (!antigo) continue;
        const novo = normalizarPasso({ id: novoId("p"), texto: antigo.texto, feito: false, responsavel: antigo.responsavel ?? "", prazo: antigo.prazo ?? null, ...(antigo.tamanhoMin ? { tamanhoMin: antigo.tamanhoMin } : {}) });
        passos.push(novo);
        destinos.push({ ...ref, para: { tarefaId: id, registroId: notaId, passoId: novo.id } });
      }
    const t = normalizarTarefa({
      id, titulo: p.titulo, descricao: p.descricao, categoriaId: original.categoriaId, tags: [...original.tags], prioridade: p.prioridade, prazo: p.prazo, status: "a_fazer",
      dependeDe: p.dependeDe.map((k) => idDe.get(k)).filter((x): x is string => !!x),
      checklist: p.comoFazer.slice(0, MAX_ITENS_NO_CHECKLIST).map((texto) => ({ id: novoId("ck"), texto, feito: false, feitoEm: null })),
    });
    t.registros.push(
      normalizarRegistro({ tipo: "marco", data: hoje, titulo: "Tarefa criada", anotacoes: "", alteracoes: { status: { de: "", para: "a_fazer" } } }),
      normalizarRegistro({
        id: notaId, tipo: "nota", data: hoje, titulo: "Parte de uma tarefa maior",
        anotacoes: `Esta tarefa nasceu da divisão de [${original.titulo.replace(/[[\]]/g, "")}](nexo:tarefa/${original.id}).${passos.length ? `\n\n${passos.length === 1 ? "O passo abaixo veio" : "Os passos abaixo vieram"} de lá.` : ""}`,
        proximosPassos: passos, criadoEm: agora, atualizadoEm: agora,
      }),
    );
    return t;
  });

  const registroDaQuebra: Registro = normalizarRegistro({
    id: novoId("r"), tipo: "nota", data: hoje, titulo: tituloDaQuebra(novas.length),
    anotacoes: [
      l.porQue,
      novas.map((n) => `- [${n.titulo.replace(/[[\]]/g, "")}](nexo:tarefa/${n.id})`).join("\n"),
      l.ficaNaOriginal ? `**O que continua aqui:** ${l.ficaNaOriginal}` : "",
    ].filter(Boolean).join("\n\n"),
    criadoEm: agora, atualizadoEm: agora,
  });

  const naOriginal = (t: Tarefa): Tarefa => {
    let atual = t;
    for (const d of destinos) atual = comPassoMovido(atual, d.registroId, d.passoId, d.para, agora);
    const dependeDe = escolhas.originalEspera ? [...new Set([...(atual.dependeDe ?? []), ...novas.map((n) => n.id)])].slice(0, MAX_DEPENDENCIAS) : atual.dependeDe;
    return { ...atual, ...(dependeDe ? { dependeDe } : {}), registros: [...atual.registros, registroDaQuebra] };
  };
  return { novas, naOriginal, movidos: destinos.length };
}
