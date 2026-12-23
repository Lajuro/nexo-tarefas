"use client";

// "Fechar o dia": o par do Começar o dia e, desde a 4.5, a única porta para fechar, com ou sem o Copilot. Uma tela só:
//   - o jeito: "Eu fecho" (tudo o que está abaixo) ou "Com o Copilot" (contar o que faltou escrever; segue no
//     Assistente, que atualiza as tarefas, separa o que fica e escreve a daily);
//   0. Planejado e feito (4.2): os blocos do dia, com o que falta responder resolvido ali. Vale nos dois jeitos.
//   1. O que saiu hoje (do Diário, só leitura).
//   2. O que ficou do foco: levar para o próximo dia de trabalho ou soltar. Meus passos vencidos, marcáveis ali.
//   3. A daily pronta para copiar (texto fixo, sem IA) e, se o ponto ainda está aberto, bater a saída.
// Fechar por aqui guarda o mesmo fechamento que o Copilot guardaria, sem os textos dele (fechamentoAMao): o Assistente
// mostra o dia fechado e a manhã seguinte sabe o que foi deixado.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowRight, CalendarCheck2, CircleCheckBig, CircleMinus, CircleSlash, ClipboardCopy, LogOut, Moon, OctagonAlert, Target, CalendarClock } from "lucide-react";
import { useMarcarDia } from "@/components/assistente/useHabito";
import { pedirMomentoDoDia, useFechamentoDoDia } from "@/components/assistente/plano";
import { BarraDaCarga, useCargaDoDia } from "@/components/carga/CargaDoDia";
import { useNexo } from "@/components/Provider";
import { CatTag, ItemPasso, PrioBadge, copiarTexto } from "@/components/comum";
import { LinkParaODestino, ListaComoFoi } from "@/components/jornada/ComoFoi";
import { minutoDeAgora, useMinuto, usePonto, useJornada } from "@/components/jornada/pecas";
import { ComoFuncionaComOCopilot, EscolherJeito } from "./Jeito";
import { type ComoAbrir, abrirFecharDia } from "./abrir";
import { useHoje } from "@/components/useHoje";
import { Button } from "@/components/ui/button";
import { CampoSwitch } from "@/components/ui/controles";
import { somarDias } from "@/components/ui/data";
import { BarraEmPartes } from "@/components/ui/graficos";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { comFocoEm, comPassoAlternado } from "@/lib/acoes";
import { fechamentoAMao } from "@/lib/fechar-dia";
import { dailyDoFechamento, linhasDoQueFoiFeito, montarFechamento } from "@/lib/fechamento";
import { tituloDoDia } from "@/lib/diario";
import { type PlanejadoEFeito, planejadoEFeito } from "@/lib/desfecho";
import { type Jornada, blocosDoDia, contarPonto, diaDe, duracao } from "@/lib/jornada";
import { type Jeito, ROTINA_PADRAO, lerPref, usePref, useRotina } from "@/lib/preferencias";
import { STATUS_ABERTOS, type Tarefa } from "@/lib/tipos";
import { cn } from "@/lib/utils";

const JEITOS: Record<Jeito, { nome: string; explica: string }> = {
  eu: { nome: "Eu fecho", explica: "Veja o que saiu e o que fica. Leva um minuto." },
  copilot: { nome: "Com o Copilot", explica: "Conte o que faltou e ele fecha o dia." },
};

/** "Encerrar o dia" da rotina: bate a saída e, se for hoje e a preferência deixar, abre o fechamento. */
export function useEncerrarDia(data: string) {
  const ponto = usePonto(data);
  const hoje = useHoje();
  return async () => {
    const ok = await ponto.sair();
    if (ok && data === hoje && normalizarPrefFechamento(lerPref("fechamento", FECHAMENTO_PADRAO)).abrirAoSair) abrirFecharDia();
  };
}

