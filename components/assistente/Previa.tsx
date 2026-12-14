"use client";

// A prévia do fluxo do dia (3.36; separada na 3.37): o que o Copilot propôs, com caixas de marcar.
//   - As atualizações (um registro por tarefa) valem nos três momentos.
//   - O plano muda com o momento: de manhã é o plano de hoje; durante o dia, o resto do dia (com o que sai do
//     plano de antes); no fim do dia, o que vai para o próximo dia de trabalho e a daily.
// Nada aqui grava: quem aplica é o fluxo (FluxoDoDia.tsx), depois do botão.

import { Clock3, ListOrdered, MessageSquareText, NotebookPen, Sunrise, TriangleAlert } from "lucide-react";
import { GrupoDaPrevia, ItemDaPrevia, MotivoDoCopilot, type useMarcadas } from "@/components/assistentes/Janela";
import { PontoCor, PrazoTag, StatusBadge } from "@/components/comum";
import { Badge } from "@/components/ui/diversos";
import {
  type AtualizacaoDoDia, type BaseDoDia, type LeituraDoDia, type MomentoDoDia, type Replanejamento, passosQueJaEstao, tituloDaAtualizacao,
} from "@/lib/dia";
import { textoDaDailyDoCopilot } from "@/lib/fechar-dia";
import { type Pessoa, type Tarefa, dataCurta, nomeStatus } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { ListaCurta, Opcao } from "./Etapa";

type Marcas = ReturnType<typeof useMarcadas>;

export const chaveDoStatus = (a: AtualizacaoDoDia) => `s:${a.tarefaId}`;

interface DoFluxo {
  marc: Marcas;
  tarefa: (id: string) => Tarefa | undefined;
  cor: (t?: Tarefa) => string | undefined;
}

// ---------- as atualizações ----------

export function AtualizacoesDaPrevia({
  atualizacoes, marcadas, base, momento, pessoas, marc, tarefa, cor,
}: DoFluxo & { atualizacoes: AtualizacaoDoDia[]; marcadas: number; base: BaseDoDia; momento: MomentoDoDia; pessoas: Pessoa[] }) {
  const contouAlgo = Object.keys(base.contei).length > 0 || !!base.outras;
  return (
    <GrupoDaPrevia slot="atualizacoes" titulo="Atualizações" icone={<NotebookPen />} total={atualizacoes.length} marcadas={marcadas}
      aoMarcarTodas={(v) => marc.varias(atualizacoes.map((a) => a.chave), v)}
      explicacao={atualizacoes.length ? "Cada uma vira um registro de hoje na tarefa. Concluir um passo e mudar o status, só o que você marcar." : undefined}>
      {atualizacoes.length === 0 && (
        <p className="rounded-lg bg-muted/60 px-3 py-2.5 text-[13px] text-muted-foreground">
          {contouAlgo ? "O Copilot não devolveu nenhuma atualização." : "Você não contou nada desta vez, então não há o que atualizar."}
        </p>
      )}
      {atualizacoes.map((a) => {
        const t = tarefa(a.tarefaId);
        if (!t) return null;
        const ligada = marc.tem(a.chave);
        const ja = passosQueJaEstao(t, a, pessoas);
        const escrito = a.deOutras ? "" : base.contei[a.tarefaId] ?? "";
        const temOpcoes = a.passos.length > 0 || a.concluidos.length > 0 || !!a.status;
        return (
          <ItemDaPrevia key={a.chave} slot="atualizacao" data-tarefa={t.id} marcado={ligada} aoMarcar={(v) => marc.alternar(a.chave, v)} rotulo={`Guardar a atualização de ${t.titulo}`}>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <PontoCor cor={cor(t)} /> <span className="min-w-0 truncate">{t.titulo}</span>
              {a.deOutras && <Badge variant="outline" className="ml-auto">de “outras coisas”</Badge>}
            </p>
            <p className="mt-0.5 text-[13px] font-semibold">{tituloDaAtualizacao(a, momento)}</p>
            {a.resumo && <p className="mt-1 text-[13px] leading-snug texto-pre">{a.resumo}</p>}
            <ListaCurta titulo="Decisões" itens={a.decisoes} />
            <ListaCurta titulo="Impedimentos" itens={a.impedimentos} />
            {temOpcoes && (
              <div className={cn("mt-2 flex flex-col gap-1.5 rounded-lg bg-muted/60 px-2.5 py-2", !ligada && "pointer-events-none")}>
                {a.passos.map((p) => {
                  const repetido = ja.includes(p.chave);
                  return (
                    <Opcao key={p.chave} slot="passo-novo" marcado={!repetido && marc.tem(p.chave)} desligado={!ligada || repetido} aoMarcar={(v) => marc.alternar(p.chave, v)}>
                      <span className="text-xs text-muted-foreground">Passo novo: </span>{p.texto}
                      {(p.responsavel || p.prazo) && <span className="text-xs text-muted-foreground"> ({[p.responsavel, p.prazo ? `até ${dataCurta(p.prazo)}` : ""].filter(Boolean).join(" · ")})</span>}
                      {repetido && <span className="text-xs"> · já está em aberto na tarefa</span>}
                    </Opcao>
                  );
                })}
                {a.concluidos.map((c) => (
                  <Opcao key={c.chave} slot="concluir-passo" marcado={marc.tem(c.chave)} desligado={!ligada} aoMarcar={(v) => marc.alternar(c.chave, v)}>
                    <span className="text-xs text-muted-foreground">Concluir o passo: </span>{c.texto}
                  </Opcao>
                ))}
                {a.status && (
                  <Opcao slot="mudar-status" marcado={marc.tem(chaveDoStatus(a))} desligado={!ligada} aoMarcar={(v) => marc.alternar(chaveDoStatus(a), v)}>
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">Passar de {nomeStatus(t.status)} para</span> <StatusBadge status={a.status} />
                      {a.esperando && <span className="text-xs text-muted-foreground">esperando {[a.esperando.quem, a.esperando.oQue].filter(Boolean).join(": ")}</span>}
                    </span>
                  </Opcao>
                )}
              </div>
            )}
            {escrito && <p data-slot="voce-escreveu" className="mt-2 border-l-2 pl-2 text-xs leading-snug text-muted-foreground texto-pre">Você escreveu: {escrito}</p>}
          </ItemDaPrevia>
        );
      })}
    </GrupoDaPrevia>
  );
}

