"use client";

import Link from "next/link";
import { ReactNode } from "react";
import { Check, CircleCheck, Copy, ListChecks, MessageSquareReply, NotebookPen, TrendingUp } from "lucide-react";
import { useJogo } from "@/components/jogo/useJogo";
import { useCobranca } from "@/components/Esperando";
import { MenuContextoTarefa } from "@/components/MenuTarefa";
import { IconeStatus, NumeroAnimado, Painel } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { Anel, AnelMini, Unidades } from "@/components/ui/graficos";
import { Dica } from "@/components/ui/popover";
import { diasDaEspera, diasEsperando, esperasDe } from "@/lib/espera";
import type { EstadoDoJogo } from "@/lib/jogo";
import { DIA_CURTO, diaDaSemana } from "@/lib/jornada";
import { LIMITES, ResumoDia, dataLocal, diasSemAtividade } from "@/lib/lembretes";
import { type Espera, Tarefa, dataCurta, hojeISO } from "@/lib/tipos";
import { cn } from "@/lib/utils";

// ---------- Progresso do dia ----------

function frase(total: number) {
  if (total === 0) return "O dia está começando. O primeiro passo é o que mais conta.";
  if (total <= 2) return "Bom começo. O dia já está andando.";
  if (total <= 5) return "Bom ritmo. Continue assim.";
  return "Dia produtivo. Dá para ver o avanço.";
}

/** O que já andou hoje, para dar a sensação (verdadeira) de progresso. */
export function ProgressoDoDia({ resumo }: { resumo: ResumoDia }) {
  const { passos, registros, concluidas } = resumo.feitoHoje;
  const total = passos + registros + concluidas;

  // Passos das tarefas em foco: os meus em aberto contra os que já risquei hoje.
  const hoje = hojeISO();
  let feitosNosFocos = 0;
  for (const t of resumo.focos)
    for (const r of t.registros) for (const p of r.proximosPassos) if (p.feito && dataLocal(p.feitoEm) === hoje) feitosNosFocos++;
  const totalNosFocos = feitosNosFocos + resumo.passosDosFocos.length;
  const { estado: jogo } = useJogo();
  const alvo = jogo?.hoje.alvo;

  return (
    <Painel titulo="Progresso de hoje" icone={<TrendingUp />} className="[&_h3]:truncate"
      acoes={jogo && (
        <Link href="/conquistas" data-slot="nivel-hoje"
          className="rounded-md px-1.5 py-0.5 text-xs font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/35">
          Nível {jogo.nivel.n} · {jogo.xp} XP
        </Link>
      )}>
      <div data-slot="progresso-do-dia">
        {jogo ? (
          <>
            <div data-slot="meta-hoje" className="flex items-center gap-3.5">
              {/* um arco por unidade da meta: "faltam 2" se vê antes de se ler (3.40). Com foco escolhido, a unidade é o foco (4.3) */}
              <Anel parte={alvo!.feitos / alvo!.total} tamanho={56} espessura={5.5} partes={alvo!.total}>
                {jogo.hoje.bateu ? <Check className="size-5 text-sucesso" strokeWidth={3} /> : (
                  <span className="tabular-nums">
                    <span className="text-[15px] font-semibold">{alvo!.feitos}</span>
                    <span className="text-[11px] text-muted-foreground">/{alvo!.total}</span>
                  </span>
                )}
              </Anel>
              <p className="min-w-0 flex-1 text-[13px] leading-snug text-muted-foreground">
                {alvo!.tipo === "focos"
                  ? jogo.hoje.bateu
                    ? <><span className="font-medium text-foreground">{alvo!.total === 1 ? "O foco de hoje andou." : `Os ${alvo!.total} focos de hoje andaram.`}</span> O combinado do dia está cumprido.</>
                    : <><span className="font-medium text-foreground">{alvo!.total - alvo!.feitos === 1 ? "Falta 1 foco andar" : `Faltam ${alvo!.total - alvo!.feitos} focos andarem`}.</span> A meta de hoje é o que você escolheu.</>
                  : jogo.hoje.bateu
                  ? <><span className="font-medium text-foreground">Meta do dia batida.</span> Sem foco para hoje, ela conta os seus avanços.</>
                  : jogo.hoje.avancos === 0
                    ? frase(total)
                    : <><span className="font-medium text-foreground">{jogo.hoje.meta - jogo.hoje.avancos === 1 ? "Falta 1 avanço" : `Faltam ${jogo.hoje.meta - jogo.hoje.avancos} avanços`}</span> para a meta do dia.</>}
              </p>
            </div>
            <SemanaEmAneis dias={jogo.ultimosDias.slice(-7)} meta={jogo.hoje.meta} alvo={alvo!} />
          </>
        ) : (
          <p className="text-[13px] leading-snug text-muted-foreground">{frase(total)}</p>
        )}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Marcador icone={<ListChecks />} valor={passos} rotulo={passos === 1 ? "passo" : "passos"} />
          <Marcador icone={<NotebookPen />} valor={registros} rotulo={registros === 1 ? "registro" : "registros"} />
          <Marcador icone={<CircleCheck />} valor={concluidas} rotulo={concluidas === 1 ? "concluída" : "concluídas"} />
        </div>
        {totalNosFocos > 0 && (
          <div className="mt-3.5">
            <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
              <span>Seus passos nos focos</span>
              <span className="font-medium tabular-nums">
                {feitosNosFocos} de {totalNosFocos}
              </span>
            </div>
            <Unidades feitas={feitosNosFocos} total={totalNosFocos} rotulo="Seus passos nos focos" />
          </div>
        )}
      </div>
    </Painel>
  );
}

