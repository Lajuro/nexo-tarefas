"use client";

import * as React from "react";
import { Dialog as DialogPrimitive, AlertDialog as AlertPrimitive } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "./button";
import { haListaFlutuanteAberta } from "./flutuante";

const fundo =
  "fixed inset-0 z-50 bg-[oklch(0.16_calc(0.05*var(--croma))_calc(var(--matiz)+14)/0.5)] backdrop-blur-[3px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 duration-200";
const caixa =
  "fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100vh-3rem)] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-borda-cartao bg-popover text-popover-foreground shadow-xl outline-none duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-[0.97] data-[state=open]:zoom-in-[0.97] data-[state=open]:slide-in-from-top-[49%] data-[state=closed]:slide-out-to-top-[49%]";

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogClose = DialogPrimitive.Close;

function DialogContent({
  className,
  children,
  semFechar,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & { semFechar?: boolean }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay data-slot="dialog-overlay" className={fundo} />
      <DialogPrimitive.Content data-slot="dialog" className={cn(caixa, "max-w-lg", className)} {...props}
        onInteractOutside={(e) => {
          // o aviso (toast) fica fora da janela: clicar na ação dele ("Desfazer") não conta como clicar fora
          if ((e.target as Element | null)?.closest?.("[data-sonner-toaster]")) e.preventDefault();
          else props.onInteractOutside?.(e);
        }}
        onEscapeKeyDown={(e) => {
          // Esc com o menu de blocos do editor aberto fecha só o menu, não a janela. Como o Esc "cancelado" aqui
          // não chega mais ao editor (o ProseMirror ignora eventos já tratados), o aviso vai por evento próprio.
          if (document.querySelector("[data-slot=menu-editor]")) {
            e.preventDefault();
            document.dispatchEvent(new CustomEvent("nexo:fechar-menu-editor"));
          } else if (haListaFlutuanteAberta()) {
            // sugestões de um campo abertas (tags, participantes): o próprio campo fecha a lista e a janela fica
            e.preventDefault();
          } else props.onEscapeKeyDown?.(e);
        }}>
        {children}
        {!semFechar && (
          <DialogPrimitive.Close
            aria-label="Fechar"
            className="absolute top-4 right-4 inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40"
          >
            <X className="size-4" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="dialog-header" className={cn("flex flex-col gap-1 px-6 pt-5 pb-3 pr-14", className)} {...props} />;
}

function DialogBody({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="dialog-body" className={cn("esmaece-topo-y min-h-0 flex-1 overflow-y-auto px-6 pt-2 pb-5", className)} {...props} />;
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn("flex items-center justify-end gap-2 border-t border-borda-cartao bg-muted/35 px-6 py-3.5", className)}
      {...props}
    />
  );
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn("text-lg leading-tight titulo", className)} {...props} />;
}

function DialogDescription({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn("text-[13px] text-muted-foreground", className)} {...props} />;
}

// ---------- AlertDialog (confirmações) ----------

const AlertDialog = AlertPrimitive.Root;

function AlertDialogContent({ className, ...props }: React.ComponentProps<typeof AlertPrimitive.Content>) {
  return (
    <AlertPrimitive.Portal>
      <AlertPrimitive.Overlay className={fundo} />
      <AlertPrimitive.Content data-slot="alert-dialog" className={cn(caixa, "max-w-md gap-4 p-6", className)} {...props} />
    </AlertPrimitive.Portal>
  );
}

function AlertDialogTitle({ className, ...props }: React.ComponentProps<typeof AlertPrimitive.Title>) {
  return <AlertPrimitive.Title className={cn("text-[17px] leading-snug titulo", className)} {...props} />;
}

function AlertDialogDescription({ className, ...props }: React.ComponentProps<typeof AlertPrimitive.Description>) {
  return <AlertPrimitive.Description className={cn("text-[13px] leading-relaxed text-muted-foreground", className)} {...props} />;
}

function AlertDialogAction({
  className,
  perigo,
  ...props
}: React.ComponentProps<typeof AlertPrimitive.Action> & { perigo?: boolean }) {
  return <AlertPrimitive.Action className={cn(buttonVariants({ variant: perigo ? "destructive" : "default" }), className)} {...props} />;
}

function AlertDialogCancel({ className, ...props }: React.ComponentProps<typeof AlertPrimitive.Cancel>) {
  return <AlertPrimitive.Cancel className={cn(buttonVariants({ variant: "outline" }), className)} {...props} />;
}

export {
  Dialog, DialogTrigger, DialogClose, DialogContent, DialogHeader, DialogBody, DialogFooter, DialogTitle, DialogDescription,
  AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogAction, AlertDialogCancel,
};
