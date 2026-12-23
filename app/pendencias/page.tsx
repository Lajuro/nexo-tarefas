"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { CalendarDays, ChevronDown, Copy, Eraser, FilterX, ListChecks, ListTodo, PartyPopper, Search, Users, X } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { pedirAssistente } from "@/components/assistentes/evento";
import { Pagina, Vazio, copiarTexto } from "@/components/comum";
import { GrupoPendencias } from "@/components/pendencias/GrupoPendencias";
import { PainelPrazos, PainelProgresso } from "@/components/pendencias/Lateral";
import { BarraDaSelecao, useSelecaoDePendencias } from "@/components/pendencias/Selecao";
import { AGRUPAMENTOS, Agrupamento, Grupo, Pendencia, TETO_DE_GRUPOS, type Ver, agrupar, coletarPendencias, combinaComFiltro, combinaComVer, estaAtrasado, faixaDoPasso, lerVer, quantosCabem } from "@/components/pendencias/agrupar";
import { AvisoDeRepetidos } from "@/components/tarefa/PassosRepetidos";
import { Button } from "@/components/ui/button";
import { CampoSwitch, Segmentado } from "@/components/ui/controles";
import { Badge } from "@/components/ui/diversos";
import { Input } from "@/components/ui/input";
import { Dica } from "@/components/ui/popover";
import { comPassoAlternado, comPrazoDoPasso } from "@/lib/acoes";
import { mensagemDePendencias } from "@/lib/passos";
import { usePref } from "@/lib/preferencias";
import { Categoria } from "@/lib/tipos";

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const resumir = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

const NOME_DO_VER: Record<Ver, string> = { atrasados: "Só os atrasados", antigos: "Só os de mais de 30 dias" };

export default function Pendencias() {
  return <Suspense><Tela /></Suspense>;
}

