import { checklistEmLinha } from "./checklist";
import { meusNomes } from "./lembretes";
import {
  type Categoria, type Pagina, type Registro, type Status, type Tarefa, formatarData, nomeStatus, ordenarRegistros, passosAbertos, semAcento, tipoInfo,
} from "./tipos";

// Todos os prompts que o Nexo monta para colar no Copilot.
// O formato de resposta é fixo para o app conseguir separar as partes sozinho.

/** O Copilot não enxerga os anexos: no prompt, a imagem colada vira só uma menção ("[imagem anexada: nome]"). */
export const semImagens = (md: string) => (md || "").replace(/!\[([^\]]*)\]\(arquivos\/[^)\s]+\)/g, (_t, alt: string) => `[imagem anexada${alt ? `: ${alt}` : ""}]`);

const SECOES = {
  resumo: "RESUMO",
  decisoes: "DECISÕES",
  passos: "PRÓXIMOS PASSOS",
  impedimentos: "IMPEDIMENTOS",
  participantes: "PARTICIPANTES",
  concluidos: "PASSOS CONCLUÍDOS",
} as const;

/** Frase que diz ao Copilot quem é "eu", para ele não tratar o usuário como outra pessoa. Vazia se o nome não foi informado. */
export function quemSouEu() {
  const nomes = meusNomes();
  return nomes.length ? `Eu sou ${nomes[0]}${nomes.length > 1 ? ` (também apareço como ${nomes.slice(1).join(", ")})` : ""}. Quando as anotações falarem de mim, trate como "Eu".\n` : "";
}

const REGRAS = `Regras:
- Responda em português do Brasil, de forma objetiva.
- Use SOMENTE as informações fornecidas. Não invente nomes, datas ou fatos.
- Se uma seção não tiver conteúdo, escreva apenas "Nenhum".
- Mantenha exatamente os títulos das seções, cada um sozinho numa linha começando com "## ".`;

export function cabecalhoTarefa(t: Tarefa, cat?: Categoria) {
  const L = [
    `Tarefa: ${t.titulo}`,
    `Categoria: ${cat?.nome || "Sem categoria"}`,
    `Status atual: ${nomeStatus(t.status)} | Prioridade: ${t.prioridade}/10${t.prazo ? ` | Prazo: ${formatarData(t.prazo)}` : ""}`,
  ];
  if (t.descricao) L.push(`Descrição: ${t.descricao}`);
  // checklist próprio da tarefa (3.17): o que ela precisa para ficar pronta, com o que já foi feito
  if (t.checklist?.length) L.push(`Checklist da tarefa: ${checklistEmLinha(t)}`);
  return L.join("\n");
}

export function linhaRegistro(r: Registro, detalhado: boolean) {
  const tipo = tipoInfo(r.tipo).nome;
  const L = [`[${formatarData(r.data)}] ${tipo}${r.titulo ? `: ${r.titulo}` : ""}`];
  if (r.participantes.length) L.push(`  Participantes: ${r.participantes.join(", ")}`);
  const corpo = r.resumoIA || (detalhado ? semImagens(r.anotacoes) : semImagens(r.anotacoes).slice(0, 600));
  if (corpo) L.push(`  ${corpo.replace(/\n/g, "\n  ")}`);
  if (r.decisoes && r.decisoes !== "Nenhum") L.push(`  Decisões: ${r.decisoes.replace(/\n/g, " ")}`);
  if (r.impedimentos && r.impedimentos !== "Nenhum") L.push(`  Impedimentos: ${r.impedimentos.replace(/\n/g, " ")}`);
  if (r.proximosPassos.length)
    L.push(`  Passos: ${r.proximosPassos.map((p) => `${p.feito ? "[feito]" : "[aberto]"} ${p.texto}`).join("; ")}`);
  // com o nome do status ("Em andamento"), não o código; na criação não há "de"
  if (r.alteracoes?.status) {
    const { de, para } = r.alteracoes.status;
    L.push(`  Status: ${de ? `${nomeStatus(de as Status)} -> ` : ""}${nomeStatus(para as Status)}`);
  }
  return L.join("\n");
}

