"use client";

// Linha do tempo da tarefa: uma linha vertical contínua com um nó por registro.
// Registros comuns viram cards; marcos (tarefa criada, mudança de status) ficam numa linha só,
// e o marco de "concluída" é o card verde que fecha a linha, como no esboço do dono.
//
// Desde a 3.31 o card recolhe (lib/linha-do-tempo.ts tem as contas): inteiro, em prévia (cortado numa altura, com
// "Mostrar tudo") ou numa linha só, com ícones do que tem dentro. O jeito de mostrar é uma preferência; abrir ou
// recolher um card vale enquanto a tarefa está na tela. O que está recolhido continua no documento com
// hidden="until-found": o Ctrl F do navegador acha o texto e o card abre sozinho.

import Link from "next/link";
import { ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRightLeft, BookMarked, Bot, Check, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, CodeXml, Ellipsis, ExternalLink, Gavel,
  ImageIcon, Link2, ListChecks, type LucideIcon, MessagesSquare, NotebookPen, OctagonAlert, Paperclip, PenTool, Pencil, Plus, Sparkles, Table2, Timer, Trash2, Workflow,
} from "lucide-react";
import { pedirMoverRegistro } from "@/components/MoverEJuntar";
import { useNexo } from "@/components/Provider";
import { AvatarPessoa, ChipPessoa, IconeTipo, STATUS_VISUAL, StatusBadge, TipoBadge } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/diversos";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { Dica } from "@/components/ui/popover";
import { comReferencia } from "@/lib/acoes";
import { itemLista, lista, suave } from "@/lib/animacoes";
import { dataLocal, dataRelativa } from "@/lib/lembretes";
import {
  ALTURAS_DA_PREVIA, type ChaveDoIndicador, EXIBICAO_PADRAO, type ExibicaoDaLinha, FOLGA_DA_PREVIA, type FormaDoRegistro, type ModoDaLinha,
  descricaoDoConteudo, estaAberto, formaDoRegistro, indicadoresDoRegistro, maisRecenteRecolhivel, trechoDoRegistro,
} from "@/lib/linha-do-tempo";
import { Registro, STATUS, Status, TIPOS_REGISTRO, Tarefa, TipoRegistro, diasAte, dataCurta, hojeISO, nomeStatus, tipoInfo } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { PassoDaTarefa, PassosDescartadosDoRegistro } from "./Passos";
import { PassosJuntadosDoRegistro } from "./PassosRepetidos";
import { TextoRico } from "./Texto";

const ehStatus = (s: unknown): s is Status => STATUS.some((x) => x.id === s);
const nomeDe = (s: unknown) => (ehStatus(s) ? nomeStatus(s) : "");

/** O marco de conclusão: é ele que vira o card verde do fim da linha. */
export const ehConclusao = (r: Registro) => r.tipo === "marco" && r.alteracoes?.status?.para === "concluida";

// ---------- peças ----------

function Rotulo({ icone, children, className }: { icone?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase sem-selecao [&_svg]:size-3.5", className)}>
      {icone}
      {children}
    </div>
  );
}

/**
 * Ações de um registro. O "..." fica sempre à vista (e no Tab) e leva a todas as ações;
 * o lápis de editar, o atalho mais usado, aparece ao passar o mouse ou quando o foco do teclado entra no card.
 * `discreto` (marcos de uma linha): o "..." também só aparece no hover ou no foco, para a linha do tempo não encher de botões.
 */
