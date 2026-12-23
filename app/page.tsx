"use client";

// Tela "Hoje": o dia numa lista só (4.4). Agora, Depois e Se sobrar tempo são uma sequência (lib/lista-do-dia.ts), e cada
// tarefa aparece uma vez, no primeiro lugar que a pede. O resto fica recolhido numa linha, no fim.

import { useMemo } from "react";
import { motion } from "motion/react";
import { Ban, CalendarDays, CircleCheckBig, ClipboardCopy, Eye, Hourglass, ListOrdered, MoonStar, Plus, SlidersHorizontal, Sunrise } from "lucide-react";
import { CartaoDaRotina } from "@/components/jornada/Ferramenta";
import { useNexo } from "@/components/Provider";
import { useDiaComecado } from "@/components/assistente/useHabito";
import { abrirFecharDia, abrirNovaTarefa, abrirComecarDia } from "@/components/Shell";
import { Pagina, Secao, Vazio, copiarTexto } from "@/components/comum";
import { Dica } from "@/components/ui/popover";
import { dailyDaManha } from "@/lib/fechamento";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/diversos";
import { CapturaRapida } from "@/components/hoje/CapturaRapida";
import { Depois } from "@/components/hoje/Depois";
import { AdicionarFoco, DetalheDeAgora, SemFoco, useFocar } from "@/components/hoje/FocoHoje";
import { AguardandoRetorno, BloqueadasEParadas, ProgressoDoDia } from "@/components/hoje/Laterais";
import { ParaFicarDeOlho, SeSobrarTempo } from "@/components/hoje/SeSobrarTempo";
import { FeitoHoje, type ParteDoResto, Resto } from "@/components/hoje/Resto";
import { PrimeirosPassos, usePrimeirosPassos } from "@/components/hoje/PrimeirosPassos";
import { BlocoDoAgente, temOQueMostrar, useCaixaDoAgente } from "@/components/agente/CaixaDoAgente";
import { FAIXA_DO_HORIZONTE, Horizonte } from "@/components/hoje/Horizonte";
import { useCeu } from "@/components/hoje/ceu";
import { ProximaAcao } from "@/components/hoje/ProximaAcao";
import { Participantes, Pauta } from "@/components/hoje/ReunioesDeHoje";
import { Semana, quantosNaSemana } from "@/components/hoje/Semana";
import { useListaDoDia } from "@/components/hoje/useListaDoDia";
import { dataLonga, useAgora } from "@/components/hoje/apoio";
import { itemLista, lista as cascata } from "@/lib/animacoes";
import { emHora, tarefaDaReuniao } from "@/lib/jornada";
import { resumoDoDia, saudacao, sugestoesDeFoco } from "@/lib/lembretes";
import { abrirPersonalizar } from "@/lib/moldura";
import { type BlocoHoje, LINHAS_HOJE, useTelaHoje } from "@/lib/tela-hoje";
import { hojeISO } from "@/lib/tipos";
import { cn } from "@/lib/utils";

// Os rituais do dia têm nome à vista quando o cabeçalho tem espaço (3.28); estreito, ficam só com o ícone e a dica.
const ROTULO = "hidden @4xl/cabecalho:inline";
const SO_ICONE = "@max-4xl/cabecalho:w-8 @max-4xl/cabecalho:px-0";

