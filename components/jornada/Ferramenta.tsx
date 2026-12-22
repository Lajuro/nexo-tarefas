"use client";

// A rotina fora da tela dela: a ficha da barra superior (o bloco de agora, quanto falta e a hora de sair),
// os avisos de bloco que começa ou está acabando e o cartão da tela Hoje.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast as sonner } from "sonner";
import { ArrowRight, CalendarClock, Check, CircleDashed, Coffee, LogIn, LogOut, Play } from "lucide-react";
import { useHoje } from "@/components/useHoje";
import { Painel } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/diversos";
import { Dica, Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { type Desfecho, blocosSemResposta } from "@/lib/desfecho";
import { avisosDoMinuto, blocoNoInstante, blocosDoDia, contarPonto, duracao, emHora, emMinutos, pausaPlanejada } from "@/lib/jornada";
import { diasParaLancar, saidaPara } from "@/lib/lancamentos";
import { gravarPref, lerPref, usePref } from "@/lib/preferencias";
import { notificar } from "@/lib/notificar";
import type { BlocoDaJornada } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { ListaComoFoi } from "./ComoFoi";
import { idDoAvisoDeFim, useDesfecho } from "./useDesfecho";
import { VISUAL_DO_BLOCO, horaDeAgora, useJornada, useMinuto, usePonto } from "./pecas";
import { useEncerrarDia } from "@/components/rotina/FecharDia";

const ficha =
  "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-transparent px-2 text-xs text-muted-foreground transition-[border-color,color,background-color,transform] duration-150 outline-none sem-selecao hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/35 active:scale-[0.97] data-[state=open]:bg-muted data-[state=open]:text-foreground";

/** A rotina de hoje, pronta para mostrar: o bloco de agora, o próximo e a conta do ponto. */
export function useRotinaDeHoje() {
  const hoje = useHoje();
  const agora = useMinuto();
  const { jornada, pronta } = useJornada();
  return useMemo(() => {
    const dia = jornada.dias.get(hoje);
    const { blocos } = blocosDoDia(jornada, hoje);
    return { hoje, agora, pronta, dia, blocos, semResposta: dia?.folga ? [] : blocosSemResposta(blocos, agora), semLancar: pronta ? diasParaLancar(jornada, hoje).length : 0, conta: contarPonto(jornada.config, dia, hoje, agora), pausaDoDia: pausaPlanejada(jornada.config, dia), ...blocoNoInstante(blocos, agora) };
  }, [jornada, hoje, agora, pronta]);
}

function LinhaDoBloco({ rotulo, bloco, detalhe, parte }: { rotulo: string; bloco: BlocoDaJornada; detalhe: string; parte?: number }) {
  const v = VISUAL_DO_BLOCO[bloco.tipo];
  return (
    <div className="rounded-lg bg-muted/60 px-2.5 py-2">
      <p className="text-xs text-muted-foreground">{rotulo}</p>
      <p className="mt-0.5 flex items-center gap-1.5 text-[13px] font-medium">
        <v.icone className={cn("size-3.5 shrink-0", v.texto)} />
        <span className="min-w-0 flex-1 truncate">{bloco.titulo || v.nome}</span>
        <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">{detalhe}</span>
      </p>
      {parte != null && <Progress valor={parte} className="mt-1.5 h-1" />}
    </div>
  );
}

/** Os botões do ponto de hoje, do jeito que o momento pede. */
function AcoesDoPonto({ compacto }: { compacto?: boolean }) {
  const { hoje, conta, dia } = useRotinaDeHoje();
  const ponto = usePonto(hoje);
  const encerrar = useEncerrarDia(hoje);
  const tamanho = compacto ? "sm" : "default";
  if (conta.estado === "sem-registro") return <Button size={tamanho} data-slot="rapido-entrada" onClick={() => ponto.entrar()}><LogIn /> Entrei agora ({horaDeAgora()})</Button>;
  if (conta.estado !== "aberto") return null;
  const emPausa = dia?.ponto.pausas.some((q) => !q.fim);
  return (
    <>
      {emPausa ? (
        <Button size={tamanho} data-slot="rapido-voltar" onClick={() => ponto.voltar()}><Play /> Voltei da pausa</Button>
      ) : (
        <Button size={tamanho} variant="outline" data-slot="rapido-pausa" onClick={() => ponto.pausar()}><Coffee /> Pausa</Button>
      )}
      <Button size={tamanho} variant={conta.falta === 0 && !emPausa ? "default" : "outline"} data-slot="rapido-saida" onClick={() => void encerrar()}><LogOut /> Encerrar o dia</Button>
    </>
  );
}

/** "Faltam lançar 3 dias", que leva direto à janela de lançar. Sem dia para trás, não aparece. */
function FaltaLancar({ dias, aoIr }: { dias: number; aoIr?: () => void }) {
  if (!dias) return null;
  return (
    <Link href="/rotina?lancar=1" data-slot="falta-lancar-atalho" onClick={aoIr} className="group/f flex items-center gap-1.5 rounded-lg bg-alerta/10 px-2.5 py-1.5 text-xs font-medium text-alerta outline-none transition-colors hover:bg-alerta/15 focus-visible:ring-[3px] focus-visible:ring-ring/40">
      <CircleDashed className="size-3.5 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{dias === 1 ? "Falta lançar 1 dia" : `Faltam lançar ${dias} dias`}</span>
      <span className="flex items-center gap-1">Lançar <ArrowRight className="size-3 transition-transform group-hover/f:translate-x-0.5" /></span>
    </Link>
  );
}

/** A conta do ponto de hoje em uma linha. */
function textoDoPonto(r: ReturnType<typeof useRotinaDeHoje>) {
  const { conta, dia } = r;
  if (conta.estado === "sem-registro") return conta.esperado <= 0 ? "Hoje não é dia de expediente"
      : saidaPara(r.agora, conta.esperado, r.pausaDoDia) < 1440 ? `Sem entrada ainda · entrando agora, você sai às ${emHora(saidaPara(r.agora, conta.esperado, r.pausaDoDia))}` : "Entrada ainda não registrada";
  if (conta.estado === "fechado") return `${dia?.ponto.entrada} a ${dia?.ponto.saida} · ${duracao(conta.trabalhado)} trabalhadas`;
  if (conta.saidaPrevista == null) return `Entrada ${dia?.ponto.entrada} · ${duracao(conta.trabalhado)} de hora extra`;
  return conta.extra > 0
    ? `Entrada ${dia?.ponto.entrada} · ${duracao(conta.extra)} de hora extra`
    : `Entrada ${dia?.ponto.entrada} · sai às ${emHora(conta.saidaPrevista)} · faltam ${duracao(conta.falta)}`;
}

// =====================================================================
// Ficha da barra superior
// =====================================================================

export function FerramentaRotina() {
  const r = useRotinaDeHoje();
  const [aberto, setAberto] = useState(false);
  const { atual, restante, proximo, emQuanto, conta } = r;
  const rotulo = atual
    ? { nome: atual.titulo || VISUAL_DO_BLOCO[atual.tipo].nome, extra: duracao(restante) }
    : conta.estado === "aberto" && conta.saidaPrevista != null
      ? { nome: conta.extra > 0 ? "Hora extra" : "Sai às", extra: conta.extra > 0 ? duracao(conta.extra) : emHora(conta.saidaPrevista) }
      : proximo
        ? { nome: proximo.titulo || VISUAL_DO_BLOCO[proximo.tipo].nome, extra: proximo.inicio }
        : { nome: "Rotina", extra: "" };
  const dica = atual ? `Agora: ${atual.titulo || "bloco sem nome"}, até as ${atual.fim}` : proximo ? `Próximo bloco: ${proximo.titulo || "sem nome"}, às ${proximo.inicio}` : "Rotina de hoje: blocos de horário e ponto";
  const duracaoDoAtual = atual ? emMinutos(atual.fim) - emMinutos(atual.inicio) : 0;

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <Dica texto={dica}>
        <PopoverTrigger asChild>
          <button type="button" data-slot="ferramenta-rotina" data-agora={atual ? atual.id : undefined} aria-label="Rotina de hoje" className={cn(ficha, "hidden @[32rem]/barra:inline-flex")}>
            <CalendarClock className={cn("size-3.5", atual && VISUAL_DO_BLOCO[atual.tipo].texto, !atual && conta.extra > 0 && conta.estado === "aberto" && "text-alerta")} />
            <span className="max-w-32 truncate">{rotulo.nome}</span>
            {rotulo.extra && <span className="tabular-nums text-foreground/80">{rotulo.extra}</span>}
          </button>
        </PopoverTrigger>
      </Dica>
      <PopoverContent align="end" data-slot="popover" className="w-[340px] p-0">
        <div className="flex items-center gap-2 border-b px-3.5 py-2.5">
          <CalendarClock className="size-3.5 text-primary" />
          <p className="flex-1 text-[13px] font-semibold tracking-tight">Rotina de hoje</p>
          <Button asChild variant="ghost" size="sm" onClick={() => setAberto(false)}><Link href="/rotina">Abrir <ArrowRight /></Link></Button>
        </div>
        <div data-slot="rotina-rapida" className="flex max-h-[min(34rem,70vh)] flex-col gap-2 overflow-y-auto p-3">
          {r.semResposta.length > 0 && (
            <div className="mb-1 border-b pb-3">
              <p className="mb-1.5 px-0.5 text-xs font-medium text-muted-foreground">Como foi?</p>
              <ListaComoFoi data={r.hoje} blocos={r.semResposta} />
            </div>
          )}
          {atual && <LinhaDoBloco rotulo="Agora" bloco={atual} detalhe={`até ${atual.fim} · faltam ${duracao(restante)}`} parte={duracaoDoAtual ? ((duracaoDoAtual - restante) / duracaoDoAtual) * 100 : 0} />}
          {proximo && <LinhaDoBloco rotulo={atual ? "Depois" : "Próximo bloco"} bloco={proximo} detalhe={`às ${proximo.inicio} · em ${duracao(emQuanto)}`} />}
          {!atual && !proximo && (
            <p className="px-0.5 text-xs leading-snug text-muted-foreground">
              {r.blocos.length ? "O plano de hoje acabou." : "Nenhum bloco planejado para hoje. Na tela Rotina você reserva horários para tarefas, chamados e pausas."}
            </p>
          )}
          <div className="mt-1 border-t pt-2.5">
            <p data-slot="rotina-rapida-ponto" className="px-0.5 text-xs text-muted-foreground tabular-nums">{textoDoPonto(r)}</p>
            <div className="mt-2 flex flex-wrap gap-2 empty:hidden"><AcoesDoPonto compacto /></div>
          </div>
          <FaltaLancar dias={r.semLancar} aoIr={() => setAberto(false)} />
        </div>
      </PopoverContent>
    </Popover>
  );
}

