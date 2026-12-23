"use client";

// O dia fechado com o Copilot (3.37): o resumo do dia, a daily pronta para copiar, o que foi levado para o
// próximo dia de trabalho e o que saiu hoje. O texto é preferência deste navegador (`fechamentoDoDia`); o foco
// do próximo dia e os registros são dado. Sem a daily do Copilot, aparece a daily de sempre, sem IA.

import Link from "next/link";
import { useMemo } from "react";
import { CircleCheckBig, MessageSquareText, Sunrise, TriangleAlert } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { PontoCor, Painel, PrazoTag, Secao } from "@/components/comum";
import { ProgressoDoDia } from "@/components/hoje/Laterais";
import { CartaoDaRotina } from "@/components/jornada/Ferramenta";
import { useJornada } from "@/components/jornada/pecas";
import { MotivoDoCopilot } from "@/components/assistentes/Janela";
import { SeloCopilot } from "@/components/tarefa/Copilot";
import { useHoje } from "@/components/useHoje";
import { somarDias } from "@/components/ui/data";
import { tituloDoDia } from "@/lib/diario";
import { type FechamentoDoDia, textoDaDailyDoCopilot } from "@/lib/fechar-dia";
import { dailyDoFechamento, linhasDoQueFoiFeito, montarFechamento } from "@/lib/fechamento";
import { resumoDoDia } from "@/lib/lembretes";
import { nomeDoDia } from "@/lib/semana";
import { type Tarefa, STATUS_ABERTOS } from "@/lib/tipos";
import { PainelDoHabito } from "./Habito";

/** A daily do dia fechado: a que o Copilot escreveu ou, sem ela, a montada só com o que está registrado. */
export function useDailyDoDiaFechado(f: FechamentoDoDia): { texto: string; doCopilot: boolean } {
  const { dados } = useNexo();
  const { jornada } = useJornada();
  const tarefas = dados?.tarefas;
  const dias = jornada.config.diasDeTrabalho;
  const feriados = jornada.config.feriados !== false;
  return useMemo(() => {
    const doCopilot = textoDaDailyDoCopilot(f);
    return doCopilot ? { texto: doCopilot, doCopilot: true } : { texto: dailyDoFechamento(montarFechamento({ tarefas: tarefas ?? [] }, f.data, dias, feriados)), doCopilot: false };
  }, [f, tarefas, dias, feriados]);
}

