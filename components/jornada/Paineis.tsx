"use client";

// O que o plano do dia tem a dizer além dos blocos: a hora extra planejada e os focos de hoje que ainda não têm
// horário. Sem nada a dizer, não aparece (o resumo em números está no cabeçalho da linha do dia).

import { CalendarPlus, Plus, TrendingUp } from "lucide-react";
import { useReservarFocos } from "@/components/carga/CargaDoDia";
import { TempoDoFoco } from "@/components/carga/Tempo";
import { Painel } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/popover";
import type { CargaDoDia } from "@/lib/carga-do-dia";
import { type ResumoDoPlano, duracao, emHora } from "@/lib/jornada";
import type { Tarefa } from "@/lib/tipos";

export function AvisoDeExtra({ resumo, esperado }: { resumo: ResumoDoPlano; esperado: number }) {
  const fim = resumo.fimDoExpediente;
  const texto =
    resumo.extra > 0
      ? esperado > 0
        ? `${duracao(resumo.trabalho)} de trabalho para uma jornada de ${duracao(esperado)}: ${duracao(resumo.extra)} de hora extra planejada.${fim != null ? ` O expediente termina às ${emHora(fim)}; o que vem depois está marcado como extra.` : ""}`
        : `Dia sem expediente: as ${duracao(resumo.trabalho)} planejadas são hora extra.`
      : resumo.alemDoExpediente.size > 0 && fim != null
        ? `Há bloco planejado depois do fim do expediente (${emHora(fim)}). Se o dia for cheio, isso vira hora extra.`
        : "";
  if (!texto) return null;
  return (
    <p data-slot="aviso-de-extra" className="flex items-start gap-2 rounded-xl border border-alerta/30 bg-alerta/10 px-3.5 py-2.5 text-[13px] leading-snug text-alerta">
      <TrendingUp className="mt-0.5 size-3.5 shrink-0" /> <span>{texto}</span>
    </p>
  );
}

/** Os focos do dia que ainda pedem horário, com quanto falta. "Encaixar" abre o bloco para ajustar; "Encaixar todos" reserva de uma vez. */
export function FocosSemHorario({ carga, aoEncaixar }: { carga: CargaDoDia; aoEncaixar: (t: Tarefa) => void }) {
  const reservar = useReservarFocos();
  const semHorario = carga.focos.filter((f) => f.semHorario > 0);
  if (!semHorario.length) return null;
  return (
    <Painel titulo="Foco sem horário" icone={<CalendarPlus />} contagem={semHorario.length} corpoClassName="px-2 pt-0 pb-2"
      acoes={semHorario.length > 1 && (
        <Dica texto="Reserva os horários vagos do dia para todos, do mais urgente para o menos">
          <Button variant="ghost" size="sm" data-slot="encaixar-todos" onClick={() => void reservar(carga)}><CalendarPlus /> Encaixar todos</Button>
        </Dica>
      )}>
      <ul data-slot="focos-sem-horario" className="flex flex-col">
        {semHorario.map((f) => (
          <li key={f.tarefa.id} className="flex items-center gap-1 rounded-lg py-1 pr-1 pl-2 transition-colors hover:bg-muted/60">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] leading-snug">{f.tarefa.titulo}</p>
              <div className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground tabular-nums">
                <TempoDoFoco foco={f} data={carga.data} className="-ml-1.5" />
                {f.semHorario < f.minutos && <span>· falta {duracao(f.semHorario)}</span>}
              </div>
            </div>
            <Dica texto="Reservar o próximo horário vago para esta tarefa">
              <Button variant="ghost" size="sm" data-slot="encaixar-foco" onClick={() => aoEncaixar(f.tarefa)}><Plus /> Encaixar</Button>
            </Dica>
          </li>
        ))}
      </ul>
    </Painel>
  );
}
