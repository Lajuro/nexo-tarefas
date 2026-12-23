"use client";

// Próxima ação (3.21): UMA coisa a fazer, o motivo e um botão. É o "Agora" da tela Hoje (4.4) e o topo do Assistente.
// A conta é de lib/proxima-acao.ts (pura). Aqui ficam o gancho que junta os dados vivos (tarefas, lembretes,
// rotina de hoje), a execução do comando com o clique do usuário e o "Agora não".
// O app nunca age sozinho: nada aqui muda dado sem um clique, e toda mudança tem Desfazer.

import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useMemo } from "react";
import { motion } from "motion/react";
import {
  AlarmClock, BellRing, CalendarClock, CircleCheck, Coffee, Footprints, Lightbulb, type LucideIcon, MessageSquareReply, MoonStar, Presentation, Sunrise, Target,
} from "lucide-react";
import { useCobrar } from "@/components/Esperando";
import { FaixaComoFoi } from "@/components/jornada/ComoFoi";
import { useRotinaDeHoje } from "@/components/jornada/Ferramenta";
import { useDesfecho } from "@/components/jornada/useDesfecho";
import { useNexo } from "@/components/Provider";
import { abrirComecarDia, abrirFecharDia } from "@/components/rotina/abrir";
import { useDiaComecado } from "@/components/assistente/useHabito";
import { useLembretes } from "@/components/useLembretes";
import { Button } from "@/components/ui/button";
import { comFoco, comPassoAlternado } from "@/lib/acoes";
import { suave } from "@/lib/animacoes";
import { usePref, useRotina } from "@/lib/preferencias";
import { type Acao, type Comando, type PausaDeAgora, type TipoDaAcao, proximaAcao } from "@/lib/proxima-acao";
import { cn } from "@/lib/utils";

// ---------- "Agora não": as sugestões dispensadas hoje (preferência; amanhã começa do zero) ----------

interface Dispensadas { data: string; chaves: string[] }
const MAX_DISPENSADAS = 80;

function dispensadasDe(x: unknown, hoje: string): string[] {
  const d = (x && typeof x === "object" ? x : {}) as Partial<Dispensadas>;
  return d.data === hoje && Array.isArray(d.chaves) ? d.chaves.filter((c): c is string => typeof c === "string" && c.length <= 200).slice(-MAX_DISPENSADAS) : [];
}

/** A próxima ação e o que vem depois, com os dados de agora. É a mesma conta na tela Hoje e no balão do Foco. */
export function useProximaAcao() {
  const { dados } = useNexo();
  const { grupos } = useLembretes();
  const r = useRotinaDeHoje();
  const { rotina } = useRotina();
  // começou de qualquer jeito (o Copilot, um agente, outro PC), ou dispensou a janela hoje
  const comecado = useDiaComecado();
  const planejouHoje = comecado || rotina.ultimoPlanejamento === r.hoje;
  const [bruto, setBruto] = usePref<unknown>("proximaAcaoDispensadas", null);
  const dispensadas = useMemo(() => dispensadasDe(bruto, r.hoje), [bruto, r.hoje]);
  const tarefas = dados?.tarefas;
  const jornadaCumprida = r.conta.estado === "aberto" && r.conta.esperado > 0 && r.conta.falta === 0 && !r.conta.emPausa;
  const resultado = useMemo(
    () => proximaAcao({ hoje: r.hoje, agoraMin: r.agora, tarefas: tarefas ?? [], blocos: r.blocos, grupos, jornadaCumprida, planejouHoje, dispensadas }),
    [r.hoje, r.agora, tarefas, r.blocos, grupos, jornadaCumprida, planejouHoje, dispensadas],
  );
  const dispensar = useCallback((chave: string) => setBruto({ data: r.hoje, chaves: [...dispensadas, chave].slice(-MAX_DISPENSADAS) } satisfies Dispensadas), [setBruto, r.hoje, dispensadas]);
  const mostrarDeNovo = useCallback(() => setBruto(null), [setBruto]);
  return { ...resultado, dispensar, mostrarDeNovo, quantasDispensadas: dispensadas.length };
}

