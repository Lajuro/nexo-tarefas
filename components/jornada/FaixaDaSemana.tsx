"use client";

// A semana no topo da Rotina (4.1): um dia por coluna, dizendo de longe o que já foi lançado, o que falta e o saldo.
// É também a navegação: clicar num dia abre o dia. No rodapé, os dias que esperam lançamento (de qualquer semana) e
// os saldos. A visão Semana usa as mesmas colunas (COLUNAS_DA_SEMANA) para os blocos ficarem embaixo do dia certo.

import { useMemo } from "react";
import { ChevronLeft, ChevronRight, CircleCheck, Hourglass, ListPlus } from "lucide-react";
import { motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/popover";
import { mola } from "@/lib/animacoes";
import { type Jornada, type LinhaDoBanco, DIA_CURTO, bancoDeHoras, duracao, feriadoDoDia, linhaDoDia, saldoEmTexto, semanaDe, somarDiasA } from "@/lib/jornada";
import { type DiaParaLancar, type SituacaoDoDia, desdeQuando, situacaoDoDia } from "@/lib/lancamentos";
import { cn } from "@/lib/utils";
import { VISUAL_DA_SITUACAO, corDoSaldo, diaCurto, pedeLancamento } from "./situacao";

/** Dia com expediente ganha mais largura que o fim de semana, a não ser que ele tenha sido trabalhado. */
export function colunasDaSemana(jornada: Jornada, dias: readonly string[]): string {
  return `4rem ${dias.map((d) => (jornada.config.diasDeTrabalho.includes(new Date(`${d}T12:00:00`).getDay()) || jornada.dias.get(d)?.ponto.entrada ? "minmax(0,1fr)" : "minmax(0,0.62fr)")).join(" ")}`;
}

function descricao(l: LinhaDoBanco, s: SituacaoDoDia, feriado: string | null) {
  const dia = `${DIA_CURTO[l.diaSemana]} ${diaCurto(l.data)}`;
  if (s === "lancado") return `${dia}: ${l.entrada} a ${l.saida}, ${duracao(l.trabalhado)} trabalhadas, saldo ${saldoEmTexto(l.saldo ?? 0)}`;
  if (s === "andamento") return `${dia}: entrada às ${l.entrada}, ${duracao(l.trabalhado)} até agora`;
  if (s === "sem-saida") return `${dia}: entrada às ${l.entrada}, falta a saída`;
  if (s === "faltando") return `${dia}: não lançado. Clique para lançar`;
  if (s === "feriado") return `${dia}: ${feriado}, feriado nacional`;
  if (s === "folga") return `${dia}: folga${l.obs ? ` (${l.obs})` : ""}`;
  if (s === "livre") return `${dia}: sem expediente`;
  return `${dia}: ${duracao(l.esperado)} esperadas`;
}

export function FaixaDaSemana({
  jornada, data, hoje, agora, paraLancar, aoIrPara, aoLancar,
}: {
  jornada: Jornada; data: string; hoje: string; agora: number; paraLancar: DiaParaLancar[]; aoIrPara: (data: string) => void; aoLancar: () => void;
}) {
  const dias = useMemo(() => semanaDe(data), [data]);
  const linhas = useMemo(() => {
    const desde = desdeQuando(jornada);
    return dias.map((d) => ({ l: linhaDoDia(jornada, d, hoje, agora), s: situacaoDoDia(jornada, d, hoje, desde), feriado: feriadoDoDia(jornada.config, d) }));
  }, [jornada, dias, hoje, agora]);
  const banco = useMemo(() => bancoDeHoras(jornada, data > hoje ? data : dias[6] < hoje ? dias[6] : hoje, hoje), [jornada, data, dias, hoje]);
  const naSemana = dias.includes(hoje);

  return (
    <section data-slot="faixa-da-semana" aria-label="A semana" className="shrink-0 rounded-xl border bg-card elevado">
      <div className="grid gap-1 p-1.5" style={{ gridTemplateColumns: colunasDaSemana(jornada, dias) }}>
        <div className="flex flex-col items-center justify-center gap-1">
          <div className="flex">
            <Dica texto="Semana anterior"><Button variant="ghost" size="icon-sm" aria-label="Semana anterior" onClick={() => aoIrPara(somarDiasA(data, -7))}><ChevronLeft /></Button></Dica>
            <Dica texto="Semana seguinte"><Button variant="ghost" size="icon-sm" aria-label="Semana seguinte" onClick={() => aoIrPara(somarDiasA(data, 7))}><ChevronRight /></Button></Dica>
          </div>
          <Button variant={naSemana ? "ghost" : "outline"} size="sm" className={cn("h-6 px-2 text-xs", data === hoje && "pointer-events-none text-muted-foreground opacity-0")} aria-hidden={data === hoje || undefined} tabIndex={data === hoje ? -1 : undefined} data-slot="ir-para-hoje" onClick={() => aoIrPara(hoje)}>Hoje</Button>
        </div>
        {linhas.map(({ l, s, feriado }) => {
          const v = VISUAL_DA_SITUACAO[s];
          const pede = pedeLancamento(s);
          const escolhido = l.data === data;
          const parte = l.esperado > 0 ? Math.min(100, (l.trabalhado / l.esperado) * 100) : l.trabalhado > 0 ? 100 : 0;
          const numero = s === "lancado" || s === "andamento";
          return (
            <Dica key={l.data} texto={descricao(l, s, feriado)}>
              <button
                type="button"
                data-slot="dia-da-semana"
                data-data={l.data}
                data-situacao={s}
                aria-current={escolhido ? "date" : undefined}
                aria-label={descricao(l, s, feriado)}
                onClick={() => aoIrPara(l.data)}
                className={cn(
                  "group relative flex h-[74px] min-w-0 flex-col justify-between rounded-lg px-2.5 py-2 text-left outline-none transition-colors duration-150 sem-selecao hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/40",
                  pede && !escolhido && "bg-alerta/8 hover:bg-alerta/14",
                )}
              >
                {escolhido && <motion.span layoutId="dia-escolhido-da-semana" transition={mola} aria-hidden className="absolute inset-0 rounded-lg bg-accent ring-1 ring-primary/35 ring-inset" />}
                {pede && <span aria-hidden className="pointer-events-none absolute inset-0 rounded-lg border border-dashed border-alerta/50" />}
                <span className="relative flex items-center gap-1.5">
                  <span className={cn("text-xs", l.data === hoje ? "font-semibold text-primary-texto" : "text-muted-foreground")}>{l.data === hoje ? "hoje" : DIA_CURTO[l.diaSemana]}</span>
                  <span className={cn("text-[13px] font-semibold tabular-nums", l.data === hoje && "text-primary-texto", s === "livre" && "font-medium text-muted-foreground")}>{Number(l.data.slice(8))}</span>
                  {v.icone && <v.icone aria-hidden className={cn("ml-auto size-3.5 shrink-0", v.cor)} />}
                </span>
                {numero ? (
                  <span className="relative flex items-baseline justify-between gap-1">
                    <span className="truncate text-[15px] leading-none font-semibold tabular-nums">{duracao(l.trabalhado)}</span>
                    {l.saldo != null && <span className={cn("shrink-0 text-xs leading-none font-medium tabular-nums", corDoSaldo(l.saldo))}>{saldoEmTexto(l.saldo)}</span>}
                  </span>
                ) : (
                  <span className={cn("relative truncate text-[13px] leading-none", pede ? "font-medium text-alerta" : "text-muted-foreground")}>
                    {s === "feriado" ? feriado : v.nome || (l.esperado > 0 ? `${duracao(l.esperado)} previstas` : "")}
                  </span>
                )}
                <span aria-hidden className={cn("relative h-1 overflow-hidden rounded-full", l.esperado > 0 || numero ? "bg-foreground/8" : "bg-transparent")}>
                  {numero && <span data-enche className={cn("block h-full rounded-full", s === "andamento" ? "bg-primary" : "bg-sucesso/80")} style={{ width: `${parte}%` }} />}
                </span>
              </button>
            </Dica>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t px-3.5 py-2">
        {paraLancar.length > 0 ? (
          <div data-slot="falta-lancar" data-total={paraLancar.length} className="flex min-w-0 flex-1 items-center gap-2">
            <span className="shrink-0 text-[13px] font-semibold text-alerta">{paraLancar.length === 1 ? "Falta lançar 1 dia" : `Faltam lançar ${paraLancar.length} dias`}</span>
            <span className="flex min-w-0 items-center gap-1">
              {paraLancar.slice(-5).map((d) => (
                <button key={d.data} type="button" data-slot="dia-para-lancar" data-data={d.data} onClick={() => aoIrPara(d.data)}
                  className="h-6 shrink-0 rounded-md bg-muted px-1.5 text-xs tabular-nums outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40">
                  {DIA_CURTO[new Date(`${d.data}T12:00:00`).getDay()]} {diaCurto(d.data)}{d.situacao === "sem-saida" && <span className="text-muted-foreground"> sem saída</span>}
                </button>
              ))}
              {paraLancar.length > 5 && <span className="shrink-0 text-xs text-muted-foreground">e mais {paraLancar.length - 5}</span>}
            </span>
            <Button variant="outline" size="sm" data-slot="lancar-dias" onClick={aoLancar}><ListPlus /> {paraLancar.length === 1 ? "Lançar" : "Lançar todos"}</Button>
          </div>
        ) : (
          <p data-slot="tudo-lancado" className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted-foreground">
            {desdeQuando(jornada) ? <><CircleCheck className="size-3.5 text-sucesso" /> Tudo lançado até ontem</> : <><Hourglass className="size-3.5" /> Registre a primeira entrada, e o app passa a avisar dos dias que ficarem sem lançar</>}
          </p>
        )}
        <dl className="flex shrink-0 items-center gap-4 text-xs">
          {([["Semana", banco.semana.saldo, "saldo-da-semana"], ["Mês", banco.mes.saldo, "saldo-do-mes"], ["Acumulado", banco.total.saldo, "saldo-acumulado"]] as const).map(([nome, valor, slot]) => (
            <div key={slot} className="flex items-baseline gap-1.5">
              <dt className="text-muted-foreground">{nome}</dt>
              <dd data-slot={slot} className={cn("text-[13px] font-semibold tabular-nums", corDoSaldo(valor))}>{saldoEmTexto(valor)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
