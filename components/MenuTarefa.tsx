"use client";

// Menu de ações de uma tarefa, igual em todo lugar onde uma tarefa aparece:
//   <MenuContextoTarefa tarefa={t}>...card...</MenuContextoTarefa>   → botão direito
//   <BotaoMenuTarefa tarefa={t} />                                    → botão "..."

import { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlarmClock, AlarmClockOff, ArrowUpRight, CalendarClock, CalendarX, FileText, MessagesSquare, Printer, Copy, Ellipsis, Eye, Gauge, Hourglass, LayoutTemplate, Merge, MessageSquareReply, Check, UserPlus, Pin, PinOff, Presentation, Target, Timer, Trash2, Folder } from "lucide-react";
import { useNexo } from "./Provider";
import { useConfirmar } from "./Raiz";
import { pedirJuntarTarefa } from "./MoverEJuntar";
import { IconeStatus, PontoCor, copiarTexto } from "./comum";
import { pedirEspera, useCobranca } from "@/components/Esperando";
import { pedirModelo } from "@/components/Modelos";
import { pedirAssunto } from "@/components/Assuntos";
import { copiarTarefaEmMarkdown, pedirImpressao } from "@/components/Impressao";
import { DURACOES, iniciarSessao } from "@/components/shell/SessaoFoco";
import { Button } from "@/components/ui/button";
import * as M from "@/components/ui/menu";
import { somarDias } from "@/components/ui/data";
import { aplicarStatus, comConferida, comFixada, comFoco, comLembrete, ehFocoHoje } from "@/lib/acoes";
import { esperasDe } from "@/lib/espera";
import { aberta } from "@/lib/lembretes";
import { STATUS, Status, Tarefa, dataCurta, hojeISO, nomeStatus } from "@/lib/tipos";
import { toast as sonner } from "sonner";

/** Ações de tarefa prontas para usar em botões fora do menu também. */
export function useAcoesTarefa() {
  const { atualizarComVolta, excluirTarefa } = useNexo();
  const confirmar = useConfirmar();
  const router = useRouter();
  return {
    abrir: (t: Tarefa) => router.push(`/tarefas/${t.id}`),
    abrirReuniao: (t: Tarefa) => router.push(`/tarefas/${t.id}/reuniao`),
    mudarStatus: async (t: Tarefa, s: Status) => {
      if (t.status === s) return null;
      const ok = await atualizarComVolta(t.id, (x) => aplicarStatus(x, s, x), `“${encurtar(t.titulo)}” foi para ${nomeStatus(s)}.`);
      // Foi para "aguardando" sem dizer de quem: é a hora em que isso está fresco na cabeça.
      if (ok && s === "aguardando" && t.status !== "aguardando" && !esperasDe(t).length) pedirEspera(t.id);
      return ok;
    },
    mudarPrioridade: (t: Tarefa, p: number) =>
      t.prioridade === p ? Promise.resolve(null) : atualizarComVolta(t.id, (x) => ({ ...x, prioridade: p }), `Prioridade de “${encurtar(t.titulo)}”: ${p}.`),
    mudarPrazo: (t: Tarefa, data: string | null) =>
      (data || null) === t.prazo ? Promise.resolve(null) : atualizarComVolta(t.id, (x) => ({ ...x, prazo: data || null }), data ? `Prazo de “${encurtar(t.titulo)}”: ${dataCurta(data)}.` : "Prazo removido."),
    alternarFoco: async (t: Tarefa) => {
      const ligar = !ehFocoHoje(t);
      await atualizarComVolta(t.id, (x) => comFoco(x, ligar), ligar ? "Entrou no foco de hoje." : "Saiu do foco de hoje.");
    },
    comecarSessao: (t: Tarefa, minutos: number) => {
      if (iniciarSessao(t.id, minutos)) toastInfo(`Sessão de foco de ${minutos} min começou. O cronômetro fica na barra superior.`);
      else toastErro("Já existe uma sessão de foco em andamento. Encerre ou registre a atual primeiro.");
    },
    alternarFixada: async (t: Tarefa) => {
      const ligar = !t.fixada;
      await atualizarComVolta(t.id, (x) => comFixada(x, ligar), ligar ? "Fixada na barra lateral." : "Saiu das fixadas.");
    },
    /** "Nada mudou" (3.36): olhei a tarefa e ela continua como está. Os avisos de "sem movimento" contam de hoje. */
    conferir: (t: Tarefa) => atualizarComVolta(t.id, (x) => comConferida(x), `“${encurtar(t.titulo)}” conferida: nada mudou.`),
    lembrarEm: async (t: Tarefa, data: string | null) => {
      await atualizarComVolta(t.id, (x) => comLembrete(x, data), data ? `Vou te lembrar em ${dataCurta(data)}.` : "Lembrete removido.");
    },
    excluir: async (t: Tarefa, depois?: () => void) => {
      const ok = await confirmar({
        titulo: "Mover esta tarefa para a lixeira?",
        descricao: `“${t.titulo}” sai da lista, mas dá para restaurar depois em Configurações.`,
        confirmar: "Mover para a lixeira",
        perigo: true,
      });
      if (ok && (await excluirTarefa(t.id))) depois?.();
    },
  };
}

