"use client";

// A jornada de um dia (4.1), o bloco de destaque da Rotina. Responde primeiro "a que horas eu saio?", antes mesmo de
// entrar: a entrada e a saída são dois campos ligados, mexer num recalcula o outro. O que o painel mostra depende do dia:
//   sem entrada, de hoje em diante  a calculadora (e o botão de registrar, se for hoje)
//   dia que passou sem lançar       o lançamento ali mesmo: entrada, pausa, saída e o saldo ao vivo
//   em andamento                    a hora de sair, a régua do expediente, pausa e encerrar
//   encerrado                       a conta do dia
// Embaixo, as outras horas de sair que ajudam a decidir: cumprir o plano todo, zerar a semana, sair às tantas.

import { type ReactNode, useEffect, useMemo, useState } from "react";
import { ArrowRight, CalendarClock, CircleCheck, Clock, Coffee, ListChecks, LogIn, LogOut, Palmtree, PencilLine, Play, RotateCcw, Scale, TrendingUp } from "lucide-react";
import { Painel } from "@/components/comum";
import { useEncerrarDia } from "@/components/rotina/FecharDia";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/popover";
import { type ContaDoPonto, type Jornada, type ResumoDoPlano, duracao, emHora, emMinutos, feriadoDoDia, pausaPlanejada, saldoEmTexto } from "@/lib/jornada";
import {
  type SituacaoDoDia, type Trecho, cenariosDeSaida, comFolga, comLancamento, comPausaPlanejada, comPlanoDeslocado, contaDoLancamento, entradaPara, erroDoLancamento, horarioHabitual, inicioDoPlano,
  saidaPara, saldoDaSemanaSem, saldoSaindoAs, trechosDaJornada,
} from "@/lib/lancamentos";
import type { BlocoDaJornada, DiaDaJornada } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { CampoDuracao, CampoHora, useJornada, usePonto } from "./pecas";
import { corDoSaldo } from "./situacao";

const CAMPO_GRANDE = "h-12 w-full rounded-lg px-1 text-[26px] leading-none numero-grande";
const depoisDaMeiaNoite = (min: number) => (min >= 1440 ? " do dia seguinte" : "");

/** O minuto em que começa a maior pausa do plano: é onde a pausa prevista aparece na régua. */
const inicioDaPausaDoPlano = (blocos: readonly BlocoDaJornada[]) => {
  const p = blocos.filter((b) => b.tipo === "pausa").sort((a, b) => emMinutos(b.fim) - emMinutos(b.inicio) - (emMinutos(a.fim) - emMinutos(a.inicio)))[0];
  return p ? emMinutos(p.inicio) : null;
};

// ---------- a régua ----------

const COR_DO_TRECHO: Record<Trecho["tipo"], string> = {
  trabalho: "bg-primary",
  pausa: "bg-[repeating-linear-gradient(135deg,var(--muted-foreground)_0_1.5px,transparent_1.5px_5px)] opacity-60",
  "pausa-prevista": "bg-[repeating-linear-gradient(135deg,var(--muted-foreground)_0_1.5px,transparent_1.5px_5px)] opacity-40",
  falta: "bg-primary/22",
  extra: "bg-alerta",
};
const NOME_DO_TRECHO: Record<Trecho["tipo"], string> = { trabalho: "trabalhado", pausa: "pausa", "pausa-prevista": "pausa prevista", falta: "ainda falta", extra: "hora extra" };

