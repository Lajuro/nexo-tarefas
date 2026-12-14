"use client";

// Tela "Assistente" (3.36): o lugar de trabalhar o dia com o Copilot. De manhã, "Começar o dia": dizer o que
// mudou nas tarefas, levar um prompt só e voltar com as atualizações e o plano. Depois, o plano de hoje.
// A tela Hoje continua sendo o painel; esta é o caminho guiado, e pode ser a tela em que o app abre.

import { useEffect, useRef, useState } from "react";
import { ClipboardCopy, MoonStar, Plus, RefreshCw, Sunrise, X } from "lucide-react";
import { ComecarODia } from "@/components/assistente/ComecarODia";
import { PlanoDeHoje } from "@/components/assistente/PlanoDeHoje";
import { usePlanoDoDia } from "@/components/assistente/plano";
import { useNexo } from "@/components/Provider";
import { abrirFecharDia, abrirNovaTarefa } from "@/components/Shell";
import { Pagina, Vazio, copiarTexto } from "@/components/comum";
import { dataLonga } from "@/components/hoje/apoio";
import { useHoje } from "@/components/useHoje";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/popover";
import { textoDoPlanoDoDia } from "@/lib/dia";
import { STATUS_ABERTOS, formatarDataHora } from "@/lib/tipos";

const ROTULO = "hidden @4xl/cabecalho:inline";
const SO_ICONE = "@max-4xl/cabecalho:w-8 @max-4xl/cabecalho:px-0";

export default function Assistente() {
  const { dados, toast } = useNexo();
  const hoje = useHoje();
  const { plano } = usePlanoDoDia();
  // com um plano de hoje guardado, a tela abre nele; "Atualizar e replanejar" volta ao fluxo
  const [refazendo, setRefazendo] = useState(false);
  const tarefas = dados?.tarefas ?? [];
  const abertas = tarefas.filter((t) => STATUS_ABERTOS.includes(t.status)).length;
  const modo = plano && !refazendo ? "plano" : "comecar";

  // ao trocar de momento (aplicou o dia, voltou a atualizar), a tela volta para o alto
  const topo = useRef<HTMLDivElement>(null);
  const modoAntes = useRef(modo);
  useEffect(() => {
    if (modoAntes.current !== modo) topo.current?.closest("[data-slot=pagina-corpo]")?.scrollTo({ top: 0 });
    modoAntes.current = modo;
  }, [modo]);

  const copiar = async () => {
    if (!plano) return;
    if (await copiarTexto(textoDoPlanoDoDia(plano, tarefas))) toast("Plano de hoje copiado.");
    else toast("Não consegui copiar automaticamente.", "erro");
  };

  const descricao = (
    <span className="inline-flex max-w-full items-center gap-2">
      <span className="truncate">{dataLonga(hoje)}</span>
      <span aria-hidden className="text-muted-foreground/80">·</span>
      <span data-slot="momento-do-dia" className="shrink-0 font-medium text-foreground">
        {modo === "plano" ? `Dia começado às ${formatarDataHora(plano!.feitoEm).slice(-5)}` : plano ? "Atualizando o plano de hoje" : "Começar o dia"}
      </span>
    </span>
  );

  const acoes =
    modo === "plano" ? (
      <>
        <Dica texto="Copia o plano de hoje em texto simples">
          <Button variant="ghost" aria-label="Copiar o plano" data-acao="copiar-plano" onClick={copiar} className={SO_ICONE}><ClipboardCopy /> <span className={ROTULO}>Copiar o plano</span></Button>
        </Dica>
        <Dica texto="Fechar o dia: o que saiu, o que fica para amanhã e a daily (Shift D)">
          <Button variant="ghost" aria-label="Fechar o dia" data-acao="fechar-o-dia" onClick={() => abrirFecharDia()} className={SO_ICONE}><MoonStar /> <span className={ROTULO}>Fechar o dia</span></Button>
        </Dica>
        <Button variant="outline" data-acao="refazer-o-plano" onClick={() => setRefazendo(true)}><RefreshCw /> Atualizar e replanejar</Button>
      </>
    ) : plano ? (
      <Button variant="outline" data-acao="voltar-ao-plano" onClick={() => setRefazendo(false)}><X /> Voltar ao plano de hoje</Button>
    ) : undefined;

  if (dados && abertas === 0)
    return (
      <Pagina titulo="Assistente" descricao={dataLonga(hoje)}>
        <div data-slot="assistente" data-modo="vazio">
          <Vazio titulo="Ainda não há o que planejar" icone={<Sunrise />}>
            <p>O Assistente monta o seu dia a partir das tarefas abertas. Cadastre a primeira e volte aqui amanhã cedo: ele pergunta o que mudou e devolve o plano.</p>
            <Button onClick={() => abrirNovaTarefa()}><Plus /> Criar uma tarefa</Button>
          </Vazio>
        </div>
      </Pagina>
    );

  return (
    <Pagina titulo="Assistente" descricao={descricao} acoes={acoes}>
      <div ref={topo} data-slot="assistente" data-modo={modo} className="@container">
        {modo === "plano"
          ? <PlanoDeHoje plano={plano!} aoAtualizar={() => setRefazendo(true)} />
          : <ComecarODia aoTerminar={() => setRefazendo(false)} />}
      </div>
    </Pagina>
  );
}
