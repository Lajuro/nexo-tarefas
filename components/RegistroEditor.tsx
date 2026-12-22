"use client";

import { ReactNode, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, ClipboardPaste, History, ListChecks, Mail, PencilLine, RefreshCw, Undo2, WandSparkles, X } from "lucide-react";
import { TamanhoDoPasso } from "@/components/carga/Tempo";
import { useNexo } from "./Provider";
import { useConfirmar } from "./Raiz";
import { Campo, ChipsInput, IconeTipo, LinhaCampos, Modal, SeletorPrioridade, opcoesStatus } from "./comum";
import { SemCadastro } from "./pessoas/SemCadastro";
import { ColarEmail } from "./tarefa/ColarEmail";
import { BlocoCopilot, PassoCopilot } from "./tarefa/Copilot";
import { ColarDoCopilot, CopiarPrompt } from "./tarefa/CopiarPrompt";
import { Button } from "@/components/ui/button";
import { EditorRico } from "@/components/editor/EditorRico";
import { Input, Textarea } from "@/components/ui/input";
import { Seletor } from "@/components/ui/select";
import { Checkbox, Label, Segmentado } from "@/components/ui/controles";
import { SeletorData, SeletorHora } from "@/components/ui/data";
import { CampoSugestoes } from "@/components/ui/chips";
import { Collapsible, CollapsibleContent, CollapsibleTrigger, Kbd } from "@/components/ui/diversos";
import { Dica } from "@/components/ui/popover";
import { aplicarStatus } from "@/lib/acoes";
import { itemRemovivel } from "@/lib/animacoes";
import { type EmailLido, comEmailNoRegistro } from "@/lib/email";
import { nomesConhecidos } from "@/lib/pessoas";
import { separarPassosNovos } from "@/lib/passos";
import { interpretarResposta, mesmoTexto, promptRegistro } from "@/lib/prompts";
import { Rascunho, apagarRascunho, gravarRascunho, lerRascunho } from "@/lib/rascunhos";
import {
  Passo, Registro, Status, TIPOS_REGISTRO, Tarefa, TipoRegistro, agoraISO, dataCurta, formatarDataHora, hojeISO, nomeStatus,
  normalizarPasso, normalizarRegistro, novoId, passosAbertos,
} from "@/lib/tipos";
import { passoEhMeu } from "@/lib/lembretes";
import { cn } from "@/lib/utils";

/** Campos que a resposta da IA pode preencher (para o destaque rápido depois de "Preencher campos"). */
type CampoIA = "resumo" | "decisoes" | "passos" | "impedimentos" | "participantes" | "anteriores";

