"use client";

// A linha do tempo de um dia: as horas à esquerda, os blocos do plano no meio (os que se sobrepõem ficam lado a
// lado), a linha de "agora", o fim do expediente e a faixa de hora extra depois dele.
//   espaço vazio: clicar cria um bloco (de 1 hora, ou do tamanho do vago); arrastar cria com a duração arrastada
//   bloco: arrastar muda o horário; a alça de baixo muda a duração; botão direito abre o menu
//   teclado: Enter abre, Alt com as setas move de 15 em 15 minutos, com Shift muda a duração, Delete tira
// Enquanto se arrasta, nada é gravado: só ao soltar. A escala (pixels por minuto) se ajusta para o dia caber na
// altura da tela (4.1), sem ficar pequena demais para ler: a partir daí a linha rola.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronUp, CircleSlash, Plus, Presentation } from "lucide-react";
import { Dica } from "@/components/ui/popover";
import { situacaoDoBloco } from "@/lib/desfecho";
import { type Jornada, duracao, emColunas, emHora, emMinutos } from "@/lib/jornada";
import type { BlocoDaJornada, PontoDoDia, Tarefa } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { ondeFoiParar } from "./ComoFoi";
import { MenuDoBloco } from "./MenuDoBloco";
import { CAIXA_DO_NAO_DEU, VISUAL_DO_BLOCO } from "./pecas";

const PX_MIN = 0.9; // 54 por hora: meia hora ainda mostra o nome inteiro
const PX_MAX = 1.6;
const PASSO = 5; // o arrasto de um bloco anda de 5 em 5 minutos
const MINIMO = 10;
const SOBRA = 24; // o respiro em cima e embaixo da régua

interface Arrasto {
  id: string;
  modo: "mover" | "esticar";
  /** Y do ponteiro quando o arrasto começou. */
  y0: number;
  delta: number;
  andou: boolean;
}

/** De que hora a que hora mostrar: das 8 às 18, esticado para caber tudo o que existe no dia. */
export function faixaDeHoras(pontos: readonly (number | null | undefined)[]): [number, number] {
  const l = pontos.filter((p): p is number => p != null);
  return [Math.max(0, Math.floor(Math.min(8 * 60, ...l) / 60)) * 60, Math.min(24, Math.ceil(Math.max(18 * 60, ...l) / 60)) * 60];
}

