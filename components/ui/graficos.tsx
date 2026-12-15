"use client";

// Dados desenhados (3.40): as formas com que o app mostra um número. Tudo em SVG e CSS próprios, só com
// tokens de cor, sem biblioteca de gráfico. Aqui não há regra de negócio: quem usa traz a conta pronta.
//
//   Anel          progresso de 0 a 1 num círculo; com `partes`, um arco por unidade (a meta de 3 são 3 arcos)
//   AnelMini      o mesmo, do tamanho de um ícone, para pôr ao lado de um texto
//   Unidades      "5 de 7" como sete traços, cinco cheios; acima de `maximo`, vira barra contínua
//   BarraEmPartes um total dividido em fatias (as abertas de uma categoria, por status)
//
// Ao entrar na tela, o anel, os arcos e os traços enchem uma vez (3.42, `data-enche` e o bloco "Acabamento" do
// `globals.css`); depois, cada mudança anda pela transição da própria forma.
//
// Cor: a forma em andamento usa a cor de destaque do usuário, e a que chegou ao fim usa a de sucesso, a mesma
// regra do resto do app (seção 13 do AGENTS.md). O trilho é decoração (`foreground/10`).

import type { CSSProperties, ReactNode } from "react";
import { Dica } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const entre01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

/** A partir de quantas partes o anel deixa de ser dividido: com arcos demais, vira serrilha. */
export const MAX_PARTES_DO_ANEL = 12;

/**
 * Anel que enche conforme `parte` (0 a 1). O que vai dentro é com quem usa.
 * Com `partes` (2 a 12), o anel é dividido em arcos iguais e enche um arco inteiro de cada vez:
 * serve para o que se conta em unidades (avanços da meta), não para porcentagem.
 */
export function Anel({
  parte, tamanho = 40, espessura = 4, children, className, completo, partes,
}: {
  parte: number; tamanho?: number; espessura?: number; children?: ReactNode; className?: string;
  /** Força a cor de "chegou ao fim" (ou a impede, com false). Sem isto, vale `parte >= 1`. */
  completo?: boolean;
  partes?: number;
}) {
  const r = (tamanho - espessura) / 2;
  const c = 2 * Math.PI * r;
  const p = entre01(parte);
  const fim = completo ?? p >= 1;
  const n = partes && Number.isInteger(partes) && partes >= 2 && partes <= MAX_PARTES_DO_ANEL ? partes : 0;
  const meio = tamanho / 2;
  return (
    <span data-slot="anel" data-partes={n || undefined} className={cn("relative inline-flex shrink-0 items-center justify-center", className)} style={{ width: tamanho, height: tamanho }}>
      <svg viewBox={`0 0 ${tamanho} ${tamanho}`} className="absolute inset-0 -rotate-90" aria-hidden>
        {n ? (
          <Arcos n={n} cheios={Math.round(p * n)} c={c} r={r} meio={meio} espessura={espessura} fim={fim} />
        ) : (
          <>
            <circle cx={meio} cy={meio} r={r} fill="none" strokeWidth={espessura} className="stroke-foreground/10" />
            <circle cx={meio} cy={meio} r={r} fill="none" strokeWidth={espessura} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)}
              data-enche="anel" style={{ "--vazio": c } as CSSProperties}
              className={cn("transition-[stroke-dashoffset] duration-700 ease-out", fim ? "stroke-sucesso" : "stroke-primary")} />
          </>
        )}
      </svg>
      <span className="relative inline-flex items-center justify-center">{children}</span>
    </span>
  );
}

/** Os arcos do anel dividido: um círculo por arco, para cada um trocar de cor sozinho. */
function Arcos({ n, cheios, c, r, meio, espessura, fim }: { n: number; cheios: number; c: number; r: number; meio: number; espessura: number; fim: boolean }) {
  // o vão cresce com a espessura, mas nunca passa de um terço do arco (anel pequeno com muitas partes)
  const vao = Math.min(Math.max(2, espessura * 0.7), c / n / 3);
  const arco = c / n - vao;
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <circle key={i} cx={meio} cy={meio} r={r} fill="none" strokeWidth={espessura}
          strokeDasharray={`${arco} ${c - arco}`} strokeDashoffset={-(i * (arco + vao) + vao / 2)}
          data-cheio={i < cheios || undefined}
          data-enche={i < cheios ? "arco" : undefined} style={{ "--i": i } as CSSProperties}
          className={cn("transition-[stroke] duration-500 ease-out", i < cheios ? (fim ? "stroke-sucesso" : "stroke-primary") : "stroke-foreground/10")} />
      ))}
    </>
  );
}

