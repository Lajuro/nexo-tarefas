// Porta do agente, lado do servidor (3.43): lê a pasta, roda a ferramenta (lib/agente.ts), grava pelo mesmo caminho
// que a tela usa (rev conferida, fila de escrita, backup do dia, espelho em Markdown), guarda a foto de antes para
// desfazer e avisa a interface aberta de que algo mudou. Disco só por lib/armazenamento.ts.

import { createHash } from "node:crypto";
import {
  type AcaoDoAgente, type MudancaDoAgente, emFila, espelharPaginas, estadoDoAgente, guardarAcaoDoAgente, guardarVersoesDasPaginas, lerAcaoDoAgente, lerAcoesDoAgente,
  lerTudo, moverTarefaParaLixeira, salvarColecao, salvarTarefa,
} from "./armazenamento";
import { COLECOES_DO_AGENTE, type ColecaoDoAgente, ErroDoAgente, FERRAMENTAS, type Ferramenta, executarFerramenta, ferramentaPeloNome, lerArgumentos } from "./agente";
import {
  type Dados, type Pagina, type Tarefa, agoraISO, hojeISO, nomeDoAgente, normalizarAssunto, normalizarCategoria, normalizarItemDaJornada, normalizarItemDoAssistente, normalizarLink,
  normalizarNota, normalizarPagina, normalizarPessoa, normalizarTime, novoId,
} from "./tipos";

const NORMALIZAR = {
  categorias: normalizarCategoria, notas: normalizarNota, paginas: normalizarPagina, links: normalizarLink, assuntos: normalizarAssunto,
  pessoas: normalizarPessoa, times: normalizarTime, jornada: normalizarItemDaJornada, assistente: normalizarItemDoAssistente,
} as unknown as Record<ColecaoDoAgente, (x: Partial<{ id: string }>) => { id: string }>;

// ---------- pulso: a interface aberta fica sabendo ----------
// Em memória (e em globalThis, porque o Next pode carregar este módulo uma vez por rota). A tela pergunta a cada
// poucos segundos "mudou algo depois do número N?": é uma conta, sem tocar no disco.

export interface Batida { n: number; id: string; agente: string; resumo: string; em: string; alvo?: { tarefaId?: string; rota?: string } }
const PULSO = ((globalThis as { __nexoPulsoDoAgente?: { n: number; ultimas: Batida[] } }).__nexoPulsoDoAgente ??= { n: 0, ultimas: [] });

function bater(acao?: Pick<AcaoDoAgente, "id" | "agente" | "resumo" | "em" | "alvo">) {
  PULSO.n++;
  if (acao) PULSO.ultimas = [...PULSO.ultimas, { n: PULSO.n, id: acao.id, agente: acao.agente, resumo: acao.resumo, em: acao.em, alvo: acao.alvo }].slice(-50);
}

/** O que mudou pela porta do agente depois da batida `depois` (o que a tela aberta pergunta). */
export async function pulsoDoAgente(depois: number) {
  const { ligado } = await estadoDoAgente();
  return { ligado, n: PULSO.n, novas: PULSO.ultimas.filter((b) => b.n > depois) };
}

// ---------- chamar uma ferramenta ----------

const colecaoDe = (dados: Dados, nome: ColecaoDoAgente) => (dados[nome] ?? { rev: 0, items: [] }) as { rev: number; items: { id: string }[] };

/** Igualdade que não depende da ordem das chaves. */
function estavel(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) =>
    x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) : x,
  );
}

/**
 * A marca do conteúdo de uma tarefa, sem a revisão nem a data de gravação. Serve para o desfazer em sequência:
 * depois de desfazer a ação mais nova, a tarefa volta a ter o CONTEÚDO que a ação anterior deixou, mas com uma
 * revisão maior (desfazer é uma gravação nova). Pela marca, a anterior também pode ser desfeita.
 */
function marcaDaTarefa(t: Tarefa): string {
  return createHash("sha256").update(estavel({ ...t, rev: 0, atualizadaEm: "" })).digest("hex").slice(0, 32);
}

async function gravarColecao(nome: ColecaoDoAgente, items: { id: string }[], rev: number) {
  if (nome === "paginas") await guardarVersoesDasPaginas(items as Partial<Pagina>[]);
  const col = await salvarColecao(nome, items, rev, NORMALIZAR[nome]);
  if (nome === "paginas") await espelharPaginas(col.items as unknown as Pagina[]);
  return col;
}

