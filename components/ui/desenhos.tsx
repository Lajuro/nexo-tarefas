import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Desenhos dos estados vazios (3.41): SVG próprio, sem arquivo de imagem e sem nada de fora.
 *
 * Todos falam a mesma língua, que mora em `app/globals.css` (bloco "Desenhos"): um halo na cor de destaque,
 * folhas (`d-papel`, `d-fundo`), linhas que fazem as vezes de texto (`d-linha`, `d-forte`) e um ponto de cor
 * (`d-cor`, `d-suave`, `d-traco`). As cores vêm só dos tokens, então o desenho acompanha o tema, os neutros e a
 * cor de destaque de quem usa. O verde (`d-ok`) só aparece onde quer dizer "deu certo".
 *
 * É enfeite: `aria-hidden`. Quem diz o que houve é o título do `Vazio`.
 */

/** Estrela de quatro pontas, o brilho dos desenhos. */
function estrela(cx: number, cy: number, r: number): string {
  const m = r * 0.26;
  return `M${cx} ${cy - r}L${cx + m} ${cy - m}L${cx + r} ${cy}L${cx + m} ${cy + m}L${cx} ${cy + r}L${cx - m} ${cy + m}L${cx - r} ${cy}L${cx - m} ${cy - m}Z`;
}

/** Uma pessoa: o círculo, a cabeça e os ombros (os ombros cabem dentro do círculo, sem recorte). */
function Pessoa({ cx, cy, r, destaque }: { cx: number; cy: number; r: number; destaque?: boolean }) {
  const o = r * 0.56;
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} className={destaque ? "d-suave d-borda-cor" : "d-papel"} />
      <circle cx={cx} cy={cy - r * 0.2} r={r * 0.3} className={destaque ? "d-cor" : "d-ponto"} />
      <path d={`M${cx - o} ${cy + r * 0.66}a${o} ${r * 0.44} 0 0 1 ${o * 2} 0Z`} className={destaque ? "d-cor" : "d-ponto"} />
    </g>
  );
}

const HALO = <ellipse cx="80" cy="58" rx="74" ry="46" className="d-halo" />;

