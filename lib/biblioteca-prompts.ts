// Biblioteca de prompts (3.29): os prompts do dia a dia guardados no app, com variáveis {{assim}} que a tela pede
// antes de copiar, modelos prontos que seguem as boas práticas, uma conferência que explica o que falta num prompt
// e o "Melhorar com o Copilot" (sem API, como tudo no app: copiar um pedido, colar a resposta).
//
// Tudo aqui é puro (sem tela e sem disco). A tela é app/prompts/page.tsx; o dado é PromptGuardado (lib/tipos.ts),
// gravado em prompts.json.
//
// A resposta do Copilot é entrada não confiável: lerMelhoria() só devolve o texto para a tela mostrar numa prévia,
// nada é gravado sem o usuário confirmar, e o texto continua sendo só texto (nunca vira caminho, id ou código).

import {
  MAX_TEXTO_DO_PROMPT, MAX_VERSOES_DO_PROMPT, type PromptGuardado, agoraISO, formatarData, novoId, normalizarPromptGuardado,
} from "./tipos";

// ---------- variáveis ----------

/** {{nome}}: até 60 caracteres, sem chaves nem quebra de linha dentro. */
const VARIAVEL = /\{\{\s*([^{}\n]{1,60}?)\s*\}\}/g;

const chaveDe = (nome: string) => nome.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** As variáveis preenchidas sozinhas. */
export const VARIAVEIS_AUTOMATICAS: Record<string, { nome: string; valor: (hoje: string) => string }> = {
  hoje: { nome: "hoje", valor: (hoje) => formatarData(hoje) },
  data: { nome: "data", valor: (hoje) => formatarData(hoje) },
};

export interface VariavelDoPrompt {
  /** Como está escrita no texto (a primeira vez). */
  nome: string;
  /** Sem acento e sem maiúscula: "{{Squad}}" e "{{squad}}" são a mesma. */
  chave: string;
  /** Preenchida sozinha ({{hoje}}). */
  automatica: boolean;
}

/** As variáveis do texto, na ordem em que aparecem, sem repetir. */
export function variaveisDoPrompt(texto: string): VariavelDoPrompt[] {
  const out: VariavelDoPrompt[] = [];
  const vistas = new Set<string>();
  for (const m of (texto || "").matchAll(VARIAVEL)) {
    const nome = m[1].trim();
    const chave = chaveDe(nome);
    if (!chave || vistas.has(chave)) continue;
    vistas.add(chave);
    out.push({ nome, chave, automatica: chave in VARIAVEIS_AUTOMATICAS });
  }
  return out;
}

/**
 * O texto com as variáveis trocadas pelos valores (por chave). Variável sem valor fica como está ({{nome}}), para
 * a tela avisar e o Copilot pelo menos ver que ali faltou algo.
 */
export function preencherPrompt(texto: string, valores: Record<string, string>, hoje: string): string {
  return (texto || "").replace(VARIAVEL, (todo, bruto: string) => {
    const chave = chaveDe(bruto);
    const v = valores[chave];
    if (typeof v === "string" && v.trim()) return v.trim();
    const auto = VARIAVEIS_AUTOMATICAS[chave];
    return auto ? auto.valor(hoje) : todo;
  });
}

/** As variáveis que ainda não têm valor (as automáticas nunca faltam). */
export function variaveisFaltando(texto: string, valores: Record<string, string>): VariavelDoPrompt[] {
  return variaveisDoPrompt(texto).filter((v) => !v.automatica && !(valores[v.chave] ?? "").trim());
}

// ---------- conferência (boas práticas) ----------

export type IdDaConferencia = "tarefa" | "contexto" | "formato" | "papel" | "regras" | "incerteza" | "material" | "exemplo";

export interface ItemDaConferencia {
  id: IdDaConferencia;
  ok: boolean;
  /** O que a conferência procura ("Diz o que é para fazer"). */
  titulo: string;
  /** Por que isso melhora a resposta, em uma ou duas frases. */
  porque: string;
  /** Um trecho pronto para acrescentar ao prompt quando falta. */
  trecho: string;
  /** Onde o trecho entra. */
  onde: "inicio" | "fim";
  /** Quanto vale na nota (a soma dá 100). */
  peso: number;
}

