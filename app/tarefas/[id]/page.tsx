"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownNarrowWide, ArrowLeft, ArrowUpNarrowWide, Check, ChevronDown, Compass, Eraser, Gavel, GitFork, History, MessagesSquare, Pencil, Plus, Presentation, SearchX, Sparkles, Target, WandSparkles } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { useConfirmar } from "@/components/Raiz";
import { pedirAssistente } from "@/components/assistentes/evento";
import { BotaoMenuTarefa, useAcoesTarefa } from "@/components/MenuTarefa";
import { TarefaForm } from "@/components/TarefaForm";
import { RegistroEditor } from "@/components/RegistroEditor";
import { PromptModal } from "@/components/PromptModal";
import { Contador, IconeTipo, Pagina, Vazio } from "@/components/comum";
import { Lateral } from "@/components/tarefa/Lateral";
import { GerarPanorama, JanelaPanorama, type SecaoDoPanorama } from "@/components/tarefa/Panorama";
import { Propriedades } from "@/components/tarefa/Propriedades";
import { FaixaEspera } from "@/components/Esperando";
import { FaixaTravas } from "@/components/tarefa/Referencias";
import { ExibicaoDaLinhaDoTempo } from "@/components/tarefa/ExibicaoDaLinha";
import { ItensNovoRegistro, Timeline } from "@/components/tarefa/Timeline";
import { Button } from "@/components/ui/button";
import { Segmentado } from "@/components/ui/controles";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { Dica } from "@/components/ui/popover";
import { ehFocoHoje, semRegistro } from "@/lib/acoes";
import { aberta, dataLocal } from "@/lib/lembretes";
import { EXIBICAO_PADRAO, type ExibicaoDaLinha, contarAbertos, escolhasDeTodos, normalizarExibicaoDaLinha } from "@/lib/linha-do-tempo";
import { usePref } from "@/lib/preferencias";
import { promptPrepararReuniao } from "@/lib/prompts";
import { Rascunho, apagarRascunho, apagarReuniao, lerReuniao, listarRascunhos } from "@/lib/rascunhos";
import { type Reuniao, reuniaoTemConteudo } from "@/lib/reuniao";
import { Registro, TipoRegistro, dataCurta, formatarDataHora, ordenarRegistros, passosAbertos, tipoInfo } from "@/lib/tipos";
import { cn } from "@/lib/utils";

// Filtro rápido da linha do tempo. "Atividades" junta tudo que não é reunião nem marco
// (atividade, impedimento, decisão e nota), para nenhum registro ficar sem lugar.
type Filtro = "tudo" | "reuniao" | "atividade" | "marco";
const FILTROS: { valor: Filtro; rotulo: string }[] = [
  { valor: "tudo", rotulo: "Tudo" },
  { valor: "reuniao", rotulo: "Reuniões" },
  { valor: "atividade", rotulo: "Atividades" },
  { valor: "marco", rotulo: "Marcos" },
];
// Botões do cabeçalho: com rótulo quando o cabeçalho é largo, só o ícone (quadrado) quando é estreito.
const SO_ICONE = "@max-5xl/cabecalho:w-8 @max-5xl/cabecalho:px-0";
const ROTULO = "hidden @5xl/cabecalho:inline";

const noFiltro = (r: Registro, f: Filtro) =>
  f === "tudo" || (f === "reuniao" ? r.tipo === "reuniao" : f === "marco" ? r.tipo === "marco" : r.tipo !== "reuniao" && r.tipo !== "marco");
// "Só com decisões" (3.23) corta de outro jeito e cruza com o filtro de tipo: qualquer registro que tenha algo no
// campo Decisões, mais os do tipo decisão. É um botão de ligar e desligar, e não um quinto filtro, porque a barra
// da linha do tempo tem que caber numa linha em 1366x768 (3.7).
const temDecisao = (r: Registro) => r.tipo === "decisao" || !!r.decisoes?.trim();

