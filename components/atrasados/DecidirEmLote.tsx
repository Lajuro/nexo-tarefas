"use client";

// Decidir vários atrasados de uma vez (4.5): remarcar, espalhar pelos próximos dias, tirar a data, marcar como feito,
// passar para alguém ou descartar, com um desfazer só. As mesmas ações no Começar o dia (os que faltam do lote de hoje)
// e em Pendências (os passos escolhidos). A regra é de lib/atrasados.ts; nada aqui apaga.

import { useState } from "react";
import { CalendarOff, CalendarRange, Check, CircleSlash, Ellipsis, Target } from "lucide-react";
import { useAplicarEmTarefas } from "@/components/assistentes/Janela";
import { useJornada } from "@/components/jornada/pecas";
import { useNexo } from "@/components/Provider";
import { ResponsavelDoPasso } from "@/components/tarefa/Passos";
import { useHoje } from "@/components/useHoje";
import { Button } from "@/components/ui/button";
import { SeletorData } from "@/components/ui/data";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/menu";
import { Dica } from "@/components/ui/popover";
import { plural } from "@/lib/assistente";
import { type Atrasado, type DecisaoEmLote, LOTE, decisaoVale, diasParaEspalhar, mudancasEmLote, proximosDiasDeTrabalho } from "@/lib/atrasados";
import { passoEhMeu } from "@/lib/lembretes";
import { dataCurta } from "@/lib/tipos";
import { cn } from "@/lib/utils";

export type AlvoDoLote = Pick<Atrasado, "tipo" | "tarefaId" | "registroId" | "passoId">;

function oQueFoiFeito(d: DecisaoEmLote, itens: readonly AlvoDoLote[]): string {
  const n = itens.length;
  const soPassos = itens.every((i) => i.tipo === "passo");
  const quantos = soPassos ? plural(n, "passo", "passos") : plural(n, "item", "itens");
  const s = n === 1 ? "" : "s";
  switch (d.tipo) {
    case "hoje": return `${quantos} no plano de hoje.`;
    case "remarcar": return `${quantos} remarcado${s} para ${dataCurta(d.data)}.`;
    case "espalhar": return `${quantos} espalhado${s} pelos próximos ${plural(new Set(d.dias).size, "dia", "dias")} de trabalho.`;
    case "sem_data": return `${quantos} sem data agora.`;
    case "feito": return soPassos ? `${quantos} concluído${s}.` : `${quantos} resolvido${s}.`;
    case "descartar": return `${quantos} descartado${s}. ${n === 1 ? "Fica guardado" : "Ficam guardados"} no registro.`;
    case "responsavel": return d.nome.trim() ? `${quantos} com ${d.nome.trim()}.` : `${quantos} sem responsável.`;
  }
}

/** Aplica uma decisão a vários atrasados (ou passos), com um só "Desfazer". Devolve se gravou tudo. */
export function useDecidirEmLote() {
  const aplicar = useAplicarEmTarefas();
  const { toast } = useNexo();
  const [ocupado, setOcupado] = useState(false);
  const decidir = async (itens: readonly AlvoDoLote[], d: DecisaoEmLote) => {
    const valem = itens.filter((a) => decisaoVale(a, d));
    if (!valem.length || ocupado) return false;
    setOcupado(true);
    try {
      const r = await aplicar(mudancasEmLote(valem, d), oQueFoiFeito(d, valem));
      if (r.falhas) toast(r.falhas === 1 ? "Uma tarefa não pôde ser gravada. Tente de novo." : `${r.falhas} tarefas não puderam ser gravadas. Tente de novo.`, "erro");
      return !r.falhas;
    } finally {
      setOcupado(false);
    }
  };
  return { decidir, ocupado };
}

/**
 * Os botões. `emBarra`: a barra flutuante de Pendências, onde tudo cabe à vista; sem ela (a janela do dia), o que é
 * menos comum fica no "...". `aoDecidir` roda depois de gravar.
 */
