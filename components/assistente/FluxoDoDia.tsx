"use client";

// O fluxo do dia com o Copilot (3.36; três momentos desde a 3.37), em três etapas numa tela só:
//   1. O que mudou: o app lista as tarefas por que vale perguntar; "nada mudou" e "concluí" gravam na hora,
//      uma frase vai para o Copilot.
//   2. Copilot: copiar o prompt, colar a resposta.
//   3. Conferir e aplicar: as atualizações (um registro por tarefa) e o plano, lado a lado.
// O `momento` muda o que é perguntado, o prompt e o que o plano quer dizer:
//   - "manha" (começar o dia): o plano de hoje. Com um fechamento do dia anterior, dá para começar pelo que foi
//     deixado, sem o Copilot.
//   - "durante" (aconteceu uma coisa): o resto do dia. O que estava no plano e não cabe mais sai do foco de hoje.
//   - "fim" (fechar o dia): o que vai para o próximo dia de trabalho e a daily; o resultado é o fechamento.
// A lógica é de lib/dia.ts e lib/fechar-dia.ts. Nada do que o Copilot propõe é gravado antes do botão da etapa 3;
// concluir um passo e mudar o status vêm desmarcados. O que é escrito fica guardado no navegador até virar registro.

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, CircleCheck, Eye, MoonStar, Sunrise, TriangleAlert } from "lucide-react";
import { PassosDoCopilot, PreviaDoAssistente, useAplicarEmTarefas, useMarcadas } from "@/components/assistentes/Janela";
import { BotaoMenuTarefa, useAcoesTarefa } from "@/components/MenuTarefa";
import { useNexo } from "@/components/Provider";
import { abrirFecharDia, abrirPlanejarDia } from "@/components/Shell";
import { PontoCor, PrazoTag, StatusBadge } from "@/components/comum";
import { tarefasParaEscolher } from "@/components/links/SeletorDeTarefas";
import { SeloCopilot } from "@/components/tarefa/Copilot";
import { useHoje } from "@/components/useHoje";
import { useLembretes } from "@/components/useLembretes";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/command";
import { Textarea } from "@/components/ui/input";
import { somarDias } from "@/components/ui/data";
import { itemRemovivel } from "@/lib/animacoes";
import { enumerar, plural } from "@/lib/assistente";
import {
  type ItemParaConferir, type MomentoDoDia, type PlanoDoDia, type PromptDoDia, type Replanejamento, comAtualizacaoDoDia, comFocoDoPlano, lerDia, oQuePerguntar, passosQueJaEstao,
  planoAplicado, planoRefeito, promptDia, replanejamento, semFocoDeHoje,
} from "@/lib/dia";
import { fechamentoAplicado, fechamentoDeAntes, itensDeixados, planoDoFechamento } from "@/lib/fechar-dia";
import { proximoDiaDeTrabalho } from "@/lib/fechamento";
import { lerJornada } from "@/lib/jornada";
import type { Gravidade } from "@/lib/lembretes";
import { ROTINA_PADRAO, useRotina } from "@/lib/preferencias";
import { nomeDoDia } from "@/lib/semana";
import { type Tarefa, STATUS_ABERTOS, agoraISO, dataCurta } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { DeixadoNoFechamento } from "./Deixado";
import { Etapa, type NumeroDaEtapa } from "./Etapa";
import { AtualizacoesDaPrevia, PlanoDaPrevia, chaveDoStatus } from "./Previa";
import { useMarcarDia } from "./useHabito";
import { type PedidoDeMomento, useFechamentoDoDia, usePlanoDoDia, useRascunhoDoDia } from "./plano";

/** Quantas tarefas a lista de conferir mostra de início; o resto abre com "Mostrar mais". */
const MAX_LINHAS = 6;

const PONTO: Record<Gravidade, string> = { critico: "bg-destructive", atencao: "bg-alerta", info: "bg-muted-foreground/50" };
const SEM_REPLANO: Replanejamento = { feitas: [], saem: [] };

/** Como o fluxo terminou: com um plano de hoje (novo ou refeito), com o dia fechado, ou só com as atualizações guardadas. */
export type FimDoFluxo = "plano" | "fechado" | "atualizado";

interface Textos {
  titulo: string; ajuda: (proximo: string) => string; tudoEmDia: string; semNada: string; soPlano: string; rodapeSemNada: string;
  oQueVolta: (proximo: string) => string; aplicar: string; desfeito: string; campoLivre: string; exemploLivre: string;
}

