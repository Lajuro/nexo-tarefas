"use client";

// A visão Semana da Rotina (4.1): os blocos dos sete dias na mesma régua de horas, embaixo da faixa da semana (as
// colunas são as mesmas). Clicar num bloco edita; clicar no vazio cria naquele dia e horário. Arrastar fica para a
// visão Dia, onde o bloco é largo o bastante para isso.

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { CircleSlash, Presentation } from "lucide-react";
import { type Jornada, DIA_CURTO, blocosDoDia, contarPonto, diaDaSemana, duracao, emColunas, emHora, emMinutos, minutosCobertos, pausaPlanejada, resumoDoPlano, semanaDe, linhaDoDia } from "@/lib/jornada";
import type { BlocoDaJornada } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { colunasDaSemana } from "./FaixaDaSemana";
import { faixaDeHoras } from "./LinhaDoDia";
import { MenuDoBloco } from "./MenuDoBloco";
import { CAIXA_DO_NAO_DEU, VISUAL_DO_BLOCO } from "./pecas";
import { diaCurto } from "./situacao";

export function VisaoSemana({
  jornada, data, hoje, agora, aoCriar, aoAbrir, aoMarcar, aoIrPara,
}: {
  jornada: Jornada; data: string; hoje: string; agora: number; aoCriar: (data: string, inicio: number, fim: number) => void; aoAbrir: (data: string, b: BlocoDaJornada) => void;
  aoMarcar: (data: string, b: BlocoDaJornada, feito: boolean) => void; aoIrPara: (data: string) => void;
}) {
  const corpo = useRef<HTMLDivElement>(null);
  const [altura, setAltura] = useState(0);
  useLayoutEffect(() => {
    const el = corpo.current;
    if (!el) return;
    const medir = () => setAltura(el.clientHeight);
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const dias = useMemo(() => semanaDe(data), [data]);
  const colunas = useMemo(
    () =>
      dias.map((d) => {
        const { blocos, doPadrao } = blocosDoDia(jornada, d);
        const dia = jornada.dias.get(d);
        const conta = contarPonto(jornada.config, dia, d, d === hoje ? agora : null);
        const resumo = resumoDoPlano(blocos, conta.esperado, pausaPlanejada(jornada.config, dia), conta.estado === "aberto" || conta.estado === "fechado" ? conta.saidaPrevista : null);
        return { d, blocos, doPadrao, resumo, linha: linhaDoDia(jornada, d, hoje, agora), faixa: emColunas(blocos), trabalho: minutosCobertos(blocos.filter((b) => b.tipo !== "pausa")) };
      }),
    [dias, jornada, hoje, agora],
  );
  const [de, ate] = useMemo(() => faixaDeHoras(colunas.flatMap((c) => c.blocos.flatMap((b) => [emMinutos(b.inicio), emMinutos(b.fim)]))), [colunas]);
  const px = Math.min(1.4, Math.max(0.78, (altura - 24) / (ate - de)));
  const y = (min: number) => (Math.min(ate, Math.max(de, min)) - de) * px;
  const horas = Array.from({ length: (ate - de) / 60 + 1 }, (_, i) => de + i * 60);
  const grade = { gridTemplateColumns: colunasDaSemana(jornada, dias) };

  const noVazio = (e: React.MouseEvent<HTMLElement>, c: (typeof colunas)[number]) => {
    if (e.target !== e.currentTarget) return;
    const min = de + (e.clientY - e.currentTarget.getBoundingClientRect().top) / px;
    const antes = Math.max(0, ...c.blocos.map((b) => emMinutos(b.fim)).filter((f) => f <= min));
    const depois = Math.min(1439, ...c.blocos.map((b) => emMinutos(b.inicio)).filter((i) => i > min));
    const ini = Math.max(antes, Math.floor(min / 30) * 30);
    aoCriar(c.d, ini, Math.max(ini + 10, Math.min(ini + 60, depois)));
  };

  return (
    <section data-slot="visao-semana" aria-label="Os blocos da semana" className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card elevado">
      <div ref={corpo} className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid gap-1 px-1.5 py-3" style={grade}>
          <div className="relative sem-selecao" aria-hidden style={{ height: (ate - de) * px }}>
            {horas.map((h) => <span key={h} className="absolute right-2 -translate-y-1/2 text-xs text-muted-foreground tabular-nums" style={{ top: y(h) }}>{emHora(h === 1440 ? 0 : h)}</span>)}
          </div>
          {colunas.map((c) => (
            <div key={c.d} data-slot="coluna-do-dia" data-data={c.d} onClick={(e) => noVazio(e, c)} className={cn("relative cursor-copy rounded-md", c.d === hoje && "bg-primary/5")} style={{ height: (ate - de) * px }}>
              {horas.map((h) => <span key={h} aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-border/60" style={{ top: y(h) }} />)}
              {c.blocos.map((b) => {
                const v = VISUAL_DO_BLOCO[b.tipo];
                const col = c.faixa.get(b.id) ?? { coluna: 0, colunas: 1 };
                const alto = Math.max(16, (emMinutos(b.fim) - emMinutos(b.inicio)) * px - 2);
                return (
                  <MenuDoBloco key={b.id} data={c.d} bloco={b} aoAbrir={() => aoAbrir(c.d, b)} aoMarcar={(feito) => aoMarcar(c.d, b, feito)}>
                    <button
                      type="button"
                      data-slot="bloco-da-semana"
                      data-id={b.id}
                      onClick={() => aoAbrir(c.d, b)}
                      aria-label={`${b.reuniao ? "Reunião: " : ""}${b.titulo || v.nome}, ${DIA_CURTO[diaDaSemana(c.d)]} ${diaCurto(c.d)}, das ${b.inicio} às ${b.fim}${b.feito ? ", cumprido" : b.naoDeu ? ", não deu" : ""}`}
                      className={cn(
                        "absolute flex flex-col overflow-hidden rounded-md border pr-1 pl-2.5 text-left outline-none transition-[border-color,box-shadow,opacity] duration-150 sem-selecao focus-visible:ring-[3px] focus-visible:ring-ring/40",
                        "before:absolute before:inset-y-1 before:left-1 before:w-[3px] before:rounded-full",
                        alto >= 34 ? "py-1" : "justify-center",
                        v.caixa, v.trilho, c.doPadrao && "border-dashed",
                        b.naoDeu && CAIXA_DO_NAO_DEU,
                        (b.feito || c.d < hoje) && "opacity-65",
                      )}
                      style={{ top: y(emMinutos(b.inicio)) + 1, height: alto, left: `calc(${(col.coluna / col.colunas) * 100}% + 1px)`, width: `calc(${100 / col.colunas}% - 2px)` }}
                    >
                      <span className="flex min-w-0 items-center gap-1">
                        {b.reuniao && <Presentation aria-hidden className={cn("size-3 shrink-0", v.texto)} />}
                        {b.naoDeu && <CircleSlash aria-hidden className="size-3 shrink-0" />}
                        <span className={cn("truncate text-xs leading-tight font-medium", b.feito && "line-through decoration-foreground/40")}>{b.titulo || v.nome}</span>
                      </span>
                      {alto >= 34 && <span className="truncate text-xs leading-tight text-muted-foreground tabular-nums">{b.inicio} a {b.fim}</span>}
                    </button>
                  </MenuDoBloco>
                );
              })}
              {c.d === hoje && agora >= de && agora <= ate && (
                <span aria-hidden className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-primary" style={{ top: y(agora) }}><span className="absolute -top-[5px] -left-1 size-2 rounded-full bg-primary" /></span>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-1 border-t px-1.5 py-2" style={grade}>
        <span className="self-center pr-2 text-right text-xs text-muted-foreground">Plano</span>
        {colunas.map((c) => (
          <button key={c.d} type="button" onClick={() => aoIrPara(c.d)} aria-label={`Abrir ${DIA_CURTO[diaDaSemana(c.d)]} ${diaCurto(c.d)}: ${duracao(c.trabalho)} planejadas${c.resumo.extra ? `, ${duracao(c.resumo.extra)} de hora extra` : ""}`}
            className="flex min-w-0 items-baseline gap-1.5 rounded-md px-2 py-1 text-left text-xs tabular-nums outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40">
            <span className={cn("truncate font-semibold", !c.trabalho && "font-normal text-muted-foreground")}>{c.trabalho ? duracao(c.trabalho) : "sem plano"}</span>
            {c.resumo.extra > 0 && <span className="shrink-0 text-alerta">+{duracao(c.resumo.extra)}</span>}
          </button>
        ))}
      </div>
    </section>
  );
}
