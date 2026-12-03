"use client";

// A lista das conversas (3.33): fixadas primeiro, depois por data. A conversa que espera a resposta do Copilot
// tem um ponto que pulsa. Renomear é no lugar; excluir pergunta antes (a conversa vai para a lixeira).

import { useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Ellipsis, MessagesSquare, Pencil, Pin, PinOff, Search, SquarePen, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { Dica } from "@/components/ui/popover";
import { filtrarConversas, gruposDeConversas, perguntaPendente, ultimaFala } from "@/lib/conversa";
import type { Conversa } from "@/lib/tipos";
import { cn } from "@/lib/utils";

export interface AcoesDaLista {
  aoAbrir: (id: string) => void;
  aoNova: () => void;
  aoFixar: (c: Conversa) => void;
  aoRenomear: (c: Conversa, titulo: string) => void;
  aoExcluir: (c: Conversa) => void;
}

export function ListaDeConversas({ conversas, ativaId, acoes, className, somenteLeitura }: {
  conversas: Conversa[]; ativaId: string | null; acoes: AcoesDaLista; className?: string; somenteLeitura?: boolean;
}) {
  const [busca, setBusca] = useState("");
  const grupos = useMemo(() => gruposDeConversas(filtrarConversas(conversas, busca)), [conversas, busca]);
  return (
    <div data-slot="lista-de-conversas" className={cn("flex min-h-0 flex-col", className)}>
      <div className="flex flex-col gap-2 p-3 pb-2">
        <Button data-slot="nova-conversa" variant="outline" className="justify-start rounded-lg" onClick={acoes.aoNova}>
          <SquarePen /> Nova conversa
        </Button>
        {conversas.length > 3 && (
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nas conversas" aria-label="Buscar nas conversas" className="h-7 pl-8 text-xs" maxLength={200} />
          </div>
        )}
      </div>
      <div className="esmaece-fim-y min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {!conversas.length ? (
          <div className="flex flex-col items-center gap-2 px-4 py-8 text-center text-xs leading-snug text-muted-foreground">
            <MessagesSquare className="size-5 opacity-70" />
            As conversas ficam guardadas aqui, na pasta de dados, para voltar a elas depois.
          </div>
        ) : !grupos.length ? (
          <p className="px-3 py-4 text-xs text-muted-foreground">Nenhuma conversa com essas palavras.</p>
        ) : (
          grupos.map((g) => (
            <section key={g.chave} className="mb-2">
              <h3 className="px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase sem-selecao">{g.rotulo}</h3>
              <ul className="flex flex-col gap-px">
                <AnimatePresence initial={false}>
                  {g.conversas.map((c) => (
                    <ItemDaLista key={c.id} c={c} ativa={c.id === ativaId} acoes={acoes} somenteLeitura={somenteLeitura} />
                  ))}
                </AnimatePresence>
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

function ItemDaLista({ c, ativa, acoes, somenteLeitura }: { c: Conversa; ativa: boolean; acoes: AcoesDaLista; somenteLeitura?: boolean }) {
  const [renomeando, setRenomeando] = useState(false);
  const [nome, setNome] = useState(c.titulo);
  const campo = useRef<HTMLInputElement>(null);
  const esperando = !!perguntaPendente(c);
  const salvar = () => {
    setRenomeando(false);
    const t = nome.replace(/\s+/g, " ").trim();
    if (t && t !== c.titulo) acoes.aoRenomear(c, t);
  };
  return (
    <motion.li layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }}
      data-slot="item-conversa" data-id={c.id} data-ativa={ativa || undefined} data-esperando={esperando || undefined}
      className={cn("group/conv relative flex items-center gap-1 rounded-lg transition-colors", ativa ? "bg-accent" : "hover:bg-accent/60")}>
      {ativa && <motion.span layoutId="conversa-ativa" className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-primary" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
      {renomeando ? (
        <Input ref={campo} autoFocus value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} aria-label="Nome da conversa"
          onBlur={salvar} onKeyDown={(e) => { if (e.key === "Enter") salvar(); if (e.key === "Escape") { e.stopPropagation(); setNome(c.titulo); setRenomeando(false); } }}
          className="m-1 h-7 text-[13px]" />
      ) : (
        <button type="button" onClick={() => acoes.aoAbrir(c.id)} aria-current={ativa ? "page" : undefined}
          className="min-w-0 flex-1 rounded-lg px-2.5 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/40">
          <span className="flex items-center gap-1.5">
            {c.fixada && <Pin className="size-3 shrink-0 text-muted-foreground" />}
            <span className={cn("min-w-0 truncate text-[13px]", ativa ? "font-semibold" : "font-medium")}>{c.titulo || "Conversa"}</span>
            {esperando && (
              <Dica texto="Esperando a resposta do Copilot">
                <span className="relative ml-auto inline-flex size-2 shrink-0" aria-label="Esperando a resposta do Copilot">
                  <span className="absolute inset-0 animate-ping rounded-full bg-primary/50 [animation-duration:1.8s]" />
                  <span className="relative size-2 rounded-full bg-primary" />
                </span>
              </Dica>
            )}
          </span>
          <span className="block truncate text-xs text-muted-foreground">{esperando ? "Esperando a resposta" : ultimaFala(c) || "Sem mensagens"}</span>
        </button>
      )}
      {!renomeando && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`Mais opções de ${c.titulo}`}
              className={cn("mr-1 shrink-0 opacity-0 focus-visible:opacity-100 group-hover/conv:opacity-100 group-focus-within/conv:opacity-100 data-[state=open]:opacity-100", ativa && "opacity-100")}>
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem disabled={somenteLeitura} onSelect={() => acoes.aoFixar(c)}>{c.fixada ? <><PinOff /> Desafixar</> : <><Pin /> Fixar no topo</>}</DropdownMenuItem>
            <DropdownMenuItem disabled={somenteLeitura} onSelect={() => { setNome(c.titulo); setRenomeando(true); }}><Pencil /> Renomear</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem perigo disabled={somenteLeitura} onSelect={() => acoes.aoExcluir(c)}><Trash2 /> Excluir a conversa</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </motion.li>
  );
}
