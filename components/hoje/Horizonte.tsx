"use client";

// Horizonte do dia (4.0): o topo da tela Hoje. O céu muda com a hora, o sol (ou a lua) anda sobre a hora de agora e
// a rotina do dia corre como um fio pela crista do morro da frente, que tem a cor da tela: por isso o cabeçalho
// termina sem linha nenhuma. As contas estão em lib/horizonte.ts; as cores, em app/globals.css ([data-ceu]).

import Link from "next/link";
import { type CSSProperties, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { VISUAL_DO_BLOCO } from "@/components/jornada/pecas";
import { useRotinaDeHoje } from "@/components/jornada/Ferramenta";
import { Dica } from "@/components/ui/popover";
import { curva, movimentoCompleto } from "@/lib/animacoes";
import { type Crista, alturaDaCrista, astroNoCeu, caminhoDaCrista, caminhoDoMorro, horasDaRegua, janelaDoDia, posicaoNoFio } from "@/lib/horizonte";
import { emHora, emMinutos } from "@/lib/jornada";
import { cn } from "@/lib/utils";
import { useCeu } from "./ceu";

/** Do fim do texto do cabeçalho até o fim do céu: o sol, a crista, os nomes dos blocos e as horas. */
export const FAIXA_DO_HORIZONTE = 116;
/** Da crista até o fim da faixa. */
const EMBAIXO_DA_CRISTA = 58;
/** Largura máxima do conteúdo da Pagina e a margem dela: o fio começa e acaba alinhado com o texto. */
const CONTEUDO = 1360;
const MARGEM = 24;

const COR_DO_BLOCO = { tarefa: "var(--primary)", atividade: "var(--info)", pausa: "color-mix(in oklch, var(--muted-foreground) 55%, var(--background))" } as const;

/** Estrelas em lugares fixos (parte da largura, altura em px, raio): sorteio a cada abertura faria o céu piscar. */
const ESTRELAS = Array.from({ length: 46 }, (_, i) => {
  const a = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  const b = Math.sin(i * 311.7 + 3.3) * 24634.6345;
  const c = Math.sin(i * 74.7 + 9.1) * 12414.123;
  const f = (n: number) => n - Math.floor(n);
  return { x: f(a), y: 8 + f(b) * 108, r: 0.5 + f(c) * 0.75, brilho: 0.35 + f(c * 3.1) * 0.6 };
});

export function Horizonte() {
  const { periodo } = useCeu();
  const { agora, blocos, conta, atual } = useRotinaDeHoje();
  const caixa = useRef<HTMLDivElement>(null);
  const [medida, setMedida] = useState<{ largura: number; altura: number } | null>(null);
  // Só na chegada, e só com o movimento completo: o sol nasce, os morros sobem e o fio se desenha uma vez.
  const [anima] = useState(movimentoCompleto);

  // O texto do cabeçalho pode quebrar em duas linhas numa janela estreita: a crista fica sempre embaixo dele.
  useLayoutEffect(() => {
    const el = caixa.current;
    const texto = el?.parentElement?.querySelector<HTMLElement>("[data-slot=cabecalho-texto]");
    if (!el || !texto) return;
    const medir = () => setMedida({ largura: el.clientWidth, altura: texto.offsetTop + texto.offsetHeight + FAIXA_DO_HORIZONTE });
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    obs.observe(texto);
    return () => obs.disconnect();
  }, []);

  const saida = conta.estado === "aberto" ? conta.saidaPrevista : null;
  const janela = useMemo(() => janelaDoDia(blocos, agora, [saida]), [blocos, agora, saida]);

  return (
    <div ref={caixa} data-slot="horizonte" data-ceu={periodo} className="absolute inset-x-0 top-0 isolate overflow-hidden" style={{ height: medida?.altura }}>
      {/* o céu troca de cor esmaecendo de um período para o outro */}
      <AnimatePresence initial={false}>
        <motion.div key={periodo} aria-hidden data-ceu={periodo} className="ceu absolute inset-0 -z-10" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.6 }} />
      </AnimatePresence>
      {medida && medida.largura > 0 && (
        <Cena {...medida} anima={anima} agora={agora} janela={janela} blocos={blocos} atualId={atual?.id} saida={saida} />
      )}
    </div>
  );
}

