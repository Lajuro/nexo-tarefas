"use client";

import * as React from "react";
import { Popover as PopoverPrimitive, Tooltip as TooltipPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";
import { haListaFlutuanteAberta } from "./flutuante";

const Popover = PopoverPrimitive.Root;
const PopoverTrigger = PopoverPrimitive.Trigger;
const PopoverAnchor = PopoverPrimitive.Anchor;
const PopoverClose = PopoverPrimitive.Close;

// Balão que não cabe na janela rola por dentro em vez de passar da borda: a altura máxima é o espaço que o Radix mede
// entre o gatilho e a borda (menos 8px de folga). Uma lista com busca dentro dele (Command) encolhe antes, para a
// busca continuar à vista (ver CommandList em command.tsx).
function PopoverContent({ className, align = "start", sideOffset = 6, collisionPadding = 8, ...props }: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover"
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        {...props}
        // com as sugestões de um campo abertas (o campo de tags do balão), o Esc fecha só a lista, não o balão
        onEscapeKeyDown={(e) => {
          if (haListaFlutuanteAberta()) e.preventDefault();
          else props.onEscapeKeyDown?.(e);
        }}
        className={cn(
          "z-50 max-h-(--radix-popover-content-available-height) w-72 overflow-y-auto overscroll-contain origin-(--radix-popover-content-transform-origin) rounded-xl border border-borda-cartao bg-popover p-3 text-popover-foreground shadow-lg outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-1 data-[side=left]:slide-in-from-right-1 data-[side=right]:slide-in-from-left-1 data-[side=top]:slide-in-from-bottom-1",
          className,
        )}
      />
    </PopoverPrimitive.Portal>
  );
}

// ---------- Tooltip ----------

const TooltipProvider = TooltipPrimitive.Provider;

function TooltipContent({ className, sideOffset = 6, children, ...props }: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        sideOffset={sideOffset}
        className={cn(
          "z-50 flex max-w-xs items-center gap-2 rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-medium text-background shadow-md animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95",
          className,
        )}
        {...props}
      >
        {children}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}

// Jeito curto de pôr uma dica em qualquer elemento: <Dica texto="Editar"><Button/></Dica>
// Substitui o atributo title (que é a dica nativa do navegador).
function Dica({
  texto,
  atalho,
  children,
  side,
  align,
}: {
  texto: React.ReactNode;
  atalho?: string;
  children: React.ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
}) {
  if (!texto) return <>{children}</>;
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipContent side={side} align={align}>
        {texto}
        {atalho && <kbd className="rounded bg-background/20 px-1 font-mono text-[11px]">{atalho}</kbd>}
      </TooltipContent>
    </TooltipPrimitive.Root>
  );
}

export { Popover, PopoverTrigger, PopoverAnchor, PopoverClose, PopoverContent, TooltipProvider, Dica };
