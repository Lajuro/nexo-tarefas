"use client";

import Link from "next/link";
import { useMemo } from "react";
import { CircleDashed, Sparkles, Target } from "lucide-react";
import { MenuContextoTarefa } from "@/components/MenuTarefa";
import { usePlanoDaSemana } from "@/components/assistentes/Semana";
import { pedirAssistente } from "@/components/assistentes/evento";
import { PontoCor } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { deISO, somarDias } from "@/components/ui/data";
import { Dica } from "@/components/ui/popover";
import { aberta, passosAbertosDe } from "@/lib/lembretes";
import { Categoria, Passo, Tarefa, dataCurta } from "@/lib/tipos";
import { cn } from "@/lib/utils";

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MAX_POR_DIA = 4;

/** Quantos prazos (de tarefa e de passo) e focos planejados há de hoje a daqui a seis dias. */
export function quantosNaSemana(tarefas: readonly Tarefa[], hoje: string): number {
  const ate = somarDias(hoje, 6);
  const naSemana = (d: string | null | undefined) => !!d && d >= hoje && d <= ate;
  return tarefas.filter(aberta).reduce((n, t) =>
    n + Number(naSemana(t.prazo)) + Number(naSemana(t.focoEm) && t.focoEm !== hoje) + t.registros.reduce((m, r) => m + r.proximosPassos.filter((p) => !p.feito && naSemana(p.prazo)).length, 0), 0);
}

interface ItemDoDia {
  chave: string;
  tarefa: Tarefa;
  /** Presente quando o item é um passo com prazo próprio (e não o prazo da tarefa). */
  passo?: Passo;
  /** O item é o foco planejado para o dia (3.35), não um prazo. `oQue` é o que o plano diz para fazer. */
  foco?: { oQue: string };
}

