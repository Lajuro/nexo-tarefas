"use client";

// Revisar a semana com o Copilot (3.38). O prompt leva só fatos dos últimos sete dias (o que foi concluído, o
// que teve movimento, o que está travado, o que ficou parado, os dias começados e fechados, o que tinha sido
// planejado e o que a revisão passada combinou mudar); a resposta diz o que andou, o que emperrou e o que mudar.
// Guardar não mexe em status, prazo nem prioridade: a revisão fica neste navegador e, se o usuário quiser, numa
// página; a ação sugerida para uma tarefa que emperrou só vira passo se for marcada.

import { useEffect, useMemo, useState } from "react";
import { Lightbulb, ListChecks, Sparkles, TrendingUp, TriangleAlert } from "lucide-react";
import { useRevisaoDaSemana } from "@/components/assistente/useHabito";
import { useNexo } from "@/components/Provider";
import { PontoCor } from "@/components/comum";
import { useLembretes } from "@/components/useLembretes";
import { Button } from "@/components/ui/button";
import { CampoSwitch, Checkbox } from "@/components/ui/controles";
import { plural } from "@/lib/assistente";
import { emDia } from "@/lib/dia";
import { lerJornada } from "@/lib/jornada";
import { ROTINA_PADRAO, usePref, useRotina } from "@/lib/preferencias";
import {
  type ItemQueEmperrou, type PromptDaRevisao, type RevisaoDaSemana,
  comSugestaoDaRevisao, lerRevisao, paginasComARevisao, promptRevisao, revisaoAplicada, sugestoesQueViramPasso,
} from "@/lib/revisao-semana";
import { normalizarPlanoDaSemana } from "@/lib/semana";
import { type Pagina, STATUS_ABERTOS, type Tarefa, dataCurta, hojeISO, novoId } from "@/lib/tipos";
import { GrupoDaPrevia, JanelaDoAssistente, MotivoDoCopilot, useAplicarEmTarefas, useMarcadas } from "./Janela";

