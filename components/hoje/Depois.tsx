"use client";

// "Depois" (4.4): o resto do dia numa lista só, na ordem da hora. Reunião, bloco da rotina e foco são linhas do mesmo
// trilho; o que não tem hora marcada mostra a hora em que caberia, com o "~" na frente, e um clique reserva.

import Link from "next/link";
import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, CalendarClock, CornerDownRight, Info, type LucideIcon, Presentation, Target } from "lucide-react";
import { BarraDaCarga, useReservarFocos } from "@/components/carga/CargaDoDia";
import { VISUAL_DO_BLOCO } from "@/components/jornada/pecas";
import { MenuContextoTarefa } from "@/components/MenuTarefa";
import { useNexo } from "@/components/Provider";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/popover";
import { itemRemovivel } from "@/lib/animacoes";
import type { CargaDoDia } from "@/lib/carga-do-dia";
import { duracao, emMinutos } from "@/lib/jornada";
import type { LinhaDoDia } from "@/lib/lista-do-dia";
import { cn } from "@/lib/utils";
import { AcoesDaTarefa, DoPlanoDaSemana, MetaDaTarefa, PassosDaTarefa } from "./FocoHoje";
import { BotaoAdiar } from "./SeSobrarTempo";
import { Participantes, Pauta } from "./ReunioesDeHoje";

const MUITOS_FOCOS = 3;

type Tom = { icone: LucideIcon; tom: string };
function visual(l: LinhaDoDia): Tom {
  switch (l.tipo) {
    case "reuniao": return { icone: Presentation, tom: "bg-info/14 text-info" };
    case "prazo": return { icone: CalendarClock, tom: "bg-alerta/16 text-alerta" };
    case "pausa": return { icone: VISUAL_DO_BLOCO.pausa.icone, tom: "text-muted-foreground" };
    case "repete": return { icone: CornerDownRight, tom: "text-muted-foreground" };
    case "atividade": return { icone: VISUAL_DO_BLOCO.atividade.icone, tom: "bg-muted text-muted-foreground" };
    default: return { icone: l.foco ? Target : VISUAL_DO_BLOCO.tarefa.icone, tom: "bg-primary/12 text-primary" };
  }
}

const TITULO = "rounded-sm text-sm leading-snug font-semibold tracking-tight [overflow-wrap:anywhere] outline-none hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/35";
const TITULO_FINO = "min-w-0 rounded-sm text-[13px] leading-snug [overflow-wrap:anywhere] outline-none";

/** A coluna da hora. A sugerida é um botão: dizer "é aí mesmo" e reservar são o mesmo gesto. */
function Hora({ linha: l, carga }: { linha: LinhaDoDia; carga: CargaDoDia }) {
  const { estado } = useNexo();
  const reservar = useReservarFocos();
  if (!l.inicio) return <span className="sr-only">Sem horário</span>;
  if (l.sugerido && l.tarefa) {
    const id = l.tarefa.id;
    return (
      <Dica texto={`É onde cabe no seu dia, por volta das ${l.inicio}. Clique para reservar esse horário na rotina`}>
        <button type="button" data-slot="hora-sugerida" disabled={!!estado?.somenteLeitura} onClick={() => void reservar(carga, id, l.pedacos)}
          aria-label={`Por volta das ${l.inicio}, sugestão do app. Reservar o horário de “${l.tarefa.titulo}”`}
          className="relative -mx-1 rounded-md px-1 py-0.5 text-[13px] leading-5 text-muted-foreground underline decoration-muted-foreground/50 decoration-dotted underline-offset-[3px] tabular-nums outline-none transition-colors after:absolute after:-inset-1 hover:bg-accent hover:text-foreground hover:decoration-current focus-visible:ring-[3px] focus-visible:ring-ring/35 disabled:pointer-events-none">
          ~{l.inicio}
        </button>
      </Dica>
    );
  }
  return <time className={cn("text-[13px] leading-6 tabular-nums", l.tipo === "pausa" || l.tipo === "repete" ? "text-muted-foreground" : "font-semibold")}>{l.inicio}</time>;
}

const quando = (l: LinhaDoDia) => (l.inicio && l.fim ? `até ${l.fim} · ${duracao(emMinutos(l.fim) - emMinutos(l.inicio))}` : "");