/** Os últimos sete dias, um anel por dia: quanto da meta saiu em cada um. Hoje é o último, em destaque. */
function SemanaEmAneis({ dias, meta, alvo }: { dias: EstadoDoJogo["ultimosDias"]; meta: number; alvo: EstadoDoJogo["hoje"]["alvo"] }) {
  // hoje responde pela meta de hoje (os focos, se há); os dias que passaram, pela contagem de avanços
  const parteDe = (d: (typeof dias)[number], i: number) => (i === dias.length - 1 ? alvo.feitos / alvo.total : d.avancos / meta);
  const batidas = dias.filter((d, i) => parteDe(d, i) >= 1).length;
  return (
    <div data-slot="semana-em-aneis" className="mt-3.5">
      <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
        <span>Últimos 7 dias</span>
        <span className="tabular-nums">{batidas === 0 ? "meta ainda não batida" : batidas === 1 ? "meta batida em 1 dia" : `meta batida em ${batidas} dias`}</span>
      </div>
      <div role="img" aria-label={`Avanços dos últimos 7 dias, de ${dataCurta(dias[0]?.data)} a hoje: ${dias.map((d) => d.avancos).join(", ")}. Meta de ${meta} por dia.`}
        className="grid grid-cols-7">
        {dias.map((d, i) => {
          const hoje = i === dias.length - 1;
          return (
            <Dica key={d.data} texto={`${hoje ? "Hoje" : DIA_CURTO[diaDaSemana(d.data)]}, ${dataCurta(d.data)}: ${d.avancos === 0 ? "nenhum avanço" : d.avancos === 1 ? "1 avanço" : `${d.avancos} avanços`}${parteDe(d, i) >= 1 ? ", meta batida" : ""}`}>
              <span data-dia={d.data} data-avancos={d.avancos} className="flex flex-col items-center gap-1 sem-selecao">
                <AnelMini parte={parteDe(d, i)} className={hoje ? "size-5" : "size-[18px]"} />
                <span className={cn("text-[11px] leading-none", hoje ? "font-semibold text-foreground" : "text-muted-foreground")}>
                  {DIA_CURTO[diaDaSemana(d.data)].charAt(0).toUpperCase()}
                </span>
              </span>
            </Dica>
          );
        })}
      </div>
    </div>
  );
}

