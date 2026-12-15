"use client";

// Manter o hábito (3.38), as peças de tela: a barra do "em dia", o mapa das últimas semanas (começou e fechou, 3.40),
// as sequências e o estado da revisão da semana. Tudo é conta sobre os dados; nada aqui grava.

import Link from "next/link";
import { Fragment } from "react";
import { CalendarCheck2, Flame, Sparkles } from "lucide-react";
import { pedirAssistente } from "@/components/assistentes/evento";
import { Painel } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { AnelMini, Unidades } from "@/components/ui/graficos";
import { Dica } from "@/components/ui/popover";
import { plural } from "@/lib/assistente";
import type { DiaDoRitmo, MapaDoHabito } from "@/lib/habito";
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
      {/* um traço por tarefa aberta: "5 de 7" se vê sem ler (3.40) */}
      <Unidades feitas={e.emDia} total={e.abertas} rotulo="Tarefas em dia" className="mt-1.5" />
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
        <span data-slot="selo-em-dia" className={cn("inline-flex shrink-0 items-center gap-1.5 tabular-nums", e.paraAtualizar ? "text-muted-foreground" : "font-medium text-sucesso")}>
          <AnelMini parte={e.parte} className="size-3.5" />
          {e.emDia} de {e.abertas} em dia
        </span>
      </Dica>
    </span>
  );
}

const oQueHouve = (d: DiaDoRitmo & { antes?: boolean }) =>
  d.antes && !d.hoje ? "antes do seu primeiro dia marcado"
  : d.planejou && d.fechou ? "começou e fechou o dia"
  : d.planejou ? (d.hoje ? "dia começado, ainda não fechado" : "começou o dia e não fechou")
  : d.fechou ? "fechou o dia sem ter começado com um plano"
  : d.hoje ? "ainda sem começar o dia"
  : d.deTrabalho ? "não começou nem fechou o dia" : "não era dia de trabalho";

const MES_CURTO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const mesDe = (data: string) => Number(data.slice(5, 7)) - 1;

/**
 * Um dia do mapa: a metade de cima cheia é "começou", a de baixo é "fechou", e as duas juntas são o dia inteiro.
 * A forma diz o que houve sem depender de tom: um mapa cheio de quadrados inteiros é o hábito de pé.
 */
function Celula({ planejou, fechou, hoje, apagada, className, ...props }: {
  planejou: boolean; fechou: boolean; hoje?: boolean; apagada?: boolean;
} & React.ComponentProps<"span">) {
  return (
    <span {...props}
      className={cn(
        "flex h-4 w-full flex-col overflow-hidden rounded-[4px]",
        apagada ? "bg-foreground/[0.04]" : "bg-foreground/10",
        hoje && "ring-[1.5px] ring-foreground/45 ring-offset-1 ring-offset-card",
        className,
      )}>
      <span className={cn("min-h-0 flex-1 transition-colors duration-500", planejou && "bg-primary")} />
      <span className={cn("min-h-0 flex-1 transition-colors duration-500", fechou && "bg-primary")} />
    </span>
  );
}

/** As últimas semanas num mapa (3.40): uma coluna por semana, uma linha por dia da semana, hoje na última coluna. */
function MapaDosDias({ mapa }: { mapa: MapaDoHabito }) {
  const n = mapa.semanas.length;
  return (
    <div>
      <div data-slot="ritmo-dos-dias" data-semanas={n} role="img"
        aria-label={mapa.deTrabalho
          ? `Últimas ${n} semanas: de ${plural(mapa.deTrabalho, "dia de trabalho", "dias de trabalho")} desde o primeiro dia marcado, começou o dia em ${mapa.planejou} e fechou em ${mapa.fechou}.`
          : `Últimas ${n} semanas: nenhum dia começado nem fechado ainda.`}
        className="grid items-center gap-x-1 gap-y-1" style={{ gridTemplateColumns: `0.875rem repeat(${n}, minmax(0, 1fr))` }}>
        <span />
        {mapa.semanas.map((s, i) => {
          // o nome do mês aparece na coluna em que ele começa (e na primeira, se a seguinte ainda é do mesmo mês)
          const mes = mesDe(s.inicio);
          const mostra = i === 0 ? n === 1 || mesDe(mapa.semanas[1].inicio) === mes : mesDe(mapa.semanas[i - 1].inicio) !== mes;
          return <span key={s.inicio} className="h-3 overflow-visible text-[11px] leading-none whitespace-nowrap text-muted-foreground sem-selecao">{mostra ? MES_CURTO[mes] : ""}</span>;
        })}
        {mapa.linhas.map((dia, l) => (
          <Fragment key={dia}>
            <span className={cn("text-[11px] leading-none sem-selecao", mapa.semanas[n - 1].dias[l]?.hoje ? "font-semibold text-foreground" : "text-muted-foreground")}>
              {DIA_CURTO[dia].charAt(0).toUpperCase()}
            </span>
            {mapa.semanas.map((s) => {
              const d = s.dias[l];
              if (d.futuro) return <span key={d.data} data-futuro={d.data} className="h-4" />;
              return (
                <Dica key={d.data} texto={`${d.hoje ? "Hoje" : DIA_CURTO[diaDaSemana(d.data)]}, ${dataCurta(d.data)}: ${oQueHouve(d)}`}>
                  <Celula data-dia={d.data} data-planejou={d.planejou || undefined} data-fechou={d.fechou || undefined} data-hoje={d.hoje || undefined}
                    data-antes={d.antes || undefined}
                    planejou={d.planejou} fechou={d.fechou} hoje={d.hoje} apagada={(d.antes && !d.hoje) || (!d.deTrabalho && !d.planejou && !d.fechou)} />
                </Dica>
              );
            })}
          </Fragment>
        ))}
      </div>
      <p aria-hidden className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground sem-selecao">
        <span className="inline-flex items-center gap-1.5"><Celula planejou fechou={false} className="w-4" /> começou</span>
        <span className="inline-flex items-center gap-1.5"><Celula planejou={false} fechou className="w-4" /> fechou</span>
        <span className="inline-flex items-center gap-1.5"><Celula planejou fechou className="w-4" /> dia inteiro</span>
      </p>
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
 * O painel do hábito: o mapa das últimas semanas, as sequências e a revisão da semana. `comEmDia` põe a barra do "em dia"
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
          <MapaDosDias mapa={h.mapa} />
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
