"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from "react";
import { toast as sonner } from "sonner";
import { useHoje } from "./useHoje";
import { oferecerDesfazer } from "./desfazer";
import { definirMeusNomes } from "@/lib/lembretes";
import { porPrefsDeLado, trazerPrefsDeVolta, usePref } from "@/lib/preferencias";
import { AssuntoParaFalar, Categoria, Dados, EstadoApp, ItemDaJornada, ItemDoAssistente, LinkDoc, Conversa, Modelo, Nota, Pagina, Pessoa, PromptGuardado, Tarefa, Time, normalizarTarefa } from "@/lib/tipos";

type Toast = { texto: string; tipo: "ok" | "erro" | "info" };

interface Ctx {
  estado: EstadoApp | null;
  dados: Dados | null;
  erro: string | null;
  recarregar: () => Promise<void>;
  criarTarefa: (t: Tarefa) => Promise<Tarefa | null>;
  /**
   * Grava a tarefa aplicando `fn` sobre a versão mais recente. Se ela mudou em outro lugar (409), relê a pasta e
   * aplica `fn` de novo, uma vez, sobre a versão nova: o clique não se perde. `repetir: false` é para quem devolve
   * uma foto antiga (o desfazer), que por cima da versão nova apagaria a mudança de outro lugar.
   */
  atualizarTarefa: (id: string, fn: (t: Tarefa) => Tarefa, opcoes?: { repetir?: boolean }) => Promise<Tarefa | null>;
  /**
   * Igual a atualizarTarefa, mas avisa com "Desfazer" (e Ctrl Z): a volta devolve a tarefa como estava,
   * desde que ninguém tenha mexido nela depois. Use nas ações rápidas (status, prioridade, foco, mover).
   */
  atualizarComVolta: (id: string, fn: (t: Tarefa) => Tarefa, texto: string) => Promise<Tarefa | null>;
  /** Os dados mais recentes, sem esperar o próximo render (para conferências dentro de um desfazer). */
  dadosAtuais: () => Dados | null;
  /**
   * Manda a tarefa para a lixeira e oferece "Desfazer". `extra.texto` troca o aviso e `extra.aoDesfazer`
   * roda depois de a tarefa voltar (ex.: juntar duas tarefas desfaz também o que foi para a outra).
   */
  excluirTarefa: (id: string, extra?: { texto?: string; aoDesfazer?: () => Promise<unknown>; semAviso?: boolean }) => Promise<string | boolean>;
  /** Traz de volta da lixeira uma tarefa excluída (o nome do arquivo vem de excluirTarefa). */
  restaurarTarefa: (arquivo: string) => Promise<Tarefa | null>;
  salvarCategorias: (fn: (items: Categoria[]) => Categoria[]) => Promise<boolean>;
  salvarLinks: (fn: (items: LinkDoc[]) => LinkDoc[]) => Promise<boolean>;
  salvarPessoas: (fn: (items: Pessoa[]) => Pessoa[]) => Promise<boolean>;
  salvarTimes: (fn: (items: Time[]) => Time[]) => Promise<boolean>;
  salvarNotas: (fn: (items: Nota[]) => Nota[]) => Promise<boolean>;
  salvarModelos: (fn: (items: Modelo[]) => Modelo[]) => Promise<boolean>;
  /** Rotina do dia e ponto: um item por dia (id = data) mais o item "config". Use as funções de lib/jornada.ts (comDia, comConfig). */
  salvarJornada: (fn: (items: ItemDaJornada[]) => ItemDaJornada[]) => Promise<boolean>;
  salvarPaginas: (fn: (items: Pagina[]) => Pagina[]) => Promise<boolean>;
  /** Assuntos para falar com alguém (assuntos.json). */
  salvarAssuntos: (fn: (items: AssuntoParaFalar[]) => AssuntoParaFalar[]) => Promise<boolean>;
  /** Biblioteca de prompts (prompts.json, 3.29). */
  salvarPrompts: (fn: (items: PromptGuardado[]) => PromptGuardado[]) => Promise<boolean>;
  /** Conversas com o Copilot (conversas.json, 3.33). */
  salvarConversas: (fn: (items: Conversa[]) => Conversa[]) => Promise<boolean>;
  /** O plano de hoje, o fechamento e a revisão da semana (assistente.json, 3.44). Use os hooks de components/assistente (usePlanoDoDia e afins). */
  salvarAssistente: (fn: (items: ItemDoAssistente[]) => ItemDoAssistente[]) => Promise<boolean>;
  enviarArquivo: (f: File) => Promise<{ arquivo: string; nomeArquivo: string; tamanho: number } | null>;
  /** Vídeo ou áudio: vai em pedaços para a pasta de dados, avisando o progresso (0 a 1). */
  enviarMidia: (f: File, aoProgresso?: (parte: number) => void) => Promise<{ arquivo: string; nomeArquivo: string; tamanho: number } | null>;
  toast: (texto: string, tipo?: Toast["tipo"]) => void;
  configurarPasta: (dir: string) => Promise<boolean>;
  /** Passa a mostrar os dados de exemplo (numa pasta separada; os dados de verdade não são tocados). */
  entrarNoExemplo: () => Promise<boolean>;
  /** Volta do exemplo para os dados de verdade. */
  sairDoExemplo: () => Promise<boolean>;
  /** Quantas gravações estão em andamento agora (para o indicador "Salvando..."). */
  gravando: number;
  /** Carimbo ISO da última gravação que deu certo nesta sessão. */
  ultimaGravacao: string | null;
}