function DeTarefa({ linha: l }: { linha: LinhaDoDia }) {
  const t = l.tarefa!;
  return (
    <>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Link href={`/tarefas/${t.id}`} className={cn(TITULO, "line-clamp-2 w-fit")}>{t.titulo}</Link>
          <MetaDaTarefa tarefa={t} foco={l.foco} grupo={l.grupo} naoCoube={l.naoCoube && !l.foco?.andou} className="mt-1" />
        </div>
        <AcoesDaTarefa tarefa={t} foco={!!l.foco}>{l.tipo === "prazo" && l.grupo && <BotaoAdiar grupo={l.grupo} />}</AcoesDaTarefa>
      </div>
      <div className="mt-1.5 flex flex-col gap-1">
        <DoPlanoDaSemana tarefa={t} />
        <PassosDaTarefa tarefa={t} />
      </div>
    </>
  );
}

function DeReuniao({ linha: l }: { linha: LinhaDoDia }) {
  const r = l.reuniao!;
  const t = l.tarefa;
  const gente = r.bloco.reuniao?.participantes ?? [];
  const perto = r.momento === "agora" || r.momento === "em-breve";
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-sm leading-snug font-semibold tracking-tight [overflow-wrap:anywhere]">{r.bloco.titulo || "Reunião"}</p>
        <p className="mt-0.5 flex min-w-0 flex-wrap gap-x-1.5 text-xs text-muted-foreground tabular-nums">
          <span className={cn("shrink-0", perto && "font-medium text-foreground")}>{r.momento === "agora" ? "agora, " : r.momento === "em-breve" ? `em ${r.emQuanto} min, ` : ""}{quando(l)}</span>
          {t && <><span aria-hidden>·</span><Link href={`/tarefas/${t.id}`} className="min-w-0 truncate rounded-sm underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50">{t.titulo}</Link></>}
        </p>
        <Participantes gente={gente} className="mt-1.5" />
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {t ? (
          <>
            <Pauta tarefa={t} participantes={gente} />
            <Button asChild size="sm" variant={perto ? "default" : "outline"} data-slot="comecar-reuniao">
              <Link href={`/tarefas/${t.id}/reuniao?bloco=${encodeURIComponent(r.bloco.id)}`}>{r.momento === "agora" ? "Entrar" : "Começar"} <ArrowRight /></Link>
            </Button>
          </>
        ) : (
          <Button asChild variant="ghost" size="sm"><Link href="/rotina">Sem tarefa: ligar na rotina <ArrowRight /></Link></Button>
        )}
      </div>
    </div>
  );
}

/** Bloco que não pede nada além de saber que ele está ali: uma linha fina. */
function Fina({ linha: l }: { linha: LinhaDoDia }) {
  const b = l.bloco!;
  const repete = l.tipo === "repete";
  return (
    <p className="flex min-h-6 flex-wrap items-center gap-x-2 text-muted-foreground">
      {repete ? (
        <span className={TITULO_FINO}>Continua: {l.tarefa!.titulo}</span>
      ) : (
        <Link href="/rotina" className={cn(TITULO_FINO, "hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/35", l.tipo === "atividade" && "font-medium text-foreground")}>{b.titulo || VISUAL_DO_BLOCO[b.tipo].nome}</Link>
      )}
      <span className="text-xs tabular-nums">{l.emAndamento ? "agora, " : ""}{quando(l)}</span>
    </p>
  );
}