function resumoDaAcao(a: AcaoDoAgente) {
  return { id: a.id, em: a.em, agente: a.agente, ferramenta: a.ferramenta, resumo: a.resumo, alvo: a.alvo ?? null, mudancas: a.mudancas.length, desfeita_em: a.desfeitaEm ?? null, desfeita_por: a.desfeitaPor ?? null };
}

/** A lista "O que o agente fez", sem as fotos. */
export async function atividadeDoAgente(limite = 30) {
  return (await lerAcoesDoAgente(limite)).map(resumoDaAcao);
}

/**
 * Chama uma ferramenta em nome de um agente. Devolve o JSON da resposta. Lança ErroDoAgente (o agente errou e
 * pode se corrigir), ErroSomenteLeitura ou ErroConflito (a pasta mudou no meio; raro, porque tudo corre na fila).
 */
export async function chamarFerramenta(nome: unknown, argumentos: unknown, agenteBruto: unknown): Promise<Record<string, unknown>> {
  const f: Ferramenta | undefined = ferramentaPeloNome(nome);
  if (!f) throw new ErroDoAgente(`Não existe a ferramenta "${String(nome).slice(0, 60)}". As que existem: ${FERRAMENTAS.map((x) => x.nome).join(", ")}.`);
  const { ligado } = await estadoDoAgente();
  if (!ligado) throw new ErroDoAgente("A porta do agente está desligada neste Nexo. Peça ao dono para ligar em Configurações > Agente.");
  const agente = nomeDoAgente(agenteBruto) || "Agente";
  const hoje = hojeISO();
  const agoraLocal = new Date();
  const hora = `${String(agoraLocal.getHours()).padStart(2, "0")}:${String(agoraLocal.getMinutes()).padStart(2, "0")}`;

  if (f.nome === "atividade") {
    const a = lerArgumentos(f, argumentos, hoje);
    return { acoes: await atividadeDoAgente(typeof a.limite === "number" ? a.limite : 20) };
  }
  if (f.nome === "desfazer") {
    const a = lerArgumentos(f, argumentos, hoje);
    return desfazerAcao(typeof a.acao === "string" && a.acao ? a.acao : null, agente);
  }
  if (!f.muda) return executarFerramenta(f, argumentos, { dados: await lerTudo(), hoje, agente, hora }).resposta;

  // Ler, decidir e gravar numa vez só da fila: ninguém grava no meio, então a rev lida é a rev gravada.
  return emFila(async () => {
    const dados = await lerTudo();
    const efeito = executarFerramenta(f, argumentos, { dados, hoje, agente, hora });
    const tarefas = efeito.tarefas ?? [];
    const colecoes = Object.entries(efeito.colecoes ?? {}) as [ColecaoDoAgente, { id: string }[]][];
    if (!tarefas.length && !colecoes.length) return efeito.resposta;

    const mudancas: MudancaDoAgente[] = [];
    for (const t of tarefas) {
      const antes = dados.tarefas.find((x) => x.id === t.id) ?? null;
      const gravada = await salvarTarefa(t, antes ? antes.rev : null);
      mudancas.push({ tipo: "tarefa", id: t.id, antes, revDepois: gravada.rev, marcaDepois: marcaDaTarefa(gravada) });
    }
    for (const [nomeDaColecao, items] of colecoes) {
      if (!COLECOES_DO_AGENTE.includes(nomeDaColecao)) continue;
      const atual = colecaoDe(dados, nomeDaColecao);
      const porId = new Map(atual.items.map((i) => [i.id, i]));
      const col = await gravarColecao(nomeDaColecao, items, atual.rev);
      for (const item of col.items) {
        const antes = porId.get(item.id) ?? null;
        if (!antes || estavel(antes) !== estavel(item)) mudancas.push({ tipo: "colecao", colecao: nomeDaColecao, id: item.id, antes, depois: item });
      }
    }

    const acao: AcaoDoAgente = { id: novoId("ag"), em: agoraISO(), agente, ferramenta: f.nome, resumo: (efeito.resumo || f.nome).slice(0, 300), alvo: efeito.alvo, mudancas };
    // A mudança já está gravada; se o registro falhar, ela fica valendo e o agente é avisado de que não dá para desfazer por aqui.
    const guardou = await guardarAcaoDoAgente(acao).then(() => true, () => false);
    bater(acao);
    return { ...efeito.resposta, ...(guardou ? { acao: acao.id } : { aviso: "A mudança foi gravada, mas não consegui guardar o registro dela: não dá para desfazer por aqui." }) };
  });
}

