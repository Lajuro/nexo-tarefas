"use client";

// Levar uma resposta do Copilot para a linha do tempo de uma tarefa (3.33). A prévia já vem com o que o Copilot
// sugeriu (título, resumo, decisões, próximos passos, impedimentos) e tudo se confere antes de guardar: cada item
// tem a sua caixa, e um passo que já está em aberto na tarefa vem desmarcado. O registro guarda a pergunta, a
// resposta com as fontes ligadas e o caminho de volta para a conversa (conversaId).

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CircleSlash, Flag, ListChecks, Sparkles } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { useFecharComCuidado } from "@/components/Raiz";
import { Campo, IconeStatus, IconeTipo, Modal } from "@/components/comum";
import { tarefasParaEscolher } from "@/components/links/SeletorDeTarefas";
import { useCriarTarefa } from "@/components/tarefas/criar";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/command";
import { CampoSwitch, Checkbox, Segmentado } from "@/components/ui/controles";
import { SeletorData } from "@/components/ui/data";
import { Kbd } from "@/components/ui/diversos";
import { Input, Textarea } from "@/components/ui/input";
import { comRegistroRecebido } from "@/lib/acoes";
import { type EscolhasDoRegistro, type TipoDoRegistroDaConversa, comLevado, escolhasIniciais, registroDaResposta, tarefaSugeridaParaLevar } from "@/lib/conversa";
import type { FonteCitada } from "@/lib/perguntar";
import { separarPassosNovos } from "@/lib/passos";
import { type Conversa, type MensagemDaConversa, STATUS_ABERTOS, type Tarefa } from "@/lib/tipos";
import { cn } from "@/lib/utils";

const TIPOS: { valor: TipoDoRegistroDaConversa; rotulo: string; icone: React.ReactNode }[] = [
  { valor: "nota", rotulo: "Nota", icone: <IconeTipo tipo="nota" /> },
  { valor: "decisao", rotulo: "Decisão", icone: <IconeTipo tipo="decisao" /> },
  { valor: "atividade", rotulo: "Atividade", icone: <IconeTipo tipo="atividade" /> },
];

interface Item { texto: string; marcado: boolean }
interface ItemPasso extends Item { responsavel: string; prazo: string | null }