// =====================================================================
// Avisos
// =====================================================================

interface Avisados { data: string; chaves: string[] }
const lerAvisados = (hoje: string): Set<string> => {
  const v = lerPref<Partial<Avisados> | null>("jornadaAvisados", null);
  return new Set(v && v.data === hoje && Array.isArray(v.chaves) ? v.chaves.filter((c) => typeof c === "string") : []);
};

/** Os botões do aviso de fim. O aviso é desenhado fora do Provider: aqui só entra o que vem pronto. */
function RespostasDoAviso({ detalhe, reuniao, aoResponder }: { detalhe: string; reuniao: boolean; aoResponder: (d: Desfecho) => void }) {
  return (
    <span data-slot="respostas-do-aviso" className="flex flex-col gap-2">
      <span>{detalhe}</span>
      <span className="flex flex-wrap gap-1.5">
        <Button size="sm" data-desfecho="fiz" onClick={() => aoResponder("fiz")}><Check /> {reuniao ? "Aconteceu" : "Fiz"}</Button>
        {!reuniao && <Button size="sm" variant="outline" className="text-foreground" data-desfecho="continuar" onClick={() => aoResponder("continuar")}>Continuar</Button>}
        <Button size="sm" variant="outline" className="text-foreground" data-desfecho="nao_deu" onClick={() => aoResponder("nao_deu")}>{reuniao ? "Não aconteceu" : "Não deu"}</Button>
      </span>
    </span>
  );
}

