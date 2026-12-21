// Porta do agente, lado do servidor (3.43): lê a pasta, roda a ferramenta (lib/agente.ts), grava pelo mesmo caminho
// que a tela usa (rev conferida, fila de escrita, backup do dia, espelho em Markdown), guarda a foto de antes para
// desfazer e avisa a interface aberta de que algo mudou. Disco só por lib/armazenamento.ts.

import { createHash } from "node:crypto";
import {
  type AcaoDoAgente, type MudancaDoAgente, emFila, espelharPaginas, estadoDoAgente, guardarAcaoDoAgente, guardarVersoesDasPaginas, lerAcaoDoAgente, lerAcoesDoAgente,
  lerCaixaDoAgente, lerTudo, moverTarefaParaLixeira, salvarColecao, salvarTarefa,
} from "./armazenamento";
import {
  COLECOES_DO_AGENTE, type ColecaoDoAgente, type Efeito, ErroDoAgente, FERRAMENTAS, type Ferramenta, aplicarEfeito, efeitoMuda, executarFerramenta, ferramentaPeloNome, lerArgumentos,
} from "./agente";
import {
  MAX_PENDENTES_DA_CAIXA, caixaPodada, comErroNoItem, comItemResolvido, comoPedido, detalhesDaProposta, pendentesDaCaixa, propostasPendentes, resolvidosDaCaixa,
} from "./caixa";
import {
  type Dados, type ItemDaCaixa, MAX_ARGUMENTOS_DA_CAIXA, type Pagina, type Tarefa, agoraISO, comIdsCombinados, hojeISO, nomeDoAgente, normalizarAssunto, normalizarCategoria,
  normalizarItemDaCaixa, normalizarItemDaJornada, normalizarItemDoAssistente, normalizarLink, normalizarNota, normalizarPagina, normalizarPessoa, normalizarTime, novoId,
} from "./tipos";

const NORMALIZAR = {
  categorias: normalizarCategoria, notas: normalizarNota, paginas: normalizarPagina, links: normalizarLink, assuntos: normalizarAssunto,
  pessoas: normalizarPessoa, times: normalizarTime, jornada: normalizarItemDaJornada, assistente: normalizarItemDoAssistente, caixa: normalizarItemDaCaixa,
} as unknown as Record<ColecaoDoAgente, (x: Partial<{ id: string }>) => { id: string }>;

// ---------- pulso: a interface aberta fica sabendo ----------
// Em memória (e em globalThis, porque o Next pode carregar este módulo uma vez por rota). A tela pergunta a cada
// poucos segundos "mudou algo depois do número N?": é uma conta, sem tocar no disco.

/** `caixa`: a batida não é uma mudança gravada, é algo que ficou esperando o dono (3.45): não tem o que desfazer. */
export interface Batida { n: number; id: string; agente: string; resumo: string; em: string; alvo?: { tarefaId?: string; rota?: string }; caixa?: "pergunta" | "proposta" }
const PULSO = ((globalThis as { __nexoPulsoDoAgente?: { n: number; ultimas: Batida[] } }).__nexoPulsoDoAgente ??= { n: 0, ultimas: [] });

function bater(acao?: Pick<AcaoDoAgente, "id" | "agente" | "resumo" | "em" | "alvo"> & { caixa?: "pergunta" | "proposta" }) {
  PULSO.n++;
  if (acao) PULSO.ultimas = [...PULSO.ultimas, { n: PULSO.n, id: acao.id, agente: acao.agente, resumo: acao.resumo, em: acao.em, alvo: acao.alvo, ...(acao.caixa ? { caixa: acao.caixa } : {}) }].slice(-50);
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
  return {
    id: a.id, em: a.em, agente: a.agente, ferramenta: a.ferramenta, resumo: a.resumo, alvo: a.alvo ?? null, mudancas: a.mudancas.length, desfeita_em: a.desfeitaEm ?? null,
    desfeita_por: a.desfeitaPor ?? null, ...(a.aprovadaPeloDono ? { aprovada_pelo_dono: true } : {}),
  };
}

/** A lista "O que o agente fez", sem as fotos. */
export async function atividadeDoAgente(limite = 30) {
  return (await lerAcoesDoAgente(limite)).map(resumoDaAcao);
}