function Marcador({ icone, valor, rotulo }: { icone: ReactNode; valor: number; rotulo: string }) {
  return (
    <div className="rounded-lg bg-muted/60 px-2.5 py-2">
      <div className="flex items-center justify-between">
        {/* contagem neutra: o número não ganha cor só por ser maior que zero (3.10) */}
        <NumeroAnimado valor={valor} className={cn("text-lg leading-none font-semibold tracking-tight", valor ? "text-foreground" : "text-muted-foreground")} />
        <span className="text-muted-foreground [&_svg]:size-3.5">{icone}</span>
      </div>
      <div className="mt-1 truncate text-xs text-muted-foreground">{rotulo}</div>
    </div>
  );
}

// ---------- Listas compactas (aguardando retorno, bloqueadas e paradas) ----------

/** Os dias de uma espera, num selo: âmbar quando passou do limite. Some no hover e no foco, quando aparecem as ações. */
function SeloDosDias({ dias, passou }: { dias: number; passou: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center rounded-md px-1.5 text-xs font-semibold tabular-nums transition-opacity group-focus-within/esp:opacity-0 group-hover/esp:opacity-0",
        passou ? "bg-alerta/16 text-alerta" : "bg-muted text-muted-foreground",
      )}
    >
      {dias === 0 ? "hoje" : `${dias} ${dias === 1 ? "dia" : "dias"}`}
    </span>
  );
}

/** Copiar a cobrança e "cobrei hoje" de uma espera, por cima do selo dos dias (no hover e no foco). */
function AcoesDaLinha({ tarefa: t, espera: e }: { tarefa: Tarefa; espera: Espera }) {
  const { copiar, cobrei } = useCobranca();
  const de = e.quem ? ` de ${e.quem}` : "";
  return (
    <div className="absolute top-1/2 right-1.5 flex -translate-y-1/2 items-center gap-0.5 rounded-md bg-card opacity-0 shadow-xs ring-1 ring-border transition-opacity group-focus-within/esp:opacity-100 group-hover/esp:opacity-100">
      <Dica texto="Copiar mensagem de cobrança">
        <Button variant="ghost" size="icon-sm" aria-label={`Copiar mensagem de cobrança${de} em “${t.titulo}”`} onClick={() => copiar(t, e)}><Copy /></Button>
      </Dica>
      <Dica texto="Cobrei hoje: anota na linha do tempo e recomeça a contagem">
        <Button variant="ghost" size="icon-sm" aria-label={`Marcar que cobrei${de} hoje em “${t.titulo}”`} onClick={() => cobrei(t, e)}><MessageSquareReply /></Button>
      </Dica>
    </div>
  );
}

const LINK = "flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors outline-none hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/35";

