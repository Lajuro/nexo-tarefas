"use client";

// Quanto tempo uma coisa leva (4.3), como valor editável no lugar: o tamanho de um passo e o tempo que se quer dar a
// um foco hoje. Os tamanhos comuns ficam a um clique; outro valor se digita ("45", "1h30").

import { useState } from "react";
import { ChevronDown, Timer } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { CampoDuracao } from "@/components/jornada/pecas";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { comTempoDoFoco } from "@/lib/acoes";
import { type CargaDoFoco, TAMANHOS } from "@/lib/carga-do-dia";
import { duracao } from "@/lib/jornada";
import { TAMANHO_MAX, TAMANHO_MIN, dataRelativa } from "@/lib/tipos";
import { cn } from "@/lib/utils";

/**
 * O valor compacto (sem borda, com a setinha) que abre os tamanhos. `valor` null é "ninguém disse"; `suposto` é o que o
 * app usa enquanto isso (o palpite, ou a soma dos passos), mostrado no lugar com o "~" na frente.
 */
export function SeletorTamanho({
  valor, aoMudar, suposto, titulo, explica, rotuloLimpar = "Sem tamanho", placeholder = "Tamanho", disabled, className, "aria-label": ariaLabel,
}: {
  valor: number | null; aoMudar: (min: number | null) => void; suposto?: number | null;
  titulo: string; explica?: string; rotuloLimpar?: string; placeholder?: string; disabled?: boolean; className?: string; "aria-label": string;
}) {
  const [aberto, setAberto] = useState(false);
  const escolher = (n: number | null) => { aoMudar(n); setAberto(false); };
  const escrito = valor ? duracao(valor) : suposto ? `~${duracao(suposto)}` : placeholder;
  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-slot="seletor-tamanho"
          data-valor={valor ?? ""}
          disabled={disabled}
          aria-label={`${ariaLabel}: ${valor ? duracao(valor) : suposto ? `cerca de ${duracao(suposto)}, por suposição` : "sem tamanho"}. Clique para mudar.`}
          className={cn(
            "group/tam inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs tabular-nums outline-none transition-colors sem-selecao hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/35 disabled:pointer-events-none disabled:opacity-60 data-[state=open]:bg-accent [&_svg]:shrink-0",
            valor ? "text-foreground/80" : "text-muted-foreground",
            className,
          )}
        >
          <Timer className="size-3.5 opacity-70" />
          {escrito}
          <ChevronDown className="size-3 opacity-50 transition-opacity group-hover/tam:opacity-100 group-focus-visible/tam:opacity-100" />
        </button>
      </PopoverTrigger>
      <PopoverContent data-slot="balao-tamanho" className="w-72">
        <p className="text-[13px] font-semibold">{titulo}</p>
        {explica && <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{explica}</p>}
        <div role="group" aria-label={titulo} className="mt-2.5 grid grid-cols-5 gap-1">
          {TAMANHOS.map((n) => (
            <Button key={n} size="sm" variant={valor === n ? "default" : "outline"} aria-pressed={valor === n} data-tamanho={n} className="px-0 text-xs tabular-nums" onClick={() => escolher(n)}>
              {duracao(n).replace(" ", "\u00a0")}
            </Button>
          ))}
        </div>
        <div className="mt-2.5 flex items-center gap-2">
          <CampoDuracao aria-label="Outro tamanho" valor={valor} maximo={TAMANHO_MAX} placeholder="outro" className="w-36"
            aoLimpar={() => escolher(null)} aoMudar={(n) => aoMudar(n >= TAMANHO_MIN ? n : null)} />
          {valor && <Button size="sm" variant="ghost" data-slot="limpar-tamanho" className="ml-auto" onClick={() => escolher(null)}>{rotuloLimpar}</Button>}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** O tamanho de um passo meu em aberto. */
export function TamanhoDoPasso({ valor, aoMudar, disabled, className }: { valor: number | null | undefined; aoMudar: (min: number | null) => void; disabled?: boolean; className?: string }) {
  return (
    <SeletorTamanho valor={valor ?? null} aoMudar={aoMudar} disabled={disabled} className={className}
      titulo="Quanto tempo leva?" explica="Um chute honesto serve. É com ele que o app diz se o dia cabe." aria-label="Tamanho do passo" />
  );
}

/** De onde saiu o tempo de um foco, numa frase curta. */
export const origemDoTempo = (f: Pick<CargaDoFoco, "origem">) =>
  f.origem === "dito" ? "você escolheu" : f.origem === "passos" ? "soma dos seus passos" : "palpite do app";

/** O tempo que se quer dar a um foco no dia da carga. Sem escolha, mostra a soma dos passos ou o palpite. */
export function TempoDoFoco({ foco, data, className }: { foco: CargaDoFoco; data: string; className?: string }) {
  const { atualizarTarefa, estado } = useNexo();
  const dito = foco.origem === "dito";
  const quando = dataRelativa(data);
  return (
    // sem dica por cima: o balão abre no mesmo lugar e já diz de onde veio o tempo
    <SeletorTamanho
      valor={dito ? foco.minutos : null}
      suposto={dito ? null : foco.minutos}
      aoMudar={(n) => void atualizarTarefa(foco.tarefa.id, (t) => comTempoDoFoco(t, data, n))}
      disabled={!!estado?.somenteLeitura}
      titulo={`Quanto tempo ${quando}?`}
      explica={foco.origem === "passos" ? `Sem escolher, vale a soma dos seus passos: ${duracao(foco.minutos)}.` : `${dito ? "" : `Por enquanto é um palpite de ${duracao(foco.minutos)}. `}Não precisa terminar a tarefa: é quanto do dia ela leva.`}
      rotuloLimpar="Voltar à conta do app"
      aria-label={`Tempo para “${foco.tarefa.titulo}” ${quando}`}
      className={className}
    />
  );
}