/** Executa o comando de uma ação. Só é chamado por um clique do usuário. */
export function useExecutarComando() {
  const router = useRouter();
  const { atualizarComVolta } = useNexo();
  const { cobrar, cobrei } = useCobrar();
  const { hoje, blocos } = useRotinaDeHoje();
  const { responder } = useDesfecho(hoje);
  return useCallback(
    (c: Comando) => {
      switch (c.tipo) {
        case "abrir_tarefa": return router.push(`/tarefas/${c.tarefaId}${c.registroId ? `?r=${encodeURIComponent(c.registroId)}` : ""}`);
        case "concluir_passo": return void atualizarComVolta(c.tarefaId, (t) => comPassoAlternado(t, c.registroId, c.passoId, true), "Passo concluído.");
        case "focar": return void atualizarComVolta(c.tarefaId, (t) => comFoco(t, true), "Entrou no foco de hoje.");
        case "reuniao": return router.push(`/tarefas/${c.tarefaId}/reuniao?bloco=${encodeURIComponent(c.blocoId)}`);
        case "cobrar": return void cobrar(c.tarefaId, c);
        case "cobrei": return void cobrei(c.tarefaId, c);
        case "desfecho": {
          const b = blocos.find((x) => x.id === c.blocoId);
          return void (b && responder(b, c.desfecho));
        }
        case "rotina": return router.push("/rotina");
        case "planejar_dia": return abrirComecarDia();
        case "fechar_dia": return abrirFecharDia();
      }
    },
    [router, atualizarComVolta, cobrar, cobrei, blocos, responder],
  );
}

// ---------- o visual de cada tipo ----------

const VISUAL: Record<TipoDaAcao, { icone: LucideIcon; tom: string }> = {
  reuniao_agora: { icone: Presentation, tom: "bg-info/14 text-info" },
  reuniao_em_breve: { icone: Presentation, tom: "bg-info/14 text-info" },
  bloco: { icone: CalendarClock, tom: "bg-primary/12 text-primary" },
  cobrar: { icone: MessageSquareReply, tom: "bg-alerta/16 text-alerta" },
  critico: { icone: AlarmClock, tom: "bg-destructive/12 text-destructive" },
  passo: { icone: Target, tom: "bg-primary/12 text-primary" },
  foco_sem_passo: { icone: Footprints, tom: "bg-primary/12 text-primary" },
  planejar: { icone: Sunrise, tom: "bg-primary/12 text-primary" },
  sugestao: { icone: Lightbulb, tom: "bg-primary/12 text-primary" },
  atencao: { icone: BellRing, tom: "bg-alerta/16 text-alerta" },
  fechar: { icone: MoonStar, tom: "bg-muted text-muted-foreground" },
};

export const iconeDaAcao = (tipo: TipoDaAcao) => VISUAL[tipo].icone;

function LinhaDepois({ acao, executar }: { acao: Acao; executar: (c: Comando) => void }) {
  const v = VISUAL[acao.tipo];
  return (
    <li data-slot="depois-disso" data-chave={acao.chave} className="flex items-center gap-2 rounded-lg px-1.5">
      <span className={cn("inline-flex size-6 shrink-0 items-center justify-center rounded-lg [&_svg]:size-3.5", v.tom)}><v.icone /></span>
      <span className="min-w-0 flex-1 truncate text-[13px]">
        {acao.titulo}
        <span className="text-xs text-muted-foreground"> · {acao.motivo}</span>
      </span>
      <Button variant="ghost" size="sm" className="shrink-0" onClick={() => executar(acao.comando)}>{acao.rotulo}</Button>
    </li>
  );
}

/** A pausa de agora (3.28): uma linha à parte, não a próxima ação. */
function FaixaDaPausa({ pausa, solta }: { pausa: PausaDeAgora; solta?: boolean }) {
  return (
    <p data-slot="pausa-de-agora" className={cn("flex items-center gap-2 text-[13px] text-muted-foreground", solta ? "" : "border-b px-4 py-2")}>
      <Coffee className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate"><span className="font-medium text-foreground">{pausa.titulo}</span> até as {pausa.fim} (faltam {pausa.resta}).</span>
    </p>
  );
}

/**
 * O bloco da próxima ação. Na tela Hoje ele é o "Agora" da lista do dia (`naLista`, 4.4): não traz o que vem depois,
 * porque a lista vem logo abaixo, e recebe em `children` o que dá para fazer com a tarefa sem sair dali.
 */
