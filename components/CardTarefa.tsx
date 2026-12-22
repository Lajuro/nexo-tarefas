"use client";

// Cartão de tarefa usado na grade, no quadro (versão compacta) e nas páginas de categoria.
// O cartão inteiro é um link para a tarefa; o botão direito e o "..." abrem o menu de ações.

import Link from "next/link";
import { AlarmClock, ListChecks, SquareCheckBig, Target, Users, Link2 } from "lucide-react";
import { BotaoMenuTarefa, MenuContextoTarefa } from "./MenuTarefa";
import { useNexo } from "./Provider";
import { dependenciasDe } from "@/lib/dependencias";
import { CatTag, IconeStatus, IconeTipo, PrazoTag, PrioBadge, StatusBadge } from "./comum";
import { Dica } from "@/components/ui/popover";
import { ehFocoHoje } from "@/lib/acoes";
import { progressoDoChecklist } from "@/lib/checklist";
import { dataRelativa } from "@/lib/lembretes";
import { cn } from "@/lib/utils";
import {
  Categoria, STATUS_ABERTOS, Tarefa, dataCurta, diasAte, nomeStatus, passosAbertos, tipoInfo, ultimoRegistro,
} from "@/lib/tipos";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Selo do foco de hoje (alvo em destaque). */
function SeloFoco({ pequeno }: { pequeno?: boolean }) {
  return (
    <Dica texto="Foco de hoje">
      <span
        data-slot="foco-hoje"
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-md bg-primary-solido text-primary-foreground shadow-xs",
          pequeno ? "size-5" : "size-6",
        )}
      >
        <Target className={pequeno ? "size-3" : "size-3.5"} strokeWidth={2.4} />
      </span>
    </Dica>
  );
}

/** Contadores com ícone: reuniões, próximos passos em aberto e o lembrete de voltar. */
function Contadores({ t, aberta, curto }: { t: Tarefa; aberta: boolean; curto?: boolean }) {
  const pend = aberta ? passosAbertos(t).length : 0;
  const reunioes = t.registros.filter((r) => r.tipo === "reuniao").length;
  const lembrar = aberta ? t.lembrarEm : null;
  const chegou = lembrar ? (diasAte(lembrar) ?? 1) <= 0 : false;
  const { dados } = useNexo();
  const esperando = aberta && t.dependeDe?.length ? dependenciasDe(t, dados?.tarefas ?? []).abertas : [];
  // checklist próprio da tarefa (3.17): "3/5", verde quando tudo foi feito
  const lista = progressoDoChecklist(t);
  if (!curto && aberta && !reunioes && !pend && !lembrar && !esperando.length && !lista.total)
    return <span className="text-muted-foreground">Sem passos em aberto</span>;
  return (
    <>
      {lista.total > 0 && (
        <Dica texto={`Checklist: ${lista.feitos} de ${lista.total} ${lista.total === 1 ? "item feito" : "itens feitos"}`}>
          <span data-slot="contador-checklist" className={cn("inline-flex shrink-0 items-center gap-1 tabular-nums", lista.feitos === lista.total && "font-medium text-sucesso")}>
            <SquareCheckBig className="size-3.5" />
            {lista.feitos}/{lista.total}
          </span>
        </Dica>
      )}
      {esperando.length > 0 && (
        <Dica texto={`Depende de: ${esperando.map((x) => x.titulo).join(", ")}`}>
          <span data-slot="contador-dependencias" className="inline-flex shrink-0 items-center gap-1 font-medium text-alerta tabular-nums">
            <Link2 className="size-3.5" />
            {curto ? esperando.length : `espera ${esperando.length}`}
          </span>
        </Dica>
      )}
      {reunioes > 0 && (
        <Dica texto={plural(reunioes, "reunião registrada", "reuniões registradas")}>
          <span data-slot="contador-reunioes" className="inline-flex shrink-0 items-center gap-1 tabular-nums">
            <Users className="size-3.5" />
            {reunioes}
          </span>
        </Dica>
      )}
      {pend > 0 && (
        <Dica texto={plural(pend, "passo em aberto", "passos em aberto")}>
          <span data-slot="contador-pendencias" className="inline-flex shrink-0 items-center gap-1 font-medium text-foreground/80 tabular-nums">
            <ListChecks className="size-3.5" />
            {curto ? pend : plural(pend, "passo em aberto", "passos em aberto")}
          </span>
        </Dica>
      )}
      {lembrar && (
        <Dica texto={chegou ? `Você pediu para voltar nisto ${dataRelativa(lembrar)}` : `Lembrar de voltar ${dataRelativa(lembrar)}`}>
          <span data-slot="lembrete" className={cn("inline-flex shrink-0 items-center gap-1 tabular-nums", chegou && "font-medium text-alerta")}>
            <AlarmClock className="size-3.5" />
            {dataCurta(lembrar)}
          </span>
        </Dica>
      )}
    </>
  );
}