// ---------- o plano: de hoje, do resto do dia ou do próximo dia de trabalho ----------

const GRUPO: Record<MomentoDoDia, { titulo: (proximo: string) => string; explicacao: (proximo: string) => string; vazio: string; rotulo: (proximo: string) => string }> = {
  manha: {
    titulo: () => "Plano de hoje",
    explicacao: () => "Na ordem em que o Copilot sugere fazer. As marcadas viram o seu foco de hoje.",
    vazio: "O Copilot não devolveu um plano para hoje.",
    rotulo: () => "Pôr no plano de hoje",
  },
  durante: {
    titulo: () => "Resto do dia",
    explicacao: () => "Só o que falta do dia, na ordem em que o Copilot sugere fazer. As marcadas ficam no seu foco de hoje.",
    vazio: "O Copilot não mexeu no plano: ele continua como estava.",
    rotulo: () => "Pôr no plano de hoje",
  },
  fim: {
    titulo: (p) => `Para ${p}`,
    explicacao: (p) => `As marcadas viram o seu foco de ${p}. De manhã, o Assistente oferece começar por elas.`,
    vazio: "O Copilot não separou nada para o próximo dia de trabalho.",
    rotulo: (p) => `Levar para ${p}`,
  },
};

export function PlanoDaPrevia({
  leitura, momento, hoje, marcadas, nomeDoProximo, replano, feitasAntes, marc, tarefa, cor,
}: DoFluxo & {
  leitura: LeituraDoDia; momento: MomentoDoDia; hoje: string; marcadas: number;
  /** "amanhã" ou o nome do dia ("segunda-feira"): só no fim do dia. */
  nomeDoProximo: string;
  /** Durante o dia: o que acontece com o plano de antes. */
  replano: Replanejamento;
  /** Quantas tarefas do plano de antes já foram feitas (continuam no plano). */
  feitasAntes: number;
}) {
  const g = GRUPO[momento];
  const plano = leitura.plano;
  const daily = momento === "fim" && leitura.daily ? textoDaDailyDoCopilot({ data: hoje, daily: leitura.daily }).trimEnd() : "";
  const depois = leitura.depois.filter((x) => !replano.saem.some((s) => s.tarefaId === x.tarefaId) && tarefa(x.tarefaId));
  return (
    <GrupoDaPrevia slot="plano-proposto" titulo={g.titulo(nomeDoProximo)} icone={momento === "fim" ? <Sunrise /> : <ListOrdered />} total={plano.length} marcadas={marcadas}
      aoMarcarTodas={(v) => marc.varias(plano.map((p) => p.chave), v)} explicacao={plano.length ? g.explicacao(nomeDoProximo) : undefined}>
      {plano.length === 0 && <p className="rounded-lg bg-muted/60 px-3 py-2.5 text-[13px] text-muted-foreground">{g.vazio}</p>}
      {plano.map((p, i) => {
        const t = tarefa(p.tarefaId);
        if (!t) return null;
        return (
          <ItemDaPrevia key={p.chave} slot="item-proposto" data-tarefa={t.id} marcado={marc.tem(p.chave)} aoMarcar={(v) => marc.alternar(p.chave, v)} rotulo={`${g.rotulo(nomeDoProximo)}: ${t.titulo}`}>
            <div className="flex items-center gap-2">
              <span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums">{i + 1}</span>
              <PontoCor cor={cor(t)} />
              <span className="min-w-0 truncate text-[13px] font-semibold">{t.titulo}</span>
              {p.inicio && p.fim && (
                <span data-slot="horario" className="ml-auto inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground tabular-nums"><Clock3 className="size-3.5" /> {p.inicio} às {p.fim}</span>
              )}
            </div>
            {p.oQue && <p className="mt-1 text-[13px] leading-snug">{p.oQue}</p>}
            <MotivoDoCopilot>{p.porQue}</MotivoDoCopilot>
            {t.prazo && <PrazoTag prazo={t.prazo} className="mt-1.5" />}
          </ItemDaPrevia>
        );
      })}

      {momento === "durante" && replano.saem.length > 0 && (
        <div data-slot="saem-do-plano" className="mt-1 flex flex-col gap-1.5">
          <p className="text-xs font-medium text-muted-foreground">Sai do plano de hoje</p>
          {replano.saem.map((x) => {
            const t = tarefa(x.tarefaId);
            if (!t) return null;
            return (
              <ItemDaPrevia key={x.chave} slot="sai-do-plano" data-tarefa={t.id} marcado={marc.tem(x.chave)} aoMarcar={(v) => marc.alternar(x.chave, v)} rotulo={`Tirar do foco de hoje: ${t.titulo}`}>
                <p className="flex items-center gap-2 text-[13px] font-medium"><PontoCor cor={cor(t)} /> <span className="min-w-0 truncate">{t.titulo}</span></p>
                <MotivoDoCopilot>{x.motivo}</MotivoDoCopilot>
                <p className="mt-1 text-xs leading-snug text-muted-foreground">Marcada, deixa de ser foco de hoje. Desmarcada, continua no plano.</p>
              </ItemDaPrevia>
            );
          })}
        </div>
      )}
      {momento === "durante" && plano.length > 0 && feitasAntes > 0 && (
        <p data-slot="ja-feitas" className="text-xs leading-snug text-muted-foreground">
          {feitasAntes === 1 ? "A tarefa do plano que você já concluiu hoje continua nele, como feita." : `As ${feitasAntes} tarefas do plano que você já concluiu hoje continuam nele, como feitas.`}
        </p>
      )}

      {depois.length > 0 && (
        <div data-slot="fica-para-depois" className="mt-1 rounded-lg bg-muted/60 px-3 py-2.5">
          <p className="text-xs font-medium text-muted-foreground">Fica para depois</p>
          <ul className="mt-1 flex flex-col gap-1 text-[13px] leading-snug">
            {depois.map((x) => (
              <li key={x.tarefaId}><span className="font-medium">{tarefa(x.tarefaId)?.titulo}</span>{x.motivo && <span className="text-muted-foreground">: {x.motivo}</span>}</li>
            ))}
          </ul>
        </div>
      )}
      {leitura.alertas.length > 0 && (
        <ul data-slot="alertas-do-dia" className="flex flex-col gap-1 text-[13px] leading-snug">
          {leitura.alertas.map((a, i) => <li key={i} className="flex gap-1.5"><TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-alerta" /> {a}</li>)}
        </ul>
      )}

      {momento === "fim" && (
        <div data-slot="daily-proposta" className="mt-2">
          <p className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold tracking-tight sem-selecao"><MessageSquareText className="size-3.5 text-muted-foreground" /> Daily</p>
          {daily ? (
            <pre tabIndex={0} className="max-h-56 overflow-auto rounded-lg bg-muted/60 p-3 font-sans text-[13px] leading-relaxed whitespace-pre-wrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/25">
              {daily}
            </pre>
          ) : (
            <p className="rounded-lg bg-muted/60 px-3 py-2.5 text-[13px] text-muted-foreground">O Copilot não escreveu a daily. Depois de fechar, fica a daily montada só com o que está registrado.</p>
          )}
        </div>
      )}
    </GrupoDaPrevia>
  );
}
