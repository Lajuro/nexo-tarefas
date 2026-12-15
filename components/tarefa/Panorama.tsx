"use client";

// O panorama da tarefa na tela (3.26). Três peças:
//   CartaoPanorama: o resumo no topo da lateral (saúde, situação, quantos itens, a mensagem para copiar);
//   JanelaPanorama: o panorama inteiro, cada parte no seu lugar, e os panoramas anteriores. Desde a 3.34,
//     "O que falta" mostra os passos de verdade (dá para concluir e mexer ali mesmo) e só o que ainda não é
//     passo oferece "Virar passo"; "Sugestões do Copilot" é a lista das ideias novas;
//   GerarPanorama: copiar o prompt e colar a resposta, com a prévia do que foi reconhecido enquanto cola.
// A lógica (prompt, leitura da resposta, Markdown, virar passo) está em lib/panorama.ts.

import { type ReactNode, useEffect, useMemo, useState } from "react";
import {
  ArrowRight, Check, ChevronRight, CircleCheck, CircleDashed, CircleHelp, CircleSlash, History, Hourglass, Lightbulb, Link2, ListPlus, ListTodo,
  MessageSquareText, Milestone, OctagonAlert, RefreshCw, ShieldAlert, Sparkles, TriangleAlert, Waypoints,
} from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useNexo } from "@/components/Provider";
import { PromptModal } from "@/components/PromptModal";
import { LinhaDePasso, Modal, Painel, PrazoTag, copiarTexto } from "@/components/comum";
import { useHoje } from "@/components/useHoje";
import { Button } from "@/components/ui/button";
import { Badge, Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/diversos";
import { Dica } from "@/components/ui/popover";
import { Seletor } from "@/components/ui/select";
import { dataLocal, dataRelativa, passoEhMeu } from "@/lib/lembretes";
import {
  type DestinoDoPasso, type FaltaNaTela, type LeituraDoPanorama, comPanorama, comPassoDoPanorama, estruturaDoPanorama, lerPanorama,
  nomeDaGravidade, nomeDaSaude, oQueFalta, panoramaDaResposta, promptPanorama, quantoFalta, registroDoDia, registrosDepoisDoPanorama,
  sugestoesNaTela, textoDoPanorama,
} from "@/lib/panorama";
import { paraTextoPlano } from "@/lib/texto-rico";
import {
  type Categoria, type GravidadeDoRisco, type PanoramaDaTarefa, type PanoramaEstruturado, type Passo, type SaudeDoPanorama, type Tarefa,
  type TipoDeFalta, dataCurta, formatarDataHora,
} from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { IconeCopiar, SeloCopilot, useCopiado } from "./Copilot";
import { PassoDaTarefa } from "./Passos";
import { TextoRico } from "./Texto";

export type SecaoDoPanorama = "situacao" | "mudancas" | "marcos" | "pendencias" | "proximos" | "riscos" | "perguntas" | "mensagem";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const plano = (s: string) => paraTextoPlano(s).trim();
const curto = (s: string, max = 60) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

// ---------- saúde ----------

const VISUAL_DA_SAUDE: Record<SaudeDoPanorama, { variante: "sucesso" | "alerta" | "perigo"; Icone: typeof CircleCheck }> = {
  em_dia: { variante: "sucesso", Icone: CircleCheck },
  atencao: { variante: "alerta", Icone: TriangleAlert },
  risco: { variante: "perigo", Icone: OctagonAlert },
};

/** A saúde que a IA viu, com ícone próprio (dá para ler sem enxergar a cor). */
export function SeloSaude({ saude, className }: { saude: SaudeDoPanorama | null | undefined; className?: string }) {
  if (!saude) return null;
  const { variante, Icone } = VISUAL_DA_SAUDE[saude];
  return (
    <Badge variant={variante} data-slot="saude-panorama" data-saude={saude} className={className}>
      <Icone aria-hidden /> {nomeDaSaude(saude)}
    </Badge>
  );
}

const VARIANTE_DA_GRAVIDADE: Record<GravidadeDoRisco, "perigo" | "alerta" | "secondary"> = { alta: "perigo", media: "alerta", baixa: "secondary" };

// ---------- o que cabe numa linha ----------

/** "a situação, 3 marcos, 2 pendências e a mensagem": o que a prévia reconheceu. */
function oQueTem(e: PanoramaEstruturado): string {
  const partes = [
    e.situacao ? "a situação" : "",
    e.mudancas.length ? plural(e.mudancas.length, "mudança", "mudanças") : "",
    e.marcos.length ? plural(e.marcos.length, "marco", "marcos") : "",
    e.pendencias.length ? plural(e.pendencias.length, "item do que falta", "itens do que falta") : "",
    e.riscos.length ? plural(e.riscos.length, "risco", "riscos") : "",
    e.proximos.length ? plural(e.proximos.length, "sugestão", "sugestões") : "",
    e.perguntas.length ? plural(e.perguntas.length, "pergunta", "perguntas") : "",
    e.mensagem ? "a mensagem de status" : "",
  ].filter(Boolean);
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}` : partes[0] ?? "";
}

/**
 * Os números do cartão, cada um leva à parte dele na janela. "Falta" conta o que ainda falta de verdade: o
 * passo que já foi feito ou descartado depois do panorama sai da conta.
 */
function contagens(e: PanoramaEstruturado, falta: number): { secao: SecaoDoPanorama; texto: string }[] {
  return [
    { secao: "pendencias" as const, n: falta, texto: falta === 1 ? "falta 1" : `faltam ${falta}` },
    { secao: "riscos" as const, n: e.riscos.length, texto: plural(e.riscos.length, "risco", "riscos") },
    { secao: "proximos" as const, n: e.proximos.length, texto: plural(e.proximos.length, "sugestão", "sugestões") },
    { secao: "perguntas" as const, n: e.perguntas.length, texto: plural(e.perguntas.length, "pergunta", "perguntas") },
  ].filter((c) => c.n > 0);
}

function useCopiarComAviso() {
  const { toast } = useNexo();
  const [copiado, marcar] = useCopiado();
  const copiar = async (texto: string, aviso: string) => {
    if (await copiarTexto(texto)) {
      marcar();
      toast(aviso, "info");
    } else toast("Não consegui copiar. Selecione o texto e copie com Ctrl C.", "erro");
  };
  return [copiado, copiar] as const;
}

// ---------- o cartão da lateral ----------

export function CartaoPanorama({
  tarefa, aoAbrir, aoGerar,
}: {
  tarefa: Tarefa;
  aoAbrir: (secao?: SecaoDoPanorama) => void;
  aoGerar: () => void;
}) {
  const { dados } = useNexo();
  const p = tarefa.panoramaIA;
  const e = useMemo(() => estruturaDoPanorama(p), [p]);
  const pessoas = dados?.pessoas?.items;
  const numeros = useMemo(() => (e ? contagens(e, quantoFalta(oQueFalta(tarefa, e, pessoas ?? []))) : []), [e, tarefa, pessoas]);
  const [copiado, copiar] = useCopiarComAviso();

  // Sem panorama: uma linha só, com o convite (painel vazio ocupa uma linha, 3.12)
  if (!p) {
    return (
      <section data-slot="panorama-tarefa" data-estado="vazio" className="rounded-xl border bg-card elevado">
        <header className="flex min-h-10 items-center gap-2 px-3.5 py-1.5">
          <SeloCopilot className="size-5 [&_svg]:size-3" />
          <h3 className="min-w-0 flex-1 text-[13px] font-semibold tracking-tight">Panorama da IA</h3>
          <Dica texto="O Copilot monta a situação, o que falta, os riscos e a mensagem para o gestor, a partir da linha do tempo">
            <Button variant="outline" size="sm" onClick={aoGerar} data-slot="gerar-panorama"><Sparkles /> Gerar</Button>
          </Dica>
        </header>
      </section>
    );
  }

  const dia = dataLocal(p.geradoEm);
  const novos = registrosDepoisDoPanorama(tarefa, p);
  const resumo = e ? plano(e.situacao || e.motivo || e.mensagem) : plano(p.texto);
  return (
    <section data-slot="panorama-tarefa" data-estado={e ? "partes" : "texto"} data-saude={e?.saude ?? undefined} className="rounded-xl border bg-card superficie-destaque">
      <header className="flex min-h-10 items-center gap-2 border-b px-3.5 py-1.5">
        <SeloCopilot className="size-5 [&_svg]:size-3" />
        <div className="min-w-0 flex-1">
          <h3 className="text-[13px] leading-tight font-semibold tracking-tight">Panorama da IA</h3>
          <p className="text-xs leading-snug text-muted-foreground tabular-nums">{dataCurta(dia)} · {dataRelativa(dia)}</p>
        </div>
        <SeloSaude saude={e?.saude} />
      </header>
      <div className="flex flex-col gap-2.5 px-3.5 py-3">
        {resumo && (
          <button type="button" onClick={() => aoAbrir("situacao")} data-slot="resumo-panorama"
            className="rounded-md text-left text-[13px] leading-relaxed outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/35">
            <span className="line-clamp-5 texto-pre">{resumo}</span>
          </button>
        )}
        {numeros.length > 0 && (
          <div data-slot="contagens-panorama" className="flex flex-wrap gap-1.5">
            {numeros.map((c) => (
              <button key={c.secao} type="button" data-secao={c.secao} onClick={() => aoAbrir(c.secao)}
                className="inline-flex h-6 items-center rounded-md bg-muted px-2 text-xs font-medium text-muted-foreground tabular-nums outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/35">
                {c.texto}
              </button>
            ))}
          </div>
        )}
        {novos > 0 && (
          <div data-slot="panorama-desatualizado" className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg bg-alerta/12 px-2.5 py-1.5 text-xs text-alerta">
            <span className="min-w-0 flex-1 basis-40">
              {novos === 1 ? "1 registro novo" : `${novos} registros novos`} depois deste panorama.
            </span>
            <Button variant="outline" size="sm" onClick={aoGerar}><RefreshCw /> Gerar de novo</Button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" size="sm" onClick={() => aoAbrir()} data-slot="abrir-panorama">Abrir o panorama <ArrowRight /></Button>
          {e?.mensagem && (
            <Dica texto="Copiar a mensagem de status, pronta para o gestor">
              <Button variant="ghost" size="sm" data-slot="copiar-mensagem-panorama"
                onClick={() => copiar(plano(e.mensagem), "Mensagem de status copiada.")}>
                <IconeCopiar copiado={copiado} /> Copiar mensagem
              </Button>
            </Dica>
          )}
        </div>
      </div>
    </section>
  );
}

// ---------- a janela com o panorama inteiro ----------

function Parte({
  secao, titulo, icone, contagem, acoes, children, className,
}: {
  secao: SecaoDoPanorama; titulo: string; icone: ReactNode; contagem?: number; acoes?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <div data-secao={secao} className={cn("scroll-mt-3", className)}>
      <Painel titulo={titulo} icone={icone} contagem={contagem} acoes={acoes} corpoClassName="px-3.5 py-2.5">{children}</Painel>
    </div>
  );
}

/** O título de um grupo dentro de uma parte (rótulo em maiúsculas, como na linha do tempo). */
function Grupo({ titulo, n, children, className }: { titulo: string; n?: number; children: ReactNode; className?: string }) {
  return (
    <div className={cn("py-2.5 first:pt-0.5 last:pb-0.5", className)}>
      <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase sem-selecao">
        {titulo}
        {n !== undefined && <span className="tabular-nums opacity-80">{n}</span>}
      </p>
      {children}
    </div>
  );
}

const VISUAL_DA_FALTA: Record<Exclude<TipoDeFalta, "passo">, { Icone: typeof Hourglass; nome: string }> = {
  retorno: { Icone: Hourglass, nome: "Esperando retorno" },
  dependencia: { Icone: Link2, nome: "Depende de outra coisa" },
  outro: { Icone: CircleDashed, nome: "Ainda não é passo" },
};

const comQuemEsta = (responsavel: string) => (responsavel ? (passoEhMeu({ responsavel } as Passo) ? "com você" : `com ${responsavel}`) : "");

/** Um item que não é passo: o que é (pelo ícone), com quem está e para quando. `acao` é o que dá para fazer com ele. */
function ItemSolto({
  texto, responsavel, prazo, tipo, acao, slot = "item-panorama",
}: {
  texto: string; responsavel: string; prazo?: string | null; tipo?: Exclude<TipoDeFalta, "passo">; acao?: ReactNode; slot?: string;
}) {
  const visual = tipo ? VISUAL_DA_FALTA[tipo] : null;
  const comQuem = comQuemEsta(responsavel);
  return (
    <li data-slot={slot} data-tipo={tipo} className="flex items-start gap-2.5 py-1.5">
      {visual ? (
        <Dica texto={visual.nome}>
          <span className="inline-flex size-[18px] shrink-0 items-center justify-center text-muted-foreground"><visual.Icone aria-label={visual.nome} className="size-3.5" /></span>
        </Dica>
      ) : (
        // a mesma coluna da caixa do passo (18px): os textos das três listas ficam alinhados
        <span aria-hidden className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center"><span className="size-1.5 rounded-full bg-muted-foreground/50" /></span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-[13px] leading-snug [overflow-wrap:anywhere]">{plano(texto)}</p>
        {(comQuem || prazo) && (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            {comQuem && <span>{comQuem}</span>}
            <PrazoTag prazo={prazo} />
          </p>
        )}
      </div>
      {acao}
    </li>
  );
}

/** O que dá para fazer com um item que pode virar passo: virar, ou ver o passo que ele já é. */
function AcaoDoItem({ destino, podeVirar, aoVirar, aoIrPara }: { destino: DestinoDoPasso; podeVirar: boolean; aoVirar: () => void; aoIrPara: (registroId: string) => void }) {
  if (destino?.estado === "aberto")
    return (
      <Dica texto="Já está em aberto na tarefa. Clique para ver o registro.">
        <Button variant="ghost" size="sm" data-slot="ja-e-passo" className="shrink-0 text-sucesso hover:text-sucesso" onClick={() => aoIrPara(destino.registro.id)}>
          <Check /> Já é passo
        </Button>
      </Dica>
    );
  if (destino?.estado === "feito")
    return <span data-slot="passo-feito" className="inline-flex h-7 shrink-0 items-center gap-1 px-2 text-xs font-medium text-sucesso"><CircleCheck className="size-3.5" aria-hidden /> Feito</span>;
  if (destino?.estado === "descartado")
    return <span data-slot="passo-descartado-no-panorama" className="inline-flex h-7 shrink-0 items-center gap-1 px-2 text-xs font-medium text-muted-foreground"><CircleSlash className="size-3.5" aria-hidden /> {destino.passo.movidoPara ? "Em outra tarefa" : "Descartado"}</span>;
  if (!podeVirar) return null;
  return (
    <Dica texto="Cria este passo na tarefa (vai para Pendências)">
      <Button variant="outline" size="sm" data-slot="virar-passo" className="shrink-0" onClick={aoVirar}><ListPlus /> Virar passo</Button>
    </Dica>
  );
}

/**
 * "O que falta" do panorama em uso: o que é passo aparece como o passo de verdade (dá para concluir, mudar o
 * texto, o responsável e o prazo ali mesmo), separado do que se espera de alguém e do que ainda não é passo.
 * Só este último oferece "Virar passo": é o que impede o panorama de criar passo repetido.
 */
function OQueFaltaAgora({
  tarefa, itens, aoVirar, aoIrPara,
}: {
  tarefa: Tarefa; itens: ReturnType<typeof oQueFalta>;
  aoVirar: (item: FaltaNaTela["item"]) => void; aoIrPara: (registroId: string) => void;
}) {
  const [maisAberto, setMaisAberto] = useState(false);
  const { passos, esperas, semPasso, naoCitados } = itens;
  const emAberto = passos.filter((f) => f.destino?.estado === "aberto").length;
  return (
    <div data-slot="o-que-falta" className="divide-y">
      {passos.length > 0 && (
        <Grupo titulo="Passos da tarefa" n={emAberto}>
          <div className="flex flex-col">
            {passos.map((f) => {
              const d = f.destino!;
              return d.estado === "descartado" ? (
                <div key={f.chave} data-slot="passo-descartado-no-panorama" className="flex items-start gap-2.5 py-1">
                  <CircleSlash aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <p className="min-w-0 flex-1 text-[13px] leading-snug text-muted-foreground">
                    <span className="line-through decoration-muted-foreground/50">{d.passo.texto}</span>
                    <span className="ml-1.5 text-xs">{d.passo.movidoPara ? "foi para outra tarefa" : "descartado"}</span>
                  </p>
                </div>
              ) : (
                <PassoDaTarefa key={f.chave} tarefaId={tarefa.id} registro={d.registro} passo={d.passo} aoVer={() => aoIrPara(d.registro.id)} />
              );
            })}
          </div>
        </Grupo>
      )}
      {esperas.length > 0 && (
        <Grupo titulo="Esperando" n={esperas.length}>
          <ul className="flex flex-col">
            {esperas.map((f) => (
              <ItemSolto key={f.chave} slot="falta-espera" texto={f.item.texto} responsavel={f.item.responsavel} prazo={f.item.prazo} tipo={f.tipo as "retorno" | "dependencia"} />
            ))}
          </ul>
        </Grupo>
      )}
      {semPasso.length > 0 && (
        <Grupo titulo="Ainda não é passo" n={semPasso.length}>
          <ul className="flex flex-col">
            {semPasso.map((f) => (
              <ItemSolto key={f.chave} slot="falta-sem-passo" texto={f.item.texto} responsavel={f.item.responsavel} prazo={f.item.prazo} tipo="outro"
                acao={<AcaoDoItem destino={null} podeVirar aoVirar={() => aoVirar(f.item)} aoIrPara={aoIrPara} />} />
            ))}
          </ul>
        </Grupo>
      )}
      {naoCitados.length > 0 && (
        <Collapsible open={maisAberto} onOpenChange={setMaisAberto} data-slot="passos-nao-citados" className="pt-2 last:pb-0">
          <CollapsibleTrigger asChild>
            <button type="button"
              className="group/mais -ml-1.5 inline-flex min-h-6 items-center gap-1 rounded-md px-1.5 text-left text-xs font-medium text-muted-foreground outline-none sem-selecao hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/35">
              <ChevronRight className="size-3.5 shrink-0 transition-transform duration-200 group-data-[state=open]/mais:rotate-90" />
              {naoCitados.length === 1 ? "Mais 1 passo em aberto que este panorama não citou" : `Mais ${naoCitados.length} passos em aberto que este panorama não citou`}
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="mt-1 flex flex-col">
              <AnimatePresence initial={false}>
                {naoCitados.map(({ registro, passo }) => (
                  <LinhaDePasso key={passo.id}>
                    <PassoDaTarefa tarefaId={tarefa.id} registro={registro} passo={passo} aoVer={() => aoIrPara(registro.id)} />
                  </LinhaDePasso>
                ))}
              </AnimatePresence>
            </div>
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}

export function JanelaPanorama({
  tarefa, aberto, fechar, aoGerar, aoIrPara, secao,
}: {
  tarefa: Tarefa;
  aberto: boolean;
  fechar: () => void;
  aoGerar: () => void;
  /** Leva a linha do tempo até o registro (a janela fecha antes). */
  aoIrPara: (registroId: string) => void;
  /** A parte que a janela mostra primeiro (o cartão da lateral abre na parte clicada). */
  secao?: SecaoDoPanorama;
}) {
  const { dados, atualizarComVolta, toast } = useNexo();
  const todos = useMemo(
    () => [tarefa.panoramaIA, ...(tarefa.panoramasAnteriores ?? [])].filter((p): p is PanoramaDaTarefa => !!p),
    [tarefa.panoramaIA, tarefa.panoramasAnteriores],
  );
  const [qual, setQual] = useState(0);
  useEffect(() => {
    if (aberto) setQual(0);
  }, [aberto]);
  const p = todos[qual] ?? null;
  const e = useMemo(() => estruturaDoPanorama(p), [p]);
  const atual = qual === 0;
  const novos = atual ? registrosDepoisDoPanorama(tarefa, p) : 0;
  const [copiadoTudo, copiar] = useCopiarComAviso();
  const [copiadoMensagem, copiarMensagem] = useCopiarComAviso();
  const [copiadoPerguntas, copiarPerguntas] = useCopiarComAviso();

  // abre na parte pedida (o cartão manda a parte que foi clicada)
  useEffect(() => {
    if (!aberto || !secao) return;
    const relogio = setTimeout(() => {
      document.querySelector(`[data-slot=janela-panorama] [data-secao=${secao}]`)?.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 120);
    return () => clearTimeout(relogio);
  }, [aberto, secao]);

  const irPara = (registroId: string) => {
    fechar();
    // a janela fecha com animação: só depois a linha do tempo rola até o registro
    setTimeout(() => aoIrPara(registroId), 180);
  };

  const pessoas = useMemo(() => dados?.pessoas?.items ?? [], [dados?.pessoas?.items]);
  // o que falta e as sugestões, conferidos com a tarefa de agora (só no panorama em uso: o anterior fica como era)
  const falta = useMemo(() => (e && atual ? oQueFalta(tarefa, e, pessoas) : null), [e, atual, tarefa, pessoas]);
  const sugestoes = useMemo(() => (e && atual ? sugestoesNaTela(tarefa, e, pessoas) : []), [e, atual, tarefa, pessoas]);
  const virar = async (item: { texto: string; responsavel: string }) => {
    if (comPassoDoPanorama(tarefa, item, pessoas) === tarefa) {
      toast("Esse passo já está em aberto na tarefa.", "info");
      return;
    }
    await atualizarComVolta(tarefa.id, (t) => comPassoDoPanorama(t, item, pessoas), `Passo criado: “${curto(plano(item.texto))}”.`);
  };

  if (!p) return null;
  const dia = dataLocal(p.geradoEm);
  const opcoes = todos.map((x, i) => ({ valor: String(i), rotulo: `${i === 0 ? "Atual" : "Anterior"}, de ${dataCurta(dataLocal(x.geradoEm))}` }));

  return (
    <Modal
      titulo="Panorama da tarefa"
      descricao={<span className="line-clamp-1">{tarefa.titulo}</span>}
      aberto={aberto}
      fechar={fechar}
      className="max-w-[1080px]"
      rodape={<Button variant="outline" onClick={fechar}>Fechar</Button>}
    >
      {/* a janela tem campos (o responsável e o prazo de cada passo), mas abre para ler: o foco fica nela, não no primeiro botão */}
      <div data-slot="janela-panorama" data-atual={atual || undefined} data-foco-inicial tabIndex={-1} className="flex flex-col gap-4 outline-none">
        {/* topo: saúde, de quando é e o que dá para fazer */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {e?.saude && <SeloSaude saude={e.saude} className="h-6 px-2 text-[13px] [&_svg]:size-3.5" />}
          <p className="text-xs text-muted-foreground tabular-nums">
            Gerado {dataRelativa(dia)}, em {formatarDataHora(p.geradoEm)}
            {typeof p.registros === "number" && ` · com ${plural(p.registros, "registro", "registros")} na linha do tempo`}
          </p>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            {todos.length > 1 && (
              <Seletor size="sm" aria-label="Qual panorama ver" className="h-7 w-[190px] text-xs" valor={String(qual)} aoMudar={(v) => setQual(Number(v))} opcoes={opcoes} />
            )}
            <Dica texto="Copiar o panorama inteiro em texto simples, para e-mail ou Teams">
              <Button variant="outline" size="sm" data-slot="copiar-panorama"
                onClick={() => copiar(e ? textoDoPanorama(e, { titulo: tarefa.titulo, geradoEm: p.geradoEm }) : plano(p.texto), "Panorama copiado.")}>
                <IconeCopiar copiado={copiadoTudo} /> Copiar tudo
              </Button>
            </Dica>
            <Button size="sm" onClick={aoGerar} data-slot="gerar-de-novo"><RefreshCw /> Gerar de novo</Button>
          </div>
        </div>

        {e?.motivo && <p data-slot="motivo-panorama" className="-mt-2 text-[13px] leading-relaxed text-muted-foreground">{plano(e.motivo)}</p>}

        {!atual && (
          <div data-slot="panorama-anterior" className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            <History className="size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">Você está vendo um panorama anterior, de {dataCurta(dia)}. Ele fica guardado como estava.</span>
            <Button variant="outline" size="sm" onClick={() => setQual(0)}>Ver o atual</Button>
          </div>
        )}
        {novos > 0 && (
          <div data-slot="panorama-desatualizado" className="flex flex-wrap items-center gap-2 rounded-lg bg-alerta/12 px-3 py-2 text-xs text-alerta">
            <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">
              {novos === 1 ? "1 registro entrou" : `${novos} registros entraram`} na linha do tempo depois deste panorama. Gere de novo para ele contar com {novos === 1 ? "ele" : "eles"}.
            </span>
          </div>
        )}

        {!e ? (
          // guardado como texto: de antes do formato novo, ou o Copilot não seguiu o formato
          <>
            <p data-slot="panorama-como-texto" className="flex gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
              <CircleHelp className="mt-px size-3.5 shrink-0" aria-hidden />
              Este panorama foi guardado como texto, sem as partes separadas. Gere de novo para ver a saúde, as pendências e as sugestões cada uma no seu lugar.
            </p>
            <TextoRico texto={p.texto} className="text-[13px]" />
          </>
        ) : (
          <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            {/* esquerda: entender (a história, o que pode dar errado, o que não se sabe) */}
            <div className="flex min-w-0 flex-col gap-4">
              {e.situacao && (
                <Parte secao="situacao" titulo="Situação atual" icone={<Waypoints />}>
                  <TextoRico texto={e.situacao} className="text-[13px] leading-relaxed" />
                </Parte>
              )}
              {e.mudancas.length > 0 && (
                <Parte secao="mudancas" titulo="O que mudou desde o anterior" icone={<History />} contagem={e.mudancas.length}>
                  <ul className="flex flex-col gap-1.5">
                    {e.mudancas.map((m) => (
                      <li key={m} className="flex gap-2 text-[13px] leading-snug">
                        <span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full bg-primary/60" />{plano(m)}
                      </li>
                    ))}
                  </ul>
                </Parte>
              )}
              {e.marcos.length > 0 && (
                <Parte secao="marcos" titulo="Marcos" icone={<Milestone />} contagem={e.marcos.length}>
                  <ol data-slot="marcos-panorama" className="relative ml-1 flex flex-col gap-3 border-l py-1 pl-4">
                    {e.marcos.map((m) => {
                      const r = registroDoDia(tarefa, m.data);
                      return (
                        <li key={`${m.data}-${m.texto}`} className="relative">
                          <span aria-hidden className="absolute top-[5px] -left-[21px] size-2.5 rounded-full border-2 border-card bg-primary-solido" />
                          <p className="text-xs font-medium text-muted-foreground tabular-nums">{m.data ? dataCurta(m.data) : "Sem data"}</p>
                          <p className="text-[13px] leading-snug">{plano(m.texto)}</p>
                          {r && (
                            <button type="button" data-slot="ver-marco" onClick={() => irPara(r.id)}
                              className="mt-0.5 inline-flex items-center gap-1 rounded-sm text-xs font-medium text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50">
                              Ver na linha do tempo <ArrowRight className="size-3" />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </Parte>
              )}
              {e.riscos.length > 0 && (
                <Parte secao="riscos" titulo="Riscos" icone={<ShieldAlert />} contagem={e.riscos.length}>
                  <ul className="flex flex-col gap-2">
                    {e.riscos.map((r) => (
                      <li key={r.texto} data-slot="risco-panorama" data-gravidade={r.gravidade ?? undefined} className="flex items-start gap-2 text-[13px] leading-snug">
                        {r.gravidade
                          ? <Badge variant={VARIANTE_DA_GRAVIDADE[r.gravidade]} className="mt-px w-12 justify-center">{nomeDaGravidade(r.gravidade)}</Badge>
                          : <span aria-hidden className="mt-[7px] ml-1 size-1.5 shrink-0 rounded-full bg-muted-foreground/50" />}
                        <span className="min-w-0 flex-1">{plano(r.texto)}</span>
                      </li>
                    ))}
                  </ul>
                </Parte>
              )}
              {e.perguntas.length > 0 && (
                <Parte secao="perguntas" titulo="Perguntas em aberto" icone={<CircleHelp />} contagem={e.perguntas.length}
                  acoes={
                    <Dica texto="Copiar as perguntas, uma por linha">
                      <Button variant="ghost" size="sm" data-slot="copiar-perguntas" onClick={() => copiarPerguntas(e.perguntas.map((q) => `- ${plano(q)}`).join("\n"), "Perguntas copiadas.")}>
                        <IconeCopiar copiado={copiadoPerguntas} /> Copiar
                      </Button>
                    </Dica>
                  }>
                  <ul className="flex flex-col gap-1.5">
                    {e.perguntas.map((q) => (
                      <li key={q} className="flex gap-2 text-[13px] leading-snug">
                        <CircleHelp aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />{plano(q)}
                      </li>
                    ))}
                  </ul>
                </Parte>
              )}
            </div>

            {/* direita: o que fazer */}
            <div className="flex min-w-0 flex-col gap-4">
              {e.mensagem && (
                <Parte secao="mensagem" titulo="Mensagem de status" icone={<MessageSquareText />}
                  acoes={
                    <Button variant="ghost" size="sm" data-slot="copiar-mensagem" onClick={() => copiarMensagem(plano(e.mensagem), "Mensagem de status copiada.")}>
                      <IconeCopiar copiado={copiadoMensagem} /> Copiar
                    </Button>
                  }>
                  <div data-slot="mensagem-panorama" className="rounded-lg bg-muted/60 px-3 py-2.5">
                    <TextoRico texto={e.mensagem} className="text-[13px] leading-relaxed" />
                  </div>
                </Parte>
              )}
              {atual && falta ? (
                (e.pendencias.length > 0 || falta.naoCitados.length > 0) && (
                  <Parte secao="pendencias" titulo="O que falta" icone={<ListTodo />} contagem={quantoFalta(falta)}>
                    <OQueFaltaAgora tarefa={tarefa} itens={falta} aoVirar={virar} aoIrPara={irPara} />
                  </Parte>
                )
              ) : e.pendencias.length > 0 && (
                // panorama anterior: fica como foi guardado, sem conferir com a tarefa de agora
                <Parte secao="pendencias" titulo="O que faltava" icone={<ListTodo />} contagem={e.pendencias.length}>
                  <ul className="flex flex-col">
                    {e.pendencias.map((x) => (
                      <ItemSolto key={x.texto} texto={x.texto} responsavel={x.responsavel} prazo={x.prazo} tipo={x.tipo && x.tipo !== "passo" ? x.tipo : undefined} />
                    ))}
                  </ul>
                </Parte>
              )}
              {e.proximos.length > 0 && (
                <Parte secao="proximos" titulo="Sugestões do Copilot" icone={<Lightbulb />} contagem={e.proximos.length}>
                  {atual && (
                    <p className="mb-1 text-xs leading-relaxed text-muted-foreground">
                      Ideias novas, além do que já está em aberto. Aproveite as que fizerem sentido.
                    </p>
                  )}
                  <ul className="flex flex-col">
                    {atual
                      ? sugestoes.map((x) => (
                        <ItemSolto key={x.chave} slot="sugestao-panorama" texto={x.item.texto} responsavel={x.item.responsavel}
                          acao={<AcaoDoItem destino={x.destino} podeVirar aoVirar={() => virar(x.item)} aoIrPara={irPara} />} />
                      ))
                      : e.proximos.map((x) => <ItemSolto key={x.texto} slot="sugestao-panorama" texto={x.texto} responsavel={x.responsavel} />)}
                  </ul>
                </Parte>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

// ---------- gerar: copiar o prompt e colar a resposta ----------

/** "2 dos 3 itens do que falta já são passos da tarefa": o que os códigos da resposta ligaram. */
function oQueLigou(e: PanoramaEstruturado): string {
  const ligados = e.pendencias.filter((x) => x.passo).length;
  if (!ligados) return "";
  return ligados === e.pendencias.length
    ? (ligados === 1 ? " O item do que falta é um passo que já está na tarefa." : ` Os ${ligados} itens do que falta são passos que já estão na tarefa.`)
    : ` ${ligados} ${ligados === 1 ? "é um passo que já está" : "são passos que já estão"} na tarefa.`;
}

function PreviaDoPanorama({ leitura }: { leitura: LeituraDoPanorama }) {
  if (!leitura.ok) {
    return (
      <p role="alert" data-slot="previa-panorama" data-ok="nao" className="flex gap-2 rounded-lg bg-destructive/10 px-2.5 py-2 text-xs leading-relaxed text-destructive">
        <OctagonAlert className="mt-px size-3.5 shrink-0" aria-hidden /> {leitura.erro}
      </p>
    );
  }
  const e = leitura.estrutura;
  return (
    <div role="status" data-slot="previa-panorama" data-ok="sim" data-formato={leitura.formato ?? undefined} className="flex flex-col gap-1.5">
      {e ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-sucesso/10 px-2.5 py-2 text-xs leading-relaxed text-foreground">
          <CircleCheck className="size-3.5 shrink-0 text-sucesso" aria-hidden />
          <SeloSaude saude={e.saude} />
          <span className="min-w-0 flex-1 basis-56">
            Reconheci {oQueTem(e)}.{oQueLigou(e)}{" "}
            <span className="text-muted-foreground">{leitura.formato === "json" ? "Veio no formato do Nexo." : "Veio por títulos (o formato antigo): li pelos nomes das partes."}</span>
          </span>
        </p>
      ) : null}
      {leitura.avisos.map((a) => (
        <p key={a} className="flex gap-2 rounded-lg bg-alerta/12 px-2.5 py-1.5 text-xs leading-relaxed text-alerta">
          <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden /> {a}
        </p>
      ))}
    </div>
  );
}

export function GerarPanorama({
  tarefa, cat, aberto, fechar, aoGuardar,
}: {
  tarefa: Tarefa; cat?: Categoria; aberto: boolean; fechar: () => void;
  /** Depois de guardar (a página abre a janela com o panorama novo). */
  aoGuardar?: () => void;
}) {
  const { dados, atualizarTarefa, toast } = useNexo();
  const hoje = useHoje();
  const montado = useMemo(
    () => (aberto ? promptPanorama(tarefa, cat, { tarefas: dados?.tarefas ?? [], links: dados?.links.items ?? [], hoje }) : null),
    [aberto, tarefa, cat, dados?.tarefas, dados?.links.items, hoje],
  );
  const encurtou = montado && (montado.resumidos || montado.omitidos)
    ? ` Para caber no Copilot, ${[
        montado.resumidos ? plural(montado.resumidos, "registro antigo foi só com o resumo", "registros antigos foram só com o resumo") : "",
        montado.omitidos ? plural(montado.omitidos, "ficou de fora", "ficaram de fora") : "",
      ].filter(Boolean).join(" e ")}.`
    : "";
  return (
    <PromptModal
      aberto={aberto}
      fechar={fechar}
      titulo={tarefa.panoramaIA ? "Gerar o panorama de novo" : "Gerar o panorama"}
      explicacao={`O prompt leva a linha do tempo inteira, os passos em aberto e o que a tarefa espera. O Copilot responde num bloco de código: use o botão de copiar dele e cole aqui.${encurtou}${tarefa.panoramaIA ? " O panorama de agora fica guardado como anterior." : ""}`}
      prompt={montado?.prompt ?? ""}
      placeholder="Cole aqui a resposta do Copilot: o bloco de código, ou a resposta inteira"
      analisar={(r) => {
        const leitura = lerPanorama(r, tarefa, dados?.pessoas?.items ?? []);
        return { podeSalvar: leitura.ok, conteudo: <PreviaDoPanorama leitura={leitura} /> };
      }}
      rotuloSalvar="Guardar panorama"
      aoSalvarResposta={async (texto) => {
        const r = await atualizarTarefa(tarefa.id, (t) => comPanorama(t, panoramaDaResposta(t, texto)));
        if (r) {
          toast("Panorama guardado.", "ok");
          aoGuardar?.();
        }
        return r;
      }}
    />
  );
}

