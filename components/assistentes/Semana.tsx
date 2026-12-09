"use client";

// Planejar a semana com o Copilot (3.35). O prompt leva os dias de trabalho (com os compromissos da rotina e o
// tempo livre de cada um) e as tarefas abertas; a resposta distribui o foco pelos dias. Na prévia, cada tarefa
// pode trocar de dia ou sair. Aplicar grava o foco (`focoEm`, o mesmo campo do foco de hoje) no dia de cada uma;
// o texto do plano (o que fazer e por quê) fica guardado neste navegador, para consultar durante a semana.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Clock3, Copy, Sparkles, Target, TriangleAlert } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { Modal, PontoCor, PrazoTag, copiarTexto } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { Segmentado } from "@/components/ui/controles";
import { Badge } from "@/components/ui/diversos";
import { Seletor } from "@/components/ui/select";
import { plural } from "@/lib/assistente";
import { lerJornada } from "@/lib/jornada";
import { usePref } from "@/lib/preferencias";
import {
  type FocoPlanejado, type PlanoDaSemana, type PromptDaSemana, type QualSemana,
  comFocoPlanejado, diasParaPlanejar, lerSemana, nomeDoDia, normalizarPlanoDaSemana, planoAplicado, planoVale, promptSemana, semanaSugerida, textoDoPlano,
} from "@/lib/semana";
import { type Tarefa, STATUS_ABERTOS, dataCurta, hojeISO } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { pedirAssistente } from "./evento";
import { GrupoDaPrevia, ItemDaPrevia, JanelaDoAssistente, MotivoDoCopilot, useAplicarEmTarefas, useMarcadas } from "./Janela";

/** O plano da semana guardado neste navegador (só o que ainda fala de dias que não passaram). */
export function usePlanoDaSemana() {
  const [bruto, definir] = usePref<unknown>("planoDaSemana", null);
  const plano = useMemo(() => normalizarPlanoDaSemana(bruto), [bruto]);
  const hoje = hojeISO();
  return { plano: planoVale(plano, hoje) ? plano : null, guardar: (p: PlanoDaSemana | null) => definir(p) };
}

