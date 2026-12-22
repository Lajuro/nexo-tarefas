"use client";

// O menu do botão direito de um bloco (4.1), igual na linha do dia e na visão Semana. As ações valem para o dia do
// bloco e gravam pelo caminho de sempre; tirar, duplicar e mandar para outro dia têm desfazer.

import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { ArrowRightToLine, Check, CircleSlash, Copy, ExternalLink, NotebookPen, PencilLine, TimerReset, Trash2, Undo2 } from "lucide-react";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/menu";
import { blocosDoDia, comBloco, emHora, emMinutos, novoBloco, proximoVago, semBloco } from "@/lib/jornada";
import { proximoDiaComExpediente } from "@/lib/lancamentos";
import type { BlocoDaJornada } from "@/lib/tipos";
import { useHoje } from "@/components/useHoje";
import { minutoDeAgora, useJornada } from "./pecas";
import { diaCurto } from "./situacao";
import { useDesfecho } from "./useDesfecho";
import { useRegistrarBloco } from "./useRegistrarBloco";

const Detalhe = ({ children }: { children: ReactNode }) => (children ? <span className="ml-auto pl-6 text-xs text-muted-foreground">{children}</span> : null);

export function MenuDoBloco({ data, bloco, aoAbrir, aoMarcar, children }: { data: string; bloco: BlocoDaJornada; aoAbrir: () => void; aoMarcar: (feito: boolean) => void; children: ReactNode }) {
  const router = useRouter();
  const hoje = useHoje();
  const { jornada, salvarDias } = useJornada();
  const { registrar, jaRegistrado, tarefaDoBloco } = useRegistrarBloco(data);
  const proximo = proximoDiaComExpediente(jornada, data);
  const nome = bloco.titulo || "Bloco";
  const tarefa = tarefaDoBloco(bloco);
  // como foi (4.2): só de um bloco que já começou e ainda não tem resposta
  const { responder, oQueFaz } = useDesfecho(data);
  const comecou = data < hoje || (data === hoje && emMinutos(bloco.inicio) <= minutoDeAgora());
  const podeResponder = comecou && bloco.tipo !== "pausa" && !bloco.feito && !bloco.naoDeu;
  // a conta de para onde o bloco vai só é feita com o menu aberto (há um menu destes por bloco na tela)
  const [aberto, setAberto] = useState(false);
  const faz = aberto && podeResponder ? oQueFaz(bloco) : { continuar: "", naoDeu: "", remarca: false };

  const duplicar = () => {
    const minutos = emMinutos(bloco.fim) - emMinutos(bloco.inicio);
    const vago = proximoVago(blocosDoDia(jornada, data).blocos, emMinutos(bloco.fim), minutos) ?? { inicio: Math.min(1439 - minutos, emMinutos(bloco.fim)), fim: 0 };
    const { registroId: _r, naoDeu: _n, ...resto } = bloco;
    const copia = novoBloco({ ...resto, feito: false, inicio: emHora(vago.inicio), fim: emHora(vago.inicio + minutos) });
    void salvarDias([data], (d, c) => comBloco(d, c, copia), `Bloco duplicado para as ${copia.inicio}.`);
  };
  const mandar = () => void salvarDias([data, proximo], (d, c) => (d.data === data ? semBloco(d, c, bloco.id) : comBloco(d, c, { ...bloco, feito: false, naoDeu: undefined })), `“${nome}” foi para ${diaCurto(proximo)}.`);

  return (
    <ContextMenu onOpenChange={setAberto}>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent data-slot="menu-do-bloco">
        <ContextMenuItem onSelect={aoAbrir}><PencilLine /> Editar</ContextMenuItem>
        <ContextMenuItem onSelect={() => aoMarcar(!bloco.feito)}>{bloco.feito ? <><Undo2 /> Desmarcar cumprido</> : <><Check /> Marcar como cumprido</>}</ContextMenuItem>
        {podeResponder && (
          <>
            {!bloco.reuniao && <ContextMenuItem data-slot="menu-continuar" onSelect={() => void responder(bloco, "continuar")}><TimerReset /> Continuar<Detalhe>{faz.continuar}</Detalhe></ContextMenuItem>}
            <ContextMenuItem data-slot="menu-nao-deu" onSelect={() => void responder(bloco, "nao_deu")}><CircleSlash /> {bloco.reuniao ? "Não aconteceu" : "Não deu"}{!bloco.reuniao && <Detalhe>{faz.naoDeu}</Detalhe>}</ContextMenuItem>
            {faz.remarca && <ContextMenuItem data-slot="menu-nao-deu-sem-remarcar" onSelect={() => void responder(bloco, "nao_deu", { remarcar: false })}><CircleSlash /> Não deu, sem remarcar</ContextMenuItem>}
          </>
        )}
        {bloco.naoDeu && (
          <ContextMenuItem data-slot="menu-reabrir-bloco" onSelect={() => void salvarDias([data], (d, c) => comBloco(d, c, { ...bloco, naoDeu: undefined }), `“${nome}” voltou a ficar em aberto.`)}><Undo2 /> Tirar o “não deu”</ContextMenuItem>
        )}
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
