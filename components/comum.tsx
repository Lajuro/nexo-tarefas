"use client";

// Peças de domínio compartilhadas por todas as telas do Nexo.
// Regra: se duas telas precisam do mesmo pedaço visual, ele mora aqui (e não copiado).

import Link from "next/link";
import { ReactNode, createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { animate, motion } from "motion/react";
import {
  Ban, CalendarClock, CalendarX, Check, ChevronDown, ChevronLeft, Circle, CircleCheck, CircleDot, CircleSlash, Flag, Gavel, Hourglass,
  type LucideIcon, NotebookPen, OctagonAlert, Users, Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ESPERA_DO_CONCLUIDO, movimentoCompleto, suave } from "@/lib/animacoes";
import { Categoria, STATUS, Status, TipoRegistro, dataComRelativo, dataCurta, diasAte, nomeStatus, tipoInfo } from "@/lib/tipos";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/diversos";
import { Checkbox, Label } from "@/components/ui/controles";
import { CampoChips } from "@/components/ui/chips";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/menu";
import { Dica } from "@/components/ui/popover";
import { Desenho, type NomeDoDesenho } from "@/components/ui/desenhos";

// =====================================================================
// Estrutura de página
// =====================================================================

/**
 * Moldura de toda tela: cabeçalho fixo (título, descrição, ações), barra opcional de filtros
 * e o corpo com rolagem própria. O Shell dá a altura; quem rola é o corpo, não a janela.
 */
export function Pagina({
  titulo, descricao, acoes, barra, children, voltar, antes, semRolagem, estreita, quebrarTitulo, ceu, className,
}: {
  titulo: ReactNode;
  descricao?: ReactNode;
  /** Botões à direita do título. */
  acoes?: ReactNode;
  /** Linha fixa abaixo do cabeçalho (filtros, abas, busca). */
  barra?: ReactNode;
  children: ReactNode;
  /** Mostra um botão de voltar antes do título. */
  voltar?: { href: string; rotulo: string };
  /** Algo antes do título (ícone, bolinha de cor). */
  antes?: ReactNode;
  /** O filho cuida da própria rolagem e ocupa toda a altura (quadro, colunas). */
  semRolagem?: boolean;
  /** Conteúdo de leitura: limita a largura a ~900px. */
  estreita?: boolean;
  /** Título longo quebra em até duas linhas em vez de virar reticências numa linha só (página da tarefa). */
  quebrarTitulo?: boolean;
  /**
   * O desenho atrás do cabeçalho (o horizonte da tela Hoje, 4.0). `faixa` é a altura que ele ocupa embaixo do
   * texto; ao rolar a tela ela se recolhe, para o conteúdo ganhar o espaço. `escopo` é a classe das cores do texto.
   */
  ceu?: { desenho: ReactNode; faixa: number; escopo?: string };
  className?: string;
}) {
  const [recolhido, setRecolhido] = useState(false);
  const aoRolar = (e: React.UIEvent<HTMLDivElement>) => {
    if (!ceu) return;
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
    // Recolher aumenta a área que rola: só vale se ainda sobrar rolagem depois, senão a tela ficaria indo e voltando.
    if (!recolhido && scrollTop > 40 && scrollHeight - clientHeight > ceu.faixa + 60) setRecolhido(true);
    else if (recolhido && scrollTop < 4) setRecolhido(false);
  };
  const largura = estreita ? "max-w-[920px]" : "max-w-[1360px]";
  return (
    <div data-slot="pagina" className="flex h-full min-h-0 flex-col">
      {/* O cabeçalho é um contêiner: as ações podem encolher para só ícone conforme a largura dele (@container/cabecalho). */}
      <header data-recolhido={(ceu && recolhido) || undefined} className={cn("@container/cabecalho relative z-10 shrink-0", ceu && "overflow-hidden transition-[padding] duration-300 ease-out")}
        style={ceu ? { paddingTop: 48, paddingBottom: recolhido ? 4 : ceu.faixa } : undefined}>
        {ceu?.desenho}
        <div data-slot="cabecalho-texto" className={cn("relative mx-auto flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-6 pt-1 text-foreground", ceu ? cn("pb-1", ceu.escopo) : "pb-4", largura)}>
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            {voltar && (
              <Dica texto={`Voltar para ${voltar.rotulo}`}>
                <Button asChild variant="ghost" size="icon-sm" className="-ml-1.5">
                  <Link href={voltar.href} aria-label={`Voltar para ${voltar.rotulo}`}><ChevronLeft /></Link>
                </Button>
              </Dica>
            )}
            {antes}
            <div className="min-w-0">
              <h1 className={cn(quebrarTitulo ? "text-[21px]" : "text-[28px]", "titulo leading-[1.15]", quebrarTitulo ? "line-clamp-2 text-balance [overflow-wrap:anywhere]" : "truncate")}>{titulo}</h1>
              {descricao && <p className="mt-1 truncate text-[13px] text-muted-foreground">{descricao}</p>}
            </div>
          </div>
          {acoes && <div className="flex shrink-0 flex-wrap items-center gap-2">{acoes}</div>}
        </div>
        {barra && <div className={cn("mx-auto flex w-full flex-wrap items-center gap-2 px-6 pb-3", largura)}>{barra}</div>}
      </header>
      {semRolagem ? (
        <div className={cn("min-h-0 flex-1", className)}>{children}</div>
      ) : (
        <div data-slot="pagina-corpo" onScroll={ceu ? aoRolar : undefined} className="min-h-0 flex-1 overflow-y-auto">
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={suave}
            className={cn("mx-auto w-full px-6 pt-2 pb-14", largura, className)}
          >
            {children}
          </motion.div>
        </div>
      )}
    </div>
  );
}

/** Bloco com título dentro de uma página. */
export function Secao({
  titulo, contagem, acoes, children, className, icone,
}: {
  titulo: ReactNode; contagem?: number; acoes?: ReactNode; children: ReactNode; className?: string; icone?: ReactNode;
}) {
  return (
    <section data-slot="secao" className={cn("mt-8 first:mt-0", className)}>
      <div className="mb-3 flex items-center gap-2">
        {icone && <span className="text-muted-foreground [&_svg]:size-4">{icone}</span>}
        <h2 className="text-[17px] leading-tight titulo">{titulo}</h2>
        {contagem !== undefined && <Contador n={contagem} />}
        {acoes && <div className="ml-auto flex items-center gap-1.5">{acoes}</div>}
      </div>
      {children}
    </section>
  );
}

/** Cartão com cabeçalho opcional (caixas laterais, blocos de formulário). */
export function Painel({
  titulo, icone, acoes, children, className, corpoClassName, contagem,
}: {
  titulo?: ReactNode; icone?: ReactNode; acoes?: ReactNode;
  /** Sem filhos, o painel é só o cabeçalho: um painel vazio ocupa uma linha, não um bloco (3.12). */
  children?: ReactNode;
  className?: string; corpoClassName?: string; contagem?: number;
}) {
  const temCorpo = children != null && children !== false;
  return (
    <section data-slot="painel" className={cn("rounded-xl border bg-card elevado", className)}>
      {(titulo || acoes) && (
        <header className={cn("flex min-h-11 items-center gap-2 px-4 py-1.5")}>
          {icone && <span className="text-muted-foreground [&_svg]:size-3.5">{icone}</span>}
          <h3 className="text-sm titulo tracking-[-0.012em]">{titulo}</h3>
          {contagem !== undefined && <Contador n={contagem} />}
          {acoes && <div className="ml-auto flex items-center gap-1">{acoes}</div>}
        </header>
      )}
      {temCorpo && <div className={cn("px-4 pt-1 pb-4", !(titulo || acoes) && "pt-4", corpoClassName)}>{children}</div>}
    </section>
  );
}

export function Contador({ n, className }: { n: number; className?: string }) {
  const ref = useSaltoAoMudar<HTMLSpanElement>(n);
  return (
    <span ref={ref} className={cn("inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-semibold text-muted-foreground tabular-nums", className)}>
      {n}
    </span>
  );
}

/**
 * O número dá um pequeno salto quando muda (3.42): é a resposta de que o clique contou (concluiu um passo, o
 * "12 pendências" virou 11). Na primeira vez que aparece não salta, e só se mexe com o movimento completo.
 * Devolve a ref para pôr no elemento, que precisa aceitar `transform` (bloco ou `inline-block`).
 */
export function useSaltoAoMudar<T extends HTMLElement>(valor: number) {
  const ref = useRef<T>(null);
  const visto = useRef<number | null>(null);
  useEffect(() => {
    const antes = visto.current;
    visto.current = valor;
    if (antes === null || antes === valor || !ref.current || !movimentoCompleto()) return;
    ref.current.animate?.([{ transform: "scale(1.16)" }, { transform: "scale(1)" }], { duration: 380, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  }, [valor]);
  return ref;
}

/** Número que conta até o valor quando aparece e quando muda; ao mudar, também dá o salto. */
export function NumeroAnimado({ valor, className }: { valor: number; className?: string }) {
  const ref = useSaltoAoMudar<HTMLSpanElement>(valor);
  const anterior = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ctrl = animate(anterior.current, valor, {
      duration: 0.6,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => (el.textContent = String(Math.round(v))),
    });
    anterior.current = valor;
    return () => ctrl.stop();
  }, [valor, ref]);
  return <span ref={ref} className={cn("inline-block tabular-nums", className)}>{valor}</span>;
}

/**
 * Cor de número só quando a cor diz algo (3.10): `perigo` para o que está errado (prazo vencido, em risco),
 * `alerta` para o que pede atenção (bloqueadas, pede atenção), `sucesso` para o que deu certo (concluídas, em dia).
 * Contagem neutra fica na cor do texto. Zero nunca tem cor.
 */
const TONS = {
  neutro: "text-foreground",
  sucesso: "text-sucesso",
  alerta: "text-alerta",
  perigo: "text-destructive",
} as const;
export type TomNumero = keyof typeof TONS;

/** Cartão de número do topo das telas. Com `href` vira link. */
export function Estatistica({
  rotulo, valor, icone, tom = "neutro", href, aoClicar, ativo,
}: {
  rotulo: string; valor: number; icone?: ReactNode; tom?: keyof typeof TONS; href?: string; aoClicar?: () => void; ativo?: boolean;
}) {
  const conteudo = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs text-muted-foreground">{rotulo}</span>
        {icone && <span className={cn("[&_svg]:size-3.5", valor && tom !== "neutro" ? TONS[tom] : "text-muted-foreground")}>{icone}</span>}
      </div>
      <NumeroAnimado valor={valor} className={cn("mt-1.5 block text-[30px] leading-none numero-grande", valor ? TONS[tom] : "text-muted-foreground")} />
    </>
  );
  const classe = cn(
    "block rounded-xl border bg-card px-4 py-3.5 text-left elevado transition-[border-color,box-shadow,transform] duration-150",
    (href || aoClicar) && "hover:border-ring/40 hover:elevado-alto active:scale-[0.99]",
    ativo && "border-primary/60 ring-2 ring-primary/15",
  );
  if (href) return <Link href={href} data-slot="estatistica" className={classe}>{conteudo}</Link>;
  if (aoClicar) return <button type="button" data-slot="estatistica" onClick={aoClicar} className={classe}>{conteudo}</button>;
  return <div data-slot="estatistica" className={classe}>{conteudo}</div>;
}

