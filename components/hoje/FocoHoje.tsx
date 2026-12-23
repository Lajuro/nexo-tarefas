"use client";

// O foco de hoje na lista do dia (4.4): uma tarefa numa linha, com o que dá para fazer nela ali mesmo (marcar o próximo
// passo, mudar o status, dizer quanto tempo leva, tirar do foco), e o convite quando ainda não há foco. As mesmas peças
// servem ao "Agora" (o detalhe embaixo da próxima ação) e ao "Depois" (a linha).

import Link from "next/link";
import { type ReactNode, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, CircleMinus, MessageSquareReply, Plus, Sparkles, Sunrise, Target } from "lucide-react";
import { useCobrar } from "@/components/Esperando";
import { useNexo } from "@/components/Provider";
import { TamanhoDoPasso, TempoDoFoco } from "@/components/carga/Tempo";
import { usePlanoDaSemana } from "@/components/assistentes/Semana";
import { pedirAssistente } from "@/components/assistentes/evento";
import { abrirComecarDia } from "@/components/Shell";
import { BotaoMenuTarefa, useAcoesTarefa } from "@/components/MenuTarefa";
import { CatTag, ItemPasso, LinhaDePasso, PrazoTag, PrioBadge, SeletorStatus } from "@/components/comum";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/menu";
import { Dica } from "@/components/ui/popover";
import { comFoco, comPassoAlternado } from "@/lib/acoes";
import { suave } from "@/lib/animacoes";
import type { CargaDoFoco } from "@/lib/carga-do-dia";
import { type GrupoDeLembretes, type SugestaoFoco, type TipoLembrete, dataLocal, passoEhMeu, vezDoPasso } from "@/lib/lembretes";
import { comPassoEditado } from "@/lib/passos";
import { cobrancaDaTarefa } from "@/lib/proxima-acao";
import { doPlano } from "@/lib/semana";
import { Passo, Registro, Tarefa, hojeISO } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { PONTO_DA_GRAVIDADE } from "./apoio";

const MAX_FOCOS = 3;

/** Pôr e tirar do foco de hoje, com o aviso. */
export function useFocar() {
  const { atualizarTarefa, toast } = useNexo();
  return {
    focar: async (t: Tarefa) => { if (await atualizarTarefa(t.id, (x) => comFoco(x, true))) toast("Entrou no foco de hoje.", "info"); },
    tirar: async (t: Tarefa) => { if (await atualizarTarefa(t.id, (x) => comFoco(x, false))) toast("Saiu do foco de hoje.", "info"); },
  };
}

// ---------- Os passos ----------

interface PassoDaLinha { registro: Registro; passo: Passo }

/** Os passos em aberto na ordem em que se faz (os meus primeiro; o que é para hoje antes, depois pelo prazo) e quantos já saíram hoje. */
function passosDaLinha(t: Tarefa): { abertos: PassoDaLinha[]; feitosHoje: PassoDaLinha[] } {
  const hoje = hojeISO();
  const todos = t.registros.flatMap((registro) => registro.proximosPassos.map((passo) => ({ registro, passo })));
  return {
    abertos: todos.filter((x) => !x.passo.feito).sort((a, b) =>
      Number(passoEhMeu(b.passo)) - Number(passoEhMeu(a.passo)) || vezDoPasso(a.passo, hoje).localeCompare(vezDoPasso(b.passo, hoje)) || a.registro.data.localeCompare(b.registro.data)),
    feitosHoje: todos.filter((x) => x.passo.feito && dataLocal(x.passo.feitoEm) === hoje),
  };
}

function PassoMarcavel({ tarefa: t, registro, passo }: PassoDaLinha & { tarefa: Tarefa }) {
  const { atualizarTarefa } = useNexo();
  const meu = passoEhMeu(passo);
  return (
    <ItemPasso
      texto={passo.texto}
      feito={passo.feito}
      aoAlternar={(feito) => atualizarTarefa(t.id, (x) => comPassoAlternado(x, registro.id, passo.id, feito))}
      meta={
        passo.feito ? undefined : (
          <>
            {!meu && <span>com {passo.responsavel}</span>}
            <PrazoTag prazo={passo.prazo} className="text-xs [&_svg]:size-3" />
            {meu && (
              <TamanhoDoPasso valor={passo.tamanhoMin} className="-mx-1 h-5 px-1 [&_svg:first-child]:size-3"
                aoMudar={(tamanhoMin) => void atualizarTarefa(t.id, (x) => comPassoEditado(x, registro.id, passo.id, { tamanhoMin }))} />
            )}
          </>
        )
      }
    />
  );
}

/**
 * O próximo passo à vista e o resto atrás de um clique. `jaDito`: o passo que a tela já mostra logo acima (o título ou o
 * segundo botão do "Agora"), para não aparecer de novo.
 */
