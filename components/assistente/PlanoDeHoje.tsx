"use client";

// O dia depois de começado (3.36): o plano de hoje, na ordem, montado com o Copilot ou escolhido à mão (4.5: sem o
// Copilot o item não tem texto, e quem diz o que fazer são os passos). Traz o que fazer em cada tarefa, os passos marcáveis ali mesmo e o horário sugerido (que vira bloco na rotina com um clique).
// Ao lado, o que mantém o dia em ordem: o que ficou desatualizado, as reuniões, a rotina e o progresso.
// O texto do plano é preferência deste navegador; o foco de cada tarefa é dado (`tarefa.focoEm`).
// Desde a 3.37, o dia continua daqui: "Aconteceu uma coisa?" leva uma novidade ao Copilot (que atualiza a tarefa
// e refaz o resto do dia), cada tarefa do plano tem o seu "Contar novidade", e a daily escrita no fechamento do
// dia anterior fica à mão para copiar.

import Link from "next/link";
import { useMemo } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, CalendarPlus, Check, CircleCheck, ClipboardCopy, Clock3, ListOrdered, MessageSquarePlus, MessageSquareText, PencilLine, RefreshCw, Target, TriangleAlert, Undo2 } from "lucide-react";
import { BotaoMenuTarefa, MenuContextoTarefa, useAcoesTarefa } from "@/components/MenuTarefa";
import { useNexo } from "@/components/Provider";
import { BarraDaCarga, useCargaDoDia } from "@/components/carga/CargaDoDia";
import { MotivoDoCopilot } from "@/components/assistentes/Janela";
import { LinhaDePasso, PontoCor, PrazoTag, Painel, Secao, SeletorStatus } from "@/components/comum";
import { ProgressoDoDia } from "@/components/hoje/Laterais";
import { ProximaAcao } from "@/components/hoje/ProximaAcao";
import { ReunioesDeHoje, useReunioesDeHoje } from "@/components/hoje/ReunioesDeHoje";
import { CartaoDaRotina } from "@/components/jornada/Ferramenta";
import { useJornada } from "@/components/jornada/pecas";
import { SeloCopilot } from "@/components/tarefa/Copilot";
import { PassoDaTarefa } from "@/components/tarefa/Passos";
import { abrirComecarDia } from "@/components/rotina/abrir";
import { useHoje } from "@/components/useHoje";
import { useLembretes } from "@/components/useLembretes";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/diversos";
import { Textarea } from "@/components/ui/input";
import { Dica } from "@/components/ui/popover";
import { comFoco } from "@/lib/acoes";
import { itemRemovivel } from "@/lib/animacoes";
import { plural } from "@/lib/assistente";
import { type ItemDoPlanoDoDia, type PlanoDoDia, oQueConferir, situacaoNoPlano } from "@/lib/dia";
import { fechamentoDeAntes } from "@/lib/fechar-dia";
import { blocosDoDia, comBloco, emMinutos, novoBloco } from "@/lib/jornada";
import { dataLocal, passoEhMeu, resumoDoDia } from "@/lib/lembretes";
import type { Passo, Registro, Tarefa } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { useCopiarDailyDoFechamento } from "./Deixado";
import { BarraEmDia, PainelDoHabito } from "./Habito";
import { type PedidoDeMomento, quantasPendentes, useFechamentoDoDia, useRascunhoDoDia } from "./plano";

const MAX_PASSOS = 4;

/** Como o plano pede para voltar ao fluxo: com uma tarefa de que contar, ou direto no Copilot. */
type AoAtualizar = (como?: Pick<PedidoDeMomento, "tarefaId" | "direto">) => void;

/** Os passos em aberto e os riscados hoje (para dar para desfazer), os meus primeiro. */
function passosDoItem(t: Tarefa, hoje: string) {
  const meus: { registro: Registro; passo: Passo }[] = [];
  const deOutros: { registro: Registro; passo: Passo }[] = [];
  for (const registro of t.registros)
    for (const passo of registro.proximosPassos) {
      if (passo.feito && dataLocal(passo.feitoEm) !== hoje) continue;
      (passoEhMeu(passo) ? meus : deOutros).push({ registro, passo });
    }
  // o que é para hoje vem antes: a lista mostra só os primeiros
  const deHoje = (x: { passo: Passo }) => Number(x.passo.prazo === hoje);
  return [...meus.sort((a, b) => deHoje(b) - deHoje(a)), ...deOutros];
}

// ---------- o horário sugerido e a rotina ----------

