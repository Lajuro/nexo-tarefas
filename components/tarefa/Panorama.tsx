"use client";

// O panorama da tarefa na tela (3.26). Três peças:
//   CartaoPanorama: o resumo no topo da lateral (saúde, situação, quantos itens, a mensagem para copiar);
//   JanelaPanorama: o panorama inteiro, cada parte no seu lugar, com "Virar passo" e os panoramas anteriores;
//   GerarPanorama: copiar o prompt e colar a resposta, com a prévia do que foi reconhecido enquanto cola.
// A lógica (prompt, leitura da resposta, Markdown, virar passo) está em lib/panorama.ts.

import { type ReactNode, useEffect, useMemo, useState } from "react";
import {
  ArrowRight, Check, CircleCheck, CircleHelp, Flag, History, ListPlus, ListTodo, MessageSquareText, Milestone, OctagonAlert,
  RefreshCw, ShieldAlert, Sparkles, TriangleAlert, Waypoints,
} from "lucide-react";
import { useNexo } from "@/components/Provider";
import { PromptModal } from "@/components/PromptModal";
import { Modal, Painel, PrazoTag, copiarTexto } from "@/components/comum";
import { useHoje } from "@/components/useHoje";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/diversos";
import { Dica } from "@/components/ui/popover";
import { Seletor } from "@/components/ui/select";
import { dataLocal, dataRelativa, passoEhMeu } from "@/lib/lembretes";
import {
  type LeituraDoPanorama, comPanorama, comPassoDoPanorama, estruturaDoPanorama, lerPanorama, nomeDaGravidade, nomeDaSaude,
  panoramaDaResposta, passoCorrespondente, promptPanorama, registroDoDia, registrosDepoisDoPanorama, textoDoPanorama,
} from "@/lib/panorama";
import { paraTextoPlano } from "@/lib/texto-rico";
import {
  type Categoria, type GravidadeDoRisco, type PanoramaDaTarefa, type PanoramaEstruturado, type Passo, type SaudeDoPanorama, type Tarefa,
  dataCurta, formatarDataHora,
} from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { IconeCopiar, SeloCopilot, useCopiado } from "./Copilot";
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
    e.pendencias.length ? plural(e.pendencias.length, "pendência", "pendências") : "",
    e.riscos.length ? plural(e.riscos.length, "risco", "riscos") : "",
    e.proximos.length ? plural(e.proximos.length, "sugestão de passo", "sugestões de passo") : "",
    e.perguntas.length ? plural(e.perguntas.length, "pergunta", "perguntas") : "",
    e.mensagem ? "a mensagem de status" : "",
  ].filter(Boolean);
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}` : partes[0] ?? "";
}

/** Os números do cartão, cada um leva à parte dele na janela. */
function contagens(e: PanoramaEstruturado): { secao: SecaoDoPanorama; texto: string }[] {
  return [
    { secao: "pendencias" as const, n: e.pendencias.length, texto: plural(e.pendencias.length, "pendência", "pendências") },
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
  const p = tarefa.panoramaIA;
  const e = useMemo(() => estruturaDoPanorama(p), [p]);
  const [copiado, copiar] = useCopiarComAviso();

  // Sem panorama: uma linha só, com o convite (painel vazio ocupa uma linha, 3.12)
  if (!p) {
    return (
      <section data-slot="panorama-tarefa" data-estado="vazio" className="rounded-xl border bg-card shadow-xs">
        <header className="flex min-h-10 items-center gap-2 px-3.5 py-1.5">
          <SeloCopilot className="size-5 [&_svg]:size-3" />
          <h3 className="min-w-0 flex-1 text-[13px] font-semibold tracking-tight">Panorama da IA</h3>
          <Dica texto="O Copilot monta a situação, as pendências, os riscos e a mensagem para o gestor, a partir da linha do tempo">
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
    <section data-slot="panorama-tarefa" data-estado={e ? "partes" : "texto"} data-saude={e?.saude ?? undefined} className="rounded-xl border bg-card shadow-xs">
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
        {e && contagens(e).length > 0 && (
          <div data-slot="contagens-panorama" className="flex flex-wrap gap-1.5">
            {contagens(e).map((c) => (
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

/** Pendência ou sugestão: o texto, com quem está, e o que dá para fazer com ela na tarefa. */
function ItemDeAcao({
  texto, responsavel, prazo, tarefa, podeVirar, aoVirar, aoIrPara,
}: {
  texto: string; responsavel: string; prazo?: string | null; tarefa: Tarefa;
  podeVirar: boolean; aoVirar: () => void; aoIrPara: (registroId: string) => void;
}) {
  const { dados } = useNexo();
  const corresp = passoCorrespondente(tarefa, { texto, responsavel }, dados?.pessoas?.items ?? []);
  const comQuem = responsavel ? (passoEhMeu({ responsavel } as Passo) ? "com você" : `com ${responsavel}`) : "";
  return (
    <li data-slot="item-panorama" data-ja-e-passo={corresp ? "" : undefined} className="flex items-start gap-2.5 py-2 first:pt-0.5 last:pb-0.5">
      <span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full bg-muted-foreground/50" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] leading-snug">{plano(texto)}</p>
        {(comQuem || prazo) && (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            {comQuem && <span>{comQuem}</span>}
            <PrazoTag prazo={prazo} />
          </p>
        )}
      </div>
      {corresp ? (
        <Dica texto="Já está em aberto na tarefa. Clique para ver o registro.">
          <Button variant="ghost" size="sm" data-slot="ja-e-passo" className="shrink-0 text-sucesso hover:text-sucesso" onClick={() => aoIrPara(corresp.registro.id)}>
            <Check /> Já é passo
          </Button>
        </Dica>
      ) : podeVirar ? (
        <Dica texto="Cria este passo na tarefa (vai para Pendências)">
          <Button variant="outline" size="sm" data-slot="virar-passo" className="shrink-0" onClick={aoVirar}><ListPlus /> Virar passo</Button>
        </Dica>
      ) : null}
    </li>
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

  const pessoas = dados?.pessoas?.items ?? [];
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
      <div data-slot="janela-panorama" data-atual={atual || undefined} className="flex flex-col gap-4">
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
              {e.pendencias.length > 0 && (
                <Parte secao="pendencias" titulo="Pendências" icone={<ListTodo />} contagem={e.pendencias.length}>
                  <ul className="divide-y">
                    {e.pendencias.map((x) => (
                      <ItemDeAcao key={x.texto} texto={x.texto} responsavel={x.responsavel} prazo={x.prazo} tarefa={tarefa}
                        podeVirar={atual} aoVirar={() => virar(x)} aoIrPara={irPara} />
                    ))}
                  </ul>
                </Parte>
              )}
              {e.proximos.length > 0 && (
                <Parte secao="proximos" titulo="Próximos passos sugeridos" icone={<Flag />} contagem={e.proximos.length}>
                  <ul className="divide-y">
                    {e.proximos.map((x) => (
                      <ItemDeAcao key={x.texto} texto={x.texto} responsavel={x.responsavel} tarefa={tarefa}
                        podeVirar={atual} aoVirar={() => virar(x)} aoIrPara={irPara} />
                    ))}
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
            Reconheci {oQueTem(e)}.{" "}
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
        const leitura = lerPanorama(r);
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