/** Título curto para caber no aviso. */
const encurtar = (s: string, max = 48) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
const toastInfo = (texto: string) => sonner(texto, { duration: 3200 });
const toastErro = (texto: string) => sonner.error(texto, { duration: 7000 });

type Kit = {
  Item: typeof M.DropdownMenuItem;
  Sub: typeof M.DropdownMenuSub;
  SubTrigger: typeof M.DropdownMenuSubTrigger;
  SubContent: typeof M.DropdownMenuSubContent;
  Separator: typeof M.DropdownMenuSeparator;
  RadioGroup: typeof M.DropdownMenuRadioGroup;
  RadioItem: typeof M.DropdownMenuRadioItem;
};

const KIT_SUSPENSO: Kit = {
  Item: M.DropdownMenuItem, Sub: M.DropdownMenuSub, SubTrigger: M.DropdownMenuSubTrigger, SubContent: M.DropdownMenuSubContent,
  Separator: M.DropdownMenuSeparator, RadioGroup: M.DropdownMenuRadioGroup, RadioItem: M.DropdownMenuRadioItem,
};
const KIT_CONTEXTO = {
  Item: M.ContextMenuItem, Sub: M.ContextMenuSub, SubTrigger: M.ContextMenuSubTrigger, SubContent: M.ContextMenuSubContent,
  Separator: M.ContextMenuSeparator, RadioGroup: M.ContextMenuRadioGroup, RadioItem: M.ContextMenuRadioItem,
} as unknown as Kit;

