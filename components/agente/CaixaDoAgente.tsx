"use client";

// A caixa do agente (3.45): o que um agente de IA deixou esperando o dono. Perguntas ("não soube onde encaixar
// isto"), que o dono responde com um clique numa opção ou escrevendo, e propostas (no modo em que o agente só
// propõe), que ele aprova ou recusa. Aparece na tela Hoje, junto com o que o agente fez hoje, e em
// Configurações > Agente. A regra toda está em lib/agente-servidor.ts; aqui só se fala com /api/agente/caixa.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Bot, Check, ChevronDown, CircleHelp, Inbox, LoaderCircle, Undo2, X } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { Painel } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/diversos";
import { Textarea } from "@/components/ui/input";
import { Dica } from "@/components/ui/popover";
import { dataRelativa, formatarDataHora } from "@/lib/tipos";
import { cn } from "@/lib/utils";

interface Alvo { tarefaId?: string; rota?: string }
export interface PropostaNaTela {
  id: string; tipo: "proposta"; agente: string; criadoEm: string; ferramenta: string; pedido: string; alvo: Alvo | null;
  detalhes: { rotulo: string; texto: string }[]; erro: string | null; semEfeito: boolean;
}
export interface PerguntaNaTela {
  id: string; tipo: "pergunta"; agente: string; criadoEm: string; texto: string; contexto: string; tarefa: { id: string; titulo: string } | null; erro: string | null;
  opcoes: { rotulo: string; pedido: string | null; erro: string | null }[];
}
export type ItemNaTela = PropostaNaTela | PerguntaNaTela;
export interface AcaoNaTela { id: string; em: string; agente: string; resumo: string; alvo: Alvo | null; desfeita_em: string | null; aprovada_pelo_dono?: boolean }
export interface CaixaNaTela {
  ligado: boolean; modo: "direto" | "propor"; pendentes: ItemNaTela[];
  resolvidos: { id: string; tipo: string; agente: string; titulo: string; resolucao: string | null; resolvidoEm: string | null; resposta: string }[];
  feitoHoje: AcaoNaTela[];
}
type Pedido = { acao: "aprovar" | "recusar" | "dispensar"; id: string } | { acao: "aprovar_todas" | "recusar_todas" } | { acao: "responder"; id: string; opcao?: number; texto?: string };
interface Resultado { ok: boolean; erro?: string; aprovadas?: number; falharam?: { id: string; erro: string }[]; recusadas?: number; caixa: CaixaNaTela }

async function pedir<T>(url: string, corpo?: unknown): Promise<T> {
  const r = await fetch(url, corpo === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || (j.erro && !j.caixa)) throw new Error(j.erro || `Erro ${r.status}`);
  return j as T;
}

const destinoDe = (alvo: Alvo | null) => (alvo?.tarefaId ? `/tarefas/${alvo.tarefaId}` : alvo?.rota ?? null);

/** "hoje, 14:32" a partir de um carimbo, no fuso deste computador. */
function quando(carimbo: string): string {
  const d = new Date(carimbo);
  if (Number.isNaN(d.getTime())) return "";
  const dia = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `${dataRelativa(dia) || dia}, ${formatarDataHora(carimbo).split(" ")[1] ?? ""}`;
}

