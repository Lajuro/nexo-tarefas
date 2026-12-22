"use client";

// O banco de horas do mês: os saldos no topo e, embaixo, o calendário (4.1), em que dá para ver de uma vez o que foi
// lançado, o que falta e como cada semana fechou, ou a tabela, com todos os horários em colunas.

import { useMemo } from "react";
import { motion } from "motion/react";
import { CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, ClipboardCopy, Ellipsis, FileSpreadsheet, Hourglass, ListPlus, Palmtree, PencilLine, Rows3, Scale, TrendingUp } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { NumeroDoBanco } from "@/components/jornada/NumeroDoBanco";
import { copiarTexto } from "@/components/comum";
import { salvarArquivo } from "@/components/paginas/baixar";
import { Button } from "@/components/ui/button";
import { Segmentado } from "@/components/ui/controles";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/diversos";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/menu";
import { Dica } from "@/components/ui/popover";
import { lista } from "@/lib/animacoes";
import { type Jornada, DIA_CURTO, bancoDeHoras, duracao, feriadoDoDia, linhaDoDia, mesDe, saldoEmTexto, somarDiasA } from "@/lib/jornada";
import { type DiaParaLancar, csvDoMes, desdeQuando, resumoDeDias, semanasDoMes, situacaoDoDia, textoDoMes } from "@/lib/lancamentos";
import { usePref } from "@/lib/preferencias";
import { cn } from "@/lib/utils";
import { VISUAL_DA_SITUACAO, corDoSaldo, diaCurto, pedeLancamento } from "./situacao";

const NOME_DO_MES = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
type Visao = "calendario" | "tabela";

