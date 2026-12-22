"use client";

// Tela "Hoje": o lugar onde o dia começa. Mostra o foco escolhido, o que precisa de atenção,
// a semana que vem pela frente e o que já andou, sem precisar abrir tarefa por tarefa.

import { type ReactNode, useMemo } from "react";
import { motion } from "motion/react";
import { Ban, ClipboardCopy, Hourglass, MoonStar, Plus, SlidersHorizontal, Sunrise } from "lucide-react";
import { CartaoDaRotina } from "@/components/jornada/Ferramenta";
import { useNexo } from "@/components/Provider";
import { abrirFecharDia, abrirNovaTarefa, abrirPlanejarDia } from "@/components/Shell";
import { useLembretes } from "@/components/useLembretes";
import { Pagina, Vazio, copiarTexto } from "@/components/comum";
import { Dica } from "@/components/ui/popover";
import { dailyDaManha } from "@/lib/fechamento";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/diversos";
import { CapturaRapida } from "@/components/hoje/CapturaRapida";
import { FocoHoje } from "@/components/hoje/FocoHoje";
import { AguardandoRetorno, BloqueadasEParadas, ProgressoDoDia } from "@/components/hoje/Laterais";
import { PrecisaDeVoce } from "@/components/hoje/PrecisaDeVoce";
import { PrimeirosPassos, usePrimeirosPassos } from "@/components/hoje/PrimeirosPassos";
import { BlocoDoAgente, temOQueMostrar, useCaixaDoAgente } from "@/components/agente/CaixaDoAgente";
import { FAIXA_DO_HORIZONTE, Horizonte } from "@/components/hoje/Horizonte";
import { useCeu } from "@/components/hoje/ceu";
import { ProximaAcao } from "@/components/hoje/ProximaAcao";
import { ReunioesDeHoje, useReunioesDeHoje } from "@/components/hoje/ReunioesDeHoje";
import { Semana } from "@/components/hoje/Semana";
import { dataLonga, useAgora } from "@/components/hoje/apoio";
import { itemLista, lista } from "@/lib/animacoes";
import { resumoDoDia, saudacao } from "@/lib/lembretes";
import { abrirPersonalizar } from "@/lib/moldura";
import { type BlocoHoje, type LateralHoje, useTelaHoje } from "@/lib/tela-hoje";
import { hojeISO } from "@/lib/tipos";
import { cn } from "@/lib/utils";

// Os rituais do dia têm nome à vista quando o cabeçalho tem espaço (3.28); estreito, ficam só com o ícone e a dica.
const ROTULO = "hidden @4xl/cabecalho:inline";
const SO_ICONE = "@max-4xl/cabecalho:w-8 @max-4xl/cabecalho:px-0";