const TEXTOS: Record<MomentoDoDia, Textos> = {
  manha: {
    titulo: "O que mudou?",
    ajuda: () => "O Nexo só sabe o que está escrito nele. Diga em uma frase o que mudou em cada tarefa: o Copilot organiza isso em registros e monta o plano de hoje já com as novidades.",
    tudoEmDia: "Nenhuma tarefa parece desatualizada. Se aconteceu algo, conte abaixo.",
    semNada: "Nada para contar: só o plano de hoje",
    soPlano: "Só planejar o dia",
    rodapeSemNada: "Sem nada para contar, o Copilot só monta o plano de hoje.",
    oQueVolta: () => "As atualizações de cada tarefa e o plano de hoje, para você conferir antes de valer.",
    aplicar: "Aplicar e começar o dia",
    desfeito: "Dia começado",
    campoLivre: "Mais alguma coisa que aconteceu?",
    exemploLivre: "Uma conversa de corredor, um pedido novo, algo de uma tarefa que não está na lista...",
  },
  durante: {
    titulo: "O que aconteceu?",
    ajuda: () => "Conte o que aconteceu, na tarefa ou solto no campo de baixo. O Copilot atualiza a tarefa e refaz o plano só com o que falta do dia.",
    tudoEmDia: "Nenhuma tarefa do plano em aberto. Se aconteceu algo, conte abaixo.",
    semNada: "Nada para contar: só o resto do dia",
    soPlano: "Só replanejar o resto do dia",
    rodapeSemNada: "Sem nada para contar, o Copilot só refaz o resto do dia.",
    oQueVolta: () => "As atualizações de cada tarefa e o plano do que falta do dia, para você conferir antes de valer.",
    aplicar: "Aplicar e seguir o dia",
    desfeito: "Dia atualizado",
    campoLivre: "Aconteceu uma coisa?",
    exemploLivre: "Uma resposta que chegou, um pedido que apareceu, uma reunião marcada para hoje...",
  },
  fim: {
    titulo: "O que aconteceu hoje?",
    ajuda: (p) => `Antes de fechar, conte o que andou e ainda não está escrito. O Copilot atualiza as tarefas, separa o que vai para ${p} e escreve a daily.`,
    tudoEmDia: "As tarefas de hoje já têm registro. Se faltou algo, conte abaixo.",
    semNada: "Nada para contar: só o fechamento",
    soPlano: "Só fechar o dia",
    rodapeSemNada: "Sem nada para contar, o Copilot fecha o dia com o que já está registrado.",
    oQueVolta: (p) => `As atualizações de cada tarefa, o que vai para ${p} e a daily, para você conferir antes de valer.`,
    aplicar: "Aplicar e fechar o dia",
    desfeito: "Dia fechado",
    campoLivre: "Mais alguma coisa de hoje?",
    exemploLivre: "O que andou e não ficou escrito, o que apareceu de última hora, o que travou...",
  },
};

