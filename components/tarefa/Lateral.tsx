"use client";

// Coluna lateral da página da tarefa: pendências, checklist (Checklist.tsx), links e documentos (Referencias.tsx), pessoas, último panorama e um resumo em números.

import { ReactNode, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { ChevronRight, Eraser, ListChecks, Plus, Users } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { pedirAssistente } from "@/components/assistentes/evento";
import { AvatarPessoa, ChipPessoa, Painel, STATUS_VISUAL } from "@/components/comum";
import { useHoje } from "@/components/useHoje";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/popover";
import { itemLista, itemRemovivel, lista } from "@/lib/animacoes";
import { formatarMinutos, minutosEmFoco } from "@/lib/acoes";
import { aberta, dataLocal, dataRelativa, ultimaAtividade } from "@/lib/lembretes";
import { acharPessoa, pessoasDaCategoria } from "@/lib/pessoas";
import { diasEmTexto, tempoPorStatus } from "@/lib/tempo-status";
import { STATUS, Tarefa, diasAte, dataCurta, nomeStatus, passosAbertos } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { PainelChecklist } from "./Checklist";
import { DicaDePasso, NovoPasso, PassoDaTarefa } from "./Passos";
import { AvisoDeRepetidos } from "./PassosRepetidos";
import { PainelCitacoes } from "@/components/Citacoes";
import { PainelDependencias } from "./Dependencias";
import { PainelReferencias } from "./Referencias";
import { CartaoPanorama, type SecaoDoPanorama } from "./Panorama";

function Bloco({ slot, children }: { slot: string; children: ReactNode }) {
  return <motion.div variants={itemLista} data-slot={slot} className="min-w-0">{children}</motion.div>;
}

function Pendencias({ tarefa, aoIrPara }: { tarefa: Tarefa; aoIrPara: (registroId: string) => void }) {
  const { estado } = useNexo();
  const abertos = passosAbertos(tarefa);
  const soEsta = useMemo(() => [tarefa], [tarefa]);
  const [anotando, setAnotando] = useState(false);
  const travado = !!estado?.somenteLeitura;

  // Painel vazio ocupa uma linha (3.12): sem passos, só o cabeçalho com o botão de anotar um.
  if (abertos.length === 0 && !anotando) {
    return (
      <Painel
        titulo="Pendências"
        icone={<ListChecks />}
        contagem={0}
        acoes={
          <DicaDePasso>
            <Button variant="ghost" size="sm" data-slot="comecar-passos" disabled={travado} onClick={() => setAnotando(true)}><Plus /> Adicionar</Button>
          </DicaDePasso>
        }
      />
    );
  }

  return (
    <Painel titulo="Pendências" icone={<ListChecks />} contagem={abertos.length} corpoClassName="py-2.5"
      acoes={abertos.length > 1 && !travado && aberta(tarefa) && (
        <Dica texto="Limpar com o Copilot: juntar repetidos, reescrever os confusos e tirar o que não vale mais">
          <Button variant="ghost" size="icon-sm" data-slot="limpar-com-copilot" aria-label="Limpar as pendências com o Copilot"
            className="text-primary" onClick={() => pedirAssistente({ tipo: "limpar", tarefaIds: [tarefa.id] })}>
            <Eraser />
          </Button>
        </Dica>
      )}>
      {/* o mesmo passo anotado duas vezes: avisa e deixa juntar, sem perder nada (3.19) */}
      <AvisoDeRepetidos tarefas={soEsta} className="mb-2" />
      <AnimatePresence initial={false}>
        {abertos.map(({ registro, passo }) => (
          <motion.div key={passo.id} {...itemRemovivel} layout={false} className="-mx-1 overflow-hidden px-1">
            <PassoDaTarefa
              tarefaId={tarefa.id}
              registro={registro}
              passo={passo}
              aoVer={() => aoIrPara(registro.id)}
              extra={
                <Dica texto="Ver o registro na linha do tempo">
                  <button type="button" onClick={() => aoIrPara(registro.id)}
                    className="rounded-sm tabular-nums underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50">
                    desde {dataCurta(registro.data)}
                  </button>
                </Dica>
              }
            />
          </motion.div>
        ))}
      </AnimatePresence>
      {/* anotar um passo direto, sem abrir um registro (3.34) */}
      <NovoPasso tarefa={tarefa} autoFocus={anotando && abertos.length === 0} aoFechar={() => setAnotando(false)} className="mt-1" />
    </Painel>
  );
}

function Pessoas({ tarefa }: { tarefa: Tarefa }) {
  const { dados } = useNexo();
  const m = new Map<string, number>();
  for (const r of tarefa.registros) for (const p of r.participantes) m.set(p, (m.get(p) || 0) + 1);
  const pessoas = [...m.entries()].sort((a, b) => b[1] - a[1]);
  if (!pessoas.length) return null;
  const cadastro = dados?.pessoas?.items ?? [];
  return (
    <Bloco slot="pessoas-tarefa">
      <Painel titulo="Pessoas envolvidas" icone={<Users />} contagem={pessoas.length}>
        <div className="flex flex-wrap gap-1.5">
          {pessoas.map(([p, n]) => {
            const cad = acharPessoa(cadastro, p);
            const apareceu = n === 1 ? "Apareceu em 1 registro" : `Apareceu em ${n} registros`;
            const funcao = cad ? [cad.cargo, cad.area].filter(Boolean).join(" · ") : "";
            return (
              <Dica key={p} texto={funcao ? `${funcao}. ${apareceu}` : apareceu}>
                <span className="inline-flex max-w-full">
                  <ChipPessoa nome={p} extra={n} href={`/pessoas?p=${encodeURIComponent(cad?.nome ?? p)}`} />
                </span>
              </Dica>
            );
          })}
        </div>
      </Painel>
    </Bloco>
  );
}

/** Pessoas ligadas ao assunto da tarefa que ainda não participaram dela. */
function QuemAjuda({ tarefa }: { tarefa: Tarefa }) {
  const { dados } = useNexo();
  const categoriaId = tarefa.categoriaId;
  const candidatas = useMemo(() => {
    if (!dados || !categoriaId) return [];
    // Só quem foi ligado ao assunto de propósito (direto ou por time): ter participado de outra tarefa não basta.
    return pessoasDaCategoria(dados, categoriaId).filter(
      (x) => !x.entrada.tarefaIds.includes(tarefa.id) && x.motivos.some((m) => m.tipo === "direto" || m.tipo === "time"),
    );
  }, [dados, categoriaId, tarefa.id]);
  if (!categoriaId || !candidatas.length) return null;
  return (
    <Bloco slot="quem-ajuda-tarefa">
      <Painel titulo="Quem pode ajudar nesta categoria" icone={<Users />} contagem={candidatas.length} corpoClassName="py-2">
        <ul className="flex flex-col">
          {candidatas.slice(0, 4).map(({ entrada }) => {
            const ajuda = entrada.pessoa?.ajudaCom.replace(/\s+/g, " ").trim();
            return (
              <li key={entrada.chave} className="flex items-start gap-2 py-1">
                <AvatarPessoa nome={entrada.nome} tamanho="sm" className="mt-0.5" />
                <div className="min-w-0 flex-1">
                  <Link href={`/pessoas?p=${encodeURIComponent(entrada.nome)}`}
                    className="rounded-sm text-[13px] leading-snug font-medium underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50">
                    {entrada.nome}
                  </Link>
                  {ajuda && <span className="block truncate text-xs leading-snug text-muted-foreground">{ajuda}</span>}
                </div>
              </li>
            );
          })}
        </ul>
        <Link href={`/categorias/${encodeURIComponent(categoriaId)}`}
          className="mt-1 inline-flex items-center gap-0.5 rounded-sm text-xs font-medium text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50">
          ver todos <ChevronRight className="size-3.5" />
        </Link>
      </Painel>
    </Bloco>
  );
}


/**
 * Tempo em cada status (3.23): há quanto tempo a tarefa está no status de agora e, numa barra, quanto ela ficou
 * em cada um. É conta (lib/tempo-status.ts), tirada dos marcos de mudança de status; quando falta histórico, diz
 * que é estimativa em vez de mostrar como fato. Só aparece quando a tarefa já tem um dia de vida.
 */
function TempoPorStatus({ tarefa }: { tarefa: Tarefa }) {
  const hoje = useHoje();
  // o dia entra nas dependências para a conta andar com o app aberto de um dia para o outro
  const tempo = useMemo(() => tempoPorStatus(tarefa, new Date()), [tarefa, hoje]); // eslint-disable-line react-hooks/exhaustive-deps
  if (tempo.totalDeDias < 1 || !tempo.trechos.length) return null;
  const partes = STATUS.filter((s) => (tempo.porStatus[s.id] ?? 0) > 0).map((s) => ({ id: s.id, nome: s.nome, dias: tempo.porStatus[s.id]! }));
  const ehAberta = aberta(tarefa);
  return (
    <div data-slot="tempo-por-status" data-estimado={tempo.estimado || undefined} className="border-t px-3.5 py-2.5">
      <p className="text-xs leading-snug text-muted-foreground">
        {ehAberta ? (
          <>
            <span data-slot="neste-status" className="font-medium text-foreground">{nomeStatus(tarefa.status)}</span>{" "}
            {tempo.noStatusAtualHa >= 1 ? `há ${tempo.noStatusAtualHa} ${tempo.noStatusAtualHa === 1 ? "dia" : "dias"}` : "desde hoje"}
          </>
        ) : (
          "Tempo em cada status"
        )}
      </p>
      <div aria-hidden className="mt-2 flex h-1.5 gap-px overflow-hidden rounded-full bg-muted">
        {partes.map((p) => (
          <span key={p.id} className={cn("h-full min-w-1", STATUS_VISUAL[p.id].ponto)} style={{ flexGrow: p.dias, flexBasis: 0 }} />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {partes.map((p) => (
          <li key={p.id} data-slot="tempo-no-status" data-status={p.id} className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span aria-hidden className={cn("size-2 rounded-full", STATUS_VISUAL[p.id].ponto)} />
            {p.nome}: <span className="tabular-nums text-foreground">{diasEmTexto(p.dias)}</span>
          </li>
        ))}
      </ul>
      {tempo.estimado && (
        <p data-slot="tempo-estimado" className="mt-1.5 text-xs leading-snug text-muted-foreground">
          Conta estimada: falta parte do histórico de mudanças de status desta tarefa.
        </p>
      )}
    </div>
  );
}

function Resumo({ tarefa }: { tarefa: Tarefa }) {
  const criada = dataLocal(tarefa.criadaEm);
  const ehAberta = aberta(tarefa);
  const fim = !ehAberta && tarefa.concluidaEm ? dataLocal(tarefa.concluidaEm) : null;
  const dias = Math.max(0, (fim ? diasAte(fim) ?? 0 : 0) - (diasAte(criada) ?? 0));
  const reunioes = tarefa.registros.filter((r) => r.tipo === "reuniao").length;
  const ultima = ultimaAtividade(tarefa);
  const emFoco = minutosEmFoco(tarefa);
  const celula = "flex min-w-0 flex-1 flex-col gap-0.5 px-3 py-2.5 first:pl-3.5 last:pr-3.5";
  const valor = "truncate text-base leading-tight font-semibold tracking-tight tabular-nums";
  const rotulo = "text-xs leading-snug text-muted-foreground";
  return (
    <section data-slot="resumo-tarefa" className="rounded-xl border bg-card shadow-xs">
      <div className="flex divide-x">
        <div className={celula}>
          <span className={valor}>{dias}</span>
          <span className={rotulo}>{dias === 1 ? "dia" : "dias"} {ehAberta ? "em aberto" : "até fechar"}</span>
        </div>
        <div className={celula}>
          <span className={valor}>{reunioes}</span>
          <span className={rotulo}>{reunioes === 1 ? "reunião" : "reuniões"}</span>
        </div>
        <div className={celula}>
          <Dica texto={`Último registro ou passo concluído: ${dataCurta(ultima)}`}>
            <span className={valor}>{dataRelativa(ultima)}</span>
          </Dica>
          <span className={rotulo}>última atividade</span>
        </div>
        {emFoco > 0 && (
          <div className={celula} data-slot="tempo-em-foco">
            <span className={valor}>{formatarMinutos(emFoco)}</span>
            <span className={rotulo}>em sessões de foco</span>
          </div>
        )}
      </div>
      <TempoPorStatus tarefa={tarefa} />
      {/* saiu da faixa de propriedades (3.7) para ela caber numa linha */}
      <p data-slot="prop-criada" className="border-t px-3.5 py-2 text-xs text-muted-foreground tabular-nums">
        Criada em {dataCurta(criada)}
        {fim && ` · ${tarefa.status === "cancelada" ? "cancelada" : "concluída"} em ${dataCurta(fim)}`}
      </p>
    </section>
  );
}

export function Lateral({
  tarefa, aoIrPara, aoGerarPanorama, aoAbrirPanorama, className,
}: {
  tarefa: Tarefa;
  /** Leva a linha do tempo até o registro e o destaca. */
  aoIrPara: (registroId: string) => void;
  aoGerarPanorama: () => void;
  /** Abre o panorama inteiro, na parte pedida (3.26). */
  aoAbrirPanorama: (secao?: SecaoDoPanorama) => void;
  className?: string;
}) {
  return (
    <motion.div data-slot="lateral" variants={lista} initial="escondido" animate="visivel" className={className}>
      {/* o panorama é o resumo da tarefa: vem primeiro (3.26; até a 3.25 ficava no fim, recolhido) */}
      <Bloco slot="panorama"><CartaoPanorama tarefa={tarefa} aoAbrir={aoAbrirPanorama} aoGerar={aoGerarPanorama} /></Bloco>
      <Bloco slot="pendencias-tarefa"><Pendencias tarefa={tarefa} aoIrPara={aoIrPara} /></Bloco>
      <Bloco slot="checklist-tarefa"><PainelChecklist tarefa={tarefa} /></Bloco>
      <Bloco slot="dependencias"><PainelDependencias tarefa={tarefa} /></Bloco>
      <Bloco slot="links-tarefa"><PainelReferencias tarefa={tarefa} /></Bloco>
      <Pessoas tarefa={tarefa} />
      <QuemAjuda tarefa={tarefa} />
      <Bloco slot="citacoes"><PainelCitacoes tipo="tarefa" alvo={tarefa.id} /></Bloco>
      <Bloco slot="resumo"><Resumo tarefa={tarefa} /></Bloco>
    </motion.div>
  );
}