const horaDeAgora = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/**
 * Grava o efeito de uma ferramenta pelos caminhos de sempre (rev conferida, backup do dia, espelho), guarda a foto
 * de antes para desfazer e bate o pulso. `dados` é o que foi lido NESTA vez da fila (as revisões saem dele).
 * Corre sempre dentro de emFila.
 */
async function gravarEfeito(dados: Dados, f: Ferramenta, efeito: Efeito, agente: string, opcoes: { aprovadaPeloDono?: boolean } = {}): Promise<{ acao: AcaoDoAgente; guardou: boolean }> {
  const tarefas = efeito.tarefas ?? [];
  const colecoes = Object.entries(efeito.colecoes ?? {}) as [ColecaoDoAgente, { id: string }[]][];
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
  const acao: AcaoDoAgente = {
    id: novoId("ag"), em: agoraISO(), agente, ferramenta: f.nome, resumo: (efeito.resumo || f.nome).slice(0, 300), alvo: efeito.alvo, mudancas,
    ...(opcoes.aprovadaPeloDono ? { aprovadaPeloDono: true } : {}),
  };
  // A mudança já está gravada; se o registro falhar, ela fica valendo e quem chamou é avisado de que não dá para desfazer por aqui.
  const guardou = await guardarAcaoDoAgente(acao).then(() => true, () => false);
  // o que o dono mandou aplicar na tela não vira aviso para ele mesmo; a pergunta nova avisa de outro jeito
  if (opcoes.aprovadaPeloDono) bater();
  else bater(f.sempreDireto ? { ...acao, caixa: "pergunta" } : acao);
  return { acao, guardou };
}

const SEM_REGISTRO = "A mudança foi gravada, mas não consegui guardar o registro dela: não dá para desfazer por aqui.";

// ---------- o modo em que o agente só propõe (3.45) ----------

interface PreviaDaProposta { resumo?: string; alvo?: { tarefaId?: string; rota?: string }; muda?: boolean; erro?: string }

const podeSerProposta = (f: Ferramenta | undefined): f is Ferramenta => !!f && f.muda && !f.doServidor && !f.sempreDireto;

/**
 * Os dados como ficariam se o dono aprovasse, em ordem, tudo o que está esperando: cada proposta roda de novo, com
 * os ids combinados, sobre o resultado da anterior. Nada é gravado. É sobre isto que o agente lê e propõe no modo
 * "só propor", e é daqui que sai a prévia que o dono vê (o que a proposta faria AGORA, não quando foi feita).
 * Proposta que não dá mais para aplicar (a tarefa saiu, o passo já foi concluído) fica de fora, com o motivo.
 */
function estadoCombinado(dados: Dados): { dados: Dados; previas: Map<string, PreviaDaProposta>; quantas: number } {
  const previas = new Map<string, PreviaDaProposta>();
  let combinado = dados;
  let quantas = 0;
  for (const p of propostasPendentes(dados.caixa?.items)) {
    const f = ferramentaPeloNome(p.ferramenta);
    try {
      if (!podeSerProposta(f)) throw new ErroDoAgente("Esta versão do Nexo não tem a ferramenta desta proposta.");
      const antes = combinado;
      const { valor } = comIdsCombinados(p.ids ?? [], () => executarFerramenta(f, p.argumentos, { dados: antes, hoje: p.hoje || hojeISO(), agente: p.agente, hora: p.hora || undefined }));
      previas.set(p.id, { resumo: valor.resumo || f.nome, alvo: valor.alvo, muda: efeitoMuda(valor) });
      combinado = aplicarEfeito(combinado, valor);
      quantas++;
    } catch (e) {
      previas.set(p.id, { erro: e instanceof ErroDoAgente || (e as Error)?.name === "ErroDoAgente" ? (e as Error).message : "Não consegui montar a prévia desta proposta." });
    }
  }
  return { dados: combinado, previas, quantas };
}

function caixaLegivel(dados: Dados): { rev: number; items: ItemDaCaixa[] } {
  const col = dados.caixa ?? { rev: 0, items: [] };
  if (col.rev < 0) throw new ErroDoAgente("A caixa do agente (caixa.json) está ilegível nesta pasta de dados. Avise o dono: ele confere em Configurações > Dados.");
  return col;
}