function Itens({ t, k, semAbrir, aoExcluir }: { t: Tarefa; k: Kit; semAbrir?: boolean; aoExcluir?: () => void }) {
  const a = useAcoesTarefa();
  const cobranca = useCobranca();
  const esperas = esperasDe(t);
  const { toast, dados, atualizarComVolta } = useNexo();
  const hoje = hojeISO();
  const foco = ehFocoHoje(t);
  const categorias = (dados?.categorias.items ?? [])
    .filter((c) => !c.arquivada || c.id === t.categoriaId)
    .sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR"));
  const mudarCategoria = (id: string) => {
    const novo = id || null;
    if (novo === (t.categoriaId ?? null)) return;
    void atualizarComVolta(t.id, (x) => ({ ...x, categoriaId: novo }), `Categoria: ${categorias.find((c) => c.id === novo)?.nome ?? "sem categoria"}.`);
  };
  return (
    <>
      {!semAbrir && (
        <k.Item onSelect={() => a.abrir(t)}>
          <ArrowUpRight /> Abrir tarefa
        </k.Item>
      )}
      {aberta(t) && (
        <k.Item onSelect={() => a.alternarFoco(t)}>
          <Target className={foco ? "!text-primary" : undefined} /> {foco ? "Tirar do foco de hoje" : "Focar hoje"}
        </k.Item>
      )}
      {aberta(t) && (
        <k.Sub>
          <k.SubTrigger><Timer /> Sessão de foco</k.SubTrigger>
          <k.SubContent>
            {DURACOES.map((min) => (
              <k.Item key={min} onSelect={() => a.comecarSessao(t, min)}>{min} minutos</k.Item>
            ))}
          </k.SubContent>
        </k.Sub>
      )}
      {aberta(t) && (
        <k.Item onSelect={() => a.abrirReuniao(t)}>
          <Presentation /> Modo reunião
        </k.Item>
      )}
      {aberta(t) && t.conferidaEm !== hoje && (
        <k.Item data-acao="conferir" onSelect={() => a.conferir(t)}>
          <Eye /> Nada mudou (conferida hoje)
        </k.Item>
      )}
      <k.Item onSelect={() => a.alternarFixada(t)}>
        {t.fixada ? <PinOff /> : <Pin />} {t.fixada ? "Tirar das fixadas" : "Fixar na barra lateral"}
      </k.Item>
      <k.Separator />
      <k.Sub>
        <k.SubTrigger><IconeStatus status={t.status} /> Status</k.SubTrigger>
        <k.SubContent>
          <k.RadioGroup value={t.status} onValueChange={(s) => a.mudarStatus(t, s as Status)}>
            {STATUS.map((s) => (
              <k.RadioItem key={s.id} value={s.id}><IconeStatus status={s.id} /> {s.nome}</k.RadioItem>
            ))}
          </k.RadioGroup>
        </k.SubContent>
      </k.Sub>
      <k.Sub>
        <k.SubTrigger><Gauge /> Prioridade</k.SubTrigger>
        <k.SubContent className="min-w-36">
          <k.RadioGroup value={String(t.prioridade)} onValueChange={(p) => a.mudarPrioridade(t, Number(p))}>
            {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((p) => (
              <k.RadioItem key={p} value={String(p)}>
                <span className="w-4 text-center font-medium tabular-nums">{p}</span>
                <span className="text-muted-foreground">{p === 10 ? "urgente" : p === 1 ? "pode esperar" : ""}</span>
              </k.RadioItem>
            ))}
          </k.RadioGroup>
        </k.SubContent>
      </k.Sub>
      <k.Sub>
        <k.SubTrigger><Folder /> Categoria</k.SubTrigger>
        <k.SubContent className="max-h-80 min-w-48 overflow-y-auto">
          <k.RadioGroup value={t.categoriaId ?? ""} onValueChange={mudarCategoria}>
            {categorias.map((c) => (
              <k.RadioItem key={c.id} value={c.id}><span className="inline-flex w-4 justify-center"><PontoCor cor={c.cor} /></span> <span className="truncate">{c.nome}</span></k.RadioItem>
            ))}
            <k.RadioItem value=""><span className="inline-flex w-4 justify-center"><PontoCor /></span> <span className="text-muted-foreground">Sem categoria</span></k.RadioItem>
          </k.RadioGroup>
        </k.SubContent>
      </k.Sub>
      {aberta(t) && (
        <k.Sub>
          <k.SubTrigger><CalendarClock /> Prazo{t.prazo ? ` (${dataCurta(t.prazo)})` : ""}</k.SubTrigger>
          <k.SubContent>
            <k.Item onSelect={() => a.mudarPrazo(t, hoje)}>Hoje</k.Item>
            <k.Item onSelect={() => a.mudarPrazo(t, somarDias(hoje, 1))}>Amanhã</k.Item>
            <k.Item onSelect={() => a.mudarPrazo(t, somarDias(hoje, 7))}>Em 1 semana</k.Item>
            <k.Item onSelect={() => a.mudarPrazo(t, somarDias(hoje, 15))}>Em 15 dias</k.Item>
            {t.prazo && (
              <>
                <k.Separator />
                <k.Item onSelect={() => a.mudarPrazo(t, null)}><CalendarX /> Tirar o prazo</k.Item>
              </>
            )}
          </k.SubContent>
        </k.Sub>
      )}
      {t.status === "aguardando" && (
        <>
          <k.Item onSelect={() => pedirEspera(t.id)}>
            <Hourglass /> {esperas.length ? "Esperando: alterar..." : "Esperando quem?..."}
          </k.Item>
          {esperas.length > 0 && <k.Item onSelect={() => pedirEspera(t.id, { mais: true })}><UserPlus /> Esperar mais alguém...</k.Item>}
          {esperas.length === 1 && (
            <>
              <k.Item onSelect={() => cobranca.copiar(t, esperas[0])}><Copy /> Copiar mensagem de cobrança</k.Item>
              <k.Item onSelect={() => cobranca.cobrei(t, esperas[0])}><MessageSquareReply /> Cobrei hoje</k.Item>
              <k.Item onSelect={() => cobranca.recebi(t, esperas[0])}><Check /> Recebi o retorno</k.Item>
            </>
          )}
          {/* mais de uma: cada pessoa num submenu, com as mesmas três ações (3.32) */}
          {esperas.length > 1 && esperas.map((e) => (
            <k.Sub key={e.id}>
              <k.SubTrigger data-slot="menu-espera">
                <MessageSquareReply /> <span className="max-w-56 truncate">{e.quem || "Retorno"}{e.oQue ? `: ${e.oQue}` : ""}</span>
              </k.SubTrigger>
              <k.SubContent>
                <k.Item onSelect={() => cobranca.copiar(t, e)}><Copy /> Copiar mensagem de cobrança</k.Item>
                <k.Item onSelect={() => cobranca.cobrei(t, e)}><MessageSquareReply /> Cobrei hoje</k.Item>
                <k.Item onSelect={() => cobranca.recebi(t, e)}><Check /> Recebi o retorno</k.Item>
              </k.SubContent>
            </k.Sub>
          ))}
        </>
      )}
      {aberta(t) && (
        <k.Sub>
          <k.SubTrigger><AlarmClock /> Lembrar de voltar{t.lembrarEm ? ` (${dataCurta(t.lembrarEm)})` : ""}</k.SubTrigger>
          <k.SubContent>
            <k.Item onSelect={() => a.lembrarEm(t, somarDias(hoje, 1))}>Amanhã</k.Item>
            <k.Item onSelect={() => a.lembrarEm(t, somarDias(hoje, 3))}>Em 3 dias</k.Item>
            <k.Item onSelect={() => a.lembrarEm(t, somarDias(hoje, 7))}>Em 1 semana</k.Item>
            <k.Item onSelect={() => a.lembrarEm(t, somarDias(hoje, 15))}>Em 15 dias</k.Item>
            {t.lembrarEm && (
              <>
                <k.Separator />
                <k.Item onSelect={() => a.lembrarEm(t, null)}><AlarmClockOff /> Remover lembrete</k.Item>
              </>
            )}
          </k.SubContent>
        </k.Sub>
      )}
      <k.Separator />
      <k.Item onSelect={async () => (await copiarTexto(t.titulo)) && toast("Título copiado.", "info")}>
        <Copy /> Copiar título
      </k.Item>
      <k.Item onSelect={async () => (await copiarTarefaEmMarkdown(t, dados?.categorias.items.find((c) => c.id === t.categoriaId))) && toast("Tarefa copiada em Markdown: cabeçalho, passos e linha do tempo.", "info")}>
        <FileText /> Copiar em Markdown
      </k.Item>
      <k.Item onSelect={() => pedirImpressao({ tipo: "tarefa", id: t.id })}>
        <Printer /> Imprimir ou salvar em PDF
      </k.Item>
      {aberta(t) && (
        <k.Item onSelect={() => pedirAssunto({ tarefaId: t.id })}>
          <MessagesSquare /> Falar com alguém sobre isto...
        </k.Item>
      )}
      <k.Item onSelect={() => pedirModelo({ tarefaId: t.id })}>
        <LayoutTemplate /> Salvar como modelo...
      </k.Item>
      <k.Item onSelect={() => pedirJuntarTarefa(t.id)}>
        <Merge /> Juntar em outra tarefa...
      </k.Item>
      <k.Item perigo onSelect={() => a.excluir(t, aoExcluir)}>
        <Trash2 /> Mover para a lixeira
      </k.Item>
    </>
  );
}