function Horario({ item, tarefa }: { item: ItemDoPlanoDoDia; tarefa: Tarefa }) {
  const { toast } = useNexo();
  const hoje = useHoje();
  const { jornada, salvarDia, ilegivel } = useJornada();
  if (!item.inicio || !item.fim) return null;
  const { inicio, fim } = item;
  const blocos = blocosDoDia(jornada, hoje).blocos;
  const noHorario = blocos.filter((b) => emMinutos(b.inicio) < emMinutos(fim) && emMinutos(b.fim) > emMinutos(inicio));
  // um bloco desta tarefa neste horário (o que o usuário já tinha separado, ou o que acabou de reservar) já é a reserva
  const naRotina = noHorario.some((b) => b.tarefaId === tarefa.id);
  const bate = noHorario.find((b) => b.tarefaId !== tarefa.id);
  const reservar = async () => {
    const ok = await salvarDia(hoje, (dia, config) => comBloco(dia, config, novoBloco({ inicio, fim, titulo: tarefa.titulo, tipo: "tarefa", tarefaId: tarefa.id })));
    if (ok) toast(`Reservado na rotina: ${inicio} às ${fim}.`, "ok");
  };
  return (
    <span data-slot="horario-do-plano" className="inline-flex shrink-0 items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
      <Clock3 className="size-3.5" aria-hidden /> {inicio} às {fim}
      {naRotina ? (
        <span data-slot="na-rotina" className="inline-flex items-center gap-1 font-medium text-sucesso"><Check className="size-3.5" strokeWidth={2.6} /> na rotina</span>
      ) : bate ? (
        <Dica texto={`Bate com “${bate.titulo}” (${bate.inicio} às ${bate.fim}) na rotina de hoje`}>
          <span tabIndex={0} className="inline-flex items-center gap-1 rounded-sm text-alerta outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35"><TriangleAlert className="size-3.5" /> horário ocupado</span>
        </Dica>
      ) : !ilegivel ? (
        <Dica texto="Cria um bloco desta tarefa na rotina de hoje, neste horário">
          <Button variant="ghost" size="sm" data-acao="reservar-na-rotina" onClick={reservar}><CalendarPlus /> Reservar na rotina</Button>
        </Dica>
      ) : null}
    </span>
  );
}

// ---------- um item do plano ----------

function ItemDoPlano({ n, item, tarefa: t, cor, feita, aoContar }: { n: number; item: ItemDoPlanoDoDia; tarefa: Tarefa; cor?: string; feita: boolean; aoContar: () => void }) {
  const acoes = useAcoesTarefa();
  const hoje = useHoje();
  const passos = passosDoItem(t, hoje);
  const mostrados = passos.slice(0, MAX_PASSOS);
  return (
    <MenuContextoTarefa tarefa={t}>
      <article data-slot="item-do-dia" data-tarefa={t.id} data-feita={feita || undefined}
        className={cn("@container/item rounded-xl border bg-card elevado transition-[border-color,box-shadow] duration-150 hover:border-ring/30", feita && "bg-card/60 shadow-none")}>
        <div className="flex gap-3 px-4 py-3.5">
          <span aria-hidden
            className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums sem-selecao",
              feita ? "bg-sucesso/15 text-sucesso" : n === 1 ? "bg-primary-solido text-primary-foreground" : "bg-muted text-foreground")}>
            {feita ? <Check className="size-3.5" strokeWidth={2.6} /> : n}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <PontoCor cor={cor} />
              <Link href={`/tarefas/${t.id}`}
                className={cn("min-w-0 truncate rounded-sm text-[15px] leading-snug font-semibold tracking-tight outline-none hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/35", feita && "text-muted-foreground line-through decoration-1")}>
                {t.titulo}
              </Link>
              <BotaoMenuTarefa tarefa={t} className="ml-auto" />
            </div>
            {item.oQue && <p data-slot="o-que-fazer" className={cn("mt-1 text-sm leading-snug", feita && "text-muted-foreground")}>{item.oQue}</p>}
            {!feita && <MotivoDoCopilot>{item.porQue}</MotivoDoCopilot>}
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <SeletorStatus status={t.status} aoMudar={(s) => acoes.mudarStatus(t, s)} />
              <PrazoTag prazo={t.prazo} />
              {!feita && <Horario item={item} tarefa={t} />}
              {!feita && (
                <Dica texto="Conte o que aconteceu nesta tarefa: o Copilot atualiza a tarefa e refaz o resto do dia">
                  <Button variant="ghost" size="sm" data-acao="contar-novidade-da-tarefa" className="ml-auto" onClick={aoContar}><MessageSquarePlus /> Contar novidade</Button>
                </Dica>
              )}
            </div>
          </div>
        </div>
        {!feita && (
          <div className="border-t bg-muted/35 px-4 py-2 dark:bg-muted/25">
            {mostrados.length === 0 ? (
              <p className="py-1 text-[13px] leading-snug text-muted-foreground">
                Nenhum passo em aberto.{" "}
                <Link href={`/tarefas/${t.id}`} className="font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:underline">Registrar o que vem agora</Link>
              </p>
            ) : (
              <div className="flex flex-col">
                <AnimatePresence initial={false}>
                  {mostrados.map(({ registro, passo }) => (
                    <LinhaDePasso key={passo.id}>
                      <PassoDaTarefa tarefaId={t.id} registro={registro} passo={passo} />
                    </LinhaDePasso>
                  ))}
                </AnimatePresence>
                {passos.length > mostrados.length && (
                  <Link href={`/tarefas/${t.id}`} className="mt-1 w-fit rounded-sm text-xs font-medium text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:underline">
                    Mais {plural(passos.length - mostrados.length, "passo", "passos")} na tarefa
                  </Link>
                )}
              </div>
            )}
          </div>
        )}
      </article>
    </MenuContextoTarefa>
  );
}

