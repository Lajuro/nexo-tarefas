"use client";

// Tela "Assistente" (3.36): o lugar de trabalhar o dia com o Copilot. De manhã, "Começar o dia": dizer o que
// mudou nas tarefas, levar um prompt só e voltar com as atualizações e o plano. Depois, o plano de hoje.
// A tela Hoje continua sendo o painel; esta é o caminho guiado, e pode ser a tela em que o app abre.
// Desde a 3.37 o dia tem três momentos, no mesmo fluxo: a manhã (começar o dia), o meio ("Aconteceu uma coisa":
// contar a novidade e receber o resto do dia refeito) e o fim ("Fechar o dia": o que fica para o próximo dia de
// trabalho e a daily). Desde a 4.5, o plano e o fechamento chegam aqui por qualquer jeito: quem começa ou fecha o dia
// sem o Copilot (components/rotina) deixa guardado a mesma coisa. O que a tela mostra sai do que está guardado: o plano de hoje e o fechamento de hoje.

import { useCallback, useEffect, useRef, useState } from "react";
import { ClipboardCopy, MoonStar, Plus, RefreshCw, Sunrise, Undo2, X } from "lucide-react";
import { DiaFechado, useDailyDoDiaFechado } from "@/components/assistente/DiaFechado";
import { type FimDoFluxo, FluxoDoDia } from "@/components/assistente/FluxoDoDia";
import { SeloEmDia } from "@/components/assistente/Habito";
import { PlanoDeHoje } from "@/components/assistente/PlanoDeHoje";
import { type PedidoDeMomento, ouvirPedidoDeMomento, tomarPedidoDeMomento, useFechamentoDoDia, usePlanoDoDia } from "@/components/assistente/plano";
import { useNexo } from "@/components/Provider";
import { abrirFecharDia, abrirNovaTarefa } from "@/components/Shell";
import { Pagina, Vazio, copiarTexto } from "@/components/comum";
import { dataLonga } from "@/components/hoje/apoio";
import { useHoje } from "@/components/useHoje";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/popover";
import { type MomentoDoDia, textoDoPlanoDoDia } from "@/lib/dia";
import { type FechamentoDoDia, diaFechado } from "@/lib/fechar-dia";
import { lerDiaPendente } from "@/lib/rascunhos";
import { STATUS_ABERTOS, formatarDataHora } from "@/lib/tipos";

const ROTULO = "hidden @4xl/cabecalho:inline";
const SO_ICONE = "@max-4xl/cabecalho:w-8 @max-4xl/cabecalho:px-0";
const hora = (carimbo: string) => formatarDataHora(carimbo).slice(-5);

/** O fluxo aberto por um pedido (um botão, a paleta, outra tela). `n` muda a cada pedido, para o fluxo recomeçar. */
interface Aberto extends PedidoDeMomento { n: number }

/** Ao abrir a tela: o pedido que veio de outra tela ou, sem ele, a resposta colada que ficou esperando (F5 no meio da prévia). */
function aberturaInicial(): Aberto | null {
  if (typeof window === "undefined") return null;
  const pedido = tomarPedidoDeMomento();
  if (pedido) return { ...pedido, n: 0 };
  const r = lerDiaPendente();
  return r.resposta.trim() && r.momento !== "manha" ? { momento: r.momento, n: 0 } : null;
}

function CopiarDaily({ fechamento }: { fechamento: FechamentoDoDia }) {
  const { toast } = useNexo();
  const daily = useDailyDoDiaFechado(fechamento);
  const copiar = async () => {
    if (await copiarTexto(daily.texto)) toast("Daily copiada.");
    else toast("Não consegui copiar automaticamente.", "erro");
  };
  return <Button variant="outline" data-acao="copiar-daily" onClick={copiar}><ClipboardCopy /> Copiar daily</Button>;
}