export interface PrefFechamento { abrirAoSair: boolean }
export const FECHAMENTO_PADRAO: PrefFechamento = { abrirAoSair: true };
export const normalizarPrefFechamento = (x: unknown): PrefFechamento =>
  ({ abrirAoSair: !(x && typeof x === "object" && (x as PrefFechamento).abrirAoSair === false) });

function Bloco({ titulo, icone, contagem, children, className }: { titulo: string; icone: React.ReactNode; contagem?: number; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-2", className)}>
      <h3 className="flex items-center gap-2 text-[13px] font-semibold tracking-tight sem-selecao [&_svg]:size-4 [&_svg]:text-muted-foreground">
        {icone} {titulo}
        {contagem ? <span className="text-xs font-normal text-muted-foreground tabular-nums">{contagem}</span> : null}
      </h3>
      {children}
    </section>
  );
}

export function FecharDia({ aberto, como, fechar }: { aberto: boolean; como?: ComoAbrir; fechar: () => void }) {
  return (
    <Dialog open={aberto} onOpenChange={(a) => !a && fechar()}>
      <DialogContent data-ritual="fechar-dia" className="max-h-[44rem] max-w-2xl"
        onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).querySelector<HTMLElement>("[data-foco-inicial]")?.focus(); }}>
        {aberto && <Conteudo como={como} fechar={fechar} />}
      </DialogContent>
    </Dialog>
  );
}