function Linha({ linha: l, primeira, ultima, carga }: { linha: LinhaDoDia; primeira: boolean; ultima: boolean; carga: CargaDoDia }) {
  const v = visual(l);
  const fina = l.tipo === "pausa" || l.tipo === "repete" || l.tipo === "atividade";
  const miudo = l.tipo === "pausa" || l.tipo === "repete";
  const conteudo: ReactNode = l.tipo === "reuniao" ? <DeReuniao linha={l} /> : fina ? <Fina linha={l} /> : <DeTarefa linha={l} />;
  const corpo = (
    <div className={cn("grid grid-cols-[2.75rem_1.75rem_minmax(0,1fr)] gap-x-2.5 px-4 transition-colors", fina ? "py-1.5" : "py-3 hover:bg-accent/30")}>
      <div className="flex items-start justify-end pt-0.5"><Hora linha={l} carga={carga} /></div>
      <div className="relative flex justify-center">
        {/* o trilho: liga uma linha à outra, da primeira à última */}
        <span aria-hidden className={cn("absolute left-1/2 w-px -translate-x-1/2 bg-border", primeira ? "top-3.5" : fina ? "-top-1.5" : "-top-3", ultima ? "h-3.5" : fina ? "-bottom-1.5" : "-bottom-3", primeira && ultima && "hidden")} />
        <span className="relative mt-0 inline-flex h-7 items-center">
          <span className={cn("inline-flex items-center justify-center rounded-full bg-card", l.emAndamento && "ring-2 ring-primary/50 ring-offset-2 ring-offset-card")}>
            <span className={cn("inline-flex items-center justify-center rounded-full", v.tom, miudo ? "size-5 [&_svg]:size-3.5" : "size-7 [&_svg]:size-3.5")}><v.icone aria-hidden /></span>
          </span>
        </span>
      </div>
      <div className="min-w-0 pt-0.5">{conteudo}</div>
    </div>
  );
  const ehTarefa = l.tipo === "tarefa" || l.tipo === "prazo";
  return (
    <motion.li
      {...itemRemovivel}
      data-slot={l.tipo === "reuniao" ? "reuniao-de-hoje" : l.foco ? "foco" : "linha-do-dia"}
      data-tipo={l.tipo}
      data-tarefa={ehTarefa ? l.tarefa!.id : undefined}
      data-id={l.bloco?.id}
      data-momento={l.reuniao?.momento}
      data-hora={l.inicio ?? ""}
      data-sugerido={l.sugerido || undefined}
      className="relative overflow-hidden"
    >
      {ehTarefa ? <MenuContextoTarefa tarefa={l.tarefa!}>{corpo}</MenuContextoTarefa> : corpo}
    </motion.li>
  );
}

function SemHorario() {
  return (
    <motion.li {...itemRemovivel} data-slot="sem-horario" className="overflow-hidden">
      <div className="grid grid-cols-[2.75rem_1.75rem_minmax(0,1fr)] items-center gap-x-2.5 px-4 pt-1.5 pb-0.5">
        <span />
        <span aria-hidden className="relative flex h-6 justify-center"><span className="absolute -top-2 -bottom-4 border-l border-dashed" /></span>
        <span className="flex items-center gap-2.5 text-xs text-muted-foreground">Sem horário <span aria-hidden className="h-px flex-1 bg-borda-cartao" /></span>
      </div>
    </motion.li>
  );
}

export function Depois({ linhas, carga, semFoco }: { linhas: LinhaDoDia[]; carga: CargaDoDia; /** O convite para escolher o foco, quando não há nenhum. */ semFoco?: ReactNode }) {
  const semHora = linhas.findIndex((l) => !l.inicio);
  const comBarra = carga.estado !== "sem-expediente" && carga.estado !== "vazio";
  return (
    <div data-slot="foco-hoje" id="foco-hoje" className="overflow-hidden rounded-xl border bg-card elevado">
      {comBarra && <BarraDaCarga carga={carga} moldura={false} legenda={false} className="border-b border-borda-cartao px-4 py-3" />}
      {linhas.length > 0 && (
        <ol data-slot="lista-do-dia" aria-label="O que vem depois" className="py-1.5">
          <AnimatePresence initial={false}>
            {linhas.flatMap((l, i) => [
              // o que não tem hora não vem "depois das 17:00": o trilho muda de nome
              ...(i === semHora && i > 0 ? [<SemHorario key="sem-horario" />] : []),
              <Linha key={l.chave} linha={l} carga={carga} primeira={i === 0} ultima={i === linhas.length - 1} />,
            ])}
          </AnimatePresence>
        </ol>
      )}
      {semFoco && <div className={cn(linhas.length > 0 && "border-t border-borda-cartao")}>{semFoco}</div>}
      {!linhas.length && !semFoco && <p className="px-4 py-3.5 text-[13px] text-muted-foreground">Nada mais marcado para hoje.</p>}
      {carga.focos.length > MUITOS_FOCOS && carga.estado !== "nao-cabe" && (
        <p className="flex items-center gap-1.5 border-t border-borda-cartao px-4 py-2.5 text-xs text-muted-foreground">
          <Info className="size-3.5 shrink-0 text-alerta" />
          São {carga.focos.length} focos hoje. Com mais de {MUITOS_FOCOS} a atenção se divide: veja se algum pode ficar para amanhã.
        </p>
      )}
    </div>
  );
}