export default function Assistente() {
  const { dados, toast } = useNexo();
  const hoje = useHoje();
  const { plano, por: planoPor } = usePlanoDoDia();
  const { fechamento, por: fechadoPor } = useFechamentoDoDia();
  const [aberto, setAberto] = useState<Aberto | null>(aberturaInicial);
  // com o dia fechado, a tela abre no fechamento; "Reabrir o dia" volta a mostrar o plano
  const [reaberto, setReaberto] = useState(false);
  const tarefas = dados?.tarefas ?? [];
  const abertas = tarefas.filter((t) => STATUS_ABERTOS.includes(t.status)).length;
  const fechado = diaFechado(fechamento, hoje) ? fechamento : null;

  const abrir = useCallback((p: PedidoDeMomento) => setAberto((a) => ({ ...p, n: (a?.n ?? 0) + 1 })), []);
  // pedido feito com a tela já aberta (a paleta, o ritual de fechar o dia)
  useEffect(() => ouvirPedidoDeMomento(abrir), [abrir]);

  // "durante o dia" só existe com um plano de hoje para refazer: sem ele, o pedido vira começar o dia
  const momento: MomentoDoDia | null = aberto ? (aberto.momento === "durante" && !plano ? "manha" : aberto.momento) : fechado && !reaberto ? null : plano ? null : "manha";
  const modo = momento ? (momento === "manha" ? "comecar" : momento) : fechado && !reaberto ? "fechado" : "plano";

  // ao trocar de momento (aplicou o dia, voltou a atualizar), a tela volta para o alto
  const topo = useRef<HTMLDivElement>(null);
  const modoAntes = useRef(modo);
  useEffect(() => {
    if (modoAntes.current !== modo) topo.current?.closest("[data-slot=pagina-corpo]")?.scrollTo({ top: 0 });
    modoAntes.current = modo;
  }, [modo]);

  const terminar = (como: FimDoFluxo) => {
    setAberto(null);
    // fechar o dia mostra o fechamento; qualquer outra coisa feita depois dele é o dia reaberto
    setReaberto(como !== "fechado" && !!fechado);
  };
  const voltar = () => setAberto(null);

  const copiar = async () => {
    if (!plano) return;
    if (await copiarTexto(textoDoPlanoDoDia(plano, tarefas))) toast("Plano de hoje copiado.");
    else toast("Não consegui copiar automaticamente.", "erro");
  };

  const situacao =
    modo === "fechado" ? `Dia fechado às ${hora(fechado!.feitoEm)}${fechadoPor ? `, por ${fechadoPor}` : ""}`
    : modo === "plano" ? `Dia começado às ${hora(plano!.feitoEm)}${plano!.refeitoEm ? `, refeito às ${hora(plano!.refeitoEm)}` : ""}${planoPor ? `, por ${planoPor}` : ""}`
    : modo === "fim" ? "Fechando o dia"
    : modo === "durante" ? "Atualizando o plano de hoje"
    : "Começar o dia";
  const descricao = (
    <span className="inline-flex max-w-full items-center gap-2">
      <span className="truncate">{dataLonga(hoje)}</span>
      <span aria-hidden className="text-muted-foreground/80">·</span>
      <span data-slot="momento-do-dia" className="shrink-0 font-medium text-foreground">{situacao}</span>
      <SeloEmDia className="hidden @3xl/cabecalho:inline-flex" />
    </span>
  );

  const botaoFechar = (
    <Dica texto="Fechar o dia: o que saiu, o que fica para o próximo dia de trabalho e a daily" atalho="Shift D">
      <Button variant="ghost" aria-label="Fechar o dia" data-acao="fechar-o-dia" onClick={() => abrirFecharDia({ jeito: "copilot" })} className={SO_ICONE}><MoonStar /> <span className={ROTULO}>Fechar o dia</span></Button>
    </Dica>
  );
  const acoes =
    modo === "fechado" ? (
      <>
        <Dica texto="Volta a mostrar o plano de hoje. O fechamento continua guardado.">
          <Button variant="ghost" aria-label="Reabrir o dia" data-acao="reabrir-o-dia" onClick={() => setReaberto(true)} className={SO_ICONE}><Undo2 /> <span className={ROTULO}>Reabrir o dia</span></Button>
        </Dica>
        <CopiarDaily fechamento={fechado!} />
      </>
    ) : modo === "plano" ? (
      <>
        <Dica texto="Copia o plano de hoje em texto simples">
          <Button variant="ghost" aria-label="Copiar o plano" data-acao="copiar-plano" onClick={copiar} className={SO_ICONE}><ClipboardCopy /> <span className={ROTULO}>Copiar o plano</span></Button>
        </Dica>
        {fechado ? (
          <Dica texto={`O dia foi fechado às ${hora(fechado.feitoEm)}: o resumo, a daily e o que ficou para o próximo dia`}>
            <Button variant="ghost" aria-label="Ver o fechamento" data-acao="ver-o-fechamento" onClick={() => setReaberto(false)} className={SO_ICONE}><MoonStar /> <span className={ROTULO}>Ver o fechamento</span></Button>
          </Dica>
        ) : botaoFechar}
        <Dica texto="Aconteceu uma coisa? Conte o que mudou: o Copilot atualiza as tarefas e refaz o resto do dia">
          <Button variant="outline" data-acao="refazer-o-plano" onClick={() => abrir({ momento: "durante" })}><RefreshCw /> Atualizar e replanejar</Button>
        </Dica>
      </>
    ) : aberto ? (
      <Button variant="outline" data-acao="voltar-ao-plano" onClick={voltar}><X /> {fechado && !reaberto ? "Voltar ao fechamento" : plano ? "Voltar ao plano de hoje" : "Voltar"}</Button>
    ) : fechado ? (
      <Button variant="ghost" data-acao="ver-o-fechamento" onClick={() => setReaberto(false)}><MoonStar /> Ver o fechamento</Button>
    ) : botaoFechar;

  if (dados && abertas === 0 && !fechado)
    return (
      <Pagina titulo="Assistente" descricao={dataLonga(hoje)}>
        <div data-slot="assistente" data-modo="vazio">
          <Vazio desenho="dia" titulo="Ainda não há o que planejar" icone={<Sunrise />}>
            <p>O Assistente monta o seu dia a partir das tarefas abertas. Cadastre a primeira e volte aqui amanhã cedo: ele pergunta o que mudou e devolve o plano.</p>
            <Button onClick={() => abrirNovaTarefa()}><Plus /> Criar uma tarefa</Button>
          </Vazio>
        </div>
      </Pagina>
    );

  return (
    <Pagina titulo="Assistente" descricao={descricao} acoes={acoes}>
      <div ref={topo} data-slot="assistente" data-modo={modo} className="@container">
        {momento ? (
          <FluxoDoDia key={`${momento}:${aberto?.n ?? 0}`} momento={momento} plano={plano} inicio={aberto ? { tarefaId: aberto.tarefaId, direto: aberto.direto } : undefined} aoTerminar={terminar} />
        ) : modo === "fechado" ? (
          <DiaFechado fechamento={fechado!} />
        ) : (
          <PlanoDeHoje plano={plano!} aoAtualizar={(como) => abrir({ momento: "durante", ...como })} />
        )}
      </div>
    </Pagina>
  );
}