/** Anel do tamanho de um ícone: quanto de uma coisa pequena já saiu (os passos de uma tarefa, um dia da semana). */
export function AnelMini({
  parte, className, tom, devagar,
}: {
  parte: number; className?: string;
  /** Sem isto, destaque em andamento e sucesso no fim. "alerta" é para o que passou do combinado. */
  tom?: "alerta";
  /** Anda de segundo em segundo (um cronômetro), em vez de saltar e assentar. */
  devagar?: boolean;
}) {
  const p = entre01(parte);
  const c = 2 * Math.PI * 6;
  return (
    <svg data-slot="anel-mini" viewBox="0 0 16 16" className={cn("size-4 shrink-0 -rotate-90", className)} aria-hidden>
      <circle cx="8" cy="8" r="6" fill="none" strokeWidth="2.2" className="stroke-foreground/12" />
      <circle cx="8" cy="8" r="6" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)}
        className={cn(
          devagar ? "transition-[stroke-dashoffset] duration-1000 ease-linear" : "transition-[stroke-dashoffset] duration-500 ease-out",
          tom === "alerta" ? "stroke-alerta" : p >= 1 ? "stroke-sucesso" : "stroke-primary",
          p === 0 && "opacity-0",
        )} />
    </svg>
  );
}

/** Até quantas unidades cada uma tem o seu traço. */
export const MAX_UNIDADES = 16;

/**
 * "5 de 7" desenhado: um traço por unidade, os primeiros cheios. Com mais unidades do que `maximo`,
 * os traços ficariam finos demais e a barra vira contínua. É uma barra de progresso para quem não vê.
 */
export function Unidades({
  feitas, total, rotulo, maximo = MAX_UNIDADES, className,
}: {
  feitas: number; total: number;
  /** O nome acessível: o que está sendo contado ("Tarefas em dia"). */
  rotulo: string;
  maximo?: number; className?: string;
}) {
  const t = Math.max(0, Math.floor(total));
  const f = Math.min(t, Math.max(0, Math.floor(feitas)));
  const tudo = t > 0 && f === t;
  const cheio = tudo ? "bg-sucesso" : "bg-primary";
  const emTracos = t > 0 && t <= maximo;
  return (
    <div data-slot="unidades" data-em-tracos={emTracos || undefined} role="progressbar" aria-label={rotulo} aria-valuemin={0} aria-valuemax={t} aria-valuenow={f}
      className={cn("flex h-1.5 w-full gap-[3px]", !emTracos && "overflow-hidden rounded-full bg-foreground/10", className)}>
      {emTracos
        ? Array.from({ length: t }, (_, i) => (
            <span key={i} data-cheia={i < f || undefined} data-enche={i < f ? "traco" : undefined} style={{ "--i": i } as CSSProperties} className={cn("h-full min-w-0 flex-1 rounded-full transition-colors duration-500 ease-out", i < f ? cheio : "bg-foreground/10")} />
          ))
        : <span data-enche="barra" className={cn("h-full rounded-full transition-[width] duration-500 ease-out", cheio)} style={{ width: `${t ? (f / t) * 100 : 0}%` }} />}
    </div>
  );
}

export interface ParteDaBarra {
  chave: string;
  valor: number;
  /** Classe de fundo, sempre por token (`bg-st-andamento`). */
  classe: string;
  /** O que a fatia quer dizer, com o número: "2 em andamento". Vai na dica e no nome acessível. */
  rotulo: string;
}

/**
 * Um total dividido em fatias, da esquerda para a direita. Fatia sem valor não aparece; sem nenhuma, não desenha nada.
 * Com `emUnidades`, cada unidade é um traço de largura fixa (encolhe se não couber): além da divisão, o comprimento
 * mostra o tamanho do total, e dá para comparar uma linha com a outra (as abertas de cada categoria).
 */
export function BarraEmPartes({ partes, rotulo, emUnidades, className }: { partes: ParteDaBarra[]; rotulo: string; emUnidades?: boolean; className?: string }) {
  const visiveis = partes.filter((p) => p.valor > 0);
  if (!visiveis.length) return null;
  return (
    <div data-slot="barra-em-partes" role="img" aria-label={`${rotulo}: ${visiveis.map((p) => p.rotulo).join(", ")}`} className={cn("flex h-1.5 w-full gap-[3px]", className)}>
      {visiveis.map((p) =>
        emUnidades ? (
          <Dica key={p.chave} texto={p.rotulo}>
            <span data-parte={p.chave} className="flex h-full min-w-0 gap-[3px]" style={{ flex: `0 1 ${p.valor * 1.5}rem` }}>
              {Array.from({ length: Math.min(p.valor, 60) }, (_, i) => <span key={i} className={cn("h-full min-w-[3px] flex-1 rounded-full", p.classe)} />)}
            </span>
          </Dica>
        ) : (
          <Dica key={p.chave} texto={p.rotulo}>
            <span data-parte={p.chave} className={cn("h-full min-w-1.5 rounded-full transition-[flex-grow] duration-500 ease-out", p.classe)} style={{ flexGrow: p.valor, flexBasis: 0 }} />
          </Dica>
        ),
      )}
    </div>
  );
}