function historico(t: Tarefa, limite = 8, excluirId?: string) {
  const regs = ordenarRegistros(t.registros).filter((r) => r.id !== excluirId);
  const ult = regs.slice(-limite);
  if (!ult.length) return "Sem registros anteriores.";
  const pre = regs.length > ult.length ? `(${regs.length - ult.length} registros mais antigos omitidos)\n` : "";
  return pre + ult.map((r) => linhaRegistro(r, false)).join("\n");
}

function listaAbertos(t: Tarefa, excluirId?: string) {
  const ab = passosAbertos(t).filter((x) => x.registro.id !== excluirId);
  return ab.length ? ab.map((x) => `- ${x.passo.texto}`).join("\n") : "Nenhum";
}

// 1) Prompt para organizar as anotações de um registro (reunião, atividade...)
/**
 * Uma tarefa em texto, para o campo "Tarefa do Nexo" de um prompt da biblioteca (3.30): o cabeçalho, os passos
 * em aberto e os registros. "resumo" leva os 8 últimos registros, encurtados; "completo" leva a linha do tempo
 * inteira, com as anotações inteiras.
 */
export function textoDaTarefaParaPrompt(t: Tarefa, cat: Categoria | undefined, detalhe: "resumo" | "completo" = "resumo") {
  const regs = ordenarRegistros(t.registros);
  const linha = detalhe === "completo" ? (regs.length ? regs.map((r) => linhaRegistro(r, true)).join("\n") : "Sem registros.") : historico(t, 8);
  return [cabecalhoTarefa(t, cat), "", "Passos em aberto:", listaAbertos(t), "", detalhe === "completo" ? "Linha do tempo:" : "Últimos registros:", linha].join("\n");
}

/** Uma página em texto, para o campo "Página do Nexo" de um prompt da biblioteca (3.30). */
export function textoDaPaginaParaPrompt(p: Pagina) {
  const texto = semImagens(p.texto || "").trim();
  return `# ${p.titulo}\n\n${texto || "(página em branco)"}`;
}

export function promptRegistro(t: Tarefa, cat: Categoria | undefined, r: Registro) {
  const tipo = tipoInfo(r.tipo).nome.toLowerCase();
  return `Você é meu assistente de organização de trabalho. Vou te passar o contexto de uma tarefa e minhas anotações brutas de um(a) ${tipo}. Organize as anotações no formato pedido.
${quemSouEu()}
=== CONTEXTO DA TAREFA ===
${cabecalhoTarefa(t, cat)}

=== HISTÓRICO RECENTE ===
${historico(t, 6, r.id)}

=== PASSOS QUE ESTAVAM EM ABERTO ===
${listaAbertos(t, r.id)}

=== ${tipo.toUpperCase()} DE ${formatarData(r.data)}${r.titulo ? ` (${r.titulo})` : ""} ===
Participantes informados: ${r.participantes.join(", ") || "não informados"}
Anotações brutas:
${semImagens(r.anotacoes) || "(sem anotações)"}

=== FORMATO DA RESPOSTA ===
## ${SECOES.resumo}
(3 a 6 linhas explicando o que aconteceu e qual foi o avanço)

## ${SECOES.decisoes}
- (uma decisão por linha)

## ${SECOES.passos}
- (uma ação por linha; se houver responsável, termine com "(responsável: Nome)"; quando o responsável for eu, escreva "(responsável: Eu)")

## ${SECOES.impedimentos}
- (bloqueios, riscos ou dependências)

## ${SECOES.participantes}
- (nomes citados nas anotações, um por linha)

## ${SECOES.concluidos}
- (copie EXATAMENTE o texto dos "passos que estavam em aberto" que as anotações indicam como resolvidos)

${REGRAS}`;
}

// 2) Panorama da tarefa inteira: mora em lib/panorama.ts (3.26), junto do leitor da resposta.

