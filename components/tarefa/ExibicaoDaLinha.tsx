"use client";

// Como mostrar a linha do tempo (3.31): o botão da barra da linha do tempo e o balão com os três jeitos (completos,
// prévia, compactos), a altura da prévia, o mais recente aberto e "Abrir todos" / "Recolher todos".
// As contas estão em lib/linha-do-tempo.ts; quem guarda o que está aberto é a página da tarefa.

import { type KeyboardEvent, useRef } from "react";
import { FoldVertical, Rows2, Rows3, Rows4, UnfoldVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampoSwitch, Segmentado } from "@/components/ui/controles";
import { Separator } from "@/components/ui/diversos";
import { Dica, Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ALTURAS_DA_PREVIA, type AlturaDaPrevia, type ExibicaoDaLinha, MODOS_DA_LINHA, type ModoDaLinha } from "@/lib/linha-do-tempo";
import { cn } from "@/lib/utils";

const ICONE_DO_MODO = { completos: Rows2, previa: Rows3, compactos: Rows4 } as const;

/** O desenho de cada jeito: cards altos, cards cortados com o fim esmaecido, ou linhas finas. */
function Miniatura({ modo }: { modo: ModoDaLinha }) {
  const card = "rounded-[3px] border border-current/25 bg-current/[0.07]";
  const texto = "h-[3px] rounded-full bg-current/30";
  return (
    <span aria-hidden className="flex h-12 w-16 flex-col gap-1 overflow-hidden">
      {modo === "completos" && [0, 1].map((i) => (
        <span key={i} className={cn(card, "flex shrink-0 flex-col gap-[3px] p-1", i === 0 ? "h-8" : "h-6")}>
          <span className={cn(texto, "w-3/5 bg-current/45")} />
          <span className={texto} />
          <span className={cn(texto, "w-4/5")} />
          {i === 0 && <span className={cn(texto, "w-2/3")} />}
        </span>
      ))}
      {modo === "previa" && [0, 1, 2].map((i) => (
        <span key={i} className={cn(card, "flex h-[0.85rem] shrink-0 flex-col gap-[2px] p-[3px] [mask-image:linear-gradient(to_bottom,#000_55%,transparent)]")}>
          <span className={cn(texto, "h-[2px] w-1/2 bg-current/45")} />
          <span className={cn(texto, "h-[2px]")} />
        </span>
      ))}
      {modo === "compactos" && [0, 1, 2, 3, 4].map((i) => (
        <span key={i} className={cn(card, "flex h-[0.45rem] shrink-0 items-center gap-1 px-[3px]")}>
          <span className={cn(texto, "h-[2px] w-1/3 bg-current/45")} />
          <span className="ml-auto flex gap-[2px]">
            <span className="size-[3px] rounded-full bg-current/40" />
            <span className="size-[3px] rounded-full bg-current/40" />
          </span>
        </span>
      ))}
    </span>
  );
}

