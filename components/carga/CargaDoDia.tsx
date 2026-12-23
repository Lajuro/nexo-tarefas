"use client";

// O dia que cabe (4.3), na tela: uma barra com o que o dia já tem, o que os focos pedem e o que sobra, e o que dá para
// fazer quando não cabe. A conta é de lib/carga-do-dia.ts; as mesmas peças servem a tela Hoje, o Começar o dia, a
// Rotina, o Assistente e o Fechar o dia.

import Link from "next/link";
import { type ReactNode, useCallback, useMemo } from "react";
import { ArrowRight, CalendarPlus, CircleCheck, Gauge, TriangleAlert } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { useJornada, useMinuto } from "@/components/jornada/pecas";
import { useHoje } from "@/components/useHoje";
import { Button } from "@/components/ui/button";
import { BarraEmPartes } from "@/components/ui/graficos";
import { Dica } from "@/components/ui/popover";
import { comFocoEm } from "@/lib/acoes";
import { type CargaDoDia, cargaDoDia, encaixarFocos, fraseDaCarga } from "@/lib/carga-do-dia";
import { comBloco, duracao } from "@/lib/jornada";
import { proximoDiaComExpediente } from "@/lib/lancamentos";
import { type BlocoDaJornada, type Tarefa, dataRelativa } from "@/lib/tipos";
import { cn } from "@/lib/utils";

/** A carga de um dia (hoje, sem dizer qual), recalculada a cada minuto. `focos`: a escolha ainda não gravada. */
export function useCargaDoDia(data?: string, focos?: readonly string[]): CargaDoDia {
  const { dados } = useNexo();
  const hoje = useHoje();
  const agora = useMinuto();
  const { jornada } = useJornada();
  const chave = focos?.join("|");
  return useMemo(
    () => cargaDoDia({ tarefas: dados?.tarefas ?? [], jornada, data: data ?? hoje, hoje, agora, focos }),
    // a lista de focos é nova a cada desenho: o que importa é o que há nela
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dados?.tarefas, jornada, data, hoje, agora, chave],
  );
}

/** Põe os focos (ou um só, ou horários já escolhidos) nos horários vagos do dia, com um Desfazer para tudo. */
export function useReservarFocos() {
  const { jornada, salvarDias } = useJornada();
  const { toast } = useNexo();
  return useCallback(
    async (carga: CargaDoDia, so?: string, prontos?: BlocoDaJornada[]) => {
      const { blocos, ficou } = prontos ? { blocos: prontos, ficou: [] } : encaixarFocos(carga, jornada, so);
      if (!blocos.length) {
        toast("Não achei horário vago de pelo menos 15 minutos até o fim do dia.", "erro");
        return false;
      }
      const semLugar = ficou.length ? ` ${ficou.length === 1 ? `Faltou lugar para ${duracao(ficou[0].minutos)} de “${ficou[0].tarefa.titulo}”.` : `Faltou lugar para ${duracao(ficou.reduce((n, f) => n + f.minutos, 0))}.`}` : "";
      const texto = blocos.length === 1 ? `Reservado das ${blocos[0].inicio} às ${blocos[0].fim}.` : `${blocos.length} horários reservados na rotina.`;
      return salvarDias([carga.data], (dia, config) => blocos.reduce((d, b) => comBloco(d, config, b), dia), texto + semLugar);
    },
    [jornada, salvarDias, toast],
  );
}

/** Leva um foco para o próximo dia de trabalho, com Desfazer. */
export function useDeixarParaDepois() {
  const { atualizarComVolta } = useNexo();
  const { jornada } = useJornada();
  return useCallback(
    (t: Tarefa, data: string) => {
      const proximo = proximoDiaComExpediente(jornada, data);
      return atualizarComVolta(t.id, (x) => comFocoEm(x, proximo), `“${t.titulo}” ficou para ${dataRelativa(proximo)}.`);
    },
    [atualizarComVolta, jornada],
  );
}

const VISUAL = {
  "cabe": { icone: CircleCheck, tom: "text-sucesso" },
  "justo": { icone: Gauge, tom: "text-alerta" },
  "nao-cabe": { icone: TriangleAlert, tom: "text-alerta" },
  "vazio": { icone: Gauge, tom: "text-muted-foreground" },
  "sem-expediente": { icone: Gauge, tom: "text-muted-foreground" },
} as const;

/** As fatias da barra. O que passa do dia é uma fatia própria, no fim: a barra inteira é o dia mais o que estourou. */
function fatias(c: CargaDoDia) {
  const compromissos = c.ocupado - c.reservadoParaFocos;
  const livre = Math.max(0, c.capacidade - c.ocupado);
  const passa = c.semHorario > 0 ? Math.max(0, Math.min(c.semHorario, -c.sobra)) : 0;
  return [
    { chave: "compromissos", nome: "Compromissos", valor: compromissos, classe: "bg-foreground/35" },
    { chave: "reservado", nome: "Focos com horário", valor: c.reservadoParaFocos, classe: "bg-primary-solido" },
    { chave: "sem-horario", nome: c.reservadoParaFocos ? "Focos sem horário" : c.passos.length ? "Focos e passos do dia" : "Focos", valor: Math.min(c.semHorario, livre), classe: "bg-primary/45" },
    { chave: "passa", nome: "Passa do dia", valor: passa, classe: "bg-alerta" },
    { chave: "livre", nome: "Livre", valor: Math.max(0, c.sobra), classe: "bg-foreground/10" },
  ].filter((p) => p.valor > 0).map((p) => ({ ...p, rotulo: `${p.nome}: ${duracao(p.valor)}` }));
}