export default function Hoje() {
  const { dados, toast } = useNexo();
  const agora = useAgora();
  const hoje = hojeISO();
  const lembretesDoDia = useLembretes();
  // A tela do jeito do usuário (Personalizar > Hoje): o que aparece, em que ordem e o nome na saudação.
  const { telaHoje } = useTelaHoje();
  const mostra = (id: BlocoHoje) => !telaHoje.ocultos.includes(id);
  // As reuniões marcadas na rotina de hoje (3.21): o bloco só existe em dia que tem reunião.
  const reunioes = useReunioesDeHoje();
  // Primeiros passos (3.22): só para quem passou pelas boas-vindas, e só enquanto falta algum.
  const primeiros = usePrimeirosPassos();
  const temReunioes = mostra("reunioes") && reunioes.length > 0;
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

  // Conta por tarefa (uma tarefa atrasada, com passo vencido e sem retorno é uma coisa só): é o mesmo
  // número do sino e do menu.
  const { pedemAtencao } = lembretesDoDia;
  const aVistaEmPrecisa = useMemo(() => lembretesDoDia.grupos.filter((g) => g.gravidade !== "info" && g.tarefaId).map((g) => g.tarefaId), [lembretesDoDia.grupos]);
  const temCritico = lembretesDoDia.criticos > 0;
  const fraseDoDia =
    pedemAtencao === 0 ? "Tudo em dia" : pedemAtencao === 1 ? "1 tarefa pede sua atenção hoje" : `${pedemAtencao} tarefas pedem sua atenção hoje`;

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
      <Button onClick={() => abrirPlanejarDia()} data-acao="planejar-o-dia">
        <Sunrise /> Planejar o dia <Kbd className="border-white/25 bg-black/12 text-white">D</Kbd>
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

  // Coluna principal: no automático, o que está estourando vem antes do que foi escolhido; com tudo em dia, o foco sobe.
  const precisaPrimeiro = telaHoje.primeiro === "auto" ? pedemAtencao > 0 : telaHoje.primeiro === "precisa";
  const principais = (precisaPrimeiro ? (["precisa", "foco"] as const) : (["foco", "precisa"] as const)).filter(mostra);
  const paineis: Record<LateralHoje, { largo: boolean; conteudo: ReactNode }> = {
    rotina: { largo: true, conteudo: <CartaoDaRotina /> },
    progresso: { largo: true, conteudo: <ProgressoDoDia resumo={resumo} /> },
    aguardando: { largo: false, conteudo: <AguardandoRetorno tarefas={resumo.aguardando} icone={<Hourglass />} /> },
    bloqueadas: { largo: false, conteudo: <BloqueadasEParadas bloqueadas={resumo.bloqueadas} paradas={resumo.paradas} icone={<Ban />} /> },
  };
  const laterais = telaHoje.laterais.filter(mostra);
  // As reuniões de hoje abrem a coluna da direita, acima dos painéis que o usuário ordena: ficam à vista sem
  // empurrar "Precisa de você" para baixo.
  const temColunaDireita = laterais.length > 0 || temReunioes;
  const duasColunas = principais.length > 0 && temColunaDireita;
  const nadaAVista = principais.length === 0 && !temColunaDireita && !mostra("captura") && !mostra("semana") && !mostra("proxima") && !temAgente;

  return (
    <Pagina
      titulo={titulo}
      descricao={
        <span className="inline-flex max-w-full items-center gap-2">
          <span className="truncate">{dataLonga(hoje)}</span>
          <span aria-hidden className="text-muted-foreground/80">·</span>
          <span data-slot="frase-do-dia" className={cn("inline-flex shrink-0 items-center gap-1.5 font-medium", pedemAtencao ? "text-foreground" : "text-sucesso")}>
            <span
              aria-hidden
              className={cn("size-1.5 rounded-full", pedemAtencao === 0 ? "bg-sucesso" : temCritico ? "animate-pulso-suave bg-destructive" : "bg-alerta")}
            />
            {fraseDoDia}
          </span>
        </span>
      }
      acoes={acoes}
      ceu={ceu}
    >
      <motion.div data-slot="hoje" variants={lista} initial="escondido" animate="visivel" className="@container flex flex-col gap-4">
        {/* uma coisa a fazer agora, com o motivo: é por onde o dia anda (3.21) */}
        {mostra("proxima") && (
          <motion.div variants={itemLista} data-bloco="proxima">
            {/* o lembrete do que "Precisa de você" já mostra logo abaixo não se repete em "Depois disso" (3.28) */}
            <ProximaAcao jaAVista={mostra("precisa") ? aVistaEmPrecisa : undefined} />
          </motion.div>
        )}

        {temAgente && agente.caixa && (
          <motion.div variants={itemLista} data-bloco="agente">
            <BlocoDoAgente caixa={agente.caixa} ocupado={agente.ocupado} resolver={agente.resolver} desfazer={(id) => void agente.desfazer(id)} />
          </motion.div>
        )}

        {primeiros.visivel && (
          <motion.div variants={itemLista} data-bloco="primeiros-passos">
            <PrimeirosPassos />
          </motion.div>
        )}

        {mostra("captura") && (
          <motion.div variants={itemLista} data-bloco="captura">
            <CapturaRapida />
          </motion.div>
        )}

        {nadaAVista && (
          <Vazio titulo="Você escondeu todos os blocos desta tela" icone={<SlidersHorizontal />}>
            <p>Escolha o que quer ver aqui em Personalizar. Nada foi apagado: são só os blocos da tela.</p>
            <Button variant="outline" onClick={() => abrirPersonalizar("hoje")}>Escolher o que aparece</Button>
          </Vazio>
        )}

        {(principais.length > 0 || temColunaDireita) && (
          <div className={cn("mt-2 grid gap-x-6 gap-y-8", duasColunas && "@5xl:grid-cols-[minmax(0,1fr)_20rem]")}>
            {principais.length > 0 && (
              <div className="flex min-w-0 flex-col gap-8">
                {principais.map((id) => (
                  <motion.div key={id} variants={itemLista} data-bloco={id}>
                    {id === "precisa" ? <PrecisaDeVoce {...lembretesDoDia} /> : <FocoHoje focos={resumo.focos} tarefas={tarefas} categorias={categorias} />}
                  </motion.div>
                ))}
              </div>
            )}

            {temColunaDireita && (
              // Sem a coluna principal, os painéis ocupam a largura toda, lado a lado.
              <aside className={cn("grid min-w-0 content-start items-start gap-4 @xl:grid-cols-2", duasColunas ? "@5xl:grid-cols-1" : "@5xl:grid-cols-3")}>
                {temReunioes && (
                  <motion.div variants={itemLista} data-bloco="reunioes" className={cn("min-w-0", duasColunas && "@xl:col-span-2 @5xl:col-span-1")}>
                    <ReunioesDeHoje reunioes={reunioes} />
                  </motion.div>
                )}
                {laterais.map((id) => (
                  <motion.div key={id} variants={itemLista} data-bloco={id}
                    className={cn("min-w-0", paineis[id].largo && duasColunas && "@xl:col-span-2 @5xl:col-span-1")}>
                    {paineis[id].conteudo}
                  </motion.div>
                ))}
              </aside>
            )}
          </div>
        )}

        {mostra("semana") && (
          <motion.div variants={itemLista} className="mt-4" data-bloco="semana">
            <Semana hoje={hoje} tarefas={tarefas} categorias={categorias} />
          </motion.div>
        )}
      </motion.div>
    </Pagina>
  );
}