/**
 * Avisa quando um bloco começa, quando está acabando, quando terminou (e pergunta como foi, 4.2), quando a jornada se completa e quando a pausa
 * termina. Cada aviso aparece uma vez por dia (o que já foi avisado fica no navegador). Montado no Shell.
 */
export function AvisosDaJornada() {
  const r = useRotinaDeHoje();
  const router = useRouter();
  const [ligado] = usePref<boolean>("jornadaAvisos", true);
  const { hoje, agora, pronta, blocos, conta, dia, pausaDoDia } = r;
  const { responder } = useDesfecho(hoje);
  // o aviso fica na tela enquanto os dados mudam: responde com a rotina de agora, não com a de quando apareceu
  const responderRef = useRef(responder);
  useEffect(() => { responderRef.current = responder; }, [responder]);
  useEffect(() => {
    if (!pronta || ligado === false || dia?.folga) return;
    const avisos = avisosDoMinuto(blocos, conta, dia, pausaDoDia, agora);
    if (!avisos.length) return;
    const ja = lerAvisados(hoje);
    const novos = avisos.filter((a) => !ja.has(a.chave));
    if (!novos.length) return;
    gravarPref<Avisados>("jornadaAvisados", { data: hoje, chaves: [...ja, ...novos.flatMap((a) => [a.chave, ...(a.junto ?? [])])].slice(-300) });
    for (const a of novos) {
      const bloco = a.tipo === "fim" ? blocos.find((b) => b.id === a.blocoId) : undefined;
      if (bloco) {
        // terminou: o aviso já traz a resposta, e fica mais tempo na tela
        sonner(a.titulo, { id: idDoAvisoDeFim(hoje, bloco.id), description: <RespostasDoAviso detalhe={a.detalhe} reuniao={!!bloco.reuniao} aoResponder={(d) => void responderRef.current(bloco, d)} />, duration: 25000 });
        notificar("rotina", a.titulo, `Como foi? ${a.detalhe}`, { tag: `rotina:${hoje}:${a.chave}`, rota: "/rotina" });
        continue;
      }
      sonner(a.titulo, { description: a.detalhe, duration: 12000, action: { label: "Ver a rotina", onClick: () => router.push("/rotina") } });
      // com o Nexo em segundo plano (e se o usuário ligou), o mesmo aviso chega pelo Windows
      notificar("rotina", a.titulo, a.detalhe, { tag: `rotina:${hoje}:${a.chave}`, rota: "/rotina" });
    }
  }, [pronta, ligado, hoje, agora, blocos, conta, dia, pausaDoDia, router]);
  return null;
}