export function LinhaDoDia({
  jornada, data, blocos, doPadrao, ehHoje, agora, fimDoExpediente, semJornada, alem, ponto, tarefas, aoCriar, aoAbrir, aoMover, aoMarcar, aoTirar, vazio,
}: {
  jornada: Jornada;
  data: string;
  blocos: BlocoDaJornada[];
  /** Os blocos vêm do dia padrão (o dia ainda não tem plano próprio). */
  doPadrao: boolean;
  ehHoje: boolean;
  agora: number;
  fimDoExpediente: number | null;
  /** Dia sem expediente (folga, feriado, fim de semana): tudo o que for planejado é extra. */
  semJornada: boolean;
  alem: Set<string>;
  ponto: PontoDoDia;
  tarefas: Map<string, Tarefa>;
  aoCriar: (inicio: number, fim: number) => void;
  aoAbrir: (b: BlocoDaJornada) => void;
  aoMover: (b: BlocoDaJornada, inicio: number, fim: number) => void;
  aoMarcar: (b: BlocoDaJornada, feito: boolean) => void;
  aoTirar: (b: BlocoDaJornada) => void;
  /** O que aparece por cima da linha quando o dia não tem bloco. */
  vazio?: React.ReactNode;
}) {
  const [arrasto, setArrasto] = useState<Arrasto | null>(null);
  /** O bloco novo que está sendo desenhado no vazio, ou só a sombra embaixo do ponteiro. */
  const [novo, setNovo] = useState<{ de: number; ate: number; desenhando: boolean } | null>(null);
  const [mais, setMais] = useState({ antes: 0, depois: 0 });
  const rolagem = useRef<HTMLDivElement>(null);
  const [altura, setAltura] = useState(0);

  useLayoutEffect(() => {
    const el = rolagem.current;
    if (!el) return;
    const medir = () => setAltura(el.clientHeight);
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const [de, ate] = useMemo(() => {
    const [a, b] = faixaDeHoras([
      ...blocos.flatMap((x) => [emMinutos(x.inicio), emMinutos(x.fim)]),
      ponto.entrada ? emMinutos(ponto.entrada) : null,
      ponto.saida ? emMinutos(ponto.saida) : null,
      fimDoExpediente != null ? Math.min(fimDoExpediente, 1439) : null,
      ehHoje ? agora : null,
    ]);
    return [Math.max(0, a - mais.antes * 60), Math.min(1440, b + mais.depois * 60)];
    // "agora" de fora de propósito: a régua não deve mudar a cada minuto, só quando o dia muda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocos, ponto.entrada, ponto.saida, fimDoExpediente, ehHoje, mais]);

  const px = Math.min(PX_MAX, Math.max(PX_MIN, (altura - SOBRA) / (ate - de)));
  const y = (min: number) => (Math.min(ate, Math.max(de, min)) - de) * px;
  const colunas = useMemo(() => emColunas(blocos), [blocos]);
  const horas = Array.from({ length: (ate - de) / 60 + 1 }, (_, i) => de + i * 60);

  // ao abrir, leva a tela para onde o dia está: agora (se é hoje) ou o primeiro bloco
  const alvoInicial = ehHoje ? agora : blocos.length ? emMinutos(blocos[0].inicio) : 8 * 60;
  const jaRolou = useRef(false);
  useEffect(() => {
    if (jaRolou.current || !rolagem.current || !altura) return;
    jaRolou.current = true;
    rolagem.current.scrollTop = Math.max(0, (alvoInicial - de) * px - 140);
  }, [alvoInicial, de, px, altura]);

  const horario = (b: BlocoDaJornada) => {
    let ini = emMinutos(b.inicio);
    let fim = emMinutos(b.fim);
    if (arrasto && arrasto.id === b.id && arrasto.andou) {
      if (arrasto.modo === "mover") {
        const d = Math.min(1439 - fim, Math.max(-ini, arrasto.delta));
        ini += d;
        fim += d;
      } else fim = Math.min(1439, Math.max(ini + MINIMO, fim + arrasto.delta));
    }
    return [ini, fim] as const;
  };

  const comecar = (e: React.PointerEvent, b: BlocoDaJornada, modo: Arrasto["modo"]) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setNovo(null);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setArrasto({ id: b.id, modo, y0: e.clientY, delta: 0, andou: false });
  };
  const andar = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (!arrasto) return;
    const dy = e.clientY - arrasto.y0;
    if (!arrasto.andou && Math.abs(dy) < 4) return;
    setArrasto({ ...arrasto, andou: true, delta: Math.round(dy / px / PASSO) * PASSO });
  };
  const soltar = (e: React.PointerEvent, b: BlocoDaJornada) => {
    // a alça fica dentro do bloco: sem isto, soltar a alça chegaria também ao bloco e gravaria duas vezes
    e.stopPropagation();
    if (!arrasto) return;
    const [ini, fim] = horario(b);
    const mudou = arrasto.andou && (ini !== emMinutos(b.inicio) || fim !== emMinutos(b.fim));
    const abrir = !arrasto.andou && arrasto.modo === "mover";
    setArrasto(null);
    if (mudou) aoMover(b, ini, fim);
    else if (abrir) aoAbrir(b);
  };

  // ---------- o vazio ----------
  const inicioDoDesenho = useRef<number | null>(null);
  const minutoDe = (e: { clientY: number }, el: HTMLElement) => Math.min(ate, Math.max(de, de + (e.clientY - el.getBoundingClientRect().top) / px));
  /** O bloco que um clique criaria aqui: da meia hora mais próxima (ou do fim do bloco de cima) até 1 hora, sem invadir o próximo. */
  const vagoEm = (min: number) => {
    const antes = Math.max(0, ...blocos.map((b) => emMinutos(b.fim)).filter((f) => f <= min));
    const depois = Math.min(1439, ...blocos.map((b) => emMinutos(b.inicio)).filter((i) => i > min));
    const ini = Math.max(antes, Math.floor(min / 30) * 30);
    return { de: ini, ate: Math.max(ini + MINIMO, Math.min(ini + 60, depois)) };
  };
  const livreEm = (min: number) => !blocos.some((b) => emMinutos(b.inicio) <= min && min < emMinutos(b.fim));

  const vazioEntra = (e: React.PointerEvent<HTMLDivElement>) => {
    if (arrasto) return;
    if (inicioDoDesenho.current != null) {
      const a = inicioDoDesenho.current;
      const b = Math.round(minutoDe(e, e.currentTarget) / 15) * 15;
      if (Math.abs(b - a) >= 15 || novo?.desenhando) setNovo({ de: Math.min(a, b), ate: Math.min(1439, Math.max(a, b, Math.min(a, b) + 15)), desenhando: true });
      return;
    }
    if (e.pointerType !== "mouse" || e.target !== e.currentTarget) return novo ? setNovo(null) : undefined;
    const min = minutoDe(e, e.currentTarget);
    if (!livreEm(min)) return setNovo(null);
    const v = vagoEm(min);
    if (novo?.de !== v.de || novo.ate !== v.ate || novo.desenhando) setNovo({ ...v, desenhando: false });
  };
  const vazioDesce = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.pointerType !== "mouse" || e.target !== e.currentTarget) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    inicioDoDesenho.current = Math.floor(minutoDe(e, e.currentTarget) / 15) * 15;
  };
  const vazioSolta = () => {
    const desenhou = novo?.desenhando ? novo : null;
    inicioDoDesenho.current = null;
    if (desenhou) {
      // o clique que vem depois do soltar não pode criar um segundo bloco
      ignorarClique.current = true;
      setTimeout(() => (ignorarClique.current = false), 0);
      setNovo(null);
      aoCriar(desenhou.de, desenhou.ate);
    }
  };
  const ignorarClique = useRef(false);
  const noVazio = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || ignorarClique.current) return;
    const v = vagoEm(minutoDe(e, e.currentTarget));
    setNovo(null);
    aoCriar(Math.min(1439 - MINIMO, v.de), Math.min(1439, v.ate));
  };

  const noTeclado = (e: React.KeyboardEvent, b: BlocoDaJornada) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      aoAbrir(b);
    } else if (e.key === "Delete") {
      e.preventDefault();
      aoTirar(b);
    } else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      const d = e.key === "ArrowUp" ? -15 : 15;
      const [ini, fim] = [emMinutos(b.inicio), emMinutos(b.fim)];
      if (e.shiftKey) {
        if (fim + d > ini + MINIMO && fim + d <= 1439) aoMover(b, ini, fim + d);
      } else if (ini + d >= 0 && fim + d <= 1439) aoMover(b, ini + d, fim + d);
    }
  };

  const extraDesde = semJornada ? (blocos.length || ponto.entrada ? de : null) : fimDoExpediente != null && fimDoExpediente < ate ? Math.max(de, fimDoExpediente) : null;
  const botaoDeHoras = "absolute right-1.5 z-10 inline-flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40 [&_svg]:size-3.5";

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div ref={rolagem} data-slot="linha-do-dia" data-padrao={doPadrao || undefined} className="min-h-0 flex-1 overflow-y-auto">
        <div className="relative flex py-3 pr-3" style={{ height: (ate - de) * px + SOBRA }}>
          {/* as horas */}
          <div className="relative w-14 shrink-0 sem-selecao">
            {horas.map((h, i) => {
              // a primeira e a última hora dão lugar ao botão de mostrar mais, no hover da própria hora
              const ponta = i === 0 && de > 0 ? "antes" : i === horas.length - 1 && ate < 1440 ? "depois" : null;
              return (
                <span key={h} className="group/hora absolute right-0 flex h-6 w-full -translate-y-1/2 items-center justify-end pr-2 text-xs text-muted-foreground tabular-nums" style={{ top: y(h) }}>
                  {/* a pílula de agora fica por cima do rótulo: perto dela, a hora cheia some em vez de aparecer cortada */}
                  <span className={cn(ehHoje && Math.abs(y(agora) - y(h)) < 15 && "invisible", ponta && "transition-opacity group-focus-within/hora:opacity-0 group-hover/hora:opacity-0")}>{emHora(h === 1440 ? 0 : h)}</span>
                  {ponta && (
                    <Dica texto={ponta === "antes" ? "Mostrar mais cedo" : "Mostrar mais tarde"} side="right">
                      <button type="button" aria-label={ponta === "antes" ? "Mostrar mais cedo" : "Mostrar mais tarde"} onClick={() => setMais((m) => ({ ...m, [ponta]: m[ponta] + 2 }))}
                        className={cn(botaoDeHoras, "opacity-0 group-hover/hora:opacity-100 focus-visible:opacity-100")}>
                        {ponta === "antes" ? <ChevronUp /> : <ChevronDown />}
                      </button>
                    </Dica>
                  )}
                </span>
              );
            })}
          </div>

          {/* o ponto de verdade: de quando a quando houve expediente, com as pausas vazadas */}
          <div className="relative w-1.5 shrink-0" aria-hidden>
            {ponto.entrada && (ponto.saida || ehHoje) && (
              <span data-slot="trilho-do-ponto" className="absolute inset-x-0 rounded-full bg-sucesso/55"
                style={{ top: y(emMinutos(ponto.entrada)), height: Math.max(2, y(ponto.saida ? emMinutos(ponto.saida) : agora) - y(emMinutos(ponto.entrada))) }} />
            )}
            {ponto.pausas.map((q) => (
              <span key={q.inicio} className="absolute inset-x-0 bg-card"
                style={{ top: y(emMinutos(q.inicio)), height: Math.max(0, y(q.fim ? emMinutos(q.fim) : ehHoje ? agora : emMinutos(q.inicio)) - y(emMinutos(q.inicio))) }} />
            ))}
          </div>

          {/* a área dos blocos */}
          <div
            data-slot="area-dos-blocos"
            data-de={de}
            data-px={px}
            className="relative ml-2 min-w-0 flex-1 cursor-copy"
            onClick={noVazio}
            onPointerMove={vazioEntra}
            onPointerDown={vazioDesce}
            onPointerUp={vazioSolta}
            onPointerCancel={() => { inicioDoDesenho.current = null; setNovo(null); }}
            onPointerLeave={() => inicioDoDesenho.current == null && setNovo(null)}
          >
            {horas.map((h) => (
              <span key={h} aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-border/70" style={{ top: y(h) }} />
            ))}
            {horas.slice(0, -1).map((h) => (
              <span key={h} aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dashed border-border/35" style={{ top: y(h + 30) }} />
            ))}

            {extraDesde != null && (
              <div data-slot="faixa-de-extra" aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 bg-[repeating-linear-gradient(135deg,transparent_0_7px,color-mix(in_oklab,var(--alerta)_12%,transparent)_7px_8px)]" style={{ top: y(extraDesde) }} />
            )}
            {!semJornada && fimDoExpediente != null && fimDoExpediente <= ate && (
              <div data-slot="fim-do-expediente" className="pointer-events-none absolute inset-x-0 z-[25] border-t-2 border-dashed border-alerta/70" style={{ top: y(fimDoExpediente) }}>
                <span className="absolute right-1 -top-[19px] rounded-md bg-card px-1.5 text-xs font-medium text-alerta tabular-nums sem-selecao">
                  Fim do expediente · {emHora(fimDoExpediente)}
                </span>
              </div>
            )}

            {novo && (
              <div data-slot="bloco-novo" data-desenhando={novo.desenhando || undefined} aria-hidden
                className={cn("pointer-events-none absolute inset-x-0.5 z-10 flex items-start gap-1.5 overflow-hidden rounded-lg border border-dashed px-2 py-1 text-xs tabular-nums sem-selecao", novo.desenhando ? "z-30 border-primary bg-primary/12 font-medium text-primary-texto" : "border-foreground/25 bg-card/85 text-muted-foreground")}
                style={{ top: y(novo.de) + 1, height: Math.max(20, (novo.ate - novo.de) * px - 2) }}>
                <Plus className="mt-0.5 size-3 shrink-0" /> {emHora(novo.de)} a {emHora(novo.ate)}{novo.desenhando && ` · ${duracao(novo.ate - novo.de)}`}
              </div>
            )}

            {blocos.map((b) => {
              const [ini, fim] = horario(b);
              const col = colunas.get(b.id) ?? { coluna: 0, colunas: 1 };
              const v = VISUAL_DO_BLOCO[b.tipo];
              const alto = Math.max(18, (fim - ini) * px - 2);
              const tarefa = b.tarefaId ? tarefas.get(b.tarefaId) : undefined;
              // terminou e ninguém disse como foi (4.2): a bolinha fica à vista, na cor de "pede atenção"
              const semResposta = ehHoje && situacaoDoBloco(b, agora) === "sem_resposta";
              const emCurso = ehHoje && ini <= agora && agora < fim;
              const movendo = arrasto?.id === b.id && arrasto.andou;
              const extra = alem.has(b.id);
              const comDetalhe = alto >= 38;
              const foi = b.naoDeu ? ondeFoiParar(jornada, data, b) : "";
              const horas = `${emHora(ini)} a ${emHora(fim)}`;
              return (
                <MenuDoBloco key={b.id} data={data} bloco={b} aoAbrir={() => aoAbrir(b)} aoMarcar={(feito) => aoMarcar(b, feito)}>
                  <div
                    data-slot="bloco"
                    data-id={b.id}
                    data-tipo={b.tipo}
                    data-agora={emCurso || undefined}
                    data-extra={extra || undefined}
                    data-feito={b.feito || undefined}
                    data-nao-deu={b.naoDeu ? "" : undefined}
                    data-sem-resposta={semResposta || undefined}
                    data-reuniao={b.reuniao ? "" : undefined}
                    role="button"
                    tabIndex={0}
                    aria-label={`${b.reuniao ? "Reunião: " : ""}${b.titulo || v.nome}, das ${emHora(ini)} às ${emHora(fim)}${b.feito ? ", cumprido" : b.naoDeu ? ", não deu" : semResposta ? ", sem resposta" : ""}`}
                    onPointerDown={(e) => comecar(e, b, "mover")}
                    onPointerMove={andar}
                    onPointerUp={(e) => soltar(e, b)}
                    onPointerCancel={() => setArrasto(null)}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => noTeclado(e, b)}
                    className={cn(
                      "group/bloco absolute z-20 flex cursor-grab touch-none flex-col overflow-hidden rounded-lg border pr-2 pl-3 text-left outline-none transition-[box-shadow,opacity,border-color] duration-150 sem-selecao focus-visible:ring-[3px] focus-visible:ring-ring/40",
                      "before:absolute before:inset-y-1 before:left-1 before:w-[3px] before:rounded-full",
                      comDetalhe ? "py-1.5" : "justify-center py-0",
                      v.caixa,
                      v.trilho,
                      doPadrao && "border-dashed",
                      b.naoDeu && CAIXA_DO_NAO_DEU,
                      b.feito && !movendo && "opacity-65",
                      emCurso && "shadow-md ring-1 ring-ring/45",
                      movendo && "z-30 cursor-grabbing shadow-lg ring-2 ring-ring/50",
                    )}
                    style={{ top: y(ini) + 1, height: alto, left: `calc(${(col.coluna / col.colunas) * 100}% + 2px)`, width: `calc(${100 / col.colunas}% - 4px)` }}
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      {b.reuniao ? <Presentation className={cn("size-3 shrink-0", v.texto)} /> : <v.icone className={cn("size-3 shrink-0", v.texto)} />}
                      <span className={cn("min-w-0 truncate text-[13px] leading-tight font-medium", b.feito && "line-through decoration-foreground/40")}>{b.titulo || v.nome}</span>
                      {/* bloco baixo: o horário cabe ao lado do nome, em vez de sumir */}
                      {!comDetalhe && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{horas}</span>}
                      <span className="flex-1" />
                      {b.naoDeu && <span data-slot="selo-nao-deu" className="inline-flex shrink-0 items-center gap-1 text-xs font-medium"><CircleSlash aria-hidden className="size-3" /> não deu</span>}
                      {extra && !b.naoDeu && <span data-slot="selo-extra" className="shrink-0 rounded bg-alerta/15 px-1 text-[11px] font-semibold text-alerta">extra</span>}
                      <span
                        role="checkbox"
                        aria-checked={!!b.feito}
                        aria-label={b.feito ? "Desmarcar como cumprido" : "Marcar como cumprido"}
                        tabIndex={-1}
                        data-slot="bloco-feito"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          aoMarcar(b, !b.feito);
                        }}
                        className={cn(
                          "relative inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors after:absolute after:-inset-1",
                          b.feito ? "border-sucesso bg-sucesso text-background" : semResposta ? "border-2 border-alerta bg-card hover:bg-alerta/20" : "border-foreground/25 bg-card/70 text-transparent opacity-0 group-focus-within/bloco:opacity-100 group-hover/bloco:opacity-100 group-focus-visible/bloco:opacity-100 focus-visible:opacity-100 hover:border-sucesso hover:text-sucesso",
                        )}
                      >
                        <Check className="size-2.5" strokeWidth={3} />
                      </span>
                    </div>
                    {comDetalhe && (
                      <span className="mt-0.5 truncate text-xs text-muted-foreground tabular-nums">
                        {foi ? `${foi} · ` : ""}{horas} · {duracao(fim - ini)}
                        {tarefa && b.titulo !== tarefa.titulo ? ` · ${tarefa.titulo}` : ""}
                        {b.reuniao?.participantes.length ? ` · com ${b.reuniao.participantes.join(", ")}` : ""}
                      </span>
                    )}
                    {alto >= 60 && b.nota && <span className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted-foreground">{b.nota}</span>}
                    <span
                      aria-hidden
                      data-slot="alca-do-bloco"
                      onPointerDown={(e) => comecar(e, b, "esticar")}
                      onPointerMove={andar}
                      onPointerUp={(e) => soltar(e, b)}
                      onPointerCancel={() => setArrasto(null)}
                      className="absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize touch-none"
                    />
                  </div>
                </MenuDoBloco>
              );
            })}

            {ehHoje && agora >= de && agora <= ate && (
              <div data-slot="linha-de-agora" className="pointer-events-none absolute inset-x-0 z-30 h-px bg-primary/55" style={{ top: y(agora) }}>
                {/* a hora fica na coluna das horas, para a linha não riscar o nome do bloco com força */}
                <span className="absolute top-1/2 right-full mr-1.5 -translate-y-1/2 rounded-full bg-primary-solido px-1.5 py-0.5 text-xs leading-none font-semibold text-primary-foreground tabular-nums sem-selecao">{emHora(agora)}</span>
                <span className="absolute top-1/2 -left-1 size-2 -translate-y-1/2 rounded-full bg-primary" />
              </div>
            )}
          </div>
        </div>
      </div>
      {vazio && !novo?.desenhando && <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6"><div className="[&_button]:pointer-events-auto">{vazio}</div></div>}
    </div>
  );
}