/** "5 de 7 blocos, 4h30 de 6h", a barra com um traço por bloco, os que faltam responder e os que não deram. */
function PlanejadoEFeitoDoDia({ data, jornada, plano: p, aoIr }: { data: string; jornada: Jornada; plano: PlanejadoEFeito; aoIr: () => void }) {
  const [verPorVir, setVerPorVir] = useState(false);
  const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
  return (
    <div data-slot="planejado-e-feito" className="flex flex-col gap-2.5">
      <div>
        <p className="mb-1.5 flex items-baseline gap-1.5 text-[13px]">
          <span data-slot="planejado-feitos" className="font-semibold tabular-nums">{p.feitos.length} de {plural(p.total, "bloco cumprido", "blocos cumpridos")}</span>
          <span className="text-muted-foreground tabular-nums">· {duracao(p.minutosFeitos)} de {duracao(p.minutos)}</span>
        </p>
        <BarraEmPartes emUnidades rotulo="Blocos do dia" partes={[
          { chave: "feitos", valor: p.feitos.length, rotulo: plural(p.feitos.length, "cumprido", "cumpridos"), classe: "bg-sucesso" },
          { chave: "sem-resposta", valor: p.semResposta.length, rotulo: `${p.semResposta.length} sem resposta`, classe: "bg-alerta" },
          { chave: "nao-deu", valor: p.naoDeu.length, rotulo: `${p.naoDeu.length} que não ${p.naoDeu.length === 1 ? "deu" : "deram"}`, classe: "bg-foreground/35" },
          { chave: "por-vir", valor: p.porVir.length, rotulo: `${p.porVir.length} por vir`, classe: "bg-foreground/12" },
        ]} />
      </div>
      {p.semResposta.length > 0 && <ListaComoFoi data={data} blocos={p.semResposta} />}
      {p.porVir.length > 0 && (
        verPorVir ? <ListaComoFoi data={data} blocos={p.porVir} /> : (
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            {plural(p.porVir.length, "bloco ainda não terminou", "blocos ainda não terminaram")}.
            <Button variant="link" size="sm" className="h-6 px-0 text-xs" data-slot="resolver-por-vir" onClick={() => setVerPorVir(true)}>Resolver agora</Button>
          </p>
        )
      )}
      {p.naoDeu.length > 0 && (
        <ul data-slot="fechamento-nao-deu" className="flex flex-col gap-1 text-[13px]">
          {p.naoDeu.map((b) => (
            <li key={b.id} className="flex min-w-0 items-center gap-2">
              <CircleSlash aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 truncate"><span className="text-muted-foreground">Não deu:</span> {b.titulo || "Bloco"}</span>
              <LinkParaODestino jornada={jornada} bloco={b} aoIr={aoIr} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Conteudo({ como, fechar }: { como?: ComoAbrir; fechar: () => void }) {
  const { dados, atualizarTarefa, toast } = useNexo();
  const router = useRouter();
  const hoje = useHoje();
  const { jornada } = useJornada();
  const ponto = usePonto(hoje);
  const marcarDia = useMarcarDia();
  const { fechamento, guardar: guardarFechamento } = useFechamentoDoDia();
  const { rotina, setRotina } = useRotina();
  const [jeito, setJeito] = useState<Jeito>(como?.jeito ?? rotina.fecharCom);
  const lembrarJeito = (j: Jeito) => setRotina((r) => ({ ...ROTINA_PADRAO, ...r, fecharCom: j }));
  const [pref, setPref] = usePref<PrefFechamento>("fechamento", FECHAMENTO_PADRAO);
  const prefOk = normalizarPrefFechamento(pref);
  const tarefas = useMemo(() => dados?.tarefas ?? [], [dados?.tarefas]);
  const categorias = dados?.categorias.items ?? [];
  const f = useMemo(() => montarFechamento({ tarefas }, hoje, jornada.config.diasDeTrabalho, jornada.config.feriados !== false), [tarefas, hoje, jornada.config]);
  // Os focos que estavam abertos ao abrir a janela continuam na lista depois de levados ou soltos (com a escolha marcada).
  const [focosDaAbertura] = useState(() => f.focosAbertos.map((t) => t.id));
  const conta = contarPonto(jornada.config, diaDe(jornada, hoje), hoje, minutoDeAgora());
  // o plano do dia ao lado do que aconteceu (4.2): o bloco sem resposta se resolve aqui, antes de fechar
  const agora = useMinuto();
  const plano = useMemo(() => planejadoEFeito(jornada.dias.get(hoje)?.folga ? [] : blocosDoDia(jornada, hoje).blocos, agora), [jornada, hoje, agora]);
  const pontoAberto = conta.estado === "aberto";

  const focos = focosDaAbertura.map((id) => tarefas.find((t) => t.id === id)).filter((t): t is Tarefa => !!t);
  const levados = focos.filter((t) => t.focoEm === f.proximo);
  const cargaDeAmanha = useCargaDoDia(f.proximo);
  const daily = dailyDoFechamento(f, levados);
  const feitos = linhasDoQueFoiFeito(f.feitos);
  const proximoNome = tituloDoDia(f.proximo).split(",")[0];
  const nomeDoProximo = f.proximo === somarDias(hoje, 1) ? "amanhã" : `n${/^(sábado|domingo)/i.test(proximoNome) ? "o" : "a"} ${proximoNome}`;

  const levar = (t: Tarefa, data: string | null) => atualizarTarefa(t.id, (x) => comFocoEm(x, data));
  const levarTodos = async () => {
    for (const t of focos) if (t.focoEm !== f.proximo) await levar(t, f.proximo);
    toast(`Focos levados para ${proximoNome}.`, "info");
  };

  const copiarDaily = async () => {
    if (await copiarTexto(daily)) toast("Daily copiada.");
    else toast("Não consegui copiar automaticamente.", "erro");
  };

  const encerrar = async () => {
    if (pontoAberto) await ponto.sair();
    // fechar o dia sem o Copilot também conta para o hábito (3.38)
    marcarDia("fechou");
    lembrarJeito("eu");
    // tudo o que está no foco do próximo dia de trabalho, não só o que foi levado agora
    const vao = tarefas.filter((t) => STATUS_ABERTOS.includes(t.status) && t.focoEm === f.proximo).sort((a, b) => b.prioridade - a.prioridade);
    guardarFechamento(fechamentoAMao(fechamento, vao, hoje, f.proximo));
    toast(vao.length ? `Dia fechado. ${vao.length === 1 ? "1 tarefa espera" : `${vao.length} tarefas esperam`} você ${nomeDoProximo}.` : "Dia fechado. Bom descanso!");
    fechar();
  };
  // o fechamento com o Copilot mora no Assistente: o pedido espera a tela abrir
  const comOCopilot = () => {
    lembrarJeito("copilot");
    pedirMomentoDoDia({ momento: "fim" });
    router.push("/assistente");
    fechar();
  };

  return (
    <>
      <header className="shrink-0 border-b px-5 pt-4 pb-3.5">
        <div className="flex items-center gap-3 pr-10">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/12 text-primary dark:bg-primary/20 dark:text-foreground">
            <Moon className="size-[18px]" />
          </span>
          <div className="min-w-0">
            <DialogTitle>Fechar o dia</DialogTitle>
            <DialogDescription className="mt-0.5 truncate">
              {tituloDoDia(hoje).replace(/^./, (c) => c.toUpperCase())} · o próximo dia de trabalho é {proximoNome}
            </DialogDescription>
          </div>
        </div>
      </header>

      <DialogBody className="flex flex-col gap-5">
        <EscolherJeito valor={jeito} aoMudar={setJeito} rotulo="Como fechar o dia" textos={JEITOS} />
        {plano.total > 0 && (
          <Bloco titulo="Planejado e feito" icone={<CalendarCheck2 />}>
            <PlanejadoEFeitoDoDia data={hoje} jornada={jornada} plano={plano} aoIr={fechar} />
          </Bloco>
        )}

        {jeito === "copilot" ? (
          <ComoFuncionaComOCopilot passos={[
            { titulo: "Você conta", texto: "O que andou e não ficou escrito, em uma frase por tarefa." },
            { titulo: "Leva e traz", texto: "Copia o prompt para o Copilot e cola a resposta de volta." },
            { titulo: "Confere", texto: `As atualizações, o que fica para ${proximoNome} e a daily. Nada vale antes de você aprovar.` },
          ]} />
        ) : (
          <>
          <Bloco titulo="O que saiu hoje" icone={<CircleCheckBig />} contagem={f.feitos.length}>
            {feitos.length ? (
              <ul data-slot="fechamento-feitos" className="flex flex-col gap-1 text-[13px] leading-snug">
                {feitos.map((l, i) => <li key={i} className="texto-pre">{l.replace(/^- /, "")}</li>)}
              </ul>
            ) : (
              <p className="text-[13px] text-muted-foreground">Nada registrado hoje. Se algo andou, vale anotar agora: amanhã a memória já falha.</p>
            )}
          </Bloco>

          {focos.length > 0 && (
            <Bloco titulo="Ficou do foco" icone={<Target />} contagem={focos.length}>
              <div className="flex flex-col gap-1.5">
                {focos.map((t) => {
                  const levado = t.focoEm === f.proximo;
                  const solto = !t.focoEm || (t.focoEm !== hoje && !levado);
                  return (
                    <div key={t.id} data-slot="foco-do-fechamento" className="flex items-center gap-2.5 rounded-lg border bg-card py-1.5 pr-1.5 pl-2.5 elevado">
                      <PrioBadge p={t.prioridade} />
                      <Link href={`/tarefas/${t.id}`} onClick={fechar} className="min-w-0 flex-1 truncate text-[13px] font-medium hover:underline">{t.titulo}</Link>
                      <CatTag cat={categorias.find((c) => c.id === t.categoriaId)} className="hidden sm:inline-flex" />
                      <Button size="sm" variant={levado ? "secondary" : "outline"} data-slot="levar-foco" onClick={() => levar(t, levado ? hoje : f.proximo)}>
                        <ArrowRight /> {levado ? `Vai para ${proximoNome}` : `Levar para ${proximoNome}`}
                      </Button>
                      <Button size="sm" variant="ghost" aria-label="Soltar do foco" disabled={solto} onClick={() => levar(t, null)}><CircleMinus /></Button>
                    </div>
                  );
                })}
                {focos.length > 1 && levados.length < focos.length && (
                  <Button variant="ghost" size="sm" className="self-start" onClick={levarTodos}><ArrowRight /> Levar todos para {proximoNome}</Button>
                )}
                {/* o que se leva também tem de caber lá (4.3): melhor saber hoje do que amanhã às 9h */}
                {levados.length > 0 && <BarraDaCarga carga={cargaDeAmanha} nomeDoDia={proximoNome} reservar={false} className="mt-1" />}
              </div>
            </Bloco>
          )}

          {f.passosAtrasados.length > 0 && (
            <Bloco titulo="Seus passos vencidos" icone={<CalendarClock />} contagem={f.passosAtrasados.length}>
              <div className="flex flex-col">
                {f.passosAtrasados.slice(0, 8).map((x) => (
                  <ItemPasso key={x.passo.id} texto={x.passo.texto} feito={x.passo.feito}
                    meta={<>{x.tarefa.titulo}</>}
                    aoAlternar={(feito) => atualizarTarefa(x.tarefa.id, (t) => comPassoAlternado(t, x.registro.id, x.passo.id, feito))} />
                ))}
                {f.passosAtrasados.length > 8 && (
                  <Link href="/pendencias" onClick={fechar} className="mt-1 text-xs text-muted-foreground hover:underline">e mais {f.passosAtrasados.length - 8} em Pendências</Link>
                )}
              </div>
            </Bloco>
          )}

          {f.impedimentos.length > 0 && (
            <Bloco titulo="Impedimentos" icone={<OctagonAlert />} contagem={f.impedimentos.length}>
              <ul className="flex flex-col gap-1 text-[13px] leading-snug">
                {f.impedimentos.slice(0, 8).map((i) => (
                  <li key={i.tarefa.id}><span className="font-medium">{i.tarefa.titulo}</span><span className="text-muted-foreground">: {i.texto}</span></li>
                ))}
              </ul>
            </Bloco>
          )}

          <Bloco titulo="Daily" icone={<ClipboardCopy />}>
            <pre data-slot="texto-daily" tabIndex={0}
              className="max-h-56 overflow-auto rounded-lg border bg-muted/40 p-3 font-sans text-[12.5px] leading-relaxed whitespace-pre-wrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/25">
              {daily}
            </pre>
            <p className="text-xs text-muted-foreground">Montada só com o que está registrado. Amanhã cedo dá para copiar de novo pela tela Hoje.</p>
          </Bloco>
          </>
        )}
      </DialogBody>

      <DialogFooter className="justify-between gap-4">
        <CampoSwitch marcado={prefOk.abrirAoSair} aoMudar={(v) => setPref({ abrirAoSair: v })}
          className="min-w-0 [&_label]:truncate [&_label]:text-xs">
          Abrir ao encerrar o dia
        </CampoSwitch>
        <div className="flex shrink-0 items-center gap-2">
          {jeito === "copilot" ? (
            <>
              {pontoAberto && <Button variant="outline" data-slot="bater-a-saida" onClick={() => void ponto.sair()}><LogOut /> Bater a saída</Button>}
              <Button data-acao="fechar-com-o-copilot" onClick={comOCopilot}>Continuar no Assistente <ArrowRight /></Button>
            </>
          ) : (
            <>
              <Button variant="outline" data-slot="copiar-daily" onClick={copiarDaily}><ClipboardCopy /> Copiar daily</Button>
              <Button data-foco-inicial data-slot="fechar-o-dia" onClick={encerrar}>
                {pontoAberto ? <><LogOut /> Bater a saída e fechar</> : "Fechar o dia"}
              </Button>
            </>
          )}
        </div>
      </DialogFooter>
    </>
  );
}