// ---------- aconteceu uma coisa (3.37) ----------

/** O campo rápido do plano: o que for escrito aqui é o "outras coisas" do fluxo, guardado no navegador a cada tecla. */
function AconteceuUmaCoisa({ aoLevar }: { aoLevar: () => void }) {
  const { rascunho, mudar } = useRascunhoDoDia();
  const esperando = quantasPendentes(rascunho) - (rascunho.outras.trim() ? 1 : 0);
  const tem = quantasPendentes(rascunho) > 0;
  return (
    <div data-slot="aconteceu" className="rounded-xl bg-muted/60 px-3 py-2.5">
      <div className="flex flex-wrap items-start gap-2">
        <MessageSquarePlus className="mt-2 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <Textarea rows={1} value={rascunho.outras} aria-label="Aconteceu uma coisa" data-slot="aconteceu-texto" className="min-w-56 flex-1 bg-background dark:bg-input/30"
          placeholder="Aconteceu uma coisa? Conte aqui: o Copilot atualiza a tarefa e refaz o resto do dia."
          onChange={(e) => mudar((r) => ({ ...r, outras: e.target.value }))}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && tem) { e.preventDefault(); aoLevar(); } }} />
        <Button variant="outline" data-acao="levar-a-novidade" disabled={!tem} onClick={aoLevar}>Levar ao Copilot <ArrowRight /></Button>
      </div>
      {esperando > 0 && (
        <p data-slot="novidades-esperando" className="mt-1.5 pl-6 text-xs text-muted-foreground">
          {esperando === 1 ? "Há 1 novidade de tarefa escrita que ainda não foi ao Copilot." : `Há ${esperando} novidades de tarefas escritas que ainda não foram ao Copilot.`}
        </p>
      )}
    </div>
  );
}

/** A daily escrita no fechamento do dia anterior, à mão para a reunião da manhã. Sem ela, nada aparece. */
function DailyPronta() {
  const hoje = useHoje();
  const { fechamento } = useFechamentoDoDia();
  const copiar = useCopiarDailyDoFechamento(fechamentoDeAntes(fechamento, hoje));
  if (!copiar) return null;
  return (
    <Painel titulo="Daily pronta" icone={<MessageSquareText />}
      acoes={<Dica texto="A daily escrita pelo Copilot quando você fechou o último dia"><Button variant="ghost" size="sm" data-acao="copiar-daily-pronta" onClick={copiar}><ClipboardCopy /> Copiar</Button></Dica>} />
  );
}

// ---------- o que ficou desatualizado ----------

