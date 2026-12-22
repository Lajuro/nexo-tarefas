"use client";

// Lançar vários dias de uma vez (4.1): uma linha por dia que ficou para trás, com entrada, pausa e saída, e o saldo
// de cada um ao vivo. "Preencher com o horário de sempre" completa só o que está vazio. Nada é gravado antes do botão,
// a gravação é uma só e tem desfazer. Linha sem saída não é erro: o dia continua na lista para depois.
// E marcar folga num período (férias, recesso, feriado da cidade).

import { useMemo, useState } from "react";
import { CalendarCheck, Palmtree, WandSparkles } from "lucide-react";
import { useConfirmar, useFecharComCuidado } from "@/components/Raiz";
import { useNexo } from "@/components/Provider";
import { Campo, Modal } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { SeletorData } from "@/components/ui/data";
import { Input } from "@/components/ui/input";
import { Dica } from "@/components/ui/popover";
import { DIA_CURTO, diaDaSemana, diaDe, duracao, saldoEmTexto } from "@/lib/jornada";
import { type DiaParaLancar, comFolga, comLancamento, contaDoLancamento, diasParaFolga, erroDoLancamento, horarioHabitual } from "@/lib/lancamentos";
import { cn } from "@/lib/utils";
import { CampoDuracao, CampoHora, useJornada } from "./pecas";
import { corDoSaldo, diaCurto } from "./situacao";

/** Uma tela de lançamento com mais linhas que isto vira planilha: as mais antigas ficam para a próxima leva. */
const POR_VEZ = 40;

interface LinhaDoLancamento { entrada: string; saida: string; pausaMin: number; folga: boolean }