/** A caixa do agente como a tela a mostra, e as ações do dono. Acompanha o agente: relê quando o Provider avisa que ele mexeu. */
export function useCaixaDoAgente() {
  const { toast, recarregar } = useNexo();
  const [caixa, setCaixa] = useState<CaixaNaTela | null>(null);
  /** O id do item sendo resolvido, ou "todas". */
  const [ocupado, setOcupado] = useState<string | null>(null);

  const carregar = useCallback(() => pedir<CaixaNaTela>("/api/agente/caixa").then(setCaixa).catch(() => {}), []);
  useEffect(() => {
    void carregar();
    const aoMexer = () => void carregar();
    window.addEventListener("nexo:agente-mexeu", aoMexer);
    window.addEventListener("nexo:caixa-mudou", aoMexer);
    return () => {
      window.removeEventListener("nexo:agente-mexeu", aoMexer);
      window.removeEventListener("nexo:caixa-mudou", aoMexer);
    };
  }, [carregar]);

  const depois = useCallback(async () => {
    await recarregar();
    // os outros lugares que mostram a caixa ou a atividade (o painel de Configurações, o bloco da tela Hoje) releem
    window.dispatchEvent(new CustomEvent("nexo:caixa-mudou"));
    window.dispatchEvent(new CustomEvent("nexo:agente-mexeu"));
  }, [recarregar]);

  const resolver = useCallback(async (p: Pedido) => {
    setOcupado("id" in p ? p.id : "todas");
    try {
      const r = await pedir<Resultado>("/api/agente/caixa", p);
      setCaixa(r.caixa);
      await depois();
      if (p.acao === "aprovar") toast(r.ok ? "Aprovada e gravada. Está em \"O que o agente fez\", com Desfazer." : `Não deu para aplicar: ${r.erro ?? "erro"}`, r.ok ? "ok" : "erro");
      else if (p.acao === "aprovar_todas") {
        const n = r.aprovadas ?? 0;
        const falhas = r.falharam?.length ?? 0;
        toast(`${n} ${n === 1 ? "proposta aprovada e gravada" : "propostas aprovadas e gravadas"}${falhas ? `; ${falhas} não ${falhas === 1 ? "deu" : "deram"} para aplicar e ${falhas === 1 ? "continua" : "continuam"} na caixa` : ""}.`, falhas ? "info" : "ok");
      } else if (p.acao === "responder") toast(r.ok ? "Respondido." : `Não deu para aplicar: ${r.erro ?? "erro"}`, r.ok ? "ok" : "erro");
      else if (p.acao === "recusar_todas") toast("Propostas recusadas. Nada foi gravado.", "info");
      else if (p.acao === "recusar") toast("Proposta recusada. Nada foi gravado.", "info");
    } catch (e) {
      toast((e as Error).message, "erro");
      void carregar();
    }
    setOcupado(null);
  }, [carregar, depois, toast]);

  const desfazer = useCallback(async (id: string) => {
    setOcupado(id);
    try {
      await pedir("/api/agente/atividade", { acao: "desfazer", id });
      await depois();
      toast("Desfeito. Ficou como estava antes do agente.");
    } catch (e) {
      toast((e as Error).message, "erro");
    }
    setOcupado(null);
  }, [depois, toast]);

  return { caixa, ocupado, resolver, desfazer, carregar };
}

type Acoes = Pick<ReturnType<typeof useCaixaDoAgente>, "ocupado" | "resolver">;

