"use client";

// "Esperando quem?": janela curta que aparece quando uma tarefa vai para "Aguardando terceiros"
// (e pelo botão na página da tarefa). Guarda de quem e o quê, para o app contar os dias e ajudar a cobrar.
// Desde a 3.32 uma tarefa espera quantas pessoas precisar, cada uma sobre um assunto: uma linha por pessoa,
// com a cobrança e o "Recebi" de cada uma. Fica montada uma vez no Shell e é aberta por evento.

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Copy, Hourglass, MessageSquareReply, Pencil, PlayCircle, UserPlus, X } from "lucide-react";
import { toast as sonner } from "sonner";
import { useNexo } from "./Provider";
import { AvatarPessoa, Campo, Modal, copiarTexto } from "./comum";
import { Button } from "@/components/ui/button";
import { CampoSugestoes } from "@/components/ui/chips";
import { Label } from "@/components/ui/controles";
import { SeletorData, somarDias } from "@/components/ui/data";
import { Input } from "@/components/ui/input";
import { Dica } from "@/components/ui/popover";
import { aplicarStatus, comCobranca, comLembrete, comListaDeEsperas, comPassoCobrado, comRetornoRecebido } from "@/lib/acoes";
import { itemRemovivel } from "@/lib/animacoes";
import { diasDaEspera, esperasDe, historicoDaEspera, mensagemCobranca, mensagemCobrancaDoPasso, nomesEsperados } from "@/lib/espera";
import { LIMITES } from "@/lib/lembretes";
import { nomesConhecidos } from "@/lib/pessoas";
import { type Espera, MAX_ESPERAS, type Tarefa, hojeISO, novoId } from "@/lib/tipos";
import { cn } from "@/lib/utils";

/** O que se cobra: uma espera da tarefa ou um passo que ficou com outra pessoa (4.2). */
export interface Cobranca { esperaId?: string; registroId?: string; passoId?: string }

/**
 * Cobrar em dois cliques, de qualquer tela (4.2): o primeiro copia a mensagem pronta, e o aviso que aparece já
 * oferece o segundo, "Já cobrei", que anota na linha do tempo e tira a cobrança da frente por uns dias.
 */
export function useCobrar() {
  const { dados, atualizarComVolta, toast } = useNexo();
  const alvo = (tarefaId: string, c: Cobranca) => {
    const t = dados?.tarefas.find((x) => x.id === tarefaId);
    const passo = c.passoId ? t?.registros.find((r) => r.id === c.registroId)?.proximosPassos.find((p) => p.id === c.passoId) : undefined;
    const espera = t && !c.passoId ? esperasDe(t).find((e) => e.id === c.esperaId) ?? esperasDe(t)[0] : undefined;
    return { t, passo, espera, quem: primeiroNome(passo?.responsavel ?? espera?.quem ?? "") };
  };
  const cobrei = async (tarefaId: string, c: Cobranca) => {
    const { quem } = alvo(tarefaId, c);
    return !!(await atualizarComVolta(tarefaId, (t) => (c.passoId && c.registroId ? comPassoCobrado(t, c.registroId, c.passoId) : comCobranca(t, c.esperaId)), `Cobrança${quem ? ` de ${quem}` : ""} anotada na linha do tempo.`));
  };
  const cobrar = async (tarefaId: string, c: Cobranca) => {
    const { t, passo, espera, quem } = alvo(tarefaId, c);
    if (!t) return;
    if (!(await copiarTexto(passo ? mensagemCobrancaDoPasso(t, passo) : mensagemCobranca(t, espera)))) return void toast("Não consegui copiar automaticamente.", "erro");
    sonner(`Mensagem${quem ? ` para ${quem}` : ""} copiada.`, { description: "É só colar no chat ou no e-mail. Mandou? Anote aqui.", duration: 15000, action: { label: "Já cobrei", onClick: () => void cobrei(tarefaId, c) } });
  };
  return { cobrar, cobrei };
}

const EVENTO = "nexo:esperando";
/** Abre a janela "Esperando quem?" para a tarefa. `mais`: já com uma linha nova, para esperar mais alguém. */
export const pedirEspera = (tarefaId: string, opcoes: { mais?: boolean } = {}) =>
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: { tarefaId, mais: !!opcoes.mais } }));