function Regua({ trechos, agora }: { trechos: Trecho[]; agora?: number | null }) {
  if (!trechos.length) return null;
  const de = trechos[0].de;
  const ate = trechos[trechos.length - 1].ate;
  const total = Math.max(1, ate - de);
  const pausa = trechos.find((t) => t.tipo === "pausa" || t.tipo === "pausa-prevista");
  return (
    <div data-slot="regua-da-jornada" role="img" aria-label={trechos.map((t) => `${emHora(t.de)} a ${emHora(t.ate)}: ${NOME_DO_TRECHO[t.tipo]}`).join("; ")}>
      <div className="relative">
        <div className="flex h-2.5 gap-0.5">
          {trechos.map((t, i) => (
            <span key={i} data-tipo={t.tipo} className={cn("h-full min-w-px first:rounded-l-full last:rounded-r-full transition-[flex-grow] duration-300", COR_DO_TRECHO[t.tipo])} style={{ flexGrow: (t.ate - t.de) / total, flexBasis: 0 }} />
          ))}
        </div>
        {agora != null && agora > de && agora < ate && (
          <span aria-hidden className="absolute -top-1 h-[18px] w-0.5 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card" style={{ left: `${((agora - de) / total) * 100}%` }} />
        )}
      </div>
      <div aria-hidden className="relative mt-1.5 flex justify-between text-xs text-muted-foreground tabular-nums">
        <span>{emHora(de)}</span>
        {pausa && <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${Math.min(76, Math.max(24, (((pausa.de + pausa.ate) / 2 - de) / total) * 100))}%` }}>{emHora(pausa.de)} pausa</span>}
        <span>{emHora(ate)}</span>
      </div>
    </div>
  );
}

// ---------- peças ----------

function Linha({ icone, children, valor, slot, tom }: { icone: ReactNode; children: ReactNode; valor?: ReactNode; slot?: string; tom?: string }) {
  return (
    <li data-slot={slot} className="flex min-h-8 items-center gap-2 text-[13px]">
      <span aria-hidden className={cn("shrink-0 text-muted-foreground [&_svg]:size-3.5", tom)}>{icone}</span>
      <span className="min-w-0 flex-1 leading-snug">{children}</span>
      {valor != null && <span className="shrink-0 font-semibold tabular-nums">{valor}</span>}
    </li>
  );
}

const Rotulo = ({ children, className }: { children: ReactNode; className?: string }) => <span className={cn("text-xs text-muted-foreground", className)}>{children}</span>;

export function PainelDaJornada({
  jornada, data, dia, conta, situacao, hoje, agora, blocos, resumo, aoAjustar, aoSimular,
}: {
  jornada: Jornada; data: string; dia: DiaDaJornada; conta: ContaDoPonto; situacao: SituacaoDoDia; hoje: string; agora: number; blocos: BlocoDaJornada[]; resumo: ResumoDoPlano; aoAjustar: () => void;
  /** A saída simulada (null sem simulação), para a linha do dia acompanhar. */
  aoSimular: (saida: number | null) => void;
}) {
  const ehHoje = data === hoje;
  const lancar = data < hoje && conta.estado !== "fechado";
  return (
    <Painel
      titulo={ehHoje ? "Jornada de hoje" : lancar && (situacao === "faltando" || situacao === "sem-saida") ? "Lançar o dia" : "Jornada do dia"}
      icone={<Clock />}
      className="superficie-destaque"
      acoes={
        <Dica texto="Pausas com horário, jornada diferente, observação ou folga">
          <Button variant="ghost" size="sm" data-slot="ajustar-horarios" onClick={aoAjustar}><PencilLine /> Ajustar</Button>
        </Dica>
      }
    >
      <div data-slot="painel-do-ponto" data-estado={conta.estado} data-situacao={situacao} className="flex flex-col gap-3.5">
        {lancar ? (
          <Lancar key={data} {...{ jornada, data, dia, hoje, situacao }} />
        ) : conta.estado === "sem-registro" ? (
          <Calculadora key={data} {...{ jornada, data, dia, conta, hoje, agora, blocos, resumo, situacao, aoSimular }} />
        ) : (
          <Andamento {...{ jornada, data, dia, conta, hoje, agora, blocos, resumo }} />
        )}
      </div>
    </Painel>
  );
}

// =====================================================================
// Antes de entrar: a calculadora
// =====================================================================

function Calculadora({
  jornada, data, dia, conta, hoje, agora, blocos, resumo, situacao, aoSimular,
}: {
  jornada: Jornada; data: string; dia: DiaDaJornada; conta: ContaDoPonto; hoje: string; agora: number; blocos: BlocoDaJornada[]; resumo: ResumoDoPlano; situacao: SituacaoDoDia; aoSimular: (saida: number | null) => void;
}) {
  const ehHoje = data === hoje;
  const ponto = usePonto(data);
  const { salvarDias } = useJornada();
  const habitual = useMemo(() => horarioHabitual(jornada, hoje), [jornada, hoje]);
  // null = ainda não digitou: hoje acompanha o relógio; outro dia, a hora em que costuma entrar
  const [digitada, setDigitada] = useState<string | null>(null);
  const [pausaDigitada, setPausaDigitada] = useState<number | null>(null);
  const entrada = digitada ?? (ehHoje ? emHora(agora) : habitual.entrada);

  const comJornada = conta.esperado > 0;
  const aCumprir = comJornada ? conta.esperado : resumo.trabalho;
  const pausa = pausaDigitada ?? (comJornada ? pausaPlanejada(jornada.config, jornada.dias.get(data)) : resumo.pausa);
  const minEntrada = emMinutos(entrada);
  const saida = aCumprir > 0 ? saidaPara(minEntrada, aCumprir, pausa) : null;

  // só o que foi digitado muda a linha do dia: acompanhar o relógio faria a tarde inteira se esticar sozinha
  const mostrada = digitada != null || pausaDigitada != null || !ehHoje ? saida : null;
  useEffect(() => {
    aoSimular(mostrada);
    return () => aoSimular(null);
  }, [mostrada, aoSimular]);

  const mudarSaida = (h: string) => {
    if (!h) return;
    const nova = entradaPara(emMinutos(h), aCumprir, pausa);
    if (nova >= 0) setDigitada(emHora(nova));
  };
  const cenarios = useMemo(
    () => (comJornada ? cenariosDeSaida({ entrada: minEntrada, esperado: conta.esperado, pausa, pausaDoPlano: resumo.pausa, trabalhoNoPlano: resumo.trabalho, saldoDaSemana: saldoDaSemanaSem(jornada, data, hoje) }) : []),
    [comJornada, minEntrada, conta.esperado, pausa, resumo.pausa, resumo.trabalho, jornada, data, hoje],
  );
  const trechos = saida == null ? [] : trechosDaJornada({ entrada: minEntrada, ate: saida, feitoAte: minEntrada, pausas: [], pausaPrevista: pausa, inicioDaPausa: inicioDaPausaDoPlano(blocos), fimDaJornada: saida });
  const adiantada = ehHoje && digitada != null && minEntrada > agora;
  const feriado = feriadoDoDia(jornada.config, data);

  return (
    <>
      {!comJornada && (
        <p data-slot={dia.folga ? "aviso-de-folga" : "aviso-sem-expediente"} className="text-xs leading-snug text-muted-foreground">
          {dia.folga ? "Dia marcado como folga." : situacao === "feriado" ? `${feriado}, feriado nacional.` : "Dia sem expediente."} Se for trabalhar, tudo conta como hora extra.
        </p>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
        <label className="flex flex-col gap-1">
          <Rotulo>{ehHoje && digitada == null ? "Se entrar agora" : "Entrando às"}</Rotulo>
          <CampoHora aria-label="Hora em que entrei" valor={entrada} aoMudar={(h) => setDigitada(h || null)} className={CAMPO_GRANDE} />
        </label>
        <ArrowRight aria-hidden className="mb-4 size-4 text-muted-foreground" />
        <label className="flex flex-col gap-1">
          <Rotulo>{comJornada ? "você sai às" : saida != null ? "acaba o plano às" : "saída"}</Rotulo>
          {saida != null ? (
            <CampoHora aria-label="Hora em que quero sair" valor={emHora(saida)} aoMudar={mudarSaida} className={cn(CAMPO_GRANDE, "border-primary/40 text-primary-texto")} />
          ) : (
            <span className={cn(CAMPO_GRANDE, "flex items-center justify-center border border-dashed text-[15px] text-muted-foreground")}>livre</span>
          )}
          {/* o mesmo valor em texto, para leitor de tela e para quem procura a saída prevista */}
          <output data-slot="saida-simulada" className="sr-only" aria-live="polite">{saida != null ? `Saída às ${emHora(saida)}${depoisDaMeiaNoite(saida)}` : "Sem hora de saída"}</output>
        </label>
      </div>

      {trechos.length > 0 && <Regua trechos={trechos} />}

      {aCumprir > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px]">
          <span className="tabular-nums">{duracao(aCumprir)} {comJornada ? "de trabalho" : "de plano"}</span>
          <span aria-hidden className="text-muted-foreground">+</span>
          <CampoDuracao aria-label="Pausa prevista" valor={pausa} aoMudar={setPausaDigitada} />
          <span className="text-muted-foreground">de pausa</span>
        </div>
      )}
      {saida != null && saida >= 1440 && <p className="text-xs text-alerta">A saída cai depois da meia-noite. O app conta cada dia separado, até as 23:59.</p>}

      {ehHoje && (
        <div className="flex flex-wrap items-center gap-2">
          <Button data-slot="registrar-entrada" onClick={() => void ponto.entrar(entrada, comJornada ? pausa : undefined)}>
            <LogIn /> {digitada == null ? `Entrei agora (${entrada})` : `Registrar entrada às ${entrada}`}
          </Button>
          {digitada != null ? (
            <Button variant="ghost" onClick={() => setDigitada(null)}><RotateCcw /> Agora</Button>
          ) : comJornada && agora - emMinutos(habitual.entrada) >= 20 && (
            // já passou da hora de sempre: o mais provável é que ele entrou e só não registrou
            <Button variant="ghost" data-slot="usar-habitual" onClick={() => setDigitada(habitual.entrada)}>Entrei às {habitual.entrada}</Button>
          )}
          {adiantada && <span className="text-xs text-muted-foreground">Ainda não são {entrada}: por enquanto é só a conta.</span>}
        </div>
      )}
      {!ehHoje && comJornada && (
        <p className="text-xs leading-snug text-muted-foreground">{habitual.doHistorico && digitada == null ? `Você costuma entrar às ${habitual.entrada}.` : "É só a conta: nada é gravado."} Mude a entrada ou a saída para ver a outra.</p>
      )}

      <OutrasSaidas {...{ cenarios, resumo, comJornada, esperado: conta.esperado }}>
        <LevarOPlano {...{ data, dia, jornada, blocos, entrada: minEntrada }} />
      </OutrasSaidas>
      {!ehHoje && comJornada && !dia.folga && (
        <Button variant="ghost" size="sm" className="self-start" data-slot="marcar-folga" onClick={() => void salvarDias([data], (d) => comFolga(d, true), "Dia marcado como folga.")}><Palmtree /> Vai ser folga</Button>
      )}
    </>
  );
}

// =====================================================================
// As outras horas de sair
// =====================================================================

function OutrasSaidas({ cenarios, resumo, comJornada, esperado, children }: { cenarios: ReturnType<typeof cenariosDeSaida>; resumo: ResumoDoPlano; comJornada: boolean; esperado: number; children?: ReactNode }) {
  const cabe = comJornada && resumo.trabalho > 0 && resumo.trabalho <= esperado;
  return (
    <ul data-slot="outras-saidas" className="flex flex-col divide-y divide-border/70 border-t empty:hidden [&>li]:py-1.5 [&>li:last-child]:pb-0">
      {cenarios.map((c) => (
        <Linha key={c.chave} slot={`cenario-${c.chave}`} icone={c.chave === "plano" ? <ListChecks /> : <Scale />} valor={emHora(c.saida)}>
          {c.chave === "plano" ? "Para cumprir todo o plano" : "Para zerar a semana"}
          <span className="block text-xs text-muted-foreground tabular-nums">
            {c.chave === "plano" ? `${duracao(c.valor)} em blocos, ${duracao(c.valor - esperado)} além da jornada` : c.valor > 0 ? `você tem ${saldoEmTexto(c.valor)} dos outros dias` : `faltam ${duracao(-c.valor)} dos outros dias`}
          </span>
        </Linha>
      ))}
      {cabe && (
        <Linha slot="plano-cabe" icone={<CircleCheck />} tom="text-sucesso">
          O plano de {duracao(resumo.trabalho)} cabe na jornada{resumo.livre > 0 && <span className="text-muted-foreground">, com {duracao(resumo.livre)} sem plano</span>}
        </Linha>
      )}
      {children}
    </ul>
  );
}

/** Quando a entrada não bate com o começo do plano, oferece levar os blocos junto. Reunião fica no horário dela. */
function LevarOPlano({ data, dia, jornada, blocos, entrada }: { data: string; dia: DiaDaJornada; jornada: Jornada; blocos: BlocoDaJornada[]; entrada: number }) {
  const { salvarDias } = useJornada();
  const inicio = inicioDoPlano(blocos);
  const diferenca = inicio == null ? 0 : entrada - inicio;
  const cabe = useMemo(() => Math.abs(diferenca) >= 10 && !!comPlanoDeslocado(dia, jornada.config, diferenca), [dia, jornada.config, diferenca]);
  if (inicio == null || !cabe) return null;
  const temReuniao = blocos.some((b) => b.reuniao);
  return (
    <Linha slot="levar-o-plano" icone={<CalendarClock />} valor={
      <Button variant="outline" size="sm" data-slot="deslocar-plano" onClick={() => void salvarDias([data], (d, c) => comPlanoDeslocado(d, c, diferenca) ?? d, `O plano agora começa às ${emHora(entrada)}.`)}>Começar às {emHora(entrada)}</Button>
    }>
      O plano começa às {emHora(inicio)}
      {temReuniao && <span className="block text-xs text-muted-foreground">as reuniões ficam no horário</span>}
    </Linha>
  );
}

// =====================================================================
// Em andamento e encerrado
// =====================================================================

function Andamento({
  jornada, data, dia, conta, hoje, agora, blocos, resumo,
}: {
  jornada: Jornada; data: string; dia: DiaDaJornada; conta: ContaDoPonto; hoje: string; agora: number; blocos: BlocoDaJornada[]; resumo: ResumoDoPlano;
}) {
  const ponto = usePonto(data);
  const encerrar = useEncerrarDia(data);
  const { salvarDia } = useJornada();
  const [seSair, setSeSair] = useState("");
  const p = dia.ponto;
  const ehHoje = data === hoje;
  const aberto = conta.estado === "aberto";
  const pausaAberta = p.pausas.find((q) => !q.fim);
  const entrada = emMinutos(p.entrada ?? "00:00");
  const comJornada = conta.esperado > 0;
  const fim = conta.saidaPrevista;

  const cenarios = useMemo(
    () => (aberto && comJornada ? cenariosDeSaida({ entrada, esperado: conta.esperado, pausa: conta.pausaNaPrevisao, pausaDoPlano: resumo.pausa, trabalhoNoPlano: resumo.trabalho, saldoDaSemana: saldoDaSemanaSem(jornada, data, hoje) }) : []),
    [aberto, comJornada, entrada, conta.esperado, conta.pausaNaPrevisao, resumo.pausa, resumo.trabalho, jornada, data, hoje],
  );
  const trechos = trechosDaJornada({
    entrada,
    ate: aberto ? Math.max(agora, fim ?? agora) : emMinutos(p.saida ?? "00:00"),
    feitoAte: aberto ? agora : emMinutos(p.saida ?? "00:00"),
    pausas: p.pausas,
    pausaPrevista: aberto ? (comJornada ? conta.pausaNaPrevisao : 0) : conta.pausas,
    inicioDaPausa: inicioDaPausaDoPlano(blocos),
    fimDaJornada: comJornada ? fim : null,
  });
  const saldoSe = seSair ? saldoSaindoAs(jornada.config, dia, seSair) : null;

  return (
    <>
      {dia.folga && <p data-slot="aviso-de-folga" className="text-xs text-muted-foreground">Dia marcado como folga: o que você trabalhar conta como hora extra.</p>}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <Rotulo className="block">{aberto ? (comJornada ? "Você sai às" : "Trabalhado até agora") : "Saldo do dia"}</Rotulo>
          {aberto ? (
            <p data-slot={comJornada ? "saida-prevista" : undefined} className={cn("mt-1 text-[40px] leading-none numero-grande", conta.extra > 0 && comJornada && "text-alerta")}>{comJornada && fim != null ? emHora(fim) : duracao(conta.trabalhado)}</p>
          ) : (
            <p data-slot="saldo-do-dia" className={cn("mt-1 text-[40px] leading-none numero-grande", corDoSaldo(conta.saldo))}>{saldoEmTexto(conta.saldo ?? 0)}</p>
          )}
        </div>
        <dl className="grid shrink-0 grid-cols-[auto_auto] gap-x-3 gap-y-1 text-right text-[13px] tabular-nums">
          <dt className="text-muted-foreground">Entrada</dt><dd data-slot="ponto-entrada" className="font-semibold">{p.entrada}</dd>
          {aberto ? (
            comJornada && <><dt className="text-muted-foreground">{conta.extra > 0 ? "Hora extra" : "Falta"}</dt><dd data-slot="ponto-falta" className={cn("font-semibold", conta.extra > 0 && "text-alerta")}>{duracao(conta.extra > 0 ? conta.extra : conta.falta)}</dd></>
          ) : (
            <><dt className="text-muted-foreground">Saída</dt><dd data-slot="ponto-saida" className="font-semibold">{p.saida}</dd></>
          )}
        </dl>
      </div>

      <Regua trechos={trechos} agora={aberto ? agora : null} />

      <div className="-mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground tabular-nums">
        <p data-slot="ponto-trabalhado">
          Trabalhado {duracao(conta.trabalhado)}{comJornada ? ` de ${duracao(conta.esperado)}` : ""}
          {conta.pausas > 0 && ` · pausa ${duracao(conta.pausas)}${conta.pausaDescontada ? " (não registrada, descontada)" : ""}`}
        </p>
        {aberto && comJornada && (
          <p data-slot="conta-da-saida">{p.entrada} + {duracao(conta.esperado)} de trabalho + {duracao(conta.pausaNaPrevisao)} de pausa{p.pausas.length ? " (registrada)" : " (planejada)"}</p>
        )}
      </div>

      {pausaAberta && (
        <p data-slot="em-pausa" className="flex items-center gap-2 rounded-lg bg-muted/60 px-2.5 py-1.5 text-[13px]">
          <Coffee className="size-3.5 shrink-0 text-muted-foreground" /> Em pausa desde as {pausaAberta.inicio}
          {ehHoje && <span className="text-muted-foreground tabular-nums">({duracao(Math.max(0, agora - emMinutos(pausaAberta.inicio)))})</span>}
        </p>
      )}

      {aberto && ehHoje && (
        <div className="flex flex-wrap gap-2">
          {pausaAberta ? (
            <Button data-slot="voltar-da-pausa" onClick={() => ponto.voltar()}><Play /> Voltei da pausa</Button>
          ) : (
            <Button variant="outline" data-slot="sair-para-pausa" onClick={() => ponto.pausar()}><Coffee /> Sair para a pausa</Button>
          )}
          <Button variant={conta.falta === 0 && !pausaAberta ? "default" : "outline"} data-slot="encerrar-o-dia" onClick={() => void encerrar()}><LogOut /> Encerrar o dia</Button>
        </div>
      )}
      {!aberto && ehHoje && (
        <Button variant="ghost" size="sm" className="self-start" data-slot="reabrir-o-dia" onClick={() => ponto.reabrir()}><RotateCcw /> Voltei a trabalhar (reabrir o dia)</Button>
      )}

      {aberto && (
        <OutrasSaidas {...{ cenarios, resumo, comJornada, esperado: conta.esperado }}>
          {/* depois das primeiras horas o plano já andou: empurrar tudo não ajuda mais */}
          {agora - entrada < 120 && <LevarOPlano {...{ data, dia, jornada, blocos, entrada }} />}
          {comJornada && !p.pausas.length && (
            <Linha icone={<Coffee />} valor={<CampoDuracao aria-label="Pausa prevista" valor={conta.pausaNaPrevisao} aoMudar={(n) => void salvarDia(data, (d) => comPausaPlanejada(d, n))} />}>Pausa prevista</Linha>
          )}
          <Linha slot="se-eu-sair" icone={<LogOut />} valor={<CampoHora aria-label="Se eu sair às" valor={seSair} aoMudar={setSeSair} placeholder="--:--" />}>
            Se eu sair às
            {seSair && (
              <span data-slot="saldo-se-sair" className="block text-xs text-muted-foreground tabular-nums">
                {saldoSe == null ? "tem que ser depois da entrada" : <>o dia fica com <strong className={cn("font-semibold", corDoSaldo(saldoSe))}>{saldoEmTexto(saldoSe)}</strong></>}
              </span>
            )}
          </Linha>
        </OutrasSaidas>
      )}
    </>
  );
}

// =====================================================================
// Lançar um dia que passou
// =====================================================================

function Lancar({ jornada, data, dia, hoje, situacao }: { jornada: Jornada; data: string; dia: DiaDaJornada; hoje: string; situacao: SituacaoDoDia }) {
  const { salvarDias } = useJornada();
  const habitual = useMemo(() => horarioHabitual(jornada, hoje), [jornada, hoje]);
  const util = situacao === "faltando" || situacao === "sem-saida" || situacao === "antes";
  const [entrada, setEntrada] = useState(dia.ponto.entrada ?? (util ? habitual.entrada : ""));
  const [saida, setSaida] = useState("");
  const [pausaMin, setPausaMin] = useState(util ? (dia.pausaMin ?? habitual.pausaMin) : 0);
  // outra janela lançou a entrada enquanto esta estava aberta: ela vale mais que o palpite
  useEffect(() => { if (dia.ponto.entrada) setEntrada(dia.ponto.entrada); }, [dia.ponto.entrada]);
  const temPausas = dia.ponto.pausas.some((q) => q.fim);
  const l = { entrada, saida, pausaMin: temPausas ? 0 : pausaMin };
  const erro = erroDoLancamento(l);
  const conta = contaDoLancamento(jornada.config, dia, l);
  const naJornada = conta && conta.esperado > 0;
  const prevista = entrada && util ? saidaPara(emMinutos(entrada), jornada.config.jornadaMin, pausaMin) : null;
  const feriado = feriadoDoDia(jornada.config, data);

  const lancar = () => void salvarDias([data], (d, c) => comLancamento(d, c, l), "Dia lançado.");
  return (
    <div data-slot="lancar-o-dia" className="flex flex-col gap-3.5" onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !erro) lancar(); }}>
      <p data-slot={situacao === "sem-saida" ? "aviso-sem-saida" : dia.folga ? "aviso-de-folga" : undefined} className={cn("text-[13px] leading-snug", situacao === "sem-saida" ? "text-alerta" : "text-muted-foreground")}>
        {situacao === "sem-saida" ? `Entrada às ${dia.ponto.entrada}, mas falta a saída. Até lá, o dia fica fora do banco de horas.`
          : situacao === "faltando" ? "Este dia de trabalho ficou sem lançar. Informe a que horas saiu, e a pausa se foi diferente."
          : dia.folga ? "Dia de folga. Se trabalhou, lance os horários: tudo conta como hora extra."
          : situacao === "feriado" ? `${feriado}, feriado nacional. Se trabalhou, lance os horários: tudo conta como hora extra.`
          : situacao === "livre" ? "Dia sem expediente. Se trabalhou, lance os horários: tudo conta como hora extra."
          : "Este dia é de antes do seu primeiro lançamento. Se quiser, lance os horários."}
      </p>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
        <label className="flex flex-col gap-1"><Rotulo>Entrei às</Rotulo><CampoHora aria-label="Entrada do dia" valor={entrada} aoMudar={setEntrada} placeholder="--:--" className={CAMPO_GRANDE} /></label>
        <ArrowRight aria-hidden className="mb-4 size-4 text-muted-foreground" />
        <label className="flex flex-col gap-1"><Rotulo>Saí às</Rotulo><CampoHora aria-label="Saída do dia" valor={saida} aoMudar={setSaida} placeholder={prevista != null && prevista < 1440 ? emHora(prevista) : "--:--"} aria-invalid={!!(saida && erro)} className={cn(CAMPO_GRANDE, "placeholder:font-normal placeholder:text-muted-foreground/60")} /></label>
      </div>
      {temPausas ? (
        <p className="text-xs text-muted-foreground">As pausas registradas neste dia continuam valendo. Para mudar, use Ajustar.</p>
      ) : (
        <div className="flex items-center gap-2 text-[13px]"><span className="text-muted-foreground">Pausa</span><CampoDuracao aria-label="Pausa do dia" valor={pausaMin} aoMudar={setPausaMin} /></div>
      )}
      <div data-slot="conta-do-lancamento" className="flex min-h-9 items-center gap-2 rounded-lg bg-muted/60 px-3 py-1.5 text-[13px] tabular-nums">
        {conta ? (
          <>
            <TrendingUp aria-hidden className="size-3.5 text-muted-foreground" />
            <span className="flex-1">{duracao(conta.trabalhado)} trabalhadas{naJornada ? ` de ${duracao(conta.esperado)}` : ""}</span>
            <span className={cn("font-semibold", corDoSaldo(conta.saldo))}>{saldoEmTexto(conta.saldo ?? 0)}</span>
          </>
        ) : (
          <span className={saida ? "text-destructive" : "text-muted-foreground"}>{saida ? erro : prevista != null && prevista < 1440 ? `Com a jornada completa, a saída seria às ${emHora(prevista)}` : "Informe a entrada e a saída"}</span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button data-slot="lancar-dia" disabled={!!erro} onClick={lancar}><CircleCheck /> Lançar</Button>
        {!saida && prevista != null && prevista < 1440 && <Button variant="outline" data-slot="usar-prevista" onClick={() => setSaida(emHora(prevista))}>Saí às {emHora(prevista)}</Button>}
        {util && !dia.ponto.entrada && <Button variant="ghost" data-slot="foi-folga" onClick={() => void salvarDias([data], (d) => comFolga(d, true), "Dia marcado como folga.")}><Palmtree /> Foi folga</Button>}
        {dia.folga && <Button variant="ghost" onClick={() => void salvarDias([data], (d) => comFolga(d, false), "O dia deixou de ser folga.")}><RotateCcw /> Não foi folga</Button>}
      </div>
    </div>
  );
}