const DESENHOS_ = {
  /** Cartões empilhados e o botão de criar: nenhuma tarefa ainda. */
  tarefas: (
    <>
      {HALO}
      <rect x="28" y="32" width="72" height="54" rx="8" className="d-fundo" transform="rotate(-9 64 59)" />
      <rect x="60" y="32" width="72" height="54" rx="8" className="d-fundo" transform="rotate(8 96 59)" />
      <rect x="42" y="22" width="76" height="66" rx="9" className="d-papel" />
      <circle cx="57" cy="39" r="5.5" className="d-traco" strokeWidth="2" />
      <path d="M70 39h30" className="d-forte" />
      <path d="M53 56h52M53 68h36" className="d-linha" />
      <rect x="93" y="62" width="14" height="12" rx="4" className="d-suave" />
      <circle cx="118" cy="88" r="12" className="d-cor d-contorno" />
      <path d="M118 82.5v11M112.5 88h11" className="d-claro" strokeWidth="2.4" />
    </>
  ),
  /** Lista toda marcada: nada em aberto. */
  emDia: (
    <>
      {HALO}
      <rect x="40" y="18" width="80" height="78" rx="9" className="d-papel" />
      {[36, 57, 78].map((y) => (
        <g key={y}>
          <circle cx="57" cy={y} r="6.5" className="d-ok" />
          <path d={`M53.8 ${y}l2.3 2.5 4.3-4.9`} className="d-claro" strokeWidth="1.8" />
          <path d={`M71 ${y}h${y === 57 ? 26 : 36}`} className="d-linha" />
        </g>
      ))}
      <path d={estrela(132, 26, 9)} className="d-cor" />
      <path d={estrela(26, 44, 5)} className="d-cor" opacity="0.55" />
      <circle cx="136" cy="74" r="2.5" className="d-cor" opacity="0.45" />
    </>
  ),
  /** Lupa sobre uma lista: a busca ou o filtro não achou nada. */
  busca: (
    <>
      {HALO}
      <rect x="30" y="24" width="82" height="62" rx="9" className="d-papel" />
      <path d="M42 40h30" className="d-forte" />
      <path d="M42 53h52M42 65h40M42 77h22" className="d-linha" />
      <circle cx="100" cy="64" r="21" className="d-lente" />
      <path d="M92 64h16" className="d-linha" strokeDasharray="0.1 6" />
      <path d="M116 80l13 13" className="d-traco" strokeWidth="5.5" />
    </>
  ),
  /** Uma pasta com itens dentro: nenhuma categoria. */
  categorias: (
    <>
      {HALO}
      <path d="M34 36a7 7 0 0 1 7-7h20a5 5 0 0 1 3.8 1.8l5 5.9h49.2a7 7 0 0 1 7 7v42a7 7 0 0 1-7 7H41a7 7 0 0 1-7-7Z" className="d-fundo" />
      <rect x="34" y="46" width="92" height="47" rx="7" className="d-papel" />
      <circle cx="50" cy="61" r="4.5" className="d-cor" />
      <path d="M62 61h40" className="d-forte" />
      <circle cx="50" cy="77" r="4.5" className="d-ponto" />
      <path d="M62 77h28" className="d-linha" />
    </>
  ),
  /** Três pessoas: ninguém cadastrado, nenhum time. */
  pessoas: (
    <>
      {HALO}
      <Pessoa cx={46} cy={64} r={19} />
      <Pessoa cx={114} cy={64} r={19} />
      <Pessoa cx={80} cy={56} r={26} destaque />
    </>
  ),
  /** O sol nascendo: o dia (ou o app) ainda está por começar. */
  dia: (
    <>
      {HALO}
      <path d="M54 76a26 26 0 0 1 52 0Z" className="d-suave d-borda-cor" />
      <path d="M80 40v-9M54.5 50.5l-6.4-6.4M105.5 50.5l6.4-6.4M44 76h-9M116 76h9" className="d-traco" strokeWidth="2.6" />
      <path d="M26 76h108" className="d-forte" />
      <path d="M46 88h68M60 99h40" className="d-linha" />
    </>
  ),
  /** Uma folha com a ponta dobrada e outra atrás: nenhuma página. */
  paginas: (
    <>
      {HALO}
      <rect x="66" y="24" width="56" height="70" rx="7" className="d-fundo" transform="rotate(9 94 59)" />
      <path d="M50 18h36l18 18v54a7 7 0 0 1-7 7H50a7 7 0 0 1-7-7V25a7 7 0 0 1 7-7Z" className="d-papel" />
      <path d="M86 18v11a7 7 0 0 0 7 7h11" className="d-dobra" />
      <path d="M53 18v20l5.5-4.4 5.5 4.4V18Z" className="d-cor" />
      <path d="M53 52h26" className="d-forte" />
      <path d="M53 64h40M53 75h40M53 86h24" className="d-linha" />
    </>
  ),
  /** Uma folha e um elo de corrente: nenhum link ou documento. */
  links: (
    <>
      {HALO}
      <path d="M42 20h34l16 16v50a7 7 0 0 1-7 7H42a7 7 0 0 1-7-7V27a7 7 0 0 1 7-7Z" className="d-papel" />
      <path d="M76 20v9a7 7 0 0 0 7 7h9" className="d-dobra" />
      <path d="M45 50h24" className="d-forte" />
      <path d="M45 62h36M45 73h28" className="d-linha" />
      <circle cx="106" cy="74" r="22" className="d-suave d-borda-cor" />
      <g transform="rotate(-45 106 74)" className="d-traco" strokeWidth="3.2">
        <rect x="88.5" y="67.5" width="21" height="13" rx="6.5" />
        <rect x="102.5" y="67.5" width="21" height="13" rx="6.5" />
      </g>
    </>
  ),
  /** A linha do tempo com o primeiro ponto e os próximos por vir: nada registrado ainda. */
  linha: (
    <>
      {HALO}
      <path d="M46 16v84" className="d-linha" strokeWidth="2" />
      <rect x="62" y="18" width="70" height="28" rx="7" className="d-papel" />
      <path d="M71 28h30" className="d-forte" />
      <path d="M71 37h46" className="d-linha" />
      <circle cx="46" cy="32" r="6.5" className="d-cor d-contorno" />
      <rect x="62" y="54" width="58" height="20" rx="6" className="d-tracejado" />
      <circle cx="46" cy="64" r="5" className="d-papel" />
      <rect x="62" y="82" width="42" height="16" rx="6" className="d-tracejado" />
      <circle cx="46" cy="90" r="5" className="d-papel" />
    </>
  ),
  /** Duas etiquetas: nenhuma tag. */
  tags: (
    <>
      {HALO}
      <g transform="translate(76 74) rotate(13)">
        <path d="M-13-22h54a8 8 0 0 1 8 8v28a8 8 0 0 1-8 8h-54l-19-19a4 4 0 0 1 0-6Z" className="d-fundo" />
      </g>
      <g transform="translate(78 50) rotate(-9)">
        <path d="M-13-22h54a8 8 0 0 1 8 8v28a8 8 0 0 1-8 8h-54l-19-19a4 4 0 0 1 0-6Z" className="d-papel" />
        <circle cx="-13" cy="0" r="5" className="d-cor" />
        <path d="M3 -6h30" className="d-forte" />
        <path d="M3 6h20" className="d-linha" />
      </g>
    </>
  ),
  /** Uma folha com campos e um brilho: nenhum prompt escolhido. */
  prompts: (
    <>
      {HALO}
      <rect x="40" y="20" width="76" height="76" rx="9" className="d-papel" />
      <path d="M52 36h38" className="d-forte" />
      <rect x="52" y="46" width="36" height="13" rx="6.5" className="d-suave d-borda-cor" />
      <path d="M95 52.5h10" className="d-linha" />
      <path d="M52 70h52" className="d-linha" />
      <rect x="52" y="78" width="26" height="11" rx="5.5" className="d-suave d-borda-cor" />
      <path d={estrela(124, 30, 10)} className="d-cor" />
      <path d={estrela(134, 54, 4.5)} className="d-cor" opacity="0.55" />
    </>
  ),
  /** O radar varrendo: nenhuma categoria para acompanhar. */
  radar: (
    <>
      <circle cx="80" cy="58" r="44" className="d-papel" />
      <path d="M80 58V14a44 44 0 0 1 38.1 22Z" className="d-suave" />
      <circle cx="80" cy="58" r="29" className="d-fino" />
      <circle cx="80" cy="58" r="14" className="d-fino" />
      <path d="M80 58l38.1-22" className="d-traco" strokeWidth="2.2" />
      <circle cx="80" cy="58" r="3" className="d-cor" />
      <circle cx="98" cy="38" r="4" className="d-cor d-contorno" />
      <circle cx="60" cy="72" r="3" className="d-ponto" />
      <circle cx="94" cy="80" r="2.5" className="d-ponto" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type NomeDoDesenho = keyof typeof DESENHOS_;
export const DESENHOS = Object.keys(DESENHOS_) as NomeDoDesenho[];

export function Desenho({ nome, className }: { nome: NomeDoDesenho; className?: string }) {
  return (
    <svg
      data-slot="desenho"
      data-desenho={nome}
      viewBox="0 0 160 112"
      fill="none"
      aria-hidden
      className={cn("h-auto w-[164px] shrink-0", className)}
    >
      {DESENHOS_[nome]}
    </svg>
  );
}