const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? "";
const quemDa = (e?: Espera | null) => (e?.quem ? primeiroNome(e.quem) : "");

/** Cobrar e receber: copiar a mensagem pronta, marcar "cobrei hoje" e "recebi o retorno". Para usar em qualquer tela. */
export function useCobranca() {
  const { atualizarTarefa, atualizarComVolta, toast } = useNexo();
  return {
    copiar: async (t: Tarefa, e?: Espera | null) =>
      (await copiarTexto(mensagemCobranca(t, e))) &&
      toast(`Mensagem de cobrança${quemDa(e) ? ` para ${quemDa(e)}` : ""} copiada. É só colar no chat ou no e-mail.`, "info"),
    cobrei: async (t: Tarefa, e?: Espera | null) =>
      (await atualizarTarefa(t.id, (x) => comCobranca(x, e?.id))) &&
      toast(`Cobrança${quemDa(e) ? ` de ${quemDa(e)}` : ""} anotada na linha do tempo. A contagem recomeça de hoje.`, "info"),
    /** Chegou o retorno: a espera sai da lista e vira um registro (com Desfazer). Devolve se gravou. */
    recebi: async (t: Tarefa, e: Espera) => {
      const resto = esperasDe(t).filter((x) => x.id !== e.id);
      const falta = nomesEsperados(resto);
      const texto = resto.length
        ? `Retorno${quemDa(e) ? ` de ${quemDa(e)}` : ""} anotado na linha do tempo. Ainda falta${resto.length > 1 ? "m" : ""} ${falta || (resto.length === 1 ? "um retorno" : `${resto.length} retornos`)}.`
        : `Retorno${quemDa(e) ? ` de ${quemDa(e)}` : ""} anotado na linha do tempo. Ninguém mais na lista.`;
      return !!(await atualizarComVolta(t.id, (x) => comRetornoRecebido(x, e.id!), texto));
    },
  };
}

interface Linha {
  /** Chave da tela (a linha nova ainda não tem id de espera). */
  chave: string;
  id?: string;
  quem: string;
  oQue: string;
  /** "desde 10/11 · cobrado em 13/11" de quem já estava na lista. */
  historico?: string;
}

const linhaNova = (): Linha => ({ chave: novoId("ln"), quem: "", oQue: "" });