function ParaAtualizar({ aoAtualizar }: { aoAtualizar: () => void }) {
  const { dados } = useNexo();
  const hoje = useHoje();
  const { lembretes } = useLembretes();
  const itens = useMemo(() => oQueConferir(dados?.tarefas ?? [], lembretes, hoje), [dados?.tarefas, lembretes, hoje]);
  if (!itens.length)
    return (
      <Painel titulo="Tarefas em dia" icone={<CircleCheck className="text-sucesso" />}
        acoes={<Button variant="ghost" size="sm" data-acao="contar-novidade" onClick={aoAtualizar}>Contar uma novidade</Button>}>
        <BarraEmDia />
      </Painel>
    );
  return (
    <Painel titulo="Para atualizar" icone={<RefreshCw />} contagem={itens.length}
      acoes={<Button variant="ghost" size="sm" data-acao="atualizar-agora" onClick={aoAtualizar}>Atualizar</Button>}>
      <BarraEmDia className="mb-3 border-b pb-3" />
      <ul data-slot="para-atualizar" className="flex flex-col gap-2">
        {itens.slice(0, 4).map(({ tarefa: t, gravidade, motivos }) => (
          <li key={t.id} className="min-w-0">
            <Link href={`/tarefas/${t.id}`} className="block truncate rounded-sm text-[13px] font-medium outline-none hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/35">{t.titulo}</Link>
            <p className="flex items-start gap-1.5 text-xs leading-snug text-muted-foreground">
              <span aria-hidden className={cn("mt-[5px] size-1.5 shrink-0 rounded-full", gravidade === "critico" ? "bg-destructive" : gravidade === "atencao" ? "bg-alerta" : "bg-muted-foreground/50")} />
              <span className="line-clamp-2 min-w-0">{motivos[0]}</span>
            </p>
          </li>
        ))}
        {itens.length > 4 && <li className="text-xs text-muted-foreground">e mais {itens.length - 4}</li>}
      </ul>
    </Painel>
  );
}

// ---------- a tela do dia começado ----------