/** Título que mostra a dica com o texto inteiro só quando não coube nas duas linhas do cabeçalho. */
function TituloTarefa({ texto }: { texto: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [cortado, setCortado] = useState(false);
  useEffect(() => {
    const h1 = ref.current?.parentElement;
    if (!h1) return;
    const medir = () => setCortado(h1.scrollHeight > h1.clientHeight + 1 || h1.scrollWidth > h1.clientWidth + 1);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(h1);
    return () => ro.disconnect();
  }, [texto]);
  return (
    <Dica texto={cortado ? texto : ""} side="bottom" align="start">
      <span ref={ref}>{texto}</span>
    </Dica>
  );
}

export default function PaginaTarefa() {
  // useSearchParams exige Suspense no Next 16.
  return <Suspense><Conteudo /></Suspense>;
}

function Conteudo() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const registroPedido = useSearchParams().get("r");
  const { dados, atualizarTarefa, atualizarComVolta, toast } = useNexo();
  const acoes = useAcoesTarefa();
  const confirmar = useConfirmar();

  const [editando, setEditando] = useState(false);
  const [editor, setEditor] = useState<{ aberto: boolean; registro?: Registro | null; tipo?: TipoRegistro }>({ aberto: false });
  const [prompt, setPrompt] = useState<null | "panorama" | "reuniao">(null);
  // o panorama inteiro (3.26): aberto pelo cartão da lateral (na parte clicada) ou pelo menu do Copilot
  const [verPanorama, setVerPanorama] = useState<{ aberto: boolean; secao?: SecaoDoPanorama }>({ aberto: false });
  const [filtro, setFiltro] = useState<Filtro>("tudo");
  const [soDecisoes, setSoDecisoes] = useState(false);
  const [destaque, setDestaque] = useState<string | null>(null);
  // Versões antigas gravaram "1"/"0" nesta chave; Boolean(Number()) entende os dois formatos.
  const [prefRecentes, setPrefRecentes] = usePref<boolean>("recentesPrimeiro", false);
  const recentes = Boolean(Number(prefRecentes));
  // Como mostrar os cards (3.31): a preferência vale para todas as tarefas; o que o usuário abriu ou recolheu vale
  // só para esta tarefa, enquanto ela está na tela (trocar de tarefa ou de jeito de mostrar começa do zero).
  const [prefExibicao, setPrefExibicao] = usePref<ExibicaoDaLinha>("linhaDoTempo", EXIBICAO_PADRAO);
  const exibicao = useMemo(() => normalizarExibicaoDaLinha(prefExibicao), [prefExibicao]);
  const [escolhas, setEscolhas] = useState<Record<string, boolean>>({});
  useEffect(() => { setEscolhas({}); }, [id]);
  const mudarExibicao = (e: ExibicaoDaLinha) => {
    if (e.modo !== exibicao.modo || e.recenteAberto !== exibicao.recenteAberto) setEscolhas({});
    setPrefExibicao(e);
  };

  // Rascunhos de registro que ficaram sem salvar (editor fechado, F5, janela fechada, travamento).
  // Relê sempre que o editor fecha.
  const [rascunhos, setRascunhos] = useState<Rascunho[]>([]);
  useEffect(() => {
    if (!editor.aberto) setRascunhos(listarRascunhos(id));
  }, [editor.aberto, id]);

  // Reunião começada no modo reunião e ainda não salva (fica no navegador até virar registro).
  const [reuniao, setReuniao] = useState<Reuniao | null>(null);
  useEffect(() => {
    const x = lerReuniao(id);
    setReuniao(x && (reuniaoTemConteudo(x) || x.inicio > 0) ? x : null);
  }, [id]);

  const tarefa = dados?.tarefas.find((t) => t.id === id);
  const cat = dados?.categorias.items.find((c) => c.id === tarefa?.categoriaId);

  // Leva a linha do tempo até um registro e acende o card por um instante.
  const relogio = useRef<ReturnType<typeof setTimeout> | null>(null);
  const irPara = useCallback((registroId: string, bloco: ScrollLogicalPosition = "center") => {
    setFiltro("tudo");
    setSoDecisoes(false);
    setDestaque(registroId);
    setEscolhas((x) => (x[registroId] ? x : { ...x, [registroId]: true })); // o card recolhido abre para ser visto
    if (relogio.current) clearTimeout(relogio.current);
    relogio.current = setTimeout(() => setDestaque(null), 2200);
    // Espera o card existir na tela (filtro trocado, registro recém-criado).
    setTimeout(() => document.getElementById(`reg-${registroId}`)?.scrollIntoView({ behavior: "smooth", block: bloco }), 60);
  }, []);
  useEffect(() => () => {
    if (relogio.current) clearTimeout(relogio.current);
  }, []);

  // Quando nasce um registro (salvo no editor, ou o marco de uma troca de status), mostra onde ele entrou.
  const conhecidos = useRef<{ tarefa: string; ids: Set<string> } | null>(null);
  useEffect(() => {
    if (!tarefa) return;
    const ids = new Set(tarefa.registros.map((r) => r.id));
    const antes = conhecidos.current;
    conhecidos.current = { tarefa: tarefa.id, ids };
    if (!antes || antes.tarefa !== tarefa.id) return;
    const novos = tarefa.registros.filter((r) => !antes.ids.has(r.id));
    if (!novos.length) return;
    irPara((novos.find((r) => r.tipo !== "marco") ?? novos[novos.length - 1]).id, "nearest");
  }, [tarefa, irPara]);

  // /tarefas/<id>?r=<registro> (resultado da busca): rola até o registro, acende o card e limpa o endereço.
  useEffect(() => {
    if (!registroPedido || !tarefa) return;
    if (tarefa.registros.some((r) => r.id === registroPedido)) irPara(registroPedido);
    router.replace(`/tarefas/${id}`);
  }, [registroPedido, tarefa, irPara, router, id]);

  if (!tarefa) {
    return (
      <Pagina titulo="Tarefa não encontrada" voltar={{ href: "/tarefas", rotulo: "Tarefas" }} estreita>
        <Vazio desenho="busca" titulo="Não achei esta tarefa" icone={<SearchX />}>
          <p>Ela pode ter sido movida para a lixeira (dá para restaurar em Configurações) ou o endereço está errado.</p>
          <Button asChild>
            <Link href="/tarefas"><ArrowLeft /> Voltar para as tarefas</Link>
          </Button>
        </Vazio>
      </Pagina>
    );
  }

  const ehAberta = aberta(tarefa);
  const foco = ehFocoHoje(tarefa);
  const ordenados = ordenarRegistros(tarefa.registros, recentes);
  const visiveis = ordenados.filter((r) => noFiltro(r, filtro) && (!soDecisoes || temDecisao(r)));
  const contagem = contarAbertos(visiveis, exibicao, escolhas);

  const registrar = (tipo: TipoRegistro) => setEditor({ aberto: true, tipo });

  const remover = async (r: Registro) => {
    const oQue = `${tipoInfo(r.tipo).nome} de ${dataCurta(r.data)}${r.titulo ? `: “${r.titulo}”` : ""}`;
    const ok = await confirmar({
      titulo: "Remover este registro da linha do tempo?",
      descricao: `${oQue}. Ele sai da linha do tempo, mas continua guardado dentro do arquivo da tarefa.`,
      confirmar: "Remover",
      perigo: true,
    });
    if (ok) await atualizarComVolta(tarefa.id, (t) => semRegistro(t, r.id), "Registro removido da linha do tempo.");
  };

  return (
    <>
      <Pagina
        semRolagem
        className="@container"
        quebrarTitulo
        voltar={{ href: "/tarefas", rotulo: "Tarefas" }}
        titulo={<TituloTarefa texto={tarefa.titulo} />}
        acoes={
          // Em cabeçalho estreito os botões viram só ícone (com nome e dica), para o título não ser cortado antes deles.
          <>
            {ehAberta && (
              <Dica texto={foco ? "Está no foco de hoje. Clique para tirar." : "Colocar no foco de hoje"}>
                <Button
                  variant="outline"
                  data-slot="foco"
                  data-ativo={foco || undefined}
                  aria-pressed={foco}
                  aria-label="Focar hoje"
                  onClick={() => acoes.alternarFoco(tarefa)}
                  className={cn(SO_ICONE, foco && "border-primary/45 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary dark:bg-primary/20 dark:text-foreground dark:hover:bg-primary/25")}
                >
                  <Target /> <span className={ROTULO}>Focar hoje</span> {foco && <Check className="hidden size-3.5 @5xl/cabecalho:block" strokeWidth={2.6} />}
                </Button>
              </Dica>
            )}
            {ehAberta && (
              <Dica texto="Modo reunião: pauta, anotações, decisões e ata numa tela só">
                <Button variant="outline" asChild data-slot="modo-reuniao" className={SO_ICONE}>
                  <Link href={`/tarefas/${tarefa.id}/reuniao`} aria-label="Modo reunião"><Presentation /> <span className={ROTULO}>Modo reunião</span></Link>
                </Button>
              </Dica>
            )}
            <DropdownMenu>
              <Dica texto="Prompts prontos com o histórico desta tarefa, para copiar e colar no Copilot">
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" data-slot="copilot-tarefa" aria-label="Copilot" className={cn(SO_ICONE, "aria-expanded:bg-accent")}>
                    <Sparkles className="text-primary" /> <span className={ROTULO}>Copilot</span>
                    <ChevronDown className="hidden size-3.5 opacity-60 @5xl/cabecalho:block" />
                  </Button>
                </DropdownMenuTrigger>
              </Dica>
              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuLabel>Prompts com o histórico desta tarefa</DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => setPrompt("panorama")} className="items-start" data-acao="gerar-panorama">
                  <Sparkles className="mt-0.5 !text-primary" />
                  <span className="flex flex-col">
                    {tarefa.panoramaIA ? "Gerar o panorama de novo" : "Panorama da tarefa"}
                    <span className="text-xs text-muted-foreground">Saúde, situação, pendências, riscos e próximos passos, guardados na tarefa</span>
                  </span>
                </DropdownMenuItem>
                {tarefa.panoramaIA && (
                  <DropdownMenuItem onSelect={() => setVerPanorama({ aberto: true })} className="items-start" data-acao="ver-panorama">
                    <History className="mt-0.5" />
                    <span className="flex flex-col">
                      Ver o último panorama
                      <span className="text-xs text-muted-foreground">De {dataCurta(dataLocal(tarefa.panoramaIA.geradoEm))}, com cada parte no seu lugar</span>
                    </span>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => setPrompt("reuniao")} className="items-start">
                  <WandSparkles className="mt-0.5 !text-primary" />
                  <span className="flex flex-col">
                    Preparar próxima reunião
                    <span className="text-xs text-muted-foreground">Pauta a partir do histórico e das pendências</span>
                  </span>
                </DropdownMenuItem>
                {aberta(tarefa) && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>Quando a tarefa não anda</DropdownMenuLabel>
                    <DropdownMenuItem onSelect={() => pedirAssistente({ tipo: "destravar", tarefaId: tarefa.id })} className="items-start" data-acao="destravar">
                      <Compass className="mt-0.5 !text-primary" />
                      <span className="flex flex-col">
                        Não sei como seguir
                        <span className="text-xs text-muted-foreground">Diga onde travou e receba um caminho em etapas pequenas</span>
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => pedirAssistente({ tipo: "quebrar", tarefaId: tarefa.id })} className="items-start" data-acao="quebrar">
                      <GitFork className="mt-0.5 !text-primary" />
                      <span className="flex flex-col">
                        Quebrar em tarefas menores
                        <span className="text-xs text-muted-foreground">Pedaços que dão para terminar, ligados na ordem certa</span>
                      </span>
                    </DropdownMenuItem>
                    {passosAbertos(tarefa).length > 1 && (
                      <DropdownMenuItem onSelect={() => pedirAssistente({ tipo: "limpar", tarefaIds: [tarefa.id] })} className="items-start" data-acao="limpar">
                        <Eraser className="mt-0.5 !text-primary" />
                        <span className="flex flex-col">
                          Limpar as pendências
                          <span className="text-xs text-muted-foreground">Juntar repetidos, reescrever os confusos e tirar o que não vale mais</span>
                        </span>
                      </DropdownMenuItem>
                    )}
                  </>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => router.push(`/perguntar?tarefa=${encodeURIComponent(tarefa.id)}`)} className="items-start" data-acao="conversar">
                  <MessagesSquare className="mt-0.5 !text-primary" />
                  <span className="flex flex-col">
                    Conversar sobre esta tarefa
                    <span className="text-xs text-muted-foreground">Pergunte o que quiser; a resposta pode voltar para a linha do tempo</span>
                  </span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Dica texto="Editar título, descrição e o resto da tarefa">
              <Button variant="outline" aria-label="Editar" onClick={() => setEditando(true)} className={SO_ICONE}><Pencil /> <span className={ROTULO}>Editar</span></Button>
            </Dica>
            <BotaoMenuTarefa tarefa={tarefa} semAbrir aoExcluir={() => router.push("/tarefas")} />
          </>
        }
        barra={
          <>
            <Propriedades tarefa={tarefa} cat={cat} />
            {/* fica no cabeçalho fixo: enquanto a tarefa espera alguém, isso é o que mais importa nela */}
            <FaixaEspera tarefa={tarefa} className="w-full" />
            {/* o chamado que trava a tarefa (link marcado como trava em Links e documentos) */}
            <FaixaTravas tarefa={tarefa} className="w-full" />
          </>
        }
      >
        <div className="mx-auto h-full w-full max-w-[1360px] overflow-y-auto @5xl:flex @5xl:overflow-hidden">
          {/* Coluna principal: descrição, Copilot e a linha do tempo */}
          {/* Sem padding em cima no contêiner que rola: senão a barra fixa da timeline para abaixo da borda e o conteúdo aparece por trás. */}
          {/* contêiner "linha": a barra da linha do tempo se ajusta à largura desta coluna, não à da janela */}
          <div data-slot="tarefa-principal" className="@container/linha min-w-0 px-6 pb-6 @5xl:flex-1 @5xl:overflow-y-auto @5xl:pb-12">
            <div aria-hidden className="h-4" />
            {tarefa.descricao && (
              <p data-slot="tarefa-descricao" className="mb-3 max-w-[78ch] text-sm leading-relaxed text-muted-foreground texto-pre">{tarefa.descricao}</p>
            )}

            {/* Uma linha só: título, filtros, ordem e os botões de registrar. Fica presa no topo ao rolar. */}
            <div data-slot="timeline-barra" className="sticky top-0 z-10 -mx-2 mb-2 flex flex-wrap items-center gap-x-2.5 gap-y-2 bg-background/95 px-2 py-2 backdrop-blur-sm after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-3 after:bg-linear-to-b after:from-background after:to-transparent">
              <h2 className="flex shrink-0 items-center gap-1.5 text-[13px] font-semibold tracking-tight sem-selecao">
                Linha do tempo <Contador n={tarefa.registros.length} />
              </h2>
              <Segmentado aria-label="Filtrar a linha do tempo" tamanho="sm" valor={filtro} aoMudar={setFiltro} opcoes={FILTROS} />
              {/* os dois jeitos de ver (só decisões, ordem) formam um par: juntos, ocupam menos da linha */}
              <div className="flex items-center gap-0.5">
              <Dica texto={soDecisoes ? "Mostrando só os registros com decisão. Clique para mostrar todos." : "Mostrar só os registros com decisão"}>
                <Button variant={soDecisoes ? "secondary" : "ghost"} size="icon-sm" data-slot="so-decisoes" aria-pressed={soDecisoes}
                  aria-label="Só registros com decisão" className={cn(soDecisoes && "text-primary")} onClick={() => setSoDecisoes((v) => !v)}>
                  <Gavel />
                </Button>
              </Dica>
              <Dica texto={recentes ? "Mais recentes primeiro. Clique para mostrar os mais antigos primeiro." : "Mais antigos primeiro. Clique para mostrar os mais recentes primeiro."}>
                <Button variant="ghost" size="icon-sm" data-slot="ordem" data-recentes={recentes || undefined}
                  aria-label={recentes ? "Ordem: mais recentes primeiro. Inverter" : "Ordem: mais antigos primeiro. Inverter"}
                  onClick={() => setPrefRecentes(!recentes)}>
                  {recentes ? <ArrowUpNarrowWide /> : <ArrowDownNarrowWide />}
                </Button>
              </Dica>
              <ExibicaoDaLinhaDoTempo exibicao={exibicao} aoMudar={mudarExibicao} abertos={contagem.abertos} recolhidos={contagem.recolhidos}
                aoAbrirTodos={() => setEscolhas((x) => ({ ...x, ...escolhasDeTodos(visiveis, true) }))}
                aoRecolherTodos={() => setEscolhas((x) => ({ ...x, ...escolhasDeTodos(visiveis, false) }))} />
              </div>
              <div className="ml-auto flex items-center gap-1.5">
                <Button size="sm" data-slot="registrar" data-tipo="reuniao" onClick={() => registrar("reuniao")}><Plus /> Reunião</Button>
                {/* em coluna estreita, impedimento (e depois atividade) ficam só com o ícone, com nome e dica */}
                <Dica texto="Registrar atividade">
                  <Button size="sm" variant="outline" data-slot="registrar" data-tipo="atividade" aria-label="Atividade"
                    className="@max-[46.5rem]/linha:w-7 @max-[46.5rem]/linha:px-0" onClick={() => registrar("atividade")}>
                    <IconeTipo tipo="atividade" /> <span className="hidden @[46.5rem]/linha:inline">Atividade</span>
                  </Button>
                </Dica>
                <Dica texto="Registrar impedimento">
                  <Button size="sm" variant="outline" data-slot="registrar" data-tipo="impedimento" aria-label="Impedimento"
                    className="@max-[51.5rem]/linha:w-7 @max-[51.5rem]/linha:px-0" onClick={() => registrar("impedimento")}>
                    <IconeTipo tipo="impedimento" /> <span className="hidden @[51.5rem]/linha:inline">Impedimento</span>
                  </Button>
                </Dica>
                <DropdownMenu>
                  <Dica texto="Decisão ou nota">
                    <DropdownMenuTrigger asChild>
                      <Button size="icon-sm" variant="outline" data-slot="registrar-outros" aria-label="Registrar decisão ou nota"><ChevronDown /></Button>
                    </DropdownMenuTrigger>
                  </Dica>
                  <DropdownMenuContent>
                    <ItensNovoRegistro tipos={["decisao", "nota"]} aoEscolher={registrar} />
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            {reuniao && (
              <div data-slot="reuniao-aviso" role="status"
                className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-info/30 bg-info/10 px-3.5 py-2.5 text-[13px] leading-snug">
                <Presentation className="size-4 shrink-0 text-info" />
                <span className="min-w-0 flex-1 basis-56">
                  Reunião ainda não salva{reuniao.titulo ? ` (“${reuniao.titulo}”)` : ""}
                  {reuniao.inicio > 0 ? `, começada em ${formatarDataHora(new Date(reuniao.inicio).toISOString())}` : ""}.
                </span>
                <div className="flex items-center gap-1.5">
                  <Button size="sm" asChild><Link href={`/tarefas/${tarefa.id}/reuniao`}>Continuar</Link></Button>
                  <Button size="sm" variant="outline" onClick={async () => {
                    const ok = await confirmar({
                      titulo: "Descartar esta reunião?",
                      descricao: "As anotações, decisões e passos capturados no modo reunião se perdem.",
                      confirmar: "Descartar",
                      perigo: true,
                    });
                    if (!ok) return;
                    apagarReuniao(tarefa.id);
                    setReuniao(null);
                  }}>Descartar</Button>
                </div>
              </div>
            )}
            {rascunhos.map((x) => {
              const reg = x.registroId ? tarefa.registros.find((r) => r.id === x.registroId) : null;
              if (x.registroId && !reg) return null; // o registro saiu da timeline; o rascunho não tem onde entrar
              const oQue = reg
                ? `edição de “${reg.titulo || tipoInfo(reg.tipo).nome}”`
                : `registro novo: ${tipoInfo(x.r.tipo).nome.toLowerCase()}${x.r.titulo ? `, “${x.r.titulo}”` : ""}`;
              return (
                <div key={x.registroId ?? "novo"} data-slot="rascunho-aviso" role="status"
                  className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-info/30 bg-info/10 px-3.5 py-2.5 text-[13px] leading-snug">
                  <History className="size-4 shrink-0 text-info" />
                  <span className="min-w-0 flex-1 basis-56">Rascunho não salvo ({oQue}), de {formatarDataHora(x.salvoEm)}.</span>
                  <div className="flex items-center gap-1.5">
                    <Button size="sm" onClick={() => setEditor(reg ? { aberto: true, registro: reg } : { aberto: true, tipo: x.r.tipo })}>Continuar</Button>
                    <Button size="sm" variant="outline" onClick={async () => {
                      const ok = await confirmar({
                        titulo: "Descartar este rascunho?",
                        descricao: "O que você tinha digitado neste registro se perde.",
                        confirmar: "Descartar",
                        perigo: true,
                      });
                      if (!ok) return;
                      apagarRascunho(tarefa.id, x.registroId);
                      setRascunhos(listarRascunhos(tarefa.id));
                    }}>Descartar</Button>
                  </div>
                </div>
              );
            })}
            {tarefa.registros.length === 0 ? (
              <Vazio desenho="linha" titulo="Nada registrado ainda" icone={<Plus />}>
                <p>Registre a primeira reunião ou atividade desta tarefa para começar a linha do tempo.</p>
                <Button onClick={() => registrar("reuniao")}><Plus /> Registrar reunião</Button>
              </Vazio>
            ) : visiveis.length === 0 ? (
              <Vazio compacto titulo={soDecisoes ? (filtro === "tudo" ? "Nenhuma decisão registrada nesta tarefa" : "Nenhum registro deste tipo com decisão") : "Nenhum registro deste tipo"}>
                <Button variant="outline" size="sm" onClick={() => { setFiltro("tudo"); setSoDecisoes(false); }}>Mostrar tudo</Button>
              </Vazio>
            ) : (
              <Timeline
                key={`${recentes}-${filtro}-${soDecisoes}`}
                tarefa={tarefa}
                registros={visiveis}
                recentes={recentes}
                destaque={destaque}
                comNovo={ehAberta && filtro === "tudo" && !soDecisoes}
                aoRegistrar={registrar}
                aoEditar={(r) => setEditor({ aberto: true, registro: r })}
                aoRemover={remover}
                exibicao={exibicao}
                escolhas={escolhas}
                aoAlternar={(rid, a) => setEscolhas((x) => ({ ...x, [rid]: a }))}
              />
            )}
          </div>

          {/* Lateral: pendências, links, pessoas, panorama e resumo */}
          <aside data-slot="tarefa-lateral" className="px-6 pb-12 @5xl:w-[364px] @5xl:shrink-0 @5xl:overflow-y-auto @5xl:pt-5 @5xl:pl-0">
            <Lateral
              className="grid items-start gap-4 @2xl:grid-cols-2 @5xl:grid-cols-1"
              tarefa={tarefa}
              aoIrPara={irPara}
              aoGerarPanorama={() => setPrompt("panorama")}
              aoAbrirPanorama={(secao) => setVerPanorama({ aberto: true, secao })}
            />
          </aside>
        </div>
      </Pagina>

      <TarefaForm aberto={editando} fechar={() => setEditando(false)} tarefa={tarefa} />
      <RegistroEditor aberto={editor.aberto} fechar={() => setEditor((e) => ({ ...e, aberto: false }))} tarefa={tarefa}
        registro={editor.registro} tipoInicial={editor.tipo} />
      <GerarPanorama
        tarefa={tarefa}
        cat={cat}
        aberto={prompt === "panorama"}
        fechar={() => setPrompt(null)}
        aoGuardar={() => setVerPanorama({ aberto: true })}
      />
      <JanelaPanorama
        tarefa={tarefa}
        aberto={verPanorama.aberto && !!tarefa.panoramaIA}
        secao={verPanorama.secao}
        fechar={() => setVerPanorama({ aberto: false })}
        aoGerar={() => { setVerPanorama({ aberto: false }); setPrompt("panorama"); }}
        aoIrPara={irPara}
      />
      <PromptModal
        aberto={prompt === "reuniao"}
        fechar={() => setPrompt(null)}
        titulo="Preparar próxima reunião"
        explicacao="Gera uma pauta com base no histórico e nas pendências. Use a resposta no Copilot mesmo, ou copie para as anotações do próximo registro."
        prompt={promptPrepararReuniao(tarefa, cat)}
      />
    </>
  );
}
