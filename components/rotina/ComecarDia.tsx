"use client";

// "Começar o dia": a única porta para começar (4.5), com ou sem o Copilot. Três passos curtos:
//   1. O que ficou para trás: cinco por dia, os que mais importam primeiro (lib/atrasados.ts), com ações em lote.
//   2. O plano de hoje, de um de dois jeitos: "Eu escolho" (marcar os focos aqui mesmo) ou "Com o Copilot" (contar
//      o que mudou; segue no Assistente, que devolve o plano).
//   3. Pronto: o próximo passo de cada foco.
// Os dois jeitos dão no mesmo lugar: um plano de hoje guardado, que o Assistente e a tela Hoje mostram. Com o dia já
// começado, a mesma janela se chama "Rever o plano" e abre no passo 2.
// O Shell monta este componente e decide quando abrir. Fechar no meio não conta como dia começado.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, type Variants } from "motion/react";
import { ArrowLeft, ArrowRight, Sunrise } from "lucide-react";
import { useLoteDeHoje } from "@/components/atrasados/useLote";
import { pedirMomentoDoDia, useFechamentoDoDia, usePlanoDoDia } from "@/components/assistente/plano";
import { useDiaComecado, useMarcarDia } from "@/components/assistente/useHabito";
import { useNexo } from "@/components/Provider";
import { BarraDaCarga, useCargaDoDia } from "@/components/carga/CargaDoDia";
import { Button } from "@/components/ui/button";
import { CampoSwitch } from "@/components/ui/controles";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/diversos";
import { dataLonga, plural } from "@/components/hoje/apoio";
import { comFoco } from "@/lib/acoes";
import { curva } from "@/lib/animacoes";
import { planoAMao } from "@/lib/dia";
import { trazidasParaHoje } from "@/lib/atrasados";
import { fechamentoDeAntes, itensDeixados } from "@/lib/fechar-dia";
import { aberta } from "@/lib/lembretes";
import { type Jeito, ROTINA_PADRAO, useRotina } from "@/lib/preferencias";
import { Tarefa, hojeISO } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { EtapaAtras, BarraDoLote, BarraDoPlano } from "./EtapaAtras";
import { EtapaFocos, candidatosAFoco } from "./EtapaFocos";
import { EtapaPronto } from "./EtapaPronto";
import { EtapaComOCopilot } from "./EtapaComOCopilot";
import { EscolherJeito } from "./Jeito";
import type { ComoAbrir } from "./abrir";

const ETAPAS = ["O que ficou para trás", "O plano de hoje", "Pronto"];

const JEITOS: Record<Jeito, { nome: string; explica: string }> = {
  eu: { nome: "Eu escolho", explica: "Marque até 3 tarefas. Leva um minuto." },
  copilot: { nome: "Com o Copilot", explica: "Conte o que mudou e ele monta o plano." },
};

const deslizar: Variants = {
  entra: (d: number) => ({ opacity: 0, x: 28 * d }),
  centro: { opacity: 1, x: 0, transition: { duration: 0.22, ease: curva } },
  sai: (d: number) => ({ opacity: 0, x: -28 * d, transition: { duration: 0.13, ease: "easeIn" } }),
};