/** Moldura que acende por um instante em volta de um campo preenchido pela IA. */
function Realce({ ativo, children, className }: { ativo: boolean; children: ReactNode; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      {children}
      <AnimatePresence>
        {ativo && (
          <motion.span
            aria-hidden
            data-slot="realce-ia"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.15 } }}
            exit={{ opacity: 0, transition: { duration: 0.6 } }}
            className="pointer-events-none absolute -inset-[3px] rounded-[10px] bg-primary/[0.07] ring-2 ring-primary/45"
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Seção que recolhe na coluna da direita (3.11). `travado` = tem conteúdo: fica aberta e sem a setinha,
 * porque o que já foi escrito ou marcado nunca fica escondido.
 */
function Recolhivel({
  slot, icone, titulo, resumo, aberto, travado, aoMudar, children, className,
}: {
  slot: string; icone: ReactNode; titulo: ReactNode; resumo?: ReactNode; aberto: boolean; travado?: boolean;
  aoMudar: (v: boolean) => void; children: ReactNode; className?: string;
}) {
  const ver = aberto || !!travado;
  return (
    <Collapsible open={ver} onOpenChange={(v) => !travado && aoMudar(v)} data-slot={slot} data-aberto={ver || undefined}
      className={cn("rounded-xl border bg-card elevado dark:bg-input/10", className)}>
      <CollapsibleTrigger
        disabled={travado}
        data-slot={`${slot}-botao`}
        className="group/rec flex min-h-10 w-full items-center gap-2 rounded-xl px-3.5 py-2 text-left outline-none transition-colors enabled:hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-default sem-selecao"
      >
        <span className="text-muted-foreground [&>svg]:size-3.5">{icone}</span>
        <span className="shrink-0 text-[13px] font-semibold tracking-tight">{titulo}</span>
        {resumo && <span className="min-w-0 flex-1 truncate text-right text-xs text-muted-foreground">{resumo}</span>}
        {!travado && (
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-data-[state=open]/rec:rotate-180", !resumo && "ml-auto")} />
        )}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="px-3.5 pb-3.5">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}

/** "antes: X" ao lado do rótulo quando o valor vai mudar na tarefa. */
function Antes({ children }: { children: ReactNode }) {
  return <span className="truncate text-xs text-primary dark:text-foreground/80">antes: {children}</span>;
}

const retrato = (r: Registro, colado: string, status: Status, prioridade: number, prazo: string, concluir: string[]) =>
  JSON.stringify([r, colado, status, prioridade, prazo, concluir]);

export function RegistroEditor({
  aberto, fechar, tarefa, registro, tipoInicial = "reuniao",
}: {
  aberto: boolean; fechar: () => void; tarefa: Tarefa; registro?: Registro | null; tipoInicial?: TipoRegistro;
}) {
  const { dados, atualizarTarefa, toast } = useNexo();
  const confirmar = useConfirmar();
  const [r, setR] = useState<Registro>(() => normalizarRegistro({}));
  const [colado, setColado] = useState("");
  const [status, setStatus] = useState<Status>(tarefa.status);
  const [prioridade, setPrioridade] = useState(tarefa.prioridade);
  const [prazo, setPrazo] = useState(tarefa.prazo ?? "");
  const [concluir, setConcluir] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);
  // Só interface: andamento dos 3 passos do Copilot, destaque dos campos preenchidos e foco do passo novo.
  const [jaCopiou, setJaCopiou] = useState(false);
  const [preenchido, setPreenchido] = useState<null | { ok: boolean; texto: string }>(null);
  const [realce, setRealce] = useState<{ campos: CampoIA[]; passos: string[] }>({ campos: [], passos: [] });
  /** Passos da resposta do Copilot que já estão em aberto em outro registro da tarefa: ficam de fora, e dá para incluir mesmo assim (3.19). */
  const [jaAbertos, setJaAbertos] = useState<{ texto: string; responsavel: string }[]>([]);
  const [focarPasso, setFocarPasso] = useState<string | null>(null);
  // Seções da direita abertas à mão (3.11). Com conteúdo elas abrem sozinhas, isto é só o clique do usuário.
  const [verCampos, setVerCampos] = useState(false);
  const [verAnteriores, setVerAnteriores] = useState(false);
  const [verAtualizar, setVerAtualizar] = useState(false);
  const [colandoEmail, setColandoEmail] = useState(false);
  const campoResumo = useRef<HTMLTextAreaElement>(null);
  const inicial = useRef("");
  const relogioRealce = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Rascunho automático (lib/rascunhos.ts): o que foi digitado e ainda não foi salvo.
  const [recuperado, setRecuperado] = useState<Rascunho | null>(null);
  const [rascunhoOk, setRascunhoOk] = useState(true);
  const base = useRef<{ r: Registro; colado: string } | null>(null); // o registro como estava, para "descartar rascunho"
  const alvo = useRef<string | null>(null); // retrato que o estado terá quando a abertura terminar de carregar
  const gravada = useRef<string | null>(null); // último retrato guardado como rascunho
  const encerrado = useRef(false); // salvo ou descartado: não recria o rascunho
  const regId = registro?.id ?? null;

  useEffect(() => {
    if (!aberto) return;
    const original = registro ? structuredClone(registro) : normalizarRegistro({ tipo: tipoInicial, data: hojeISO() });
    const coladoOriginal = registro?.respostaIABruta ?? "";
    const lido = lerRascunho(tarefa.id, regId);
    const rasc = lido && (!registro || lido.r.id === registro.id) ? lido : null;
    // Abre do rascunho, se houver. Status, prioridade e prazo só vêm dele se tinham sido mexidos.
    const ini = {
      r: rasc ? rasc.r : original,
      colado: rasc ? rasc.colado : coladoOriginal,
      status: rasc?.status ?? tarefa.status,
      prioridade: rasc?.prioridade ?? tarefa.prioridade,
      prazo: rasc?.prazo ?? (tarefa.prazo ?? ""),
      concluir: rasc ? rasc.concluir : [],
    };
    setR(ini.r);
    setColado(ini.colado);
    setStatus(ini.status);
    setPrioridade(ini.prioridade);
    setPrazo(ini.prazo);
    setConcluir(ini.concluir);
    setRecuperado(rasc);
    setRascunhoOk(true);
    base.current = { r: structuredClone(original), colado: coladoOriginal };
    alvo.current = retrato(ini.r, ini.colado, ini.status, ini.prioridade, ini.prazo, ini.concluir);
    gravada.current = rasc ? alvo.current : null;
    encerrado.current = false;
    setSalvando(false);
    setJaCopiou(false);
    setPreenchido(null);
    setJaAbertos([]);
    setRealce({ campos: [], passos: [] });
    setFocarPasso(null);
    setVerCampos(false);
    setVerAnteriores(false);
    setVerAtualizar(false);
    inicial.current = retrato(original, coladoOriginal, tarefa.status, tarefa.prioridade, tarefa.prazo ?? "", []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, registro?.id]);

  // A cada mudança, guarda no navegador o que ainda não foi salvo (e apaga se voltou ao original).
  const atual = retrato(r, colado, status, prioridade, prazo, concluir);
  useEffect(() => {
    if (!aberto || encerrado.current) return;
    if (alvo.current !== null) {
      // Logo depois de abrir, o estado ainda é o da abertura anterior: espera carregar.
      if (atual !== alvo.current) return;
      alvo.current = null;
    }
    if (atual === inicial.current) {
      if (gravada.current !== null) apagarRascunho(tarefa.id, regId);
      gravada.current = null;
      return;
    }
    if (atual === gravada.current) return;
    const ok = gravarRascunho({
      tarefaId: tarefa.id,
      registroId: regId,
      r,
      colado,
      status: status !== tarefa.status ? status : undefined,
      prioridade: prioridade !== tarefa.prioridade ? prioridade : undefined,
      prazo: prazo !== (tarefa.prazo ?? "") ? prazo : undefined,
      concluir,
      baseAtualizadoEm: registro?.atualizadoEm ?? null,
    });
    gravada.current = ok ? atual : null;
    setRascunhoOk(ok);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, atual]);

  useEffect(() => () => {
    if (relogioRealce.current) clearTimeout(relogioRealce.current);
  }, []);

  const set = <K extends keyof Registro>(k: K, v: Registro[K]) => setR((x) => ({ ...x, [k]: v }));
  const cat = dados?.categorias.items.find((c) => c.id === tarefa.categoriaId);

  const pessoas = useMemo(() => (dados ? nomesConhecidos(dados) : []), [dados]);
  const quem = useMemo(() => ["Eu", ...pessoas.filter((p) => p !== "Eu")], [pessoas]);

  const abertosOutros = passosAbertos(tarefa).filter((x) => x.registro.id !== r.id);
  const mudou = aberto && atual !== inicial.current;
  const registroMudouDepois = !!registro && !!recuperado?.baseAtualizadoEm && recuperado.baseAtualizadoEm !== registro.atualizadoEm;

  // O prompt acompanha o que está sendo digitado, sem pesar a digitação: é refeito com o valor adiado.
  const rAdiado = useDeferredValue(r);
  const prompt = useMemo(() => (aberto ? promptRegistro(tarefa, cat, rAdiado) : ""), [aberto, tarefa, cat, rAdiado]);

  function preencher() {
    const res = interpretarResposta(colado);
    // O que já está em aberto em outro registro desta tarefa não é criado de novo: é o mesmo passo, e duas
    // linhas iguais na lista de pendências só atrapalham. Fica avisado logo abaixo, com "Incluir mesmo assim".
    const { entram, jaExistiam } = separarPassosNovos(
      tarefa, res.passos.filter((p) => !r.proximosPassos.some((q) => mesmoTexto(q.texto, p.texto))), dados?.pessoas?.items ?? [], r.id,
    );
    const novosPassos = entram.map((p) => normalizarPasso({ texto: p.texto, responsavel: p.responsavel }));
    setJaAbertos(jaExistiam.map((p) => ({ texto: p.texto, responsavel: p.responsavel ?? "" })));
    const novasPessoas = res.participantes.filter((p) => !r.participantes.includes(p));
    setR((x) => ({
      ...x,
      respostaIABruta: colado,
      resumoIA: res.resumo || x.resumoIA,
      decisoes: res.decisoes || x.decisoes,
      impedimentos: res.impedimentos || x.impedimentos,
      participantes: [...new Set([...x.participantes, ...res.participantes])],
      proximosPassos: [...x.proximosPassos, ...novosPassos],
    }));
    const ids = abertosOutros.filter((a) => res.concluidos.some((c) => mesmoTexto(c, a.passo.texto))).map((a) => a.passo.id);
    setConcluir(ids);

    const campos: CampoIA[] = [];
    if (res.resumo) campos.push("resumo");
    if (res.decisoes) campos.push("decisoes");
    if (res.impedimentos) campos.push("impedimentos");
    if (novasPessoas.length) campos.push("participantes");
    if (ids.length) campos.push("anteriores");
    setRealce({ campos, passos: novosPassos.map((p) => p.id) });
    if (relogioRealce.current) clearTimeout(relogioRealce.current);
    relogioRealce.current = setTimeout(() => setRealce({ campos: [], passos: [] }), 2400);
    // Os campos abrem sozinhos (agora têm conteúdo) logo abaixo do Copilot: rola até eles para o usuário ver o que entrou.
    if (res.reconheceu || res.resumo)
      setTimeout(() => {
        const alvo = document.querySelector<HTMLElement>("[data-slot=editor-organizado] [data-slot=editor-campos]");
        const semMovimento = document.documentElement.dataset.movimento === "nenhum";
        alvo?.scrollIntoView({ block: "start", behavior: semMovimento ? "auto" : "smooth" });
      }, 260); // depois de a seção terminar de abrir (antes disso ainda não há altura para rolar)

    // Mesmo texto de sempre, agora dentro do passo 3 em vez de aviso flutuante.
    setPreenchido({
      ok: res.reconheceu,
      texto: res.reconheceu
        ? `Campos preenchidos${ids.length ? ` e ${ids.length} passo(s) antigo(s) marcados para concluir` : ""}. Revise antes de salvar.`
        : "Não achei as seções do formato. Coloquei tudo no resumo.",
    });
  }

  function incluirJaAbertos() {
    const novos = jaAbertos.map((p) => normalizarPasso({ texto: p.texto, responsavel: p.responsavel }));
    setR((x) => ({ ...x, proximosPassos: [...x.proximosPassos, ...novos] }));
    setJaAbertos([]);
    setRealce({ campos: [], passos: novos.map((p) => p.id) });
    if (relogioRealce.current) clearTimeout(relogioRealce.current);
    relogioRealce.current = setTimeout(() => setRealce({ campos: [], passos: [] }), 2400);
  }

  function mudarPasso(i: number, campo: keyof Passo, v: string | boolean | number | null) {
    setR((x) => ({
      ...x,
      proximosPassos: x.proximosPassos.map((p, j) =>
        j === i ? { ...p, [campo]: v, ...(campo === "feito" ? { feitoEm: v ? agoraISO() : null } : {}) } : p,
      ),
    }));
  }

  function novoPasso(depoisDe?: number) {
    const p = normalizarPasso({ id: novoId("p") });
    setFocarPasso(p.id);
    setR((x) => {
      const lista = [...x.proximosPassos];
      lista.splice(depoisDe === undefined ? lista.length : depoisDe + 1, 0, p);
      return { ...x, proximosPassos: lista };
    });
  }

  async function salvar() {
    if (salvando) return;
    setSalvando(true);
    const novo: Registro = {
      ...r,
      proximosPassos: r.proximosPassos.filter((p) => p.texto.trim()),
      atualizadoEm: agoraISO(),
    };
    const alteracoes: Registro["alteracoes"] = { ...(registro?.alteracoes || {}) };
    if (prioridade !== tarefa.prioridade) alteracoes.prioridade = { de: tarefa.prioridade, para: prioridade };
    if ((prazo || null) !== tarefa.prazo) alteracoes.prazo = { de: tarefa.prazo, para: prazo || null };
    novo.alteracoes = alteracoes;

    const ok = await atualizarTarefa(tarefa.id, (t) => {
      // Decide pelo que está gravado agora: se o registro já existe, troca; se não, acrescenta.
      const regs = t.registros.some((x) => x.id === novo.id)
        ? t.registros.map((x) => (x.id === novo.id ? novo : x))
        : [...t.registros, novo];
      const regsComConcluidos = regs.map((x) => ({
        ...x,
        proximosPassos: x.proximosPassos.map((p) =>
          concluir.includes(p.id) ? { ...p, feito: true, feitoEm: agoraISO() } : p,
        ),
      }));
      // mudança de status vira um marco próprio na timeline (ex.: o card "Concluída")
      return aplicarStatus({ ...t, registros: regsComConcluidos, prioridade, prazo: prazo || null }, status, t);
    });
    setSalvando(false);
    if (ok) {
      encerrado.current = true;
      apagarRascunho(tarefa.id, regId);
      toast("Registro salvo.");
      fechar();
    }
  }

  /** O e-mail colado entra no registro: título e data só se estavam vazios, participantes somados, texto no fim das anotações. */
  function trazerEmail(email: EmailLido) {
    setR((x) => comEmailNoRegistro(x, email, { novo: !registro, cadastro: dados?.pessoas?.items ?? [] }));
    toast(email.reconheceu ? "E-mail trazido para o registro. Confira o título, a data e os participantes." : "Texto trazido para as anotações.", "info");
  }

  const perguntarDescarte = () =>
    confirmar({
      titulo: "Descartar o que você escreveu?",
      descricao: "Este registro ainda não foi salvo. Se descartar, o que você digitou aqui se perde.",
      confirmar: "Descartar",
      cancelar: "Continuar editando",
      perigo: true,
    });

  // Esc, clique fora, X e "Fechar e continuar depois" passam por aqui: o que foi digitado fica
  // guardado como rascunho e volta ao reabrir. Só pergunta se o navegador não deixou guardar.
  async function tentarFechar() {
    if (salvando) return;
    if (mudou && !rascunhoOk) {
      if (!(await perguntarDescarte())) return;
    } else if (mudou) {
      toast("Rascunho guardado. Ele volta quando você abrir este registro de novo.", "info");
    }
    fechar();
  }

  // Botão "Descartar": joga o rascunho fora e fecha.
  async function descartar() {
    if (salvando || !(await perguntarDescarte())) return;
    encerrado.current = true;
    apagarRascunho(tarefa.id, regId);
    fechar();
  }

  // No aviso de rascunho recuperado: volta ao que estava salvo, sem fechar o editor.
  async function descartarRecuperado() {
    if (!base.current || !(await perguntarDescarte())) return;
    apagarRascunho(tarefa.id, regId);
    gravada.current = null;
    setR(structuredClone(base.current.r));
    setColado(base.current.colado);
    setStatus(tarefa.status);
    setPrioridade(tarefa.prioridade);
    setPrazo(tarefa.prazo ?? "");
    setConcluir([]);
    setPreenchido(null);
    setJaAbertos([]);
    setRecuperado(null);
  }

  const tipos = TIPOS_REGISTRO.filter((t) => t.id !== "marco" || r.tipo === "marco");
  const temResposta = !!colado.trim();
  const noRealce = (c: CampoIA) => realce.campos.includes(c);
  // O que tem conteúdo nunca fica escondido: estas contas mantêm as seções abertas (inclusive vindo de um rascunho).
  const temCampos = !!(r.resumoIA.trim() || r.decisoes.trim() || r.impedimentos.trim() || r.proximosPassos.length > 0);
  const mexeuNaTarefa = status !== tarefa.status || prioridade !== tarefa.prioridade || (prazo || null) !== tarefa.prazo;

  return (
    <Modal
      titulo={registro ? "Editar registro" : "Novo registro na linha do tempo"}
      descricao={tarefa.titulo}
      aberto={aberto}
      fechar={tentarFechar}
      largo="xl"
      className="[&>[data-slot=dialog-body]]:flex [&>[data-slot=dialog-body]]:flex-col [&>[data-slot=dialog-body]]:p-0 lg:[&>[data-slot=dialog-body]]:overflow-hidden"
      rodape={
        <>
          <span className="mr-auto hidden items-center gap-1.5 text-xs text-muted-foreground sem-selecao sm:flex">
            <Kbd>Ctrl</Kbd><Kbd>Enter</Kbd> salva
            {mudou && (
              <span data-slot="rascunho-estado" className={cn("ml-2", !rascunhoOk && "text-alerta")}>
                {rascunhoOk ? "Rascunho guardado neste navegador" : "Atenção: não consegui guardar o rascunho"}
              </span>
            )}
          </span>
          {mudou && <Button variant="destructive-ghost" onClick={descartar}>Descartar</Button>}
          <Button variant="outline" onClick={tentarFechar}>{mudou ? "Fechar e continuar depois" : "Cancelar"}</Button>
          <Button onClick={salvar} disabled={salvando}>
            {salvando ? "Salvando..." : "Salvar registro"}
          </Button>
        </>
      }
    >
      <div
        data-slot="editor-registro"
        className="flex flex-col lg:min-h-0 lg:flex-1 lg:flex-row"
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            salvar();
          }
        }}
      >
        {/* Esquerda: o que aconteceu, do jeito que o usuário anotou */}
        <div data-slot="editor-anotacoes" className="flex min-w-0 flex-col gap-3.5 p-5 lg:min-h-0 lg:flex-[1.15] lg:basis-0 lg:overflow-y-auto">
          {recuperado && (
            <div data-slot="rascunho-recuperado" role="status"
              className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-info/30 bg-info/10 px-3 py-2 text-xs leading-snug">
              <History className="size-3.5 shrink-0 text-info" />
              <span className="min-w-0 flex-1 basis-48">
                Continuando o rascunho de {formatarDataHora(recuperado.salvoEm)}, que não tinha sido salvo.
                {registroMudouDepois && " O registro foi alterado depois disso: salvar grava a versão do rascunho."}
              </span>
              <Button variant="outline" size="sm" onClick={descartarRecuperado}>Descartar rascunho</Button>
            </div>
          )}
          <Segmentado
            aria-label="Tipo de registro"
            valor={r.tipo}
            aoMudar={(t) => set("tipo", t)}
            tamanho={tipos.length > 5 ? "sm" : "default"}
            className="flex w-full [&>button]:flex-auto [&>button]:px-1.5"
            opcoes={tipos.map((t) => ({
              valor: t.id,
              rotulo: t.nome,
              icone: <IconeTipo tipo={t.id} className={r.tipo === t.id ? undefined : "text-muted-foreground"} />,
            }))}
          />
          {/* título, data e hora numa linha só: sobra altura para as anotações */}
          <LinhaCampos>
            <Campo rotulo="Título" className="basis-56 [flex-grow:3]">
              <Input
                data-foco-inicial
                value={r.titulo}
                onChange={(e) => set("titulo", e.target.value)}
                placeholder={r.tipo === "reuniao" ? "Ex.: Alinhamento com o time de arquitetura" : "Resumo em uma linha"}
              />
            </Campo>
            <Campo rotulo="Data" className="!min-w-36 flex-none basis-36">
              <SeletorData valor={r.data} aoMudar={(v) => v && set("data", v)} limpavel={false} aria-label="Data do registro" />
            </Campo>
            <Campo rotulo="Hora" className="!min-w-28 flex-none basis-28">
              <SeletorHora valor={r.hora || ""} aoMudar={(v) => set("hora", v)} placeholder="Opcional" />
            </Campo>
          </LinhaCampos>
          <Campo rotulo="Participantes" dica="Enter para adicionar. Sugere nomes que já apareceram antes.">
            <Realce ativo={noRealce("participantes")}>
              <ChipsInput valor={r.participantes} mudar={(v) => set("participantes", v)} sugestoes={pessoas} placeholder="Nomes" />
            </Realce>
            {/* quem ainda não está no cadastro de pessoas entra com um clique, sem sair do registro (3.17) */}
            <SemCadastro nomes={r.participantes} />
          </Campo>
          <Campo
            rotulo="Anotações brutas"
            dica="Escreva do seu jeito, rápido. A IA organiza depois. Dá para colar prints (Ctrl V) e usar / para listas, tarefas e tabelas."
            lado={
              // o e-mail colado preenche título, data e participantes e vai para o fim das anotações (3.17)
              <Button variant="ghost" size="sm" data-slot="colar-email-botao" className="-my-1 h-6 px-1.5 text-xs text-muted-foreground" onClick={() => setColandoEmail(true)}>
                <Mail /> Colar e-mail
              </Button>
            }
          >
            <EditorRico
              data-slot="anotacoes"
              valor={r.anotacoes}
              aoMudar={(v) => set("anotacoes", v)}
              placeholder="O que foi falado, combinado, o que ficou pendente... Digite # para citar um link ou documento da tarefa."
              aria-label="Anotações brutas"
              tarefaIds={[tarefa.id]}
              textoDaTarefa
              classeConteudo="min-h-[max(11rem,calc(100vh-33rem))]"
            />
          </Campo>
        </div>

        {/* Direita: o Copilot organiza e o registro vai para a linha do tempo */}
        <div data-slot="editor-organizado" className="flex min-w-0 flex-col gap-3 border-t bg-muted/30 p-5 lg:min-h-0 lg:flex-1 lg:basis-0 lg:overflow-y-auto lg:border-t-0 lg:border-l">
          <BlocoCopilot descricao="Sem API: o Nexo monta o prompt, você cola no Copilot do navegador e traz a resposta.">
            <PassoCopilot n={1} titulo="Copiar o prompt com o contexto da tarefa" feito={jaCopiou}>
              <CopiarPrompt prompt={prompt} slot="copiar-prompt-registro" rotulo="Copiar prompt para o Copilot" mostrarTamanho={false}
                // o retorno aparece no próprio passo (o aviso flutuante cobriria o botão de salvar)
                avisar={false}
                aoCopiar={(i, n) => {
                  if (i === 0 && !r.anotacoes.trim()) toast("Dica: escreva suas anotações brutas antes, o prompt usa elas.", "info");
                  if (i === n - 1) setJaCopiou(true);
                }}
                className="gap-x-3 gap-y-1.5"
                extra={jaCopiou && (
                  <motion.span data-slot="retorno-copia" role="status" initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }}
                    className="text-xs text-sucesso">
                    Prompt copiado. Cole no Copilot e traga a resposta pra cá.
                  </motion.span>
                )} />
            </PassoCopilot>
            <PassoCopilot n={2} titulo="Colar a resposta do Copilot" feito={temResposta}
              acao={<ColarDoCopilot prompt={prompt} aoColar={(t) => { setColado(t); setPreenchido(null); setJaAbertos([]); }} />}>
              <Textarea
                rows={3}
                value={colado}
                onChange={(e) => {
                  setColado(e.target.value);
                  setPreenchido(null);
                  setJaAbertos([]);
                }}
                placeholder="Cole a resposta aqui..."
                aria-label="Resposta do Copilot"
                className="max-h-44"
              />
            </PassoCopilot>
            <PassoCopilot n={3} titulo="Preencher os campos automaticamente" feito={!!preenchido?.ok && temResposta} ultimo>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <Button variant="outline" disabled={!temResposta} onClick={preencher}>
                  <WandSparkles /> Preencher campos com a resposta
                </Button>
                {preenchido ? (
                  <motion.span data-slot="retorno-preenchimento" role="status" initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }}
                    className={cn("min-w-0 flex-1 basis-48 text-xs leading-snug", preenchido.ok ? "text-sucesso" : "text-alerta")}>
                    {preenchido.texto}
                  </motion.span>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {temResposta ? "Você revisa tudo antes de salvar." : <><ClipboardPaste className="mr-1 inline size-3 align-[-2px]" />Cole a resposta no passo 2 para liberar.</>}
                  </span>
                )}
              </div>
            </PassoCopilot>
          </BlocoCopilot>

          {/* Campos organizados: recolhidos enquanto vazios; abrem sozinhos quando ganham conteúdo */}
          <Recolhivel
            slot="editor-campos"
            icone={<ListChecks />}
            titulo="Como vai para a linha do tempo"
            resumo={!verCampos && !temCampos && <span className="inline-flex items-center gap-1 font-medium text-primary dark:text-foreground"><PencilLine className="size-3.5" />Preencher à mão</span>}
            aberto={verCampos}
            travado={temCampos}
            aoMudar={(v) => {
              setVerCampos(v);
              if (v) setTimeout(() => campoResumo.current?.focus(), 60);
            }}
          >
            <div className="flex flex-col gap-3.5 pt-0.5">
              <Campo rotulo="Resumo">
                <Realce ativo={noRealce("resumo")}>
                  <Textarea ref={campoResumo} rows={3} value={r.resumoIA} onChange={(e) => set("resumoIA", e.target.value)} placeholder="Preenchido pela IA ou por você" aria-label="Resumo" />
                </Realce>
              </Campo>
              <Campo rotulo="Decisões">
                <Realce ativo={noRealce("decisoes")}>
                  <Textarea rows={2} value={r.decisoes} onChange={(e) => set("decisoes", e.target.value)} placeholder="Uma decisão por linha" aria-label="Decisões" />
                </Realce>
              </Campo>

              <div data-slot="editor-passos" className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label>Próximos passos</Label>
                  {r.proximosPassos.length > 0 && (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {r.proximosPassos.filter((p) => p.feito).length} de {r.proximosPassos.length} feitos
                    </span>
                  )}
                </div>
                <div>
                  <AnimatePresence initial={false}>
                    {r.proximosPassos.map((p, i) => (
                      <motion.div key={p.id} {...itemRemovivel} layout={false} data-slot="editor-passo">
                        <Realce ativo={realce.passos.includes(p.id)} className="mb-1.5">
                          <div className="flex items-center gap-1.5">
                            <Checkbox checked={p.feito} onCheckedChange={(v) => mudarPasso(i, "feito", v === true)}
                              aria-label={p.feito ? "Passo já feito. Clique para reabrir." : "Marcar passo como já feito"} />
                            <Input
                              value={p.texto}
                              autoFocus={focarPasso === p.id}
                              onChange={(e) => mudarPasso(i, "texto", e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && p.texto.trim()) {
                                  e.preventDefault();
                                  novoPasso(i);
                                }
                              }}
                              placeholder="Ação"
                              aria-label="Ação"
                              className={cn("min-w-0 flex-1", p.feito && "text-muted-foreground line-through")}
                            />
                            <CampoSugestoes valor={p.responsavel || ""} aoMudar={(v) => mudarPasso(i, "responsavel", v)} sugestoes={quem}
                              placeholder="Quem" aria-label="Responsável" className="w-[104px] shrink-0" />
                            <SeletorData compacto prazo valor={p.prazo ?? ""} aoMudar={(v) => mudarPasso(i, "prazo", v || null)}
                              placeholder="Prazo" aria-label="Prazo do passo" className={cn("shrink-0", p.prazo && "text-foreground")} />
                            {passoEhMeu(p) && <TamanhoDoPasso valor={p.tamanhoMin} aoMudar={(v) => mudarPasso(i, "tamanhoMin", v)} />}
                            <Dica texto="Remover passo">
                              <Button variant="ghost" size="icon-sm" aria-label="Remover passo" className="shrink-0"
                                onClick={() => set("proximosPassos", r.proximosPassos.filter((_, j) => j !== i))}>
                                <X />
                              </Button>
                            </Dica>
                          </div>
                        </Realce>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Button variant="outline" size="sm" onClick={() => novoPasso()}>+ Passo</Button>
                    {r.proximosPassos.length === 0 && (
                      <span className="text-xs text-muted-foreground">O que ficou combinado de fazer, com quem e até quando.</span>
                    )}
                  </div>
                  {jaAbertos.length > 0 && (
                    <div data-slot="passos-ja-abertos" role="status" className="mt-2 rounded-lg border border-dashed px-3 py-2 text-xs leading-snug text-muted-foreground">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="min-w-0 flex-1 basis-56">
                          {jaAbertos.length === 1
                            ? "1 passo da resposta já está em aberto nesta tarefa e não foi criado de novo."
                            : `${jaAbertos.length} passos da resposta já estão em aberto nesta tarefa e não foram criados de novo.`}
                        </span>
                        <Button variant="link" size="sm" className="h-auto shrink-0 p-0" onClick={incluirJaAbertos}>Incluir mesmo assim</Button>
                      </div>
                      <ul className="mt-1 flex flex-col gap-0.5">
                        {jaAbertos.map((p, i) => (
                          <li key={i} className="flex gap-1.5"><span aria-hidden>•</span><span className="min-w-0">{p.texto}{p.responsavel ? ` · ${p.responsavel}` : ""}</span></li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              <Campo rotulo="Impedimentos">
                <Realce ativo={noRealce("impedimentos")}>
                  <Textarea rows={2} value={r.impedimentos} onChange={(e) => set("impedimentos", e.target.value)} placeholder="Bloqueios, riscos ou dependências" aria-label="Impedimentos" />
                </Realce>
              </Campo>
            </div>
          </Recolhivel>

          {abertosOutros.length > 0 && (
            <Recolhivel
              slot="passos-anteriores"
              icone={<Undo2 />}
              titulo="Passos anteriores resolvidos aqui?"
              resumo={concluir.length > 0
                ? <span className="text-sucesso tabular-nums">{concluir.length === 1 ? "1 será concluído ao salvar" : `${concluir.length} serão concluídos ao salvar`}</span>
                : <span className="tabular-nums">{abertosOutros.length === 1 ? "1 em aberto" : `${abertosOutros.length} em aberto`}</span>}
              aberto={verAnteriores}
              travado={concluir.length > 0}
              aoMudar={setVerAnteriores}
            >
              <Realce ativo={noRealce("anteriores")}>
                <ul className="divide-y overflow-hidden rounded-lg border bg-card dark:bg-input/20">
                  {abertosOutros.map(({ passo, registro: origem }) => {
                    const marcado = concluir.includes(passo.id);
                    return (
                      <li key={passo.id}>
                        <label className="flex cursor-pointer items-start gap-2.5 px-3 py-2 text-[13px] leading-snug transition-colors hover:bg-accent/60">
                          <Checkbox
                            checked={marcado}
                            onCheckedChange={(v) => setConcluir((c) => (v === true ? [...c, passo.id] : c.filter((x) => x !== passo.id)))}
                            className="mt-px"
                          />
                          <span className={cn("min-w-0 flex-1 transition-colors texto-pre", marcado && "text-muted-foreground line-through decoration-muted-foreground/50")}>
                            {passo.texto}
                          </span>
                          <span className="shrink-0 pt-px text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                            {passo.responsavel ? `${passo.responsavel} · ` : ""}{dataCurta(origem.data)}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </Realce>
            </Recolhivel>
          )}

          <Recolhivel
            slot="atualizar-tarefa"
            icone={<RefreshCw />}
            titulo="Atualizar a tarefa junto"
            resumo={mexeuNaTarefa ? "Mudar o status cria um marco" : "Status, prazo e prioridade"}
            aberto={verAtualizar}
            travado={mexeuNaTarefa}
            aoMudar={setVerAtualizar}
          >
            <div className="flex flex-col gap-3 pt-0.5">
              <LinhaCampos>
                <Campo rotulo="Status" lado={status !== tarefa.status && <Antes>{nomeStatus(tarefa.status)}</Antes>}>
                  <Seletor valor={status} aoMudar={(v) => setStatus(v as Status)} opcoes={opcoesStatus} aria-label="Status da tarefa" />
                </Campo>
                <Campo rotulo="Prazo" lado={(prazo || null) !== tarefa.prazo && <Antes>{dataCurta(tarefa.prazo) || "sem prazo"}</Antes>}>
                  <SeletorData prazo valor={prazo} aoMudar={setPrazo} placeholder="Sem prazo" aria-label="Prazo da tarefa" />
                </Campo>
              </LinhaCampos>
              <Campo rotulo="Prioridade" lado={prioridade !== tarefa.prioridade && <Antes>{tarefa.prioridade}</Antes>}>
                <SeletorPrioridade valor={prioridade} aoMudar={setPrioridade} />
              </Campo>
              {verAtualizar && !mexeuNaTarefa && (
                <span className="text-xs text-muted-foreground">Mudar o status cria um marco na linha do tempo.</span>
              )}
            </div>
          </Recolhivel>
        </div>
      </div>
      <ColarEmail aberto={colandoEmail} fechar={() => setColandoEmail(false)} aoTrazer={trazerEmail} />
    </Modal>
  );
}
