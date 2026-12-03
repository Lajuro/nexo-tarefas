"use client";

// Sobre o que é a conversa (3.33): as tarefas escolhidas (o que está ligado a elas vai junto como fonte), se a
// busca também olha o resto do Nexo e em qual categoria. Mudar vale para as próximas perguntas.

import Link from "next/link";
import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Globe, Plus, X } from "lucide-react";
import { IconeStatus, PontoCor } from "@/components/comum";
import { tarefasParaEscolher } from "@/components/links/SeletorDeTarefas";
import { Button } from "@/components/ui/button";
import { Combobox, Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Switch } from "@/components/ui/controles";
import { Dica, Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { procuraNoNexo } from "@/lib/conversa";
import { type Categoria, type Conversa, MAX_TAREFAS_DA_CONVERSA, STATUS_ABERTOS, type Tarefa, nomeStatus } from "@/lib/tipos";
import { cn } from "@/lib/utils";

export type MudancaDoContexto = Partial<Pick<Conversa, "tarefaIds" | "noNexo" | "categoriaId">>;

export function BarraDoContexto({ c, tarefas, categorias, aoMudar, desabilitado }: {
  c: Conversa; tarefas: Tarefa[]; categorias: Categoria[]; aoMudar: (m: MudancaDoContexto) => void; desabilitado?: boolean;
}) {
  const porId = useMemo(() => new Map(tarefas.map((t) => [t.id, t])), [tarefas]);
  const escolhidas = c.tarefaIds.map((id) => porId.get(id)).filter((t): t is Tarefa => !!t);
  const procura = procuraNoNexo(c);
  const cats = categorias.filter((x) => !x.arquivada || x.id === c.categoriaId);

  return (
    <div data-slot="contexto-da-conversa" className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
      <span className="mr-0.5 text-xs text-muted-foreground sem-selecao">Sobre</span>
      <AnimatePresence initial={false} mode="popLayout">
        {escolhidas.map((t) => (
          <motion.span key={t.id} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
            data-slot="tarefa-da-conversa" data-id={t.id}
            className="inline-flex h-7 max-w-64 items-center gap-1.5 rounded-lg border bg-card pr-0.5 pl-2 text-xs font-medium shadow-xs">
            <IconeStatus status={t.status} />
            <Link href={`/tarefas/${t.id}`} className="min-w-0 truncate underline-offset-2 hover:underline">{t.titulo}</Link>
            <Dica texto="Tirar da conversa">
              <button type="button" disabled={desabilitado} aria-label={`Tirar ${t.titulo} da conversa`}
                onClick={() => aoMudar({ tarefaIds: c.tarefaIds.filter((x) => x !== t.id) })}
                className="inline-flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50">
                <X className="size-3" />
              </button>
            </Dica>
          </motion.span>
        ))}
      </AnimatePresence>
      {escolhidas.length < MAX_TAREFAS_DA_CONVERSA && (
        <AdicionarTarefa tarefas={tarefas} escolhidas={c.tarefaIds} vazio={!escolhidas.length} desabilitado={desabilitado}
          aoEscolher={(id) => aoMudar({ tarefaIds: [...c.tarefaIds, id] })} />
      )}
      {!escolhidas.length && <span className="text-xs text-muted-foreground sem-selecao">ou tudo o que está no Nexo,</span>}

      {escolhidas.length > 0 && (
        <label className="ml-1 inline-flex h-7 cursor-pointer items-center gap-2 rounded-lg px-1.5 text-xs text-muted-foreground transition-colors sem-selecao hover:bg-accent/60">
          <Switch checked={c.noNexo} onCheckedChange={(v) => aoMudar({ noNexo: v })} disabled={desabilitado} aria-label="Procurar também no resto do Nexo" data-slot="no-nexo" />
          <Globe className="size-3.5" /> Procurar também no resto do Nexo
        </label>
      )}
      {procura && cats.length > 0 && (
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground sem-selecao">
          em
          <Combobox valor={c.categoriaId ?? ""} aoMudar={(v) => aoMudar({ categoriaId: v || null })}
            opcoes={cats.map((x) => ({ valor: x.id, rotulo: x.nome, render: <><PontoCor cor={x.cor} /><span className="truncate">{x.nome}</span></> }))}
            placeholder="Todas as categorias" rotuloLimpar="Todas as categorias" aria-label="Procurar em qual categoria" className="h-7 w-48 text-xs" />
        </span>
      )}
    </div>
  );
}

function AdicionarTarefa({ tarefas, escolhidas, vazio, aoEscolher, desabilitado }: {
  tarefas: Tarefa[]; escolhidas: string[]; vazio: boolean; aoEscolher: (id: string) => void; desabilitado?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const lista = useMemo(() => tarefasParaEscolher(tarefas.filter((t) => !escolhidas.includes(t.id))), [tarefas, escolhidas]);
  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <Button variant={vazio ? "outline" : "ghost"} size="sm" disabled={desabilitado} data-slot="adicionar-tarefa"
          className={cn("rounded-lg", !vazio && "text-muted-foreground")} aria-label={vazio ? "Escolher uma tarefa" : "Mais uma tarefa"}>
          <Plus /> {vazio ? "Escolher tarefa" : "Tarefa"}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] p-0"
        onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).querySelector("input")?.focus(); }}>
        <Command>
          <CommandInput placeholder="Buscar tarefa..." maxLength={200} />
          <CommandList>
            <CommandEmpty>Nenhuma tarefa com esse nome.</CommandEmpty>
            <CommandGroup>
              {lista.map((t) => (
                <CommandItem key={t.id} value={`${t.titulo} ${t.id}`} keywords={[nomeStatus(t.status)]} onSelect={() => { aoEscolher(t.id); setAberto(false); }}>
                  <IconeStatus status={t.status} />
                  <span className="min-w-0 flex-1 truncate">{t.titulo}</span>
                  {!STATUS_ABERTOS.includes(t.status) && <span className="shrink-0 text-xs text-muted-foreground">{nomeStatus(t.status)}</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