export function LevarParaTarefa({ aberto, fechar, conversa, resposta, pergunta, citaveis }: {
  aberto: boolean; fechar: () => void; conversa: Conversa; resposta: MensagemDaConversa; pergunta: MensagemDaConversa | null; citaveis: FonteCitada[];
}) {
  const { dados, atualizarTarefa, salvarConversas, toast } = useNexo();
  const criarTarefa = useCriarTarefa();
  const inicial = useMemo(() => escolhasIniciais(pergunta?.texto ?? "", resposta), [pergunta, resposta]);
  const tarefas = useMemo(() => dados?.tarefas ?? [], [dados]);
  const daConversa = conversa.tarefaIds.filter((id) => tarefas.some((t) => t.id === id));
  const [tarefaId, setTarefaId] = useState(() => tarefaSugeridaParaLevar(conversa, resposta.texto, citaveis, (id) => tarefas.some((t) => t.id === id)));
  const [tipo, setTipo] = useState<TipoDoRegistroDaConversa>(inicial.tipo);
  const [titulo, setTitulo] = useState(inicial.titulo);
  const [resumo, setResumo] = useState(inicial.resumo);
  const [comResposta, setComResposta] = useState(true);
  const [referencia, setReferencia] = useState(false);
  const [decisoes, setDecisoes] = useState<Item[]>(() => inicial.decisoes.map((texto) => ({ texto, marcado: true })));
  const [passos, setPassos] = useState<ItemPasso[]>(() => inicial.passos.map((p) => ({ ...p, marcado: true })));
  const [impedimentos, setImpedimentos] = useState<Item[]>(() => inicial.impedimentos.map((texto) => ({ texto, marcado: true })));
  const [mexeu, setMexeu] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const mexer = <T,>(f: (v: T) => void) => (v: T) => { setMexeu(true); f(v); };

  const tarefa = tarefas.find((t) => t.id === tarefaId) ?? null;
  // o que já está em aberto na tarefa escolhida vem desmarcado (é o mesmo passo, não um novo)
  const repetidos = useMemo(() => {
    if (!tarefa) return new Set<string>();
    const { jaExistiam } = separarPassosNovos(tarefa, passos.map((p) => ({ texto: p.texto, responsavel: p.responsavel })), dados?.pessoas?.items ?? []);
    return new Set(jaExistiam.map((p) => p.texto));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tarefa, dados?.pessoas, passos.map((p) => p.texto).join("\n")]);
  useEffect(() => {
    setPassos((ps) => ps.map((p) => (repetidos.has(p.texto) ? { ...p, marcado: false } : p)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tarefaId]);

  const opcoes = useMemo(() => {
    const ordem = [...daConversa.map((id) => tarefas.find((t) => t.id === id)!), ...tarefasParaEscolher(tarefas.filter((t) => !daConversa.includes(t.id)))];
    return ordem.map((t) => ({
      valor: t.id, rotulo: t.titulo,
      render: <><IconeStatus status={t.status} /><span className="truncate">{t.titulo}</span>{daConversa.includes(t.id) && <span className="ml-auto shrink-0 text-xs text-muted-foreground">da conversa</span>}</>,
    }));
  }, [tarefas, daConversa]);

  const nada = !decisoes.length && !passos.length && !impedimentos.length;
  const fecharComCuidado = useFecharComCuidado(mexeu, fechar);

  const guardar = async () => {
    if (!tarefa || salvando || !pergunta) return;
    setSalvando(true);
    const e: EscolhasDoRegistro = {
      tipo, titulo, resumo, comResposta, referencia,
      decisoes: decisoes.filter((x) => x.marcado).map((x) => x.texto),
      passos: passos.filter((x) => x.marcado).map(({ texto, responsavel, prazo }) => ({ texto, responsavel, prazo })),
      impedimentos: impedimentos.filter((x) => x.marcado).map((x) => x.texto),
    };
    const reg = registroDaResposta(conversa, pergunta.texto, resposta, e, citaveis);
    const ok = await atualizarTarefa(tarefa.id, (t) => comRegistroRecebido(t, reg));
    if (!ok) { setSalvando(false); return; }
    await salvarConversas((items) => items.map((x) => (x.id === conversa.id ? comLevado(x, resposta.id, tarefa.id, reg.id) : x)));
    toast(`Guardado na linha do tempo de “${tarefa.titulo}”.`);
    setSalvando(false);
    fechar();
  };

  const quantos = decisoes.filter((x) => x.marcado).length + passos.filter((x) => x.marcado).length + impedimentos.filter((x) => x.marcado).length;

  return (
    <Modal aberto={aberto} fechar={fecharComCuidado} titulo="Levar para a tarefa" className="max-w-[720px]"
      descricao="Vira um registro na linha do tempo, com a pergunta, a resposta e as fontes. Confira o que entra."
      rodape={
        <>
          <span className="mr-auto hidden text-xs text-muted-foreground sm:inline">
            {quantos ? `${quantos} ${quantos === 1 ? "item" : "itens"} além da resposta` : "Só a resposta e o resumo"}
          </span>
          <Button variant="ghost" onClick={fecharComCuidado}>Cancelar</Button>
          <Button data-slot="guardar-na-tarefa" onClick={guardar} disabled={!tarefa || salvando || !titulo.trim() || !pergunta}>
            Guardar na tarefa <Kbd className="border-white/25 bg-black/12 text-white">Ctrl Enter</Kbd>
          </Button>
        </>
      }>
      <div data-slot="levar-para-tarefa-janela" className="flex flex-col gap-4"
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void guardar(); } }}>
        <div className="flex flex-wrap gap-3">
          <Campo rotulo="Tarefa" className="min-w-60">
            <Combobox valor={tarefaId} aoMudar={mexer(setTarefaId)} opcoes={opcoes} permitirLimpar={false} placeholder="Escolha a tarefa" aria-label="Tarefa"
              buscaPlaceholder="Buscar tarefa ou digitar o nome de uma nova..." criar={(nome) => void criarTarefa(nome).then((id) => id && setTarefaId(id))} />
            {tarefa && !STATUS_ABERTOS.includes(tarefa.status) && <span className="text-xs text-muted-foreground">A tarefa está {tarefa.status === "concluida" ? "concluída" : "cancelada"}: o registro entra mesmo assim.</span>}
          </Campo>
          <Campo rotulo="Tipo" className="flex-none">
            <Segmentado aria-label="Tipo do registro" valor={tipo} aoMudar={mexer(setTipo)} opcoes={TIPOS} />
          </Campo>
        </div>
        <Campo rotulo="Título">
          <Input data-foco-inicial value={titulo} onChange={(e) => mexer(setTitulo)(e.target.value)} maxLength={200} aria-label="Título do registro" />
        </Campo>
        <Campo rotulo="Resumo" dica="Aparece no card da linha do tempo.">
          <Textarea value={resumo} onChange={(e) => mexer(setResumo)(e.target.value)} rows={2} maxLength={3000} aria-label="Resumo" />
        </Campo>

        {nada ? (
          <p className="flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs leading-snug text-muted-foreground">
            <Sparkles className="mt-px size-3.5 shrink-0" />
            {resposta.formato === "livre" ? "A resposta veio em texto livre, sem sugestões para a tarefa." : "O Copilot não sugeriu decisões, passos nem impedimentos."} O registro leva o resumo e a resposta.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <ListaMarcavel titulo="Decisões" icone={<Flag className="size-3.5" />} itens={decisoes} aoMudar={mexer(setDecisoes)} slot="decisoes-sugeridas" />
            {passos.length > 0 && (
              <section data-slot="passos-sugeridos">
                <h4 className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground sem-selecao"><ListChecks className="size-3.5" /> Próximos passos</h4>
                <ul className="flex flex-col gap-1">
                  <AnimatePresence initial={false}>
                    {passos.map((p, i) => {
                      const repetido = repetidos.has(p.texto);
                      const mudar = (parte: Partial<ItemPasso>) => mexer(setPassos)(passos.map((x, j) => (j === i ? { ...x, ...parte } : x)));
                      return (
                        <motion.li key={i} layout data-repetido={repetido || undefined} className={cn("flex flex-wrap items-center gap-2 rounded-lg px-2 py-1 transition-colors", p.marcado ? "bg-muted/50" : "opacity-60")}>
                          <Checkbox checked={p.marcado} onCheckedChange={(v) => mudar({ marcado: v === true })} aria-label={p.marcado ? `Não criar o passo ${p.texto}` : `Criar o passo ${p.texto}`} />
                          <Input value={p.texto} onChange={(e) => mudar({ texto: e.target.value })} maxLength={500} aria-label="Passo" className="h-7 min-w-48 flex-1 border-transparent bg-transparent text-[13px] shadow-none dark:bg-transparent" />
                          <Input value={p.responsavel} onChange={(e) => mudar({ responsavel: e.target.value })} maxLength={120} placeholder="Responsável" aria-label="Responsável" className="h-7 w-32 text-xs" />
                          <SeletorData valor={p.prazo ?? ""} aoMudar={(v) => mudar({ prazo: v || null })} placeholder="Sem prazo" prazo aria-label="Prazo do passo" className="h-7 w-44 text-xs" />
                          {repetido && <span className="basis-full pl-7 text-xs text-muted-foreground">Já está em aberto nesta tarefa. Marque para criar mesmo assim.</span>}
                        </motion.li>
                      );
                    })}
                  </AnimatePresence>
                </ul>
              </section>
            )}
            <ListaMarcavel titulo="Impedimentos" icone={<CircleSlash className="size-3.5" />} itens={impedimentos} aoMudar={mexer(setImpedimentos)} slot="impedimentos-sugeridos" />
          </div>
        )}

        <div className="flex flex-col gap-2 border-t pt-3">
          <label className="flex cursor-pointer items-start gap-2 text-[13px] sem-selecao">
            <Checkbox checked={comResposta} onCheckedChange={(v) => mexer(setComResposta)(v === true)} className="mt-0.5" />
            <span>Pôr a resposta inteira nas anotações, com a lista das fontes <span className="block text-xs text-muted-foreground">Sem isso, as anotações levam só a pergunta.</span></span>
          </label>
          <CampoSwitch marcado={referencia} aoMudar={mexer(setReferencia)}>Vale para o assunto todo (aparece em Referência do assunto, na categoria)</CampoSwitch>
        </div>
      </div>
    </Modal>
  );
}

function ListaMarcavel({ titulo, icone, itens, aoMudar, slot }: { titulo: string; icone: React.ReactNode; itens: Item[]; aoMudar: (v: Item[]) => void; slot: string }) {
  if (!itens.length) return null;
  return (
    <section data-slot={slot}>
      <h4 className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground sem-selecao">{icone} {titulo}</h4>
      <ul className="flex flex-col gap-1">
        {itens.map((x, i) => (
          <li key={i} className={cn("flex items-center gap-2 rounded-lg px-2 py-1 transition-colors", x.marcado ? "bg-muted/50" : "opacity-60")}>
            <Checkbox checked={x.marcado} onCheckedChange={(v) => aoMudar(itens.map((y, j) => (j === i ? { ...y, marcado: v === true } : y)))} aria-label={x.marcado ? `Não levar: ${x.texto}` : `Levar: ${x.texto}`} />
            <Input value={x.texto} onChange={(e) => aoMudar(itens.map((y, j) => (j === i ? { ...y, texto: e.target.value } : y)))} maxLength={1000} aria-label={titulo}
              className="h-7 flex-1 border-transparent bg-transparent text-[13px] shadow-none dark:bg-transparent" />
          </li>
        ))}
      </ul>
    </section>
  );
}