export function DiaFechado({ fechamento: f }: { fechamento: FechamentoDoDia }) {
  const { dados } = useNexo();
  const hoje = useHoje();
  const { jornada } = useJornada();
  const tarefas = useMemo(() => dados?.tarefas ?? [], [dados?.tarefas]);
  const categorias = dados?.categorias.items ?? [];
  const cor = (t?: Tarefa) => categorias.find((c) => c.id === t?.categoriaId)?.cor;
  const daily = useDailyDoDiaFechado(f);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const resumo = useMemo(() => resumoDoDia(tarefas), [tarefas, hoje]);
  const feitos = useMemo(() => linhasDoQueFoiFeito(montarFechamento({ tarefas }, f.data, jornada.config.diasDeTrabalho).feitos), [tarefas, f.data, jornada.config.diasDeTrabalho]);
  const proximo = f.proximo || somarDias(f.data, 1);
  const nomeDoProximo = proximo === somarDias(f.data, 1) ? "amanhã" : nomeDoDia(proximo);
  const levadas = f.amanha.map((i) => ({ ...i, tarefa: tarefas.find((t) => t.id === i.tarefaId) })).filter((i) => i.tarefa);
  const depois = f.depois.map((d) => ({ ...d, tarefa: tarefas.find((t) => t.id === d.tarefaId) })).filter((d) => d.tarefa);

  return (
    <div data-slot="dia-fechado" className="@container flex flex-col gap-4">
      {f.resumo && (
        <div data-slot="resumo-do-fechamento" className="flex items-start gap-2.5 rounded-xl bg-primary/[0.05] px-4 py-3 text-[13px] leading-relaxed dark:bg-primary/[0.09]">
          <SeloCopilot className="mt-px" /> <p className="min-w-0 texto-pre">{f.resumo}</p>
        </div>
      )}

      <div className="mt-2 grid gap-x-6 gap-y-8 @5xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-8">
          <Secao titulo={`Para ${nomeDoProximo}`} icone={<Sunrise />} contagem={levadas.length || undefined}>
            {levadas.length === 0 ? (
              <p className="rounded-lg bg-muted/60 px-3 py-2.5 text-[13px] text-muted-foreground">
                Nada foi levado para {nomeDoProximo}. De manhã, o Assistente monta o plano a partir das tarefas abertas.
              </p>
            ) : (
              <ol data-slot="para-amanha" className="flex flex-col divide-y rounded-xl border bg-card elevado">
                {levadas.map((i, n) => {
                  const t = i.tarefa!;
                  const aberta = STATUS_ABERTOS.includes(t.status);
                  return (
                    <li key={i.tarefaId} data-tarefa={t.id} className="flex gap-3 px-4 py-3">
                      <span aria-hidden className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums sem-selecao">{n + 1}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <PontoCor cor={cor(t)} />
                          <Link href={`/tarefas/${t.id}`} className="min-w-0 truncate rounded-sm text-sm font-semibold outline-none hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/35">{t.titulo}</Link>
                          <PrazoTag prazo={t.prazo} className="ml-auto" />
                        </div>
                        {i.oQue && <p className="mt-1 text-[13px] leading-snug">{i.oQue}</p>}
                        <MotivoDoCopilot>{i.porQue}</MotivoDoCopilot>
                        {aberta && t.focoEm !== proximo && (
                          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground"><TriangleAlert className="size-3.5 shrink-0 text-alerta" /> Deixou de ser foco de {nomeDoProximo} depois do fechamento.</p>
                        )}
                        {!aberta && <p className="mt-1.5 text-xs text-muted-foreground">Foi fechada depois do fechamento.</p>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {depois.length > 0 && (
              <div data-slot="fica-para-depois" className="mt-3 rounded-lg bg-muted/60 px-3 py-2.5">
                <p className="text-xs font-medium text-muted-foreground">Fica para depois</p>
                <ul className="mt-1 flex flex-col gap-1 text-[13px] leading-snug">
                  {depois.map((d) => (
                    <li key={d.tarefaId}>
                      <Link href={`/tarefas/${d.tarefaId}`} className="font-medium underline-offset-4 outline-none hover:underline focus-visible:underline">{d.tarefa!.titulo}</Link>
                      {d.motivo && <span className="text-muted-foreground">: {d.motivo}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Secao>

          <Secao titulo="Daily" icone={<MessageSquareText />}>
            <pre data-slot="texto-daily" tabIndex={0}
              className="max-h-72 overflow-auto rounded-xl border bg-card p-4 font-sans text-[13px] leading-relaxed whitespace-pre-wrap elevado outline-none focus-visible:ring-[3px] focus-visible:ring-ring/25">
              {daily.texto}
            </pre>
            <p className="mt-2 text-xs text-muted-foreground">
              {daily.doCopilot
                ? "Escrita pelo Copilot ao fechar o dia. Amanhã cedo ela continua aqui, no Assistente, para copiar."
                : "Montada só com o que está registrado. Amanhã cedo ela continua à mão para copiar, na tela Hoje."}
            </p>
          </Secao>
        </div>

        <aside className="grid min-w-0 content-start items-start gap-4 @xl:grid-cols-2 @5xl:grid-cols-1">
          <Painel titulo="O que saiu hoje" icone={<CircleCheckBig />} contagem={feitos.length || undefined}>
            {feitos.length ? (
              <ul data-slot="fechamento-feitos" className="flex flex-col gap-1.5 text-[13px] leading-snug">
                {feitos.slice(0, 8).map((l, i) => <li key={i} className="texto-pre">{l.replace(/^- /, "")}</li>)}
                {feitos.length > 8 && <li className="text-xs text-muted-foreground">e mais {feitos.length - 8} no <Link href="/diario" className="underline-offset-4 hover:underline">Diário</Link></li>}
              </ul>
            ) : (
              <p className="text-[13px] text-muted-foreground">Nada registrado em {tituloDoDia(f.data)}.</p>
            )}
          </Painel>
          <PainelDoHabito comEmDia />
          <CartaoDaRotina />
          <ProgressoDoDia resumo={resumo} />
        </aside>
      </div>
    </div>
  );
}