export function PassosDaTarefa({ tarefa: t, jaDito, className }: { tarefa: Tarefa; jaDito?: string; className?: string }) {
  const [tudo, setTudo] = useState(false);
  const { abertos: todos, feitosHoje } = passosDaLinha(t);
  const abertos = todos.filter((x) => x.passo.id !== jaDito);
  const visiveis = tudo ? [...abertos, ...feitosHoje] : jaDito ? [] : abertos.slice(0, 1);
  const resto = abertos.length - (jaDito ? 0 : Math.min(1, abertos.length));
  const temMais = resto > 0 || feitosHoje.length > 0;
  return (
    <div data-slot="passos-da-tarefa" className={cn("min-w-0", className)}>
      <AnimatePresence initial={false}>
        {visiveis.map((x) => (
          <LinhaDePasso key={x.passo.id}><PassoMarcavel tarefa={t} {...x} /></LinhaDePasso>
        ))}
      </AnimatePresence>
      {!todos.length && (
        <p className="py-1 text-[13px] leading-snug text-muted-foreground">
          Nenhum próximo passo definido.{" "}
          <Link href={`/tarefas/${t.id}`} className="font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:underline">Registrar o que vem agora</Link>
        </p>
      )}
      {temMais && (
        <button type="button" data-slot="mais-passos" aria-expanded={tudo} onClick={() => setTudo((v) => !v)}
          className={cn("group/mais relative inline-flex h-6 items-center gap-1 rounded-md text-xs font-medium text-muted-foreground outline-none transition-colors sem-selecao after:absolute after:-inset-x-2 after:inset-y-0 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/35", !jaDito && "ml-[1.875rem]")}>
          {tudo ? "Mostrar menos" : (
            <>
              {resto > 0 && <span>{jaDito ? (resto === 1 ? "Mais 1 passo nesta tarefa" : `Mais ${resto} passos nesta tarefa`) : resto === 1 ? "mais 1 passo" : `mais ${resto} passos`}</span>}
              {resto > 0 && feitosHoje.length > 0 && <span aria-hidden>·</span>}
              {feitosHoje.length > 0 && <span className="text-sucesso">{feitosHoje.length === 1 ? "1 feito hoje" : `${feitosHoje.length} feitos hoje`}</span>}
            </>
          )}
          <ChevronDown aria-hidden className={cn("size-3 opacity-60 transition-transform duration-200", tudo && "rotate-180")} />
        </button>
      )}
    </div>
  );
}

// ---------- O que se sabe da tarefa, numa linha ----------

/** Avisos que a linha já diz de outro jeito (o prazo, o passo), ou que perdem o sentido com a tarefa escolhida para hoje. */
const JA_DITO: readonly TipoLembrete[] = ["prazo_vencido", "prazo_hoje", "prazo_proximo", "passo_hoje", "passo_vencido", "parada", "passos_antigos", "sem_proximo_passo"];

/** Categoria, status, prazo, tempo para hoje, o que já andou e, se houver, o que pesa: um aviso só. */
export function MetaDaTarefa({ tarefa: t, foco, grupo, naoCoube, className }: { tarefa: Tarefa; foco?: CargaDoFoco; grupo?: GrupoDeLembretes; naoCoube?: boolean; className?: string }) {
  const { dados } = useNexo();
  const acoes = useAcoesTarefa();
  const { cobrar } = useCobrar();
  const cat = dados?.categorias.items.find((c) => c.id === t.categoriaId);
  const aviso = grupo?.lembretes.find((l) => l.gravidade !== "info" && !JA_DITO.includes(l.tipo));
  const cobranca = cobrancaDaTarefa(t, { venceHoje: true });
  const c = cobranca?.comando;
  return (
    <div data-slot="meta-da-tarefa" className={cn("flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground", className)}>
      <SeletorStatus status={t.status} aoMudar={(s) => acoes.mudarStatus(t, s)} className="h-5 px-2 [&_svg]:size-3" />
      <PrazoTag prazo={t.prazo} />
      {foco && <TempoDoFoco foco={foco} data={hojeISO()} className="-mx-1.5" />}
      {foco?.andou && <span data-slot="foco-andou" className="inline-flex items-center gap-1 font-medium text-sucesso"><Check aria-hidden className="size-3.5" strokeWidth={2.6} /> andou hoje</span>}
      {naoCoube && <span data-slot="nao-coube" className="font-medium text-alerta">sem lugar hoje</span>}
      {cat && <CatTag cat={cat} className="max-w-44" />}
      {aviso && (
        <Dica texto={aviso.detalhe}>
          <span data-slot="aviso-da-tarefa" className="inline-flex items-center gap-1.5">
            <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", PONTO_DA_GRAVIDADE[aviso.gravidade])} /> {aviso.titulo}
          </span>
        </Dica>
      )}
      {cobranca && c?.tipo === "cobrar" && (
        <Dica texto={cobranca.motivo}>
          <Button variant="outline" size="sm" className="h-6" data-acao="cobrar-da-linha" onClick={() => void cobrar(t.id, c)}><MessageSquareReply /> {cobranca.titulo}</Button>
        </Dica>
      )}
    </div>
  );
}

