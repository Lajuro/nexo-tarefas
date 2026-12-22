"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlarmClockOff, Check, CircleCheck, Clock, Feather, ListTodo, MessageSquareReply, Plus, Target } from "lucide-react";
import { useCobrar } from "@/components/Esperando";
import { useNexo } from "@/components/Provider";
import { useRepeticoes } from "@/components/Modelos";
import { MenuContextoTarefa } from "@/components/MenuTarefa";
import { useLembretes } from "@/components/useLembretes";
import { CatTag, Secao } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/diversos";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/menu";
import { Dica } from "@/components/ui/popover";
import { comPassoAlternado, ehFocoHoje } from "@/lib/acoes";
import { itemRemovivel } from "@/lib/animacoes";
import type { CargaDoDia } from "@/lib/carga-do-dia";
import { duracao } from "@/lib/jornada";
import { type Gravidade, type GrupoDeLembretes, type Lembrete, type SugestaoFoco, dataRelativa, passoEhMeu } from "@/lib/lembretes";
import type { ListaDoDia } from "@/lib/lista-do-dia";
import type { Tarefa } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { useFocar } from "./FocoHoje";
import { ICONE_LEMBRETE, PONTO_DA_GRAVIDADE, TOM_GRAVIDADE } from "./apoio";

const VISIVEIS = 4;

const ADIAMENTOS: { dias: number; rotulo: string; aviso: string }[] = [
  { dias: 1, rotulo: "Até amanhã", aviso: "até amanhã" },
  { dias: 3, rotulo: "Por 3 dias", aviso: "por 3 dias" },
  { dias: 7, rotulo: "Por 1 semana", aviso: "por 1 semana" },
];