/** Mini agenda: hoje e os próximos 6 dias, com os prazos de tarefas e de passos e o foco planejado de cada dia. */
export function Semana({ hoje, tarefas, categorias }: { hoje: string; tarefas: Tarefa[]; categorias: Categoria[] }) {
  const { plano } = usePlanoDaSemana();
  const dias = useMemo(() => {
    const passos = passosAbertosDe(tarefas);
    return Array.from({ length: 7 }, (_, i) => {
      const data = somarDias(hoje, i);
      const itens: ItemDoDia[] = [
        // o foco de hoje já tem o bloco dele; aqui entram os dias seguintes
        ...(i === 0 ? [] : tarefas
          .filter((t) => aberta(t) && t.focoEm === data)
          .sort((a, b) => b.prioridade - a.prioridade)
          .map((t) => ({ chave: `foco:${t.id}`, tarefa: t, foco: { oQue: plano?.itens.find((x) => x.tarefaId === t.id && x.data === data)?.oQue ?? "" } }))),
        ...tarefas
          .filter((t) => aberta(t) && t.prazo === data)
          .sort((a, b) => b.prioridade - a.prioridade)
          .map((t) => ({ chave: t.id, tarefa: t })),
        ...passos.filter((x) => x.passo.prazo === data).map((x) => ({ chave: x.passo.id, tarefa: x.tarefa, passo: x.passo })),
      ];
      return { data, itens };
    });
  }, [hoje, tarefas, plano]);

  const cor = (t: Tarefa) => categorias.find((c) => c.id === t.categoriaId)?.cor;
  const temAbertas = tarefas.some(aberta);

  return (
    <div>
        <div className="mb-2 flex items-center gap-1.5">
          <span className="mr-auto pl-1 text-xs text-muted-foreground tabular-nums">
            {dataCurta(hoje)} a {dataCurta(dias[6].data)}
          </span>
          {plano && (
            <Button variant="ghost" size="sm" data-slot="ver-plano" onClick={() => pedirAssistente({ tipo: "plano" })}>
              <Target /> Ver o plano
            </Button>
          )}
          {temAbertas && (
            <Dica texto="O Copilot distribui o foco pelos dias, olhando prazos, prioridade e o tempo livre da rotina">
              <Button variant="ghost" size="sm" data-slot="planejar-semana-botao" onClick={() => pedirAssistente({ tipo: "semana" })}>
                <Sparkles className="text-primary" /> {plano ? "Planejar de novo" : "Planejar a semana"}
              </Button>
            </Dica>
          )}
        </div>
      <div data-slot="semana" className="overflow-x-auto rounded-xl border bg-card elevado">
        <div className="grid min-w-[620px] grid-cols-7 divide-x">
          {dias.map(({ data, itens }, i) => {
            const d = deISO(data);
            const ehHoje = i === 0;
            const fimDeSemana = d.getDay() === 0 || d.getDay() === 6;
            const mostrados = itens.slice(0, MAX_POR_DIA);
            return (
              <div
                key={data}
                data-slot="semana-dia"
                data-data={data}
                data-hoje={ehHoje || undefined}
                className={cn("flex min-h-[7.5rem] min-w-0 flex-col gap-1 p-1.5", ehHoje && "bg-primary/[0.05] dark:bg-primary/10", !ehHoje && fimDeSemana && "bg-muted/40")}
              >
                <div className="mb-0.5 flex items-center justify-between gap-1 px-1 pt-0.5 sem-selecao">
                  <span className={cn("text-[11px] font-medium tracking-wide uppercase", ehHoje ? "text-primary dark:text-foreground" : "text-muted-foreground")}>
                    {ehHoje ? "Hoje" : DIAS[d.getDay()]}
                  </span>
                  <span
                    className={cn(
                      "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-semibold tabular-nums",
                      ehHoje ? "bg-primary-solido text-primary-foreground" : itens.length ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {d.getDate()}
                  </span>
                </div>
                {mostrados.map((it) => (
                  <ItemSemana key={it.chave} item={it} cor={cor(it.tarefa)} />
                ))}
                {itens.length > mostrados.length && (
                  <span className="px-1.5 text-xs text-muted-foreground">mais {itens.length - mostrados.length}</span>
                )}
                {itens.length === 0 && <span aria-hidden className="mx-1.5 mt-1.5 h-px w-3 rounded-full bg-border" />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ItemSemana({ item: { tarefa, passo, foco }, cor }: { item: ItemDoDia; cor?: string }) {
  return (
    <MenuContextoTarefa tarefa={tarefa}>
      <span className="block min-w-0">
        <Dica
          side="top"
          texto={
            foco ? (
              <span className="flex max-w-64 flex-col gap-0.5 py-0.5">
                <span>Foco planejado para este dia</span>
                <span className="font-normal opacity-70">{foco.oQue || tarefa.titulo}</span>
              </span>
            ) : passo ? (
              <span className="flex flex-col gap-0.5 py-0.5">
                <span>Passo: {passo.texto}</span>
                <span className="font-normal opacity-70">{tarefa.titulo}</span>
              </span>
            ) : (
              <span className="flex flex-col gap-0.5 py-0.5">
                <span>Prazo da tarefa</span>
                <span className="font-normal opacity-70">{tarefa.titulo}</span>
              </span>
            )
          }
        >
          <Link
            href={`/tarefas/${tarefa.id}`}
            data-slot="semana-item"
            data-tipo={foco ? "foco" : passo ? "passo" : "tarefa"}
            className={cn(
              "flex items-start gap-1.5 rounded-md px-1.5 py-1 text-xs leading-snug transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/35",
              foco ? "bg-primary/10 font-medium text-primary-texto hover:bg-primary/15"
                : passo ? "text-muted-foreground hover:text-foreground" : "bg-background font-medium ring-1 ring-border ring-inset dark:bg-muted/60",
            )}
          >
            {foco ? <Target className="mt-[2px] size-3 shrink-0" /> : passo ? <CircleDashed className="mt-[2px] size-3 shrink-0" /> : <PontoCor cor={cor} className="mt-[5px] size-1.5" />}
            <span className="line-clamp-3 min-w-0 break-words">{passo ? passo.texto : tarefa.titulo}</span>
          </Link>
        </Dica>
      </span>
    </MenuContextoTarefa>
  );
}
