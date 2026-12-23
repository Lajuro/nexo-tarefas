"use client";

import Link from "next/link";
import { ReactNode, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlarmClock, CalendarClock, CalendarDays, CalendarOff, ChevronDown, Copy, History, type LucideIcon, Plus, Sun, UserRound } from "lucide-react";
import { BotaoMenuTarefa, MenuContextoTarefa } from "@/components/MenuTarefa";
import { AvatarPessoa, CatTag, Contador, PrazoTag, PrioBadge, StatusBadge } from "@/components/comum";
import { NovoPasso, O_QUE_E_PASSO } from "@/components/tarefa/Passos";
import { AvisoDeRepetidos } from "@/components/tarefa/PassosRepetidos";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controles";
import { Dica } from "@/components/ui/popover";
import { suave } from "@/lib/animacoes";
import { Categoria, Tarefa } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { LinhaPendencia } from "./LinhaPendencia";
import { LinhaDeEscolher, type SelecaoDePendencias } from "./Selecao";
import { type Agrupamento, type Faixa, type Grupo, MAIS_LINHAS, type Pendencia, TETO_DO_GRUPO, quantosCabem } from "./agrupar";

export const FAIXAS: Record<Faixa, { nome: string; detalhe: string; icone: LucideIcon; tom: string }> = {
  atrasados: { nome: "Atrasados", detalhe: "o prazo do passo já passou", icone: AlarmClock, tom: "bg-destructive/12 text-destructive" },
  hoje: { nome: "Hoje", detalhe: "para fechar ainda hoje", icone: Sun, tom: "bg-alerta/16 text-alerta" },
  semana: { nome: "Esta semana", detalhe: "nos próximos 7 dias", icone: CalendarDays, tom: "bg-info/14 text-info" },
  depois: { nome: "Depois", detalhe: "daqui a mais de uma semana", icone: CalendarClock, tom: "bg-muted text-muted-foreground" },
  antigos: { nome: "Atrasados há mais de 30 dias", detalhe: "melhor decidir vários de uma vez", icone: History, tom: "bg-destructive/12 text-destructive" },
  sem: { nome: "Sem prazo", detalhe: "defina uma data para não cair no esquecimento", icone: CalendarOff, tom: "bg-muted text-muted-foreground" },
};

function CabecalhoSimples({ caixa, icone, titulo, detalhe, n, acao }: { caixa?: ReactNode; icone: ReactNode; titulo: ReactNode; detalhe?: string; n: number; acao?: ReactNode }) {
  return (
    <header className="flex min-h-11 items-center gap-2.5 border-b px-3.5 py-2">
      {caixa}
      {icone}
      <h2 className="min-w-0 truncate text-[13px] font-semibold tracking-tight">{titulo}</h2>
      <Contador n={n} />
      {detalhe && <span className="ml-auto hidden truncate text-xs text-muted-foreground @lg:inline">{detalhe}</span>}
      {acao && <span className={cn("-my-1 -mr-1.5 flex shrink-0", detalhe ? "ml-auto @lg:ml-0" : "ml-auto")}>{acao}</span>}
    </header>
  );
}