/**
 * Estado vazio: desenho ou ícone, frase e, se fizer sentido, uma ação.
 *
 * `desenho` (3.41) é para o vazio principal de uma tela (a lista inteira sem nada, a busca que não achou): o
 * desenho toma o lugar do ícone e a moldura tracejada some, porque o bloco já se sustenta sozinho. Vazio pequeno
 * (`compacto`, dentro de um painel) continua com o ícone.
 */
export function Vazio({
  titulo, children, icone, desenho, className, compacto,
}: {
  titulo: string; children?: ReactNode; icone?: ReactNode; desenho?: NomeDoDesenho; className?: string; compacto?: boolean;
}) {
  const comDesenho = !!desenho && !compacto;
  return (
    <motion.div
      data-slot="vazio"
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={suave}
      className={cn(
        "flex flex-col items-center justify-center gap-2 rounded-xl text-center",
        comDesenho ? "px-6 pt-8 pb-12" : cn("border border-dashed", compacto ? "px-4 py-6" : "px-6 py-14"),
        className,
      )}
    >
      {comDesenho ? (
        <Desenho nome={desenho} className="mb-2" />
      ) : icone && (
        <span className="mb-1 inline-flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:size-5">
          {icone}
        </span>
      )}
      <strong className={cn("font-semibold", comDesenho ? "text-base tracking-[-0.01em]" : "text-sm")}>{titulo}</strong>
      {children && <div className="flex max-w-md flex-col items-center gap-3 text-[13px] text-muted-foreground">{children}</div>}
    </motion.div>
  );
}

