"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { posicaoDaLista } from "@/lib/posicao-da-lista";
import { cn } from "@/lib/utils";

// Lista que abre presa a um campo (sugestões de um campo de texto, o menu "/" do editor), desenhada por cima de tudo.
//
// Por que existe: uma lista com `absolute` dentro de uma janela é cortada pela borda dela, porque o corpo da janela
// rola e esconde o que passa da borda (nas janelas de tarefa, link, pessoa e modelo, as sugestões de tag ficavam
// atrás do rodapé). Aqui a lista vai para o fim do <body> (portal) com posição fixa, calculada a partir do campo:
// abre embaixo, ou em cima quando embaixo não cabe e em cima há mais espaço, e a altura máxima é o que sobra na
// janela do navegador. Acompanha o campo quando algo rola ou a janela muda de tamanho.
//
// Continua filha do campo na árvore do React, então para o Radix um clique ou a roda do mouse na lista contam como
// de dentro da janela (não fecham nada nem são bloqueados). Quem usa deve manter o foco no campo: os itens tratam
// `onMouseDown` com `preventDefault()`, como já faziam.

// Quantas listas flutuantes estão abertas agora. A janela (dialog.tsx) e o balão (popover.tsx) olham isto no Esc:
// com uma lista aberta, o Esc fecha só a lista (quem fecha é o campo dono dela), não a janela inteira. O Radix trata
// o Esc no documento antes do campo, então o stopPropagation do campo não bastava.
let abertas = 0;
export const haListaFlutuanteAberta = () => abertas > 0;

type Ancora = React.RefObject<HTMLElement | null> | (() => DOMRect | null | undefined);

const noCliente = () => true;
const noServidor = () => false;
const nadaMuda = () => () => {};

function retanguloDa(ancora: Ancora): DOMRect | null {
  if (typeof ancora === "function") return ancora() ?? null;
  return ancora.current?.getBoundingClientRect() ?? null;
}

function Flutuante({
  aberto,
  ancora,
  children,
  className,
  largura = "campo",
  alturaMaxima = 320,
  distancia = 4,
  ...props
}: Omit<React.ComponentProps<typeof motion.div>, "children"> & {
  aberto: boolean;
  /** O campo (ref) ou uma função que devolve o retângulo onde a lista se prende (o cursor, no editor). */
  ancora: Ancora;
  children?: React.ReactNode;
  /** "campo": a mesma largura do campo; um número: largura fixa em px. */
  largura?: "campo" | number;
  alturaMaxima?: number;
  distancia?: number;
}) {
  const cliente = React.useSyncExternalStore(nadaMuda, noCliente, noServidor);
  const caixa = React.useRef<HTMLDivElement | null>(null);
  const ancoraRef = React.useRef(ancora);
  ancoraRef.current = ancora;
  const opcoes = React.useRef({ largura, alturaMaxima, distancia });
  opcoes.current = { largura, alturaMaxima, distancia };

  const posicionar = React.useCallback(() => {
    const el = caixa.current;
    const r = retanguloDa(ancoraRef.current);
    if (!el || !r) return;
    const { largura: l, alturaMaxima: alt, distancia: d } = opcoes.current;
    // campo estreito (um campo de hora, uma coluna apertada): a lista não fica mais fina que 8rem
    const w = l === "campo" ? Math.max(r.width, 128) : l;
    const p = posicaoDaLista(r, { largura: window.innerWidth, altura: window.innerHeight }, {
      altura: el.scrollHeight, largura: w, alturaMaxima: alt, distancia: d,
    });
    el.style.width = `${w}px`;
    el.style.left = `${p.esquerda}px`;
    el.style.top = p.topo == null ? "" : `${p.topo}px`;
    el.style.bottom = p.base == null ? "" : `${p.base}px`;
    el.style.maxHeight = `${p.alturaMaxima}px`;
    el.dataset.lado = p.paraCima ? "top" : "bottom";
    // campo rolado para fora da vista (o corpo da janela rolou): a lista some junto em vez de ficar solta na tela
    el.style.visibility = r.bottom < 0 || r.top > window.innerHeight ? "hidden" : "";
  }, []);

  // a cada desenho (a lista muda de tamanho quando o texto filtra as opções)
  React.useLayoutEffect(() => {
    if (aberto) posicionar();
  });

  React.useEffect(() => {
    if (!aberto) return;
    abertas++;
    // Uma janela aberta (Radix) bloqueia a roda do mouse e o arrastar com o dedo em tudo o que está fora dela, e a
    // lista mora no fim do <body>, fora da janela: sem isto ela não rolava. O evento para aqui, antes de chegar ao
    // bloqueio (que escuta no documento), e a lista rola normalmente; overscroll-contain impede que, no fim da
    // lista, o que está atrás role junto.
    const el = caixa.current;
    const deixarRolar = (e: Event) => e.stopPropagation();
    el?.addEventListener("wheel", deixarRolar, { passive: true });
    el?.addEventListener("touchmove", deixarRolar, { passive: true });
    return () => {
      abertas--;
      el?.removeEventListener("wheel", deixarRolar);
      el?.removeEventListener("touchmove", deixarRolar);
    };
  }, [aberto]);

  // Logo ao abrir, o campo ainda pode estar se mexendo (a janela entrando, uma linha nova crescendo, 3.32): sem isto a
  // lista ficava onde o campo estava no primeiro quadro (e chegava a abrir para cima, por cima do resto).
  React.useEffect(() => {
    if (!aberto) return;
    const ate = performance.now() + 450;
    let quadro = 0;
    const seguir = () => {
      posicionar();
      if (performance.now() < ate) quadro = requestAnimationFrame(seguir);
    };
    quadro = requestAnimationFrame(seguir);
    return () => cancelAnimationFrame(quadro);
  }, [aberto, posicionar]);

  React.useEffect(() => {
    if (!aberto) return;
    let quadro = 0;
    const depois = () => {
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(posicionar);
    };
    window.addEventListener("scroll", depois, { capture: true, passive: true });
    window.addEventListener("resize", depois);
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener("scroll", depois, { capture: true });
      window.removeEventListener("resize", depois);
    };
  }, [aberto, posicionar]);

  if (!cliente) return null;
  return createPortal(
    <AnimatePresence>
      {aberto && (
        <motion.div
          key="flutuante"
          ref={caixa}
          data-slot="flutuante"
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          // sumindo, a lista já não pega o clique: ele é de quem está embaixo dela
          exit={{ opacity: 0, scale: 0.98, pointerEvents: "none", transition: { duration: 0.12, pointerEvents: { duration: 0 } } }}
          transition={{ duration: 0.12 }}
          // o Radix tira os cliques do resto da página enquanto uma janela está aberta (pointer-events: none no body)
          style={{ position: "fixed", pointerEvents: "auto" }}
          className={cn(
            "z-[60] overflow-y-auto overscroll-contain rounded-xl border border-borda-cartao bg-popover p-1 text-popover-foreground shadow-lg outline-none data-[lado=bottom]:origin-top data-[lado=top]:origin-bottom",
            className,
          )}
          onMouseDown={(e) => e.preventDefault()}
          {...props}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export { Flutuante };
