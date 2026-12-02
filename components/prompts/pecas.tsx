"use client";

// Peças do estúdio de prompts (3.30) usadas em mais de um lugar: o ícone de cada tipo de campo, o texto do prompt
// com os campos destacados (a prévia da galeria e de Usar) e a conta de onde fica o cursor num campo de texto
// (onde a lista do {{ abre).

import type { ReactNode } from "react";
import { Braces, CalendarDays, CircleDot, FileText, Hash, ListChecks, SquareCheckBig, TextAlignStart, ToggleRight, Type } from "lucide-react";
import type { PedacoDoPrompt } from "@/lib/biblioteca-prompts";
import { TIPOS_DE_CAMPO } from "@/lib/biblioteca-prompts";
import type { TipoDeVariavel } from "@/lib/tipos";
import { cn } from "@/lib/utils";

const ICONES: Record<TipoDeVariavel, typeof Type> = {
  texto: Type,
  longo: TextAlignStart,
  escolha: CircleDot,
  varias: ListChecks,
  numero: Hash,
  data: CalendarDays,
  sim_nao: ToggleRight,
  tarefa: SquareCheckBig,
  pagina: FileText,
};

export function IconeDoTipo({ tipo, className }: { tipo: TipoDeVariavel | "automatica"; className?: string }) {
  const Icone = tipo === "automatica" ? Braces : ICONES[tipo];
  return <Icone aria-hidden className={cn("size-3.5 shrink-0", className)} />;
}

/** O tipo de um campo num selo pequeno (ícone e nome), para listas e prévias. */
export function SeloDoTipo({ tipo, className }: { tipo: TipoDeVariavel; className?: string }) {
  return (
    <span data-slot="selo-tipo" data-tipo={tipo} className={cn("inline-flex shrink-0 items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground", className)}>
      <IconeDoTipo tipo={tipo} />
      {TIPOS_DE_CAMPO[tipo].nome}
    </span>
  );
}

/**
 * O prompt com cada campo destacado. Com `valores` (Usar), o campo mostra o que vai entrar no lugar dele; sem
 * valor, aparece a variável crua, tingida de "pede atenção". `aoClicar` leva ao campo do formulário.
 */
export function TextoComCampos({ pedacos, aoClicar, className, vazio }: {
  pedacos: PedacoDoPrompt[]; aoClicar?: (chave: string) => void; className?: string; vazio?: ReactNode;
}) {
  if (!pedacos.length) return <div className={className}>{vazio}</div>;
  return (
    <div data-slot="texto-com-campos" className={cn("font-mono text-[12.5px] leading-relaxed texto-pre break-words", className)}>
      {pedacos.map((p, i) => {
        if (p.t === "texto") return <span key={i}>{p.v}</span>;
        const conteudo = p.vazio ? p.original : p.v || (p.tipo === "sim_nao" ? "" : p.original);
        if (!conteudo && p.tipo === "sim_nao") return <span key={i} data-campo={p.chave} data-vazio="sim_nao" />;
        const classe = cn(
          "rounded-[3px] [box-decoration-break:clone]",
          p.automatica
            ? "bg-muted text-foreground ring-2 ring-muted"
            : p.vazio
              ? "bg-alerta/12 text-alerta ring-2 ring-alerta/12"
              : "bg-primary/10 text-foreground ring-2 ring-primary/10",
        );
        if (!aoClicar || p.automatica)
          return <span key={i} data-campo={p.chave} data-vazio={p.vazio || undefined} className={classe}>{conteudo}</span>;
        return (
          <button key={i} type="button" data-campo={p.chave} data-vazio={p.vazio || undefined} onClick={() => aoClicar(p.chave)}
            className={cn(classe, "cursor-pointer text-left whitespace-pre-wrap outline-none hover:ring-primary/25 focus-visible:ring-ring/45")}>
            {conteudo}
          </button>
        );
      })}
    </div>
  );
}

const ESTILOS_COPIADOS = [
  "boxSizing", "width", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
  "fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing", "lineHeight", "textTransform", "wordSpacing", "tabSize", "whiteSpace", "overflowWrap", "wordBreak",
] as const;

/**
 * Onde está o cursor de um campo de texto, na tela (para prender a lista do {{ ali). O navegador não diz: a conta
 * copia o estilo do campo numa caixa escondida, escreve nela o texto até o cursor e mede onde a marca caiu.
 */
export function retanguloDoCursor(el: HTMLTextAreaElement | HTMLInputElement): DOMRect | null {
  if (typeof document === "undefined") return null;
  const estilo = window.getComputedStyle(el);
  const espelho = document.createElement("div");
  for (const k of ESTILOS_COPIADOS) espelho.style[k] = estilo[k];
  Object.assign(espelho.style, { position: "absolute", visibility: "hidden", top: "0", left: "-9999px", overflow: "hidden", height: "auto" });
  if (el instanceof HTMLTextAreaElement) espelho.style.whiteSpace = "pre-wrap";
  const pos = el.selectionStart ?? el.value.length;
  espelho.textContent = el.value.slice(0, pos);
  const marca = document.createElement("span");
  marca.textContent = el.value.slice(pos, pos + 1) || "​";
  espelho.appendChild(marca);
  document.body.appendChild(espelho);
  const caixa = el.getBoundingClientRect();
  const linha = parseFloat(estilo.lineHeight) || parseFloat(estilo.fontSize) * 1.5;
  const x = caixa.left + marca.offsetLeft - el.scrollLeft;
  const y = caixa.top + marca.offsetTop - el.scrollTop;
  document.body.removeChild(espelho);
  return new DOMRect(x, y, 2, linha);
}