function AcoesRegistro({
  aoEditar, aoRemover, aoMover, referencia, aoAlternarReferencia, discreto, alternar, className,
}: {
  aoEditar: () => void; aoRemover: () => void; aoMover?: () => void;
  referencia?: boolean; aoAlternarReferencia?: () => void; discreto?: boolean;
  /** O botão de abrir e recolher o card (3.31), sempre o último, para as setas ficarem alinhadas na linha do tempo. */
  alternar?: ReactNode; className?: string;
}) {
  return (
    <div data-slot="registro-acoes" className={cn("flex shrink-0 items-center gap-0.5", className)}>
      <Dica texto="Editar registro">
        <Button variant="ghost" size="icon-sm" aria-label="Editar registro" onClick={aoEditar} className={APARECE}><Pencil /></Button>
      </Dica>
      <DropdownMenu>
        <Dica texto="Ações do registro">
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" data-slot="registro-menu" aria-label="Ações do registro"
              className={cn("aria-expanded:bg-accent aria-expanded:text-foreground aria-expanded:opacity-100", discreto && APARECE)}>
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
        </Dica>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem onSelect={aoEditar}><Pencil /> Editar registro</DropdownMenuItem>
          {aoAlternarReferencia && (
            <DropdownMenuItem onSelect={aoAlternarReferencia}>
              <BookMarked /> {referencia ? "Tirar da referência da categoria" : "Guardar como referência da categoria"}
            </DropdownMenuItem>
          )}
          {aoMover && <DropdownMenuItem onSelect={aoMover}><ArrowRightLeft /> Mover para outra tarefa</DropdownMenuItem>}
          <DropdownMenuSeparator />
          <DropdownMenuItem perigo onSelect={aoRemover}><Trash2 /> Remover da linha do tempo</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {alternar}
    </div>
  );
}

const APARECE = "opacity-0 transition-opacity duration-150 group-focus-within/reg:opacity-100 group-hover/reg:opacity-100 focus-visible:opacity-100";

const ICONE_DO_INDICADOR: Record<ChaveDoIndicador, LucideIcon> = {
  impedimentos: OctagonAlert, passos: ListChecks, decisoes: Gavel, imagens: ImageIcon, arquivos: Paperclip, diagramas: Workflow,
  tabelas: Table2, codigos: CodeXml, links: ExternalLink, citacoes: Link2, resumoIA: Sparkles, mudou: ArrowRightLeft, foco: Timer,
  folha: NotebookPen, referencia: BookMarked,
};

const TOM_DO_INDICADOR = { neutro: "text-muted-foreground", alerta: "text-alerta", sucesso: "text-sucesso" } as const;

/**
 * O que um registro recolhido tem dentro, em ícones (3.31). Cada ícone tem a dica com o que é; o leitor de tela lê a
 * frase inteira (descricaoDoConteudo), não os ícones. A referência não entra: o selo já está no cabeçalho.
 */
function Indicadores({ r }: { r: Registro }) {
  const itens = indicadoresDoRegistro(r).filter((i) => i.chave !== "referencia");
  if (!itens.length) return null;
  return (
    <span data-slot="registro-indicadores" className="flex shrink-0 items-center">
      {itens.map((i) => {
        const Icone = i.chave === "imagens" && /desenho/.test(i.texto) ? PenTool : ICONE_DO_INDICADOR[i.chave];
        return (
          <Dica key={i.chave} texto={i.texto}>
            <span aria-hidden data-indicador={i.chave}
              className={cn("inline-flex h-6 items-center gap-0.5 rounded-md px-1 text-xs font-medium tabular-nums sem-selecao [&_svg]:size-3.5", TOM_DO_INDICADOR[i.tom])}>
              <Icone />{i.numero && <span>{i.numero}</span>}
            </span>
          </Dica>
        );
      })}
    </span>
  );
}

/** Quem estava, em rostinhos (até três e o "+N"), na linha de um registro recolhido. */
function Rostos({ nomes }: { nomes: string[] }) {
  if (!nomes.length) return null;
  const vistos = nomes.slice(0, 3);
  return (
    <Dica texto={nomes.join(", ")}>
      <span aria-hidden data-slot="registro-rostos" className="flex shrink-0 items-center -space-x-1.5 px-0.5">
        {vistos.map((n) => <AvatarPessoa key={n} nome={n} tamanho="sm" className="ring-2 ring-card" />)}
        {nomes.length > 3 && (
          <span className="inline-flex size-5 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground tabular-nums ring-2 ring-card">
            +{nomes.length - 3}
          </span>
        )}
      </span>
    </Dica>
  );
}