// =====================================================================
// Status
// =====================================================================

export const STATUS_VISUAL: Record<Status, { icone: LucideIcon; texto: string; fundo: string; ponto: string; borda: string }> = {
  a_fazer: { icone: Circle, texto: "text-st-a-fazer", fundo: "bg-st-a-fazer/12", ponto: "bg-st-a-fazer", borda: "border-st-a-fazer/40" },
  em_andamento: { icone: CircleDot, texto: "text-st-andamento", fundo: "bg-st-andamento/12", ponto: "bg-st-andamento", borda: "border-st-andamento/40" },
  aguardando: { icone: Hourglass, texto: "text-st-aguardando", fundo: "bg-st-aguardando/14", ponto: "bg-st-aguardando", borda: "border-st-aguardando/40" },
  bloqueada: { icone: Ban, texto: "text-st-bloqueada", fundo: "bg-st-bloqueada/12", ponto: "bg-st-bloqueada", borda: "border-st-bloqueada/40" },
  concluida: { icone: CircleCheck, texto: "text-st-concluida", fundo: "bg-st-concluida/14", ponto: "bg-st-concluida", borda: "border-st-concluida/40" },
  cancelada: { icone: CircleSlash, texto: "text-st-cancelada", fundo: "bg-st-cancelada/14", ponto: "bg-st-cancelada", borda: "border-st-cancelada/40" },
};

export function IconeStatus({ status, className }: { status: Status; className?: string }) {
  const v = STATUS_VISUAL[status];
  return <v.icone className={cn("size-3.5 shrink-0", v.texto, className)} />;
}

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  const v = STATUS_VISUAL[status];
  return (
    <span data-slot="status" data-status={status}
      className={cn("inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium whitespace-nowrap transition-colors duration-200 sem-selecao", v.fundo, v.texto, className)}>
      <v.icone className="size-3" />
      {nomeStatus(status)}
    </span>
  );
}

