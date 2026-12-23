"use client";

// Etapa 2 do Começar o dia, no jeito "Eu escolho": os focos de hoje, entre as tarefas que mais merecem atenção. O que
// foi deixado ao fechar o dia anterior vem primeiro, com o que ficou combinado (4.5).

import { useMemo } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, CornerUpRight, Info, MoonStar, Target } from "lucide-react";
import { CatTag, PrazoTag, PrioBadge, StatusBadge, Vazio } from "@/components/comum";
import { TempoDoFoco, origemDoTempo } from "@/components/carga/Tempo";
import { EtiquetasMotivo } from "@/components/hoje/apoio";
import { Badge } from "@/components/ui/diversos";
import { itemLista, lista, suave } from "@/lib/animacoes";
import type { CargaDoDia } from "@/lib/carga-do-dia";
import { duracao } from "@/lib/jornada";
import { aberta, sugestoesDeFoco } from "@/lib/lembretes";
import { Categoria, Tarefa } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { CabecalhoEtapa } from "./pecas";

export const MAX_FOCOS = 3;

/** O que foi deixado para hoje, o que já é foco e as 8 melhores sugestões, nessa ordem. */
export function candidatosAFoco(tarefas: Tarefa[], hoje: string, deixados: readonly string[] = []): string[] {
  const focos = tarefas.filter((t) => aberta(t) && t.focoEm === hoje).sort((a, b) => b.prioridade - a.prioridade).map((t) => t.id);
  return [...new Set([...deixados, ...focos, ...sugestoesDeFoco(tarefas, 8).map((s) => s.tarefa.id)])];
}