export default function Hoje() {
  const { dados, toast } = useNexo();
  const comecado = useDiaComecado();
  const agora = useAgora();
  const hoje = hojeISO();
  // A tela do jeito do usuário (Personalizar > Hoje): o que aparece, em que ordem e o nome na saudação.
  const { telaHoje } = useTelaHoje();
  const mostra = (id: BlocoHoje) => !telaHoje.ocultos.includes(id);
  // esconder um bloco nunca esconde uma tarefa: o que estaria nele volta para a lista de baixo
  const lista = useListaDoDia({ semTopo: !mostra("proxima"), semDepois: !mostra("foco") });
  const { agora: acao, carga } = lista;
  const { focar } = useFocar();
  // Primeiros passos (3.22): só para quem passou pelas boas-vindas, e só enquanto falta algum.
  const primeiros = usePrimeirosPassos();
  // A caixa do agente e o que ele fez hoje (3.45): o bloco só existe quando há algo.
  const agente = useCaixaDoAgente();
  const temAgente = mostra("agente") && temOQueMostrar(agente.caixa);
  // O céu da hora, com a rotina de hoje no fio (4.0).
  const { escopo } = useCeu();
  const ceu = mostra("horizonte") ? { desenho: <Horizonte />, faixa: FAIXA_DO_HORIZONTE, escopo } : undefined;
  const titulo = telaHoje.nome ? `${saudacao(agora)}, ${telaHoje.nome}` : saudacao(agora);

  const tarefas = useMemo(() => dados?.tarefas ?? [], [dados?.tarefas]);
  const categorias = dados?.categorias.items ?? [];
  // `hoje` entra nas dependências para a tela se refazer sozinha quando vira o dia com o app aberto.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const resumo = useMemo(() => resumoDoDia(tarefas), [tarefas, hoje]);

  // A frase do topo fala do dia (4.4): quantas coisas há pela frente e até quando. O que pede atenção tem o número no
  // menu e no sino.
  const ate = carga.janela && carga.janela.ate <= 1440 ? `, até as ${emHora(carga.janela.ate % 1440)}` : "";
  const andou = lista.feito.length > 0;
  const fraseDoDia = lista.pelaFrente > 0
    ? `${lista.pelaFrente === 1 ? "1 coisa" : `${lista.pelaFrente} coisas`} pela frente${ate}`
    : andou ? "Nada mais marcado para hoje" : "O dia ainda está em aberto";

  const copiarDaily = async () => {
    if (await copiarTexto(dailyDaManha({ tarefas }, hoje))) toast("Daily copiada: o que você fez no último dia, o que vai fazer hoje e os impedimentos.");
    else toast("Não consegui copiar automaticamente.", "erro");
  };

  // "Nova tarefa" já está na barra lateral, no atalho N e no campo de captura logo abaixo: aqui ficam os rituais do dia.
  const acoes = (
    <>
      {tarefas.length > 0 && (
        <Dica texto="Copia a daily: o que você fez no último dia de trabalho, o que vai fazer hoje e os impedimentos">
          <Button variant="ghost" aria-label="Copiar daily" data-acao="copiar-daily" onClick={copiarDaily} className={SO_ICONE}><ClipboardCopy /> <span className={ROTULO}>Copiar daily</span></Button>
        </Dica>
      )}
      {tarefas.length > 0 && (
        <Dica texto="Fechar o dia: o que saiu, o que fica para amanhã e a daily (Shift D)">
          <Button variant="ghost" aria-label="Fechar o dia" data-acao="fechar-o-dia" onClick={() => abrirFecharDia()} className={SO_ICONE}><MoonStar /> <span className={ROTULO}>Fechar o dia</span></Button>
        </Dica>
      )}
      <Dica texto="Personalizar esta tela: o que aparece, a ordem e o seu nome na saudação">
        <Button variant="ghost" size="icon" aria-label="Personalizar a tela Hoje" data-acao="personalizar-hoje" onClick={() => abrirPersonalizar("hoje")}><SlidersHorizontal /></Button>
      </Dica>
      {/* a mesma porta o dia inteiro (4.5): começado o dia, ela passa a ser a de rever o plano, sem gritar */}
      <Button variant={comecado ? "outline" : "default"} onClick={() => abrirComecarDia()} data-acao="planejar-o-dia" data-comecado={comecado || undefined}>
        <Sunrise /> {comecado ? "Rever o plano" : "Começar o dia"} <Kbd className={comecado ? undefined : "border-white/25 bg-black/12 text-white"}>D</Kbd>
      </Button>
    </>
  );

  if (tarefas.length === 0) {
    return (
      <Pagina titulo={titulo} descricao={dataLonga(hoje)} acoes={acoes} ceu={ceu}>
        {primeiros.visivel && <div className="@container mb-4"><PrimeirosPassos /></div>}
        {/* sem tarefa nenhuma, o agente já pode ter deixado uma pergunta (é comum começar o Nexo por ele) */}
        {temAgente && agente.caixa && (
          <div data-bloco="agente" className="mb-4">
            <BlocoDoAgente caixa={agente.caixa} ocupado={agente.ocupado} resolver={agente.resolver} desfazer={(id) => void agente.desfazer(id)} />
          </div>
        )}
        <CapturaRapida />
        <Vazio desenho="dia" titulo="Seu dia começa aqui" icone={<Sunrise />} className="mt-4">
          <p>
            Cadastre a primeira tarefa e o Nexo passa a lembrar você de prazos, pendências e retornos todos os dias.
            Para algo rápido, basta anotar no campo acima e apertar Enter.
          </p>
          <Button onClick={() => abrirNovaTarefa()}>
            <Plus /> Criar a primeira tarefa
          </Button>
        </Vazio>
      </Pagina>
    );
  }

  const sugestoes = sugestoesDeFoco(tarefas, 8).filter((x) => !carga.focos.some((f) => f.tarefa.id === x.tarefa.id) && x.tarefa.id !== acao?.tarefaId);
  const convidar = carga.focos.length === 0 && acao?.tipo !== "planejar";

  // embaixo da próxima ação: a tarefa de que ela fala (se é foco ou bloco de agora) ou a reunião, com o que dá para fazer ali
  const tarefaDeAgora = acao?.tarefaId ? tarefas.find((t) => t.id === acao.tarefaId) : undefined;
  const blocoDeAgora = acao?.blocoId ? lista.blocos.find((b) => b.id === acao.blocoId) : undefined;
  const focoDeAgora = carga.focos.find((f) => f.tarefa.id === acao?.tarefaId);
  const passoDito = [acao?.comando, acao?.outro?.comando].find((c) => c?.tipo === "concluir_passo");
  const detalhe = blocoDeAgora?.reuniao ? (
    (blocoDeAgora.reuniao.participantes.length > 0 || tarefaDaReuniao(blocoDeAgora)) && (
      <div className="flex flex-wrap items-center gap-2">
        <Participantes gente={blocoDeAgora.reuniao.participantes} className="mr-auto" />
        {tarefaDeAgora && <Pauta tarefa={tarefaDeAgora} participantes={blocoDeAgora.reuniao.participantes} />}
      </div>
    )
  ) : tarefaDeAgora && acao && acao.tipo !== "cobrar" && acao.tipo !== "sugestao" ? (
    <DetalheDeAgora key={tarefaDeAgora.id} tarefa={tarefaDeAgora} foco={focoDeAgora} grupo={lista.grupos.find((g) => g.tarefaId === tarefaDeAgora.id)} jaDito={passoDito?.tipo === "concluir_passo" ? passoDito.passoId : undefined} />
  ) : null;

  // O resto, numa linha. As duas listas seguem a ordem que o usuário deu; "de olho" e "feito hoje" só existem com algo dentro.
  const doResto: Record<(typeof LINHAS_HOJE)[number], ParteDoResto> = {
    aguardando: { id: "aguardando", nome: "Aguardando", icone: Hourglass, contagem: resumo.aguardando.length, conteudo: () => <AguardandoRetorno tarefas={resumo.aguardando} /> },
    bloqueadas: { id: "bloqueadas", nome: "Bloqueadas e paradas", icone: Ban, contagem: resumo.bloqueadas.length + resumo.paradas.length, conteudo: () => <BloqueadasEParadas bloqueadas={resumo.bloqueadas} paradas={resumo.paradas} /> },
  };
  const resto: ParteDoResto[] = [
    ...(mostra("precisa") && lista.deOlho.length ? [{ id: "de-olho", nome: "De olho", icone: Eye, contagem: lista.deOlho.length, conteudo: () => <ParaFicarDeOlho grupos={lista.deOlho} /> }] : []),
    ...telaHoje.laterais.filter((l): l is (typeof LINHAS_HOJE)[number] => (LINHAS_HOJE as readonly string[]).includes(l) && mostra(l)).map((l) => doResto[l]),
    ...(mostra("semana") ? [{ id: "semana", nome: "7 dias", icone: CalendarDays, contagem: quantosNaSemana(tarefas, hoje), conteudo: () => <Semana hoje={hoje} tarefas={tarefas} categorias={categorias} /> }] : []),
    ...(lista.feito.length ? [{ id: "feito", nome: "Feito hoje", icone: CircleCheckBig, contagem: lista.feito.length, conteudo: () => <FeitoHoje itens={lista.feito} /> }] : []),
  ];

  const laterais = telaHoje.laterais.filter((l): l is "rotina" | "progresso" => (l === "rotina" || l === "progresso") && mostra(l));
  const temPrincipal = mostra("proxima") || mostra("foco") || mostra("precisa") || mostra("captura") || resto.length > 0 || temAgente || primeiros.visivel;
  const duasColunas = temPrincipal && laterais.length > 0;

  return (
    <Pagina
      titulo={titulo}
      descricao={
        <span className="inline-flex max-w-full items-center gap-2">
          <span className="truncate">{dataLonga(hoje)}</span>
          <span aria-hidden className="text-muted-foreground/80">·</span>
          <span data-slot="frase-do-dia" data-pela-frente={lista.pelaFrente} className="inline-flex shrink-0 items-center gap-1.5 font-medium tabular-nums">
            <span aria-hidden className={cn("size-1.5 rounded-full", lista.pelaFrente > 0 ? "bg-primary" : andou ? "bg-sucesso" : "bg-muted-foreground/50")} />
            {fraseDoDia}
          </span>
        </span>
      }
      acoes={acoes}
      ceu={ceu}
    >
      <motion.div data-slot="hoje" variants={cascata} initial="escondido" animate="visivel" className="@container">
        {!temPrincipal && !laterais.length && (
          <Vazio titulo="Você escondeu todos os blocos desta tela" icone={<SlidersHorizontal />}>
            <p>Escolha o que quer ver aqui em Personalizar. Nada foi apagado: são só os blocos da tela.</p>
            <Button variant="outline" onClick={() => abrirPersonalizar("hoje")}>Escolher o que aparece</Button>
          </Vazio>
        )}
        <div className={cn("grid items-start gap-x-6 gap-y-6", duasColunas && "@5xl:grid-cols-[minmax(0,1fr)_19rem]")}>
          {temPrincipal && (
            <div className="@container/lista flex min-w-0 flex-col gap-6">
              {/* uma coisa a fazer agora, com o motivo: é por onde o dia anda (3.21) */}
              {mostra("proxima") && (
                <motion.div variants={itemLista} data-bloco="proxima"><ProximaAcao naLista>{detalhe}</ProximaAcao></motion.div>
              )}
              {temAgente && agente.caixa && (
                <motion.div variants={itemLista} data-bloco="agente">
                  <BlocoDoAgente caixa={agente.caixa} ocupado={agente.ocupado} resolver={agente.resolver} desfazer={(id) => void agente.desfazer(id)} />
                </motion.div>
              )}
              {primeiros.visivel && <motion.div variants={itemLista} data-bloco="primeiros-passos"><PrimeirosPassos /></motion.div>}
              {mostra("foco") && (
                <motion.div variants={itemLista} data-bloco="foco">
                  <Secao titulo={mostra("proxima") ? "Depois" : "Hoje"} icone={<ListOrdered />}
                    acoes={!convidar && sugestoes.length > 0 ? <AdicionarFoco sugestoes={sugestoes.slice(0, 5)} focar={focar} /> : undefined}>
                    <Depois linhas={lista.depois} carga={carga} semFoco={convidar ? <SemFoco sugestoes={sugestoes.slice(0, 5)} focar={focar} semAbertas={resumo.totalAbertas === 0} /> : undefined} />
                  </Secao>
                </motion.div>
              )}
              {mostra("captura") && <motion.div variants={itemLista} data-bloco="captura" className={mostra("foco") ? "-mt-3" : undefined}><CapturaRapida /></motion.div>}
              {mostra("precisa") && <motion.div variants={itemLista} data-bloco="precisa"><SeSobrarTempo lista={lista} carga={carga} /></motion.div>}
              {resto.length > 0 && <motion.div variants={itemLista}><Resto partes={resto} /></motion.div>}
            </div>
          )}
          {laterais.length > 0 && (
            <aside className="grid min-w-0 content-start items-start gap-4 @2xl:grid-cols-2 @5xl:grid-cols-1">
              {laterais.map((id) => (
                <motion.div key={id} variants={itemLista} data-bloco={id} className="min-w-0">
                  {id === "rotina" ? <CartaoDaRotina soPonto={mostra("foco")} /> : <ProgressoDoDia resumo={resumo} />}
                </motion.div>
              ))}
            </aside>
          )}
        </div>
      </motion.div>
    </Pagina>
  );
}