export function LancarDias({ dias, hoje, fechar }: { dias: DiaParaLancar[]; hoje: string; fechar: () => void }) {
  const { toast } = useNexo();
  const confirmar = useConfirmar();
  const { jornada, salvarDias, salvarConfig } = useJornada();
  const habitual = useMemo(() => horarioHabitual(jornada, hoje), [jornada, hoje]);
  // a lista é a do momento em que a janela abriu: um dia que outra aba lançar não some debaixo do cursor
  const [lista] = useState(() => dias.slice(-POR_VEZ));
  const [linhas, setLinhas] = useState<Record<string, LinhaDoLancamento>>(() =>
    Object.fromEntries(lista.map(({ data }) => {
      const d = diaDe(jornada, data);
      return [data, { entrada: d.ponto.entrada ?? "", saida: "", pausaMin: d.pausaMin ?? habitual.pausaMin, folga: false }];
    })));
  const [sujo, setSujo] = useState(false);
  const fecharComCuidado = useFecharComCuidado(sujo, fechar);
  const mudar = (data: string, parte: Partial<LinhaDoLancamento>) => {
    setSujo(true);
    setLinhas((l) => ({ ...l, [data]: { ...l[data], ...parte } }));
  };

  const prontas = lista.filter(({ data }) => linhas[data].folga || !erroDoLancamento(linhas[data]));
  const comErro = lista.filter(({ data }) => { const l = linhas[data]; return !l.folga && !!l.entrada && !!l.saida && !!erroDoLancamento(l); });
  const vazias = lista.filter(({ data }) => { const l = linhas[data]; return !l.folga && (!l.entrada || !l.saida); }).length;
  const saldo = prontas.reduce((n, { data }) => n + (linhas[data].folga ? 0 : contaDoLancamento(jornada.config, diaDe(jornada, data), linhas[data])?.saldo ?? 0), 0);

  const preencher = () => {
    setSujo(true);
    setLinhas((l) => Object.fromEntries(Object.entries(l).map(([d, x]) => [d, x.folga ? x : { ...x, entrada: x.entrada || habitual.entrada, saida: x.saida || habitual.saida }])));
  };
  const lancar = async () => {
    if (comErro.length) return toast("Há um dia com horário que não fecha. Corrija ou apague a saída dele.", "erro");
    const datas = prontas.map((d) => d.data);
    const ok = await salvarDias(datas, (d, c) => (linhas[d.data].folga ? comFolga(d, true) : comLancamento(d, c, linhas[d.data])), datas.length === 1 ? "1 dia lançado." : `${datas.length} dias lançados.`);
    if (ok) fechar();
  };
  const contarDeHoje = async () => {
    if (!(await confirmar({ titulo: "Contar só a partir de hoje?", descricao: "Os dias que ficaram para trás saem desta lista e o app não cobra mais. Nada é apagado, e dá para lançar qualquer um deles depois, abrindo o dia. Para mudar essa data: Rotina, botão Jornada.", confirmar: "Contar a partir de hoje" }))) return;
    if (await salvarConfig((c) => ({ ...c, lancarDesde: hoje }))) {
      toast("O app avisa dos dias sem lançar a partir de hoje.");
      fechar();
    }
  };

  return (
    <Modal
      aberto
      className="max-w-[760px]"
      fechar={fecharComCuidado}
      titulo="Lançar os dias que faltam"
      descricao="Preencha os que souber. O que ficar sem saída continua na lista para depois."
      rodape={
        <>
          <Dica texto="Para quem não quer recuperar o que ficou para trás">
            <Button variant="ghost" className="mr-auto" data-slot="contar-de-hoje" onClick={contarDeHoje}><CalendarCheck /> Contar só a partir de hoje</Button>
          </Dica>
          <Button variant="ghost" onClick={fecharComCuidado}>Cancelar</Button>
          <Button data-slot="lancar-tudo" disabled={!prontas.length} onClick={lancar}>{prontas.length === 0 ? "Lançar" : prontas.length === 1 ? "Lançar 1 dia" : `Lançar ${prontas.length} dias`}</Button>
        </>
      }
    >
      <div data-slot="lancar-dias-janela" className="@container flex flex-col gap-3" onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && prontas.length) { e.preventDefault(); (e.target as HTMLElement).blur(); void lancar(); } }}>
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-3 py-2">
          <p className="min-w-0 flex-1 text-[13px]">
            <span className="text-muted-foreground">{habitual.doHistorico ? "Você costuma fazer" : "Pela sua jornada,"}</span> <span className="font-medium tabular-nums">{habitual.entrada} a {habitual.saida}</span> <span className="text-muted-foreground tabular-nums">com {duracao(habitual.pausaMin)} de pausa</span>
          </p>
          <Button variant="outline" size="sm" data-slot="preencher-habitual" disabled={!vazias} onClick={preencher}><WandSparkles /> Preencher os vazios</Button>
        </div>
        {dias.length > lista.length && <p className="text-xs text-muted-foreground">Aqui estão os {POR_VEZ} mais recentes. Os outros {dias.length - lista.length} aparecem depois de lançar estes.</p>}
        <div role="table" aria-label="Dias para lançar" className="flex flex-col">
          <div role="row" className="grid grid-cols-[5.5rem_4.8rem_4.8rem_9rem_minmax(5rem,1fr)_5.2rem] items-center gap-3 px-1 pb-1.5 text-xs text-muted-foreground">
            <span role="columnheader">Dia</span><span role="columnheader">Entrada</span><span role="columnheader">Saída</span><span role="columnheader">Pausa</span><span role="columnheader" className="text-right">Saldo</span><span role="columnheader" className="sr-only">Folga</span>
          </div>
          {lista.map(({ data, situacao }, i) => {
            const l = linhas[data];
            const dia = diaDe(jornada, data);
            const conta = l.folga ? null : contaDoLancamento(jornada.config, dia, l);
            const erro = l.entrada && l.saida ? erroDoLancamento(l) : "";
            const nome = `${DIA_CURTO[diaDaSemana(data)]} ${diaCurto(data)}`;
            const temPausas = dia.ponto.pausas.some((q) => q.fim);
            return (
              <div key={data} role="row" data-slot="linha-do-lancamento" data-data={data} data-pronta={(l.folga || !!conta) || undefined} className="grid grid-cols-[5.5rem_4.8rem_4.8rem_9rem_minmax(5rem,1fr)_5.2rem] items-center gap-3 border-t px-1 py-1.5">
                <span role="cell" className={cn("text-[13px] tabular-nums", l.folga && "text-muted-foreground")}><span className="text-muted-foreground">{DIA_CURTO[diaDaSemana(data)]}</span> <span className="font-medium">{diaCurto(data)}</span></span>
                <span role="cell"><CampoHora aria-label={`Entrada de ${nome}`} valor={l.folga ? "" : l.entrada} disabled={l.folga} autoFocus={i === 0 && !l.entrada} aoMudar={(h) => mudar(data, { entrada: h })} placeholder={l.folga ? "" : "--:--"} /></span>
                <span role="cell"><CampoHora aria-label={`Saída de ${nome}`} valor={l.folga ? "" : l.saida} disabled={l.folga} autoFocus={i === 0 && !!l.entrada} aoMudar={(h) => mudar(data, { saida: h })} placeholder={l.folga ? "" : "--:--"} aria-invalid={!!erro} /></span>
                <span role="cell">{temPausas ? <span className="text-xs text-muted-foreground">já registrada</span> : <CampoDuracao aria-label={`Pausa de ${nome}`} valor={l.folga ? null : l.pausaMin} disabled={l.folga} aoMudar={(n) => mudar(data, { pausaMin: n })} />}</span>
                <span role="cell" className="text-right text-[13px] tabular-nums">
                  {l.folga ? <span className="text-muted-foreground">folga</span>
                    : erro ? <span className="text-xs text-destructive">{erro}</span>
                    : conta ? <><span className="mr-2 text-xs text-muted-foreground">{duracao(conta.trabalhado)}</span><span className={cn("font-semibold", corDoSaldo(conta.saldo))}>{saldoEmTexto(conta.saldo ?? 0)}</span></>
                    : situacao === "sem-saida" && !l.saida ? <span className="text-xs text-alerta">falta a saída</span> : null}
                </span>
                <span role="cell">
                  {situacao === "faltando" ? (
                    <Button variant={l.folga ? "secondary" : "ghost"} size="sm" aria-pressed={l.folga} aria-label={`${nome} foi folga`} onClick={() => mudar(data, { folga: !l.folga })}><Palmtree /> Folga</Button>
                  ) : null}
                </span>
              </div>
            );
          })}
        </div>
        <p data-slot="resumo-do-lancamento" aria-live="polite" className="border-t pt-2.5 text-[13px] text-muted-foreground tabular-nums">
          {prontas.length === 0 ? "Nenhum dia pronto ainda." : <>{prontas.length === 1 ? "1 dia pronto" : `${prontas.length} dias prontos`}, com saldo de <span className={cn("font-semibold", corDoSaldo(saldo))}>{saldoEmTexto(saldo)}</span>{vazias > 0 && `. ${vazias === 1 ? "1 fica" : `${vazias} ficam`} para depois`}.</>}
        </p>
      </div>
    </Modal>
  );
}