export function ComecarDia({ aberto, como, fechar }: { aberto: boolean; como?: ComoAbrir; fechar: () => void }) {
  const { setRotina } = useRotina();
  const avancar = useRef<() => void>(() => {});

  const encerrar = useCallback(() => {
    setRotina((r) => ({ ...ROTINA_PADRAO, ...r, ultimoPlanejamento: hojeISO() }));
    fechar();
  }, [setRotina, fechar]);

  return (
    <Dialog open={aberto} onOpenChange={(a) => !a && encerrar()}>
      <DialogContent
        data-ritual="planejar-dia"
        className="h-[46rem] max-w-2xl"
        onOpenAutoFocus={(e) => {
          // O foco começa no botão principal: Enter já avança.
          e.preventDefault();
          (e.currentTarget as HTMLElement).querySelector<HTMLElement>("[data-foco-inicial]")?.focus();
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          const alvo = e.target as HTMLElement;
          // Seletores de data e menus abrem por cima (fora desta caixa): o Enter é deles.
          if (!e.currentTarget.contains(alvo)) return;
          // Segurar Enter não pode atravessar o ritual inteiro.
          if (e.repeat) return e.preventDefault();
          if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
          if (alvo.closest("input, textarea, [contenteditable='true']")) return;
          // Num botão focado, Enter aciona o próprio botão. Caixas de marcar usam Espaço, então Enter segue adiante.
          const controle = alvo.closest("button, a[href], [role='button']");
          if (controle && !["checkbox", "radio"].includes(controle.getAttribute("role") ?? "")) return;
          e.preventDefault();
          avancar.current();
        }}
      >
        <Ritual como={como} encerrar={encerrar} registrarAvancar={(fn) => (avancar.current = fn)} />
      </DialogContent>
    </Dialog>
  );
}

