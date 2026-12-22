"use client";

// Rotina: a semana no topo (o que foi lançado e o que falta), o dia planejado em blocos de horário, a jornada (a hora
// de sair, antes e depois de entrar), os blocos da semana inteira e o banco de horas. O que é gravado é só o plano e o ponto (jornada.json); a hora de saída, a hora extra e
// os saldos são contas feitas na hora em lib/jornada.ts.

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { CalendarRange, ChevronDown, ChevronLeft, ChevronRight, Columns3, CopyPlus, Ellipsis, Eraser, LayoutList, Palmtree, Plus, Repeat, RotateCcw, Scale, Settings2 } from "lucide-react";
import { toast as sonner } from "sonner";
import { useNexo } from "@/components/Provider";
import { useRegistrarBloco } from "@/components/jornada/useRegistrarBloco";
import { useConfirmar } from "@/components/Raiz";
import { useHoje } from "@/components/useHoje";
import { Pagina, Vazio } from "@/components/comum";
import { AjustarPonto, BlocoForm, ConfigurarJornada, DiaPadrao, type PedidoDeBloco } from "@/components/jornada/Formularios";
import { BancoDeHoras } from "@/components/jornada/BancoDeHoras";
import { PainelComoFoi } from "@/components/jornada/ComoFoi";
import { FaixaDaSemana } from "@/components/jornada/FaixaDaSemana";
import { FolgaPorPeriodo, LancarDias } from "@/components/jornada/LancarDias";
import { LinhaDoDia } from "@/components/jornada/LinhaDoDia";
import { PainelDaJornada } from "@/components/jornada/PainelDaJornada";
import { AvisoDeExtra, FocosSemHorario } from "@/components/jornada/Paineis";
import { BarraDaCarga, useCargaDoDia } from "@/components/carga/CargaDoDia";
import { encaixarFocos } from "@/lib/carga-do-dia";
import { VisaoSemana } from "@/components/jornada/VisaoSemana";
import { diaCurto } from "@/components/jornada/situacao";
import { useJornada, useMinuto } from "@/components/jornada/pecas";
import { Button } from "@/components/ui/button";
import { Segmentado } from "@/components/ui/controles";
import { Calendario } from "@/components/ui/data";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { Dica, Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  NOME_DO_DIA, blocosDoDia, comBloco, comDiaPadrao, comPlanoProprio, contarPonto, diaDaSemana, diaDe, duracao, emHora, novoBloco, pausaPlanejada, proximoVago, resumoDoPlano, semBloco, semanaDe, somarDiasA,
} from "@/lib/jornada";
import { blocosSemResposta } from "@/lib/desfecho";
import { comPlanoCopiado, diasParaLancar, proximoDiaComExpediente, situacaoDoDia } from "@/lib/lancamentos";
import { agoraISO, dataReal } from "@/lib/tipos";
import type { BlocoDaJornada, Tarefa } from "@/lib/tipos";

type Visao = "dia" | "semana" | "banco";
const DATA_LONGA = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });
const porExtenso = (data: string) => {
  const [a, m, d] = data.split("-").map(Number);
  const t = DATA_LONGA.format(new Date(a, m - 1, d));
  return t.charAt(0).toUpperCase() + t.slice(1);
};

export default function PaginaRotina() {
  // useSearchParams exige Suspense no Next 16.
  return <Suspense><Conteudo /></Suspense>;
}

