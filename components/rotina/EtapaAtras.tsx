"use client";

// Etapa 1 do Começar o dia: o que ficou para trás. Desde a 4.5 vêm CINCO POR DIA (o lote de lib/atrasados.ts), os que
// mais importam primeiro, com a decisão de cada um ao alcance de um clique e, embaixo, os que faltam de uma vez só.
// A primeira opção de cada um é "Fazer hoje" (4.6): ele entra no plano de hoje, e a linha no rodapé mostra o dia se
// montando. O item decidido continua no lugar, marcado, para se ver o que já foi.

import Link from "next/link";
import { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlarmClock, ArrowRight, ArrowUpRight, CalendarOff, CalendarX2, Check, CircleSlash, Ellipsis, MessageSquareReply, PartyPopper, Plus, Target } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { useCobrar } from "@/components/Esperando";
import { MenuContextoTarefa, useAcoesTarefa } from "@/components/MenuTarefa";
import { AcoesEmLote, useDecidirEmLote } from "@/components/atrasados/DecidirEmLote";
import { CatTag, NumeroAnimado, PrioBadge, SeletorStatus } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controles";
import { SeletorData } from "@/components/ui/data";
import { Unidades } from "@/components/ui/graficos";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/menu";
import { Dica } from "@/components/ui/popover";
import { comLembrete, comPassoAlternado, comPrazoDoPasso } from "@/lib/acoes";
import { itemLista, lista, suave } from "@/lib/animacoes";
import { plural } from "@/lib/assistente";
import { type Atrasado, type ContagemDosAtrasados, LOTE, type LoteDoDia, chaveDoAtraso, mudancasEmLote, semFazerHoje, situacaoDoAtraso } from "@/lib/atrasados";
import { type CargaDoDia, fraseDaCarga } from "@/lib/carga-do-dia";
import { aberta, dataRelativa, passoEhMeu } from "@/lib/lembretes";
import { Categoria, Tarefa, dataCurta, nomeStatus } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { CabecalhoEtapa } from "./pecas";

// O seletor de data compacto ganha contorno aqui para se ler como botão de decisão dentro da linha.
const SELETOR = "bg-card text-foreground ring-1 ring-border ring-inset dark:bg-input/20";