/** Badge de status clicável que abre o menu para trocar. */
export function SeletorStatus({
  status, aoMudar, className, disabled, seta,
}: {
  status: Status; aoMudar: (s: Status) => void; className?: string; disabled?: boolean;
  /** Mostra uma setinha no fim, a pista de que o selo abre um menu (faixa de propriedades da tarefa). */
  seta?: boolean;
}) {
  const v = STATUS_VISUAL[status];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <button type="button" data-slot="seletor-status" data-status={status} aria-label={`Status: ${nomeStatus(status)}. Clique para mudar.`}
          className={cn(
            "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap transition-[filter,box-shadow] outline-none sem-selecao hover:brightness-95 focus-visible:ring-[3px] focus-visible:ring-ring/35 dark:hover:brightness-125",
            v.fundo, v.texto, className,
          )}>
          <v.icone className="size-3.5" />
          {nomeStatus(status)}
          {seta && <ChevronDown aria-hidden data-slot="seta-editavel" className="-mr-0.5 size-3 opacity-60" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup value={status} onValueChange={(s) => s !== status && aoMudar(s as Status)}>
          {STATUS.map((s) => (
            <DropdownMenuRadioItem key={s.id} value={s.id}>
              <IconeStatus status={s.id} />
              {s.nome}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Opções prontas para o <Seletor> de status (com ícone colorido). */
export const opcoesStatus = STATUS.map((s) => ({
  valor: s.id as string,
  rotulo: (
    <>
      <IconeStatus status={s.id} />
      {s.nome}
    </>
  ),
}));

// =====================================================================
// Prioridade (1 a 10, quanto maior mais urgente)
// =====================================================================

export const nivelPrioridade = (p: number) => (p >= 8 ? "alta" : p >= 5 ? "media" : "baixa");
/**
 * Prioridade não usa cor de alarme (3.10): vermelho é só para o que está errado (atraso, erro, exclusão).
 * A escala é neutra e se lê pelo peso, mesmo sem enxergar cor: contorno (baixa), preenchido suave (média)
 * e preenchido forte (alta). O número de 1 a 10 continua escrito.
 */
const PRIO_COR = {
  alta: "bg-foreground/85 font-bold text-background ring-transparent",
  media: "bg-foreground/[0.09] text-foreground ring-foreground/10",
  baixa: "bg-transparent text-muted-foreground ring-foreground/25",
};
const PRIO_NOME = { alta: "alta", media: "média", baixa: "baixa" };

export function PrioBadge({ p, className, semDica }: { p: number; className?: string; semDica?: boolean }) {
  const n = nivelPrioridade(p);
  const el = (
    <span data-slot="prioridade" data-nivel={n}
      className={cn("inline-flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold tabular-nums ring-1 ring-inset sem-selecao", PRIO_COR[n], className)}>
      {p}
    </span>
  );
  return semDica ? el : <Dica texto={`Prioridade ${p} de 10 (${PRIO_NOME[n]})`}>{el}</Dica>;
}

/** As três faixas que a interface distingue, com os números de cada uma (3.11). A escala gravada continua de 1 a 10. */
const FAIXAS_PRIORIDADE = [
  { nivel: "baixa", nome: "baixa", numeros: [1, 2, 3, 4] },
  { nivel: "media", nome: "média", numeros: [5, 6, 7] },
  { nivel: "alta", nome: "alta", numeros: [8, 9, 10] },
] as const;

/**
 * Dez botões de 1 a 10 no lugar do controle deslizante nativo, agrupados nas três faixas (baixa, média, alta),
 * com o nome de cada uma embaixo e a faixa do valor atual em destaque. Setas do teclado também mudam.
 */
export function SeletorPrioridade({ valor, aoMudar, className }: { valor: number; aoMudar: (p: number) => void; className?: string }) {
  const id = useId();
  const atual = nivelPrioridade(valor);
  return (
    <div data-slot="seletor-prioridade-faixas" className={cn("flex min-w-0 flex-col gap-1", className)}>
      <div
        role="radiogroup"
        aria-label="Prioridade"
        data-slot="seletor-prioridade"
        data-valor={valor}
        data-nivel={atual}
        className="flex h-9 items-center rounded-lg border border-input bg-card p-0.5 shadow-xs sem-selecao dark:bg-input/20"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); aoMudar(Math.min(10, valor + 1)); }
          if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); aoMudar(Math.max(1, valor - 1)); }
        }}
      >
        {FAIXAS_PRIORIDADE.map((f, i) => (
          <div key={f.nivel} data-faixa={f.nivel} className={cn("flex h-full min-w-0 gap-0.5", i > 0 && "ml-1 border-l border-border pl-1")}
            style={{ flex: f.numeros.length }}>
            {f.numeros.map((n) => {
              const ativo = n === valor;
              return (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={ativo}
                  aria-label={`Prioridade ${n}`}
                  aria-describedby={`${id}-${f.nivel}`}
                  tabIndex={ativo ? 0 : -1}
                  onClick={() => aoMudar(n)}
                  className={cn(
                    "relative h-full min-w-0 flex-1 rounded-[5px] text-xs font-medium tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                    ativo ? "font-semibold" : n < valor ? "text-foreground/80 hover:bg-accent" : "text-muted-foreground hover:bg-accent hover:text-foreground",
                    ativo && (f.nivel === "baixa" ? "text-foreground" : "text-background"),
                  )}
                >
                  {ativo && (
                    <motion.span
                      layoutId={`prio-${id}`}
                      className={cn("absolute inset-0 rounded-[5px] shadow-xs", f.nivel === "alta" ? "bg-foreground/85" : f.nivel === "media" ? "bg-muted-foreground" : "bg-card ring-1 ring-foreground/45 ring-inset")}
                      transition={{ type: "spring", stiffness: 520, damping: 38 }}
                    />
                  )}
                  <span className="relative z-10">{n}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {/* nome das faixas, alinhado com os grupos de cima; a do valor atual fica escrita forte */}
      <div aria-hidden className="flex px-0.5 text-xs leading-none sem-selecao">
        {FAIXAS_PRIORIDADE.map((f, i) => (
          <span key={f.nivel} id={`${id}-${f.nivel}`} data-faixa-nome={f.nivel} data-atual={f.nivel === atual || undefined}
            className={cn("min-w-0 truncate text-center transition-colors", i > 0 && "ml-1 pl-1",
              f.nivel === atual ? "font-semibold text-foreground" : "text-muted-foreground")}
            style={{ flex: f.numeros.length }}>
            {f.nome}
          </span>
        ))}
      </div>
    </div>
  );
}

// =====================================================================
// Categoria, prazo, tipos de registro, pessoas
// =====================================================================

export function PontoCor({ cor, className }: { cor?: string | null; className?: string }) {
  return <span className={cn("inline-block size-2 shrink-0 rounded-full bg-muted-foreground/40", className)} style={cor ? { background: cor } : undefined} />;
}

export function CatTag({ cat, className }: { cat?: Categoria | null; className?: string }) {
  return (
    <span data-slot="categoria" className={cn("inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground", className)}>
      <PontoCor cor={cat?.cor} />
      <span className="truncate">{cat ? cat.nome : "Sem categoria"}</span>
    </span>
  );
}

/**
 * Prazo de tarefa ou passo, na regra única de data (3.10): "20/11 · em 2 dias", "18/11 · 3 dias de atraso".
 * Vermelho só quando venceu (atraso é o que está errado); âmbar quando vence em até 3 dias. Atraso também
 * muda o ícone, para não depender da cor e não se confundir com o selo de "Bloqueada" ao lado.
 */
export function PrazoTag({ prazo, concluida, className }: { prazo: string | null | undefined; concluida?: boolean; className?: string }) {
  if (!prazo) return null;
  const d = diasAte(prazo)!;
  const atrasado = !concluida && d < 0;
  const tom = concluida ? "text-muted-foreground" : atrasado ? "text-destructive" : d <= 3 ? "text-alerta" : "text-muted-foreground";
  const Icone = atrasado ? CalendarX : CalendarClock;
  return (
    <span data-slot="prazo" data-atrasado={atrasado || undefined} className={cn("inline-flex shrink-0 items-center gap-1 text-xs font-medium whitespace-nowrap tabular-nums", tom, className)}>
      <Icone className="size-3.5" />
      {concluida ? dataCurta(prazo) : dataComRelativo(prazo, { prazo: true })}
    </span>
  );
}

export const TIPO_VISUAL: Record<TipoRegistro, { icone: LucideIcon; texto: string; fundo: string }> = {
  reuniao: { icone: Users, texto: "text-info", fundo: "bg-info/14" },
  atividade: { icone: Wrench, texto: "text-primary-texto", fundo: "bg-primary/12" },
  // impedimento pede atenção (como "bloqueada"): âmbar, não vermelho. Marco é do sistema: neutro (3.10).
  impedimento: { icone: OctagonAlert, texto: "text-alerta", fundo: "bg-alerta/14" },
  decisao: { icone: Gavel, texto: "text-sucesso", fundo: "bg-sucesso/14" },
  nota: { icone: NotebookPen, texto: "text-muted-foreground", fundo: "bg-muted" },
  marco: { icone: Flag, texto: "text-muted-foreground", fundo: "bg-muted" },
};

/** Ícone do tipo de registro. `comFundo` desenha a bolinha colorida usada na timeline. */
export function IconeTipo({ tipo, comFundo, className }: { tipo: TipoRegistro; comFundo?: boolean; className?: string }) {
  const v = TIPO_VISUAL[tipo] ?? TIPO_VISUAL.nota;
  if (!comFundo) return <v.icone className={cn("size-3.5 shrink-0", v.texto, className)} />;
  return (
    <span className={cn("inline-flex size-7 shrink-0 items-center justify-center rounded-full", v.fundo, v.texto, className)}>
      <v.icone className="size-3.5" />
    </span>
  );
}

export function TipoBadge({ tipo, className }: { tipo: TipoRegistro; className?: string }) {
  const v = TIPO_VISUAL[tipo] ?? TIPO_VISUAL.nota;
  return (
    <span data-slot="tipo" className={cn("inline-flex h-5 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs font-medium whitespace-nowrap", v.fundo, v.texto, className)}>
      <v.icone className="size-3" />
      {tipoInfo(tipo).nome}
    </span>
  );
}

function matiz(nome: string) {
  let h = 0;
  for (let i = 0; i < nome.length; i++) h = (h * 31 + nome.charCodeAt(i)) % 360;
  return h;
}

/** Círculo com as iniciais, com cor estável por nome. */
export function AvatarPessoa({ nome, className, tamanho = "md" }: { nome: string; className?: string; tamanho?: "sm" | "md" | "lg" }) {
  const partes = nome.trim().split(/\s+/);
  const iniciais = ((partes[0]?.[0] ?? "") + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase() || "?";
  const dim = { sm: "size-5 text-[11px]", md: "size-6 text-[11px]", lg: "size-9 text-xs" }[tamanho];
  return (
    <span
      aria-hidden
      style={{ "--h": matiz(nome) } as React.CSSProperties}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-[oklch(0.92_0.05_var(--h))] font-semibold text-[oklch(0.42_0.11_var(--h))] sem-selecao dark:bg-[oklch(0.33_0.06_var(--h))] dark:text-[oklch(0.9_0.07_var(--h))]",
        dim, className,
      )}
    >
      {iniciais}
    </span>
  );
}

/** Etiqueta de pessoa (avatar + nome). Com `href` vira link para a página da pessoa. */
export function ChipPessoa({ nome, href, extra, className }: { nome: string; href?: string; extra?: ReactNode; className?: string }) {
  const classe = cn(
    "inline-flex h-6 max-w-full items-center gap-1.5 rounded-full border bg-card pr-2 pl-0.5 text-xs font-medium",
    href && "transition-colors hover:border-ring/40 hover:bg-accent",
    className,
  );
  const dentro = (
    <>
      <AvatarPessoa nome={nome} tamanho="sm" />
      <span className="truncate">{nome}</span>
      {extra !== undefined && <span className="text-muted-foreground tabular-nums">{extra}</span>}
    </>
  );
  return href ? <Link href={href} data-slot="chip-pessoa" className={classe}>{dentro}</Link> : <span data-slot="chip-pessoa" className={classe}>{dentro}</span>;
}

// ---------- avisos calmos (3.39 na tela Hoje, 3.46 no Assistente e no Radar) ----------

type GravidadeDoSinal = "critico" | "atencao" | "info";
export interface Sinal {
  rotulo: string;
  /** O resto da frase, em texto calmo ao lado do rótulo. */
  detalhe?: string;
  /** A frase inteira, para quando o sinal não é o selo. Sem ela, vale "rótulo: detalhe". */
  texto?: string;
  gravidade: GravidadeDoSinal;
}
export const SELO_DO_SINAL: Record<GravidadeDoSinal, "perigo" | "alerta" | "secondary"> = { critico: "perigo", atencao: "alerta", info: "secondary" };
export const PONTO_DO_SINAL: Record<GravidadeDoSinal, string> = { critico: "bg-destructive", atencao: "bg-alerta", info: "bg-muted-foreground/50" };

/**
 * Os motivos de um item, numa linha que quebra: só o primeiro (o mais grave, quem chama já manda em ordem)
 * é selo colorido; os outros são texto calmo com um ponto da cor da gravidade. Vários selos em fila gritam
 * mais que o título do item.
 */
export function SinaisCalmos({ sinais, className }: { sinais: readonly Sinal[]; className?: string }) {
  if (!sinais.length) return null;
  return (
    <ul data-slot="sinais" className={cn("flex flex-wrap items-center gap-x-2.5 gap-y-1", className)}>
      {sinais.map((s, i) => (
        <li key={`${s.rotulo}|${s.detalhe ?? ""}`} data-slot="sinal" data-gravidade={s.gravidade} data-principal={i === 0 ? "" : undefined} className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {i === 0 ? (
            <Badge variant={SELO_DO_SINAL[s.gravidade]} className="max-w-full shrink-0"><span className="truncate">{s.rotulo}</span></Badge>
          ) : (
            <>
              <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", PONTO_DO_SINAL[s.gravidade])} />
              <span className="min-w-0 leading-snug">{s.texto ?? (s.detalhe ? `${s.rotulo}: ${s.detalhe}` : s.rotulo)}</span>
            </>
          )}
          {i === 0 && s.detalhe && <span className="min-w-0 leading-snug">{s.detalhe}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Etiqueta simples só de leitura (tags). */
export function Etiqueta({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span data-slot="etiqueta" className={cn("inline-flex h-5 items-center rounded-md bg-muted px-1.5 text-xs font-medium text-muted-foreground", className)}>
      {children}
    </span>
  );
}

// =====================================================================
// Passos (próximos passos / pendências)
// =====================================================================

/** Quem está em volta do passo e quer saber que ele acabou de ser concluído (a linha que espera para sair). */
const AoConcluirPasso = createContext<(() => void) | null>(null);

/** Por quanto tempo o clique vale sozinho, antes de a tela voltar a mostrar só o que está gravado. */
const VALIDADE_DO_CLIQUE = 4000;

/**
 * Linha de um próximo passo: caixa redonda, texto e uma linha de detalhes. Risca ao concluir.
 *
 * O visto aparece no clique, sem esperar a gravação (3.42): o que vale por um instante é o clique, e assim que o
 * dado muda (ou em 4 s, se a gravação falhar) volta a valer o dado. Quem grava continua sendo quem usa, em
 * `aoAlternar`, na hora.
 */
export function ItemPasso({
  texto, feito, aoAlternar, meta, className, desabilitado,
}: {
  texto: ReactNode; feito: boolean; aoAlternar: (feito: boolean) => void; meta?: ReactNode; className?: string; desabilitado?: boolean;
}) {
  const avisar = useContext(AoConcluirPasso);
  // `base` é o que o dado dizia na hora do clique: quando o dado muda, o clique já foi atendido e deixa de valer
  const [clique, setClique] = useState<{ valor: boolean; base: boolean } | null>(null);
  useEffect(() => {
    if (!clique) return;
    const t = setTimeout(() => setClique(null), VALIDADE_DO_CLIQUE);
    return () => clearTimeout(t);
  }, [clique]);
  const marcado = clique && clique.base === feito ? clique.valor : feito;
  const alternar = (v: boolean) => {
    setClique({ valor: v, base: feito });
    if (v) avisar?.();
    aoAlternar(v);
  };
  return (
    <div data-slot="passo" data-feito={marcado || undefined} className={cn("group/passo flex items-start gap-2.5 rounded-md py-1", className)}>
      <Checkbox redondo checked={marcado} disabled={desabilitado} onCheckedChange={(v) => alternar(v === true)} className="mt-px" aria-label={marcado ? "Reabrir passo" : "Concluir passo"} />
      <div className="min-w-0 flex-1">
        <div className={cn("text-[13px] leading-snug transition-colors duration-300 texto-pre", marcado && "text-muted-foreground line-through decoration-muted-foreground/50", marcado && clique && "animate-risco")}>
          {texto}
        </div>
        {meta && <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">{meta}</div>}
      </div>
    </div>
  );
}

/**
 * A linha de um passo numa lista de passos em aberto (3.42), para pôr dentro de um `AnimatePresence`: entra e
 * sai pela altura, como `itemRemovivel`, mas quando o passo de dentro acaba de ser concluído ela espera um
 * instante antes de sair, com o visto e o risco à vista. Descartar ou filtrar continua saindo na hora.
 *
 * Só a saída espera: a gravação já aconteceu no clique. Com o movimento desligado, a espera também some.
 */
export function LinhaDePasso({
  como = "div", className, children, ...resto
}: {
  como?: "div" | "li"; className?: string; children: ReactNode;
} & { [atributo: `data-${string}`]: string | boolean | undefined }) {
  const [concluiu, setConcluiu] = useState(false);
  const avisar = useCallback(() => setConcluiu(true), []);
  useEffect(() => {
    if (!concluiu) return;
    // o passo continuou na lista (a gravação falhou): a espera deixa de valer para a próxima saída
    const t = setTimeout(() => setConcluiu(false), VALIDADE_DO_CLIQUE);
    return () => clearTimeout(t);
  }, [concluiu]);
  const Linha = como === "li" ? motion.li : motion.div;
  return (
    <AoConcluirPasso.Provider value={avisar}>
      <Linha
        {...resto}
        data-concluiu={concluiu || undefined}
        initial={{ opacity: 0, height: 0 }}
        animate={{ opacity: 1, height: "auto" }}
        exit={{ opacity: 0, height: 0, transition: { ...suave, delay: concluiu ? ESPERA_DO_CONCLUIDO : 0 } }}
        transition={suave}
        className={cn("overflow-hidden", className)}
      >
        {children}
      </Linha>
    </AoConcluirPasso.Provider>
  );
}

// =====================================================================
// Formulários
// =====================================================================

/** Rótulo + controle + dica. Não usa <label> por fora para não disparar cliques nos seletores próprios. */
export function Campo({
  rotulo, children, dica, className, lado,
}: {
  rotulo: ReactNode; children: ReactNode; dica?: ReactNode; className?: string;
  /** Algo à direita do rótulo (contador, link). */
  lado?: ReactNode;
}) {
  return (
    <div data-slot="campo" className={cn("flex min-w-0 flex-1 flex-col gap-1.5", className)}>
      <div className="flex items-center justify-between gap-2">
        <Label>{rotulo}</Label>
        {lado}
      </div>
      {children}
      {dica && <span className="text-xs leading-snug text-muted-foreground">{dica}</span>}
    </div>
  );
}

/** Campos lado a lado que quebram linha quando falta espaço. */
export function LinhaCampos({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex flex-wrap gap-3 [&>[data-slot=campo]]:min-w-40", className)}>{children}</div>;
}

/** Etiquetas editáveis (tags, participantes). Mesmo contrato do antigo ChipsInput. */
export function ChipsInput({
  valor, mudar, sugestoes, placeholder,
}: {
  valor: string[]; mudar: (v: string[]) => void; sugestoes?: string[]; placeholder?: string;
}) {
  return <CampoChips valor={valor} aoMudar={mudar} sugestoes={sugestoes} placeholder={placeholder} />;
}

/**
 * Janela modal padrão do app. Esc e clique fora fecham.
 * `largo`: true = formulários de duas colunas (~960px), "xl" = editores grandes (~1180px).
 */
export function Modal({
  titulo, descricao, aberto, fechar, children, largo, rodape, className,
}: {
  titulo: string; descricao?: ReactNode; aberto: boolean; fechar: () => void; children: ReactNode;
  largo?: boolean | "xl"; rodape?: ReactNode; className?: string;
}) {
  return (
    <Dialog open={aberto} onOpenChange={(a) => !a && fechar()}>
      <DialogContent
        className={cn(largo === "xl" ? "max-w-[1180px]" : largo ? "max-w-[960px]" : "max-w-lg", className)}
        onOpenAutoFocus={(e) => {
          // Com campos: o Radix foca o primeiro (ou o que tiver autoFocus). Sem campos: foca a janela,
          // para o anel de foco não cair no botão de fechar.
          // Campo marcado com data-foco-inicial ganha o foco mesmo que não seja o primeiro (o título do registro
          // vem depois do tipo).
          const el = e.currentTarget as HTMLElement;
          const marcado = el.querySelector<HTMLElement>("[data-foco-inicial]");
          if (marcado) {
            e.preventDefault();
            // um contêiner marcado (janela que abre para ler, 3.34) não pode rolar o conteúdo ao ganhar o foco
            marcado.focus({ preventScroll: marcado.tabIndex < 0 });
          } else if (!el.querySelector("input, textarea, [data-slot=seletor-data], [role=combobox]")) {
            e.preventDefault();
            el.focus();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          {descricao ? <DialogDescription>{descricao}</DialogDescription> : <DialogDescription className="sr-only">{titulo}</DialogDescription>}
        </DialogHeader>
        <DialogBody>{children}</DialogBody>
        {rodape && <DialogFooter>{rodape}</DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}

// =====================================================================
// Utilidades
// =====================================================================

export async function copiarTexto(texto: string) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = texto;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

/** Marca no texto a busca inteira ou, se ela não aparecer junta, cada palavra dela (todas as ocorrências). */
export function Destaque({ texto, termo }: { texto: string; termo: string }) {
  if (!termo.trim()) return <>{texto}</>;
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const base = norm(texto);
  const frase = norm(termo.trim());
  const alvos = base.includes(frase) ? [frase] : frase.split(/\s+/).filter((w) => w.length >= 2);
  const faixas: [number, number][] = [];
  for (const w of alvos) for (let i = base.indexOf(w); i >= 0; i = base.indexOf(w, i + w.length)) faixas.push([i, i + w.length]);
  if (!faixas.length) return <>{texto}</>;
  faixas.sort((a, b) => a[0] - b[0]);
  const juntas: [number, number][] = [];
  for (const f of faixas) {
    const ult = juntas[juntas.length - 1];
    if (ult && f[0] <= ult[1]) ult[1] = Math.max(ult[1], f[1]);
    else juntas.push([f[0], f[1]]);
  }
  const partes: ReactNode[] = [];
  let pos = 0;
  juntas.forEach(([a, b], i) => {
    if (a > pos) partes.push(texto.slice(pos, a));
    partes.push(<mark key={i}>{texto.slice(a, b)}</mark>);
    pos = b;
  });
  if (pos < texto.length) partes.push(texto.slice(pos));
  return <>{partes}</>;
}

export function formatarTamanho(b?: number) {
  if (!b && b !== 0) return "";
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

/** Selo de "feito" com animação, para comemorar sem exagero. */
export function SeloFeito({ className }: { className?: string }) {
  return (
    <motion.span
      initial={{ scale: 0, rotate: -30 }}
      animate={{ scale: 1, rotate: 0 }}
      transition={{ type: "spring", stiffness: 500, damping: 22 }}
      className={cn("inline-flex size-5 items-center justify-center rounded-full bg-sucesso text-background", className)}
    >
      <Check className="size-3" strokeWidth={3} />
    </motion.span>
  );
}