/** Linha "de → para" das alterações que o registro fez na tarefa. */
function Alteracoes({ r }: { r: Registro }) {
  const a = r.alteracoes;
  if (!a || (!a.status && !a.prioridade && !a.prazo)) return null;
  const seta = <span aria-hidden className="text-muted-foreground">→</span>;
  return (
    <div data-slot="registro-alteracoes" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t px-4 pt-2.5 text-xs text-muted-foreground">
      <span className="text-[11px] font-semibold tracking-wide uppercase sem-selecao">Mudou na tarefa</span>
      {a.status && (
        <span className="inline-flex items-center gap-1.5">
          Status: {ehStatus(a.status.de) ? <StatusBadge status={a.status.de} /> : "sem"} {seta}{" "}
          {ehStatus(a.status.para) ? <StatusBadge status={a.status.para} /> : String(a.status.para)}
        </span>
      )}
      {a.prioridade && (
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          Prioridade: {a.prioridade.de} {seta} <strong className="font-semibold text-foreground">{a.prioridade.para}</strong>
        </span>
      )}
      {a.prazo && (
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          Prazo: {dataCurta(a.prazo.de) || "sem"} {seta} <strong className="font-semibold text-foreground">{dataCurta(a.prazo.para) || "sem"}</strong>
        </span>
      )}
    </div>
  );
}