const gravarCaixa = (items: ItemDaCaixa[], rev: number) => salvarColecao("caixa", caixaPodada(items), rev, normalizarItemDaCaixa);

const NOTA_DA_PROPOSTA =
  "O dono escolheu que o agente só propõe: NADA foi gravado ainda. Esta mudança espera ele aprovar na tela do Nexo (a caixa do agente, na tela Hoje e em Configurações > Agente). " +
  "Diga isso a ele e não repita a chamada. O que você ler daqui em diante já conta com as suas propostas. Para voltar atrás, use desfazer com o id da proposta.";

/** No modo "só propor", desfazer é retirar uma proposta que ainda espera o dono (a do id, ou a mais recente deste agente). */
async function retirarProposta(dados: Dados, id: string | null, agente: string): Promise<Record<string, unknown>> {
  const caixa = caixaLegivel(dados);
  const pendentes = propostasPendentes(caixa.items);
  const alvo = id ? pendentes.find((p) => p.id === id) : [...pendentes].reverse().find((p) => p.agente === agente) ?? null;
  if (!alvo) {
    throw new ErroDoAgente(
      id ? `Não há proposta esperando o dono com o id "${id.slice(0, 60)}". Veja as que esperam em caixa_de_entrada. Desfazer o que já foi gravado, neste modo, é com o dono, na tela do Nexo.`
        : "Você não tem proposta esperando o dono para retirar. Desfazer o que já foi gravado, neste modo, é com o dono, na tela do Nexo (O que o agente fez).",
    );
  }
  await gravarCaixa(comItemResolvido(caixa.items, alvo.id, "retirada"), caixa.rev);
  bater();
  return { retirada: true, proposta: alvo.id, o_que: comoPedido(alvo.resumo || alvo.ferramenta || "") };
}

/**
 * Chama uma ferramenta em nome de um agente. Devolve o JSON da resposta. Lança ErroDoAgente (o agente errou e
 * pode se corrigir), ErroSomenteLeitura ou ErroConflito (a pasta mudou no meio; raro, porque tudo corre na fila).
 */