/** Conteúdo do ritual. Só existe enquanto a janela está aberta, então cada abertura começa do zero. */
function Ritual({ como, encerrar, registrarAvancar }: { como?: ComoAbrir; encerrar: () => void; registrarAvancar: (fn: () => void) => void }) {
  const { dados, atualizarTarefa, toast } = useNexo();
  const { rotina, setRotina } = useRotina();
  const marcarDia = useMarcarDia();
  const router = useRouter();
  const hoje = hojeISO();
  const tarefas = useMemo(() => dados?.tarefas ?? [], [dados?.tarefas]);
  const categorias = dados?.categorias.items ?? [];

  // o dia já tinha sido começado quando a janela abriu: é uma revisão, e não muda de nome no meio
  const comecado = useDiaComecado();
  const [revendo] = useState(comecado);
  const { plano, guardar: guardarPlano } = usePlanoDoDia();
  const { fechamento } = useFechamentoDoDia();
  // o que foi deixado ao fechar o dia anterior vem primeiro nas opções, com o combinado de cada uma
  const deixados = useMemo(() => (revendo ? [] : itensDeixados(fechamentoDeAntes(fechamento, hoje), tarefas)), [revendo, fechamento, hoje, tarefas]);
  const idsDeixados = () => deixados.map((d) => d.tarefaId);

  const [etapa, setEtapa] = useState<number>(como?.etapa ?? (revendo ? 1 : 0));
  const [jeito, setJeito] = useState<Jeito>(como?.jeito ?? rotina.comecarCom);
  const [direcao, setDirecao] = useState(1);
  const { lote, contagem, mais } = useLoteDeHoje(tarefas, hoje, etapa === 0);
  // A lista de candidatos a foco é fixada na primeira vez que a etapa aparece, para nada trocar de lugar ao clicar.
  const [candidatos, setCandidatos] = useState<string[] | null>(() => (etapa === 1 ? candidatosAFoco(tarefas, hoje, idsDeixados()) : null));

  // Marcação otimista dos focos: o clique responde na hora, mesmo se o disco (OneDrive) demorar.
  const [otimista, setOtimista] = useState<Record<string, boolean>>({});
  const emCurso = useRef<Record<string, number>>({});
  const ehFoco = useCallback((t: Tarefa) => otimista[t.id] ?? t.focoEm === hoje, [otimista, hoje]);
  const alternarFoco = useCallback(
    (t: Tarefa) => {
      const ligar = !ehFoco(t);
      setOtimista((o) => ({ ...o, [t.id]: ligar }));
      emCurso.current[t.id] = (emCurso.current[t.id] ?? 0) + 1;
      atualizarTarefa(t.id, (x) => comFoco(x, ligar)).finally(() => {
        if (--emCurso.current[t.id] > 0) return;
        setOtimista((o) => {
          const resto = { ...o };
          delete resto[t.id];
          return resto;
        });
      });
    },
    [atualizarTarefa, ehFoco],
  );

  const focos = useMemo(
    () => tarefas.filter((t) => aberta(t) && ehFoco(t)).sort((a, b) => b.prioridade - a.prioridade),
    [tarefas, ehFoco],
  );
  // o que já era foco quando a janela abriu continua sendo, mesmo que se desfaça um "Fazer hoje"
  const [jaEraFoco] = useState(() => new Set(focos.map((t) => t.id)));
  const trazidas = useMemo(() => { const f = new Set(focos.map((t) => t.id)); return trazidasParaHoje(lote, tarefas, hoje).filter((id) => f.has(id)); }, [lote, tarefas, hoje, focos]);
  // foco escolhido depois que a lista foi fixada (voltou à primeira etapa e trouxe mais um): entra no começo dela
  const semLugar = candidatos ? focos.filter((t) => !candidatos.includes(t.id)).map((t) => t.id) : [];
  if (candidatos && semLugar.length) setCandidatos([...semLugar, ...candidatos]);
  const carga = useCargaDoDia(hoje, useMemo(() => focos.map((t) => t.id), [focos]));

  const corpo = useRef<HTMLDivElement>(null);
  const ultima = etapa === ETAPAS.length - 1;
  const comOCopilot = etapa === 1 && jeito === "copilot";

  const ir = (destino: number) => {
    if (destino === etapa || destino < 0 || destino >= ETAPAS.length) return;
    // com o Copilot, o que vem depois da escolha é o Assistente
    if (destino === 2 && jeito === "copilot") return seguirNoAssistente();
    if (destino >= 1 && !candidatos) setCandidatos(candidatosAFoco(tarefas, hoje, idsDeixados()));
    setDirecao(destino > etapa ? 1 : -1);
    setEtapa(destino);
  };

  const lembrarJeito = (j: Jeito) => setRotina((r) => ({ ...ROTINA_PADRAO, ...r, comecarCom: j }));
  const concluir = () => {
    // só quem foi até o fim começou o dia: fechar a janela no meio não conta para o hábito (3.38)
    marcarDia("planejou");
    lembrarJeito("eu");
    // o mesmo plano que o Copilot deixaria, sem os textos dele: as duas portas dão no mesmo lugar (4.5)
    const novo = planoAMao(plano, focos, tarefas, hoje, deixados);
    if (novo && novo !== plano) guardarPlano(novo);
    toast(revendo ? "Plano de hoje guardado." : focos.length ? `Dia começado com ${plural(focos.length, "foco", "focos")}. Bom trabalho!` : "Dia começado. Bom trabalho!");
    encerrar();
  };
  function seguirNoAssistente() {
    lembrarJeito("copilot");
    pedirMomentoDoDia({ momento: plano ? "durante" : "manha" });
    router.push("/assistente");
    encerrar();
  }

  const avancar = () => (ultima ? concluir() : comOCopilot ? seguirNoAssistente() : ir(etapa + 1));
  useEffect(() => {
    registrarAvancar(avancar);
  });

  const abrirTarefa = (t: Tarefa) => {
    router.push(`/tarefas/${t.id}`);
    encerrar();
  };

  return (
    <>
      <header className="shrink-0 border-b px-5 pt-4 pb-3">
        <div className="flex items-center gap-3 pr-10">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/12 text-primary dark:bg-primary/20 dark:text-foreground">
            <Sunrise className="size-[18px]" />
          </span>
          <div className="min-w-0">
            <DialogTitle>{revendo ? "Rever o plano" : "Começar o dia"}</DialogTitle>
            <DialogDescription className="mt-0.5 truncate">{dataLonga(hoje)}</DialogDescription>
          </div>
        </div>
        <nav aria-label={revendo ? "Etapas de rever o plano" : "Etapas de começar o dia"} className="mt-3.5 grid grid-cols-3 gap-2">
          {ETAPAS.map((nome, i) => (
            <button
              key={nome}
              type="button"
              data-slot="ritual-etapa"
              aria-current={i === etapa ? "step" : undefined}
              onClick={() => ir(i)}
              className="group/etapa rounded-md text-left outline-none sem-selecao focus-visible:ring-[3px] focus-visible:ring-ring/35"
            >
              <span className="block h-1 overflow-hidden rounded-full bg-muted">
                <motion.span
                  className="block h-full rounded-full bg-primary"
                  initial={false}
                  animate={{ width: i <= etapa ? "100%" : "0%" }}
                  transition={{ duration: 0.3, ease: curva }}
                />
              </span>
              <span
                className={cn(
                  "mt-1.5 flex items-center gap-1.5 truncate text-xs font-medium transition-colors",
                  i === etapa ? "text-foreground" : "text-muted-foreground group-hover/etapa:text-foreground",
                )}
              >
                <span className="tabular-nums opacity-60">{i + 1}</span>
                <span className="truncate">{nome}</span>
              </span>
            </button>
          ))}
        </nav>
      </header>

      <DialogBody ref={corpo} className="overflow-x-hidden">
        <AnimatePresence mode="wait" custom={direcao} initial={false} onExitComplete={() => corpo.current?.scrollTo({ top: 0 })}>
          <motion.div key={etapa} data-slot="ritual-conteudo" data-etapa={etapa} custom={direcao} variants={deslizar} initial="entra" animate="centro" exit="sai">
            {etapa === 0 && (
              <EtapaAtras lote={lote} contagem={contagem} tarefas={tarefas} categorias={categorias} hoje={hoje} jaEraFoco={jaEraFoco} abrirTarefa={abrirTarefa} aoSair={encerrar} />
            )}
            {etapa === 1 && (
              <div data-slot="plano-de-hoje-no-ritual" className="flex flex-col gap-5">
                <EscolherJeito valor={jeito} aoMudar={setJeito} rotulo={revendo ? "Como rever o plano" : "Como começar o dia"} textos={JEITOS} />
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div key={jeito} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16, ease: curva }}>
                    {jeito === "copilot"
                      ? <EtapaComOCopilot momento={plano ? "durante" : "manha"} plano={plano} />
                      : <EtapaFocos candidatos={candidatos ?? []} tarefas={tarefas} categorias={categorias} ehFoco={ehFoco} alternar={alternarFoco} total={focos.length} carga={carga} deixados={deixados} trazidas={trazidas} />}
                  </motion.div>
                </AnimatePresence>
              </div>
            )}
            {etapa === 2 && (
              <EtapaPronto focos={focos} tarefas={tarefas} categorias={categorias} contagem={contagem} escolherFocos={() => ir(1)} carga={carga} revendo={revendo} trazidas={trazidas.length} />
            )}
          </motion.div>
        </AnimatePresence>
      </DialogBody>

      {/* fora da rolagem: a conta responde a cada marca, com a lista em qualquer altura (4.3) */}
      {etapa === 0 && <BarraDoPlano focos={focos} carga={carga} />}
      {etapa === 0 && <BarraDoLote lote={lote} contagem={contagem} tarefas={tarefas} hoje={hoje} mais={mais} />}
      {((etapa === 1 && !comOCopilot) || (ultima && focos.length > 0)) && (
        <BarraDaCarga carga={carga} moldura={false} semAtrasados reservar={ultima} aoDeixar={etapa === 1 ? alternarFoco : undefined} className="shrink-0 border-t bg-muted/35 px-5 py-3" />
      )}

      <DialogFooter className="justify-between gap-4">
        <CampoSwitch
          marcado={rotina.abrirSozinho}
          aoMudar={(v) => setRotina((r) => ({ ...ROTINA_PADRAO, ...r, abrirSozinho: v }))}
          className="min-w-0 [&_label]:truncate [&_label]:text-xs"
        >
          Abrir sozinho na primeira visita do dia
        </CampoSwitch>
        <div className="flex shrink-0 items-center gap-2">
          {etapa > 0 && (
            <Button variant="ghost" onClick={() => ir(etapa - 1)}>
              <ArrowLeft /> Voltar
            </Button>
          )}
          <Button data-foco-inicial data-acao="ritual-avancar" onClick={avancar}>
            {ultima ? (revendo ? "Guardar o plano" : "Começar o dia") : comOCopilot ? <>Continuar no Assistente <ArrowRight /></> : "Continuar"}
            <Kbd className="border-white/25 bg-black/12 text-white">Enter</Kbd>
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}
