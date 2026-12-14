"use client";

// Manter o hábito (3.38), as peças de tela: a barra do "em dia", a grade dos últimos dias (começou e fechou),
// as sequências e o estado da revisão da semana. Tudo é conta sobre os dados; nada aqui grava.

import Link from "next/link";
import { CalendarCheck2, Flame, MoonStar, Sparkles, Sunrise } from "lucide-react";
import { pedirAssistente } from "@/components/assistentes/evento";
import { Painel } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/popover";
import { plural } from "@/lib/assistente";
import type { DiaDoRitmo } from "@/lib/habito";
import { DIA_CURTO, diaDaSemana } from "@/lib/jornada";
import { dataCurta, dataRelativa } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { useEmDia, useHabito, useRevisaoDaSemana } from "./useHabito";

/** "12 de 15 tarefas em dia", com a barra. Sem tarefa aberta, não aparece. */
export function BarraEmDia({ className }: { className?: string }) {
  const e = useEmDia();
  if (!e.abertas) return null;
  const todas = e.paraAtualizar === 0;
  return (
    <div data-slot="em-dia" data-em-dia={e.emDia} data-abertas={e.abertas} className={className}>
      <p className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="font-medium">
          <span className="tabular-nums">{e.emDia} de {e.abertas}</span> {e.abertas === 1 ? "tarefa em dia" : "tarefas em dia"}
        </span>
        <span className={cn("text-xs tabular-nums", todas ? "font-medium text-sucesso" : "text-muted-foreground")}>{Math.round(e.parte * 100)}%</span>
      </p>
      <div role="progressbar" aria-label="Tarefas em dia" aria-valuemin={0} aria-valuemax={e.abertas} aria-valuenow={e.emDia}
        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-foreground/10">
        <div className={cn("h-full rounded-full transition-[width] duration-500 ease-out", todas ? "bg-sucesso" : "bg-primary")} style={{ width: `${e.parte * 100}%` }} />
      </div>
      <p className="mt-1.5 text-xs leading-snug text-muted-foreground">
        {todas
          ? "Nenhuma tarefa aberta parece desatualizada."
          : `${plural(e.paraAtualizar, "parece desatualizada", "parecem desatualizadas")}. Contar a novidade ou marcar "Nada mudou" põe em dia.`}
      </p>
    </div>
  );
}

/** O indicador numa linha só, para o cabeçalho da tela (com o "·" na frente, que some junto quando não há o que mostrar). */
export function SeloEmDia({ className }: { className?: string }) {
  const e = useEmDia();
  if (!e.abertas) return null;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-2", className)}>
      <span aria-hidden className="text-muted-foreground/80">·</span>
      <Dica texto={e.paraAtualizar ? `${plural(e.paraAtualizar, "tarefa aberta parece desatualizada", "tarefas abertas parecem desatualizadas")}. Em dia é a que teve novidade ou "Nada mudou" há pouco.` : "Nenhuma tarefa aberta parece desatualizada."}>
        <span data-slot="selo-em-dia" className={cn("shrink-0 tabular-nums", e.paraAtualizar ? "text-muted-foreground" : "font-medium text-sucesso")}>
          {e.emDia} de {e.abertas} em dia
        </span>
      </Dica>
    </span>
  );
}

const oQueHouve = (d: DiaDoRitmo) =>
  d.planejou && d.fechou ? "começou e fechou o dia"
  : d.planejou ? (d.hoje ? "dia começado, ainda não fechado" : "começou o dia e não fechou")
  : d.fechou ? "fechou o dia sem ter começado com um plano"
  : d.hoje ? "ainda sem começar o dia" : "não começou nem fechou o dia";

const CELULA = "h-4 w-full max-w-5 justify-self-center rounded-[5px]";