export function AcoesEmLote({ itens, emBarra, aoDecidir, className }: { itens: readonly AlvoDoLote[]; emBarra?: boolean; aoDecidir?: () => void; className?: string }) {
  const { dados, estado } = useNexo();
  const { jornada } = useJornada();
  const hoje = useHoje();
  const { decidir, ocupado } = useDecidirEmLote();
  const parado = !!estado?.somenteLeitura || ocupado || !itens.length;
  const n = itens.length;
  const feitos = itens.filter((a) => decisaoVale(a, { tipo: "feito" })).length;
  const passos = itens.filter((a) => a.tipo === "passo").length;
  // o passo que está com outra pessoa se cobra, não se faz: fica de fora do "Fazer hoje" de vários
  const meus = itens.filter((a) => {
    const passo = a.tipo === "passo" ? dados?.tarefas.find((t) => t.id === a.tarefaId)?.registros.find((r) => r.id === a.registroId)?.proximosPassos.find((p) => p.id === a.passoId) : undefined;
    return !passo || passoEhMeu(passo);
  });
  const dias = proximosDiasDeTrabalho(hoje, diasParaEspalhar(n), jornada.config.diasDeTrabalho, jornada.config.feriados !== false);
  const fazer = async (d: DecisaoEmLote) => {
    if (await decidir(itens, d)) aoDecidir?.();
  };
  const variante = emBarra ? "ghost" : "outline";
  return (
    <div data-slot="acoes-em-lote" className={cn("flex flex-wrap items-center gap-1", !emBarra && "gap-1.5", className)}>
      {!emBarra && meus.length > 0 && (
        <Dica texto={meus.length === n ? "Entram no plano de hoje. No próximo passo você vê se cabe" : `Os ${plural(meus.length, "que é seu", "que são seus")} entram no plano de hoje. Os de outras pessoas ficam para cobrar`}>
          <Button variant="outline" size="sm" disabled={parado} data-acao="lote-hoje" onClick={() => void decidir(meus, { tipo: "hoje", data: hoje })}><Target className="text-primary" /> Fazer hoje</Button>
        </Dica>
      )}
      <SeletorData compacto prazo valor="" aoMudar={(v) => v && void fazer({ tipo: "remarcar", data: v })} placeholder="Remarcar" disabled={parado}
        aria-label={`Remarcar ${n === 1 ? "o item" : `os ${n}`} para uma data`} className={cn("text-foreground", !emBarra && "bg-card ring-1 ring-border ring-inset dark:bg-input/20")} />
      {n > 1 && (
        <Dica texto={n <= LOTE ? `Um por dia de trabalho, até ${dataCurta(dias.at(-1)!)}` : `Até ${Math.ceil(n / dias.length)} por dia de trabalho, até ${dataCurta(dias.at(-1)!)}`}>
          <Button variant={variante} size="sm" disabled={parado} data-acao="lote-espalhar" onClick={() => void fazer({ tipo: "espalhar", dias })}><CalendarRange /> Espalhar</Button>
        </Dica>
      )}
      <Dica texto="Continua em aberto, só deixa de cobrar uma data">
        <Button variant={variante} size="sm" disabled={parado} data-acao="lote-sem-data" onClick={() => void fazer({ tipo: "sem_data" })}><CalendarOff /> Tirar a data</Button>
      </Dica>
      {emBarra ? (
        <>
          <ResponsavelDoPasso valor="" rotuloVazio="Passar para" aoMudar={(nome) => nome.trim() && void fazer({ tipo: "responsavel", nome })} disabled={parado} className="max-w-36" />
          <Button variant="ghost" size="sm" disabled={parado || !feitos} data-acao="lote-feito" onClick={() => void fazer({ tipo: "feito" })}><Check /> Concluir</Button>
          <Dica texto="Não vão ser feitos: saem das pendências e ficam guardados no registro">
            <Button variant="ghost" size="sm" disabled={parado || !passos} data-acao="lote-descartar" onClick={() => void fazer({ tipo: "descartar" })}><CircleSlash /> Descartar</Button>
          </Dica>
        </>
      ) : (feitos > 0 || passos > 0) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" disabled={parado} aria-label="Mais ações para os que faltam" data-slot="mais-do-lote"><Ellipsis /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem data-acao="lote-feito" disabled={!feitos} onSelect={() => void fazer({ tipo: "feito" })}><Check /> {passos === feitos ? "Concluir" : "Resolver"} {plural(feitos, passos === feitos ? "passo" : "item", passos === feitos ? "passos" : "itens")}</DropdownMenuItem>
            <DropdownMenuItem data-acao="lote-descartar" disabled={!passos} onSelect={() => void fazer({ tipo: "descartar" })}><CircleSlash /> Descartar {plural(passos, "passo", "passos")}: não {passos === 1 ? "vai" : "vão"} ser {passos === 1 ? "feito" : "feitos"}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