export interface ConferenciaDoPrompt {
  itens: ItemDaConferencia[];
  /** 0 a 100. */
  nota: number;
  nivel: "comecando" | "bom" | "muito-bom";
  /** Avisos que não entram na nota (curto demais, passa do limite do Copilot). */
  avisos: string[];
}

const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const PROCURA: Record<IdDaConferencia, RegExp> = {
  tarefa: /\b(escreva|resuma|liste|crie|analise|revise|explique|compare|gere|monte|traduza|classifique|extraia|reescreva|sugira|avalie|identifique|organize|prepare|redija|elabore|transforme|corrija|melhore|responda|calcule|planeje|descreva|proponha|aponte|encontre|desenhe|converta|faca|quero que voce|preciso que voce|me ajude a)\b/,
  contexto: /(\bcontexto\b|\bcenario\b|\bsituacao\b|\bobjetivo\b|\bpublico\b|\bpara quem\b|\bo leitor\b|\bestou\b|\btrabalho (com|em|na|no)\b|\bsou (um|uma|o|a|responsavel)\b|\bnosso\b|\bnossa\b)/,
  formato: /(\bformato\b|\bem topicos\b|\btabela\b|\blista\b|\bjson\b|\bmarkdown\b|\bparagrafo|\bate \d+ (palavras|linhas|itens|frases|topicos|paragrafos)|\bno maximo \d+|\bresponda (em|com)\b|\bestrutura\b|\bsecoes\b|\btitulos?\b|\bbullet|\bpasso a passo\b|\bcodigo\b|\bmermaid\b)/,
  papel: /(\bvoce e (um|uma)\b|\baja como\b|\batue como\b|\bseu papel\b|\bcomo (um|uma) (especialista|analista|engenheir|consultor|revisor|professor|redator|gerente|arquitet))/,
  regras: /(\bnao (use|inclua|cite|mencione|repita|mude|altere|resuma)\b|\bevite\b|\bapenas\b|\bsomente\b|\bo tom\b|\btom (formal|informal|direto|cordial|neutro)\b|\bportugues\b|\blinguagem\b|\bregras?\b|\brestric)/,
  incerteza: /(\bnao invente\b|\bsem inventar\b|\bse (nao souber|faltar|houver duvida|algo nao estiver claro|precisar de mais)\b|\bpergunte\b|\bdiga que nao sabe\b|\bdeixe claro o que (e|for) suposicao\b|\bnao tenho certeza\b)/,
  material: /(```|"""|<\/?[a-z_]+>|^-{3,}\s*$|^#{1,3} |\{\{[^}]+\}\}|\[cole|\bsegue o texto\b|\babaixo\b:?)/m,
  exemplo: /(\bexemplo\b|\bpor exemplo\b|\bex\.:|\bmodelo de resposta\b|\bsiga este formato\b|\bassim:)/,
};

const BASE: Omit<ItemDaConferencia, "ok">[] = [
  {
    id: "tarefa", peso: 20, onde: "fim",
    titulo: "Diz o que é para fazer",
    porque: "Um verbo claro (resuma, liste, compare, revise) é a parte mais importante: sem ele a IA adivinha o que você quer.",
    trecho: "\n\n## Tarefa\n{{o que você quer que ele faça}}",
  },
  {
    id: "contexto", peso: 15, onde: "fim",
    titulo: "Dá o contexto",
    porque: "Quem você é, para quem é a resposta e por que precisa dela. A mesma pergunta tem respostas boas diferentes em situações diferentes.",
    trecho: "\n\n## Contexto\n{{o que está acontecendo, para quem é e para que vai servir}}",
  },
  {
    id: "formato", peso: 15, onde: "fim",
    titulo: "Pede um formato de resposta",
    porque: "Dizer o formato (tópicos, tabela, um parágrafo, até N linhas) poupa você de reescrever a resposta depois.",
    trecho: "\n\n## Formato da resposta\nResponda em tópicos curtos, com um título por parte. No máximo 15 linhas.",
  },
  {
    id: "papel", peso: 10, onde: "inicio",
    titulo: "Dá um papel",
    porque: "\"Aja como especialista em...\" puxa o vocabulário e o nível de detalhe daquela área.",
    trecho: "Aja como {{especialista em quê}} experiente.\n\n",
  },
  {
    id: "regras", peso: 10, onde: "fim",
    titulo: "Põe limites e tom",
    porque: "O que não fazer e o tom esperado (direto, formal, para leigo) evitam a resposta genérica e longa demais.",
    trecho: "\n\n## Regras\n- Responda em português do Brasil, em tom direto.\n- Não use jargão sem explicar.",
  },
  {
    id: "incerteza", peso: 10, onde: "fim",
    titulo: "Diz o que fazer na dúvida",
    porque: "Pedir para perguntar ou avisar quando falta informação reduz a chance de a IA inventar dados com cara de verdade.",
    trecho: "\n- Se faltar informação, pergunte antes de responder. Não invente dados; deixe claro o que for suposição.",
  },
  {
    id: "material", peso: 10, onde: "fim",
    titulo: "Separa o material do pedido",
    porque: "Pôr o texto a analisar entre marcas (\"\"\" ou uma seção própria) deixa claro onde acaba a instrução e começa o conteúdo.",
    trecho: "\n\n## Material\n\"\"\"\n{{cole aqui o texto}}\n\"\"\"",
  },
  {
    id: "exemplo", peso: 10, onde: "fim",
    titulo: "Mostra um exemplo",
    porque: "Um exemplo curto do que você espera vale mais que um parágrafo explicando. Opcional, mas ajuda muito em formatos fixos.",
    trecho: "\n\n## Exemplo do que espero\n{{um exemplo curto da resposta}}",
  },
];

/** Os itens da conferência, para a tela de ajuda explicar sem um prompt na mão. */
export const ITENS_DA_CONFERENCIA = BASE;

/** Confere o prompt contra as boas práticas. É um guia, não uma regra: um prompt curto e certeiro pode não precisar de tudo. */
export function conferirPrompt(texto: string, limiteDoCopilot = 0): ConferenciaDoPrompt {
  const t = sem(texto || "");
  const itens = BASE.map((b) => ({ ...b, ok: PROCURA[b.id].test(t) }));
  const nota = itens.reduce((s, i) => s + (i.ok ? i.peso : 0), 0);
  const avisos: string[] = [];
  const tamanho = (texto || "").trim().length;
  if (tamanho > 0 && tamanho < 60) avisos.push("Curto demais: com poucas palavras, a IA preenche o resto com o que ela acha. Diga mais sobre o que você quer.");
  if (limiteDoCopilot > 0 && tamanho > limiteDoCopilot) avisos.push(`Passa do limite do seu Copilot (${limiteDoCopilot.toLocaleString("pt-BR")} caracteres): o app copia em partes.`);
  return { itens, nota, nivel: nota >= 75 ? "muito-bom" : nota >= 40 ? "bom" : "comecando", avisos };
}

/** O texto com o trecho do item acrescentado (no começo ou no fim). */
export function comTrecho(texto: string, item: Pick<ItemDaConferencia, "trecho" | "onde">): string {
  const t = (texto || "").replace(/\s+$/, "");
  if (item.onde === "inicio") return item.trecho + (texto || "").replace(/^\s+/, "");
  return t ? t + item.trecho : item.trecho.replace(/^\n+/, "");
}

export const NOME_DO_NIVEL: Record<ConferenciaDoPrompt["nivel"], string> = { comecando: "Começando", bom: "Bom", "muito-bom": "Muito bom" };

// ---------- melhorar com o Copilot ----------

/**
 * O pedido para o Copilot melhorar um prompt. Pede o prompt novo num bloco de código (que o Copilot mostra com um
 * botão de copiar) e, fora dele, o que mudou e as perguntas, para o usuário entender e aprender com a mudança.
 */
export function promptMelhorar(texto: string, objetivo = ""): string {
  const vars = variaveisDoPrompt(texto).filter((v) => !v.automatica).map((v) => `{{${v.nome}}}`);
  return [
    "Você é especialista em escrever prompts para assistentes de IA.",
    "",
    "## Tarefa",
    "Melhore o prompt abaixo seguindo as boas práticas: papel claro, contexto, tarefa com verbo direto, formato de resposta, limites e tom, o que fazer quando faltar informação e o material separado das instruções.",
    objetivo.trim() ? `O objetivo de quem usa o prompt: ${objetivo.trim()}` : "",
    "",
    "## Regras",
    "- Mantenha a intenção original. Não acrescente assunto novo nem invente fatos.",
    vars.length
      ? `- Mantenha exatamente estas variáveis, com as chaves duplas: ${vars.join(", ")}. Elas são preenchidas depois.`
      : "- Onde o prompt precisar de um dado que muda a cada uso, use uma variável entre chaves duplas, como {{nome do squad}}.",
    "- Escreva o prompt em português do Brasil, em seções curtas com títulos.",
    "- Se algo importante não estiver claro, faça as perguntas no fim, sem travar a resposta.",
    "",
    "## Formato da resposta",
    "Responda exatamente nestas três partes, nesta ordem:",
    "## PROMPT MELHORADO",
    "(o prompt inteiro, dentro de um bloco de código ```text)",
    "## O QUE MUDOU",
    "(de 3 a 6 tópicos curtos, cada um dizendo o que mudou e por que ajuda)",
    "## PERGUNTAS",
    "(o que você precisaria saber para deixar o prompt ainda melhor; escreva Nenhuma se não houver)",
    "",
    "## Prompt para melhorar",
    '"""',
    texto.trim(),
    '"""',
  ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
}