// ---------- desfazer ----------

/** Com as chaves que a ação criou e que não existiam antes marcadas para sair: o servidor mescla com o que está no disco. */
function voltando<T extends object>(antes: T, atual: object): T {
  const somem = Object.fromEntries(Object.keys(atual).filter((k) => !(k in antes)).map((k) => [k, undefined]));
  return { ...somem, ...antes };
}

/**
 * Desfaz uma ação de agente (a mais recente ainda não desfeita, se `id` for null). Só volta se tudo o que a ação
 * mudou ainda estiver como ela deixou: se o dono ou outro agente mexeu depois, recusa em vez de passar por cima.
 * Tarefa que a ação criou vai para a lixeira; item de lista que ela criou sai da lista (e também vai para a lixeira).
 */
export async function desfazerAcao(id: string | null, quem: string): Promise<Record<string, unknown>> {
  return emFila(async () => {
    const acao = id ? await lerAcaoDoAgente(id) : (await lerAcoesDoAgente(60)).find((a) => !a.desfeitaEm) ?? null;
    if (!acao) throw new ErroDoAgente(id ? `Não achei a ação "${id.slice(0, 60)}". Veja os ids em atividade.` : "Não há ação de agente para desfazer.");
    if (acao.desfeitaEm) throw new ErroDoAgente(`A ação "${acao.resumo}" já foi desfeita.`);
    const dados = await lerTudo();

    // 1) conferir tudo antes da primeira escrita
    for (const m of acao.mudancas) {
      if (m.tipo === "tarefa") {
        const atual = dados.tarefas.find((t) => t.id === m.id);
        if (!atual) throw new ErroDoAgente(`Não dá para desfazer "${acao.resumo}": a tarefa não existe mais nesta pasta.`);
        if (atual.rev !== m.revDepois && !(m.marcaDepois && marcaDaTarefa(atual) === m.marcaDepois)) throw new ErroDoAgente(`Não dá para desfazer "${acao.resumo}": a tarefa "${atual.titulo}" mudou depois, e desfazer passaria por cima dessa mudança.`);
      } else if (m.colecao && (COLECOES_DO_AGENTE as readonly string[]).includes(m.colecao)) {
        const atual = colecaoDe(dados, m.colecao as ColecaoDoAgente).items.find((i) => i.id === m.id);
        if (!atual || estavel(atual) !== estavel(m.depois)) throw new ErroDoAgente(`Não dá para desfazer "${acao.resumo}": o item mudou depois (ou saiu da lista), e desfazer passaria por cima.`);
      } else {
        throw new ErroDoAgente(`Não sei desfazer "${acao.resumo}" nesta versão do Nexo.`);
      }
    }

    // 2) voltar
    for (const m of acao.mudancas.filter((x) => x.tipo === "tarefa")) {
      const atual = dados.tarefas.find((t) => t.id === m.id) as Tarefa;
      if (m.antes) await salvarTarefa(voltando(m.antes as Tarefa, atual), atual.rev);
      else await moverTarefaParaLixeira(m.id);
    }
    for (const nome of COLECOES_DO_AGENTE) {
      const daqui = acao.mudancas.filter((x) => x.tipo === "colecao" && x.colecao === nome);
      if (!daqui.length) continue;
      const atual = colecaoDe(dados, nome);
      const porId = new Map(daqui.map((m) => [m.id, m]));
      const items = atual.items.flatMap((i) => {
        const m = porId.get(i.id);
        return !m ? [i] : m.antes ? [voltando(m.antes as { id: string }, i)] : [];
      });
      await gravarColecao(nome, items, atual.rev);
    }

    const desfeita: AcaoDoAgente = { ...acao, desfeitaEm: agoraISO(), desfeitaPor: nomeDoAgente(quem) || "Você" };
    await guardarAcaoDoAgente(desfeita).catch(() => {});
    bater();
    return { desfeita: true, acao: acao.id, o_que: acao.resumo };
  });
}