/**
 * A barra da carga: o veredito, o desenho, a legenda com os números e, quando não cabe, a saída.
 * `aoDeixar` troca o que o botão "Deixar para amanhã" faz (no Começar o dia, ele só desmarca).
 */
export function BarraDaCarga({
  carga: c, nomeDoDia, aoDeixar, reservar = true, moldura = true, legenda = true, semAtrasados, className, children,
}: {
  carga: CargaDoDia; /** Para um dia que não é hoje: "quarta-feira". */ nomeDoDia?: string; aoDeixar?: (t: Tarefa) => void; reservar?: boolean; moldura?: boolean; /** Sem ela, os números ficam na frase e na dica de cada fatia. */ legenda?: boolean; /** No Começar o dia os atrasados acabaram de ser vistos: a linha deles não aparece. */ semAtrasados?: boolean; className?: string; children?: ReactNode;
}) {
  const reservarFocos = useReservarFocos();
  const deixarParaDepois = useDeixarParaDepois();
  if (c.estado === "sem-expediente") return null;
  const { titulo, detalhe } = fraseDaCarga(c);
  const v = VISUAL[c.estado];
  const partes = fatias(c);
  const semHorario = c.focos.filter((f) => f.semHorario > 0);
  const deixar = c.deixar;
  return (
    <section data-slot="carga-do-dia" data-estado={c.estado} aria-label="Carga do dia" className={cn("@container/carga", moldura && "rounded-xl border bg-card px-4 py-3 elevado", className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <v.icone className={cn("size-4 shrink-0", v.tom)} aria-hidden />
        <div className="min-w-0 flex-1 basis-56">
          <p role="status" data-slot="carga-titulo" className="text-[13px] leading-snug font-semibold tabular-nums">{nomeDoDia ? `${nomeDoDia.replace(/^./, (x) => x.toUpperCase())}, ${titulo.replace(/^./, (x) => x.toLowerCase())}` : titulo}</p>
          <p data-slot="carga-detalhe" className="text-xs leading-snug text-muted-foreground tabular-nums">{detalhe}</p>
        </div>
        {reservar && semHorario.length > 0 && c.capacidade > c.ocupado && (
          <Dica texto="Põe os focos nos horários vagos da rotina de hoje, do mais urgente para o menos">
            <Button variant="outline" size="sm" data-slot="reservar-focos" onClick={() => void reservarFocos(c)}>
              <CalendarPlus /> {semHorario.length === 1 ? "Reservar horário" : "Reservar horários"}
            </Button>
          </Dica>
        )}
      </div>
      <BarraEmPartes rotulo="Como o dia está ocupado" partes={partes} className="mt-2.5 h-2" />
      {/* dentro de uma janela em tela baixa, a legenda cede o lugar para a lista: os números já estão na frase */}
      {legenda && <ul aria-hidden className={cn("mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-muted-foreground tabular-nums sem-selecao", !moldura && "[@media(max-height:820px)]:hidden")}>
        {partes.map((p) => (
          <li key={p.chave} data-fatia={p.chave} className="inline-flex items-center gap-1.5">
            <span className={cn("size-2 shrink-0 rounded-full", p.classe)} />
            {p.nome} <span className={cn("font-medium", p.chave === "passa" ? "text-alerta" : "text-foreground")}>{duracao(p.valor)}</span>
          </li>
        ))}
      </ul>}
      {c.estado === "nao-cabe" && (
        <div data-slot="carga-saida" className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg bg-alerta/12 px-2.5 py-1.5 text-xs leading-snug">
          {deixar ? (
            <>
              <span className="min-w-0 flex-1 basis-52">Deixando “{deixar.titulo}” para depois, o dia cabe.</span>
              <Button variant="outline" size="sm" data-slot="deixar-foco" onClick={() => (aoDeixar ? aoDeixar(deixar) : void deixarParaDepois(deixar, c.data))}>
                <ArrowRight /> {aoDeixar ? "Tirar dos focos" : "Deixar para depois"}
              </Button>
            </>
          ) : (
            <span>{c.focos.length > 1 ? "Nenhum foco sozinho resolve. Diminua o tempo de alguns ou combine outro prazo." : "Diminua o tempo que quer dar a ela hoje, ou continue amanhã de onde parar."}</span>
          )}
        </div>
      )}
      {(c.palpites > 0 || (c.atrasadosFora > 0 && !semAtrasados)) && (
        <p data-slot="carga-avisos" className="mt-2 text-xs leading-snug text-muted-foreground tabular-nums">
          {c.palpites > 0 && <>{c.palpites === 1 ? "1 foco está no palpite de 1h" : `${c.palpites} focos estão no palpite de 1h`}: diga o tempo para a conta ficar certa. </>}
          {c.atrasadosFora > 0 && !semAtrasados && (
            <>Fora da conta: <Link href="/pendencias?ver=atrasados" className="rounded-sm font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50">
              {c.atrasadosFora === 1 ? "1 passo seu atrasado" : `${c.atrasadosFora} passos seus atrasados`}
            </Link>.</>
          )}
        </p>
      )}
      {children}
    </section>
  );
}