// =====================================================================
// Cartão da tela Hoje
// =====================================================================

/** `soPonto`: a tela já mostra os blocos do dia (a lista da tela Hoje, 4.4), e o cartão fica com a jornada. */
export function CartaoDaRotina({ soPonto }: { soPonto?: boolean }) {
  const r = useRotinaDeHoje();
  const { atual, restante, proximo, emQuanto } = r;
  return (
    <Painel titulo={soPonto ? "Ponto de hoje" : "Rotina de hoje"} icone={<CalendarClock />} acoes={<Button asChild variant="ghost" size="sm"><Link href="/rotina">{soPonto ? "Rotina" : "Abrir"} <ArrowRight /></Link></Button>}>
      <div data-slot="cartao-da-rotina" className="flex flex-col gap-2">
        {!soPonto && (
          <>
            {atual && <LinhaDoBloco rotulo="Agora" bloco={atual} detalhe={`faltam ${duracao(restante)}`} />}
            {proximo && <LinhaDoBloco rotulo={atual ? "Depois" : "Próximo bloco"} bloco={proximo} detalhe={`às ${proximo.inicio}${atual ? "" : ` · em ${duracao(emQuanto)}`}`} />}
            {!atual && !proximo && <p className="px-0.5 text-xs leading-snug text-muted-foreground">{r.blocos.length ? "O plano de hoje acabou." : "Nenhum bloco planejado para hoje."}</p>}
          </>
        )}
        <p data-slot="cartao-da-rotina-ponto" className="px-0.5 text-xs text-muted-foreground tabular-nums">{textoDoPonto(r)}</p>
        <div className="flex flex-wrap gap-2 empty:hidden"><AcoesDoPonto compacto /></div>
        <FaltaLancar dias={r.semLancar} />
      </div>
    </Painel>
  );
}