/** Tirar do foco (ou pôr) e o menu "...": o fim da linha de uma tarefa. */
export function AcoesDaTarefa({ tarefa: t, foco, children }: { tarefa: Tarefa; foco: boolean; children?: ReactNode }) {
  const { focar, tirar } = useFocar();
  const rotulo = foco ? "Tirar do foco de hoje" : "Pôr no foco de hoje";
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <PrioBadge p={t.prioridade} className="mr-1" />
      {children}
      <Dica texto={rotulo}>
        <Button variant="ghost" size="icon-sm" aria-label={rotulo} onClick={() => void (foco ? tirar(t) : focar(t))}>{foco ? <CircleMinus /> : <Target />}</Button>
      </Dica>
      <BotaoMenuTarefa tarefa={t} />
    </div>
  );
}

/** O que o plano da semana (3.35) diz para fazer nesta tarefa hoje. */
export function DoPlanoDaSemana({ tarefa: t }: { tarefa: Tarefa }) {
  const { plano } = usePlanoDaSemana();
  const doDia = doPlano(plano, t, hojeISO());
  if (!doDia?.oQue) return null;
  return (
    <Dica texto={doDia.porQue ? `Do plano da semana. ${doDia.porQue}` : "Do plano da semana"}>
      <button type="button" data-slot="foco-do-plano" onClick={() => pedirAssistente({ tipo: "plano" })}
        className="flex w-fit max-w-full items-start gap-1.5 rounded-md bg-primary/8 px-2 py-1 text-left text-xs leading-snug outline-none transition-colors hover:bg-primary/12 focus-visible:ring-[3px] focus-visible:ring-ring/35">
        <Sparkles className="mt-px size-3 shrink-0 text-primary" aria-hidden />
        <span className="line-clamp-2 min-w-0">{doDia.oQue}</span>
      </button>
    </Dica>
  );
}

/** Embaixo da próxima ação (4.4): a tarefa de que ela fala, para marcar, medir e mudar sem sair da tela. */
export function DetalheDeAgora({ tarefa: t, foco, grupo, jaDito }: { tarefa: Tarefa; foco?: CargaDoFoco; grupo?: GrupoDeLembretes; jaDito?: string }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={suave} data-slot={foco ? "foco" : undefined} data-tarefa={t.id} className="flex flex-col gap-1.5">
      <div className="flex items-start gap-2">
        <MetaDaTarefa tarefa={t} foco={foco} grupo={grupo} className="min-h-7 flex-1" />
        <AcoesDaTarefa tarefa={t} foco={!!foco} />
      </div>
      <DoPlanoDaSemana tarefa={t} />
      <PassosDaTarefa tarefa={t} jaDito={jaDito} />
    </motion.div>
  );
}

// ---------- Adicionar foco sem passar pelo ritual ----------

export function AdicionarFoco({ sugestoes, focar, rotulo }: { sugestoes: SugestaoFoco[]; focar: (t: Tarefa) => void; /** No lugar de "Adicionar foco": o botão do convite, com contorno. */ rotulo?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={rotulo ? "outline" : "ghost"} size="sm" className={rotulo ? undefined : "-my-1"} data-acao="adicionar-foco">
          <Plus /> {rotulo ?? "Adicionar foco"}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-80">
        <DropdownMenuLabel>Sugestões para hoje</DropdownMenuLabel>
        {sugestoes.map(({ tarefa, motivos }) => (
          <DropdownMenuItem key={tarefa.id} onSelect={() => focar(tarefa)} className="items-start gap-2.5">
            <PrioBadge p={tarefa.prioridade} semDica className="mt-px size-5 text-xs" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{tarefa.titulo}</span>
              {motivos.length > 0 && <span className="block truncate text-xs text-muted-foreground">{motivos.join(" · ")}</span>}
            </span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => abrirComecarDia({ etapa: 1, jeito: "eu" })}>
          <Sunrise /> Escolher com calma
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ---------- Sem foco: o convite, numa linha ----------

/** As sugestões ficam no botão: a lista de baixo já mostra as tarefas que pedem atenção, com o mesmo alvo para trazer. */
export function SemFoco({ sugestoes, focar, semAbertas }: { sugestoes: SugestaoFoco[]; focar: (t: Tarefa) => void; semAbertas: boolean }) {
  return (
    <motion.div data-slot="sem-foco" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={suave} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Target aria-hidden className="size-4" /></span>
      <div className="min-w-48 flex-1">
        <strong className="block text-[13px] font-semibold">{semAbertas ? "Nenhuma tarefa aberta" : "Nenhum foco escolhido para hoje"}</strong>
        <p className="text-xs leading-snug text-muted-foreground">
          {semAbertas ? "Anote a próxima no campo abaixo." : `Escolha até ${MAX_FOCOS} tarefas para fazer andar de verdade. O resto continua guardado e eu lembro você.`}
        </p>
      </div>
      {sugestoes.length > 0 && <AdicionarFoco sugestoes={sugestoes} focar={focar} rotulo="Escolher foco" />}
    </motion.div>
  );
}