export function PlanoDeHoje({ plano, aoAtualizar }: { plano: PlanoDoDia; aoAtualizar: AoAtualizar }) {
  const { dados, atualizarTarefa, toast } = useNexo();
  const hoje = useHoje();
  const reunioes = useReunioesDeHoje();
  const carga = useCargaDoDia();
  const tarefas = useMemo(() => dados?.tarefas ?? [], [dados?.tarefas]);
  const categorias = dados?.categorias.items ?? [];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const resumo = useMemo(() => resumoDoDia(tarefas), [tarefas, hoje]);
  const tarefa = (id: string) => tarefas.find((t) => t.id === id);
  const cor = (t?: Tarefa) => categorias.find((c) => c.id === t?.categoriaId)?.cor;

  const linhas = plano.itens.map((item) => ({ item, tarefa: tarefa(item.tarefaId), situacao: situacaoNoPlano(tarefa(item.tarefaId), hoje) }));
  const noPlano = linhas.filter((l) => l.tarefa && l.situacao !== "saiu");
  const sairam = linhas.filter((l) => l.tarefa && l.situacao === "saiu");
  const feitas = noPlano.filter((l) => l.situacao === "feita").length;
  // o que entrou no foco de hoje por fora do plano (pelo menu da tarefa, pelo ritual)
  const outrosFocos = resumo.focos.filter((t) => !plano.itens.some((i) => i.tarefaId === t.id));
  const depois = plano.depois.map((d) => ({ ...d, tarefa: tarefa(d.tarefaId) })).filter((d) => d.tarefa);
  const tudoFeito = noPlano.length > 0 && feitas === noPlano.length;

  const voltarAoPlano = async (t: Tarefa) => {
    if (await atualizarTarefa(t.id, (x) => comFoco(x, true))) toast("Voltou para o foco de hoje.", "info");
  };

  return (
    <div data-slot="plano-do-dia" className="@container flex flex-col gap-4">
      <ProximaAcao />
      <AconteceuUmaCoisa aoLevar={() => aoAtualizar({ direto: true })} />

      {(plano.resumo || plano.alertas.length > 0) && (
        <div data-slot="resumo-do-plano" className="flex items-start gap-2.5 rounded-xl bg-primary/[0.05] px-4 py-3 text-[13px] leading-relaxed dark:bg-primary/[0.09]">
          <SeloCopilot className="mt-px" />
          <div className="min-w-0">
            {plano.resumo && <p className="texto-pre">{plano.resumo}</p>}
            {plano.alertas.length > 0 && (
              <ul className={cn("flex flex-col gap-0.5", plano.resumo && "mt-1.5")}>
                {plano.alertas.map((a, i) => <li key={i} className="flex gap-1.5"><TriangleAlert className="mt-[3px] size-3.5 shrink-0 text-alerta" /> {a}</li>)}
              </ul>
            )}
          </div>
        </div>
      )}

      <div className="mt-2 grid gap-x-6 gap-y-8 @5xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-8">
          <Secao titulo="Plano de hoje" icone={<ListOrdered />}
            contagem={noPlano.length || undefined}
            acoes={noPlano.length > 0 ? <><span data-slot="plano-feitas" className={cn("text-xs tabular-nums", tudoFeito ? "font-medium text-sucesso" : "text-muted-foreground")}>{tudoFeito ? "Plano cumprido" : `${feitas} de ${noPlano.length} concluídas`}</span><Dica texto="Trocar as tarefas do plano sem o Copilot"><Button variant="ghost" size="sm" data-acao="rever-o-plano" onClick={() => abrirComecarDia({ etapa: 1, jeito: "eu" })}><PencilLine /> Rever</Button></Dica></> : undefined}>
            <div className="flex flex-col gap-3">
              {carga.focos.length > 0 && <BarraDaCarga carga={carga} />}
              {noPlano.length === 0 && (
                <p className="rounded-lg bg-muted/60 px-3 py-2.5 text-[13px] text-muted-foreground">
                  As tarefas do plano saíram do foco de hoje. Refaça o plano ou devolva alguma ao foco, abaixo.
                </p>
              )}
              <AnimatePresence initial={false}>
                {noPlano.map((l, i) => (
                  <motion.div key={l.item.tarefaId} {...itemRemovivel}>
                    <ItemDoPlano n={i + 1} item={l.item} tarefa={l.tarefa!} cor={cor(l.tarefa)} feita={l.situacao === "feita"} aoContar={() => aoAtualizar({ tarefaId: l.item.tarefaId })} />
                  </motion.div>
                ))}
              </AnimatePresence>
              {sairam.length > 0 && (
                <ul data-slot="sairam-do-plano" className="flex flex-col gap-1 rounded-lg bg-muted/60 px-3 py-2 text-[13px]">
                  {sairam.map((l) => {
                    const t = l.tarefa!;
                    const aberta = t.status !== "cancelada" && t.status !== "concluida";
                    return (
                      <li key={t.id} className="flex items-center gap-2">
                        <span className="min-w-0 truncate text-muted-foreground">{t.titulo}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">{aberta ? "saiu do foco de hoje" : "foi cancelada"}</span>
                        {aberta && <Button variant="ghost" size="sm" className="ml-auto" onClick={() => voltarAoPlano(t)}><Undo2 /> Devolver</Button>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </Secao>

          {outrosFocos.length > 0 && (
            <Secao titulo="Também no foco de hoje" icone={<Target />} contagem={outrosFocos.length}>
              <ul data-slot="outros-focos" className="flex flex-col divide-y rounded-xl border bg-card elevado">
                {outrosFocos.map((t) => (
                  <li key={t.id} className="flex items-center gap-2 px-3.5 py-2">
                    <PontoCor cor={cor(t)} />
                    <Link href={`/tarefas/${t.id}`} className="min-w-0 truncate rounded-sm text-[13px] font-medium outline-none hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/35">{t.titulo}</Link>
                    <PrazoTag prazo={t.prazo} className="ml-auto" />
                    <BotaoMenuTarefa tarefa={t} />
                  </li>
                ))}
              </ul>
            </Secao>
          )}

          {depois.length > 0 && (
            <Collapsible>
              <CollapsibleTrigger data-slot="fica-para-depois"
                className="flex items-center gap-2 rounded-md px-1 py-1 text-[13px] font-semibold outline-none hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/35">
                Fica para depois <span className="text-xs font-normal text-muted-foreground tabular-nums">{depois.length}</span>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <ul className="mt-2 flex flex-col gap-1.5 rounded-lg bg-muted/60 px-3 py-2.5 text-[13px] leading-snug">
                  {depois.map((d) => (
                    <li key={d.tarefaId}>
                      <Link href={`/tarefas/${d.tarefaId}`} className="font-medium underline-offset-4 outline-none hover:underline focus-visible:underline">{d.tarefa!.titulo}</Link>
                      {d.motivo && <span className="text-muted-foreground">: {d.motivo}</span>}
                    </li>
                  ))}
                </ul>
              </CollapsibleContent>
            </Collapsible>
          )}
        </div>

        <aside className="grid min-w-0 content-start items-start gap-4 @xl:grid-cols-2 @5xl:grid-cols-1">
          <ParaAtualizar aoAtualizar={() => aoAtualizar()} />
          <DailyPronta />
          {reunioes.length > 0 && <ReunioesDeHoje reunioes={reunioes} />}
          <CartaoDaRotina />
          <PainelDoHabito />
          <ProgressoDoDia resumo={resumo} />
        </aside>
      </div>
    </div>
  );
}
