"use client";

// Etapa 2 do Começar o dia, no jeito "Com o Copilot" (4.5): o que vai acontecer no Assistente e de quais tarefas ele
// vai perguntar, com os mesmos motivos de lá. Nada é escrito aqui: contar e conferir são do Assistente.

import { useMemo } from "react";
import { CircleCheck } from "lucide-react";
import { PontoCor, SinaisCalmos } from "@/components/comum";
import { useNexo } from "@/components/Provider";
import { useHoje } from "@/components/useHoje";
import { useLembretes } from "@/components/useLembretes";
import { plural } from "@/lib/assistente";
import { type MomentoDoDia, type PlanoDoDia, oQuePerguntar, sinaisDeConferir } from "@/lib/dia";
import { ComoFuncionaComOCopilot } from "./Jeito";

const MOSTRAR = 4;

export function EtapaComOCopilot({ momento, plano }: { momento: MomentoDoDia; plano: PlanoDoDia | null }) {
  const { dados } = useNexo();
  const { lembretes } = useLembretes();
  const hoje = useHoje();
  const perguntas = useMemo(() => oQuePerguntar(momento, dados?.tarefas ?? [], lembretes, hoje, plano), [momento, dados?.tarefas, lembretes, hoje, plano]);
  const cor = (id?: string | null) => dados?.categorias.items.find((c) => c.id === id)?.cor;
  return (
    <ComoFuncionaComOCopilot passos={[
      { titulo: "Você conta", texto: "Uma frase sobre o que mudou em cada tarefa. O que não mudou, você só marca." },
      { titulo: "Leva e traz", texto: "Copia o prompt para o Copilot e cola a resposta de volta." },
      { titulo: "Confere", texto: momento === "durante" ? "O resto do dia refeito. Nada vale antes de você aprovar." : "As atualizações e o plano de hoje. Nada vale antes de você aprovar." },
    ]}>
      {perguntas.length > 0 ? (
        <section>
          <h3 className="mb-1 text-[13px] font-semibold sem-selecao">Ele vai perguntar de {plural(perguntas.length, "tarefa", "tarefas")}</h3>
          <ul data-slot="vai-perguntar" className="flex flex-col divide-y">
            {perguntas.slice(0, MOSTRAR).map((i) => (
              <li key={i.tarefa.id} className="py-2">
                <p className="flex min-w-0 items-center gap-2 text-[13px] font-medium"><PontoCor cor={cor(i.tarefa.categoriaId)} /> <span className="truncate">{i.tarefa.titulo}</span></p>
                <SinaisCalmos sinais={sinaisDeConferir(i).slice(0, 2)} className="mt-1" />
              </li>
            ))}
          </ul>
          {perguntas.length > MOSTRAR && <p className="mt-1 text-xs text-muted-foreground">e mais {perguntas.length - MOSTRAR}. Dá para responder só as que importam.</p>}
        </section>
      ) : (
        <p className="flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2.5 text-[13px]"><CircleCheck className="size-4 shrink-0 text-sucesso" /> Nenhuma tarefa parece desatualizada: é só pedir o plano.</p>
      )}
    </ComoFuncionaComOCopilot>
  );
}