export interface MelhoriaLida {
  /** O prompt melhorado (null = não achei). */
  texto: string | null;
  mudancas: string[];
  perguntas: string[];
  /** Variáveis do prompt original que sumiram do melhorado. */
  variaveisPerdidas: string[];
}

const TITULOS = {
  prompt: /^\s*(?:#{1,6}\s*)?(?:\*\*)?\s*(?:\d+[.)]\s*)?prompt\s+melhorado\s*(?:\*\*)?\s*:?\s*(?:\*\*)?\s*$/i,
  mudou: /^\s*(?:#{1,6}\s*)?(?:\*\*)?\s*(?:\d+[.)]\s*)?o\s+que\s+mudou\s*(?:\*\*)?\s*:?\s*(?:\*\*)?\s*$/i,
  perguntas: /^\s*(?:#{1,6}\s*)?(?:\*\*)?\s*(?:\d+[.)]\s*)?perguntas\s*(?:\*\*)?\s*:?\s*(?:\*\*)?\s*$/i,
};

const itensDeLista = (linhas: string[]) =>
  linhas
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").replace(/\*\*/g, "").trim())
    .filter((l) => l && !/^(nenhuma?|nada)\.?$/i.test(l));

/**
 * Lê a resposta colada. Aceita a resposta inteira (com ou sem a marcação, que se perde ao copiar a tela do
 * Copilot) ou só o prompt (copiado pelo botão do bloco de código).
 */
export function lerMelhoria(resposta: string, original = ""): MelhoriaLida {
  const bruto = (resposta || "").replace(/\r\n?/g, "\n").trim();
  const linhas = bruto.split("\n");
  const ondeEsta = (re: RegExp) => linhas.findIndex((l) => re.test(l));
  const iP = ondeEsta(TITULOS.prompt);
  const iM = ondeEsta(TITULOS.mudou);
  const iQ = ondeEsta(TITULOS.perguntas);
  const ate = (de: number) => {
    const fins = [iP, iM, iQ].filter((x) => x > de);
    return fins.length ? Math.min(...fins) : linhas.length;
  };

  let texto: string | null = null;
  // 1) um bloco de código (de preferência o que vem depois de PROMPT MELHORADO)
  const cercas = [...bruto.matchAll(/(^|\n)(```|~~~)[^\n]*\n([\s\S]*?)\n\2[ \t]*(?=\n|$)/g)];
  const depoisDoTitulo = iP >= 0 ? linhas.slice(0, iP + 1).join("\n").length : 0;
  const cerca = cercas.find((m) => (m.index ?? 0) >= depoisDoTitulo - 1) ?? cercas[0];
  if (cerca) texto = cerca[3];
  // 2) sem bloco: o que está entre PROMPT MELHORADO e o título seguinte
  else if (iP >= 0) texto = linhas.slice(iP + 1, ate(iP)).join("\n");
  // 3) sem nenhum título: a resposta inteira é o prompt
  else if (iM < 0 && iQ < 0) texto = bruto;
  // 4) só tem O QUE MUDOU/PERGUNTAS: o prompt é o que vem antes
  else texto = linhas.slice(0, Math.min(...[iM, iQ].filter((x) => x >= 0))).join("\n");

  texto = (texto ?? "").replace(/^\s*\n|\n\s*$/g, "").trim();
  if (texto.startsWith('"""') && texto.endsWith('"""') && texto.length > 6) texto = texto.slice(3, -3).trim();
  texto = texto ? texto.slice(0, MAX_TEXTO_DO_PROMPT) : null;

  const mudancas = iM >= 0 ? itensDeLista(linhas.slice(iM + 1, ate(iM))) : [];
  const perguntas = iQ >= 0 ? itensDeLista(linhas.slice(iQ + 1, ate(iQ))) : [];
  const novas = new Set(variaveisDoPrompt(texto ?? "").map((v) => v.chave));
  const variaveisPerdidas = variaveisDoPrompt(original).filter((v) => !v.automatica && !novas.has(v.chave)).map((v) => v.nome);
  return { texto, mudancas: mudancas.slice(0, 20), perguntas: perguntas.slice(0, 20), variaveisPerdidas };
}

/** O prompt com o texto novo, guardando o de antes em "Versões anteriores" (as mais novas primeiro, até 10). */
export function comTextoNovo(p: PromptGuardado, texto: string, motivo: string, agora = agoraISO()): PromptGuardado {
  if (texto === p.texto) return p;
  const anteriores = p.texto.trim() ? [{ texto: p.texto, em: agora, motivo }, ...(p.anteriores ?? [])].slice(0, MAX_VERSOES_DO_PROMPT) : p.anteriores ?? [];
  return { ...p, texto, anteriores, atualizadoEm: agora };
}

/** Marca um uso (copiou). */
export const comUso = (p: PromptGuardado, agora = agoraISO()): PromptGuardado => ({ ...p, usos: (p.usos ?? 0) + 1, usadoEm: agora });

/** A ordem da lista: fixados, depois os mais usados recentemente, depois o nome. */
export function ordenarPrompts(lista: PromptGuardado[]): PromptGuardado[] {
  return [...lista].sort(
    (a, b) =>
      Number(!!b.fixado) - Number(!!a.fixado) ||
      (b.usadoEm ?? "").localeCompare(a.usadoEm ?? "") ||
      (b.atualizadoEm ?? "").localeCompare(a.atualizadoEm ?? "") ||
      a.titulo.localeCompare(b.titulo, "pt-BR"),
  );
}

/** Busca por título, para que serve, tags e texto, sem acento, com todas as palavras. */
export function filtrarPrompts(lista: PromptGuardado[], busca: string): PromptGuardado[] {
  const palavras = sem(busca).split(/\s+/).filter(Boolean);
  if (!palavras.length) return lista;
  return lista.filter((p) => {
    const alvo = sem([p.titulo, p.quando, p.tags.join(" "), p.texto].join(" "));
    return palavras.every((w) => alvo.includes(w));
  });
}

// ---------- modelos prontos ----------

export interface ModeloDePrompt {
  id: string;
  nome: string;
  quando: string;
  grupo: "Escrever" | "Reuniões" | "Analisar e decidir" | "Segurança" | "Aprender" | "Diagramas";
  tags: string[];
  texto: string;
}

/** Os modelos que vêm com o app. Genéricos de propósito; cada um mostra as boas práticas na prática. */
export const MODELOS_DE_PROMPT: ModeloDePrompt[] = [
  {
    id: "mp-resumir", grupo: "Escrever", nome: "Resumir um texto longo", quando: "E-mail comprido, documento, conversa: o essencial em poucas linhas.", tags: ["resumo"],
    texto: `Aja como um analista que resume para quem tem pouco tempo.

## Tarefa
Resuma o material abaixo para {{para quem é o resumo}}.

## Formato da resposta
- Uma frase com a ideia principal.
- Até 5 tópicos com o que importa (decisões, números, datas, responsáveis).
- Uma linha "O que fazer agora", se houver alguma ação.

## Regras
- Português do Brasil, tom direto.
- Não acrescente nada que não esteja no material. Se algo estiver ambíguo, diga que está ambíguo.

## Material
"""
{{cole aqui o texto}}
"""`,
  },
  {
    id: "mp-email", grupo: "Escrever", nome: "E-mail claro e cordial", quando: "Pedir algo, cobrar um retorno ou dar uma notícia, sem rodeio e sem grosseria.", tags: ["e-mail", "comunicação"],
    texto: `Você é um redator que escreve e-mails de trabalho claros e cordiais.

## Contexto
Vou mandar um e-mail para {{para quem}}. O objetivo é {{o que eu preciso que a pessoa faça ou saiba}}.
O que já aconteceu até aqui: {{histórico em uma ou duas frases}}

## Tarefa
Escreva o e-mail.

## Formato da resposta
- Assunto (até 8 palavras).
- Corpo com no máximo 3 parágrafos curtos: o motivo, o pedido com prazo ({{prazo}}) e o agradecimento.

## Regras
- Tom {{tom: cordial, firme, formal}}. Sem frases feitas e sem pedir desculpas à toa.
- Não invente datas, números ou nomes que eu não dei.`,
  },
  {
    id: "mp-revisar-texto", grupo: "Escrever", nome: "Revisar meu texto", quando: "Deixar um texto mais claro e direto, sem mudar o que ele diz.", tags: ["revisão"],
    texto: `Aja como um revisor de textos de trabalho.

## Tarefa
Revise o texto abaixo para ficar mais claro, curto e direto, mantendo o sentido e o meu jeito de escrever.

## Formato da resposta
1. O texto revisado.
2. Uma lista curta com as mudanças mais importantes e o porquê de cada uma.

## Regras
- Não acrescente informação nova.
- Mantenha os termos técnicos como estão.
- Português do Brasil.

## Texto
"""
{{cole aqui o texto}}
"""`,
  },
  {
    id: "mp-ata", grupo: "Reuniões", nome: "Ata a partir das anotações", quando: "Transformar anotações soltas de uma reunião numa ata para mandar ao grupo.", tags: ["reunião", "ata"],
    texto: `Aja como secretário de reuniões de uma equipe técnica.

## Contexto
Reunião sobre {{assunto}}, em {{hoje}}, com {{participantes}}.

## Tarefa
Organize as anotações abaixo numa ata.

## Formato da resposta
## Resumo
(3 a 5 linhas)
## Decisões
- ...
## Próximos passos
- ação (responsável: Nome, prazo: data)
## Pendências e riscos
- ...

## Regras
- Use só o que está nas anotações. Se um responsável ou prazo não aparecer, escreva "a definir".
- Escreva "Nenhum" na seção que ficar vazia.

## Anotações
"""
{{cole aqui as anotações}}
"""`,
  },
  {
    id: "mp-pauta", grupo: "Reuniões", nome: "Preparar uma reunião", quando: "Antes de uma conversa importante: pauta, perguntas e o que levar.", tags: ["reunião", "pauta"],
    texto: `Aja como um facilitador de reuniões objetivo.

## Contexto
Vou conversar com {{com quem}} sobre {{assunto}}. Quero sair da reunião com {{o resultado que eu quero}}.
O que sei até agora: {{situação atual}}

## Tarefa
Monte a preparação da reunião.

## Formato da resposta
- Pauta em até 5 itens, com o tempo de cada um (total de {{duração}} minutos).
- As 5 perguntas mais importantes a fazer.
- Possíveis objeções e como responder a cada uma.
- O que eu preciso levar pronto.

## Regras
- Seja prático. Se faltar informação para algum item, diga o que perguntar antes.`,
  },
  {
    id: "mp-comparar", grupo: "Analisar e decidir", nome: "Comparar opções e recomendar", quando: "Escolher entre ferramentas, caminhos ou propostas com critérios claros.", tags: ["decisão"],
    texto: `Aja como um consultor que ajuda a tomar decisões com critérios claros.

## Contexto
Preciso decidir entre: {{opções}}.
O que mais importa para nós: {{critérios: custo, prazo, esforço, risco...}}
Restrições: {{o que não pode acontecer}}

## Tarefa
Compare as opções e recomende uma.

## Formato da resposta
1. Uma tabela com as opções nas linhas e os critérios nas colunas (nota de 1 a 5 e uma frase de justificativa).
2. A recomendação em um parágrafo, com o principal risco dela.
3. O que eu deveria confirmar antes de decidir.

## Regras
- Deixe claro o que é fato e o que é suposição.
- Se faltar informação para comparar um critério, diga em vez de chutar.`,
  },
  {
    id: "mp-plano", grupo: "Analisar e decidir", nome: "Plano de ação com prazos", quando: "Sair de um objetivo para passos concretos, com responsáveis e datas.", tags: ["planejamento"],
    texto: `Aja como um gerente de projetos pragmático.

## Contexto
Objetivo: {{o que precisa estar pronto}}
Prazo final: {{data}}
Pessoas envolvidas: {{quem}}
O que já existe: {{ponto de partida}}

## Tarefa
Monte um plano de ação.

## Formato da resposta
Uma tabela com: etapa, o que entregar, responsável, prazo e dependência. Depois, os 3 maiores riscos do plano e como reduzir cada um.

## Regras
- Etapas pequenas (cada uma cabe em até uma semana).
- Datas realistas a partir de {{hoje}}. Se o prazo final não for possível, diga.`,
  },
  {
    id: "mp-perguntas", grupo: "Analisar e decidir", nome: "Entender um pedido antes de começar", quando: "Recebeu uma demanda vaga: descubra o que perguntar antes de trabalhar.", tags: ["requisitos"],
    texto: `Aja como um analista experiente em levantar requisitos.

## Contexto
Recebi este pedido de {{quem pediu}}:
"""
{{cole aqui o pedido}}
"""

## Tarefa
Liste o que eu preciso perguntar antes de começar, para não fazer a coisa errada.

## Formato da resposta
- Até 8 perguntas, das mais importantes para as menos, cada uma com uma linha dizendo por que ela importa.
- Uma linha com o que você entendeu do pedido, para eu confirmar com quem pediu.

## Regras
- Perguntas objetivas, que se respondem em uma frase.`,
  },
  {
    id: "mp-revisao-codigo", grupo: "Segurança", nome: "Revisar código procurando falhas de segurança", quando: "Um trecho de código para olhar com olhos de AppSec antes de ir para produção.", tags: ["appsec", "código"],
    texto: `Aja como especialista em segurança de aplicações (AppSec) revisando código.

## Contexto
Linguagem e framework: {{linguagem}}
O que o trecho faz: {{o que o código faz}}
Ele recebe dados de: {{de onde vêm os dados: usuário, outra API, arquivo...}}

## Tarefa
Revise o código abaixo procurando falhas de segurança (por exemplo: injeção, controle de acesso, exposição de dados, validação de entrada, segredos no código, criptografia fraca).

## Formato da resposta
Para cada achado:
- Título e gravidade (crítica, alta, média, baixa)
- Onde está (linha ou trecho)
- Por que é um problema e como poderia ser explorado, em linguagem simples
- Como corrigir, com o trecho corrigido
No fim, o que está bem feito no código.

## Regras
- Só aponte o que dá para ver no código. Se depender de configuração que não está aqui, diga "depende de...".
- Não invente vulnerabilidades para preencher a lista: se não houver achados, diga.

## Código
\`\`\`
{{cole aqui o código}}
\`\`\``,
  },
  {
    id: "mp-vulnerabilidade", grupo: "Segurança", nome: "Explicar uma vulnerabilidade para o squad", quando: "Traduzir um achado de scanner em risco, impacto e correção que o time entenda.", tags: ["vulnerabilidade", "appsec"],
    texto: `Aja como especialista em gestão de vulnerabilidades que conversa bem com times de desenvolvimento.

## Contexto
Achado: {{nome ou identificador do achado}}
Onde: {{aplicação, componente ou biblioteca}}
O que o scanner disse:
"""
{{cole aqui o detalhe do achado}}
"""

## Tarefa
Explique o achado para o squad e proponha a correção.

## Formato da resposta
## O que é (2 a 3 frases, sem jargão)
## Risco real neste caso (o que alguém conseguiria fazer)
## Como corrigir (passos, com versão ou trecho de código quando couber)
## Como confirmar que foi corrigido
## Se não der para corrigir agora (mitigação temporária)

## Regras
- Se o risco depender de algo que não sei (exposição na internet, dado sensível), diga do que depende.
- Não invente número de versão: se não tiver certeza, diga para conferir no aviso oficial.`,
  },
  {
    id: "mp-ameacas", grupo: "Segurança", nome: "Modelagem de ameaças (STRIDE)", quando: "Antes de uma funcionalidade nova: o que pode dar errado e como se proteger.", tags: ["appsec", "ameaças"],
    texto: `Aja como especialista em modelagem de ameaças.

## Contexto
Sistema ou funcionalidade: {{o que é}}
Como funciona: {{componentes, quem acessa, por onde os dados passam}}
Dados sensíveis envolvidos: {{quais}}

## Tarefa
Faça a modelagem de ameaças usando STRIDE (falsificação de identidade, adulteração, repúdio, divulgação de informação, negação de serviço, elevação de privilégio).

## Formato da resposta
Uma tabela com: categoria STRIDE, ameaça, onde acontece, probabilidade e impacto (alto, médio, baixo) e a proteção recomendada.
Depois, as 3 proteções que eu deveria fazer primeiro.

## Regras
- Se a descrição não der para avaliar uma categoria, diga o que precisaria saber.`,
  },
  {
    id: "mp-excecao", grupo: "Segurança", nome: "Analisar um pedido de exceção", quando: "Um time pediu para conviver com um risco por um tempo: avaliar com critério.", tags: ["risco", "exceção"],
    texto: `Aja como analista de risco de segurança da informação.

## Contexto
O time {{nome do time}} pediu exceção para: {{o que não vai ser corrigido no prazo}}
Justificativa do time:
"""
{{cole aqui a justificativa}}
"""
Prazo pedido: {{até quando}}

## Tarefa
Avalie o pedido de exceção.

## Formato da resposta
- Risco de aceitar (o que pode acontecer e com que gravidade).
- Pontos fortes e fracos da justificativa.
- Controles compensatórios que eu deveria exigir enquanto a exceção valer.
- Recomendação: aceitar, aceitar com condições ou recusar, com o porquê em 2 frases.
- Uma mensagem curta e cordial para responder ao time.

## Regras
- Não decida por mim: deixe claras as premissas da recomendação.`,
  },
  {
    id: "mp-explicar", grupo: "Aprender", nome: "Explicar um assunto do zero", quando: "Aprender algo novo de verdade, do básico ao detalhe, com exemplos.", tags: ["aprender"],
    texto: `Aja como um professor paciente que explica assuntos técnicos para quem está começando.

## Contexto
Quero entender {{assunto}}. O que eu já sei: {{o que você já sabe sobre isso}}.
Vou usar isso para {{para que você quer aprender}}.

## Tarefa
Explique o assunto de forma didática, do básico até o ponto em que eu consiga aplicar.

## Formato da resposta
1. A ideia em uma frase, com uma analogia do dia a dia.
2. Os conceitos principais, um de cada vez, cada um com um exemplo.
3. Um exemplo completo e prático.
4. Erros comuns de quem está começando.
5. Três perguntas para eu testar se entendi (com as respostas no fim).

## Regras
- Explique todo termo técnico na primeira vez que ele aparecer.
- Se o assunto tiver mais de um jeito de ser visto, diga.`,
  },
  {
    id: "mp-mermaid", grupo: "Diagramas", nome: "Diagrama de um processo (Mermaid)", quando: "Descrever um processo em texto e receber o código de um diagrama para colar numa página.", tags: ["diagrama", "mermaid"],
    texto: `Aja como especialista em documentar processos com diagramas.

## Tarefa
Transforme a descrição abaixo num diagrama Mermaid do tipo {{tipo: flowchart TD, sequenceDiagram, stateDiagram-v2, gantt}}.

## Formato da resposta
Só o código, dentro de um bloco \`\`\`mermaid, sem explicação antes ou depois.

## Regras
- Rótulos curtos, em português, sem aspas dentro dos colchetes.
- Use ids simples (A, B, C) e o texto entre colchetes: A[Pedido chega].
- Decisões com losango: B{Está completo?} e as saídas com rótulo: B -->|Sim| C.
- Se a descrição tiver uma etapa ambígua, escolha o caminho mais simples e não invente etapas.

## Descrição do processo
"""
{{descreva o processo, passo a passo}}
"""`,
  },
];

/** Um prompt novo, a partir de um modelo (ou em branco). */
export function promptDoModelo(m?: ModeloDePrompt | null, agora = agoraISO()): PromptGuardado {
  return normalizarPromptGuardado({
    id: novoId("pr"),
    titulo: m?.nome ?? "",
    quando: m?.quando ?? "",
    texto: m?.texto ?? "",
    tags: m?.tags ?? [],
    modeloId: m?.id ?? null,
    criadoEm: agora,
    atualizadoEm: agora,
  });
}
