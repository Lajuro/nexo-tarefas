"use client";

// O que o plano do dia tem a dizer além dos blocos: a hora extra planejada e os focos de hoje que ainda não têm
// horário. Sem nada a dizer, não aparece (o resumo em números está no cabeçalho da linha do dia).

import { CalendarPlus, Plus, TrendingUp } from "lucide-react";
import { Painel } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/popover";
import { type ResumoDoPlano, duracao, emHora } from "@/lib/jornada";
import { aberta } from "@/lib/lembretes";
import type { BlocoDaJornada, Tarefa } from "@/lib/tipos";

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

export function FocosSemHorario({ blocos, focos, aoEncaixar }: { blocos: BlocoDaJornada[]; focos: Tarefa[]; aoEncaixar: (t: Tarefa) => void }) {
  const semHorario = focos.filter((t) => aberta(t) && !blocos.some((b) => b.tarefaId === t.id && !b.naoDeu));
  if (!semHorario.length) return null;
  return (
    <Painel titulo="Foco de hoje sem horário" icone={<CalendarPlus />} contagem={semHorario.length} corpoClassName="px-2 pt-0 pb-2">
      <ul data-slot="focos-sem-horario" className="flex flex-col">
        {semHorario.map((t) => (
          <li key={t.id} className="flex items-center gap-2 rounded-lg py-0.5 pr-1 pl-2 transition-colors hover:bg-muted/60">
            <span className="min-w-0 flex-1 truncate text-[13px]">{t.titulo}</span>
            <Dica texto="Reservar o próximo horário vago para esta tarefa">
              <Button variant="ghost" size="sm" data-slot="encaixar-foco" onClick={() => aoEncaixar(t)}><Plus /> Encaixar</Button>
            </Dica>
          </li>
        ))}
      </ul>
    </Painel>
  );
}