const rotuloDoDia = (data: string, hoje: string) => (data === hoje ? "Hoje" : nomeDoDia(data).replace("-feira", ""));
const comMaiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function JanelaSemana({ aberto, fechar }: { aberto: boolean; fechar: () => void }) {
  const { dados, dadosAtuais, toast } = useNexo();
  const aplicarEmTarefas = useAplicarEmTarefas();
  const { guardar } = usePlanoDaSemana();
  const hoje = hojeISO();
  const [qual, setQual] = useState<QualSemana>("esta");
  const [base, setBase] = useState<PromptDaSemana | null>(null);
  const [resposta, setResposta] = useState("");
  /** O dia de cada foco, quando o usuário trocou o que o Copilot propôs. */
  const [dias, setDias] = useState<Record<string, string>>({});
  const [aplicando, setAplicando] = useState(false);
  const marc = useMarcadas();

  function montar(q: QualSemana) {
    const d = dadosAtuais();
    if (!d) return;
    const j = lerJornada(d.jornada);
    setBase(promptSemana(d.tarefas, d.categorias.items, j, diasParaPlanejar(hoje, j, q), hoje));
    setResposta("");
    setDias({});
    marc.definir([]);
  }
  useEffect(() => {
    if (!aberto) return;
    const d = dadosAtuais();
    const q = d ? semanaSugerida(hoje, lerJornada(d.jornada)) : "esta";
    setQual(q);
    montar(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  const tarefasDeAgora = dados?.tarefas;
  const leitura = useMemo(
    () => (base && resposta.trim() ? lerSemana(resposta, base.base, tarefasDeAgora ?? [], base.prompt) : null),
    [base, resposta, tarefasDeAgora],
  );
  function mudarResposta(texto: string) {
    setResposta(texto);
    const l = base && texto.trim() ? lerSemana(texto, base.base, dadosAtuais()?.tarefas ?? [], base.prompt) : null;
    marc.definir(l?.ok ? l.focos.map((f) => f.chave) : []);
    setDias({});
  }

  const tarefa = (id: string) => tarefasDeAgora?.find((t) => t.id === id);
  const cor = (t?: Tarefa) => dados?.categorias.items.find((c) => c.id === t?.categoriaId)?.cor;
  const diaDe = (f: FocoPlanejado) => dias[f.chave] ?? f.data;
  const focos = leitura?.ok ? leitura.focos : [];
  const escolhidos = focos.filter((f) => marc.tem(f.chave));
  const osDias = base?.base.dias ?? [];
  const opcoesDeDia = osDias.map((d) => ({ valor: d, rotulo: `${comMaiuscula(rotuloDoDia(d, hoje))}, ${dataCurta(d)}` }));
  const nTarefas = base?.base.tarefas.length ?? 0;
  const pronto = osDias.length > 0 && nTarefas > 0;

  async function aplicar() {
    if (!leitura?.ok || !base || !escolhidos.length || aplicando) return;
    setAplicando(true);
    const aplicados = escolhidos.map((f) => ({ foco: f, data: diaDe(f) }));
    const r = await aplicarEmTarefas(
      aplicados.map(({ foco, data }) => ({ id: foco.tarefaId, fn: (t: Tarefa) => comFocoPlanejado(t, data) })),
      `Semana planejada: ${plural(aplicados.length, "tarefa com foco marcado", "tarefas com foco marcado")}.`,
    );
    setAplicando(false);
    if (r.falhas) {
      toast(r.falhas === 1 ? "Uma tarefa não pôde ser gravada. Tente aplicar de novo." : `${r.falhas} tarefas não puderam ser gravadas. Tente aplicar de novo.`, "erro");
      return;
    }
    guardar(planoAplicado(leitura, base.base, aplicados));
    if (!r.feitas) toast("O plano foi guardado. As tarefas já estavam com o foco nesses dias.", "ok");
    fechar();
  }

  return (
    <JanelaDoAssistente
      aberto={aberto} fechar={fechar} slot="planejar-semana"
      titulo="Planejar a semana com o Copilot"
      descricao="O Copilot distribui o foco pelos dias, olhando prazos, prioridade, o que está esperando alguém e o tempo livre da sua rotina."
      antes={[{
        titulo: "Quais dias?",
        feito: osDias.length > 0,
        conteudo: (
          <>
            <Segmentado aria-label="Qual semana planejar" valor={qual} tamanho="sm"
              aoMudar={(q) => { setQual(q); montar(q); }}
              opcoes={[{ valor: "esta", rotulo: "Esta semana" }, { valor: "proxima", rotulo: "Semana que vem" }]} />
            <p className="mt-1.5 text-xs leading-snug text-muted-foreground" data-slot="dias-do-plano">
              {osDias.length
                ? osDias.map((d) => `${rotuloDoDia(d, hoje).toLowerCase()} ${dataCurta(d)}`).join(" · ")
                : qual === "esta" ? "Não sobrou dia de trabalho nesta semana. Planeje a semana que vem." : "Não há dia de trabalho na semana que vem (veja os dias de trabalho em Rotina)."}
            </p>
          </>
        ),
      }]}
      prompt={base?.prompt ?? ""} promptPronto={pronto}
      sobreOPrompt={pronto
        ? `Leva ${plural(nTarefas, "tarefa aberta", "tarefas abertas")}${base?.base.omitidas ? ` (as ${base.base.omitidas} menos urgentes ficaram de fora)` : ""} e a rotina de ${plural(osDias.length, "dia", "dias")}`
        : nTarefas ? "Escolha uma semana com dias de trabalho." : "Não há tarefas abertas para planejar."}
      resposta={resposta} aoMudarResposta={mudarResposta}
      tituloDaPrevia="O plano que o Copilot propõe"
      vazio={<>Cole a resposta ao lado. O plano aparece aqui dia a dia; dá para trocar uma tarefa de dia ou tirá-la antes de aplicar. Aplicar marca cada tarefa como <b className="font-medium text-foreground">foco</b> no dia dela.</>}
      erro={leitura && !leitura.ok ? leitura.erro : undefined}
      avisos={leitura?.avisos}
      rodape={
        <Button data-slot="aplicar-semana" disabled={!escolhidos.length || aplicando} onClick={aplicar}>
          <Sparkles /> {escolhidos.length ? `Aplicar o foco de ${plural(escolhidos.length, "tarefa", "tarefas")}` : "Aplicar"}
        </Button>
      }
    >
      {leitura?.ok && (
        <>
          {leitura.resumo && <p data-slot="resumo-do-plano" className="rounded-xl bg-primary/8 px-3.5 py-3 text-[13px] leading-relaxed texto-pre">{leitura.resumo}</p>}
          {osDias.map((d) => {
            const doDia = focos.filter((f) => diaDe(f) === d);
            return (
              <GrupoDaPrevia key={d} slot="dia-do-plano" icone={<Target />}
                titulo={<>{comMaiuscula(rotuloDoDia(d, hoje))} <span className="font-normal text-muted-foreground tabular-nums">{dataCurta(d)}</span></>}>
                {!doDia.length && <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">Sem foco planejado neste dia.</p>}
                {doDia.map((f) => {
                  const t = tarefa(f.tarefaId);
                  return (
                    <ItemDaPrevia key={f.chave} slot="foco-planejado" data-data={d} marcado={marc.tem(f.chave)} aoMarcar={(v) => marc.alternar(f.chave, v)}
                      rotulo={`Marcar como foco de ${rotuloDoDia(d, hoje)}: ${t?.titulo ?? ""}`}>
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1.5 text-[13px] leading-snug font-medium">
                            <PontoCor cor={cor(t)} className="size-1.5 shrink-0" />
                            <span className="min-w-0 truncate">{t?.titulo}</span>
                          </p>
                          {f.oQue && <p className="mt-1 text-[13px] leading-snug">{f.oQue}</p>}
                        </div>
                        <Seletor aria-label="Dia do foco" size="sm" className="w-auto shrink-0" valor={d} opcoes={opcoesDeDia}
                          aoMudar={(novo) => setDias((x) => ({ ...x, [f.chave]: novo }))} />
                      </div>
                      {t?.prazo && <div className="mt-1"><PrazoTag prazo={t.prazo} /></div>}
                      <MotivoDoCopilot>{f.porQue}</MotivoDoCopilot>
                    </ItemDaPrevia>
                  );
                })}
              </GrupoDaPrevia>
            );
          })}
          {!!leitura.depois.length && (
            <GrupoDaPrevia slot="fica-para-depois" titulo="Fica para depois" icone={<Clock3 />} total={leitura.depois.length}
              explicacao="O que o Copilot deixou fora desta semana. Nada muda nestas tarefas.">
              <ul className="flex flex-col divide-y rounded-lg bg-muted/60 px-3">
                {leitura.depois.map((x) => (
                  <li key={x.tarefaId} className="py-2">
                    <p className="truncate text-[13px] leading-snug">{tarefa(x.tarefaId)?.titulo}</p>
                    {x.motivo && <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{x.motivo}</p>}
                  </li>
                ))}
              </ul>
            </GrupoDaPrevia>
          )}
          <Riscos riscos={leitura.riscos} />
        </>
      )}
    </JanelaDoAssistente>
  );
}

function Riscos({ riscos }: { riscos: readonly string[] }) {
  if (!riscos.length) return null;
  return (
    <GrupoDaPrevia slot="riscos-da-semana" titulo="Riscos da semana" icone={<TriangleAlert />} total={riscos.length}>
      <ul className="flex flex-col gap-1.5">
        {riscos.map((r, i) => (
          <li key={i} className="flex gap-2 rounded-lg bg-alerta/8 px-3 py-2 text-[13px] leading-snug">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-alerta" aria-hidden /> {r}
          </li>
        ))}
      </ul>
    </GrupoDaPrevia>
  );
}

/** O plano guardado: o que fazer em cada dia, o que ficou para depois e os riscos. Só leitura, com copiar e planejar de novo. */
export function JanelaPlano({ aberto, fechar }: { aberto: boolean; fechar: () => void }) {
  const { dados, toast } = useNexo();
  const { plano, guardar } = usePlanoDaSemana();
  const hoje = hojeISO();
  const tarefas = dados?.tarefas ?? [];
  const tarefa = (id: string) => tarefas.find((t) => t.id === id);
  const cor = (t?: Tarefa) => dados?.categorias.items.find((c) => c.id === t?.categoriaId)?.cor;

  return (
    <Modal aberto={aberto} fechar={fechar} largo titulo="Plano da semana"
      descricao={plano ? `De ${dataCurta(plano.dias[0])} a ${dataCurta(plano.dias[plano.dias.length - 1])}. Feito com o Copilot; guardado neste navegador.` : undefined}
      rodape={
        <>
          {plano && (
            <Button variant="ghost" className="mr-auto" onClick={() => { guardar(null); fechar(); toast("Plano esquecido. O foco marcado nas tarefas continua.", "info"); }}>
              Esquecer o plano
            </Button>
          )}
          {plano && (
            <Button variant="outline" data-slot="copiar-plano" onClick={async () => toast((await copiarTexto(textoDoPlano(plano, tarefas))) ? "Plano copiado." : "Não consegui copiar.", "ok")}>
              <Copy /> Copiar plano
            </Button>
          )}
          <Button onClick={() => { fechar(); pedirAssistente({ tipo: "semana" }); }}><Sparkles /> Planejar de novo</Button>
        </>
      }>
      <div data-slot="plano-da-semana" className="flex flex-col gap-4">
        {!plano && <p className="rounded-xl border border-dashed px-4 py-8 text-center text-[13px] text-muted-foreground">Não há plano guardado para os próximos dias.</p>}
        {plano?.resumo && <p className="rounded-xl bg-primary/8 px-3.5 py-3 text-[13px] leading-relaxed texto-pre">{plano.resumo}</p>}
        {plano?.dias.map((d) => {
          const itens = plano.itens.filter((i) => i.data === d);
          const passou = d < hoje;
          return (
            <section key={d} data-slot="plano-dia" data-data={d} className={cn(passou && "opacity-65")}>
              <h4 className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold tracking-tight sem-selecao">
                {comMaiuscula(nomeDoDia(d).replace("-feira", ""))} <span className="font-normal text-muted-foreground tabular-nums">{dataCurta(d)}</span>
                {d === hoje && <Badge variant="default">Hoje</Badge>}
              </h4>
              {!itens.length && <p className="text-xs text-muted-foreground">Sem foco planejado.</p>}
              <ul className="flex flex-col gap-1.5">
                {itens.map((i) => {
                  const t = tarefa(i.tarefaId);
                  const aberta = !!t && STATUS_ABERTOS.includes(t.status);
                  const noFoco = t?.focoEm === i.data;
                  return (
                    <li key={i.tarefaId} data-slot="plano-item" className="rounded-lg border bg-card px-3 py-2.5">
                      <p className="flex items-center gap-1.5 text-[13px] leading-snug font-medium">
                        <PontoCor cor={cor(t)} className="size-1.5 shrink-0" />
                        {t ? <Link href={`/tarefas/${t.id}`} onClick={fechar} className="min-w-0 truncate rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/35">{t.titulo}</Link>
                          : <span className="text-muted-foreground">Tarefa que não existe mais</span>}
                        {t && !aberta && <Badge variant="sucesso" className="ml-auto shrink-0">Fechada</Badge>}
                        {t && aberta && !noFoco && <Badge variant="outline" className="ml-auto shrink-0">O foco mudou</Badge>}
                      </p>
                      {i.oQue && <p className="mt-1 text-[13px] leading-snug">{i.oQue}</p>}
                      <MotivoDoCopilot>{i.porQue}</MotivoDoCopilot>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        {!!plano?.depois.length && (
          <GrupoDaPrevia slot="fica-para-depois" titulo="Fica para depois" icone={<Clock3 />} total={plano.depois.length}>
            <ul className="flex flex-col divide-y rounded-lg bg-muted/60 px-3">
              {plano.depois.map((x) => (
                <li key={x.tarefaId} className="py-2">
                  <p className="truncate text-[13px] leading-snug">{tarefa(x.tarefaId)?.titulo ?? "Tarefa que não existe mais"}</p>
                  {x.motivo && <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{x.motivo}</p>}
                </li>
              ))}
            </ul>
          </GrupoDaPrevia>
        )}
        {plano && <Riscos riscos={plano.riscos} />}
      </div>
    </Modal>
  );
}