/** Adiar os lembretes de uma tarefa, com o aviso. */
export function BotaoAdiar({ grupo: g }: { grupo: GrupoDeLembretes }) {
  const { toast } = useNexo();
  const { adiar } = useLembretes();
  const aoAdiar = (dias: number, aviso: string) => {
    adiar(g, dias);
    toast(g.lembretes.length === 1 ? `Lembrete adiado ${aviso}.` : `Lembretes desta tarefa adiados ${aviso}.`, "info");
  };
  return (
    <DropdownMenu>
      <Dica texto={g.lembretes.length === 1 ? "Adiar este lembrete" : "Adiar os lembretes desta tarefa"}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Adiar os lembretes de ${g.tarefaTitulo}`} data-acao="adiar"><Clock /></Button>
        </DropdownMenuTrigger>
      </Dica>
      <DropdownMenuContent className="min-w-40">
        <DropdownMenuLabel>Lembrar de novo</DropdownMenuLabel>
        {ADIAMENTOS.map((a) => <DropdownMenuItem key={a.dias} onSelect={() => aoAdiar(a.dias, a.aviso)}>{a.rotulo}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * "Se sobrar tempo" (4.4): o que pede atenção e não está no dia, uma linha por tarefa com os motivos dentro, e um clique
 * para trazer para hoje. Com pouco pedindo, entram tarefas para adiantar.
 */
export function SeSobrarTempo({ lista, carga }: { lista: Pick<ListaDoDia, "sobrar" | "adiantar">; carga: CargaDoDia }) {
  const { adiados, reativarTodos } = useLembretes();
  const [tudo, setTudo] = useState(false);
  const { sobrar, adiantar } = lista;
  const mostrados = tudo ? sobrar : sobrar.slice(0, VISIVEIS);
  const escondidos = sobrar.length - mostrados.length;
  const criticos = sobrar.filter((g) => g.gravidade === "critico").length;
  const recado = criticos ? "Não pode esperar? Traga para hoje."
    : carga.estado === "nao-cabe" ? "Hoje não sobra: o dia já está cheio."
      : carga.semHorario > 0 && carga.sobra > 0 ? `Pela conta, sobram ${duracao(carga.sobra)}.` : null;

  return (
    <Secao
      titulo="Se sobrar tempo"
      icone={<Feather />}
      contagem={sobrar.length || undefined}
      acoes={
        <>
          {recado && <span data-slot="recado-da-sobra" className="hidden text-xs text-muted-foreground tabular-nums @lg/lista:inline">{recado}</span>}
          {adiados > 0 && (
            <Dica texto="Mostrar de novo os lembretes adiados">
              <Button variant="ghost" size="sm" className="-my-1" onClick={reativarTodos}><AlarmClockOff /> {adiados === 1 ? "1 adiado" : `${adiados} adiados`}</Button>
            </Dica>
          )}
        </>
      }
    >
      <div data-slot="se-sobrar" className="overflow-hidden rounded-xl border bg-card elevado">
        <AnimatePresence initial={false}>
          {mostrados.map((g) => <LinhaDaTarefa key={g.id} grupo={g} />)}
          {sobrar.length === 0 && adiantar.length === 0 && (
            <motion.div key="tudo-em-dia" {...itemRemovivel} className="overflow-hidden">
              <p className="flex items-center gap-2.5 px-4 py-3 text-[13px] text-muted-foreground">
                <CircleCheck aria-hidden className="size-4 shrink-0 text-sucesso" />
                <span><strong className="font-semibold text-foreground">Tudo em dia.</strong> Nada atrasado nem pedindo retorno fora do seu dia.</span>
              </p>
            </motion.div>
          )}
          {adiantar.map((s) => <LinhaParaAdiantar key={`adiantar:${s.tarefa.id}`} sugestao={s} />)}
        </AnimatePresence>
        {(escondidos > 0 || (tudo && sobrar.length > VISIVEIS)) && (
          <button
            type="button"
            onClick={() => setTudo((v) => !v)}
            className="flex h-8 w-full items-center justify-center gap-1 border-t border-borda-cartao text-xs font-medium text-muted-foreground transition-colors outline-none sem-selecao hover:bg-accent/50 hover:text-foreground focus-visible:bg-accent/50 focus-visible:text-foreground"
          >
            {tudo ? "Mostrar menos" : escondidos === 1 ? "Mostrar mais 1 tarefa" : `Mostrar mais ${escondidos} tarefas`}
          </button>
        )}
      </div>
    </Secao>
  );
}

/** O que é só "bom saber", para o painel recolhido no fim da tela. */
export function ParaFicarDeOlho({ grupos }: { grupos: GrupoDeLembretes[] }) {
  return (
    <div data-slot="de-olho" className="overflow-hidden rounded-xl border bg-card elevado">
      <AnimatePresence initial={false}>{grupos.map((g) => <LinhaDaTarefa key={g.id} grupo={g} />)}</AnimatePresence>
    </div>
  );
}

function BotaoTrazer({ tarefa: t }: { tarefa: Tarefa }) {
  const { focar } = useFocar();
  return (
    <Dica texto="Trazer para hoje: entra no foco e na lista do dia">
      <Button variant="ghost" size="icon-sm" aria-label={`Trazer “${t.titulo}” para hoje`} data-acao="trazer-para-hoje" onClick={() => void focar(t)}><Target /></Button>
    </Dica>
  );
}

/** Nada pede esta tarefa: é a que mais rende se o dia tiver folga. */
function LinhaParaAdiantar({ sugestao: { tarefa: t, motivos } }: { sugestao: SugestaoFoco }) {
  const { dados } = useNexo();
  return (
    <motion.div {...itemRemovivel} data-slot="adiantar" data-tarefa={t.id} className="overflow-hidden border-b border-borda-cartao last:border-b-0">
      <MenuContextoTarefa tarefa={t}>
        <div className="flex items-center gap-3 px-4 py-2 transition-colors hover:bg-accent/40">
          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"><Feather aria-hidden className="size-3.5" /></span>
          <div className="min-w-0 flex-1">
            <Link href={`/tarefas/${t.id}`} className="block w-fit max-w-full truncate rounded-sm text-[13px] leading-snug font-medium outline-none hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/35">{t.titulo}</Link>
            <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <span>Dá para adiantar</span>
              {motivos.length > 0 && <><span aria-hidden>·</span><span>{motivos.join(", ")}</span></>}
              <CatTag cat={dados?.categorias.items.find((c) => c.id === t.categoriaId)} className="max-w-40" />
            </p>
          </div>
          <BotaoTrazer tarefa={t} />
        </div>
      </MenuContextoTarefa>
    </motion.div>
  );
}

const SELO_DO_MOTIVO: Record<Gravidade, "perigo" | "alerta" | "secondary"> = { critico: "perigo", atencao: "alerta", info: "secondary" };

/**
 * Uma tarefa que pede atenção: o título uma vez só, os motivos como selos numa linha (a cor diz a gravidade)
 * e, embaixo, só o que dá para resolver ali mesmo: o passo vencido ou de hoje, com o botão de concluir.
 * A explicação de cada motivo fica na dica do selo, para a lista não virar um bloco de texto.
 */
function LinhaDaTarefa({ grupo: g }: { grupo: GrupoDeLembretes }) {
  const { dados, atualizarTarefa, toast } = useNexo();
  const tarefa = dados?.tarefas.find((t) => t.id === g.tarefaId);
  const Icone = ICONE_LEMBRETE[g.lembretes[0].tipo];
  const href = `/tarefas/${g.tarefaId}`;
  const repeticoes = useRepeticoes();
  const { cobrar } = useCobrar();
  // grupo de um modelo que se repete: não há tarefa ainda, as ações são criar ou pular
  const repeticao = g.modeloId && g.data ? { modeloId: g.modeloId, data: g.data } : null;
  const comPasso = g.lembretes.filter((l) => l.passoId);

  const concluirPasso = async (l: Lembrete) => {
    if (!l.registroId || !l.passoId) return;
    const { registroId, passoId } = l;
    if (await atualizarTarefa(l.tarefaId, (x) => comPassoAlternado(x, registroId, passoId, true))) toast("Passo concluído.");
  };

  const linha = (
    <div className="group/lembrete flex items-start gap-3 px-4 py-3 transition-colors hover:bg-accent/40">
      <span className={cn("mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full", TOM_GRAVIDADE[g.gravidade])}>
        <Icone className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        {repeticao ? (
          <span className="block truncate text-sm leading-7 font-semibold tracking-tight">{g.tarefaTitulo}</span>
        ) : (
          <Link
            href={href}
            className="block truncate rounded-sm text-sm leading-7 font-semibold tracking-tight outline-none hover:underline focus-visible:underline"
          >
            {g.tarefaTitulo}
          </Link>
        )}
        <ul data-slot="motivos" className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          {g.lembretes.map((l, i) => {
            // o texto de um passo já aparece logo abaixo, com o botão de concluir
            const explicacao = l.passoId ? "" : l.detalhe;
            // Só o motivo mais forte (a lista vem do mais grave para o menos) é um selo colorido. Os outros são
            // texto calmo com um ponto da cor da gravidade: quatro selos em fila gritavam mais que o título (3.39).
            const selo = i === 0 ? (
              <Badge variant={SELO_DO_MOTIVO[l.gravidade]}>
                {l.titulo}
                {explicacao && <span className="sr-only">. {explicacao}</span>}
              </Badge>
            ) : (
              <span className="inline-flex min-h-5 items-center gap-1.5 text-xs text-muted-foreground">
                <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", PONTO_DA_GRAVIDADE[l.gravidade])} />
                {l.titulo}
                {explicacao && <span className="sr-only">. {explicacao}</span>}
              </span>
            );
            return (
              <li key={l.id} data-slot="motivo" data-tipo={l.tipo} data-gravidade={l.gravidade} data-principal={i === 0 ? "" : undefined} className="inline-flex">
                {explicacao ? <Dica texto={explicacao}>{selo}</Dica> : selo}
              </li>
            );
          })}
        </ul>
        {comPasso.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1">
            {comPasso.map((l) => {
              // passo com outra pessoa: quem conclui é ela; o que dá para fazer daqui é cobrar (4.2)
              const passo = tarefa?.registros.find((r) => r.id === l.registroId)?.proximosPassos.find((p) => p.id === l.passoId);
              const deOutro = !!passo && !passoEhMeu(passo);
              return (
              <li key={l.id} data-slot="passo-do-motivo" className="flex min-h-6 min-w-0 items-center gap-2 text-[13px]">
                <ListTodo aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 truncate">{l.detalhe}</span>
                {deOutro ? (
                  <>
                    <Button variant="outline" size="sm" className="h-6 shrink-0" data-acao="cobrar-passo" onClick={() => void cobrar(l.tarefaId, { registroId: l.registroId, passoId: l.passoId })}>
                      <MessageSquareReply /> Cobrar
                    </Button>
                    {passo.cobradoEm && <span data-slot="cobrado-em" className="shrink-0 text-xs text-muted-foreground">cobrado {dataRelativa(passo.cobradoEm)}</span>}
                  </>
                ) : (
                  <Button variant="outline" size="sm" className="h-6 shrink-0" onClick={() => concluirPasso(l)} data-acao="concluir-passo">
                    <Check /> Concluir
                  </Button>
                )}
              </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        {repeticao && (
          <>
            <Button size="sm" className="mr-1" data-acao="criar-da-repeticao" onClick={() => repeticoes.criar(repeticao.modeloId)}>
              <Plus /> Criar agora
            </Button>
            <Button variant="ghost" size="sm" className="mr-1" data-acao="pular-repeticao" onClick={() => repeticoes.pular(repeticao.modeloId, repeticao.data)}>
              Pular esta vez
            </Button>
          </>
        )}
        <BotaoAdiar grupo={g} />
        {tarefa && !ehFocoHoje(tarefa) && <BotaoTrazer tarefa={tarefa} />}
      </div>
    </div>
  );

  return (
    <motion.div
      {...itemRemovivel}
      data-slot="lembrete"
      data-tarefa={g.tarefaId || undefined}
      data-gravidade={g.gravidade}
      className="overflow-hidden border-b border-borda-cartao last:border-b-0"
    >
      {tarefa ? <MenuContextoTarefa tarefa={tarefa}>{linha}</MenuContextoTarefa> : linha}
    </motion.div>
  );
}