/** Os últimos dias de trabalho em duas linhas: em cima, se o dia foi começado; embaixo, se foi fechado. */
function GradeDosDias({ dias }: { dias: DiaDoRitmo[] }) {
  const planejou = dias.filter((d) => d.planejou).length;
  const fechou = dias.filter((d) => d.fechou).length;
  return (
    <div data-slot="ritmo-dos-dias" role="img"
      aria-label={`Últimos ${dias.length} dias: começou o dia em ${planejou} e fechou em ${fechou}.`}
      className="grid items-center gap-x-1 gap-y-1" style={{ gridTemplateColumns: `1.25rem repeat(${dias.length}, minmax(0, 1fr))` }}>
      <span />
      {dias.map((d) => (
        <span key={d.data} className={cn("text-center text-[11px] leading-none sem-selecao", d.hoje ? "font-semibold text-foreground" : "text-muted-foreground")}>
          {DIA_CURTO[diaDaSemana(d.data)].charAt(0).toUpperCase()}
        </span>
      ))}
      <Dica texto="Começou o dia (com o Copilot ou pelo Planejar o dia)"><Sunrise className="size-3.5 text-muted-foreground" aria-hidden /></Dica>
      {dias.map((d) => (
        <Dica key={d.data} texto={`${d.hoje ? "Hoje" : DIA_CURTO[diaDaSemana(d.data)]}, ${dataCurta(d.data)}: ${oQueHouve(d)}`}>
          <span data-dia={d.data} data-planejou={d.planejou || undefined} className={cn(CELULA, d.planejou ? "bg-primary" : "bg-foreground/10")} />
        </Dica>
      ))}
      <Dica texto="Fechou o dia (com o Copilot ou pelo Fechar o dia)"><MoonStar className="size-3.5 text-muted-foreground" aria-hidden /></Dica>
      {dias.map((d) => (
        <Dica key={d.data} texto={`${d.hoje ? "Hoje" : DIA_CURTO[diaDaSemana(d.data)]}, ${dataCurta(d.data)}: ${oQueHouve(d)}`}>
          <span data-dia={d.data} data-fechou={d.fechou || undefined} className={cn(CELULA, d.fechou ? "bg-primary" : "bg-foreground/10")} />
        </Dica>
      ))}
    </div>
  );
}

/** A linha da revisão da semana: quando foi a última com o Copilot e o botão de fazer a próxima. */
export function LinhaDaRevisao({ className }: { className?: string }) {
  const { revisao, haDias } = useRevisaoDaSemana();
  return (
    <div data-slot="linha-da-revisao" className={cn("flex items-center gap-2", className)}>
      <p className="min-w-0 flex-1 text-xs leading-snug text-muted-foreground">
        {revisao ? (
          <>
            Semana revisada <Link href="/revisao" className="font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:underline">{dataRelativa(revisao.ate)}</Link>.
            {haDias !== null && haDias >= 7 && <span className="text-alerta"> Já passou de uma semana.</span>}
          </>
        ) : "Ainda sem revisão da semana com o Copilot."}
      </p>
      <Button variant="outline" size="sm" data-acao="revisar-a-semana" className="shrink-0" onClick={() => pedirAssistente({ tipo: "revisao" })}>
        <Sparkles /> Revisar a semana
      </Button>
    </div>
  );
}

/**
 * O painel do hábito: os últimos dias, as sequências e a revisão da semana. `comEmDia` põe a barra do "em dia"
 * no alto (onde não há outro painel dizendo o que está desatualizado).
 */
export function PainelDoHabito({ comEmDia }: { comEmDia?: boolean }) {
  const h = useHabito();
  const s = h.naSemana;
  return (
    <Painel titulo="Hábito" icone={<CalendarCheck2 />}
      acoes={h.inteiro.atual >= 2 ? (
        <Dica texto={`Dias de trabalho seguidos em que você começou e fechou o dia. Sua melhor sequência: ${plural(h.inteiro.melhor, "dia", "dias")}.`}>
          <span data-slot="sequencia-do-habito" className="inline-flex items-center gap-1 px-1 text-xs font-medium tabular-nums sem-selecao">
            <Flame className="size-3.5 text-muted-foreground" aria-hidden /> {h.inteiro.atual} dias seguidos
          </span>
        </Dica>
      ) : undefined}>
      <div data-slot="habito" className="flex flex-col gap-3.5">
        {comEmDia && <BarraEmDia />}
        <div>
          <GradeDosDias dias={h.dias} />
          <p data-slot="habito-da-semana" className="mt-2 text-xs leading-snug text-muted-foreground">
            {!h.comecou
              ? "Começar e fechar o dia marca cada dia aqui. Só os dias de trabalho contam para a sequência."
              : s.deTrabalho
                ? <>Nesta semana: começou o dia em <b className="font-medium text-foreground tabular-nums">{s.planejou} de {s.deTrabalho}</b> e fechou em <b className="font-medium text-foreground tabular-nums">{s.fechou} de {s.deTrabalho}</b>.{h.inteiro.melhor >= 2 && h.inteiro.atual < 2 ? ` Sua melhor sequência: ${h.inteiro.melhor} dias.` : ""}</>
                : "Esta semana ainda não teve dia de trabalho."}
          </p>
        </div>
        <LinhaDaRevisao className="border-t pt-3" />
      </div>
    </Painel>
  );
}