function Cabecalho({ grupo, cat, aoCopiar, caixa }: { grupo: Grupo; cat?: Categoria; aoCopiar?: (g: Grupo) => void; caixa?: ReactNode }) {
  const n = grupo.itens.filter((i) => !i.passo.feito).length;
  const soEsta = useMemo(() => (grupo.tarefa ? [grupo.tarefa] : []), [grupo.tarefa]);

  if (grupo.tipo === "tarefa" && grupo.tarefa) {
    const t = grupo.tarefa;
    return (
      <MenuContextoTarefa tarefa={t}>
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b py-2 pr-2 pl-3.5">
          {caixa}
          <div className="min-w-[min(100%,16rem)] flex-1">
            <CatTag cat={cat} className="text-xs" />
            <h2 className="flex items-center gap-2">
              <Link
                href={`/tarefas/${t.id}`}
                data-slot="tarefa-do-grupo"
                className="min-w-0 rounded-sm text-sm leading-snug font-semibold tracking-tight outline-none transition-colors [overflow-wrap:anywhere] hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                {t.titulo}
              </Link>
              <Contador n={n} />
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <AvisoDeRepetidos tarefas={soEsta} curto />
            <PrazoTag prazo={t.prazo} />
            <StatusBadge status={t.status} />
            <PrioBadge p={t.prioridade} />
            <BotaoMenuTarefa tarefa={t} />
          </div>
        </header>
      </MenuContextoTarefa>
    );
  }

  if (grupo.tipo === "prazo" && grupo.faixa) {
    const f = FAIXAS[grupo.faixa];
    return (
      <CabecalhoSimples
        caixa={caixa}
        n={n}
        titulo={f.nome}
        detalhe={f.detalhe}
        icone={<span className={cn("inline-flex size-6 shrink-0 items-center justify-center rounded-md", f.tom)}><f.icone className="size-3.5" /></span>}
      />
    );
  }

  if (!grupo.pessoa)
    return (
      <CabecalhoSimples
        caixa={caixa}
        n={n}
        titulo="Meus"
        detalhe="sem responsável ou atribuídos a mim"
        icone={<span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/12 text-primary"><UserRound className="size-3.5" /></span>}
      />
    );

  return (
    <CabecalhoSimples
      caixa={caixa}
      n={n}
      detalhe="dependem desta pessoa"
      icone={<AvatarPessoa nome={grupo.pessoa} />}
      acao={aoCopiar && n > 0 && (
        <Dica texto="Copia a lista do que está com esta pessoa, pronta para colar na conversa">
          <Button variant="ghost" size="sm" data-slot="copiar-mensagem" onClick={() => aoCopiar(grupo)}>
            <Copy /> Copiar mensagem
          </Button>
        </Dica>
      )}
      titulo={
        <Link
          href={`/pessoas?p=${encodeURIComponent(grupo.pessoa)}`}
          className="rounded-sm outline-none transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          {grupo.pessoa}
        </Link>
      }
    />
  );
}

/**
 * O pé do grupo de uma tarefa: anotar mais um passo nela sem sair da lista (3.34). Em repouso é uma linha
 * discreta; com um clique vira o campo, que fica aberto para anotar vários seguidos e fecha ao sair vazio.
 */
function AdicionarPasso({ tarefa }: { tarefa: Tarefa }) {
  const [aberto, setAberto] = useState(false);
  return (
    <div data-slot="adicionar-passo-no-grupo" className="border-t px-1.5 py-1">
      {aberto ? (
        <NovoPasso tarefa={tarefa} autoFocus aoFechar={() => setAberto(false)} className="px-2.5 py-0.5 [&>svg]:mx-[3px]" />
      ) : (
        <Dica texto={O_QUE_E_PASSO}>
          <button type="button" data-slot="abrir-novo-passo" onClick={() => setAberto(true)}
            className="flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-muted-foreground outline-none sem-selecao transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/35">
            <Plus className="mx-[3px] size-3.5 shrink-0" aria-hidden /> Adicionar passo
          </button>
        </Dica>
      )}
    </div>
  );
}

/** Cartão de um grupo de pendências. Some sozinho (com animação) quando o último passo é concluído. */
export function GrupoPendencias({
  grupo, modo, termo, categorias, recentes, aoConcluir, aoMudarPrazo, aoCopiar, selecao,
}: {
  grupo: Grupo;
  modo: Agrupamento;
  termo: string;
  categorias: Map<string, Categoria>;
  /** Passos recém-marcados que ainda estão na tela. */
  recentes: ReadonlySet<string>;
  aoConcluir: (p: Pendencia) => void;
  aoMudarPrazo: (p: Pendencia, prazo: string | null) => void;
  /** Por pessoa: copia a mensagem de cobrança do grupo (3.19). */
  aoCopiar?: (g: Grupo) => void;
  /** Com a seleção ligada (4.5): as linhas viram de escolher, e o cabeçalho escolhe o grupo inteiro. */
  selecao?: SelecaoDePendencias | null;
}) {
  const catDe = (p: Pendencia) => (p.tarefa.categoriaId ? categorias.get(p.tarefa.categoriaId) : undefined);
  const [teto, setTeto] = useState(TETO_DO_GRUPO[modo]);
  const cabem = quantosCabem(grupo.itens.length, teto);
  const escondidos = grupo.itens.length - cabem;
  const abrir = modo === "tarefa" ? escondidos : Math.min(MAIS_LINHAS, escondidos);
  const escolhidos = selecao ? grupo.itens.filter((p) => selecao.tem(p)).length : 0;
  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={suave}
      className="overflow-hidden"
    >
      <section
        data-slot="grupo-pendencias"
        data-grupo={grupo.chave}
        className="@container mb-4 rounded-xl border bg-card elevado"
      >
        <Cabecalho grupo={grupo} cat={grupo.tarefa?.categoriaId ? categorias.get(grupo.tarefa.categoriaId) : undefined} aoCopiar={selecao ? undefined : aoCopiar}
          caixa={selecao && (
            <Checkbox checked={escolhidos === grupo.itens.length ? true : escolhidos ? "indeterminate" : false} data-slot="escolher-grupo"
              aria-label={`${escolhidos === grupo.itens.length ? "Tirar da seleção" : "Selecionar"} ${grupo.itens.length === 1 ? "o passo" : `os ${grupo.itens.length} passos`} deste grupo`}
              onCheckedChange={() => selecao.alternar(grupo.itens, escolhidos !== grupo.itens.length)} />
          )} />
        <ul className={cn("flex flex-col p-1.5", selecao && "gap-px")}>
          <AnimatePresence initial={false}>
            {grupo.itens.slice(0, cabem).map((p) => selecao ? (
              <LinhaDeEscolher key={p.passo.id} p={p} cat={catDe(p)} modo={modo} termo={termo} marcada={selecao.tem(p)} aoAlternar={(v) => selecao.alternar([p], v)} />
            ) : (
              <LinhaPendencia
                key={p.passo.id}
                p={p}
                cat={catDe(p)}
                modo={modo}
                termo={termo}
                concluido={p.passo.feito || recentes.has(p.passo.id)}
                aoConcluir={aoConcluir}
                aoMudarPrazo={aoMudarPrazo}
              />
            ))}
          </AnimatePresence>
        </ul>
        {escondidos > 0 && (
          <div className="border-t px-1.5 py-1">
            <button type="button" data-slot="mostrar-mais-passos" onClick={() => setTeto(cabem + abrir)}
              className="flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-muted-foreground outline-none sem-selecao transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/35">
              <ChevronDown className="mx-[3px] size-3.5 shrink-0" aria-hidden />
              {abrir === escondidos ? `Mostrar ${escondidos === 1 ? "mais 1 passo" : `os outros ${escondidos} passos`}` : <>Mostrar mais {abrir} <span className="font-normal tabular-nums">de {escondidos} escondidos{escolhidos > 0 && escolhidos === grupo.itens.length ? ", também escolhidos" : ""}</span></>}
            </button>
          </div>
        )}
        {!selecao && grupo.tipo === "tarefa" && grupo.tarefa && <AdicionarPasso tarefa={grupo.tarefa} />}
      </section>
    </motion.div>
  );
}