function Proposta({ p, ocupado, resolver }: { p: PropostaNaTela } & Acoes) {
  const destino = destinoDe(p.alvo);
  const girando = ocupado === p.id;
  return (
    <li data-slot="item-da-caixa" data-tipo="proposta" data-id={p.id} data-erro={p.erro ? "sim" : undefined} className="flex flex-col gap-2 px-3.5 py-3">
      <div className="flex items-start gap-2.5">
        <Bot className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p data-slot="pedido-da-proposta" className="text-[13px] leading-snug font-medium [overflow-wrap:anywhere]">
            {destino ? <Link href={destino} className="underline-offset-2 hover:underline">{p.pedido}</Link> : p.pedido}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">{p.agente} propôs · {quando(p.criadoEm)}</p>
          {p.erro && <p data-slot="erro-da-proposta" className="mt-1 text-xs text-alerta">Não dá para aplicar agora: {p.erro}</p>}
          {!p.erro && p.semEfeito && <p className="mt-1 text-xs text-muted-foreground">Isto já está feito: aprovar não muda nada.</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button size="sm" variant="ghost" data-slot="recusar-proposta" disabled={!!ocupado} onClick={() => void resolver({ acao: "recusar", id: p.id })}><X /> Recusar</Button>
          <Button size="sm" data-slot="aprovar-proposta" disabled={!!ocupado} onClick={() => void resolver({ acao: "aprovar", id: p.id })}>
            {girando ? <LoaderCircle className="animate-spin" /> : <Check />} Aprovar
          </Button>
        </div>
      </div>
      {p.detalhes.length > 0 && (
        <Collapsible className="pl-6">
          <CollapsibleTrigger data-slot="detalhes-da-proposta" className="group/det inline-flex items-center gap-1 rounded-sm text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
            O que vai ser gravado <ChevronDown className="size-3 transition-transform group-data-[state=open]/det:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <dl className="mt-2 flex flex-col gap-2 rounded-lg bg-muted/60 p-2.5">
              {p.detalhes.map((d) => (
                <div key={d.rotulo} className="min-w-0">
                  <dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{d.rotulo}</dt>
                  <dd className="texto-pre max-h-48 overflow-y-auto text-xs leading-relaxed [overflow-wrap:anywhere]">{d.texto}</dd>
                </div>
              ))}
            </dl>
          </CollapsibleContent>
        </Collapsible>
      )}
    </li>
  );
}

function Pergunta({ p, ocupado, resolver }: { p: PerguntaNaTela } & Acoes) {
  const [escrevendo, setEscrevendo] = useState(false);
  const [texto, setTexto] = useState("");
  const enviar = () => texto.trim() && void resolver({ acao: "responder", id: p.id, texto });
  return (
    <li data-slot="item-da-caixa" data-tipo="pergunta" data-id={p.id} className="flex flex-col gap-2 px-3.5 py-3">
      <div className="flex items-start gap-2.5">
        <CircleHelp className="mt-0.5 size-3.5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p data-slot="texto-da-pergunta" className="text-[13px] leading-snug font-medium [overflow-wrap:anywhere]">{p.texto}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {p.agente} perguntou · {quando(p.criadoEm)}
            {p.tarefa && <> · <Link href={`/tarefas/${p.tarefa.id}`} className="underline-offset-2 hover:text-foreground hover:underline">{p.tarefa.titulo}</Link></>}
          </p>
          {p.contexto && <p className="texto-pre mt-1.5 max-h-40 overflow-y-auto rounded-lg bg-muted/60 px-2.5 py-2 text-xs leading-relaxed [overflow-wrap:anywhere]">{p.contexto}</p>}
          {p.erro && <p className="mt-1 text-xs text-alerta">Não deu para aplicar a opção escolhida: {p.erro}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 pl-6">
        {p.opcoes.map((o, i) => {
          const botao = (
            <Button size="sm" variant="outline" data-slot="opcao-da-pergunta" disabled={!!ocupado || !!o.erro} onClick={() => void resolver({ acao: "responder", id: p.id, opcao: i })}>
              {o.rotulo}
            </Button>
          );
          const dica = o.erro ? `Não dá para fazer agora: ${o.erro}` : o.pedido;
          // o botão desligado não recebe o mouse: a dica vai num invólucro
          return dica ? <Dica key={i} texto={dica}><span className="inline-flex">{botao}</span></Dica> : <span key={i} className="inline-flex">{botao}</span>;
        })}
        {!escrevendo && <Button size="sm" variant="ghost" data-slot="escrever-resposta" disabled={!!ocupado} onClick={() => setEscrevendo(true)}>{p.opcoes.length ? "Outra resposta" : "Responder"}</Button>}
        <Button size="sm" variant="ghost" data-slot="dispensar-pergunta" className="text-muted-foreground" disabled={!!ocupado} onClick={() => void resolver({ acao: "dispensar", id: p.id })}>Dispensar</Button>
      </div>
      {escrevendo && (
        <div className="flex flex-col gap-1.5 pl-6" onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === "Enter" && enviar()}>
          <Textarea autoFocus rows={2} value={texto} maxLength={2000} aria-label="Sua resposta para o agente" placeholder="Sua resposta. O agente lê na próxima vez que olhar a caixa." onChange={(e) => setTexto(e.target.value)} />
          <div className="flex justify-end gap-1">
            <Button size="sm" variant="ghost" onClick={() => { setEscrevendo(false); setTexto(""); }}>Cancelar</Button>
            <Button size="sm" data-slot="enviar-resposta" disabled={!!ocupado || !texto.trim()} onClick={enviar}>Responder</Button>
          </div>
        </div>
      )}
    </li>
  );
}

/** A lista do que espera o dono. Fica dentro de um Painel com `corpoClassName="p-0"`. */
export function ItensDaCaixa({ itens, ocupado, resolver }: { itens: ItemNaTela[] } & Acoes) {
  return (
    <ul data-slot="caixa-do-agente" className="divide-y">
      {itens.map((i) => (i.tipo === "proposta" ? <Proposta key={i.id} p={i} ocupado={ocupado} resolver={resolver} /> : <Pergunta key={i.id} p={i} ocupado={ocupado} resolver={resolver} />))}
    </ul>
  );
}

/** "Aprovar todas" e "Recusar todas", quando há mais de uma proposta. */
export function AcoesDeTodas({ caixa, ocupado, resolver }: { caixa: CaixaNaTela } & Acoes) {
  const propostas = caixa.pendentes.filter((i) => i.tipo === "proposta").length;
  if (propostas < 2) return null;
  return (
    <>
      <Button size="sm" variant="ghost" data-slot="recusar-todas" disabled={!!ocupado} onClick={() => void resolver({ acao: "recusar_todas" })}>Recusar todas</Button>
      <Button size="sm" variant="outline" data-slot="aprovar-todas" disabled={!!ocupado} onClick={() => void resolver({ acao: "aprovar_todas" })}>
        {ocupado === "todas" ? <LoaderCircle className="animate-spin" /> : <Check />} Aprovar todas
      </Button>
    </>
  );
}

/** O que os agentes fizeram hoje, recolhido numa linha (3.45): quantas mudanças, e a lista com Desfazer ao abrir. */
export function FeitoHoje({ acoes, ocupado, desfazer, className }: { acoes: AcaoNaTela[]; ocupado: string | null; desfazer: (id: string) => void; className?: string }) {
  const valendo = acoes.filter((a) => !a.desfeita_em);
  if (!acoes.length) return null;
  const agentes = [...new Set(acoes.map((a) => a.agente))];
  const n = valendo.length;
  const frase = n === 0 ? "O que o agente fez hoje foi desfeito" : `${agentes.length === 1 ? agentes[0] : "Os agentes"} ${agentes.length === 1 ? "fez" : "fizeram"} ${n} ${n === 1 ? "mudança" : "mudanças"} hoje`;
  return (
    <Collapsible data-slot="agente-fez-hoje" className={className}>
      <CollapsibleTrigger className="group/feito flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset">
        <Bot className="size-3.5 shrink-0 text-muted-foreground" />
        <span data-slot="frase-do-agente" className="min-w-0 flex-1 truncate text-[13px]">{frase}</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]/feito:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="max-h-72 divide-y overflow-y-auto border-t">
          {acoes.map((a) => {
            const destino = destinoDe(a.alvo);
            return (
              <li key={a.id} data-slot="feito-pelo-agente" className="flex items-start gap-2.5 py-2 pr-2 pl-9">
                <div className="min-w-0 flex-1">
                  <p className={cn("text-[13px] leading-snug [overflow-wrap:anywhere]", a.desfeita_em && "text-muted-foreground line-through")}>
                    {destino && !a.desfeita_em ? <Link href={destino} className="underline-offset-2 hover:underline">{a.resumo}</Link> : a.resumo}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {a.agente} · {formatarDataHora(a.em).split(" ")[1] ?? ""}{a.aprovada_pelo_dono ? " · você aprovou" : ""}{a.desfeita_em ? " · desfeita" : ""}
                  </p>
                </div>
                {!a.desfeita_em && (
                  <Dica texto="Desfazer esta mudança">
                    <Button size="icon-sm" variant="ghost" aria-label={`Desfazer: ${a.resumo}`} data-slot="desfazer-do-dia" disabled={!!ocupado} onClick={() => desfazer(a.id)}>
                      {ocupado === a.id ? <LoaderCircle className="animate-spin" /> : <Undo2 />}
                    </Button>
                  </Dica>
                )}
              </li>
            );
          })}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

/** Há o que mostrar na tela Hoje? (O bloco só existe quando o agente deixou algo esperando ou fez algo hoje.) */
export const temOQueMostrar = (c: CaixaNaTela | null) => !!c && (c.pendentes.length > 0 || c.feitoHoje.length > 0);

/** O bloco "Agente" da tela Hoje: o que espera você, em cima, e o que o agente fez hoje, embaixo. */
export function BlocoDoAgente({ caixa, ocupado, resolver, desfazer }: { caixa: CaixaNaTela } & Acoes & { desfazer: (id: string) => void }) {
  const n = caixa.pendentes.length;
  return (
    <Painel titulo={n ? "O agente espera você" : "Agente"} icone={n ? <Inbox /> : <Bot />} contagem={n || undefined} corpoClassName="p-0"
      acoes={<><AcoesDeTodas caixa={caixa} ocupado={ocupado} resolver={resolver} /><Button asChild variant="ghost" size="sm"><Link href="/configuracoes?aba=agente">Ver tudo <ArrowRight /></Link></Button></>}>
      {n > 0 && <ItensDaCaixa itens={caixa.pendentes} ocupado={ocupado} resolver={resolver} />}
      <FeitoHoje acoes={caixa.feitoHoje} ocupado={ocupado} desfazer={desfazer} className={cn(n > 0 && "border-t")} />
    </Painel>
  );
}

const NOME_DA_RESOLUCAO: Record<string, string> = { aprovada: "aprovada", recusada: "recusada", respondida: "respondida", dispensada: "dispensada", retirada: "retirada pelo agente" };

/** Em Configurações > Agente: o que espera você e, recolhido, o que já foi resolvido. Sem nada, é só o cabeçalho. */
export function PainelDaCaixa() {
  const { caixa, ocupado, resolver } = useCaixaDoAgente();
  if (!caixa) return null;
  const n = caixa.pendentes.length;
  const temCorpo = n > 0 || caixa.resolvidos.length > 0;
  // com a porta desligada e a caixa vazia, não há o que dizer
  if (!temCorpo && !caixa.ligado) return null;
  return (
    <div data-slot="esperando-voce" className="lg:col-span-2">
    <Painel titulo="Esperando você" icone={<Inbox />} contagem={n || undefined} corpoClassName="p-0"
      acoes={<AcoesDeTodas caixa={caixa} ocupado={ocupado} resolver={resolver} />}>
      {temCorpo && (
        <>
          {n > 0 && <ItensDaCaixa itens={caixa.pendentes} ocupado={ocupado} resolver={resolver} />}
          {caixa.resolvidos.length > 0 && (
            <Collapsible data-slot="resolvidos-da-caixa" className={cn(n > 0 && "border-t")}>
              <CollapsibleTrigger className="group/res flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset">
                Já resolvidos <ChevronDown className="size-3 transition-transform group-data-[state=open]/res:rotate-180" />
              </CollapsibleTrigger>
              <CollapsibleContent>
                <ul className="divide-y border-t">
                  {caixa.resolvidos.map((r) => (
                    <li key={r.id} className="px-3.5 py-2">
                      <p className="text-[13px] leading-snug [overflow-wrap:anywhere]">{r.titulo}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {r.agente} · {NOME_DA_RESOLUCAO[r.resolucao ?? ""] ?? "resolvida"}{r.resolvidoEm ? ` ${quando(r.resolvidoEm)}` : ""}{r.resposta ? ` · "${r.resposta}"` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              </CollapsibleContent>
            </Collapsible>
          )}
        </>
      )}
    </Painel>
    </div>
  );
}