export async function chamarFerramenta(nome: unknown, argumentos: unknown, agenteBruto: unknown): Promise<Record<string, unknown>> {
  const f: Ferramenta | undefined = ferramentaPeloNome(nome);
  if (!f) throw new ErroDoAgente(`Não existe a ferramenta "${String(nome).slice(0, 60)}". As que existem: ${FERRAMENTAS.map((x) => x.nome).join(", ")}.`);
  const { ligado, modo } = await estadoDoAgente();
  if (!ligado) throw new ErroDoAgente("A porta do agente está desligada neste Nexo. Peça ao dono para ligar em Configurações > Agente.");
  const agente = nomeDoAgente(agenteBruto) || "Agente";
  const hoje = hojeISO();
  const hora = horaDeAgora();

  if (f.nome === "atividade") {
    const a = lerArgumentos(f, argumentos, hoje);
    return { acoes: await atividadeDoAgente(typeof a.limite === "number" ? a.limite : 20) };
  }

  if (modo === "propor") {
    // Ler, montar o estado combinado, decidir e (se for o caso) guardar a proposta numa vez só da fila.
    return emFila(async () => {
      const dados = await lerTudo();
      if (f.nome === "desfazer") {
        const a = lerArgumentos(f, argumentos, hoje);
        return retirarProposta(dados, typeof a.acao === "string" && a.acao ? a.acao : null, agente);
      }
      const { dados: combinado, quantas } = estadoCombinado(dados);
      const ctx = { dados: combinado, hoje, agente, hora };
      if (!f.muda) {
        const resposta = executarFerramenta(f, argumentos, ctx).resposta;
        return quantas ? { ...resposta, propostas_esperando_o_dono: quantas, sobre_as_propostas: "O que você leu já conta com as propostas que esperam o dono. Nada delas foi gravado ainda." } : resposta;
      }
      if (f.sempreDireto) {
        // a pergunta ao dono é gravada na hora: ela já é um pedido a ele (as opções foram conferidas contra o estado combinado)
        const efeito = executarFerramenta(f, argumentos, ctx);
        if (!efeitoMuda(efeito)) return efeito.resposta;
        const { acao, guardou } = await gravarEfeito(dados, f, efeito, agente);
        return { ...efeito.resposta, ...(guardou ? { acao: acao.id } : { aviso: SEM_REGISTRO }) };
      }
      const lidos = lerArgumentos(f, argumentos, hoje);
      const { valor: efeito, ids } = comIdsCombinados([], () => f.executar(ctx, lidos));
      if (!efeitoMuda(efeito)) return efeito.resposta;
      const caixa = caixaLegivel(dados);
      if (pendentesDaCaixa(caixa.items).length >= MAX_PENDENTES_DA_CAIXA) throw new ErroDoAgente(`Já há ${MAX_PENDENTES_DA_CAIXA} itens esperando o dono na caixa do agente. Peça a ele para aprovar ou recusar antes de propor mais.`);
      if (JSON.stringify(lidos).length > MAX_ARGUMENTOS_DA_CAIXA) throw new ErroDoAgente("Esta mudança é grande demais para ficar como proposta. Divida em partes menores.");
      const item = normalizarItemDaCaixa({
        id: novoId("cx"), tipo: "proposta", agente, criadoEm: agoraISO(), texto: "", ferramenta: f.nome, argumentos: lidos as Record<string, unknown>,
        resumo: efeito.resumo || f.nome, alvo: efeito.alvo, ids, hoje, hora,
      });
      await gravarCaixa([...caixa.items, item], caixa.rev);
      bater({ id: item.id, agente, resumo: comoPedido(item.resumo || f.nome), em: item.criadoEm, caixa: "proposta" });
      return { ...efeito.resposta, gravado: false, proposta: item.id, nota: NOTA_DA_PROPOSTA };
    });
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
    if (!efeitoMuda(efeito)) return efeito.resposta;
    const { acao, guardou } = await gravarEfeito(dados, f, efeito, agente);
    return { ...efeito.resposta, ...(guardou ? { acao: acao.id } : { aviso: SEM_REGISTRO }) };
  });
}

// ---------- a caixa do agente, do lado do dono (3.45) ----------

const doAgente = (e: unknown) => e instanceof ErroDoAgente || (e as Error)?.name === "ErroDoAgente";