export function BancoDeHoras({ jornada, data, hoje, agora, paraLancar, aoMudarData, aoAbrirDia, aoAjustar, aoLancar, aoFolga }: {
  jornada: Jornada; data: string; hoje: string; agora: number; paraLancar: DiaParaLancar[]; aoMudarData: (d: string) => void; aoAbrirDia: (d: string) => void; aoAjustar: (d: string) => void; aoLancar: () => void; aoFolga: () => void;
}) {
  const { toast } = useNexo();
  const [pref, setVisao] = usePref<Visao>("bancoVisao", "calendario");
  const visao: Visao = pref === "tabela" ? "tabela" : "calendario";
  const dias = useMemo(() => mesDe(data), [data]);
  const linhas = useMemo(() => {
    const desde = desdeQuando(jornada);
    return new Map(dias.map((d) => [d, { l: linhaDoDia(jornada, d, hoje, agora), s: situacaoDoDia(jornada, d, hoje, desde), feriado: feriadoDoDia(jornada.config, d) }]));
  }, [dias, jornada, hoje, agora]);
  const fimDoMes = dias[dias.length - 1];
  const banco = useMemo(() => bancoDeHoras(jornada, fimDoMes < hoje ? fimDoMes : dias[0] > hoje ? fimDoMes : hoje, hoje), [jornada, fimDoMes, dias, hoje]);
  const doMes = useMemo(() => resumoDeDias(jornada, dias, hoje), [jornada, dias, hoje]);
  // na tabela, os dias de antes do primeiro lançamento seriam só linhas em branco no topo (o calendário os mostra)
  const daTabela = useMemo(() => {
    const todas = [...linhas.values()];
    const uteis = todas.filter((x) => x.s !== "antes");
    return uteis.some((x) => x.s !== "livre" && x.s !== "feriado") ? uteis.filter((x) => x.s !== "livre" || x.l.data >= (desdeQuando(jornada) ?? "")) : todas;
  }, [linhas, jornada]);
  const semanas = useMemo(() => semanasDoMes(data), [data]);
  const [a, m] = data.split("-").map(Number);
  const nomeDoMes = NOME_DO_MES.format(new Date(a, m - 1, 1)).replace(/^./, (c) => c.toUpperCase());
  const mesAtual = hoje.slice(0, 7) === data.slice(0, 7);

  return (
    <div data-slot="banco-de-horas" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-6">
      <div className="flex flex-wrap items-center gap-2">
        <Dica texto="Mês anterior"><Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => aoMudarData(somarDiasA(dias[0], -1))}><ChevronLeft /></Button></Dica>
        <Dica texto="Mês seguinte"><Button variant="outline" size="icon" aria-label="Mês seguinte" onClick={() => aoMudarData(somarDiasA(fimDoMes, 1))}><ChevronRight /></Button></Dica>
        <h2 data-slot="mes-do-banco" className="ml-1 text-lg titulo">{nomeDoMes}</h2>
        {!mesAtual && <Button variant="ghost" onClick={() => aoMudarData(hoje)}>Mês atual</Button>}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Segmentado aria-label="Como mostrar o mês" valor={visao} aoMudar={setVisao} opcoes={[{ valor: "calendario", rotulo: "Calendário", icone: <CalendarDays /> }, { valor: "tabela", rotulo: "Tabela", icone: <Rows3 /> }]} />
          <Button variant="outline" data-slot="marcar-ferias" onClick={aoFolga}><Palmtree /> Folga ou férias</Button>
          <Button variant="outline" data-slot="copiar-banco" onClick={async () => toast((await copiarTexto(textoDoMes(jornada, data, hoje))) ? "Mês copiado em texto." : "Não consegui copiar.", "info")}><ClipboardCopy /> Copiar o mês</Button>
          <DropdownMenu>
            <Dica texto="Mais opções do mês"><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Mais opções do mês" data-slot="menu-do-banco"><Ellipsis /></Button></DropdownMenuTrigger></Dica>
            <DropdownMenuContent align="end">
              <DropdownMenuItem data-slot="baixar-csv" onSelect={() => { salvarArquivo(new Blob([csvDoMes(jornada, data, hoje)], { type: "text/csv;charset=utf-8" }), `banco-de-horas-${data.slice(0, 7)}.csv`); toast("Planilha do mês baixada.", "info"); }}><FileSpreadsheet /> Baixar para o Excel (CSV)</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <motion.div variants={lista} initial="escondido" animate="visivel" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <NumeroDoBanco slot="banco-mes" rotulo="Saldo do mês" valor={saldoEmTexto(banco.mes.saldo)} tom={corDoSaldo(banco.mes.saldo)} icone={<Scale />}
          detalhe={banco.mes.dias ? `${duracao(banco.mes.trabalhado)} trabalhadas em ${banco.mes.dias} ${banco.mes.dias === 1 ? "dia" : "dias"}` : "nenhum dia fechado neste mês"} />
        <NumeroDoBanco slot="banco-semana" rotulo={mesAtual ? "Saldo desta semana" : "Saldo da última semana do mês"} valor={saldoEmTexto(banco.semana.saldo)} tom={corDoSaldo(banco.semana.saldo)} icone={<Hourglass />}
          detalhe={banco.semana.dias ? `${duracao(banco.semana.trabalhado)} trabalhadas em ${banco.semana.dias} ${banco.semana.dias === 1 ? "dia" : "dias"}` : "nenhum dia fechado nesta semana"} />
        <NumeroDoBanco slot="banco-total" rotulo="Saldo acumulado" valor={saldoEmTexto(banco.total.saldo)} tom={corDoSaldo(banco.total.saldo)} icone={<TrendingUp />}
          detalhe={jornada.config.saldoInicialMin ? `inclui o saldo inicial de ${saldoEmTexto(jornada.config.saldoInicialMin)}` : `${banco.total.dias} ${banco.total.dias === 1 ? "dia lançado" : "dias lançados"} até aqui`} />
        <NumeroDoBanco slot="banco-lancados" rotulo="Dias lançados no mês" valor={`${doMes.lancados} de ${doMes.lancados + doMes.paraLancar}`} tom={doMes.paraLancar ? "text-alerta" : "text-foreground"} icone={<CalendarPlus />}
          detalhe={`${doMes.paraLancar === 0 ? "nada ficou para trás" : doMes.paraLancar === 1 ? "falta lançar 1" : `faltam lançar ${doMes.paraLancar}`}, de ${doMes.uteis} dias úteis no mês`}
          acao={paraLancar.length > 0 ? <Button variant="outline" size="sm" data-slot="lancar-dias" onClick={aoLancar}><ListPlus /> Lançar</Button> : undefined} />
      </motion.div>

      {visao === "calendario" ? (
        <div data-slot="calendario-do-mes" className="rounded-xl border bg-card p-2 elevado">
          <div className="grid grid-cols-[repeat(5,minmax(0,1fr))_repeat(2,minmax(0,0.7fr))_5.5rem] gap-1">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => <span key={d} className="px-2.5 py-1 text-xs text-muted-foreground">{DIA_CURTO[d]}</span>)}
            <span className="px-2 py-1 text-right text-xs text-muted-foreground">Semana</span>
            {semanas.map((semana, i) => {
              const doMesNaSemana = semana.filter((d): d is string => !!d);
              const r = resumoDeDias(jornada, doMesNaSemana, hoje, agora);
              return [
                ...semana.map((d, k) => {
                  const x = d ? linhas.get(d) : undefined;
                  if (!d || !x) return <span key={`${i}-${k}`} aria-hidden />;
                  const { l, s, feriado } = x;
                  const v = VISUAL_DA_SITUACAO[s];
                  const pede = pedeLancamento(s);
                  const nome = s === "feriado" ? feriado : v.nome;
                  return (
                    <button
                      key={d}
                      type="button"
                      data-slot="dia-do-mes"
                      data-data={d}
                      data-situacao={s}
                      aria-label={`${DIA_CURTO[l.diaSemana]} ${diaCurto(d)}${nome ? `: ${nome}` : ""}${l.saldo != null ? `, ${l.entrada} a ${l.saida}, ${duracao(l.trabalhado)} trabalhadas, saldo ${saldoEmTexto(l.saldo)}` : ""}`}
                      onClick={() => aoAbrirDia(d)}
                      className={cn(
                        "flex h-[74px] min-w-0 flex-col justify-between rounded-lg border border-transparent px-2.5 py-2 text-left outline-none transition-colors duration-150 sem-selecao hover:border-ring/40 focus-visible:ring-[3px] focus-visible:ring-ring/40",
                        pede ? "border-dashed border-alerta/50 bg-alerta/8" : s === "lancado" || s === "andamento" ? "bg-muted/60" : s === "folga" || s === "feriado" ? "bg-muted/35" : "",
                        d === hoje && "border-solid border-primary/60",
                      )}
                    >
                      <span className="flex items-center gap-1">
                        <span className={cn("text-[13px] font-semibold tabular-nums", d === hoje ? "text-primary-texto" : (s === "livre" || s === "futuro" || s === "antes") && "font-medium text-muted-foreground")}>{Number(d.slice(8))}</span>
                        {l.obs && <span className="min-w-0 truncate text-xs text-muted-foreground">{l.obs}</span>}
                        {v.icone && s !== "lancado" && <v.icone aria-hidden className={cn("ml-auto size-3.5 shrink-0", v.cor)} />}
                      </span>
                      {l.entrada && s !== "sem-saida" ? (
                        <span className="flex flex-col gap-1">
                          <span className="truncate text-xs leading-none text-muted-foreground tabular-nums">{l.entrada} a {l.saida ?? "agora"}</span>
                          <span className="flex items-baseline justify-between gap-1 leading-none">
                            <span className="truncate text-[13px] font-semibold tabular-nums">{duracao(l.trabalhado)}</span>
                            {l.saldo != null && <span className={cn("shrink-0 text-xs font-medium tabular-nums", corDoSaldo(l.saldo))}>{saldoEmTexto(l.saldo)}</span>}
                          </span>
                        </span>
                      ) : (
                        <span className={cn("truncate text-xs", pede ? "font-medium text-alerta" : "text-muted-foreground")}>{s === "livre" ? "" : nome}</span>
                      )}
                    </button>
                  );
                }),
                <span key={`${i}-s`} data-slot="saldo-da-semana-do-mes" className="flex flex-col items-end justify-center gap-1 px-2 text-right tabular-nums">
                  {r.lancados > 0 && <><span className={cn("text-[13px] font-semibold", corDoSaldo(r.saldo))}>{saldoEmTexto(r.saldo)}</span><span className="text-xs text-muted-foreground">{duracao(r.trabalhado)}</span></>}
                </span>,
              ];
            })}
          </div>
        </div>
      ) : (
        <div>
          <Table>
            <THead>
              <Tr>
                <Th>Dia</Th><Th>Entrada</Th><Th>Saída</Th><Th>Pausa</Th><Th>Trabalhado</Th><Th>Esperado</Th><Th className="text-right">Saldo</Th><Th className="w-10" />
              </Tr>
            </THead>
            <TBody>
              {daTabela.map(({ l, s, feriado }) => (
                <Tr key={l.data} data-slot="linha-do-banco" data-data={l.data} data-estado={l.estado} data-situacao={s} className={cn(l.data === hoje && "bg-accent/40", l.estado === "folga" && "text-muted-foreground", pedeLancamento(s) && "bg-alerta/6")}>
                  <Td>
                    <button type="button" onClick={() => aoAbrirDia(l.data)} className="rounded outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40">
                      <span className="tabular-nums">{diaCurto(l.data)}</span> <span className="text-muted-foreground">{DIA_CURTO[l.diaSemana]}</span>
                    </button>
                    {l.obs && <span className="ml-2 text-xs text-muted-foreground">{l.obs}</span>}
                  </Td>
                  <Td className="tabular-nums">{l.entrada ?? ""}</Td>
                  <Td className="tabular-nums">{l.saida ?? (s === "sem-saida" ? <span className="text-alerta">falta</span> : "")}</Td>
                  <Td className="tabular-nums">{l.entrada && l.pausas > 0 ? <>{duracao(l.pausas)}{l.pausaDescontada && <Dica texto="A pausa não foi registrada: o app descontou a pausa planejada."><span className="ml-1 cursor-help text-muted-foreground">*</span></Dica>}</> : ""}</Td>
                  <Td className="tabular-nums">{l.entrada && s !== "sem-saida" ? duracao(l.trabalhado) : ""}</Td>
                  <Td className="tabular-nums text-muted-foreground">{l.esperado > 0 ? duracao(l.esperado) : ""}</Td>
                  <Td className={cn("text-right font-medium tabular-nums", corDoSaldo(l.saldo))}>
                    {l.saldo != null ? saldoEmTexto(l.saldo) : <span className={cn("text-xs font-normal", pedeLancamento(s) ? "text-alerta" : "text-muted-foreground")}>{s === "feriado" ? feriado : s === "livre" ? "Sem expediente" : VISUAL_DA_SITUACAO[s].nome}</span>}
                  </Td>
                  <Td>
                    <Dica texto="Ajustar os horários deste dia">
                      <Button variant="ghost" size="icon-sm" aria-label={`Ajustar os horários de ${diaCurto(l.data)}`} data-slot="ajustar-linha" onClick={() => aoAjustar(l.data)}><PencilLine /></Button>
                    </Dica>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Só entra no saldo o dia com entrada e saída: dia sem lançar não conta contra você. Fim de semana, folga e feriado contam como hora extra se você trabalhar.
      </p>
    </div>
  );
}