// 3) Preparar a próxima reunião
export function promptPrepararReuniao(t: Tarefa, cat?: Categoria) {
  return `Vou ter uma reunião sobre a tarefa abaixo. Com base no histórico, prepare uma pauta.

=== TAREFA ===
${cabecalhoTarefa(t, cat)}

=== HISTÓRICO ===
${historico(t, 10)}

=== PASSOS EM ABERTO ===
${listaAbertos(t)}

=== FORMATO DA RESPOSTA ===
## OBJETIVO DA REUNIÃO
## PAUTA
- (tópicos em ordem)
## PERGUNTAS QUE EU PRECISO FAZER
- (perguntas para destravar pendências)
## O QUE COBRAR
- (itens em aberto e de quem)

${REGRAS}`;
}

// 4) Relatório de um período, cruzando várias tarefas
export function promptRelatorio(
  tarefas: Tarefa[], categorias: Categoria[], inicio: string, fim: string, foco: string,
) {
  const blocos: string[] = [];
  for (const t of tarefas) {
    const regs = ordenarRegistros(t.registros).filter((r) => r.data >= inicio && r.data <= fim);
    if (!regs.length) continue;
    const cat = categorias.find((c) => c.id === t.categoriaId);
    blocos.push(
      `### ${t.titulo} (${cat?.nome || "Sem categoria"} | ${nomeStatus(t.status)})\n` +
        regs.map((r) => linhaRegistro(r, false)).join("\n"),
    );
  }
  return `Monte um relatório das minhas atividades de ${formatarData(inicio)} a ${formatarData(fim)}${foco ? ` com foco em: ${foco}` : ""}.

=== REGISTROS DO PERÍODO, POR TAREFA ===
${blocos.join("\n\n") || "Nenhum registro no período."}

=== FORMATO DA RESPOSTA ===
## VISÃO GERAL
(um parágrafo)

## ENTREGAS E AVANÇOS
- (por tarefa)

## REUNIÕES E ALINHAMENTOS
- (data, com quem, resultado)

## PENDÊNCIAS E IMPEDIMENTOS
- (o que segue aberto)

## PRÓXIMO PERÍODO
- (prioridades sugeridas)

${REGRAS}`;
}

// 5) Panorama de uma categoria inteira
export function promptCategoria(cat: Categoria, tarefas: Tarefa[]) {
  const blocos = tarefas.map((t) => {
    const ult = ordenarRegistros(t.registros).slice(-3);
    return `### ${t.titulo} (${nomeStatus(t.status)}, prioridade ${t.prioridade}${t.prazo ? `, prazo ${formatarData(t.prazo)}` : ""})\n${ult.map((r) => linhaRegistro(r, false)).join("\n") || "Sem registros."}`;
  });
  return `Abaixo estão todas as tarefas que surgiram do assunto "${cat.nome}"${cat.descricao ? ` (${cat.descricao})` : ""}. Faça um panorama do assunto como um todo.

${blocos.join("\n\n")}

=== FORMATO DA RESPOSTA ===
## PANORAMA DO ASSUNTO
## O QUE JÁ FOI ENTREGUE
-
## O QUE ESTÁ EM ANDAMENTO
-
## PONTOS DE ATENÇÃO
-
## PADRÕES QUE SE REPETEM
- (problemas ou pedidos recorrentes entre as tarefas)

${REGRAS}`;
}

/**
 * Transcrição de uma reunião (Teams, VTT, SRT...) para o Copilot organizar no mesmo formato do registro.
 * Transcrição longa vai em partes: cada parte pede só o que está nela, e o app junta as respostas.
 */