function Tela() {
  const router = useRouter();
  // outra tela pode pedir um recorte (4.5): ele agrupa por prazo sem mexer na preferência, e os antigos já abrem para escolher
  const ver = lerVer(useSearchParams().get("ver"));
  const mudarVer = (v: Ver | null) => router.replace(v ? `/pendencias?ver=${v}` : "/pendencias", { scroll: false });
  const { dados, atualizarTarefa, estado } = useNexo();
  const [agrupamento, setAgrupamento, prefCarregada] = usePref<Agrupamento>("agrupamentoPendencias", "tarefa");
  const [soMeus, setSoMeus] = usePref("soMeus", false);
  const [filtro, setFiltro] = useState("");
  // Passos recém-marcados: ficam na tela um instante (com o visto) antes de sair da lista.
  const [recentes, setRecentes] = useState<ReadonlySet<string>>(() => new Set());

  const [noVer, setNoVer] = useState<{ ver: Ver; modo: Agrupamento } | null>(null);
  const modo: Agrupamento = ver ? (noVer?.ver === ver ? noVer.modo : "prazo") : AGRUPAMENTOS.includes(agrupamento) ? agrupamento : "tarefa";
  const selecao = useSelecaoDePendencias();
  const [escolhendo, setEscolhendo] = useState(ver === "antigos");
  const [verAntes, setVerAntes] = useState(ver);
  if (verAntes !== ver) {
    setVerAntes(ver);
    if (ver === "antigos") setEscolhendo(true);
    else if (verAntes === "antigos") { setEscolhendo(false); selecao.limpar(); }
  }
  const [tetoDeGrupos, setTetoDeGrupos] = useState(TETO_DE_GRUPOS);
  const sairDaSelecao = useCallback(() => { selecao.limpar(); setEscolhendo(false); }, [selecao]);
  const tarefas = useMemo(() => dados?.tarefas ?? [], [dados]);
  const categorias = useMemo(() => new Map<string, Categoria>((dados?.categorias.items ?? []).map((c) => [c.id, c])), [dados]);

  const todas = useMemo(() => coletarPendencias(tarefas, recentes), [tarefas, recentes]);
  const emAberto = useMemo(() => todas.filter((p) => !p.passo.feito), [todas]);
  const visiveis = useMemo(
    () => todas.filter((p) => (!soMeus || p.meu) && combinaComVer(p, ver) && combinaComFiltro(p, filtro)),
    [todas, soMeus, ver, filtro],
  );
  const cadastro = dados?.pessoas?.items;
  const grupos = useMemo(() => agrupar(visiveis, modo, cadastro ?? []), [visiveis, modo, cadastro]);
  // As tarefas que aparecem na lista: é nelas que o aviso de passos repetidos procura.
  const tarefasNaLista = useMemo(() => [...new Set(visiveis.filter((p) => !p.passo.feito).map((p) => p.tarefa))], [visiveis]);
  // Cobrança em lote (3.19): por pessoa, cada grupo vira uma mensagem pronta para colar.
  const gruposDeOutros = useMemo(() => grupos.filter((g) => g.tipo === "pessoa" && !!g.pessoa && g.itens.some((i) => !i.passo.feito)), [grupos]);
  const mensagemDoGrupo = (g: Grupo) => mensagemDePendencias(g.pessoa ?? "", g.itens.filter((i) => !i.passo.feito));
  const copiarGrupo = useCallback(async (g: Grupo) => {
    if (await copiarTexto(mensagemDePendencias(g.pessoa ?? "", g.itens.filter((i) => !i.passo.feito)))) toast.success(`Mensagem para ${g.pessoa} copiada`, { description: "É só colar na conversa." });
    else toast.error("Não consegui copiar. Tente de novo.");
  }, []);
  const copiarTodas = async () => {
    if (await copiarTexto(gruposDeOutros.map(mensagemDoGrupo).join("\n\n"))) toast.success(`${gruposDeOutros.length} mensagens copiadas`, { description: "Uma por pessoa, separadas por uma linha em branco." });
    else toast.error("Não consegui copiar. Tente de novo.");
  };

  const nVisiveis = visiveis.filter((p) => !p.passo.feito).length;
  const atrasados = visiveis.filter((p) => !p.passo.feito && estaAtrasado(p.passo)).length;
  const paraHoje = visiveis.filter((p) => !p.passo.feito && faixaDoPasso(p.passo) === "hoje").length;
  const filtrando = soMeus || !!filtro.trim() || !!ver;
  const abertosNaLista = useMemo(() => visiveis.filter((p) => !p.passo.feito), [visiveis]);
  const gruposQueCabem = quantosCabem(grupos.length, tetoDeGrupos);

  const concluir = useCallback(
    async (p: Pendencia) => {
      const { tarefa, registro, passo } = p;
      setRecentes((s) => new Set(s).add(passo.id));
      const [salva] = await Promise.all([
        atualizarTarefa(tarefa.id, (t) => comPassoAlternado(t, registro.id, passo.id, true)),
        espera(420),
      ]);
      setRecentes((s) => {
        const n = new Set(s);
        n.delete(passo.id);
        return n;
      });
      if (!salva) return; // o Provider já avisou o erro e o passo continua na lista
      toast.success("Passo concluído", {
        description: resumir(passo.texto),
        duration: 6000,
        action: {
          label: "Desfazer",
          onClick: () => void atualizarTarefa(tarefa.id, (t) => comPassoAlternado(t, registro.id, passo.id, false)),
        },
      });
    },
    [atualizarTarefa],
  );

  const mudarPrazo = useCallback(
    (p: Pendencia, prazo: string | null) =>
      void atualizarTarefa(p.tarefa.id, (t) => comPrazoDoPasso(t, p.registro.id, p.passo.id, prazo)),
    [atualizarTarefa],
  );

  const limparFiltros = () => {
    setFiltro("");
    setSoMeus(false);
    if (ver) mudarVer(null);
  };

  // Esc: primeiro solta o que está escolhido, depois sai da seleção. Janela, menu e balão abertos vêm antes.
  useEffect(() => {
    if (!escolhendo) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("[role=dialog], [role=menu], [role=listbox]")) return;
      if (document.querySelector("[data-escolhida]")) selecao.limpar();
      else sairDaSelecao();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [escolhendo, selecao, sairDaSelecao]);

  const pronto = !!dados && prefCarregada;

  return (
    <Pagina
      titulo="Pendências"
      descricao="Todos os passos em aberto, de todas as tarefas. Bata o olho e vá marcando."
      acoes={pronto && (nVisiveis > 1 || escolhendo) && !estado?.somenteLeitura && (
        <>
        <Dica texto={escolhendo ? "Voltar a marcar e editar os passos" : "Escolher vários passos para remarcar, passar para alguém, concluir ou descartar de uma vez"}>
          <Button variant={escolhendo ? "secondary" : "ghost"} aria-pressed={escolhendo} aria-label={escolhendo ? "Sair da seleção" : "Selecionar vários"} data-acao="selecionar-varios" onClick={() => (escolhendo ? sairDaSelecao() : setEscolhendo(true))}>
            <ListChecks /> <span className="hidden @3xl/cabecalho:inline">{escolhendo ? "Sair da seleção" : "Selecionar"}</span>
          </Button>
        </Dica>
        <Dica texto={filtrando ? "O Copilot olha os passos das tarefas desta lista: junta repetidos, reescreve os confusos e aponta o que já foi feito" : "O Copilot olha todos os passos em aberto: junta repetidos, reescreve os confusos e aponta o que já foi feito"}>
          <Button variant="outline" data-slot="limpar-com-copilot" aria-label="Limpar com o Copilot"
            onClick={() => pedirAssistente({ tipo: "limpar", tarefaIds: filtrando ? tarefasNaLista.map((t) => t.id) : undefined })}>
            <Eraser className="text-primary" /> <span className="hidden @3xl/cabecalho:inline">Limpar com o Copilot</span>
          </Button>
        </Dica>
        </>
      )}
      barra={
        <>
          <Segmentado<Agrupamento>
            aria-label="Agrupar pendências"
            valor={modo}
            aoMudar={(m) => (ver ? setNoVer({ ver, modo: m }) : setAgrupamento(m))}
            opcoes={[
              { valor: "tarefa", rotulo: "Por tarefa", icone: <ListTodo /> },
              { valor: "prazo", rotulo: "Por prazo", icone: <CalendarDays /> },
              { valor: "pessoa", rotulo: "Por pessoa", icone: <Users /> },
            ]}
          />
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && filtro) { e.stopPropagation(); setFiltro(""); }
              }}
              placeholder="Filtrar pendências..."
              aria-label="Filtrar pendências por texto"
              className="w-56 pr-8 pl-8"
            />
            {filtro && (
              <button
                type="button"
                aria-label="Limpar filtro"
                onClick={() => setFiltro("")}
                className="absolute top-1/2 right-1.5 inline-flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
          <Dica texto="Mostra só os passos sem responsável ou atribuídos a “Eu”">
            <span className="inline-flex">
              <CampoSwitch marcado={soMeus} aoMudar={setSoMeus} className="pl-1">Só os meus</CampoSwitch>
            </span>
          </Dica>

          {pronto && (
            <div className="ml-auto flex items-center gap-2">
              {ver ? (
                <button type="button" data-slot="recorte" data-ver={ver} onClick={() => mudarVer(null)} aria-label={`${NOME_DO_VER[ver]}. Mostrar todas as pendências.`}
                  className="inline-flex h-6 items-center gap-1 rounded-md bg-primary/12 px-2 text-xs font-medium text-primary-texto outline-none sem-selecao transition-colors hover:bg-primary/18 focus-visible:ring-[3px] focus-visible:ring-ring/35">
                  {NOME_DO_VER[ver]} <X className="size-3" />
                </button>
              ) : atrasados > 0 && (
                <Dica texto="Mostrar só os atrasados">
                  <button type="button" data-slot="ver-atrasados" onClick={() => mudarVer("atrasados")} className="rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35">
                    <Badge variant="perigo" className="transition-colors hover:bg-destructive/20">{atrasados} {atrasados === 1 ? "atrasado" : "atrasados"}</Badge>
                  </button>
                </Dica>
              )}
              {paraHoje > 0 && <Badge variant="alerta">{paraHoje} para hoje</Badge>}
              <span data-slot="total-pendencias" data-total={nVisiveis} className="text-xs text-muted-foreground tabular-nums sem-selecao">
                {filtrando && nVisiveis !== emAberto.length
                  ? `${nVisiveis} de ${emAberto.length} ${emAberto.length === 1 ? "passo" : "passos"}`
                  : `${nVisiveis} ${nVisiveis === 1 ? "passo em aberto" : "passos em aberto"}`}
              </span>
            </div>
          )}
        </>
      }
    >
      {pronto && (
        <div className="@container">
          <div className="grid items-start gap-x-6 gap-y-2 @[54rem]:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0">
              <AnimatePresence mode="wait" initial={false}>
                {grupos.length === 0 ? (
                  <motion.div key="vazio" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="pb-4">
                    {emAberto.length === 0 ? (
                      <Vazio desenho="emDia" titulo="Nenhuma pendência em aberto" icone={<PartyPopper className="text-sucesso" />}>
                        <p>Tudo em dia. Quando um registro tiver próximos passos, eles aparecem aqui para você ir marcando.</p>
                      </Vazio>
                    ) : ver && !soMeus && !filtro.trim() ? (
                      <Vazio desenho="emDia" titulo={ver === "antigos" ? "Nada atrasado há mais de 30 dias" : "Nenhum passo atrasado"} icone={<PartyPopper className="text-sucesso" />}>
                        <p>{ver === "antigos" ? "O que ficou para trás é recente e aparece aos poucos no Começar o dia." : "O que está em aberto ainda tem tempo, ou não tem data."}</p>
                        <Button variant="outline" size="sm" onClick={() => mudarVer(null)}>Ver todas as pendências</Button>
                      </Vazio>
                    ) : (
                      <Vazio desenho="busca" titulo="Nada com esse filtro" icone={<FilterX />}>
                        <p>
                          {emAberto.length === 1 ? "Existe 1 passo em aberto" : `Existem ${emAberto.length} passos em aberto`}, mas nenhum combina com o que você pediu.
                        </p>
                        <Button variant="outline" size="sm" onClick={limparFiltros}>Limpar filtros</Button>
                      </Vazio>
                    )}
                  </motion.div>
                ) : (
                  <motion.div
                    key={modo}
                    data-slot="lista-pendencias"
                    data-agrupamento={modo}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, transition: { duration: 0.1 } }}
                    transition={{ duration: 0.18 }}
                  >
                    {!escolhendo && <AvisoDeRepetidos tarefas={tarefasNaLista} className="mb-4" />}
                    {modo === "pessoa" && !escolhendo && gruposDeOutros.length > 1 && (
                      <div data-slot="cobranca-em-lote" className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1 text-xs text-muted-foreground">
                        <span className="min-w-0 flex-1">{gruposDeOutros.length} pessoas com passos em aberto. Cada grupo tem a sua mensagem pronta.</span>
                        <Button variant="outline" size="sm" data-slot="copiar-todas" onClick={() => void copiarTodas()}><Copy /> Copiar todas</Button>
                      </div>
                    )}
                    <AnimatePresence initial={false}>
                      {grupos.slice(0, gruposQueCabem).map((g) => (
                        <GrupoPendencias
                          key={g.chave}
                          grupo={g}
                          modo={modo}
                          termo={filtro.trim()}
                          categorias={categorias}
                          recentes={recentes}
                          aoConcluir={concluir}
                          aoMudarPrazo={mudarPrazo}
                          aoCopiar={copiarGrupo}
                          selecao={escolhendo ? selecao : null}
                        />
                      ))}
                    </AnimatePresence>
                    {gruposQueCabem < grupos.length && (
                      <Button variant="outline" data-slot="mostrar-mais-grupos" className="mb-4 w-full border-dashed text-muted-foreground" onClick={() => setTetoDeGrupos(gruposQueCabem + TETO_DE_GRUPOS)}>
                        <ChevronDown /> Mostrar mais {modo === "pessoa" ? "pessoas" : "tarefas"} <span className="font-normal tabular-nums">({grupos.length - gruposQueCabem} {grupos.length - gruposQueCabem === 1 ? "escondida" : "escondidas"})</span>
                      </Button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
              <AnimatePresence>
                {escolhendo && abertosNaLista.length > 0 && <BarraDaSelecao visiveis={abertosNaLista} selecao={selecao} sair={sairDaSelecao} />}
              </AnimatePresence>
            </div>

            <aside className="grid min-w-0 gap-4 @2xl:grid-cols-2 @[54rem]:sticky @[54rem]:top-0 @[54rem]:grid-cols-1">
              <PainelProgresso tarefas={tarefas} emAberto={emAberto.length} />
              <PainelPrazos tarefas={tarefas} categorias={categorias} />
            </aside>
          </div>
        </div>
      )}
    </Pagina>
  );
}