function CardRegistro({
  tarefa, r, destacado, aoEditar, aoRemover, forma, modo, alturaPx, aoAlternar,
}: {
  tarefa: Tarefa; r: Registro; destacado: boolean; aoEditar: () => void; aoRemover: () => void;
  forma: FormaDoRegistro; modo: ModoDaLinha;
  /** Até onde vai a prévia (e acima do que um card conta como grande). */
  alturaPx: number;
  aoAlternar: (aberto: boolean) => void;
}) {
  const { atualizarTarefa, toast } = useNexo();
  const [aberto, setAberto] = useState(false);
  const temDetalhe = !!((r.resumoIA && r.anotacoes) || r.respostaIABruta);
  const alternarReferencia = async () => {
    const ligar = !r.referencia;
    if (await atualizarTarefa(tarefa.id, (t) => comReferencia(t, r.id, ligar)))
      toast(ligar ? "Guardado como referência da categoria. Aparece na página dela." : "Saiu da referência da categoria.", "info");
  };
  const feitos = r.proximosPassos.filter((p) => p.feito).length;

  // ---- recolher (3.31) ----
  const artigo = useRef<HTMLElement>(null);
  const corpo = useRef<HTMLDivElement>(null);
  const medida = useRef<HTMLDivElement>(null);
  const [altura, setAltura] = useState(0);
  // a altura de verdade do conteúdo, medida sem o corte (o corte é do pai)
  useLayoutEffect(() => {
    const el = medida.current;
    if (!el) return;
    const medir = () => { const h = el.offsetHeight; if (h > 0) setAltura(h); };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const grande = altura > alturaPx + FOLGA_DA_PREVIA;
  const linha = forma === "linha";
  const cortado = forma === "previa" && grande;
  const alvo = linha ? 0 : cortado ? alturaPx : "auto";

  // só anima quando a forma muda (um clique); medida nova ou janela que muda de largura não animam
  const formaVista = useRef(forma);
  const animar = formaVista.current !== forma;
  useEffect(() => { formaVista.current = forma; });

  // recolhido numa linha: depois de a animação fechar, o corpo vira hidden="until-found" (o React só sabe pôr o
  // hidden comum, então vai à mão). O Ctrl F do navegador ainda acha o texto e avisa com "beforematch": o card abre.
  const [assentada, setAssentada] = useState(forma);
  const escondido = linha && assentada === "linha";
  useLayoutEffect(() => {
    const el = corpo.current;
    if (!el) return;
    if (escondido) el.setAttribute("hidden", "until-found");
    else el.removeAttribute("hidden");
  }, [escondido]);
  const alternarRef = useRef(aoAlternar);
  useEffect(() => { alternarRef.current = aoAlternar; });
  useEffect(() => {
    const el = corpo.current;
    if (!el) return;
    const achou = () => alternarRef.current(true);
    el.addEventListener("beforematch", achou);
    return () => el.removeEventListener("beforematch", achou);
  }, []);

  // recolher pelo botão de baixo: depois de encolher, o começo do card volta para a vista
  const rolarDepois = useRef(false);
  const recolherDeBaixo = () => { rolarDepois.current = true; aoAlternar(false); };
  const aoTerminar = () => {
    setAssentada(forma);
    if (rolarDepois.current) {
      rolarDepois.current = false;
      artigo.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  };

  // Na prévia, um card que cabe inteiro não tem o que abrir. Nos outros jeitos, sempre dá para abrir e recolher.
  const podeAlternar = modo === "previa" ? grande : true;
  const inteiro = forma === "inteiro";
  const rotuloAlternar = inteiro ? (modo === "previa" ? "Mostrar menos" : "Recolher registro") : forma === "previa" ? "Mostrar tudo" : "Abrir registro";
  const idCorpo = `corpo-${r.id}`;
  const botaoAlternar = podeAlternar && (
    <Dica texto={rotuloAlternar}>
      <Button variant="ghost" size="icon-sm" data-slot="registro-alternar" aria-label={rotuloAlternar} aria-expanded={inteiro} aria-controls={idCorpo}
        onClick={() => aoAlternar(!inteiro)} className={cn(inteiro && modo === "completos" && APARECE)}>
        <ChevronDown className={cn("transition-transform duration-200", inteiro && "rotate-180")} />
      </Button>
    </Dica>
  );
  const trecho = linha ? trechoDoRegistro(r) : "";
  const descricao = inteiro ? "" : descricaoDoConteudo(r);

  return (
    <article
      ref={artigo}
      id={`reg-${r.id}`}
      data-slot="registro"
      data-tipo={r.tipo}
      data-forma={forma}
      data-cortado={cortado || undefined}
      data-destacado={destacado || undefined}
      className={cn(
        "group/reg @container/reg scroll-mt-16 rounded-xl border bg-card elevado transition-[border-color,box-shadow,background-color] duration-200 hover:border-ring/30 hover:elevado-alto",
        r.tipo === "impedimento" && "border-alerta/35 hover:border-alerta/50",
        linha && "hover:bg-accent/30",
        destacado && "border-primary/60 ring-[3px] ring-primary/20",
      )}
    >
      <header
        className={cn("flex gap-2 px-4", linha ? "cursor-pointer items-center py-2" : "items-start pt-3")}
        onClick={(e) => {
          // a linha inteira abre o card; os botões e links dela fazem o que é deles
          if (!linha || (e.target as HTMLElement).closest("button, a, input, [role=menuitem]")) return;
          aoAlternar(true);
        }}
      >
        <div className={cn("flex min-w-0 flex-1 items-center gap-x-2", linha ? "flex-nowrap" : "flex-wrap gap-y-1")}>
          <TipoBadge tipo={r.tipo} />
          {r.referencia && (
            <span data-slot="selo-referencia" className="inline-flex h-5 shrink-0 items-center gap-1 rounded-md bg-primary/12 px-1.5 text-xs font-medium text-primary dark:bg-primary/22 dark:text-foreground">
              <BookMarked className="size-3" /> Referência
            </span>
          )}
          {r.titulo && (
            <h3 className={cn("min-w-0 text-sm leading-snug font-semibold tracking-tight", linha ? "max-w-[70%] truncate" : "[overflow-wrap:anywhere]")}>
              {r.titulo}
            </h3>
          )}
          {linha && trecho && (
            <p data-slot="registro-trecho" className="hidden min-w-0 flex-1 truncate text-[13px] text-muted-foreground @[32rem]/reg:block">{trecho}</p>
          )}
          {descricao && <span className="sr-only">{descricao}</span>}
        </div>
        {(linha || cortado) && <Indicadores r={r} />}
        {linha && <Rostos nomes={r.participantes.filter((p) => p.trim())} />}
        <AcoesRegistro aoEditar={aoEditar} aoRemover={aoRemover} aoMover={() => pedirMoverRegistro(tarefa.id, r.id)}
          referencia={r.referencia} aoAlternarReferencia={alternarReferencia} alternar={botaoAlternar}
          className={cn("-mr-2", !linha && "-mt-1")} />
      </header>

      <div className="relative">
        <motion.div
          ref={corpo}
          id={idCorpo}
          data-slot="registro-corpo"
          initial={false}
          animate={{ height: alvo }}
          transition={animar ? suave : { duration: 0 }}
          onAnimationComplete={aoTerminar}
          // Tab que entra no pedaço cortado da prévia abre o card (o foco não fica escondido); clique não abre
          onFocus={(e) => { if (cortado && e.target !== e.currentTarget && e.target.matches(":focus-visible")) aoAlternar(true); }}
          className="overflow-hidden"
          style={cortado ? { maskImage: MASCARA, WebkitMaskImage: MASCARA } : undefined}
        >
          <div ref={medida} className="pb-3.5">
            {r.participantes.length > 0 && (
              <div data-slot="registro-pessoas" className="mt-2 flex flex-wrap gap-1.5 px-4">
                {r.participantes.map((p) => (
                  <ChipPessoa key={p} nome={p} href={`/pessoas?p=${encodeURIComponent(p)}`} />
                ))}
              </div>
            )}

            {r.resumoIA ? (
              <TextoRico texto={r.resumoIA} className="mt-2.5 px-4 text-sm" />
            ) : r.anotacoes ? (
              <TextoRico texto={r.anotacoes} className="mt-2.5 px-4 text-sm" />
            ) : null}

            {r.decisoes && (
              <div data-slot="registro-decisoes" className="mt-3.5 px-4">
                <Rotulo icone={<Gavel className="text-sucesso" />}>Decisões</Rotulo>
                <TextoRico texto={r.decisoes} className="text-[13px]" />
              </div>
            )}

            {r.proximosPassos.length > 0 && (
              <div data-slot="registro-passos" className="mt-3.5 px-4">
                <Rotulo icone={<ListChecks className="text-primary" />}>
                  Próximos passos
                  <span className="ml-auto font-medium tracking-normal normal-case tabular-nums">
                    {feitos === r.proximosPassos.length ? "todos feitos" : `${feitos} de ${r.proximosPassos.length} feitos`}
                  </span>
                </Rotulo>
                <div className="flex flex-col">
                  {r.proximosPassos.map((p) => (
                    <PassoDaTarefa key={p.id} tarefaId={tarefa.id} registro={r} passo={p} />
                  ))}
                </div>
              </div>
            )}

            <PassosJuntadosDoRegistro tarefa={tarefa} registro={r} />
            <PassosDescartadosDoRegistro tarefa={tarefa} registro={r} />

            {r.impedimentos && (
              <div data-slot="registro-impedimentos" className="mx-4 mt-3.5 rounded-lg border border-alerta/30 bg-alerta/[0.07] px-3 py-2.5 dark:bg-alerta/10">
                <Rotulo icone={<OctagonAlert />} className="text-alerta">Impedimentos</Rotulo>
                <TextoRico texto={r.impedimentos} className="text-[13px]" />
              </div>
            )}

            <Alteracoes r={r} />

            {r.notaId && (
              <div className="mt-2.5 px-4">
                <Link href={`/notas?n=${encodeURIComponent(r.notaId)}`} data-slot="registro-folha"
                  className="-ml-1.5 inline-flex h-6 items-center gap-1.5 rounded-md px-1.5 text-xs font-medium text-muted-foreground outline-none sem-selecao hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/35">
                  <NotebookPen className="size-3.5" /> Veio do bloco de notas: abrir a folha original
                </Link>
              </div>
            )}

            {r.conversaId && (
              <div className="mt-2.5 px-4">
                <Link href={`/perguntar?c=${encodeURIComponent(r.conversaId)}`} data-slot="registro-conversa"
                  className="-ml-1.5 inline-flex h-6 items-center gap-1.5 rounded-md px-1.5 text-xs font-medium text-muted-foreground outline-none sem-selecao hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/35">
                  <MessagesSquare className="size-3.5" /> Veio de uma conversa com o Copilot: abrir a conversa
                </Link>
              </div>
            )}

            {r.viaAgente && (
              <div className="mt-2.5 px-4">
                <span data-slot="registro-agente" className="inline-flex h-6 items-center gap-1.5 text-xs font-medium text-muted-foreground sem-selecao">
                  <Bot className="size-3.5" /> Escrito por {r.viaAgente}, pela porta do agente
                </span>
              </div>
            )}

            {temDetalhe && (
              <Collapsible open={aberto} onOpenChange={setAberto} className="mt-2.5 px-4">
                <CollapsibleTrigger asChild>
                  <button type="button"
                    className="group/mais -ml-1.5 inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-muted-foreground outline-none sem-selecao hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/35">
                    <ChevronRight className="size-3.5 transition-transform duration-200 group-data-[state=open]/mais:rotate-90" />
                    {aberto ? "Esconder anotações originais" : "Ver anotações originais"}
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="flex flex-col gap-3 pt-2">
                    {r.resumoIA && r.anotacoes && (
                      <div>
                        <Rotulo>Anotações brutas</Rotulo>
                        <TextoRico texto={r.anotacoes} className="rounded-lg bg-muted/60 px-3 py-2.5 text-[13px] text-muted-foreground" />
                      </div>
                    )}
                    {r.respostaIABruta && (
                      <div>
                        <Rotulo>Resposta completa da IA</Rotulo>
                        <div className="max-h-80 overflow-y-auto rounded-lg bg-muted/60 px-3 py-2.5 text-[13px] leading-relaxed text-muted-foreground texto-pre">{r.respostaIABruta}</div>
                      </div>
                    )}
                  </div>
                </CollapsibleContent>
              </Collapsible>
            )}
          </div>
          {inteiro && grande && modo !== "completos" && (
            <div className="-mt-1.5 flex justify-center pb-2">
              <Button variant="ghost" size="sm" data-slot="registro-mostrar-menos" aria-controls={idCorpo} aria-expanded
                className="h-7 text-xs text-muted-foreground" onClick={recolherDeBaixo}>
                <ChevronsDownUp /> {modo === "previa" ? "Mostrar menos" : "Recolher"}
              </Button>
            </div>
          )}
        </motion.div>
        {cortado && (
          <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center">
            <Button variant="outline" size="sm" data-slot="registro-mostrar-tudo" aria-controls={idCorpo} aria-expanded={false}
              className="pointer-events-auto h-7 rounded-full bg-card px-3 text-xs shadow-sm dark:bg-card" onClick={() => aoAlternar(true)}>
              <ChevronsUpDown /> Mostrar tudo
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}

/** O fim da prévia some aos poucos, por baixo do "Mostrar tudo" (máscara: vale em qualquer fundo, até no destaque). */
const MASCARA = "linear-gradient(to bottom, #000 calc(100% - 5rem), transparent calc(100% - 0.75rem))";

/** Marco compacto: uma linha, com a troca de status quando houver. */
function LinhaMarco({ r, destacado, aoEditar, aoRemover }: { r: Registro; destacado: boolean; aoEditar: () => void; aoRemover: () => void }) {
  const de = nomeDe(r.alteracoes?.status?.de);
  const para = nomeDe(r.alteracoes?.status?.para);
  return (
    <div
      id={`reg-${r.id}`}
      data-slot="registro"
      data-tipo="marco"
      data-destacado={destacado || undefined}
      className={cn(
        "group/reg -mx-2 scroll-mt-16 rounded-lg px-2 transition-[background-color,box-shadow] duration-200 hover:bg-accent/50",
        destacado && "bg-primary/[0.07] ring-1 ring-primary/30",
      )}
    >
      <div className="flex min-h-7 items-center gap-x-2.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2.5">
          <span className="text-[13px] font-medium">{r.titulo || "Marco"}</span>
          {de && para && (
            <span data-slot="marco-troca" className="text-xs text-muted-foreground">{de} → {para}</span>
          )}
        </div>
        <AcoesRegistro aoEditar={aoEditar} aoRemover={aoRemover} discreto className="-mr-1" />
      </div>
      {r.anotacoes && <p className="line-clamp-2 pb-1.5 text-xs leading-relaxed text-muted-foreground texto-pre">{r.anotacoes}</p>}
    </div>
  );
}

/** O card verde "Concluída" que fecha a linha do tempo. */
function CardConclusao({
  tarefa, r, destacado, aoEditar, aoRemover,
}: {
  tarefa: Tarefa; r: Registro; destacado: boolean; aoEditar: () => void; aoRemover: () => void;
}) {
  const de = nomeDe(r.alteracoes?.status?.de);
  const dias = Math.max(0, -(diasAte(dataLocal(tarefa.criadaEm)) ?? 0) + (diasAte(r.data) ?? 0));
  return (
    <div
      id={`reg-${r.id}`}
      data-slot="registro"
      data-tipo="marco"
      data-fim="true"
      data-destacado={destacado || undefined}
      className={cn(
        "group/reg scroll-mt-16 rounded-xl border border-sucesso/35 bg-sucesso/[0.08] px-4 py-3 shadow-xs transition-shadow duration-200 dark:bg-sucesso/[0.1]",
        destacado && "ring-[3px] ring-sucesso/25",
      )}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm leading-snug font-semibold tracking-tight text-sucesso">Concluída</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {de && <span data-slot="marco-troca">{de} → Concluída</span>}
            {de && " · "}
            {dias === 0 ? "resolvida no mesmo dia em que foi criada" : dias === 1 ? "1 dia do início ao fim" : `${dias} dias do início ao fim`}
          </p>
        </div>
        <AcoesRegistro aoEditar={aoEditar} aoRemover={aoRemover} className="-mt-1 -mr-2" />
      </div>
      {r.anotacoes && <p className="mt-2 text-[13px] leading-relaxed texto-pre">{r.anotacoes}</p>}
    </div>
  );
}

// ---------- nós da linha ----------

function No({ r }: { r: Registro }) {
  if (ehConclusao(r)) {
    return (
      <motion.span
        initial={{ scale: 0.4 }}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 420, damping: 20 }}
        className="inline-flex size-7 items-center justify-center rounded-full bg-sucesso text-background shadow-sm ring-4 ring-sucesso/20"
      >
        <Check className="size-4" strokeWidth={3} />
      </motion.span>
    );
  }
  const para = r.tipo === "marco" ? r.alteracoes?.status?.para : null;
  if (ehStatus(para) && r.alteracoes?.status?.de) {
    const v = STATUS_VISUAL[para];
    return (
      <span className={cn("inline-flex size-7 items-center justify-center rounded-full", v.fundo, v.texto)}>
        <v.icone className="size-3.5" />
      </span>
    );
  }
  return <IconeTipo tipo={r.tipo} comFundo />;
}

/** Uma entrada da linha: data à esquerda, nó em cima da linha, conteúdo à direita. */
function Entrada({
  data, hora, repeteData, discreta, compacta, primeiro, ultimo, no, children, espaco = "pb-4",
}: {
  data?: string; hora?: string; repeteData?: boolean; discreta?: boolean;
  /** O card está numa linha só: a data relativa ("há 4 dias") sai, para a coluna da data não ficar mais alta que ele. */
  compacta?: boolean;
  primeiro: boolean; ultimo: boolean;
  no: ReactNode; children: ReactNode; espaco?: string;
}) {
  const hoje = data === hojeISO();
  return (
    <div className="grid grid-cols-[4.25rem_1.75rem_minmax(0,1fr)] gap-x-3">
      <div data-slot="registro-data" className="pt-1 text-right">
        {data && (
          <>
            <time dateTime={data}
              className={cn(
                "block text-[13px] leading-5 tabular-nums",
                discreta ? "font-medium text-muted-foreground" : "font-semibold",
                hoje && "text-primary",
                repeteData && "sr-only",
              )}>
              {dataCurta(data)}
            </time>
            {hora && <span className={cn("block text-xs leading-4 text-muted-foreground tabular-nums", repeteData && "pt-0.5")}>{hora}</span>}
            {!repeteData && !discreta && !compacta && <span className="block text-xs leading-4 text-muted-foreground">{dataRelativa(data)}</span>}
          </>
        )}
      </div>
      <div className="relative flex justify-center">
        {!(primeiro && ultimo) && (
          <span aria-hidden className={cn("absolute left-1/2 w-px -translate-x-1/2 bg-border", primeiro ? "top-3.5 bottom-0" : ultimo ? "top-0 h-3.5" : "inset-y-0")} />
        )}
        <span className="relative z-[1] flex size-7 items-center justify-center rounded-full bg-background">{no}</span>
      </div>
      <div className={cn("min-w-0", !ultimo && espaco)}>{children}</div>
    </div>
  );
}

/** Menu com os tipos de registro (usado no nó "registrar agora" e no botão de outros tipos). */
export function ItensNovoRegistro({ tipos, aoEscolher }: { tipos: TipoRegistro[]; aoEscolher: (t: TipoRegistro) => void }) {
  return (
    <>
      {tipos.map((t) => (
        <DropdownMenuItem key={t} onSelect={() => aoEscolher(t)}>
          <IconeTipo tipo={t} /> {tipoInfo(t).nome}
        </DropdownMenuItem>
      ))}
    </>
  );
}

const TIPOS_NOVOS = TIPOS_REGISTRO.map((t) => t.id).filter((t) => t !== "marco");
const SEM_ESCOLHAS: Record<string, boolean> = {};

// ---------- a linha ----------

export function Timeline({
  tarefa, registros, recentes, destaque, comNovo, aoRegistrar, aoEditar, aoRemover,
  exibicao = EXIBICAO_PADRAO, escolhas = SEM_ESCOLHAS, aoAlternar,
}: {
  tarefa: Tarefa;
  /** Já ordenados e filtrados. */
  registros: Registro[];
  recentes: boolean;
  /** Id do registro a destacar por um instante (recém-criado ou vindo da lista de pendências). */
  destaque: string | null;
  /** Mostra o nó "Registrar agora" na ponta mais recente da linha. */
  comNovo: boolean;
  aoRegistrar: (tipo: TipoRegistro) => void;
  aoEditar: (r: Registro) => void;
  aoRemover: (r: Registro) => void;
  /** Como mostrar os cards (3.31, preferência nexo:linhaDoTempo). */
  exibicao?: ExibicaoDaLinha;
  /** O que o usuário abriu ou recolheu nesta tarefa (id do registro: aberto?). */
  escolhas?: Record<string, boolean>;
  aoAlternar?: (registroId: string, aberto: boolean) => void;
}) {
  const total = registros.length + (comNovo ? 1 : 0);
  const recente = useMemo(() => maisRecenteRecolhivel(registros), [registros]);
  const alturaPx = ALTURAS_DA_PREVIA[exibicao.altura].px;
  const novo = comNovo && (
    <motion.div key="novo" variants={itemLista} data-slot="registrar-agora">
      <Entrada
        primeiro={recentes}
        ultimo={!recentes}
        no={
          <span className="inline-flex size-7 items-center justify-center rounded-full border border-dashed border-muted-foreground/45 text-muted-foreground">
            <Plus className="size-3.5" />
          </span>
        }
      >
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="-ml-2 h-7">Registrar o que aconteceu</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuLabel>Novo registro</DropdownMenuLabel>
            <ItensNovoRegistro tipos={TIPOS_NOVOS} aoEscolher={aoRegistrar} />
          </DropdownMenuContent>
        </DropdownMenu>
      </Entrada>
    </motion.div>
  );

  return (
    <motion.div data-slot="timeline" variants={lista} initial="escondido" animate="visivel">
      {recentes && novo}
      <AnimatePresence>
        {registros.map((r, i) => {
          const pos = i + (recentes && comNovo ? 1 : 0);
          const fim = ehConclusao(r);
          const marco = r.tipo === "marco";
          const props = { destacado: destaque === r.id, aoEditar: () => aoEditar(r), aoRemover: () => aoRemover(r) };
          const forma: FormaDoRegistro = marco ? "inteiro" : formaDoRegistro(estaAberto(r.id, exibicao, escolhas, recente), exibicao.modo);
          return (
            <motion.div
              key={r.id}
              variants={itemLista}
              exit={{ opacity: 0, height: 0, overflow: "hidden", transition: suave }}
            >
              <Entrada
                data={r.data}
                hora={r.hora}
                repeteData={i > 0 && registros[i - 1].data === r.data}
                discreta={marco && !fim}
                compacta={forma === "linha"}
                primeiro={pos === 0}
                ultimo={pos === total - 1}
                no={<No r={r} />}
                espaco={(marco && !fim) || forma === "linha" ? "pb-2.5" : "pb-4"}
              >
                {fim ? <CardConclusao tarefa={tarefa} r={r} {...props} /> : marco ? <LinhaMarco r={r} {...props} /> : (
                  <CardRegistro tarefa={tarefa} r={r} {...props} forma={forma} modo={exibicao.modo} alturaPx={alturaPx}
                    aoAlternar={(a) => aoAlternar?.(r.id, a)} />
                )}
              </Entrada>
            </motion.div>
          );
        })}
      </AnimatePresence>
      {!recentes && novo}
    </motion.div>
  );
}