function LinhaTarefa({ tarefa: t, limite }: { tarefa: Tarefa; limite: number }) {
  // Com "esperando quem" preenchido, a conta é desde a última cobrança; sem, desde a última novidade.
  const esperas = t.status === "aguardando" ? esperasDe(t) : [];
  const dias = (esperas.length ? diasEsperando(t) : null) ?? diasSemAtividade(t);
  const passou = dias >= limite;
  // mais de uma espera (3.32): o título uma vez e uma linha por pessoa, cada uma com os seus dias e a sua cobrança
  if (esperas.length > 1)
    return (
      <div data-slot="linha-espera" data-esperas={esperas.length}>
        <MenuContextoTarefa tarefa={t}>
          <Link href={`/tarefas/${t.id}`} data-slot="linha-tarefa" className={cn(LINK, "pb-0.5")}>
            <IconeStatus status={t.status} />
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{t.titulo}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{esperas.length} retornos</span>
          </Link>
        </MenuContextoTarefa>
        <ul className="ml-[1.0625rem] border-l border-border pl-2">
          {esperas.map((e) => {
            const d = diasDaEspera(e);
            return (
              <li key={e.id} data-slot="espera-da-linha" className="group/esp relative">
                <Link href={`/tarefas/${t.id}`} className={cn(LINK, "py-1")}>
                  <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                    <span className="font-medium text-foreground/80">{e.quem || "Esperando"}</span>
                    {e.oQue ? `${e.quem ? ": " : " "}${e.oQue}` : ""}
                  </span>
                  <SeloDosDias dias={d} passou={d >= limite} />
                </Link>
                <AcoesDaLinha tarefa={t} espera={e} />
              </li>
            );
          })}
        </ul>
      </div>
    );
  const e = esperas[0];
  if (e)
    return (
      <div data-slot="linha-espera" className="group/esp relative">
        <MenuContextoTarefa tarefa={t}>
          <Link href={`/tarefas/${t.id}`} data-slot="linha-tarefa" className={LINK}>
            <IconeStatus status={t.status} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{t.titulo}</span>
              <span className="block truncate text-xs text-muted-foreground">
                <span className="font-medium text-foreground/80">{e.quem || "Esperando"}</span>
                {e.oQue ? `${e.quem ? ": " : " "}${e.oQue}` : ""}
              </span>
            </span>
            <SeloDosDias dias={dias} passou={passou} />
          </Link>
        </MenuContextoTarefa>
        <AcoesDaLinha tarefa={t} espera={e} />
      </div>
    );
  return (
    <MenuContextoTarefa tarefa={t}>
      <Link
        href={`/tarefas/${t.id}`}
        data-slot="linha-tarefa"
        className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors outline-none hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/35"
      >
        <IconeStatus status={t.status} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium">{t.titulo}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {dias === 0 ? "Teve novidade hoje" : dias === 1 ? "Sem novidade desde ontem" : `Sem novidade há ${dias} dias`}
            {t.prazo ? ` · prazo ${dataCurta(t.prazo)}` : ""}
          </span>
        </span>
        <span
          className={cn(
            "inline-flex h-5 shrink-0 items-center rounded-md px-1.5 text-xs font-semibold tabular-nums",
            // parada há muito tempo pede atenção (âmbar), mesmo bloqueada: vermelho fica para o que está errado (3.10)
            passou ? "bg-alerta/16 text-alerta" : "bg-muted text-muted-foreground",
          )}
        >
          {dias === 0 ? "hoje" : `${dias} ${dias === 1 ? "dia" : "dias"}`}
        </span>
      </Link>
    </MenuContextoTarefa>
  );
}

function ListaCompacta({
  titulo, icone, tarefas, vazio, limiteDe,
}: {
  titulo: string; icone: ReactNode; tarefas: Tarefa[]; vazio: string; limiteDe: (t: Tarefa) => number;
}) {
  return (
    <Painel titulo={titulo} icone={icone} contagem={tarefas.length || undefined} corpoClassName="p-1.5">
      {tarefas.length === 0 ? (
        <p className="px-2 py-2.5 text-xs text-muted-foreground">{vazio}</p>
      ) : (
        <div className="flex flex-col">
          {tarefas.slice(0, 6).map((t) => (
            <LinhaTarefa key={t.id} tarefa={t} limite={limiteDe(t)} />
          ))}
          {tarefas.length > 6 && (
            <Link href="/tarefas" className="mx-2 mt-1 mb-1 w-fit rounded-sm text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:underline">
              Ver todas as {tarefas.length}
            </Link>
          )}
        </div>
      )}
    </Painel>
  );
}

export function AguardandoRetorno({ tarefas, icone }: { tarefas: Tarefa[]; icone: ReactNode }) {
  return (
    <ListaCompacta
      titulo="Aguardando retorno"
      icone={icone}
      tarefas={tarefas}
      vazio="Ninguém ficou de responder nada para você."
      limiteDe={() => LIMITES.aguardando}
    />
  );
}

export function BloqueadasEParadas({ bloqueadas, paradas, icone }: { bloqueadas: Tarefa[]; paradas: Tarefa[]; icone: ReactNode }) {
  return (
    <ListaCompacta
      titulo="Bloqueadas e paradas"
      icone={icone}
      tarefas={[...bloqueadas, ...paradas]}
      vazio="Nada travado. Tudo em movimento."
      limiteDe={(t) => (t.status === "bloqueada" ? LIMITES.bloqueada : LIMITES.parada)}
    />
  );
}