export function EtapaAtras({
  lote, contagem, tarefas, categorias, hoje, jaEraFoco, abrirTarefa, aoSair,
}: {
  lote: LoteDoDia;
  contagem: ContagemDosAtrasados;
  tarefas: Tarefa[];
  categorias: Categoria[];
  hoje: string;
  /** As tarefas que já eram foco ao abrir a janela: desfazer um "Fazer hoje" não as tira do plano. */
  jaEraFoco: ReadonlySet<string>;
  abrirTarefa: (t: Tarefa) => void;
  /** Um link daqui leva a outra tela: a janela fecha. */
  aoSair: () => void;
}) {
  // um cartão por tarefa, na ordem do lote, só com os itens dela que estão nele
  const grupos: { t: Tarefa; itens: Atrasado[] }[] = [];
  for (const a of lote.itens) {
    const g = grupos.find((x) => x.t.id === a.tarefaId);
    if (g) { g.itens.push(a); continue; }
    const t = tarefas.find((x) => x.id === a.tarefaId);
    if (t) grupos.push({ t, itens: [a] });
  }

  if (contagem.total === 0) {
    return (
      <div data-slot="nada-atrasado" className="flex min-h-[21rem] flex-col items-center justify-center gap-2 text-center">
        <motion.span
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 420, damping: 24 }}
          className="mb-1 inline-flex size-12 items-center justify-center rounded-full bg-sucesso/14 text-sucesso"
        >
          <Check className="size-6" strokeWidth={2.5} />
        </motion.span>
        <strong className="text-[15px] titulo">Nada atrasado</strong>
        <p className="max-w-sm text-[13px] text-muted-foreground">
          Nenhum prazo vencido, lembrete de voltar ou passo atrasado. Pode seguir direto para o plano de hoje.
        </p>
      </div>
    );
  }

  const tudoResolvido = contagem.decididos === contagem.total;
  const eraMuito = contagem.total + contagem.fora > LOTE;

  return (
    <div>
      <CabecalhoEtapa
        titulo="O que ficou para trás"
        descricao={eraMuito ? "Cinco por dia. Traga para hoje o que der e remarque o resto." : "Traga para hoje o que der e dê um destino ao resto."}
        lado={
          <div data-slot="pendencias-resolvidas" className="w-32">
            <div className={cn("mb-1.5 flex items-center justify-end gap-1.5 text-xs font-medium tabular-nums", tudoResolvido ? "text-sucesso" : "text-muted-foreground")}>
              {tudoResolvido && <PartyPopper className="size-3.5" />}
              {contagem.decididos} de {contagem.total} {contagem.total === 1 ? "decidido" : "decididos"}
            </div>
            <Unidades feitas={contagem.decididos} total={contagem.total} rotulo="Itens decididos" />
          </div>
        }
      />
      <motion.div variants={lista} initial="escondido" animate="visivel" className="flex flex-col gap-3">
        {grupos.map(({ t, itens }) => (
          <motion.div key={t.id} variants={itemLista} initial="escondido" animate="visivel" layout="position">
            <CartaoDeAtrasados itens={itens} tarefa={t} categoria={categorias.find((c) => c.id === t.categoriaId) ?? null} hoje={hoje} jaEraFoco={jaEraFoco.has(t.id)} abrirTarefa={abrirTarefa} />
          </motion.div>
        ))}
      </motion.div>
      {contagem.passosAntigos > 0 && (
        <p data-slot="atrasados-antigos" className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-relaxed text-muted-foreground">
          <span>
            {contagem.passosAntigos === 1 ? "1 passo venceu" : `${contagem.passosAntigos} passos venceram`} há mais de 30 dias. O que passou desse ponto costuma se resolver melhor de uma vez.
          </span>
          <Button variant="link" size="sm" asChild className="h-6 px-0 text-xs">
            <Link href="/pendencias?ver=antigos" onClick={aoSair}>Resolver em lote <ArrowRight /></Link>
          </Button>
        </p>
      )}
    </div>
  );
}