// =====================================================================
// Folga ou férias num período
// =====================================================================

export function FolgaPorPeriodo({ inicial, fechar }: { inicial: string; fechar: () => void }) {
  const { jornada, salvarDias } = useJornada();
  const [de, setDe] = useState(inicial);
  const [ate, setAte] = useState(inicial);
  const [obs, setObs] = useState("");
  const datas = useMemo(() => diasParaFolga(jornada, de, ate), [jornada, de, ate]);
  const invertido = !!de && !!ate && ate < de;
  const marcar = async () => {
    const texto = `${datas.length === 1 ? "1 dia marcado" : `${datas.length} dias marcados`} como folga.`;
    if (await salvarDias(datas, (d) => comFolga(d, true, d.obs || obs), texto)) fechar();
  };
  return (
    <Modal
      aberto
      fechar={fechar}
      titulo="Folga ou férias"
      descricao="Marca os dias de trabalho do período. Fim de semana, feriado e dia com entrada ficam como estão."
      rodape={
        <>
          <Button variant="ghost" onClick={fechar}>Cancelar</Button>
          <Button data-slot="marcar-periodo" disabled={!datas.length} onClick={marcar}><Palmtree /> {datas.length === 0 ? "Marcar" : datas.length === 1 ? "Marcar 1 dia" : `Marcar ${datas.length} dias`}</Button>
        </>
      }
    >
      <div data-slot="folga-por-periodo" className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Do dia"><SeletorData aria-label="Do dia" valor={de} limpavel={false} aoMudar={(d) => { if (!d) return; setDe(d); if (ate < d) setAte(d); }} /></Campo>
          <Campo rotulo="Até o dia"><SeletorData aria-label="Até o dia" valor={ate} limpavel={false} aoMudar={(d) => d && setAte(d)} /></Campo>
        </div>
        <Campo rotulo="Observação"><Input aria-label="Observação da folga" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: férias, recesso, feriado da cidade" maxLength={300} /></Campo>
        <p aria-live="polite" className={cn("text-[13px]", invertido ? "text-destructive" : "text-muted-foreground")}>
          {invertido ? "O fim é antes do começo." : datas.length === 0 ? "Nenhum dia de trabalho livre nesse período." : `${datas.map(diaCurto).slice(0, 12).join(", ")}${datas.length > 12 ? ` e mais ${datas.length - 12}` : ""}`}
        </p>
      </div>
    </Modal>
  );
}