function Cena({
  largura, altura, anima, agora, janela, blocos, atualId, saida,
}: {
  largura: number; altura: number; anima: boolean; agora: number; janela: { inicio: number; fim: number };
  blocos: ReturnType<typeof useRotinaDeHoje>["blocos"]; atualId?: string; saida: number | null;
}) {
  const base = altura - EMBAIXO_DA_CRISTA;
  const frente: Crista = { base, ondas: [{ altura: 6, voltas: 0.85, fase: 0.08 }, { altura: 2, voltas: 2.3, fase: 0.35 }] };
  const meio: Crista = { base: base - 12, ondas: [{ altura: 7, voltas: 1.35, fase: 0.52 }, { altura: 3.5, voltas: 3.4, fase: 0.1 }] };
  const longe: Crista = { base: base - 21, ondas: [{ altura: 6, voltas: 1.9, fase: 0.86 }, { altura: 3, voltas: 4.6, fase: 0.4 }] };

  const margem = Math.max(MARGEM, (largura - CONTEUDO) / 2 + MARGEM);
  const util = largura - margem * 2;
  const x = (min: number) => margem + posicaoNoFio(min, janela) * util;
  const y = (px: number) => alturaDaCrista(frente, px, largura);

  const xAgora = x(agora);
  const { astro, altura: alto } = astroNoCeu(agora);
  // O astro anda numa faixa baixa, entre o texto e a crista mais alta: nunca passa por trás da saudação.
  const topoDosMorros = Math.min(alturaDaCrista(meio, xAgora, largura), alturaDaCrista(longe, xAgora, largura));
  const yAstro = topoDosMorros + 2 - alto * 13;
  const horas = horasDaRegua(janela, util);
  const comNomes = blocos.length > 0;
  const yHoras = base + (comNomes ? 36 : 18);
  const lados = `${xAgora}px ${yAstro}px`;
  /** A etiqueta das pontas não passa da margem do texto. */
  const dentro = (px: number, meia: number) => Math.min(largura - margem - meia, Math.max(margem + meia, px));
  const entra = (atraso: number, d = 0.7) => ({ duration: anima ? d : 0, delay: anima ? atraso : 0, ease: curva });

  return (
    <>
      <span aria-hidden className="ceu-brilho absolute inset-0" style={{ "--no-astro": lados } as CSSProperties} />
      <svg aria-hidden width={largura} height={altura} className="absolute inset-0">
        <g className="ceu-estrelas">
          {ESTRELAS.map((e, i) => <circle key={i} cx={e.x * largura} cy={e.y} r={e.r} opacity={e.brilho} fill="white" />)}
        </g>
        <motion.g initial={anima ? { y: 34, opacity: 0 } : false} animate={{ y: 0, opacity: 1 }} transition={entra(0.08, 1.1)}>
          {astro === "sol" ? (
            <circle cx={xAgora} cy={yAstro} r={13} className="ceu-astro" />
          ) : (
            <path transform={`translate(${xAgora} ${yAstro})`} d="M3.6 -9.4A10 10 0 1 0 9.4 4.6A8.2 8.2 0 0 1 3.6 -9.4Z" className="ceu-astro" />
          )}
        </motion.g>
        <motion.path d={caminhoDoMorro(longe, largura, altura)} className="morro-longe" initial={anima ? { y: 26 } : false} animate={{ y: 0 }} transition={entra(0, 0.9)} />
        <motion.path d={caminhoDoMorro(meio, largura, altura)} className="morro-meio" initial={anima ? { y: 20 } : false} animate={{ y: 0 }} transition={entra(0.05, 0.8)} />
        <motion.g initial={anima ? { y: 12 } : false} animate={{ y: 0 }} transition={entra(0.1, 0.7)}>
          <path d={caminhoDoMorro(frente, largura, altura)} className="fill-background" />
          {/* o fio: o dia inteiro, e por cima o que já passou */}
          <path d={caminhoDaCrista(frente, largura, margem, largura - margem)} fill="none" strokeLinecap="round" className="stroke-foreground/20" strokeWidth={2} />
          {xAgora - margem > 1 && (
            <motion.path d={caminhoDaCrista(frente, largura, margem, xAgora)} fill="none" strokeLinecap="round" className="stroke-primary" strokeWidth={2}
              initial={anima ? { pathLength: 0 } : false} animate={{ pathLength: 1 }} transition={entra(0.25, 0.9)} />
          )}
          {blocos.map((b, i) => {
            const de = x(emMinutos(b.inicio)) + 4;
            const ate = Math.max(de + 1, x(emMinutos(b.fim)) - 4);
            const passou = emMinutos(b.fim) <= agora;
            const d = caminhoDaCrista(frente, largura, de, ate);
            return (
              <motion.g key={b.id} initial={anima ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={entra(0.35 + i * 0.05, 0.4)}>
                <path d={d} fill="none" strokeLinecap="round" strokeWidth={11} className="stroke-background" />
                <path d={d} fill="none" strokeLinecap="round" strokeWidth={b.id === atualId ? 7 : 5} stroke={COR_DO_BLOCO[b.tipo]} opacity={passou ? 0.45 : 1} />
              </motion.g>
            );
          })}
          {saida != null && saida <= 1440 && (
            <circle cx={x(saida)} cy={y(x(saida))} r={4} strokeWidth={2} className="fill-background stroke-foreground/55" />
          )}
          {/* o nó de agora, embaixo do sol */}
          <motion.g initial={anima ? { scale: 0 } : false} animate={{ scale: 1 }} transition={anima ? { type: "spring", stiffness: 420, damping: 20, delay: 0.85 } : { duration: 0 }} style={{ transformBox: "fill-box", transformOrigin: "center" }}>
            <circle cx={xAgora} cy={y(xAgora)} r={7.5} className="fill-background" />
            <circle cx={xAgora} cy={y(xAgora)} r={5} className="fill-primary" />
          </motion.g>
        </motion.g>
      </svg>

      <motion.nav aria-label="Linha do dia" data-slot="linha-do-horizonte" initial={anima ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={entra(0.5, 0.5)}>
        {blocos.map((b) => {
          const de = x(emMinutos(b.inicio));
          const larg = Math.max(10, x(emMinutos(b.fim)) - de);
          const nome = b.titulo || VISUAL_DO_BLOCO[b.tipo].nome;
          const passou = emMinutos(b.fim) <= agora;
          return (
            <Dica key={b.id} texto={`${nome}, das ${b.inicio} às ${b.fim}${b.feito ? " (feito)" : b.naoDeu ? " (não deu)" : b.id === atualId ? " (agora)" : ""}`}>
              <Link href="/rotina" data-slot="bloco-do-horizonte" data-agora={b.id === atualId || undefined} aria-label={`${nome}, das ${b.inicio} às ${b.fim}`}
                style={{ left: de, width: larg, top: y(de + larg / 2) - 12, height: 40 }}
                className="absolute rounded-lg text-foreground transition-colors outline-none hover:bg-foreground/6 focus-visible:ring-[3px] focus-visible:ring-ring/40">
                {larg >= 52 && (
                  <span className={cn("absolute inset-x-1 bottom-0.5 truncate text-center text-xs", b.id === atualId ? "font-semibold" : "font-medium", passou && "text-muted-foreground")}>{nome}</span>
                )}
              </Link>
            </Dica>
          );
        })}
        <span aria-hidden className="sem-selecao">
          {horas.map((h) => {
            const px = x(h);
            // a hora de agora toma o lugar da que ficaria embaixo dela
            if (Math.abs(px - xAgora) < 40) return null;
            return <span key={h} className="absolute -translate-x-1/2 text-[11px] text-muted-foreground tabular-nums" style={{ left: dentro(px, 15), top: yHoras }}>{emHora(h % 1440)}</span>;
          })}
          <span data-slot="hora-do-horizonte" className="absolute text-xs font-semibold text-primary tabular-nums"
            style={{ left: dentro(xAgora, 17), top: yHoras - 1, transform: "translateX(-50%)" }}>{emHora(agora)}</span>
        </span>
      </motion.nav>
    </>
  );
}