/** O dia se montando enquanto se decide o que ficou para trás: o que já está no plano de hoje e se ainda cabe. */
export function BarraDoPlano({ focos, carga }: { focos: Tarefa[]; carga: CargaDoDia }) {
  const n = focos.length;
  const passou = carga.estado === "nao-cabe";
  return (
    <AnimatePresence initial={false}>
      {n > 0 && (
        <motion.div key="plano" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={suave} className="shrink-0 overflow-hidden">
          <div data-slot="barra-do-plano" data-total={n} className="flex items-center gap-2.5 border-t bg-primary/[0.06] px-5 py-2 dark:bg-primary/[0.12]">
            <span aria-hidden className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-solido text-primary-foreground"><Target className="size-3.5" /></span>
            <p role="status" className="min-w-0 flex-1 truncate text-[13px]">
              <span className="font-medium"><NumeroAnimado valor={n} /> no plano de hoje</span>
              <span className="text-muted-foreground"> · {focos.map((t) => t.titulo).join(", ")}</span>
            </p>
            {carga.estado !== "sem-expediente" && (
              <Dica texto={fraseDaCarga(carga).detalhe}>
                <span data-slot="plano-cabe" tabIndex={0} className={cn("shrink-0 rounded-sm text-xs font-medium tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/50", passou ? "text-alerta" : "text-muted-foreground")}>{fraseDaCarga(carga).titulo}</span>
              </Dica>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * "Fazer hoje" e, depois de clicado, a marca de que o item está no plano (clicar de novo desfaz). `soltar`: ao
 * desfazer, a tarefa também deixa de ser foco.
 */
function FazerHoje({ item, tarefa: t, hoje, noPlano, soltar, sobre }: { item: Atrasado; tarefa: Tarefa; hoje: string; noPlano: boolean; soltar: boolean; /** O nome do item, para quem não vê a linha. */ sobre: string }) {
  const { atualizarTarefa } = useNexo();
  return noPlano ? (
    <Dica texto="Clique para tirar do plano de hoje">
      <Button variant="ghost" size="sm" data-acao="fazer-hoje" aria-pressed aria-label={`No plano de hoje: ${sobre}`} onClick={() => void atualizarTarefa(t.id, (x) => semFazerHoje(x, item, soltar))}
        className="bg-primary/12 text-primary-texto hover:bg-primary/18 hover:text-primary-texto dark:bg-primary/20 dark:text-foreground dark:hover:text-foreground">
        <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 520, damping: 26 }} className="inline-flex"><Check strokeWidth={2.5} /></motion.span> No plano de hoje
      </Button>
    </Dica>
  ) : (
    <Dica texto="Entra no plano de hoje, como foco">
      <Button variant="outline" size="sm" data-acao="fazer-hoje" aria-pressed={false} aria-label={`Fazer hoje: ${sobre}`} onClick={() => { for (const m of mudancasEmLote([item], { tipo: "hoje", data: hoje })) void atualizarTarefa(m.id, m.fn); }}>
        <Target className="text-primary" /> Fazer hoje
      </Button>
    </Dica>
  );
}

/** O rodapé da etapa: decidir de uma vez os que faltam e, com o lote pronto, a escolha de seguir com mais cinco. */
export function BarraDoLote({ lote, contagem, tarefas, hoje, mais }: { lote: LoteDoDia; contagem: ContagemDosAtrasados; tarefas: Tarefa[]; hoje: string; mais: () => void }) {
  const faltam = lote.itens.filter((a) => situacaoDoAtraso(a, tarefas.find((t) => t.id === a.tarefaId), hoje) === "pendente");
  const pronto = contagem.total > 0 && faltam.length === 0;
  const espera = contagem.fora > 0 ? `${contagem.fora === 1 ? "Mais 1 espera" : `Mais ${contagem.fora} esperam`} a vez` : "";
  const mostrar = faltam.length > 1 || (faltam.length === 1 && !!espera) || pronto;
  return (
    <AnimatePresence initial={false}>
      {mostrar && (
        <motion.div key="barra" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={suave} className="shrink-0 overflow-hidden">
          <div data-slot="barra-do-lote" data-pronto={pronto || undefined} className="flex min-h-13 flex-wrap items-center gap-x-3 gap-y-2 border-t bg-muted/35 px-5 py-2.5">
            {pronto ? (
              <>
                <span aria-hidden className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-sucesso/14 text-sucesso"><Check className="size-3.5" strokeWidth={2.5} /></span>
                <p className="min-w-0 flex-1 text-[13px]" role="status">
                  <span className="font-medium">{contagem.total === 1 ? "O de hoje está decidido." : `Os ${contagem.total} de hoje estão decididos.`}</span>
                  {espera && <span className="text-muted-foreground"> {espera}, sem pressa.</span>}
                </p>
                {contagem.fora > 0 && <Button variant="outline" size="sm" data-acao="mais-atrasados" onClick={mais}><Plus /> {contagem.fora < LOTE ? `Ver ${contagem.fora === 1 ? "o que falta" : `os ${contagem.fora} que faltam`}` : `Mais ${LOTE}`}</Button>}
              </>
            ) : (
              <>
                <p className="min-w-0 flex-1 basis-40 text-[13px] leading-snug">
                  <span className="font-medium">{faltam.length === 1 ? "Falta 1" : `Os ${faltam.length} que faltam`}</span>
                  {espera && <span data-slot="esperam-a-vez" className="block text-xs text-muted-foreground">{espera}</span>}
                </p>
                {faltam.length > 1 && <AcoesEmLote itens={faltam} />}
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** O que mais dá para fazer com um item além da decisão à vista. */
function MenuDoItem({ item, rotulo, tarefa, hoje }: { item: Atrasado; rotulo: string; tarefa: Tarefa; /** Passo de outra pessoa: à vista fica o "Cobrar", e trazer para hoje vem aqui. */ hoje?: string }) {
  const { decidir } = useDecidirEmLote();
  const passo = item.tipo === "passo";
  const temData = passo ? true : !!tarefa.prazo;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={rotulo} data-slot="menu-do-atrasado" className="size-7 text-muted-foreground"><Ellipsis /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {hoje && <DropdownMenuItem data-acao="menu-fazer-hoje" onSelect={() => void decidir([item], { tipo: "hoje", data: hoje })}><Target /> Fazer hoje: entra no plano</DropdownMenuItem>}
        <DropdownMenuItem data-acao="tirar-a-data" disabled={!temData} onSelect={() => void decidir([item], { tipo: "sem_data" })}><CalendarOff /> Tirar a data: continua em aberto</DropdownMenuItem>
        {passo && <DropdownMenuItem data-acao="descartar" onSelect={() => void decidir([item], { tipo: "descartar" })}><CircleSlash /> Descartar: não vai ser feito</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CartaoDeAtrasados({
  itens, tarefa: t, categoria, hoje, jaEraFoco, abrirTarefa,
}: {
  itens: Atrasado[]; tarefa: Tarefa; categoria: Categoria | null; hoje: string; jaEraFoco: boolean; abrirTarefa: (t: Tarefa) => void;
}) {
  const acoes = useAcoesTarefa();
  // desfazer um item só tira a tarefa do plano se nada mais dela (com data) foi trazido e se ela já não estava nele
  const soltar = (a: Atrasado) => a.tipo === "lembrete" || (!jaEraFoco && !itens.some((o) => o !== a && o.tipo !== "lembrete" && situacaoDoAtraso(o, t, hoje) === "para_hoje"));
  return (
    <MenuContextoTarefa tarefa={t}>
      <article data-slot="pendencia" data-tarefa={t.id} className="overflow-hidden rounded-xl border bg-card elevado">
        <div className="flex items-start gap-2 py-3 pr-2.5 pl-3.5">
          <div className="min-w-0 flex-1">
            <CatTag cat={categoria} className="text-xs" />
            <div className="mt-0.5 text-sm leading-snug font-semibold tracking-tight">{t.titulo}</div>
          </div>
          <SeletorStatus status={t.status} aoMudar={(s) => acoes.mudarStatus(t, s)} className="mt-0.5" />
          <PrioBadge p={t.prioridade} className="mt-0.5" />
          <Dica texto="Abrir a tarefa e fechar esta janela">
            <Button variant="ghost" size="icon-sm" aria-label={`Abrir a tarefa ${t.titulo}`} onClick={() => abrirTarefa(t)}>
              <ArrowUpRight />
            </Button>
          </Dica>
        </div>
        <div className="divide-y border-t bg-muted/30 dark:bg-muted/20">
          {itens.map((a) => (a.tipo === "passo" ? <LinhaDoPasso key={chaveDoAtraso(a)} item={a} tarefa={t} hoje={hoje} soltar={soltar(a)} /> : <LinhaDaTarefa key={chaveDoAtraso(a)} item={a} tarefa={t} hoje={hoje} soltar={soltar(a)} />))}
        </div>
      </article>
    </MenuContextoTarefa>
  );
}

/** O prazo da tarefa ou o lembrete de voltar. */
function LinhaDaTarefa({ item: a, tarefa: t, hoje, soltar }: { item: Atrasado; tarefa: Tarefa; hoje: string; soltar: boolean }) {
  const { atualizarTarefa } = useNexo();
  const situacao = situacaoDoAtraso(a, t, hoje);
  const ok = situacao !== "pendente";
  const noPlano = situacao === "para_hoje";
  const fechada = !aberta(t);
  if (a.tipo === "prazo")
    return (
      <LinhaDecisao
        tipo="prazo"
        resolvido={ok}
        noPlano={noPlano}
        icone={<CalendarX2 />}
        tom="bg-destructive/12 text-destructive"
        titulo={
          !ok ? `Prazo venceu ${dataRelativa(t.prazo)}`
          : fechada ? `Tarefa ${nomeStatus(t.status).toLowerCase()}`
          : noPlano ? "O prazo agora é hoje"
          : t.prazo ? `Novo prazo: ${dataCurta(t.prazo)}`
          : "Ficou sem prazo"
        }
        detalhe={`Era para ${dataCurta(a.era)}`}
      >
        {!fechada && (
          <>
            {(!ok || noPlano || t.prazo === hoje) && <FazerHoje item={a} tarefa={t} hoje={hoje} noPlano={noPlano} soltar={soltar} sobre={t.titulo} />}
            {!noPlano && <SeletorData prazo compacto valor={ok ? (t.prazo ?? "") : ""} aoMudar={(v) => atualizarTarefa(t.id, (x) => ({ ...x, prazo: v || null }))}
              placeholder={ok ? "Definir prazo" : "Remarcar"} aria-label="Novo prazo da tarefa" className={SELETOR} />}
            <MenuDoItem item={a} tarefa={t} rotulo={`Mais ações para o prazo de ${t.titulo}`} />
          </>
        )}
      </LinhaDecisao>
    );
  return (
    <LinhaDecisao
      tipo="followup"
      resolvido={ok}
      noPlano={noPlano}
      icone={<AlarmClock />}
      tom="bg-alerta/16 text-alerta"
      titulo={
        !ok ? (t.lembrarEm === hoje ? "Lembrete de voltar: é hoje" : `Lembrete de voltar: era ${dataRelativa(t.lembrarEm)}`)
        : fechada ? `Tarefa ${nomeStatus(t.status).toLowerCase()}`
        : noPlano ? "Você volta nela hoje"
        : t.lembrarEm ? `Volto a lembrar ${dataRelativa(t.lembrarEm)}`
        : "Lembrete de voltar encerrado"
      }
      detalhe="Você pediu para voltar nesta tarefa"
    >
      {!fechada && (
        <>
          {(!ok || noPlano) && <FazerHoje item={a} tarefa={t} hoje={hoje} noPlano={noPlano} soltar={soltar} sobre={t.titulo} />}
          {!ok && (
            <Button variant="ghost" size="sm" data-acao="followup-feito" onClick={() => atualizarTarefa(t.id, (x) => comLembrete(x, null))}>
              <Check /> Já cuidei
            </Button>
          )}
          {!noPlano && <SeletorData compacto valor={ok ? (t.lembrarEm ?? "") : ""} aoMudar={(v) => atualizarTarefa(t.id, (x) => comLembrete(x, v || null))}
            placeholder={ok ? "Lembrar de novo" : "Lembrar depois"} aria-label="Nova data do lembrete de voltar" className={SELETOR} />}
        </>
      )}
    </LinhaDecisao>
  );
}

function LinhaDoPasso({ item: a, tarefa: t, hoje, soltar }: { item: Atrasado; tarefa: Tarefa; hoje: string; soltar: boolean }) {
  const { atualizarTarefa } = useNexo();
  const { cobrar } = useCobrar();
  const [rid, pid] = [a.registroId!, a.passoId!];
  const r = t.registros.find((x) => x.id === rid);
  const p = r?.proximosPassos.find((x) => x.id === pid);
  const fechada = !aberta(t);
  if (!p) {
    // saiu da lista: descartado, juntado com outro igual ou levado para outra tarefa. O texto continua no registro.
    const saiu = [...(r?.passosDescartados ?? []), ...(r?.passosJuntados ?? [])].find((x) => x.id === pid);
    return (
      <LinhaDecisao tipo="passo" resolvido icone={null} tom="" titulo={saiu?.texto ?? "Este passo saiu das pendências"} neutro
        detalhe={!saiu ? "Resolvido em outro lugar" : "juntadoEm" in saiu ? "Juntado com outro igual" : "movidoPara" in saiu && saiu.movidoPara ? "Foi para outra tarefa" : "Descartado: fica guardado no registro"} />
    );
  }
  const situacao = situacaoDoAtraso(a, t, hoje);
  const ok = situacao !== "pendente";
  const noPlano = situacao === "para_hoje";
  const meu = passoEhMeu(p);
  const dono = meu ? "" : `com ${p.responsavel} · `;
  return (
    <div data-slot="decisao" data-tipo="passo" data-resolvido={ok || undefined} data-no-plano={noPlano || undefined} className="flex items-center gap-2.5 py-2 pr-2.5 pl-3.5">
      <span className="inline-flex size-6 shrink-0 items-center justify-center">
        <Checkbox
          redondo
          checked={p.feito}
          disabled={fechada}
          aria-label={p.feito ? "Reabrir passo" : "Concluir passo"}
          onCheckedChange={(v) => atualizarTarefa(t.id, (y) => comPassoAlternado(y, rid, pid, v === true))}
        />
      </span>
      <div className="min-w-0 flex-1">
        <div className={cn("text-[13px] leading-snug transition-colors duration-300 [overflow-wrap:anywhere]", p.feito && "text-muted-foreground line-through decoration-muted-foreground/50")}>
          {p.texto}
        </div>
        <div className={cn("mt-0.5 text-xs", noPlano ? "text-primary-texto dark:text-foreground" : ok ? "text-sucesso" : "text-muted-foreground")}>
          {p.feito ? "Passo concluído"
            : fechada ? `Tarefa ${nomeStatus(t.status).toLowerCase()}`
            : situacao === "cobrado" ? `${dono}cobrado hoje`
            : noPlano ? `${dono}para hoje`
            : !p.prazo ? `${dono}ficou sem data`
            : ok ? `${dono}novo prazo: ${dataCurta(p.prazo)}`
            : `${dono}venceu ${dataRelativa(p.prazo)}`}
        </div>
      </div>
      {!p.feito && !fechada && (
        <div className="flex shrink-0 items-center gap-1">
          {!meu && !ok && (
            <Dica texto="Copia a mensagem pronta para mandar">
              <Button variant="ghost" size="sm" data-acao="cobrar" onClick={() => void cobrar(t.id, { registroId: rid, passoId: pid })}><MessageSquareReply /> Cobrar</Button>
            </Dica>
          )}
          {(noPlano || (meu && (!ok || p.prazo === hoje))) && <FazerHoje item={a} tarefa={t} hoje={hoje} noPlano={noPlano} soltar={soltar} sobre={p.texto} />}
          {!noPlano && <SeletorData prazo compacto valor={ok && situacao !== "cobrado" ? (p.prazo ?? "") : ""} aoMudar={(v) => atualizarTarefa(t.id, (y) => comPrazoDoPasso(y, rid, pid, v || null))}
            placeholder={ok && situacao !== "cobrado" ? "Definir prazo" : "Remarcar"} aria-label="Novo prazo do passo" className={SELETOR} />}
          <MenuDoItem item={a} tarefa={t} rotulo={`Mais ações para o passo: ${p.texto}`} hoje={!meu && !noPlano ? hoje : undefined} />
        </div>
      )}
    </div>
  );
}

function LinhaDecisao({
  tipo, resolvido, noPlano, icone, tom, titulo, detalhe, neutro, children,
}: {
  tipo: string; resolvido: boolean; /** Entrou no plano de hoje: a cor é a de "é seu, está escolhido". */ noPlano?: boolean; icone: ReactNode; tom: string; titulo: string; detalhe: string; children?: ReactNode;
  /** Resolvido, mas não "deu certo": saiu da lista (descartado, juntado, movido). */
  neutro?: boolean;
}) {
  return (
    <div data-slot="decisao" data-tipo={tipo} data-resolvido={resolvido || undefined} data-no-plano={noPlano || undefined} className="flex items-center gap-2.5 py-2 pr-2.5 pl-3.5">
      <span
        className={cn(
          "inline-flex size-6 shrink-0 items-center justify-center rounded-full transition-colors duration-200 [&_svg]:size-3.5",
          neutro ? "bg-foreground/8 text-muted-foreground" : noPlano ? "bg-primary/12 text-primary-texto dark:bg-primary/20 dark:text-foreground" : resolvido ? "bg-sucesso/14 text-sucesso" : tom,
        )}
      >
        {resolvido ? (
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 24 }} className="inline-flex">
            {neutro ? <CircleSlash /> : noPlano ? <Target /> : <Check strokeWidth={2.5} />}
          </motion.span>
        ) : (
          icone
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className={cn("truncate text-[13px] leading-snug font-medium", neutro ? "font-normal text-muted-foreground line-through decoration-muted-foreground/50" : noPlano ? "text-primary-texto dark:text-foreground" : resolvido && "text-sucesso")}>{titulo}</div>
        <div className="mt-0.5 truncate text-xs text-muted-foreground">{detalhe}</div>
      </div>
      <div className="flex shrink-0 items-center gap-1">{children}</div>
    </div>
  );
}
