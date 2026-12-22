"use client";

// O menu do botão direito de um bloco (4.1), igual na linha do dia e na visão Semana. As ações valem para o dia do
// bloco e gravam pelo caminho de sempre; tirar, duplicar e mandar para outro dia têm desfazer.

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowRightToLine, Check, Copy, ExternalLink, NotebookPen, PencilLine, Trash2, Undo2 } from "lucide-react";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/menu";
import { blocosDoDia, comBloco, emHora, emMinutos, novoBloco, proximoVago, semBloco } from "@/lib/jornada";
import { proximoDiaComExpediente } from "@/lib/lancamentos";
import type { BlocoDaJornada } from "@/lib/tipos";
import { useJornada } from "./pecas";
import { diaCurto } from "./situacao";
import { useRegistrarBloco } from "./useRegistrarBloco";

export function MenuDoBloco({ data, bloco, aoAbrir, aoMarcar, children }: { data: string; bloco: BlocoDaJornada; aoAbrir: () => void; aoMarcar: (feito: boolean) => void; children: ReactNode }) {
  const router = useRouter();
  const { jornada, salvarDias } = useJornada();
  const { registrar, jaRegistrado, tarefaDoBloco } = useRegistrarBloco(data);
  const proximo = proximoDiaComExpediente(jornada, data);
  const nome = bloco.titulo || "Bloco";
  const tarefa = tarefaDoBloco(bloco);

  const duplicar = () => {
    const minutos = emMinutos(bloco.fim) - emMinutos(bloco.inicio);
    const vago = proximoVago(blocosDoDia(jornada, data).blocos, emMinutos(bloco.fim), minutos) ?? { inicio: Math.min(1439 - minutos, emMinutos(bloco.fim)), fim: 0 };
    const { registroId: _r, ...resto } = bloco;
    const copia = novoBloco({ ...resto, feito: false, inicio: emHora(vago.inicio), fim: emHora(vago.inicio + minutos) });
    void salvarDias([data], (d, c) => comBloco(d, c, copia), `Bloco duplicado para as ${copia.inicio}.`);
  };
  const mandar = () => void salvarDias([data, proximo], (d, c) => (d.data === data ? semBloco(d, c, bloco.id) : comBloco(d, c, { ...bloco, feito: false })), `“${nome}” foi para ${diaCurto(proximo)}.`);

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent data-slot="menu-do-bloco">
        <ContextMenuItem onSelect={aoAbrir}><PencilLine /> Editar</ContextMenuItem>
        <ContextMenuItem onSelect={() => aoMarcar(!bloco.feito)}>{bloco.feito ? <><Undo2 /> Desmarcar cumprido</> : <><Check /> Marcar como cumprido</>}</ContextMenuItem>
        {tarefa && (
          <>
            <ContextMenuItem onSelect={() => router.push(`/tarefas/${tarefa.id}`)}><ExternalLink /> Abrir a tarefa</ContextMenuItem>
            {!jaRegistrado(bloco) && <ContextMenuItem onSelect={() => void registrar({ ...bloco, feito: true })}><NotebookPen /> Virar registro da tarefa</ContextMenuItem>}
          </>
        )}
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={duplicar}><Copy /> Duplicar</ContextMenuItem>
        <ContextMenuItem onSelect={mandar}><ArrowRightToLine /> Passar para {diaCurto(proximo)}</ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem perigo onSelect={() => void salvarDias([data], (d, c) => semBloco(d, c, bloco.id), `“${nome}” saiu do plano.`)}><Trash2 /> Tirar do plano</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