const Contexto = createContext<Ctx | null>(null);

const AVISO_REAPLICADO = "Isto tinha mudado em outro lugar (outra aba ou outro PC). Sua mudança foi aplicada sobre a versão mais nova.";

export function useNexo() {
  const c = useContext(Contexto);
  if (!c) throw new Error("useNexo fora do Provider");
  return c;
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: "no-store", ...init });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(j.erro || `Erro ${r.status}`) as Error & { status?: number };
    e.status = r.status;
    throw e;
  }
  return j as T;
}

export function Provider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoApp | null>(null);
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(0);
  const [ultimaGravacao, setUltimaGravacao] = useState<string | null>(null);
  const ref = useRef<Dados | null>(null);
  const filas = useRef(new Map<string, Promise<unknown>>());
  ref.current = dados;
  // Marca da pasta da última leitura (ou da última gravação deste app): ao voltar o foco, relê só se mudou (3.27).
  const marca = useRef<string | null>(null);
  const pendentes = useRef(0);
  const relogioDaMarca = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ultimaConferencia = useRef(0);

  // Avisos passam pelo Sonner (o <Toaster/> fica em components/Raiz.tsx).
  const toast = useCallback((texto: string, tipo: Toast["tipo"] = "ok") => {
    if (tipo === "erro") sonner.error(texto, { duration: 7000 });
    else if (tipo === "info") sonner(texto, { duration: 3200 });
    else sonner.success(texto, { duration: 2600 });
  }, []);

  const recarregar = useCallback(async () => {
    try {
      const e = await req<EstadoApp>("/api/estado");
      setEstado(e);
      if (e.configurado && !e.erro) {
        const d = await req<Dados>("/api/dados");
        setDados(d);
        ref.current = d;
        marca.current = d.marca ?? null;
      }
      setErro(e.erro);
    } catch (e) {
      setErro((e as Error).message);
    }
  }, []);

  useEffect(() => {
    recarregar();
  }, [recarregar]);

  // Nomes pelos quais o usuário aparece nos passos (Configurações). Definidos durante o render,
  // antes de as telas calcularem o que é "meu". Quando mudam, relê os dados para tudo se recalcular.
  const [meusNomes, , nomesCarregados] = usePref<string[]>("meusNomes", []);
  const chaveNomes = Array.isArray(meusNomes) ? meusNomes.join("\n") : "";
  definirMeusNomes(Array.isArray(meusNomes) ? meusNomes : []);
  const nomesAplicados = useRef<string | null>(null);
  useEffect(() => {
    if (!nomesCarregados) return;
    const antes = nomesAplicados.current;
    nomesAplicados.current = chaveNomes;
    if (antes !== null && antes !== chaveNomes) recarregar(); // a primeira leitura não conta como mudança
  }, [nomesCarregados, chaveNomes, recarregar]);

  // Virou o dia com o app aberto: relê tudo do disco. Além de pegar o que mudou em outro PC,
  // isso refaz as contas que dependem da data (lembretes, atrasos, "hoje").
  const hoje = useHoje();
  const diaCarregado = useRef(hoje);
  useEffect(() => {
    if (diaCarregado.current === hoje) return;
    diaCarregado.current = hoje;
    recarregar();
  }, [hoje, recarregar]);

  // Depois que as gravações deste app param, a marca da pasta passa a ser a de agora: o que ele mesmo gravou
  // não conta como "mudou em outro lugar" na próxima volta do foco.
  const atualizarMarca = useCallback(() => {
    if (relogioDaMarca.current) clearTimeout(relogioDaMarca.current);
    relogioDaMarca.current = setTimeout(async () => {
      relogioDaMarca.current = null;
      if (pendentes.current > 0) return;
      try {
        marca.current = (await req<{ marca: string }>("/api/marca")).marca;
      } catch {
        // sem a marca nova, a próxima volta do foco só relê a pasta à toa
      }
    }, 800);
  }, []);

  // Enfileira gravações do mesmo recurso para nunca disputarem a mesma revisão.
  const enfileirar = useCallback(<T,>(chave: string, fn: () => Promise<T>): Promise<T> => {
    const anterior = filas.current.get(chave) || Promise.resolve();
    setGravando((n) => n + 1);
    pendentes.current++;
    const prox = anterior.catch(() => {}).then(fn);
    filas.current.set(chave, prox);
    prox.then(
      (r) => {
        if (r) setUltimaGravacao(new Date().toISOString());
      },
      () => {},
    ).finally(() => {
      setGravando((n) => Math.max(0, n - 1));
      pendentes.current = Math.max(0, pendentes.current - 1);
      atualizarMarca();
    });
    return prox;
  }, [atualizarMarca]);

  // A janela voltou a ter foco (o Nexo fica aberto por dias, e você pode ter mexido no outro PC ou noutra aba):
  // confere a marca da pasta e relê tudo só se ela mudou. Sem isso, a tela mostrava o que estava no disco quando
  // foi aberta, e a primeira mudança depois de usar o outro PC sempre dava conflito.
  useEffect(() => {
    const conferir = async () => {
      if (document.visibilityState !== "visible" || !ref.current || !marca.current) return;
      if (pendentes.current > 0 || relogioDaMarca.current) return;
      if (Date.now() - ultimaConferencia.current < 5000) return;
      ultimaConferencia.current = Date.now();
      try {
        const agora = (await req<{ marca: string }>("/api/marca")).marca;
        if (agora && agora !== marca.current && pendentes.current === 0) await recarregar();
      } catch {
        // pasta fora do ar (OneDrive desconectado, por exemplo): fica com o que está na tela
      }
    };
    document.addEventListener("visibilitychange", conferir);
    window.addEventListener("focus", conferir);
    return () => {
      document.removeEventListener("visibilitychange", conferir);
      window.removeEventListener("focus", conferir);
    };
  }, [recarregar]);

  // Porta do agente (3.43): um agente de IA pode mexer nos dados enquanto esta tela está aberta. A cada poucos
  // segundos, com a janela à vista, pergunta ao servidor "mudou algo depois da batida N?" (uma conta em memória,
  // sem ler a pasta). Mudou: relê e avisa o que o agente fez, com Desfazer. Com a porta desligada, pergunta bem menos.
  useEffect(() => {
    let vivo = true;
    let relogio: ReturnType<typeof setTimeout> | null = null;
    let batida: number | null = null;
    interface Batida { n: number; id: string; agente: string; resumo: string; caixa?: "pergunta" | "proposta" }
    const desfazer = async (id: string) => {
      try {
        await req("/api/agente/atividade", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "desfazer", id }) });
        await recarregar();
        sonner("Desfeito. Ficou como estava antes do agente.", { duration: 3200 });
      } catch (e) {
        sonner.error((e as Error).message, { duration: 7000 });
      }
    };
    let olhando = false;
    let logo = false;
    const olhar = async () => {
      olhando = true;
      logo = false;
      let espera = 4000;
      // A primeira batida é só o ponto de partida e é pedida já ao abrir, antes de os dados chegarem: o que o
      // agente fizer enquanto a tela carrega também é visto (relê à toa, no pior caso), em vez de passar em branco.
      if (batida === null || (document.visibilityState === "visible" && ref.current)) {
        try {
          const p = await req<{ ligado: boolean; n: number; novas: Batida[] }>(`/api/agente/atividade?depois=${batida ?? 2147483647}`);
          if (!vivo) return;
          if (!p.ligado) espera = 30000;
          if (batida === null) batida = p.n;
          else if (p.n !== batida && pendentes.current === 0 && ref.current) {
            batida = p.n;
            await recarregar();
            window.dispatchEvent(new CustomEvent("nexo:agente-mexeu"));
            // o que ficou esperando o dono (pergunta, proposta) não tem o que desfazer: o aviso leva à caixa do agente (3.45)
            const verACaixa = { label: "Ver", onClick: () => window.dispatchEvent(new CustomEvent("nexo:ver-agente")) };
            const esperando = p.novas.filter((b) => b.caixa);
            if (esperando.length === 1) {
              const b = esperando[0];
              sonner(b.caixa === "pergunta" ? `${b.agente} deixou uma pergunta para você` : `${b.agente} propôs uma mudança`, {
                description: b.resumo.replace(/^Perguntou ao dono: /, ""), duration: 12000, action: verACaixa,
              });
            } else if (esperando.length > 1) {
              sonner(`${esperando[esperando.length - 1].agente} deixou ${esperando.length} itens esperando você`, { duration: 12000, action: verACaixa });
            }
            const novas = p.novas.filter((b) => !b.caixa);
            if (novas.length === 1) {
              sonner(`${novas[0].agente}: ${novas[0].resumo}`, { duration: 9000, action: { label: "Desfazer", onClick: () => void desfazer(novas[0].id) } });
            } else if (novas.length > 1) {
              sonner(`${novas[novas.length - 1].agente} fez ${novas.length} mudanças`, {
                description: novas.slice(-3).map((b) => b.resumo).join(" · "), duration: 9000,
                action: { label: "Ver", onClick: () => window.dispatchEvent(new CustomEvent("nexo:ver-agente")) },
              });
            }
          }
        } catch {
          espera = 15000; // servidor fora do ar: tenta de novo com calma
        }
      }
      olhando = false;
      if (vivo) relogio = setTimeout(olhar, logo ? 300 : espera);
    };
    relogio = setTimeout(olhar, 0);
    // a porta acabou de ser ligada ou desligada na tela: não espera o próximo intervalo (que, desligada, é longo)
    const aoMudarAPorta = () => {
      if (olhando) { logo = true; return; }
      if (relogio) clearTimeout(relogio);
      relogio = setTimeout(olhar, 300);
    };
    window.addEventListener("nexo:agente-porta", aoMudarAPorta);
    return () => {
      vivo = false;
      window.removeEventListener("nexo:agente-porta", aoMudarAPorta);
      if (relogio) clearTimeout(relogio);
    };
  }, [recarregar]);

  const falha = useCallback(
    async (e: unknown) => {
      const err = e as Error & { status?: number };
      toast(err.status === 409 ? `${err.message} Os dados foram relidos da pasta: confira e faça de novo.` : err.message, "erro");
      if (err.status === 409) await recarregar();
    },
    [recarregar, toast],
  );

  /** Conflito (409): relê a pasta e devolve true para quem vai tentar de novo sobre a versão nova. */
  const releuDepoisDoConflito = useCallback(
    async (e: unknown) => {
      if ((e as { status?: number }).status !== 409) return false;
      await recarregar();
      return true;
    },
    [recarregar],
  );

  const gravarTarefa = useCallback(async (t: Tarefa, revEsperada: number | null) => {
    const salva = await req<Tarefa>(`/api/tarefas/${t.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tarefa: t, revEsperada }),
    });
    const comSalva = (d: Dados): Dados => ({
      ...d,
      tarefas: d.tarefas.some((x) => x.id === salva.id) ? d.tarefas.map((x) => (x.id === salva.id ? salva : x)) : [...d.tarefas, salva],
    });
    // A referência muda já, sem esperar o próximo render: quem gravar a mesma tarefa logo em
    // seguida (ex.: aplicar várias propostas do bloco de notas) precisa da rev nova, senão leva 409.
    if (ref.current) ref.current = comSalva(ref.current);
    setDados((d) => (d ? comSalva(d) : d));
    return salva;
  }, []);

  const criarTarefa = useCallback(
    (t: Tarefa) =>
      enfileirar(`t:${t.id}`, async () => {
        try {
          return await gravarTarefa(normalizarTarefa(t), null);
        } catch (e) {
          await falha(e);
          return null;
        }
      }),
    [enfileirar, falha, gravarTarefa],
  );

  const atualizarTarefa = useCallback(
    (id: string, fn: (t: Tarefa) => Tarefa, opcoes?: { repetir?: boolean }) =>
      enfileirar(`t:${id}`, async () => {
        const atual = ref.current?.tarefas.find((x) => x.id === id);
        if (!atual) return null;
        try {
          return await gravarTarefa(fn(structuredClone(atual)), atual.rev);
        } catch (e) {
          if (opcoes?.repetir === false || !(await releuDepoisDoConflito(e))) {
            await falha(e);
            return null;
          }
        }
        const nova = ref.current?.tarefas.find((x) => x.id === id);
        if (!nova) {
          toast("Esta tarefa não está mais na pasta (foi excluída em outro lugar).", "erro");
          return null;
        }
        try {
          const salva = await gravarTarefa(fn(structuredClone(nova)), nova.rev);
          toast(AVISO_REAPLICADO, "info");
          return salva;
        } catch (e) {
          await falha(e);
          return null;
        }
      }),
    [enfileirar, falha, gravarTarefa, releuDepoisDoConflito, toast],
  );

  const atualizarComVolta = useCallback(
    async (id: string, fn: (t: Tarefa) => Tarefa, texto: string) => {
      const antes = ref.current?.tarefas.find((x) => x.id === id);
      if (!antes) return null;
      const copia = structuredClone(antes);
      const depois = await atualizarTarefa(id, fn);
      if (!depois) return null;
      oferecerDesfazer(texto, async () => {
        const atual = ref.current?.tarefas.find((x) => x.id === id);
        if (!atual) {
          toast("Essa tarefa não está mais aqui (foi para a lixeira?).", "erro");
          return false;
        }
        if (atual.rev !== depois.rev) {
          toast("A tarefa mudou depois disso. Desfaça à mão para não perder a mudança mais nova.", "erro");
          return false;
        }
        return !!(await atualizarTarefa(id, (x) => ({ ...copia, rev: x.rev }), { repetir: false }));
      }, { tipo: "info" });
      return depois;
    },
    [atualizarTarefa, toast],
  );

  const dadosAtuais = useCallback(() => ref.current, []);

  const restaurarTarefa = useCallback(
    async (arquivo: string) => {
      try {
        const volta = await req<Tarefa>("/api/lixeira", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ arquivo }),
        });
        setDados((d) => (d ? { ...d, tarefas: [...d.tarefas.filter((t) => t.id !== volta.id), volta] } : d));
        if (ref.current) ref.current = { ...ref.current, tarefas: [...ref.current.tarefas.filter((t) => t.id !== volta.id), volta] };
        atualizarMarca();
        return volta;
      } catch (e) {
        await falha(e);
        return null;
      }
    },
    [falha, atualizarMarca],
  );

  const excluirTarefa = useCallback(
    async (id: string, extra?: { texto?: string; aoDesfazer?: () => Promise<unknown>; semAviso?: boolean }) => {
      try {
        const r = await req<{ arquivo?: string | null }>(`/api/tarefas/${id}`, { method: "DELETE" });
        setDados((d) => (d ? { ...d, tarefas: d.tarefas.filter((t) => t.id !== id) } : d));
        if (ref.current) ref.current = { ...ref.current, tarefas: ref.current.tarefas.filter((t) => t.id !== id) };
        atualizarMarca();
        if (extra?.semAviso) return r.arquivo || true;
        if (r.arquivo) {
          const arquivo = r.arquivo;
          oferecerDesfazer(extra?.texto ?? "Tarefa movida para a lixeira.", async () => {
            if (!(await restaurarTarefa(arquivo))) return false;
            await extra?.aoDesfazer?.();
            return true;
          });
          return arquivo;
        }
        toast("Tarefa movida para a lixeira (dá pra restaurar em Configurações).");
        return true;
      } catch (e) {
        await falha(e);
        return false;
      }
    },
    [falha, toast, restaurarTarefa, atualizarMarca],
  );

  const salvarColecao = useCallback(
    <T,>(nome: "categorias" | "links" | "pessoas" | "times" | "notas" | "modelos" | "paginas" | "jornada" | "assuntos" | "prompts" | "conversas" | "assistente", fn: (items: T[]) => T[]) =>
      enfileirar(nome, async () => {
        // Duas voltas no máximo: se a lista mudou em outro lugar (409), relê a pasta e aplica `fn` de novo sobre a
        // versão nova. As funções de mudança das coleções partem sempre da lista que recebem, então isso é seguro.
        for (let volta = 0; volta < 2; volta++) {
          const d = ref.current;
          if (!d) return false;
          // coleção que o servidor ainda não mandou (dados lidos antes de ela existir) vale como vazia
          const col = (d[nome] ?? { rev: 0, items: [] }) as unknown as { rev: number; items: T[] };
          if (col.rev < 0) {
            toast(`O arquivo ${nome}.json não pôde ser lido. Corrija antes de editar.`, "erro");
            return false;
          }
          try {
            const nova = await req<{ rev: number; items: T[] }>(`/api/${nome}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ items: fn(structuredClone(col.items)), revEsperada: col.rev }),
            });
            // Mesma razão da tarefa: a rev nova tem que valer para a próxima gravação da fila.
            if (ref.current) ref.current = { ...ref.current, [nome]: nova } as Dados;
            setDados((dd) => (dd ? ({ ...dd, [nome]: nova } as Dados) : dd));
            if (volta > 0) toast(AVISO_REAPLICADO, "info");
            return true;
          } catch (e) {
            if (volta > 0 || !(await releuDepoisDoConflito(e))) {
              await falha(e);
              return false;
            }
          }
        }
        return false;
      }),
    [enfileirar, falha, releuDepoisDoConflito, toast],
  );

  const salvarCategorias = useCallback(
    (fn: (items: Categoria[]) => Categoria[]) => salvarColecao<Categoria>("categorias", fn),
    [salvarColecao],
  );
  const salvarLinks = useCallback(
    (fn: (items: LinkDoc[]) => LinkDoc[]) => salvarColecao<LinkDoc>("links", fn),
    [salvarColecao],
  );
  const salvarPessoas = useCallback(
    (fn: (items: Pessoa[]) => Pessoa[]) => salvarColecao<Pessoa>("pessoas", fn),
    [salvarColecao],
  );
  const salvarTimes = useCallback(
    (fn: (items: Time[]) => Time[]) => salvarColecao<Time>("times", fn),
    [salvarColecao],
  );

  const salvarNotas = useCallback(
    (fn: (items: Nota[]) => Nota[]) => salvarColecao<Nota>("notas", fn),
    [salvarColecao],
  );

  const salvarModelos = useCallback(
    (fn: (items: Modelo[]) => Modelo[]) => salvarColecao<Modelo>("modelos", fn),
    [salvarColecao],
  );

  const salvarJornada = useCallback(
    (fn: (items: ItemDaJornada[]) => ItemDaJornada[]) => salvarColecao<ItemDaJornada>("jornada", fn),
    [salvarColecao],
  );

  const salvarPaginas = useCallback(
    (fn: (items: Pagina[]) => Pagina[]) => salvarColecao<Pagina>("paginas", fn),
    [salvarColecao],
  );

  const salvarAssuntos = useCallback(
    (fn: (items: AssuntoParaFalar[]) => AssuntoParaFalar[]) => salvarColecao<AssuntoParaFalar>("assuntos", fn),
    [salvarColecao],
  );

  const salvarPrompts = useCallback(
    (fn: (items: PromptGuardado[]) => PromptGuardado[]) => salvarColecao<PromptGuardado>("prompts", fn),
    [salvarColecao],
  );

  const salvarConversas = useCallback(
    (fn: (items: Conversa[]) => Conversa[]) => salvarColecao<Conversa>("conversas", fn),
    [salvarColecao],
  );
  const salvarAssistente = useCallback(
    (fn: (items: ItemDoAssistente[]) => ItemDoAssistente[]) => salvarColecao<ItemDoAssistente>("assistente", fn),
    [salvarColecao],
  );

  const enviarArquivo = useCallback(
    async (f: File) => {
      const fd = new FormData();
      fd.append("arquivo", f);
      try {
        return await req<{ arquivo: string; nomeArquivo: string; tamanho: number }>("/api/arquivos", {
          method: "POST",
          body: fd,
        });
      } catch (e) {
        await falha(e);
        return null;
      }
    },
    [falha],
  );

  // Vídeo é grande: XMLHttpRequest (e não fetch) porque é o que avisa o quanto já subiu.
  const enviarMidia = useCallback(
    (f: File, aoProgresso?: (parte: number) => void) =>
      new Promise<{ arquivo: string; nomeArquivo: string; tamanho: number } | null>((resolver) => {
        const x = new XMLHttpRequest();
        x.open("POST", `/api/midia?nome=${encodeURIComponent(f.name)}`);
        x.setRequestHeader("Content-Type", "application/octet-stream");
        x.upload.onprogress = (e) => { if (e.lengthComputable) aoProgresso?.(e.loaded / e.total); };
        const erro = (mensagem: string) => { toast(mensagem, "erro"); resolver(null); };
        x.onerror = () => erro("Não consegui enviar o vídeo. Confira se o Nexo continua aberto e tente de novo.");
        x.onload = () => {
          let r: { erro?: string; arquivo?: string; nomeArquivo?: string; tamanho?: number } = {};
          try { r = JSON.parse(x.responseText); } catch {}
          if (x.status >= 200 && x.status < 300 && r.arquivo) resolver({ arquivo: r.arquivo, nomeArquivo: r.nomeArquivo ?? f.name, tamanho: r.tamanho ?? f.size });
          else erro(r.erro || `Não consegui enviar o vídeo (erro ${x.status}).`);
        };
        x.send(f);
      }),
    [toast],
  );

  const configurarPasta = useCallback(
    async (dir: string) => {
      try {
        await req("/api/config", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dataDir: dir }),
        });
        await recarregar();
        toast("Pasta de dados configurada.");
        return true;
      } catch (e) {
        toast((e as Error).message, "erro");
        return false;
      }
    },
    [recarregar, toast],
  );

  // Dados de exemplo (3.22): o servidor troca a pasta que o app mostra; aqui as preferências que falam de dados
  // (recentes, lembretes adiados...) são postas de lado na ida e devolvidas na volta.
  const trocarExemplo = useCallback(
    async (acao: "entrar" | "sair") => {
      try {
        await req("/api/exemplo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao }) });
        if (acao === "entrar") porPrefsDeLado();
        else trazerPrefsDeVolta();
        await recarregar();
        toast(acao === "entrar" ? "Você está no exemplo. Mexa à vontade: nada daqui vai para os seus dados." : "De volta aos seus dados.", "info");
        return true;
      } catch (e) {
        toast((e as Error).message, "erro");
        return false;
      }
    },
    [recarregar, toast],
  );
  const entrarNoExemplo = useCallback(() => trocarExemplo("entrar"), [trocarExemplo]);
  const sairDoExemplo = useCallback(() => trocarExemplo("sair"), [trocarExemplo]);

  return (
    <Contexto.Provider
      value={{
        estado, dados, erro, recarregar, criarTarefa, atualizarTarefa, atualizarComVolta, dadosAtuais, excluirTarefa, restaurarTarefa,
        salvarCategorias, salvarLinks, salvarPessoas, salvarTimes, salvarNotas, salvarModelos, salvarPaginas, salvarJornada, salvarAssuntos, salvarPrompts, salvarConversas, salvarAssistente, enviarArquivo, enviarMidia, toast, configurarPasta, entrarNoExemplo, sairDoExemplo, gravando, ultimaGravacao,
      }}
    >
      {children}
    </Contexto.Provider>
  );
}
