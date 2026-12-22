"use client";

// "Como foi?" (4.2): o bloco que terminou pede uma resposta de um clique, no lugar em que a pessoa estiver. As mesmas
// peças servem à tela Hoje, à Rotina, ao balão da barra e ao Fechar o dia.

import { useMemo } from "react";
import { ArrowRight, Check, CircleHelp, CircleSlash, TimerReset } from "lucide-react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Painel } from "@/components/comum";
import { useNexo } from "@/components/Provider";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/popover";
import { itemRemovivel } from "@/lib/animacoes";
import { paraOndeFoi } from "@/lib/desfecho";
import type { Jornada } from "@/lib/jornada";
import type { BlocoDaJornada } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { VISUAL_DO_BLOCO } from "./pecas";
import { diaCurto } from "./situacao";
import { useDesfecho } from "./useDesfecho";

const nomeDo = (b: BlocoDaJornada) => b.titulo || VISUAL_DO_BLOCO[b.tipo].nome;

/** Os botões da resposta. Reunião não se estica nem se remarca sozinha: aconteceu ou não aconteceu. */
export function BotoesDoDesfecho({ data, bloco, aoResponder, className }: { data: string; bloco: BlocoDaJornada; aoResponder?: () => void; className?: string }) {
  const { estado } = useNexo();
  const { responder, oQueFaz } = useDesfecho(data);
  const faz = useMemo(() => oQueFaz(bloco), [oQueFaz, bloco]);
  const travado = !!estado?.somenteLeitura;
  const reuniao = !!bloco.reuniao;
  const vai = (d: Parameters<typeof responder>[1]) => void responder(bloco, d).then((ok) => ok && aoResponder?.());
  return (
    <div role="group" aria-label={`Como foi “${nomeDo(bloco)}”?`} data-slot="botoes-do-desfecho" className={cn("flex shrink-0 flex-wrap items-center gap-1.5", className)}>
      <Button size="sm" variant="outline" data-desfecho="fiz" disabled={travado} onClick={() => vai("fiz")}><Check className="text-sucesso" /> {reuniao ? "Aconteceu" : "Fiz"}</Button>
      {!reuniao && (
        <Dica texto={faz.continuar}><Button size="sm" variant="ghost" data-desfecho="continuar" disabled={travado} onClick={() => vai("continuar")}><TimerReset /> Continuar</Button></Dica>
      )}
      <Dica texto={faz.naoDeu}><Button size="sm" variant="ghost" data-desfecho="nao_deu" disabled={travado} onClick={() => vai("nao_deu")}><CircleSlash /> {reuniao ? "Não aconteceu" : "Não deu"}</Button></Dica>
    </div>
  );
}

/** Uma pergunta por vez, numa linha: o bloco mais antigo sem resposta (tela Hoje, em cima da Próxima ação). */
export function FaixaComoFoi({ data, blocos, className }: { data: string; blocos: BlocoDaJornada[]; className?: string }) {
  const b = blocos[0];
  if (!b) return null;
  const mais = blocos.length - 1;
  return (
    <div data-slot="como-foi" data-id={b.id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]", className)}>
      <p className="flex min-w-0 flex-1 basis-60 items-center gap-2">
        <CircleHelp aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 truncate">
          <span className="text-muted-foreground">Como foi</span> <span className="font-medium">{nomeDo(b)}</span>
          <span className="text-muted-foreground tabular-nums">, das {b.inicio} às {b.fim}?</span>
        </span>
        {mais > 0 && <Link href="/rotina" data-slot="como-foi-mais" className="shrink-0 rounded-sm text-xs text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50">e mais {mais}</Link>}
      </p>
      <BotoesDoDesfecho data={data} bloco={b} />
    </div>
  );
}

/** Todos os blocos sem resposta, um embaixo do outro. */
export function ListaComoFoi({ data, blocos, className }: { data: string; blocos: BlocoDaJornada[]; className?: string }) {
  return (
    <ul data-slot="lista-como-foi" className={cn("@container flex flex-col gap-2", className)}>
      <AnimatePresence initial={false}>
        {blocos.map((b) => (
          <motion.li key={b.id} {...itemRemovivel} data-id={b.id} className="overflow-hidden rounded-lg bg-muted/60 px-2.5 py-2">
            {/* com espaço (Fechar o dia), nome e botões na mesma linha; na coluna estreita, os botões descem */}
            <div className="flex flex-col gap-1.5 @md:flex-row @md:items-center @md:gap-3">
              <p className="flex min-w-0 items-baseline gap-2 text-[13px] @md:flex-1">
                <span className="min-w-0 flex-1 truncate font-medium @md:flex-none">{nomeDo(b)}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{b.inicio} a {b.fim}</span>
              </p>
              <BotoesDoDesfecho data={data} bloco={b} />
            </div>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}

export function PainelComoFoi({ data, blocos }: { data: string; blocos: BlocoDaJornada[] }) {
  if (!blocos.length) return null;
  return (
    <Painel titulo="Como foi?" icone={<CircleHelp />} contagem={blocos.length} corpoClassName="px-3 pt-0 pb-3">
      <ListaComoFoi data={data} blocos={blocos} />
    </Painel>
  );
}

/** "foi para 15:30" (o mesmo dia) ou "foi para 12/11, 08:00". Vazio: não foi remarcado. */
export function ondeFoiParar(jornada: Jornada, data: string, b: BlocoDaJornada): string {
  const para = paraOndeFoi(jornada, b);
  return para ? `foi para ${para.data === data ? "" : `${diaCurto(para.data)}, `}${para.bloco.inicio}` : "";
}

export function LinkParaODestino({ jornada, bloco, aoIr }: { jornada: Jornada; bloco: BlocoDaJornada; aoIr?: () => void }) {
  const para = paraOndeFoi(jornada, bloco);
  if (!para) return <span className="text-xs text-muted-foreground">sem outro horário</span>;
  return (
    <Link href={`/rotina?d=${para.data}`} onClick={aoIr} className="inline-flex shrink-0 items-center gap-1 rounded-sm text-xs text-muted-foreground tabular-nums underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50">
      <ArrowRight className="size-3" /> {diaCurto(para.data)}, {para.bloco.inicio}
    </Link>
  );
}