const classeMenu =
  "opacity-0 transition-opacity duration-150 group-hover/card:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100";

export function CardTarefa({
  t, cat, compacto, semStatus, className,
}: {
  t: Tarefa;
  cat?: Categoria | null;
  /** Versão pequena (quadro e listas estreitas): sem a linha do último registro. */
  compacto?: boolean;
  /** Esconde o status (quando a coluna do quadro já diz qual é). Só vale no compacto. */
  semStatus?: boolean;
  className?: string;
}) {
  const aberta = STATUS_ABERTOS.includes(t.status);
  const foco = aberta && ehFocoHoje(t);
  const ult = compacto ? null : ultimoRegistro(t);

  const base = cn(
    "group/card relative flex min-w-0 flex-col overflow-hidden border text-left outline-none sem-selecao",
    "transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out",
    "hover:-translate-y-0.5 hover:border-ring/45 hover:elevado-alto focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30",
    aberta ? "bg-card elevado" : "border-transparent bg-muted/60 hover:bg-card",
    foco && "border-primary/50!",
  );
  // A categoria aparece uma vez só no cartão: o ponto com o nome (CatTag). Antes havia também uma borda
  // colorida à esquerda, que repetia a mesma informação e somava mais uma cor (3.10).
  const titulo = cn(
    "line-clamp-2 leading-snug tracking-tight text-balance [overflow-wrap:anywhere]",
    aberta ? "text-foreground" : "text-muted-foreground",
    t.status === "cancelada" && "line-through decoration-muted-foreground/40",
  );

  if (compacto) {
    return (
      <MenuContextoTarefa tarefa={t}>
        <Link
          href={`/tarefas/${t.id}`}
          draggable={false}
          data-slot="card-tarefa"
          data-compacto
          data-status={t.status}
          data-foco={foco || undefined}
          className={cn(base, "gap-1.5 rounded-lg py-2.5 pr-2.5 pl-3", className)}
        >
          <div className="flex items-center gap-1.5">
            <CatTag cat={cat} className="flex-1 text-xs" />
            {foco && <SeloFoco pequeno />}
            <PrioBadge p={t.prioridade} className="size-5 text-xs" />
          </div>
          <h3 className={cn(titulo, "text-[13px] font-medium")}>{t.titulo}</h3>
          <div className="flex min-h-5 flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
            {!semStatus && (
              <Dica texto={nomeStatus(t.status)}>
                <span className="inline-flex shrink-0"><IconeStatus status={t.status} /></span>
              </Dica>
            )}
            <PrazoTag prazo={t.prazo} concluida={!aberta} className="[&_svg]:size-3" />
            <Contadores t={t} aberta={aberta} curto />
          </div>
          <BotaoMenuTarefa tarefa={t} className={cn(classeMenu, "absolute right-1 bottom-1 size-6 bg-card shadow-xs hover:bg-accent")} />
        </Link>
      </MenuContextoTarefa>
    );
  }

  return (
    <MenuContextoTarefa tarefa={t}>
      <Link
        href={`/tarefas/${t.id}`}
        draggable={false}
        data-slot="card-tarefa"
        data-status={t.status}
        data-foco={foco || undefined}
        className={cn(base, "h-full rounded-xl pt-3 pr-3 pb-0.5 pl-3.5", className)}
      >
        <div className="flex items-center gap-2">
          <CatTag cat={cat} className="flex-1" />
          {foco && <SeloFoco />}
          <PrioBadge p={t.prioridade} />
        </div>

        <h3 className={cn(titulo, "mt-1.5 text-sm font-semibold")}>{t.titulo}</h3>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <StatusBadge status={t.status} />
          <PrazoTag prazo={t.prazo} concluida={!aberta} />
        </div>

        {ult && (
          <div data-slot="ultimo-registro" className="mt-3 flex items-start gap-2 text-xs leading-snug text-muted-foreground">
            <IconeTipo tipo={ult.tipo} className="mt-px" />
            <p className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">
              <span className="font-medium text-foreground/75">
                {tipoInfo(ult.tipo).nome}
                {ult.titulo ? `: ${ult.titulo}` : ""}
              </span>
              <span> · {dataRelativa(ult.data)}</span>
              {ult.resumoIA ? <span> · {ult.resumoIA}</span> : null}
            </p>
          </div>
        )}

        <div className="mt-auto pt-3">
          <div className="flex h-9 items-center gap-x-3 border-t text-xs text-muted-foreground">
            <Contadores t={t} aberta={aberta} />
            <BotaoMenuTarefa tarefa={t} className={cn(classeMenu, "-mr-1 ml-auto")} />
          </div>
        </div>
      </Link>
    </MenuContextoTarefa>
  );
}