export function FluxoDoDia({
  momento, plano, inicio, aoTerminar,
}: {
  momento: MomentoDoDia;
  /** O plano de hoje como está guardado (durante o dia e no fim dele). */
  plano: PlanoDoDia | null;
  /** Como a tela foi aberta: com uma tarefa de que contar, ou direto no Copilot (o campo rápido do plano). */
  inicio?: Pick<PedidoDeMomento, "tarefaId" | "direto">;
  aoTerminar: (como: FimDoFluxo) => void;
}) {
  const { dados, dadosAtuais, toast } = useNexo();
  const hoje = useHoje();
  const { lembretes } = useLembretes();
  const acoes = useAcoesTarefa();
  const aplicarEmTarefas = useAplicarEmTarefas();
  const marcarDia = useMarcarDia();
  const { guardar } = usePlanoDoDia();
  const { fechamento, guardar: guardarFechamento } = useFechamentoDoDia();
  const { setRotina } = useRotina();
  const { rascunho, mudar, falhou } = useRascunhoDoDia();
  const marc = useMarcadas();
  const [etapa, setEtapa] = useState<NumeroDaEtapa>(1);
  const [base, setBase] = useState<PromptDoDia | null>(null);
  const [verTodas, setVerTodas] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const txt = TEXTOS[momento];

  const tarefas = useMemo(() => dados?.tarefas ?? [], [dados?.tarefas]);
  const categorias = dados?.categorias.items ?? [];
  const pessoas = dados?.pessoas?.items ?? [];
  const cor = (t?: Tarefa) => categorias.find((c) => c.id === t?.categoriaId)?.cor;
  const tarefa = (id: string) => tarefas.find((t) => t.id === id);
  const jornada = useMemo(() => lerJornada(dados?.jornada), [dados?.jornada]);
  // "amanhã" quando o próximo dia de trabalho é o dia seguinte; senão, o nome do dia ("segunda-feira")
  const proximo = useMemo(() => proximoDiaDeTrabalho(hoje, jornada.config.diasDeTrabalho), [hoje, jornada]);
  const nomeDoProximo = proximo === somarDias(hoje, 1) ? "amanhã" : nomeDoDia(proximo);

  // de manhã: o que foi deixado ao fechar o dia anterior
  const deixado = momento === "manha" ? fechamentoDeAntes(fechamento, hoje) : null;
  const deixados = useMemo(() => itensDeixados(deixado, tarefas), [deixado, tarefas]);

  // ---- etapa 1: por quais tarefas perguntar ----
  const doApp = useMemo(() => oQuePerguntar(momento, tarefas, lembretes, hoje, plano), [momento, tarefas, lembretes, hoje, plano]);
  const linhas = useMemo(() => {
    const ids = new Set(doApp.map((i) => i.tarefa.id));
    // o que o usuário escolheu contar, ou já tinha escrito, continua na lista mesmo que o app não pergunte mais
    const extras: ItemParaConferir[] = [...new Set([...rascunho.escolhidas, ...Object.keys(rascunho.textos)])]
      .filter((id) => !ids.has(id))
      .map((id) => tarefas.find((t) => t.id === id))
      .filter((t): t is Tarefa => !!t && STATUS_ABERTOS.includes(t.status))
      .map((t) => ({ tarefa: t, gravidade: "info" as const, motivos: ["Você escolheu contar sobre esta tarefa"], emDia: true }));
    const todas = [...doApp, ...extras];
    // a tarefa com que a tela foi aberta vem na frente
    return inicio?.tarefaId ? [...todas.filter((l) => l.tarefa.id === inicio.tarefaId), ...todas.filter((l) => l.tarefa.id !== inicio.tarefaId)] : todas;
  }, [doApp, rascunho.escolhidas, rascunho.textos, tarefas, inicio?.tarefaId]);
  const textoDe = (id: string) => rascunho.textos[id] ?? "";
  const respondidas = linhas.filter((l) => textoDe(l.tarefa.id).trim());
  const visiveis = verTodas ? linhas : linhas.filter((l, i) => i < MAX_LINHAS || textoDe(l.tarefa.id).trim() || rascunho.escolhidas.includes(l.tarefa.id));
  const escondidas = linhas.length - visiveis.length;
  const temOQueContar = respondidas.length > 0 || !!rascunho.outras.trim();
  const outrasTarefas = useMemo(
    () => tarefasParaEscolher(tarefas).filter((t) => STATUS_ABERTOS.includes(t.status) && !linhas.some((l) => l.tarefa.id === t.id)).map((t) => ({ valor: t.id, rotulo: t.titulo })),
    [tarefas, linhas],
  );

  const escrever = (id: string, texto: string) => mudar((r) => ({ ...r, textos: { ...r.textos, [id]: texto } }));
  const esquecer = (id: string) =>
    mudar((r) => {
      const { [id]: _fora, ...textos } = r.textos;
      return { ...r, textos, escolhidas: r.escolhidas.filter((x) => x !== id) };
    });
  const nadaMudou = async (t: Tarefa) => {
    if (await acoes.conferir(t)) esquecer(t.id);
  };
  const conclui = async (t: Tarefa) => {
    if (await acoes.mudarStatus(t, "concluida")) esquecer(t.id);
  };

  // ---- etapa 2: a foto do prompt ----
  function montar(): PromptDoDia | null {
    const d = dadosAtuais();
    if (!d) return null;
    const agora = new Date();
    const motivos: Record<string, readonly string[]> = {};
    for (const l of linhas) motivos[l.tarefa.id] = l.motivos;
    return promptDia({
      tarefas: d.tarefas, categorias: d.categorias.items, jornada: lerJornada(d.jornada), contei: rascunho.textos, outras: rascunho.outras, motivos, hoje,
      agoraMin: agora.getHours() * 60 + agora.getMinutes(), momento, plano,
      deixado: deixado && deixados.length ? { data: deixado.data, itens: deixados } : null,
    });
  }
  const contado = (p: PromptDoDia | null) => (p ? JSON.stringify([p.base.contei, p.base.outras, p.base.ref]) : "");
  function irAoCopilot() {
    const novo = montar();
    if (!novo) return;
    // se o que foi contado mudou, a resposta colada antes já não vale
    if (base && contado(base) !== contado(novo) && rascunho.resposta) {
      mudar((r) => ({ ...r, resposta: "" }));
      marc.definir([]);
    }
    setBase(novo);
    setEtapa(2);
  }
  // ao abrir: retoma uma resposta já colada neste mesmo momento (F5, troca de tela), ou começa pelo que foi pedido
  const abriu = useRef(false);
  useEffect(() => {
    if (abriu.current || !dados) return;
    abriu.current = true;
    if (rascunho.momento !== momento) {
      // a resposta colada é de um prompt de outro momento do dia: não serve aqui. As frases continuam.
      mudar((r) => ({ ...r, momento, resposta: "" }));
    } else if (rascunho.resposta.trim()) {
      const novo = montar();
      if (!novo) return;
      setBase(novo);
      const l = lerDia(rascunho.resposta, novo.base, dados.tarefas, novo.prompt);
      marcarDeInicio(l.ok ? l : null);
      setEtapa(l.ok ? 3 : 2);
      return;
    }
    if (inicio?.tarefaId) {
      const id = inicio.tarefaId;
      mudar((r) => ({ ...r, escolhidas: [...new Set([...r.escolhidas, id])] }));
      // o campo da tarefa pedida já fica pronto para escrever
      requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(`[data-slot=conferir-item][data-tarefa="${CSS.escape(id)}"] textarea`)?.focus());
    }
    if (inicio?.direto && (rascunho.outras.trim() || Object.values(rascunho.textos).some((t) => t.trim()))) irAoCopilot();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados]);

  // ---- etapa 3: a leitura ----
  const leitura = useMemo(
    () => (base && rascunho.resposta.trim() ? lerDia(rascunho.resposta, base.base, tarefas, base.prompt) : null),
    [base, rascunho.resposta, tarefas],
  );
  const replano = useMemo(
    () => (momento === "durante" && leitura?.ok ? replanejamento(plano, leitura, tarefas, hoje) : SEM_REPLANO),
    [momento, leitura, plano, tarefas, hoje],
  );
  function marcarDeInicio(l: ReturnType<typeof lerDia> | null) {
    if (!l?.ok) { marc.definir([]); return; }
    const d = dadosAtuais();
    marc.definir([
      ...l.atualizacoes.map((a) => a.chave),
      ...l.atualizacoes.flatMap((a) => {
        const t = d?.tarefas.find((x) => x.id === a.tarefaId);
        const ja = t ? passosQueJaEstao(t, a, d?.pessoas?.items ?? []) : [];
        return a.passos.map((p) => p.chave).filter((c) => !ja.includes(c));
      }),
      ...l.plano.map((p) => p.chave),
      // replanejar é trocar o plano: o que o plano novo não traz sai, a não ser que o usuário desmarque
      ...(momento === "durante" ? replanejamento(plano, l, d?.tarefas ?? [], hoje).saem.map((x) => x.chave) : []),
    ]);
  }
  function mudarResposta(texto: string) {
    mudar((r) => ({ ...r, resposta: texto, momento }));
    const l = base && texto.trim() ? lerDia(texto, base.base, dadosAtuais()?.tarefas ?? [], base.prompt) : null;
    marcarDeInicio(l);
    if (l?.ok) setEtapa(3);
  }

  const atualizacoes = leitura?.ok ? leitura.atualizacoes : [];
  const itensDoPlano = leitura?.ok ? leitura.plano : [];
  const atualizacoesMarcadas = atualizacoes.filter((a) => marc.tem(a.chave));
  const planoMarcado = itensDoPlano.filter((p) => marc.tem(p.chave));
  const saemMarcadas = replano.saem.filter((x) => marc.tem(x.chave));
  const concluidosMarcados = atualizacoesMarcadas.reduce((n, a) => n + a.concluidos.filter((c) => marc.tem(c.chave)).length, 0);
  const statusMarcados = atualizacoesMarcadas.filter((a) => a.status && marc.tem(chaveDoStatus(a))).length;
  const mexeNoPlano = planoMarcado.length > 0 || saemMarcadas.length > 0;
  // fechar o dia sempre tem o que guardar (o próprio fechamento); nos outros momentos, é preciso marcar algo
  const nadaMarcado = momento !== "fim" && !atualizacoesMarcadas.length && !mexeNoPlano;

  async function aplicar() {
    if (!leitura?.ok || !base || nadaMarcado || aplicando) return;
    setAplicando(true);
    const porTarefa = new Map<string, ((t: Tarefa) => Tarefa)[]>();
    const por = (id: string, fn: (t: Tarefa) => Tarefa) => porTarefa.set(id, [...(porTarefa.get(id) ?? []), fn]);
    const agora = agoraISO();
    for (const a of atualizacoesMarcadas) {
      const escolhas = {
        passos: a.passos.filter((p) => marc.tem(p.chave)).map((p) => p.chave),
        concluidos: a.concluidos.filter((c) => marc.tem(c.chave)).map((c) => c.chave),
        status: marc.tem(chaveDoStatus(a)),
      };
      // as anotações do registro são o que o usuário escreveu, como escreveu
      const escrito = a.deOutras ? base.base.outras : base.base.contei[a.tarefaId] ?? "";
      por(a.tarefaId, (t) => comAtualizacaoDoDia(t, a, escolhas, escrito, pessoas, hoje, agora, momento));
    }
    // o foco é do dia do plano: hoje, ou o próximo dia de trabalho quando o dia está sendo fechado
    const diaDoFoco = momento === "fim" ? base.base.proximo : hoje;
    for (const p of planoMarcado) por(p.tarefaId, (t) => comFocoDoPlano(t, diaDoFoco));
    for (const x of saemMarcadas) por(x.tarefaId, (t) => semFocoDeHoje(t, hoje));
    const partes = [
      atualizacoesMarcadas.length ? plural(atualizacoesMarcadas.length, "atualização", "atualizações") : "",
      planoMarcado.length ? (momento === "fim" ? `${plural(planoMarcado.length, "tarefa", "tarefas")} para ${nomeDoProximo}` : `plano com ${plural(planoMarcado.length, "tarefa", "tarefas")}`) : "",
      saemMarcadas.length ? `${plural(saemMarcadas.length, "tarefa", "tarefas")} fora do foco de hoje` : "",
    ].filter(Boolean);
    const r = await aplicarEmTarefas(
      [...porTarefa].map(([id, fns]) => ({ id, fn: (t: Tarefa) => fns.reduce((x, f) => f(x), t) })),
      partes.length ? `${txt.desfeito}: ${enumerar(partes)}.` : `${txt.desfeito}.`,
    );
    setAplicando(false);
    if (r.falhas) {
      toast(r.falhas === 1 ? "Uma tarefa não pôde ser gravada. Tente aplicar de novo." : `${r.falhas} tarefas não puderam ser gravadas. Tente aplicar de novo.`, "erro");
      return;
    }
    const depois = dadosAtuais()?.tarefas ?? tarefas;
    if (momento === "fim") {
      guardarFechamento(fechamentoAplicado(leitura, base.base, planoMarcado, agora));
      marcarDia("fechou");
    } else if (momento === "durante" && mexeNoPlano) guardar(planoRefeito(plano, leitura, base.base, planoMarcado, saemMarcadas, depois, agora));
    else if (momento === "manha" && planoMarcado.length) {
      guardar(planoAplicado(leitura, base.base, planoMarcado, agora));
      setRotina((x) => ({ ...ROTINA_PADRAO, ...x, ultimoPlanejamento: hoje }));
      marcarDia("planejou");
    }
    // o que virou registro sai do rascunho; o que não virou continua guardado na tela
    const viraram = new Set(atualizacoesMarcadas.filter((a) => !a.deOutras).map((a) => a.tarefaId));
    const outrasVirou = atualizacoesMarcadas.some((a) => a.deOutras);
    mudar((x) => ({
      textos: Object.fromEntries(Object.entries(x.textos).filter(([id]) => !viraram.has(id))),
      escolhidas: x.escolhidas.filter((id) => !viraram.has(id)),
      outras: outrasVirou ? "" : x.outras,
      resposta: "",
      momento: "manha",
    }));
    setBase(null);
    setEtapa(1);
    marc.definir([]);
    const como: FimDoFluxo = momento === "fim" ? "fechado" : momento === "durante" || planoMarcado.length ? "plano" : "atualizado";
    if (momento === "fim" && !r.feitas) toast("Dia fechado.", "ok");
    else if (momento !== "fim" && !mexeNoPlano) toast("Atualizações guardadas nas tarefas.", "ok");
    aoTerminar(como);
  }

  // de manhã, sem o Copilot: o plano de hoje é o que foi deixado ao fechar o dia anterior
  async function usarODeixado() {
    const p = planoDoFechamento(fechamento, dadosAtuais()?.tarefas ?? [], hoje);
    if (!p || !deixado || aplicando) return;
    setAplicando(true);
    const r = await aplicarEmTarefas(p.itens.map((i) => ({ id: i.tarefaId, fn: (t: Tarefa) => comFocoDoPlano(t, hoje) })), `Dia começado com o plano deixado em ${dataCurta(deixado.data)}.`);
    setAplicando(false);
    if (r.falhas) {
      toast(r.falhas === 1 ? "Uma tarefa não pôde ser gravada. Tente de novo." : `${r.falhas} tarefas não puderam ser gravadas. Tente de novo.`, "erro");
      return;
    }
    guardar(p);
    setRotina((x) => ({ ...ROTINA_PADRAO, ...x, ultimoPlanejamento: hoje }));
    marcarDia("planejou");
    if (!r.feitas) toast("Dia começado com o plano que você deixou.", "ok");
    aoTerminar("plano");
  }

  const estado = (n: NumeroDaEtapa) => (n === etapa ? "atual" : n < etapa ? "feita" : "depois");
  const resumoDa1 = temOQueContar
    ? `${plural(respondidas.length, "tarefa com novidade", "tarefas com novidade")}${rascunho.outras.trim() ? " e outras coisas" : ""}`
    : txt.semNada;
  const oQueMuda = enumerar([
    atualizacoesMarcadas.length ? plural(atualizacoesMarcadas.length, "registro novo", "registros novos") : "",
    concluidosMarcados ? plural(concluidosMarcados, "passo concluído", "passos concluídos") : "",
    statusMarcados ? plural(statusMarcados, "mudança de status", "mudanças de status") : "",
    planoMarcado.length ? plural(planoMarcado.length, `tarefa no foco de ${momento === "fim" ? nomeDoProximo : "hoje"}`, `tarefas no foco de ${momento === "fim" ? nomeDoProximo : "hoje"}`) : "",
    saemMarcadas.length ? plural(saemMarcadas.length, "tarefa fora do foco de hoje", "tarefas fora do foco de hoje") : "",
    momento === "fim" ? "o fechamento do dia guardado" : "",
  ].filter(Boolean));
  const botaoDeAplicar = momento === "fim" || mexeNoPlano ? txt.aplicar : `Guardar ${plural(atualizacoesMarcadas.length, "atualização", "atualizações")}`;

  return (
    <div data-slot="comecar-o-dia" data-momento={momento} className="flex flex-col gap-3">
      <Etapa n={1} titulo={txt.titulo} estado={estado(1)} resumo={resumoDa1} aoAbrir={() => setEtapa(1)}>
        <p className="mb-3 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">{txt.ajuda(nomeDoProximo)}</p>

        {deixado && <DeixadoNoFechamento fechamento={deixado} itens={deixados} tarefas={tarefas} aoUsar={usarODeixado} ocupado={aplicando} />}

        {linhas.length === 0 ? (
          <p data-slot="tudo-atualizado" className="flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2.5 text-[13px]">
            <CircleCheck className="size-4 shrink-0 text-sucesso" /> {txt.tudoEmDia}
          </p>
        ) : (
          <ul data-slot="conferir" className="flex flex-col">
            <AnimatePresence initial={false}>
              {visiveis.map(({ tarefa: t, gravidade, motivos, emDia }) => (
                <motion.li key={t.id} {...itemRemovivel} data-slot="conferir-item" data-tarefa={t.id} data-respondida={textoDe(t.id).trim() ? "" : undefined} className="overflow-hidden">
                  <div className="border-b py-3">
                    <div className="flex items-center gap-2">
                      <PontoCor cor={cor(t)} />
                      <Link href={`/tarefas/${t.id}`} className="min-w-0 truncate text-sm font-semibold underline-offset-2 hover:underline">{t.titulo}</Link>
                      <StatusBadge status={t.status} />
                      <PrazoTag prazo={t.prazo} className="hidden @2xl:inline-flex" />
                      <BotaoMenuTarefa tarefa={t} className="ml-auto" />
                    </div>
                    <p className="mt-0.5 flex items-start gap-1.5 text-xs leading-snug text-muted-foreground">
                      <span aria-hidden className={cn("mt-[5px] size-1.5 shrink-0 rounded-full", PONTO[gravidade])} />
                      <span className="min-w-0">{motivos.join(" · ")}</span>
                    </p>
                    <div className="mt-2 flex flex-wrap items-start gap-2">
                      <Textarea rows={1} value={textoDe(t.id)} placeholder="O que aconteceu? Uma frase basta." aria-label={`O que aconteceu em ${t.titulo}`}
                        data-slot="conferir-texto" className="min-w-56 flex-1" onChange={(e) => escrever(t.id, e.target.value)} />
                      {/* "nada mudou" só tem o que dizer de uma tarefa que o app acha desatualizada */}
                      {!emDia && <Button variant="outline" data-acao="nada-mudou" onClick={() => nadaMudou(t)}><Eye /> Nada mudou</Button>}
                      <Button variant="ghost" data-acao="concluida" onClick={() => conclui(t)}><CircleCheck /> Concluí</Button>
                    </div>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
        {escondidas > 0 && (
          <Button variant="ghost" size="sm" className="mt-2" data-acao="mostrar-mais" onClick={() => setVerTodas(true)}>
            Mostrar mais {plural(escondidas, "tarefa", "tarefas")}
          </Button>
        )}

        <div className="mt-4 grid gap-3 @3xl:grid-cols-[minmax(0,1fr)_16rem]">
          <div>
            <label htmlFor="outras-coisas" className="mb-1 block text-xs font-medium text-muted-foreground">{txt.campoLivre}</label>
            <Textarea id="outras-coisas" rows={2} value={rascunho.outras} data-slot="outras-coisas" placeholder={txt.exemploLivre}
              onChange={(e) => mudar((r) => ({ ...r, outras: e.target.value }))} />
          </div>
          {outrasTarefas.length > 0 && (
            <div>
              <span className="mb-1 block text-xs font-medium text-muted-foreground">Contar sobre outra tarefa</span>
              <Combobox valor="" aoMudar={(id) => id && mudar((r) => ({ ...r, escolhidas: [...new Set([...r.escolhidas, id])] }))} opcoes={outrasTarefas}
                placeholder="Escolher a tarefa" buscaPlaceholder="Buscar tarefa..." permitirLimpar={false} aria-label="Contar sobre outra tarefa" data-slot="contar-outra" />
            </div>
          )}
        </div>

        <div data-slot="rodape-da-etapa" className="sticky bottom-0 z-10 -mx-4 mt-4 -mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-b-xl border-t bg-card px-4 py-3">
          <p className="mr-auto text-xs text-muted-foreground" role="status">
            {falhou
              ? <span className="inline-flex items-center gap-1.5 text-alerta"><TriangleAlert className="size-3.5" /> O navegador não deixou guardar o que você escreveu. Não feche a tela antes de aplicar.</span>
              : temOQueContar ? "O que você escreve fica guardado neste navegador até virar registro." : txt.rodapeSemNada}
          </p>
          {momento === "manha" && <Button variant="ghost" data-acao="planejar-sem-copilot" onClick={() => abrirPlanejarDia()}><Sunrise /> Planejar sem o Copilot</Button>}
          {momento === "fim" && <Button variant="ghost" data-acao="fechar-sem-copilot" onClick={() => abrirFecharDia()}><MoonStar /> Fechar sem o Copilot</Button>}
          <Button data-acao="ir-ao-copilot" onClick={irAoCopilot}>{temOQueContar ? "Levar ao Copilot" : txt.soPlano} <ArrowRight /></Button>
        </div>
      </Etapa>

      <Etapa n={2} titulo="Copilot" estado={estado(2)} resumo={etapa > 2 ? "Resposta colada e lida" : "Copiar o prompt, colar a resposta"} aoAbrir={() => setEtapa(2)}>
        {base && (
          <div className="grid gap-5 @4xl:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
            <div className="flex min-w-0 flex-col gap-3">
              <PassosDoCopilot prompt={base.prompt} resposta={rascunho.resposta} aoMudarResposta={mudarResposta} erro={leitura && !leitura.ok ? leitura.erro : undefined}
                sobreOPrompt={`${plural(base.base.tarefas.length, "tarefa", "tarefas")} e a agenda de hoje`}
                depoisDeColar="Assim que a resposta é colada, a prévia abre na etapa 3." />
              <PreviaDoAssistente temResposta={!!rascunho.resposta.trim()} erro={leitura && !leitura.ok ? leitura.erro : undefined} />
            </div>
            <div data-slot="o-que-vai" className="self-start rounded-lg bg-muted/60 px-3.5 py-3 text-[13px] leading-relaxed">
              <p className="font-semibold">O que o prompt leva</p>
              <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4 text-muted-foreground">
                <li>A sua jornada de hoje, com os compromissos da rotina e o tempo livre{momento === "fim" ? `, e a de ${nomeDoProximo}` : ""}.</li>
                {momento !== "manha" && <li>{plano ? "O plano de hoje como está, com o que já foi feito" : "O foco de hoje"} e o que já está registrado de hoje.</li>}
                {momento === "manha" && deixados.length > 0 && <li>O que você deixou para hoje ao fechar o dia de {dataCurta(deixado!.data)}.</li>}
                <li>
                  {plural(base.base.tarefas.length, "tarefa aberta", "tarefas abertas")}, com prazo, prioridade e o que cada uma espera
                  {base.base.omitidas ? ` (outras ${base.base.omitidas}, menos urgentes, ficaram de fora para caber)` : ""}.
                </li>
                <li>
                  {Object.keys(base.base.contei).length
                    ? `O que você contou de ${plural(Object.keys(base.base.contei).length, "tarefa", "tarefas")}, com os passos em aberto de cada uma.`
                    : `Nenhuma novidade de tarefa: o Copilot só ${momento === "fim" ? "fecha o dia" : "planeja"}.`}
                  {base.base.outras ? " E as outras coisas que aconteceram." : ""}
                </li>
              </ul>
              <p className="mt-2.5 font-semibold">O que volta</p>
              <p className="mt-0.5 text-muted-foreground">{txt.oQueVolta(nomeDoProximo)}</p>
            </div>
          </div>
        )}
        <div className="mt-4 flex items-center justify-between gap-3">
          <Button variant="ghost" onClick={() => setEtapa(1)}>Voltar para o que {momento === "manha" ? "mudou" : "aconteceu"}</Button>
          {leitura?.ok && <Button data-acao="ver-a-previa" onClick={() => setEtapa(3)}>Conferir a prévia <ArrowRight /></Button>}
        </div>
      </Etapa>

      <Etapa n={3} titulo="Conferir e aplicar" estado={estado(3)} resumo="O que o Copilot propôs, antes de valer">
        {leitura?.ok && base && (
          <div data-slot="previa-do-dia">
            {leitura.resumo && (
              <p data-slot="resumo-do-dia" className="mb-4 flex items-start gap-2.5 rounded-lg bg-primary/[0.05] px-3.5 py-3 text-[13px] leading-relaxed dark:bg-primary/[0.09]">
                <SeloCopilot className="mt-px" /> <span className="min-w-0 texto-pre">{leitura.resumo}</span>
              </p>
            )}
            <div className="grid gap-x-6 gap-y-5 @4xl:grid-cols-2">
              <AtualizacoesDaPrevia atualizacoes={atualizacoes} marcadas={atualizacoesMarcadas.length} base={base.base} momento={momento} pessoas={pessoas} marc={marc} tarefa={tarefa} cor={cor} />
              <PlanoDaPrevia leitura={leitura} momento={momento} hoje={hoje} marcadas={planoMarcado.length} nomeDoProximo={nomeDoProximo} replano={replano} feitasAntes={replano.feitas.length}
                marc={marc} tarefa={tarefa} cor={cor} />
            </div>

            {leitura.avisos.length > 0 && (
              <ul data-slot="avisos-leitura" className="mt-4 flex flex-col gap-1 text-xs leading-snug text-muted-foreground">
                {leitura.avisos.map((a, i) => <li key={i} className="flex gap-1.5"><TriangleAlert className="mt-px size-3 shrink-0 text-alerta" /> {a}</li>)}
              </ul>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-4">
              <p className="mr-auto text-xs text-muted-foreground" data-slot="o-que-muda">
                {nadaMarcado ? "Marque o que quer aplicar." : `${oQueMuda.charAt(0).toUpperCase()}${oQueMuda.slice(1)}. Nada muda antes de você aplicar.`}
              </p>
              <Button variant="ghost" onClick={() => setEtapa(2)}>Voltar ao Copilot</Button>
              <Button data-acao="aplicar-o-dia" disabled={nadaMarcado || aplicando} onClick={aplicar}><Check /> {botaoDeAplicar}</Button>
            </div>
          </div>
        )}
      </Etapa>
    </div>
  );
}