/** O dia local (AAAA-MM-DD) de um carimbo ISO. */
function diaLocal(carimbo: string): string {
  const d = new Date(carimbo);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const resolvidosParaATela = (items: readonly ItemDaCaixa[]) =>
  resolvidosDaCaixa(items).slice(0, 8).map((i) => ({
    id: i.id, tipo: i.tipo, agente: i.agente, titulo: i.tipo === "proposta" ? comoPedido(i.resumo || i.ferramenta || "Proposta") : i.texto,
    resolucao: i.resolucao, resolvidoEm: i.resolvidoEm, resposta: i.resposta ?? "",
  }));

/**
 * O que a tela mostra: o modo, o que espera o dono (com a prévia de AGORA de cada proposta e de cada opção com
 * chamada pronta), os últimos resolvidos e o que os agentes fizeram hoje. Só lê.
 */
export async function caixaParaATela() {
  const estado = await estadoDoAgente();
  // "O que o agente fez hoje" são as mudanças no trabalho do dono: uma pergunta deixada na caixa não conta
  const acoesDeHoje = async () => (await atividadeDoAgente(60).catch(() => [])).filter((a) => diaLocal(a.em) === hojeISO() && !FERRAMENTAS.find((f) => f.nome === a.ferramenta)?.sempreDireto);
  // Sem nada esperando (o caso de quase sempre), não precisa ler a pasta inteira: basta a caixa e o que foi feito hoje.
  const soACaixa = (await lerCaixaDoAgente()).items;
  if (!pendentesDaCaixa(soACaixa).length) {
    return { ligado: estado.ligado, modo: estado.modo, pendentes: [], resolvidos: resolvidosParaATela(soACaixa), feitoHoje: await acoesDeHoje() };
  }
  const dados = await lerTudo();
  const items = dados.caixa?.items ?? [];
  const { previas } = estadoCombinado(dados);
  const hoje = hojeISO();
  const tituloDaTarefa = (id: string | undefined) => (id ? dados.tarefas.find((t) => t.id === id)?.titulo ?? null : null);
  const pendentes = pendentesDaCaixa(items).map((i) => {
    if (i.tipo === "proposta") {
      const previa = previas.get(i.id) ?? {};
      const alvo = previa.alvo ?? i.alvo ?? null;
      return {
        id: i.id, tipo: i.tipo, agente: i.agente, criadoEm: i.criadoEm, ferramenta: i.ferramenta ?? "",
        pedido: comoPedido(previa.resumo || i.resumo || i.ferramenta || "Proposta"),
        // a tarefa que a própria proposta cria ainda não existe: sem link até aprovar
        alvo: alvo?.tarefaId && !dados.tarefas.some((t) => t.id === alvo.tarefaId) ? null : alvo,
        detalhes: detalhesDaProposta(i.argumentos),
        erro: previa.erro ?? null,
        semEfeito: previa.muda === false,
      };
    }
    return {
      id: i.id, tipo: i.tipo, agente: i.agente, criadoEm: i.criadoEm, texto: i.texto, contexto: i.contexto ?? "",
      tarefa: i.tarefaId && tituloDaTarefa(i.tarefaId) ? { id: i.tarefaId, titulo: tituloDaTarefa(i.tarefaId) } : null,
      erro: i.erro ?? null,
      opcoes: (i.opcoes ?? []).map((o) => {
        if (!o.ferramenta) return { rotulo: o.rotulo, pedido: null, erro: null };
        const f = ferramentaPeloNome(o.ferramenta);
        try {
          if (!podeSerProposta(f)) throw new ErroDoAgente("Esta versão do Nexo não tem a ferramenta desta opção.");
          const efeito = executarFerramenta(f, o.argumentos, { dados, hoje, agente: i.agente, hora: horaDeAgora() });
          return { rotulo: o.rotulo, pedido: comoPedido(efeito.resumo || f.nome), erro: null };
        } catch (e) {
          return { rotulo: o.rotulo, pedido: null, erro: doAgente(e) ? (e as Error).message : "Não consegui conferir esta opção." };
        }
      }),
    };
  });
  return { ligado: estado.ligado, modo: estado.modo, pendentes, resolvidos: resolvidosParaATela(items), feitoHoje: await acoesDeHoje() };
}

export interface PedidoDoDono { acao?: unknown; id?: unknown; opcao?: unknown; texto?: unknown }

/**
 * O dono resolve um item da caixa (ou todos): aprovar e recusar proposta, responder e dispensar pergunta.
 * Aprovar roda a ferramenta de novo, agora sobre os dados de verdade, com os ids combinados e o dia e a hora do
 * pedido, e grava pelo caminho de sempre (a ação entra em "O que o agente fez" e dá para desfazer). Se não der mais
 * para aplicar, nada muda e o motivo fica anotado no item, que continua esperando.
 */
export async function resolverNaCaixa(pedido: PedidoDoDono): Promise<Record<string, unknown>> {
  const acao = typeof pedido.acao === "string" ? pedido.acao : "";
  const id = typeof pedido.id === "string" ? pedido.id : "";
  if (!["aprovar", "aprovar_todas", "recusar", "recusar_todas", "responder", "dispensar"].includes(acao)) throw new ErroDoAgente("Ação desconhecida.");

  return emFila(async () => {
    /** Roda e grava uma chamada pedida por um item da caixa. Devolve o id da ação gravada (ou nada, se não mudou nada). */
    const aplicar = async (dados: Dados, item: ItemDaCaixa, ferramenta: string | undefined, argumentos: unknown, quando: { hoje: string; hora?: string; ids: readonly string[] }) => {
      const f = ferramentaPeloNome(ferramenta);
      if (!podeSerProposta(f)) throw new ErroDoAgente("Esta versão do Nexo não tem a ferramenta deste pedido.");
      const { valor: efeito } = comIdsCombinados(quando.ids, () => executarFerramenta(f, argumentos, { dados, hoje: quando.hoje, agente: item.agente, hora: quando.hora }));
      if (!efeitoMuda(efeito)) return undefined;
      return (await gravarEfeito(dados, f, efeito, item.agente, { aprovadaPeloDono: true })).acao.id;
    };

    const aprovarUma = async (idDoItem: string): Promise<{ ok: boolean; erro?: string }> => {
      const dados = await lerTudo();
      const caixa = caixaLegivel(dados);
      const item = caixa.items.find((i) => i.id === idDoItem && !i.resolucao && i.tipo === "proposta");
      if (!item) return { ok: false, erro: "Esta proposta não está mais esperando." };
      try {
        const acaoId = await aplicar(dados, item, item.ferramenta, item.argumentos, { hoje: item.hoje || hojeISO(), hora: item.hora || undefined, ids: item.ids ?? [] });
        await gravarCaixa(comItemResolvido(caixa.items, item.id, "aprovada", { acaoId }), caixa.rev);
        return { ok: true };
      } catch (e) {
        if (!doAgente(e)) throw e;
        await gravarCaixa(comErroNoItem(caixa.items, item.id, (e as Error).message), caixa.rev);
        return { ok: false, erro: (e as Error).message };
      }
    };

    let resultado: Record<string, unknown> = { ok: true };
    if (acao === "aprovar") {
      resultado = await aprovarUma(id);
    } else if (acao === "aprovar_todas") {
      const ids = propostasPendentes((await lerTudo()).caixa?.items).map((p) => p.id);
      let aprovadas = 0;
      const falharam: { id: string; erro: string }[] = [];
      for (const um of ids) {
        const r = await aprovarUma(um);
        if (r.ok) aprovadas++;
        else falharam.push({ id: um, erro: r.erro ?? "" });
      }
      resultado = { ok: !falharam.length, aprovadas, falharam };
    } else {
      const dados = await lerTudo();
      const caixa = caixaLegivel(dados);
      if (acao === "recusar_todas") {
        const ids = new Set(propostasPendentes(caixa.items).map((p) => p.id));
        const agora = agoraISO();
        if (ids.size) await gravarCaixa(caixa.items.map((i) => (ids.has(i.id) ? { ...i, resolucao: "recusada" as const, resolvidoEm: agora, erro: "" } : i)), caixa.rev);
        resultado = { ok: true, recusadas: ids.size };
      } else {
        const item = caixa.items.find((i) => i.id === id && !i.resolucao);
        if (!item) throw new ErroDoAgente("Este item não está mais esperando.");
        if (acao === "recusar") {
          if (item.tipo !== "proposta") throw new ErroDoAgente("Só dá para recusar uma proposta.");
          await gravarCaixa(comItemResolvido(caixa.items, item.id, "recusada"), caixa.rev);
        } else if (acao === "dispensar") {
          await gravarCaixa(comItemResolvido(caixa.items, item.id, item.tipo === "proposta" ? "recusada" : "dispensada"), caixa.rev);
        } else {
          if (item.tipo !== "pergunta") throw new ErroDoAgente("Só dá para responder a uma pergunta.");
          const opcao = typeof pedido.opcao === "number" && Number.isInteger(pedido.opcao) ? item.opcoes?.[pedido.opcao] : undefined;
          const texto = typeof pedido.texto === "string" ? pedido.texto.replace(/\r\n?/g, "\n").trim().slice(0, 2000) : "";
          if (!opcao && !texto) throw new ErroDoAgente("Escolha uma opção ou escreva a resposta.");
          try {
            const acaoId = opcao?.ferramenta ? await aplicar(dados, item, opcao.ferramenta, opcao.argumentos, { hoje: hojeISO(), hora: horaDeAgora(), ids: [] }) : undefined;
            await gravarCaixa(comItemResolvido(caixa.items, item.id, "respondida", { resposta: opcao ? opcao.rotulo : texto, acaoId }), caixa.rev);
          } catch (e) {
            if (!doAgente(e)) throw e;
            await gravarCaixa(comErroNoItem(caixa.items, item.id, (e as Error).message), caixa.rev);
            resultado = { ok: false, erro: (e as Error).message };
          }
        }
      }
    }
    bater();
    return { ...resultado, caixa: await caixaParaATela() };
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