export function JanelaRevisao({ aberto, fechar }: { aberto: boolean; fechar: () => void }) {
  const { dados, dadosAtuais, salvarPaginas, toast } = useNexo();
  const aplicarEmTarefas = useAplicarEmTarefas();
  const { revisao: guardada, guardar } = useRevisaoDaSemana();
  const { lembretes } = useLembretes();
  const { setRotina } = useRotina();
  const [planoBruto] = usePref<unknown>("planoDaSemana", null);
  // só o `false` gravado desliga: qualquer outra coisa no navegador vale o padrão (guardar como página)
  const [paginaBruta, setEmPagina] = usePref<unknown>("revisaoEmPagina", true);
  const emPagina = paginaBruta !== false;
  const [base, setBase] = useState<PromptDaRevisao | null>(null);
  const [resposta, setResposta] = useState("");
  const [aplicando, setAplicando] = useState(false);
  const marc = useMarcadas();

  useEffect(() => {
    if (!aberto) return;
    const d = dadosAtuais();
    if (!d) return;
    const hoje = hojeISO();
    setBase(promptRevisao({
      tarefas: d.tarefas, categorias: d.categorias.items, jornada: lerJornada(d.jornada), emDia: emDia(d.tarefas, lembretes, hoje), hoje,
      // refazer a revisão no mesmo dia não trata a que acabou de ser feita como "a passada"
      anterior: guardada && guardada.ate < hoje ? guardada : null,
      plano: normalizarPlanoDaSemana(planoBruto),
    }));
    setResposta("");
    marc.definir([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  const tarefas = useMemo(() => dados?.tarefas ?? [], [dados?.tarefas]);
  const pessoas = dados?.pessoas.items;
  const leitura = useMemo(() => (base && resposta.trim() ? lerRevisao(resposta, base.base, base.prompt) : null), [base, resposta]);
  const viram = useMemo(() => (leitura?.ok ? sugestoesQueViramPasso(leitura, tarefas, pessoas) : new Set<string>()), [leitura, tarefas, pessoas]);
  function mudarResposta(texto: string) {
    setResposta(texto);
    // a ação sugerida é ideia do Copilot: nenhuma vem marcada
    marc.definir([]);
  }

  const tarefa = (id: string) => tarefas.find((t) => t.id === id);
  const cor = (t?: Tarefa) => dados?.categorias.items.find((c) => c.id === t?.categoriaId)?.cor;
  const escolhidas = leitura?.ok ? leitura.emperrou.filter((e) => viram.has(e.chave) && marc.tem(e.chave)) : [];
  const nTarefas = base?.base.tarefas.length ?? 0;

  async function comoPagina(r: RevisaoDaSemana): Promise<string | undefined> {
    // os ids são do app e nascem fora da função de gravar, que pode rodar duas vezes num conflito
    const ids = { mae: novoId("pg"), pagina: novoId("pg") };
    let paginaId = "";
    const ok = await salvarPaginas((items: Pagina[]) => {
      const p = paginasComARevisao(items, r, dadosAtuais()?.tarefas ?? tarefas, ids);
      paginaId = p.paginaId;
      return p.items;
    });
    return ok && paginaId ? paginaId : undefined;
  }

  async function aplicar() {
    if (!leitura?.ok || !base || aplicando) return;
    setAplicando(true);
    const hoje = hojeISO();
    if (escolhidas.length) {
      const r = await aplicarEmTarefas(
        escolhidas.map((e) => ({ id: e.tarefaId, fn: (t: Tarefa) => comSugestaoDaRevisao(t, e, pessoas, hoje) })),
        `Revisão da semana: ${plural(escolhidas.length, "passo criado", "passos criados")}.`,
      );
      if (r.falhas) {
        setAplicando(false);
        toast(r.falhas === 1 ? "Uma tarefa não pôde ser gravada. Tente guardar de novo." : `${r.falhas} tarefas não puderam ser gravadas. Tente guardar de novo.`, "erro");
        return;
      }
    }
    let revisao = revisaoAplicada(leitura, base.base);
    let semPagina = false;
    if (emPagina) {
      const paginaId = await comoPagina(revisao);
      if (paginaId) revisao = { ...revisao, paginaId };
      else semPagina = true;
    }
    setAplicando(false);
    guardar(revisao);
    setRotina((x) => ({ ...ROTINA_PADRAO, ...x, ultimaRevisao: hoje }));
    toast(
      semPagina ? "Revisão guardada neste navegador. A página não pôde ser gravada."
        : revisao.paginaId ? "Revisão da semana guardada, também como página." : "Revisão da semana guardada.",
      semPagina ? "info" : "ok",
    );
    fechar();
  }

  return (
    <JanelaDoAssistente
      aberto={aberto} fechar={fechar} slot="revisar-semana"
      titulo="Revisar a semana com o Copilot"
      descricao={base ? `De ${dataCurta(base.base.de)} a ${dataCurta(base.base.ate)}: o que andou, o que emperrou e o que vale mudar na próxima semana.` : undefined}
      prompt={base?.prompt ?? ""} promptPronto={nTarefas > 0}
      sobreOPrompt={nTarefas
        ? `Leva o que aconteceu nos últimos sete dias em ${plural(nTarefas, "tarefa", "tarefas")}${base?.base.omitidas ? ` (${plural(base.base.omitidas, "parada ficou de fora", "paradas ficaram de fora")} para caber)` : ""} e os dias que você começou e fechou`
        : "Não há tarefas abertas nem concluídas nesta semana para revisar."}
      resposta={resposta} aoMudarResposta={mudarResposta}
      tituloDaPrevia="A semana vista pelo Copilot"
      vazio={<>Cole a resposta ao lado. A revisão aparece aqui em três partes: o que andou, o que emperrou e o que mudar. Guardar <b className="font-medium text-foreground">não muda status, prazo nem prioridade</b> de nenhuma tarefa.</>}
      erro={leitura && !leitura.ok ? leitura.erro : undefined}
      avisos={leitura?.avisos}
      rodape={
        <Button data-slot="guardar-revisao" disabled={!leitura?.ok || aplicando} onClick={aplicar}>
          <Sparkles /> {escolhidas.length ? `Guardar e criar ${plural(escolhidas.length, "passo", "passos")}` : "Guardar a revisão"}
        </Button>
      }
    >
      {leitura?.ok && (
        <>
          {leitura.resumo && <p data-slot="resumo-da-revisao" className="rounded-xl bg-primary/8 px-3.5 py-3 text-[13px] leading-relaxed texto-pre">{leitura.resumo}</p>}

          <GrupoDaPrevia slot="revisao-andou" titulo="O que andou" icone={<TrendingUp />} total={leitura.andou.length}>
            {!leitura.andou.length && <Nada>O Copilot não apontou nada que tenha andado.</Nada>}
            {leitura.andou.map((a) => (
              <article key={a.chave} data-slot="item-da-revisao" className="rounded-lg border bg-card px-3 py-2.5">
                <TituloDaTarefa t={tarefa(a.tarefaId)} cor={cor(tarefa(a.tarefaId))} />
                <p className="mt-1 text-[13px] leading-snug">{a.oQue}</p>
              </article>
            ))}
          </GrupoDaPrevia>

          <GrupoDaPrevia slot="revisao-emperrou" titulo="O que emperrou" icone={<TriangleAlert />} total={leitura.emperrou.length}
            explicacao={viram.size ? "A ação que o Copilot sugere só vira passo da tarefa se você marcar." : undefined}>
            {!leitura.emperrou.length && <Nada>O Copilot não apontou nada emperrado.</Nada>}
            {leitura.emperrou.map((e) => (
              <Emperrou key={e.chave} e={e} t={tarefa(e.tarefaId)} cor={cor(tarefa(e.tarefaId))}
                podeVirar={viram.has(e.chave)} marcado={marc.tem(e.chave)} aoMarcar={(v) => marc.alternar(e.chave, v)} />
            ))}
          </GrupoDaPrevia>

          <GrupoDaPrevia slot="revisao-mudar" titulo="O que mudar" icone={<Lightbulb />} total={leitura.mudar.length}
            explicacao={leitura.mudar.length ? "Fica guardado com a revisão e volta no prompt da próxima, para o Copilot dizer se saiu do papel." : undefined}>
            {!leitura.mudar.length && <Nada>O Copilot não sugeriu mudança.</Nada>}
            {leitura.mudar.map((m, i) => (
              <article key={i} data-slot="item-da-revisao" className="rounded-lg bg-muted/60 px-3 py-2.5">
                <p className="text-[13px] leading-snug font-medium">{m.oQue}</p>
                <MotivoDoCopilot>{m.porQue}</MotivoDoCopilot>
              </article>
            ))}
          </GrupoDaPrevia>

          {leitura.sobreOCombinado && (
            <GrupoDaPrevia slot="revisao-combinado" titulo="Sobre o que você tinha combinado" icone={<ListChecks />}>
              <p className="rounded-lg bg-muted/60 px-3 py-2.5 text-[13px] leading-relaxed texto-pre">{leitura.sobreOCombinado}</p>
            </GrupoDaPrevia>
          )}

          <div data-slot="revisao-em-pagina" className="rounded-lg border border-dashed px-3 py-2.5">
            <CampoSwitch marcado={emPagina} aoMudar={(v) => setEmPagina(v)}>Guardar também como página</CampoSwitch>
            <p className="mt-1 text-xs leading-snug text-muted-foreground">
              {emPagina
                ? "Vai para Páginas, dentro de “Revisões da semana”, com link para cada tarefa. Assim as revisões ficam na pasta de dados e dá para comparar as semanas."
                : "A revisão fica só neste navegador, por três semanas."}
            </p>
          </div>
        </>
      )}
    </JanelaDoAssistente>
  );
}

function Nada({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">{children}</p>;
}

function TituloDaTarefa({ t, cor }: { t?: Tarefa; cor?: string }) {
  return (
    <p className="flex items-center gap-1.5 text-[13px] leading-snug font-medium">
      <PontoCor cor={cor} className="size-1.5 shrink-0" />
      <span className="min-w-0 truncate">{t?.titulo ?? "Tarefa que não existe mais"}</span>
      {t && !STATUS_ABERTOS.includes(t.status) && <span className="ml-auto shrink-0 text-xs font-normal text-muted-foreground">fechada</span>}
    </p>
  );
}

function Emperrou({ e, t, cor, podeVirar, marcado, aoMarcar }: { e: ItemQueEmperrou; t?: Tarefa; cor?: string; podeVirar: boolean; marcado: boolean; aoMarcar: (v: boolean) => void }) {
  const aberta = !!t && STATUS_ABERTOS.includes(t.status);
  return (
    <article data-slot="item-da-revisao" data-tarefa={e.tarefaId} className="rounded-lg border bg-card px-3 py-2.5">
      <TituloDaTarefa t={t} cor={cor} />
      {e.porQue && <p className="mt-1 text-[13px] leading-snug">{e.porQue}</p>}
      {e.sugestao && (
        podeVirar ? (
          <label data-slot="sugestao-da-revisao" data-marcado={marcado || undefined} className="mt-2 flex cursor-pointer items-start gap-2.5 rounded-md bg-muted/60 px-2.5 py-2">
            <Checkbox checked={marcado} onCheckedChange={(v) => aoMarcar(v === true)} className="mt-0.5" aria-label={`Virar passo de ${t?.titulo ?? "tarefa"}: ${e.sugestao}`} />
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-muted-foreground sem-selecao">Virar passo</span>
              <span className="block text-[13px] leading-snug">{e.sugestao}</span>
            </span>
          </label>
        ) : (
          <div data-slot="sugestao-da-revisao" className="mt-2 rounded-md bg-muted/60 px-2.5 py-2">
            <span className="block text-xs text-muted-foreground">{aberta ? "Já é um passo em aberto da tarefa" : "Para destravar"}</span>
            <span className="block text-[13px] leading-snug">{e.sugestao}</span>
          </div>
        )
      )}
    </article>
  );
}