export function promptTranscricao(
  t: Tarefa, cat: Categoria | undefined, transcricao: string,
  opcoes: { titulo?: string; participantes?: string[]; numero?: number; total?: number } = {},
) {
  const numero = opcoes.numero ?? 1;
  const total = opcoes.total ?? 1;
  const partes = total > 1 ? ` (parte ${numero} de ${total})` : "";
  return `Você é meu assistente de organização de trabalho. Abaixo está a transcrição${partes} de uma reunião sobre uma tarefa minha. Organize o que foi falado no formato pedido.
${quemSouEu()}
=== CONTEXTO DA TAREFA ===
${cabecalhoTarefa(t, cat)}

=== PASSOS QUE ESTAVAM EM ABERTO ===
${listaAbertos(t)}

=== REUNIÃO${opcoes.titulo?.trim() ? `: ${opcoes.titulo.trim()}` : ""} ===
Participantes informados: ${opcoes.participantes?.filter(Boolean).join(", ") || "não informados"}
${total > 1 ? `Esta é a parte ${numero} de ${total} da transcrição. Organize só o que está nesta parte.\n` : ""}
Transcrição:
${transcricao.trim()}

=== FORMATO DA RESPOSTA ===
## ${SECOES.resumo}
(o que foi discutido, em tópicos curtos; não deixe de fora nenhum assunto que tenha sido tratado)

## ${SECOES.decisoes}
- (uma decisão por linha, só o que foi decidido de fato)

## ${SECOES.passos}
- (uma ação por linha; se alguém assumiu, termine com "(responsável: Nome)"; quando for eu, "(responsável: Eu)")

## ${SECOES.impedimentos}
- (bloqueios, riscos ou dependências citados)

## ${SECOES.participantes}
- (quem falou ou foi citado como presente, um por linha)

## ${SECOES.concluidos}
- (copie EXATAMENTE o texto dos "passos que estavam em aberto" que a conversa indica como resolvidos)

${REGRAS}`;
}

// ---------- leitura da resposta colada ----------

export interface RespostaInterpretada {
  resumo: string;
  decisoes: string;
  passos: { texto: string; responsavel: string }[];
  impedimentos: string;
  participantes: string[];
  concluidos: string[];
  reconheceu: boolean;
}

const MAPA: Record<string, keyof typeof SECOES> = {
  resumo: "resumo",
  decisoes: "decisoes",
  "proximos passos": "passos",
  impedimentos: "impedimentos",
  "impedimentos e riscos": "impedimentos",
  participantes: "participantes",
  "passos concluidos": "concluidos",
};

function chaveTitulo(linha: string) {
  const limpo = semAcento(linha)
    .replace(/^[#>*_\s\d.)-]+/, "")
    .replace(/[*_:#\s]+$/, "")
    .trim();
  return MAPA[limpo] ?? null;
}

const vazio = (s: string) => !s || /^(nenhum|nenhuma|n\/a|-|nada)\.?$/i.test(s.trim());

function itens(bloco: string) {
  return bloco
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)]|\[[ xX]?\])\s*(?:\[[ xX]?\]\s*)?/, "").trim())
    .filter((l) => l && !vazio(l));
}

export function interpretarResposta(texto: string): RespostaInterpretada {
  const partes: Partial<Record<keyof typeof SECOES, string[]>> = {};
  let atual: keyof typeof SECOES | null = null;
  for (const linha of texto.replace(/\r/g, "").split("\n")) {
    const k = linha.trim().length < 40 ? chaveTitulo(linha) : null;
    if (k) {
      atual = k;
      partes[k] = partes[k] || [];
      continue;
    }
    if (atual) partes[atual]!.push(linha);
  }
  const bloco = (k: keyof typeof SECOES) => (partes[k] || []).join("\n").trim();
  const txt = (k: keyof typeof SECOES) => (vazio(bloco(k)) ? "" : bloco(k));
  const passos = itens(bloco("passos")).map((l) => {
    const m = l.match(/\(\s*respons[aá]vel\s*:\s*([^)]+)\)\s*$/i);
    return { texto: m ? l.slice(0, m.index).trim() : l, responsavel: m ? m[1].trim() : "" };
  });
  const reconheceu = Object.keys(partes).length > 0;
  return {
    resumo: reconheceu ? txt("resumo") : texto.trim(),
    decisoes: txt("decisoes"),
    passos,
    impedimentos: txt("impedimentos"),
    participantes: itens(bloco("participantes")),
    concluidos: itens(bloco("concluidos")),
    reconheceu,
  };
}

export function mesmoTexto(a: string, b: string) {
  const n = (s: string) => semAcento(s).replace(/[^a-z0-9]+/g, " ").trim();
  const x = n(a), y = n(b);
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
}