function Conteudo() {
  const { dados, toast } = useNexo();
  const confirmar = useConfirmar();
  const params = useSearchParams();
  const hoje = useHoje();
  const agora = useMinuto();
  const { jornada, salvarDia, salvarDias, salvarConfig, ilegivel } = useJornada();
  const pedida = params.get("d");
  const [data, setData] = useState(dataReal(pedida) ? pedida : hoje);
  const { registrar, jaRegistrado, tarefaDoBloco } = useRegistrarBloco(data);
  const [visao, setVisao] = useState<Visao>(params.get("v") === "banco" ? "banco" : params.get("v") === "semana" ? "semana" : "dia");
  const [pedido, setPedido] = useState<(PedidoDeBloco & { chave: number; data: string }) | null>(null);
  const [lancando, setLancando] = useState(params.get("lancar") === "1");
  const [folga, setFolga] = useState(false);
  const [calendario, setCalendario] = useState(false);
  const [ajustando, setAjustando] = useState<string | null>(null);
  const [diaPadrao, setDiaPadrao] = useState(false);
  const [configurando, setConfigurando] = useState(false);

  // quem deixou a tela aberta em "hoje" acompanha a virada do dia
  const [ultimoHoje, setUltimoHoje] = useState(hoje);
  useEffect(() => {
    if (hoje === ultimoHoje) return;
    setData((d) => (d === ultimoHoje ? hoje : d));
    setUltimoHoje(hoje);
  }, [hoje, ultimoHoje]);

  const ehHoje = data === hoje;
  const dia = diaDe(jornada, data);
  const { blocos, doPadrao } = useMemo(() => blocosDoDia(jornada, data), [jornada, data]);
  const conta = useMemo(() => contarPonto(jornada.config, jornada.dias.get(data), data, ehHoje ? agora : null), [jornada, data, ehHoje, agora]);
  // a saída que está sendo simulada no painel da jornada: o fim do expediente na linha do dia acompanha
  const [simulada, setSimulada] = useState<number | null>(null);
  const resumo = useMemo(
    () => resumoDoPlano(blocos, conta.esperado, pausaPlanejada(jornada.config, jornada.dias.get(data)), conta.estado !== "sem-registro" ? conta.saidaPrevista : conta.esperado > 0 ? simulada : null),
    [blocos, conta.esperado, conta.estado, conta.saidaPrevista, jornada, data, simulada],
  );
  const tarefas = useMemo(() => new Map((dados?.tarefas ?? []).map((t) => [t.id, t])), [dados?.tarefas]);
  const carga = useCargaDoDia(data);
  const semResposta = useMemo(() => (ehHoje ? blocosSemResposta(blocos, agora) : []), [blocos, ehHoje, agora]);
  const paraLancar = useMemo(() => diasParaLancar(jornada, hoje), [jornada, hoje]);
  const situacao = useMemo(() => situacaoDoDia(jornada, data, hoje), [jornada, data, hoje]);
  const proximo = proximoDiaComExpediente(jornada, data);
  const nomeDoDia = NOME_DO_DIA[diaDaSemana(data)].toLowerCase();

  const novo = (inicial: Partial<BlocoDaJornada>, dia = data) => setPedido({ inicial, chave: Date.now(), data: dia });
  const novoNoVago = (extra: Partial<BlocoDaJornada> = {}) => {
    const vago = proximoVago(blocos, ehHoje ? agora : blocos.length ? 0 : 8 * 60, 60) ?? { inicio: 9 * 60, fim: 10 * 60 };
    novo({ tipo: "atividade", inicio: emHora(vago.inicio), fim: emHora(vago.fim), ...extra });
  };
  const gravarBloco = (b: BlocoDaJornada, dia = data) => salvarDia(dia, (d, c) => comBloco(d, c, b));
  const tirarBloco = (id: string, titulo: string, dia = data) => void salvarDias([dia], (d, c) => semBloco(d, c, id), `“${titulo || "Bloco"}” saiu do plano.`);
  // bloco de tarefa cumprido: o aviso oferece levar o que foi feito para a linha do tempo dela (3.46)
  const marcar = async (b: BlocoDaJornada, feito: boolean, noDia = data) => {
    const ok = await gravarBloco({ ...b, feito }, noDia);
    if (noDia !== data) return;
    if (!ok || !feito || !tarefaDoBloco(b) || jaRegistrado(b)) return;
    sonner("Bloco cumprido.", {
      description: "Quer levar para a linha do tempo da tarefa?",
      duration: 6000,
      action: { label: "Virar registro", onClick: () => void registrar({ ...b, feito: true }) },
    });
  };
  // o horário sugerido já vem do tamanho que o foco pede (4.3), no primeiro lugar em que ele cabe
  const encaixar = (t: Tarefa) => {
    const lugar = encaixarFocos(carga, jornada, t.id).blocos[0];
    const bloco = { tipo: "tarefa" as const, tarefaId: t.id, titulo: t.titulo };
    if (lugar) novo({ ...bloco, inicio: lugar.inicio, fim: lugar.fim });
    else novoNoVago(bloco);
  };

  const copiarPara = async (destino: string) => {
    if (blocosDoDia(jornada, destino).blocos.length && jornada.dias.get(destino)?.planejado && !(await confirmar({ titulo: `Trocar o plano de ${diaCurto(destino)}?`, descricao: "Esse dia já tem um plano montado, e ele dá lugar a uma cópia deste. Dá para desfazer.", confirmar: "Trocar" }))) return;
    void salvarDias([destino], (d) => comPlanoCopiado(d, blocos), `Plano copiado para ${diaCurto(destino)}.`);
  };
  const voltarAoPadrao = async () => {
    if (!(await confirmar({ titulo: "Voltar ao dia padrão?", descricao: `O plano que você montou para este dia sai e ${nomeDoDia} volta a seguir o dia padrão. O ponto (entrada, pausas e saída) não muda.`, confirmar: "Voltar ao padrão" }))) return;
    if (await salvarDia(data, (d) => comDiaPadrao(d))) toast("O dia voltou a seguir o dia padrão.");
  };
  const limpar = () => void salvarDias([data], (d, c) => ({ ...comPlanoProprio(d, c), blocos: [], atualizadoEm: agoraISO() }), "Plano do dia limpo.");
  const virarPadrao = async () => {
    if (!(await confirmar({ titulo: `Usar este dia como padrão de ${nomeDoDia}?`, descricao: `Os blocos de atividade e de pausa deste dia passam a ser o dia padrão de ${nomeDoDia}. Blocos de tarefa ficam de fora, porque tarefa não se repete toda semana.`, confirmar: "Usar como padrão" }))) return;
    const modelo = blocos.filter((b) => b.tipo !== "tarefa").map((b) => novoBloco({ tipo: b.tipo, titulo: b.titulo, inicio: b.inicio, fim: b.fim, nota: b.nota }));
    if (await salvarConfig((c) => ({ ...c, padrao: { ...c.padrao, [String(diaDaSemana(data))]: modelo } }))) toast(`Dia padrão de ${nomeDoDia} atualizado.`);
  };

  const acoes = (
    <>
      <Segmentado
        aria-label="Visão"
        valor={visao}
        aoMudar={setVisao}
        opcoes={[
          { valor: "dia", rotulo: "Dia", icone: <LayoutList /> },
          { valor: "semana", rotulo: "Semana", icone: <Columns3 /> },
          { valor: "banco", rotulo: "Banco de horas", icone: <Scale /> },
        ]}
      />
      <Dica texto="Os blocos que se repetem em cada dia da semana">
        <Button variant="outline" data-slot="abrir-dia-padrao" onClick={() => setDiaPadrao(true)}><Repeat /> Dia padrão</Button>
      </Dica>
      <Dica texto="Horas por dia, pausa, dias de trabalho e avisos">
        <Button variant="outline" data-slot="abrir-config-jornada" onClick={() => setConfigurando(true)}><Settings2 /> Jornada</Button>
      </Dica>
      {visao !== "banco" && <Button data-slot="novo-bloco" onClick={() => novoNoVago()}><Plus /> Novo bloco</Button>}
    </>
  );

  const cumpridos = blocos.filter((b) => b.feito).length;
  const cabecalhoDoDia = (
    <header className="flex min-h-12 shrink-0 items-center gap-2 border-b py-1.5 pr-2 pl-2.5">
      <div className="flex">
        <Dica texto="Dia anterior"><Button variant="ghost" size="icon-sm" aria-label="Dia anterior" onClick={() => setData(somarDiasA(data, -1))}><ChevronLeft /></Button></Dica>
        <Dica texto="Dia seguinte"><Button variant="ghost" size="icon-sm" aria-label="Dia seguinte" onClick={() => setData(somarDiasA(data, 1))}><ChevronRight /></Button></Dica>
      </div>
      <h2 className="min-w-0">
        <Popover open={calendario} onOpenChange={setCalendario}>
          <Dica texto="Escolher outro dia">
            <PopoverTrigger asChild>
              <button type="button" data-slot="dia-da-rotina" aria-label={`Dia da rotina: ${porExtenso(data)}`} className="flex h-8 max-w-full items-center gap-1.5 rounded-md px-1.5 text-[15px] titulo outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40 data-[state=open]:bg-accent">
                <span className="truncate">{porExtenso(data)}</span>
                <ChevronDown aria-hidden className="size-3 shrink-0 opacity-50" />
              </button>
            </PopoverTrigger>
          </Dica>
          <PopoverContent align="start" className="w-auto p-3"><Calendario valor={data} aoMudar={(d) => { setData(d); setCalendario(false); }} /></PopoverContent>
        </Popover>
      </h2>
      {doPadrao && (
        <Dica texto={`Este dia ainda segue o dia padrão de ${nomeDoDia}. Qualquer mudança que você fizer vale só para ele.`}>
          <span data-slot="selo-dia-padrao" className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-dashed px-2 text-xs font-medium text-muted-foreground sem-selecao"><Repeat className="size-3" /> dia padrão</span>
        </Dica>
      )}
      <dl data-slot="resumo-do-plano" className="ml-auto flex shrink-0 items-baseline gap-3.5 text-xs tabular-nums">
        {blocos.length > 0 && (
          <>
            <div className="flex gap-1"><dt className="text-muted-foreground">Planejado</dt><dd data-slot="plano-trabalho" className="font-semibold">{duracao(resumo.trabalho)}</dd></div>
            {resumo.extra > 0 ? (
              <div className="flex gap-1"><dt className="text-alerta">Extra</dt><dd data-slot="plano-extra" className="font-semibold text-alerta">{duracao(resumo.extra)}</dd></div>
            ) : resumo.livre > 0 && (
              <div className="flex gap-1"><dt className="text-muted-foreground">Sem plano</dt><dd data-slot="plano-livre" className="font-semibold">{duracao(resumo.livre)}</dd></div>
            )}
            {cumpridos > 0 && <div className="flex gap-1"><dt className="text-muted-foreground">Cumpridos</dt><dd className="font-semibold">{cumpridos} de {blocos.length}</dd></div>}
          </>
        )}
      </dl>
      <DropdownMenu>
        <Dica texto="Mais ações para o plano deste dia">
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Mais ações para o plano deste dia" data-slot="menu-do-dia"><Ellipsis /></Button>
          </DropdownMenuTrigger>
        </Dica>
        <DropdownMenuContent align="end">
          <DropdownMenuItem disabled={!blocos.length} onSelect={() => void copiarPara(proximo)}><CopyPlus /> Copiar o plano para {diaCurto(proximo)}</DropdownMenuItem>
          <DropdownMenuItem disabled={!blocos.some((b) => b.tipo !== "tarefa")} onSelect={virarPadrao}><CalendarRange /> Usar como padrão de {nomeDoDia}</DropdownMenuItem>
          <DropdownMenuItem disabled={!dia.planejado} onSelect={voltarAoPadrao}><RotateCcw /> Voltar ao dia padrão</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setFolga(true)}><Palmtree /> Folga ou férias</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem perigo disabled={!blocos.length} onSelect={limpar}><Eraser /> Limpar o plano deste dia</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );

  const temPadrao = (jornada.config.padrao[String(diaDaSemana(data))] ?? []).length > 0;
  const vazio = blocos.length === 0 && (
    <Vazio desenho="dia" titulo={dia.folga ? "Dia de folga" : situacao === "feriado" ? "Feriado" : "Nenhum bloco neste dia"} className="rounded-full bg-[radial-gradient(closest-side,var(--card)_72%,transparent)] px-16 pt-8 pb-12">
      <p>Clique num horário para reservar 1 hora, ou arraste para escolher a duração.</p>
      <div className="flex flex-wrap justify-center gap-2">
        {temPadrao && dia.planejado && <Button variant="outline" size="sm" onClick={() => void salvarDias([data], (d) => comDiaPadrao(d), "O dia voltou a seguir o dia padrão.")}><Repeat /> Usar o dia padrão</Button>}
        {!temPadrao && <Button variant="outline" size="sm" onClick={() => setDiaPadrao(true)}><Repeat /> Montar um dia padrão</Button>}
      </div>
    </Vazio>
  );

  return (
    <Pagina
      titulo="Rotina"
      descricao="O dia em blocos de horário, a hora de sair e o banco de horas"
      acoes={acoes}
      semRolagem
      className="mx-auto flex w-full max-w-[1360px] flex-col px-6"
    >
      {ilegivel && (
        <p className="mb-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[13px] text-destructive">
          O arquivo jornada.json não pôde ser lido, então nada é gravado aqui até ele ser corrigido. Veja Configurações, em &quot;Saúde dos dados&quot;.
        </p>
      )}
      {visao !== "banco" && (
        <FaixaDaSemana {...{ jornada, data, hoje, agora, paraLancar }} aoIrPara={(d) => { setData(d); if (visao === "semana" && semanaDe(data).includes(d)) setVisao("dia"); }} aoLancar={() => setLancando(true)} />
      )}
      {visao === "dia" && (
        <div data-slot="rotina" data-data={data} className="mt-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-4 lg:flex-row lg:overflow-visible">
          <section aria-label="O plano do dia" className="flex min-h-[460px] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card elevado lg:min-h-0">
            {cabecalhoDoDia}
            <LinhaDoDia
              key={data}
              jornada={jornada}
              data={data}
              blocos={blocos}
              doPadrao={doPadrao}
              ehHoje={ehHoje}
              agora={agora}
              fimDoExpediente={resumo.fimDoExpediente}
              semJornada={conta.esperado === 0}
              alem={resumo.alemDoExpediente}
              ponto={dia.ponto}
              tarefas={tarefas}
              aoCriar={(ini, fim) => novo({ tipo: "atividade", inicio: emHora(ini), fim: emHora(fim) })}
              aoAbrir={(b) => setPedido({ bloco: b, chave: Date.now(), data })}
              aoMover={(b, ini, fim) => void gravarBloco({ ...b, inicio: emHora(ini), fim: emHora(fim), naoDeu: undefined })}
              aoMarcar={marcar}
              aoTirar={(b) => tirarBloco(b.id, b.titulo)}
              vazio={vazio}
            />
          </section>
          <aside className="flex w-full shrink-0 flex-col gap-4 lg:w-[360px] lg:overflow-y-auto lg:pb-2 esmaece-fim-y">
            {ehHoje && !dia.folga && <PainelComoFoi data={data} blocos={semResposta} />}
            <PainelDaJornada {...{ jornada, data, dia, conta, situacao, hoje, agora, blocos, resumo }} aoSimular={setSimulada} aoAjustar={() => setAjustando(data)} />
            <AvisoDeExtra resumo={resumo} esperado={conta.esperado} />
            {data >= hoje && (carga.focos.length > 0 || carga.estado === "nao-cabe") && <BarraDaCarga carga={carga} reservar={false} />}
            {data >= hoje && <FocosSemHorario carga={carga} aoEncaixar={encaixar} />}
          </aside>
        </div>
      )}
      {visao === "semana" && (
        <div className="mt-4 flex min-h-0 flex-1 flex-col pb-4">
          <VisaoSemana
            {...{ jornada, data, hoje, agora }}
            aoCriar={(d, ini, fim) => novo({ tipo: "atividade", inicio: emHora(ini), fim: emHora(fim) }, d)}
            aoAbrir={(d, b) => setPedido({ bloco: b, chave: Date.now(), data: d })}
            aoMarcar={(d, b, feito) => void marcar(b, feito, d)}
            aoIrPara={(d) => { setData(d); setVisao("dia"); }}
          />
        </div>
      )}
      {visao === "banco" && (
        <BancoDeHoras
          {...{ jornada, data, hoje, agora, paraLancar }}
          aoMudarData={setData}
          aoAbrirDia={(d) => { setData(d); setVisao("dia"); }}
          aoAjustar={setAjustando}
          aoLancar={() => setLancando(true)}
          aoFolga={() => setFolga(true)}
        />
      )}

      {pedido && (
        <BlocoForm
          key={pedido.chave}
          pedido={pedido}
          data={pedido.data}
          fechar={() => setPedido(null)}
          aoSalvar={(b) => void gravarBloco(b, pedido.data)}
          aoExcluir={(id) => tirarBloco(id, pedido.bloco?.titulo ?? "", pedido.data)}
        />
      )}
      {ajustando && <AjustarPonto key={ajustando} data={ajustando} fechar={() => setAjustando(null)} />}
      {lancando && paraLancar.length > 0 && <LancarDias dias={paraLancar} hoje={hoje} fechar={() => setLancando(false)} />}
      {folga && <FolgaPorPeriodo inicial={data} fechar={() => setFolga(false)} />}
      {diaPadrao && <DiaPadrao diaInicial={diaDaSemana(data)} fechar={() => setDiaPadrao(false)} />}
      {configurando && <ConfigurarJornada fechar={() => setConfigurando(false)} />}
    </Pagina>
  );
}