/** Envolve qualquer elemento e abre o menu da tarefa com o botão direito. */
export function MenuContextoTarefa({ tarefa, children, aoExcluir }: { tarefa: Tarefa; children: ReactNode; aoExcluir?: () => void }) {
  return (
    <M.ContextMenu>
      <M.ContextMenuTrigger asChild>{children}</M.ContextMenuTrigger>
      <M.ContextMenuContent className="w-56">
        <Itens t={tarefa} k={KIT_CONTEXTO} aoExcluir={aoExcluir} />
      </M.ContextMenuContent>
    </M.ContextMenu>
  );
}

/** Botão "..." que abre o mesmo menu. */
export function BotaoMenuTarefa({
  tarefa, semAbrir, aoExcluir, className,
}: {
  tarefa: Tarefa; semAbrir?: boolean; aoExcluir?: () => void; className?: string;
}) {
  return (
    <M.DropdownMenu>
      <M.DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Mais ações da tarefa" className={className}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
          <Ellipsis />
        </Button>
      </M.DropdownMenuTrigger>
      <M.DropdownMenuContent className="w-56" onClick={(e) => e.stopPropagation()}>
        <Itens t={tarefa} k={KIT_SUSPENSO} semAbrir={semAbrir} aoExcluir={aoExcluir} />
      </M.DropdownMenuContent>
    </M.DropdownMenu>
  );
}