export function ExibicaoDaLinhaDoTempo({
  exibicao, aoMudar, abertos, recolhidos, aoAbrirTodos, aoRecolherTodos,
}: {
  exibicao: ExibicaoDaLinha;
  aoMudar: (e: ExibicaoDaLinha) => void;
  /** Quantos cards estão abertos e quantos recolhidos agora (os botões de todos se apagam quando não há o que fazer). */
  abertos: number;
  recolhidos: number;
  aoAbrirTodos: () => void;
  aoRecolherTodos: () => void;
}) {
  const modo = MODOS_DA_LINHA.find((m) => m.id === exibicao.modo) ?? MODOS_DA_LINHA[0];
  const Icone = ICONE_DO_MODO[modo.id];
  const fora = modo.id !== "completos";
  const botoes = useRef<(HTMLButtonElement | null)[]>([]);

  // setas andam pelos três jeitos, como num grupo de opções
  const aoTeclar = (e: KeyboardEvent, i: number) => {
    const passo = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!passo) return;
    e.preventDefault();
    const j = (i + passo + MODOS_DA_LINHA.length) % MODOS_DA_LINHA.length;
    aoMudar({ ...exibicao, modo: MODOS_DA_LINHA[j].id });
    botoes.current[j]?.focus();
  };

  return (
    <Popover>
      <Dica texto={`Como mostrar os registros (agora: ${modo.nome.toLowerCase()})`}>
        <PopoverTrigger asChild>
          <Button variant={fora ? "secondary" : "ghost"} size="icon-sm" data-slot="timeline-exibicao" data-modo={modo.id}
            aria-label={`Como mostrar os registros: ${modo.nome}`} className={cn(fora && "text-primary")}>
            <Icone />
          </Button>
        </PopoverTrigger>
      </Dica>
      <PopoverContent align="start" className="w-[19.5rem] p-3.5" data-slot="timeline-exibicao-painel">
        <p className="text-[13px] font-semibold tracking-tight">Como mostrar os registros</p>
        <p className="mt-0.5 text-xs text-muted-foreground">Vale para a linha do tempo de todas as tarefas.</p>

        <div role="radiogroup" aria-label="Jeito de mostrar os registros" className="mt-3 grid grid-cols-3 gap-2">
          {MODOS_DA_LINHA.map((m, i) => {
            const ativo = m.id === modo.id;
            return (
              <button key={m.id} type="button" role="radio" aria-checked={ativo} tabIndex={ativo ? 0 : -1}
                ref={(el) => { botoes.current[i] = el; }}
                data-slot="modo-da-linha" data-modo={m.id} data-ativo={ativo || undefined}
                onClick={() => aoMudar({ ...exibicao, modo: m.id })} onKeyDown={(e) => aoTeclar(e, i)}
                className={cn(
                  "flex flex-col items-center gap-1.5 rounded-lg border px-1 pt-2 pb-1.5 text-muted-foreground outline-none transition-[color,background-color,border-color,box-shadow] duration-150 sem-selecao",
                  "hover:border-ring/40 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/35",
                  ativo && "border-primary/60 bg-primary/[0.07] text-primary-texto ring-2 ring-primary/15 hover:border-primary/60 hover:text-primary-texto",
                )}>
                <Miniatura modo={m.id} />
                <span className={cn("text-xs font-medium", ativo ? "text-foreground" : "")}>{m.nome}</span>
              </button>
            );
          })}
        </div>
        <p aria-live="polite" className="mt-2 min-h-8 text-xs leading-snug text-muted-foreground">{modo.dica}.</p>

        {modo.id === "previa" && (
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-xs font-medium sem-selecao">Altura da prévia</span>
            <Segmentado<AlturaDaPrevia> tamanho="sm" aria-label="Altura da prévia" valor={exibicao.altura}
              aoMudar={(altura) => aoMudar({ ...exibicao, altura })}
              opcoes={(Object.keys(ALTURAS_DA_PREVIA) as AlturaDaPrevia[]).map((a) => ({
                valor: a, rotulo: ALTURAS_DA_PREVIA[a].nome, dica: `Cerca de ${ALTURAS_DA_PREVIA[a].linhas} linhas de texto`,
              }))} />
          </div>
        )}
        {fora && (
          <CampoSwitch marcado={exibicao.recenteAberto} aoMudar={(recenteAberto) => aoMudar({ ...exibicao, recenteAberto })} className="mt-2.5 text-xs">
            Deixar o registro mais recente aberto
          </CampoSwitch>
        )}

        <Separator className="my-3" />
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" size="sm" data-slot="abrir-todos" disabled={!recolhidos} onClick={aoAbrirTodos}>
            <UnfoldVertical /> Abrir todos
          </Button>
          <Button variant="outline" size="sm" data-slot="recolher-todos" disabled={!abertos} onClick={aoRecolherTodos}>
            <FoldVertical /> Recolher todos
          </Button>
        </div>
        <p className="mt-2 text-xs leading-snug text-muted-foreground">
          Cada registro também abre e recolhe pela seta dele. Isso vale até você sair da tarefa.
        </p>
      </PopoverContent>
    </Popover>
  );
}