export function EtapaFocos({
  candidatos, tarefas, categorias, ehFoco, alternar, total, carga, deixados = [], trazidas = [],
}: {
  candidatos: string[];
  tarefas: Tarefa[];
  categorias: Categoria[];
  ehFoco: (t: Tarefa) => boolean;
  alternar: (t: Tarefa) => void;
  /** Quantas tarefas estão em foco agora (inclusive fora desta lista). */
  total: number;
  /** A carga do dia com a escolha de agora: dá o tempo de cada foco marcado. */
  carga: CargaDoDia;
  /** O que foi deixado para hoje ao fechar o dia anterior. */
  deixados?: readonly { tarefaId: string; oQue: string }[];
  /** O que estava para trás e a pessoa trouxe para hoje na etapa anterior. */
  trazidas?: readonly string[];
}) {
  const motivos = useMemo(() => new Map(sugestoesDeFoco(tarefas, tarefas.length).map((s) => [s.tarefa.id, s.motivos])), [tarefas]);
  const opcoes = candidatos.map((id) => tarefas.find((t) => t.id === id)).filter((t): t is Tarefa => !!t && aberta(t));
  const demais = total > MAX_FOCOS;

  return (
    <div>
      <CabecalhoEtapa
        titulo="Escolha seus focos"
        lado={
          <div data-slot="contador-focos" data-total={total} className="flex items-center gap-2 sem-selecao">
            <span className="flex items-center gap-1" aria-hidden>
              {Array.from({ length: Math.max(MAX_FOCOS, total) }, (_, i) => (
                <span
                  key={i}
                  className={cn(
                    "size-2 rounded-full transition-colors duration-200",
                    i < total ? (i >= MAX_FOCOS ? "bg-alerta" : "bg-primary") : "bg-muted-foreground/20",
                  )}
                />
              ))}
            </span>
            <span className={cn("text-xs font-medium tabular-nums", demais ? "text-alerta" : "text-muted-foreground")}>
              {total} de {MAX_FOCOS}
            </span>
          </div>
        }
      />

      <AnimatePresence initial={false}>
        {demais && carga.estado !== "nao-cabe" && (
          <motion.div
            key="aviso"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={suave}
            className="overflow-hidden"
          >
            <div data-slot="aviso-focos" role="status" className="mb-3 flex items-start gap-2 rounded-lg bg-alerta/12 px-3 py-2 text-xs leading-relaxed text-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0 text-alerta" />
              <span>
                Com {total} focos a atenção se divide. Se der, deixe algum para amanhã. Se o dia pede mesmo tudo isso, siga em frente.
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {opcoes.length === 0 ? (
        <Vazio titulo="Nenhuma tarefa aberta" icone={<Target />} compacto>
          <p>Quando houver tarefas em aberto, as mais urgentes aparecem aqui para você escolher.</p>
        </Vazio>
      ) : (
        <motion.div variants={lista} initial="escondido" animate="visivel" role="group" aria-label="Tarefas sugeridas para o foco de hoje" className="flex flex-col gap-2">
          {opcoes.map((t) => {
            const marcado = ehFoco(t);
            const deixado = deixados.find((d) => d.tarefaId === t.id);
            const foco = marcado ? carga.focos.find((f) => f.tarefa.id === t.id) : undefined;
            return (
              <motion.div
                key={t.id}
                variants={itemLista}
                className={cn(
                  "rounded-xl border transition-[border-color,background-color,box-shadow] duration-150 has-[[data-slot=opcao-foco]:focus-visible]:ring-[3px] has-[[data-slot=opcao-foco]:focus-visible]:ring-ring/35",
                  marcado ? "border-primary/55 bg-primary/[0.06] shadow-xs dark:bg-primary/[0.12]" : "bg-card hover:border-ring/40 hover:bg-accent/40",
                )}
              >
              <button
                type="button"
                role="checkbox"
                aria-checked={marcado}
                data-slot="opcao-foco"
                data-tarefa={t.id}
                onClick={() => alternar(t)}
                className={cn("flex w-full items-start gap-3 rounded-xl px-3.5 pt-3 text-left outline-none", foco ? "pb-1.5" : "pb-3")}
              >
                <span
                  aria-hidden
                  className={cn(
                    "mt-px inline-flex size-[18px] shrink-0 items-center justify-center rounded-full border transition-[background-color,border-color] duration-150",
                    marcado ? "border-primary-solido bg-primary-solido text-primary-foreground" : "border-input bg-card dark:bg-input/20",
                  )}
                >
                  {marcado && (
                    <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 520, damping: 26 }} className="inline-flex">
                      <Check className="size-3" strokeWidth={3} />
                    </motion.span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] leading-snug font-medium">{t.titulo}</span>
                  {deixado?.oQue && <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{deixado.oQue}</span>}
                  <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <CatTag cat={categorias.find((c) => c.id === t.categoriaId)} className="text-xs" />
                    <StatusBadge status={t.status} />
                    {deixado && <Badge variant="default" data-slot="deixado-para-hoje" className="gap-1 text-primary-texto dark:text-foreground [&_svg]:size-3"><MoonStar /> Você deixou para hoje</Badge>}
                    {!deixado && marcado && trazidas.includes(t.id) && <Badge variant="default" data-slot="trazida-para-hoje" className="gap-1 text-primary-texto dark:text-foreground [&_svg]:size-3"><CornerUpRight /> Você trouxe para hoje</Badge>}
                    <EtiquetasMotivo motivos={motivos.get(t.id) ?? []} />
                    {!(motivos.get(t.id) ?? []).some((m) => /prazo|atrasada/.test(m)) && <PrazoTag prazo={t.prazo} className="text-xs [&_svg]:size-3" />}
                  </span>
                </span>
                <PrioBadge p={t.prioridade} semDica />
              </button>
              {/* o tempo fica fora do botão: um controle não pode morar dentro de outro */}
              {foco && (
                <div data-slot="tempo-da-opcao" className="flex flex-wrap items-center gap-x-1.5 pr-3.5 pb-2 pl-[2.6rem] text-xs text-muted-foreground">
                  <TempoDoFoco foco={foco} data={carga.data} />
                  <span>{origemDoTempo(foco)}{foco.reservado > 0 ? ` · ${duracao(foco.reservado)} já com horário` : ""}{foco.feito > 0 ? ` · ${duracao(foco.feito)} já feitas` : ""}</span>
                </div>
              )}
              </motion.div>
            );
          })}
        </motion.div>
      )}
    </div>
  );
}