export function Esperando() {
  const { dados, atualizarTarefa } = useNexo();
  const [pedido, setPedido] = useState<{ id: string; mais: boolean; vez: number } | null>(null);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [lembrar, setLembrar] = useState("");
  const [focar, setFocar] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const tarefa = pedido ? dados?.tarefas.find((t) => t.id === pedido.id) : undefined;
  const nomes = useMemo(() => (dados ? nomesConhecidos(dados) : []), [dados]);

  useEffect(() => {
    const abrir = (e: Event) => {
      const d = (e as CustomEvent<{ tarefaId: string; mais?: boolean }>).detail;
      setPedido({ id: d.tarefaId, mais: !!d.mais, vez: Date.now() });
    };
    window.addEventListener(EVENTO, abrir);
    return () => window.removeEventListener(EVENTO, abrir);
  }, []);
  // Ao abrir, parte do que já estava anotado (e uma linha nova, se for para mais alguém ou se não há ninguém).
  // Só depende do pedido para não apagar o que está sendo digitado quando os dados mudam.
  useEffect(() => {
    if (!tarefa || !pedido) return;
    const ja: Linha[] = esperasDe(tarefa).map((e) => ({ chave: e.id ?? novoId("ln"), id: e.id, quem: e.quem, oQue: e.oQue, historico: historicoDaEspera(e) }));
    const nova = pedido.mais || !ja.length ? [linhaNova()] : [];
    setLinhas([...ja, ...nova].slice(0, MAX_ESPERAS));
    setLembrar(tarefa.lembrarEm ?? "");
    setFocar(nova[0]?.chave ?? ja[0]?.chave ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedido]);
  // a linha nova ganha o foco no campo de quem
  useEffect(() => {
    if (!focar) return;
    const id = requestAnimationFrame(() => {
      form.current?.querySelector<HTMLInputElement>(`[data-linha="${focar}"] input`)?.focus();
      setFocar(null);
    });
    return () => cancelAnimationFrame(id);
  }, [focar, linhas]);

  const fechar = () => setPedido(null);
  const salvar = async () => {
    if (!tarefa) return;
    if (await atualizarTarefa(tarefa.id, (t) => comLembrete(comListaDeEsperas(t, linhas), lembrar || null))) fechar();
  };
  const mudar = (chave: string, campo: "quem" | "oQue", v: string) => setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, [campo]: v } : l)));
  const tirar = (chave: string) =>
    setLinhas((ls) => {
      const i = ls.findIndex((l) => l.chave === chave);
      const resto = ls.filter((l) => l.chave !== chave);
      // o foco não se perde: vai para a linha que ficou no lugar (ou para uma nova, se a lista esvaziou)
      if (!resto.length) {
        const n = linhaNova();
        setFocar(n.chave);
        return [n];
      }
      setFocar(resto[Math.min(i, resto.length - 1)].chave);
      return resto;
    });
  const mais = () => {
    const n = linhaNova();
    setLinhas((ls) => (ls.length >= MAX_ESPERAS ? ls : [...ls, n]));
    setFocar(n.chave);
  };
  const hoje = hojeISO();
  const varias = linhas.length > 1;
  const preenchidas = linhas.filter((l) => l.quem.trim() || l.oQue.trim()).length;

  return (
    <Modal
      aberto={!!tarefa}
      fechar={fechar}
      titulo="Esperando quem?"
      className="max-w-xl"
      descricao={tarefa ? <>“{tarefa.titulo}” está aguardando terceiros. Anote de quem e o quê, uma linha por pessoa: o Nexo conta os dias de cada uma e te ajuda a cobrar.</> : undefined}
      rodape={
        <>
          <Button variant="ghost" onClick={fechar}>Agora não</Button>
          <Button data-slot="salvar-espera" onClick={salvar}>{varias && preenchidas > 1 ? `Salvar ${preenchidas} esperas` : "Salvar"}</Button>
        </>
      }
    >
      <form
        ref={form}
        data-slot="form-espera"
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          salvar();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            salvar();
          }
        }}
      >
        <div className="flex flex-col gap-1.5" role="group" aria-label="De quem você espera retorno">
          <div aria-hidden className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_2rem] gap-2 px-0.5">
            <Label className="text-xs">Quem ficou de responder</Label>
            <Label className="text-xs">O que você está esperando</Label>
          </div>
          <AnimatePresence initial={false}>
            {linhas.map((l, i) => {
              const n = i === 0 ? "" : ` (${i + 1})`;
              const vazia = !l.quem.trim() && !l.oQue.trim();
              return (
                <motion.div key={l.chave} {...itemRemovivel} className="overflow-hidden">
                  <div data-slot="linha-espera-form" data-linha={l.chave} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_2rem] items-start gap-2 p-0.5">
                    <CampoSugestoes valor={l.quem} aoMudar={(v) => mudar(l.chave, "quem", v)} sugestoes={nomes} placeholder="Pessoa ou time"
                      aria-label={`Quem ficou de responder${n}`} maxLength={120} />
                    <div className="min-w-0">
                      <Input value={l.oQue} onChange={(e) => mudar(l.chave, "oQue", e.target.value)} placeholder={i === 0 ? "Ex.: liberar o acesso ao repositório" : "Sobre o quê"}
                        aria-label={`O que você está esperando${n}`} maxLength={300} />
                      {l.historico && <p className="mt-1 px-0.5 text-xs text-muted-foreground tabular-nums">Esperando {l.historico}</p>}
                    </div>
                    {linhas.length > 1 || !vazia ? (
                      <Dica texto="Tirar da lista. Se o retorno chegou, use Recebi na tarefa: fica anotado na linha do tempo.">
                        <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" data-slot="tirar-espera"
                          aria-label={l.quem.trim() ? `Tirar ${l.quem.trim()} da lista` : "Tirar esta linha"} onClick={() => tirar(l.chave)}>
                          <X />
                        </Button>
                      </Dica>
                    ) : <span />}
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
          <Button type="button" variant="ghost" size="sm" className="w-fit text-muted-foreground" data-slot="mais-uma-espera" onClick={mais}
            disabled={linhas.length >= MAX_ESPERAS}>
            <UserPlus /> Mais alguém
          </Button>
          {varias && <p className="px-0.5 text-xs text-muted-foreground">Cada pessoa tem a própria contagem de dias, a própria cobrança e o próprio “Recebi”.</p>}
        </div>
        <Campo rotulo="Me lembre de cobrar em" dica="Opcional. No dia, a tarefa volta a aparecer em Hoje e no sino.">
          <div className="flex flex-wrap items-center gap-1.5">
            <SeletorData valor={lembrar} aoMudar={setLembrar} placeholder="Sem lembrete" aria-label="Data para lembrar de cobrar" />
            {[{ n: 2, r: "em 2 dias" }, { n: 5, r: "em 5 dias" }, { n: 7, r: "em 1 semana" }].map((o) => {
              const data = somarDias(hoje, o.n);
              return (
                <Button key={o.n} type="button" size="sm" variant={lembrar === data ? "secondary" : "outline"} onClick={() => setLembrar(lembrar === data ? "" : data)}>
                  {o.r}
                </Button>
              );
            })}
          </div>
        </Campo>
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}

/** "Hoje", "Há 1 dia", "Há 5 dias", seguido de "desde a última cobrança" ou "sem retorno". */
function textoDosDias(e: Espera): string {
  const d = diasDaEspera(e);
  return `${d === 0 ? "Hoje" : d === 1 ? "Há 1 dia" : `Há ${d} dias`}${e.cobradoEm ? " desde a última cobrança" : " sem retorno"}`;
}

/** Quantas linhas mostrar antes de "Mostrar mais": a faixa fica no cabeçalho fixo da tarefa e não pode crescer sem fim. */
const VISIVEIS = 3;

/**
 * Faixa "Esperando ..." com os dias e as ações de cobrar e de receber. Mostrada onde a tarefa em "aguardando"
 * aparece com espaço (página da tarefa, detalhe da pessoa). Com uma espera, uma faixa como antes da 3.32; com mais,
 * um cabeçalho e uma linha por pessoa. `esperaIds` mostra só essas (no detalhe de uma pessoa, as dela).
 */
export function FaixaEspera({ tarefa: t, className, esperaIds }: { tarefa: Tarefa; className?: string; esperaIds?: string[] }) {
  const { atualizarComVolta } = useNexo();
  const [todas, setTodas] = useState(false);
  // acabou de receber o último retorno: a faixa oferece voltar ao trabalho (só nesta visita)
  const [todosResponderam, setTodosResponderam] = useState(false);
  const { recebi } = useCobranca();
  if (t.status !== "aguardando") return null;
  const lista = esperasDe(t).filter((e) => !esperaIds || (e.id && esperaIds.includes(e.id)));
  const base = "@container/espera rounded-lg border border-alerta/35 bg-alerta/8";

  if (!lista.length) {
    if (esperaIds) return null;
    return (
      <div data-slot="faixa-espera" data-vazia className={cn(base, "flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2", className)}>
        <Hourglass className="size-4 shrink-0 text-alerta" />
        <p className="min-w-0 flex-1 text-[13px] text-muted-foreground">
          {todosResponderam ? "Todos responderam. A tarefa continua aguardando terceiros: volte ao trabalho ou anote quem mais falta." : "Esta tarefa está aguardando terceiros. De quem você espera retorno?"}
        </p>
        <div className="flex shrink-0 items-center gap-1.5">
          {todosResponderam && (
            <Button size="sm" data-slot="voltar-ao-trabalho" onClick={() => atualizarComVolta(t.id, (x) => aplicarStatus(x, "em_andamento", x), "A tarefa voltou para Em andamento.")}>
              <PlayCircle /> Voltar para Em andamento
            </Button>
          )}
          <Button size="sm" variant="outline" data-slot="editar-espera" onClick={() => pedirEspera(t.id)}>{todosResponderam ? "Esperar mais alguém" : "Dizer de quem"}</Button>
        </div>
      </div>
    );
  }

  const aoReceber = async (e: Espera) => {
    const ultima = esperasDe(t).length === 1;
    if ((await recebi(t, e)) && ultima) setTodosResponderam(true);
  };

  // uma só: a faixa de sempre, com o "Recebi" e o "mais alguém"
  if (lista.length === 1) {
    const e = lista[0];
    return (
      <div data-slot="faixa-espera" data-esperas={1} className={cn(base, "flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2", className)}>
        <Hourglass className="size-4 shrink-0 text-alerta" />
        {/* estreita (o painel de uma pessoa): o texto fica com a linha inteira, em até duas linhas, e os botões descem */}
        <div className="min-w-0 flex-1 basis-[calc(100%-1.75rem)] @2xl/espera:basis-0" data-slot="espera" data-espera={e.id}>
          <p className="line-clamp-2 text-[13px] @2xl/espera:line-clamp-1">
            <span className="text-muted-foreground">Esperando </span>
            <span className="font-medium">{e.quem || "retorno"}</span>
            {e.oQue && <span className="text-muted-foreground">: {e.oQue}</span>}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">{textoDosDias(e)} · {historicoDaEspera(e)}</p>
        </div>
        <div className="ml-7 flex shrink-0 items-center gap-1 @2xl/espera:ml-0">
          <AcoesDaEsperaComRecebi tarefa={t} espera={e} aoReceber={aoReceber} />
          <span aria-hidden className="mx-1 h-5 w-px bg-alerta/30" />
          {!esperaIds && (
            <Dica texto="Esperar mais alguém nesta tarefa, sobre outro assunto">
              <Button size="icon-sm" variant="ghost" data-slot="mais-espera" aria-label="Esperar mais alguém" onClick={() => pedirEspera(t.id, { mais: true })}><UserPlus /></Button>
            </Dica>
          )}
          <Dica texto="Alterar de quem e o quê">
            <Button size="icon-sm" variant="ghost" data-slot="editar-espera" aria-label="Alterar de quem você espera" onClick={() => pedirEspera(t.id)}><Pencil /></Button>
          </Dica>
        </div>
      </div>
    );
  }

  // mais de uma: cabeçalho e uma linha por pessoa
  const mostradas = todas ? lista : lista.slice(0, VISIVEIS);
  const escondidas = lista.length - mostradas.length;
  return (
    <div data-slot="faixa-espera" data-esperas={lista.length} className={cn(base, "flex flex-col px-3 py-1.5", className)}>
      {!esperaIds && (
        <div className="flex items-center gap-3 pb-1">
          <Hourglass className="size-4 shrink-0 text-alerta" />
          <p className="min-w-0 flex-1 truncate text-[13px]">
            <span className="font-medium">Esperando {lista.length} retornos</span>
            <span className="text-muted-foreground"> · {nomesEsperados(lista) || "sem nome"}</span>
          </p>
          <div className="flex shrink-0 items-center gap-1">
            <Dica texto="Esperar mais alguém nesta tarefa, sobre outro assunto">
              <Button size="sm" variant="ghost" data-slot="mais-espera" aria-label="Esperar mais alguém" onClick={() => pedirEspera(t.id, { mais: true })} className="px-2 @2xl/espera:px-2.5">
                <UserPlus /> <span className="hidden @2xl/espera:inline">Mais alguém</span>
              </Button>
            </Dica>
            <Dica texto="Alterar de quem e o quê, tirar ou mudar a ordem">
              <Button size="sm" variant="ghost" data-slot="editar-espera" aria-label="Alterar de quem você espera" onClick={() => pedirEspera(t.id)} className="px-2 @2xl/espera:px-2.5">
                <Pencil /> <span className="hidden @2xl/espera:inline">Alterar</span>
              </Button>
            </Dica>
          </div>
        </div>
      )}
      <ul className="flex flex-col" aria-label="De quem você espera retorno">
        <AnimatePresence initial={false}>
          {mostradas.map((e, i) => {
            const dias = diasDaEspera(e);
            const passou = dias >= LIMITES.aguardando;
            return (
              <motion.li key={e.id} {...itemRemovivel} className="overflow-hidden">
                <div data-slot="espera" data-espera={e.id} className={cn("flex items-center gap-2.5 py-1.5", (i > 0 || !esperaIds) && "border-t border-alerta/20")}>
                  {e.quem ? <AvatarPessoa nome={e.quem} tamanho="sm" /> : <Hourglass className="size-4 shrink-0 text-alerta" />}
                  <p className="min-w-0 flex-1 truncate text-[13px]">
                    <span className="font-medium">{e.quem || "Retorno"}</span>
                    {e.oQue && <span className="text-muted-foreground">: {e.oQue}</span>}
                  </p>
                  <Dica texto={`${textoDosDias(e)}. Esperando ${historicoDaEspera(e)}.`}>
                    <span data-slot="dias-da-espera" tabIndex={0}
                      className={cn(
                        "inline-flex h-5 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs font-semibold tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                        passou ? "bg-alerta/16 text-alerta" : "bg-muted text-muted-foreground",
                      )}>
                      {dias === 0 ? "hoje" : `${dias} ${dias === 1 ? "dia" : "dias"}`}
                      {e.cobradoEm && <MessageSquareReply aria-label="já cobrado" className="size-3" />}
                    </span>
                  </Dica>
                  <AcoesDaEsperaComRecebi tarefa={t} espera={e} aoReceber={aoReceber} compacta />
                </div>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
      {escondidas > 0 && (
        <button type="button" data-slot="mostrar-mais-esperas" onClick={() => setTodas(true)}
          className="flex w-fit items-center gap-1 rounded-sm border-t border-transparent py-1 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
          <ChevronDown className="size-3.5" /> Mostrar mais {escondidas === 1 ? "uma" : escondidas}
        </button>
      )}
    </div>
  );
}

/** As ações de uma espera, com o "Recebi" passando pela faixa (que sabe quando foi o último). */
function AcoesDaEsperaComRecebi({ tarefa: t, espera: e, aoReceber, compacta }: { tarefa: Tarefa; espera: Espera; aoReceber: (e: Espera) => void; compacta?: boolean }) {
  const { copiar, cobrei } = useCobranca();
  const nome = quemDa(e);
  const de = nome ? ` de ${nome}` : "";
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Dica texto={`Copia uma mensagem educada${nome ? ` para ${nome}` : ""}, pronta para colar no chat ou no e-mail`}>
        <Button size="sm" variant={compacta ? "ghost" : "outline"} data-slot="copiar-cobranca" aria-label={`Copiar a mensagem de cobrança${de}`} onClick={() => copiar(t, e)}
          className={cn("px-2", compacta ? "@4xl/espera:px-2.5" : "@3xl/espera:px-2.5")}>
          <Copy /> <span className={cn("hidden", compacta ? "@4xl/espera:inline" : "@3xl/espera:inline")}>Copiar cobrança</span>
        </Button>
      </Dica>
      <Dica texto="Anota a cobrança na linha do tempo e recomeça a contagem de dias">
        <Button size="sm" variant={compacta ? "ghost" : "outline"} data-slot="cobrei" aria-label={`Cobrei${de} hoje`} onClick={() => cobrei(t, e)}
          className={cn("px-2", compacta ? "@4xl/espera:px-2.5" : "@2xl/espera:px-2.5")}>
          <MessageSquareReply /> <span className={cn("hidden", compacta ? "@4xl/espera:inline" : "@2xl/espera:inline")}>Cobrei hoje</span>
        </Button>
      </Dica>
      <Dica texto="Chegou o retorno: sai da lista e fica anotado na linha do tempo">
        <Button size="sm" variant={compacta ? "outline" : "default"} data-slot="recebi-retorno" aria-label={`Recebi o retorno${de}`} onClick={() => aoReceber(e)}
          className={cn(compacta ? "px-2 @lg/espera:px-2.5" : "px-2.5")}>
          {/* sozinha, a faixa sempre tem espaço para o nome do botão principal; na lista, só quando cabe */}
          <Check /> <span className={cn(compacta && "hidden @lg/espera:inline")}>Recebi</span>
        </Button>
      </Dica>
    </div>
  );
}