export function ProximaAcao({ naLista, children }: { naLista?: boolean; children?: ReactNode }) {
  const { agora, depois, pausa, dispensar, mostrarDeNovo, quantasDispensadas } = useProximaAcao();
  const executar = useExecutarComando();
  // os blocos que terminaram sem resposta (4.2): uma linha à parte, porque "como foi?" não é a próxima coisa a fazer
  const { hoje, semResposta } = useRotinaDeHoje();
  const { estado } = useNexo();
  const somenteLeitura = !!estado?.somenteLeitura;
  // em somente leitura, os comandos que gravam ficam desligados; abrir e navegar continuam valendo
  const grava = (c: Comando) => c.tipo === "concluir_passo" || c.tipo === "focar" || c.tipo === "cobrei" || c.tipo === "desfecho";

  if (!agora) {
    if ((pausa || semResposta.length > 0) && !quantasDispensadas)
      return (
        <section data-slot="proxima-acao" data-vazio className="flex flex-col gap-3 rounded-xl border border-dashed px-4 py-3">
          {pausa && <FaixaDaPausa pausa={pausa} solta />}
          <FaixaComoFoi data={hoje} blocos={semResposta} />
        </section>
      );
    return (
      <section data-slot="proxima-acao" data-vazio className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-dashed px-4 py-3 text-[13px] text-muted-foreground">
        <CircleCheck className="size-4 shrink-0 text-sucesso" />
        <span className="min-w-0 flex-1">
          {quantasDispensadas > 0 ? "Você dispensou as sugestões de agora. Nada foi alterado nas tarefas." : naLista ? "Nada pedindo você agora." : "Nada pedindo você agora. Escolha um foco ou anote o que surgir."}
        </span>
        {quantasDispensadas > 0 && <Button variant="outline" size="sm" data-slot="mostrar-sugestoes" onClick={mostrarDeNovo}>Mostrar de novo</Button>}
        <FaixaComoFoi data={hoje} blocos={semResposta} className="w-full border-t border-dashed pt-2.5 text-foreground" />
      </section>
    );
  }

  const v = VISUAL[agora.tipo];
  return (
    <section data-slot="proxima-acao" data-tipo={agora.tipo} data-chave={agora.chave} data-pausa={pausa ? "sim" : undefined} aria-label={naLista ? "Agora" : "Próxima ação"} className="rounded-xl border bg-card superficie-destaque">
      {pausa && <FaixaDaPausa pausa={pausa} />}
      <FaixaComoFoi data={hoje} blocos={semResposta} className="border-b border-borda-cartao py-2 pr-3 pl-5" />
      {/* A ação nova entra com um deslize curto, mas a antiga sai NA HORA: com animação de saída, o botão velho
          continuava clicável por um instante e um segundo clique rápido em "Agora não" caía nele. */}
        <motion.div key={agora.chave} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={suave} className="@container/acao px-5 py-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <span className={cn("inline-flex size-12 shrink-0 items-center justify-center self-start rounded-2xl [&_svg]:size-[22px]", v.tom)}><v.icone /></span>
            <div className="min-w-0 flex-1 basis-64">
              <span className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase sem-selecao">{pausa ? "Quando voltar" : naLista ? "Agora" : "Próxima ação"}</span>
              <h2 data-slot="proxima-acao-titulo" className="mt-0.5 text-xl leading-tight titulo [overflow-wrap:anywhere]">{agora.titulo}</h2>
              <p data-slot="proxima-acao-motivo" className="mt-1 text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{naLista && agora.gente ? agora.motivo.replace(agora.gente, "") : agora.motivo}</p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button variant="ghost" data-slot="agora-nao" onClick={() => dispensar(agora.chave)}>Agora não</Button>
              {agora.outro && <Button variant="outline" size="lg" data-slot="proxima-acao-outro" disabled={somenteLeitura && grava(agora.outro.comando)} onClick={() => executar(agora.outro!.comando)}>{agora.outro.rotulo}</Button>}
              <Button size="lg" data-slot="proxima-acao-botao" data-comando={agora.comando.tipo} disabled={somenteLeitura && grava(agora.comando)} onClick={() => executar(agora.comando)}>{agora.rotulo}</Button>
            </div>
          </div>
          {children && <div data-slot="detalhe-de-agora" className="mt-3 border-t border-borda-cartao pt-2.5 @lg/acao:ml-16">{children}</div>}
        </motion.div>
      {!naLista && depois.length > 0 && (
        <div className="mx-2.5 border-t border-borda-cartao px-1 py-1.5">
          <p className="sr-only">Depois disso</p>
          <ul className="flex flex-col">
            {depois.map((a) => <LinhaDepois key={a.chave} acao={a} executar={(c) => (somenteLeitura && grava(c) ? undefined : executar(c))} />)}
          </ul>
        </div>
      )}
    </section>
  );
}
