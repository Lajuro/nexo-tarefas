"use client";

// Um prompt no estúdio (3.29, refeito na 3.30). Dois modos: Usar (um formulário com um campo de verdade para cada
// {{variável}}, a prévia do prompt preenchido e copiar) e Escrever (o texto com os campos destacados, Inserir
// campo, Inserir bloco e, ao lado, os Campos, com o tipo de cada um, e a Conferência das boas práticas).
// Grava sozinho depois de uma pausa na digitação, como a folha do bloco de notas: até lá o texto e os campos ficam
// no navegador (lib/rascunhos.ts), então F5 ou janela fechada não perdem nada.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check, CircleAlert, CircleCheck, ClipboardCopy, CopyPlus, Download, Ellipsis, History, PenLine, Pin, PinOff, Play, Plus, RotateCcw, Share2, Trash2, WandSparkles,
} from "lucide-react";
import { Modal, copiarTexto } from "@/components/comum";
import { useNexo } from "@/components/Provider";
import { useConfirmar } from "@/components/Raiz";
import { Comparacao } from "@/components/paginas/Historico";
import { salvarArquivo } from "@/components/paginas/baixar";
import { PromptModal } from "@/components/PromptModal";
import { useLimiteDoCopilot } from "@/components/tarefa/CopiarPrompt";
import { useNomesDasTags } from "@/components/tags/useTags";
import { Button } from "@/components/ui/button";
import { CampoChips } from "@/components/ui/chips";
import { CampoSwitch, Label, Segmentado } from "@/components/ui/controles";
import { Progress, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/diversos";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { Dica } from "@/components/ui/popover";
import { Seletor } from "@/components/ui/select";
import {
  FOCOS_DA_MELHORIA, NOME_DO_NIVEL, arquivoDePrompts, camposDoPrompt, comTextoNovo, comTrecho, comUso, conferirPrompt, extrairOpcoesDoTexto, lerMelhoria,
  promptEmTexto, promptMelhorar,
} from "@/lib/biblioteca-prompts";
import { apagarPromptPendente, apagarValoresDoPrompt, gravarPromptPendente, lerPromptPendente } from "@/lib/rascunhos";
import { type DefinicaoDeVariavel, type PromptGuardado, agoraISO, formatarDataHora, novoId, normalizarPromptGuardado, slugify } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { PainelDeCampos } from "./Campos";
import { EditorDeTexto } from "./Escrever";
import { PainelDeUso } from "./Usar";

const ESPERA_MS = 1200;
type Situacao = "salvo" | "pendente" | "salvando" | "erro";
type Campos = { titulo: string; quando: string; texto: string; variaveis: DefinicaoDeVariavel[] };
export type ModoDoPrompt = "usar" | "escrever";

const iguais = (a: Campos, b: Campos) =>
  a.titulo === b.titulo && a.quando === b.quando && a.texto === b.texto && JSON.stringify(a.variaveis) === JSON.stringify(b.variaveis);

/** `aoCriar` abre um prompt novo e o grava (duplicar); `aoAbrir` abre um que já foi gravado; `aoExcluir` volta para a lista. */
export function EditorDePrompt({ prompt, modoInicial, aoCriar, aoAbrir, aoExcluir }: {
  prompt: PromptGuardado; modoInicial?: ModoDoPrompt;
  aoCriar: (novo: PromptGuardado, modo?: ModoDoPrompt) => Promise<void>; aoAbrir: (id: string, modo?: ModoDoPrompt) => void; aoExcluir: () => void;
}) {
  const { salvarPrompts, estado, toast } = useNexo();
  const confirmar = useConfirmar();
  const sugestoesDeTag = useNomesDasTags();
  const [limite] = useLimiteDoCopilot();
  const somenteLeitura = !!estado?.somenteLeitura;
  const id = prompt.id;

  // o que ficou no navegador sem chegar à pasta de dados vale mais que o que está salvo
  const [inicio] = useState(() => {
    const salvo: Campos = { titulo: prompt.titulo, quando: prompt.quando, texto: prompt.texto, variaveis: prompt.variaveis ?? [] };
    const p = lerPromptPendente(id);
    const doRascunho: Campos | null = p ? { titulo: p.titulo, quando: p.quando, texto: p.texto, variaveis: p.variaveis ?? salvo.variaveis } : null;
    return { salvo, pendente: doRascunho && !iguais(doRascunho, salvo) ? doRascunho : null };
  });
  const [campos, setCampos] = useState<Campos>(inicio.pendente ?? inicio.salvo);
  const [situacao, setSituacao] = useState<Situacao>(inicio.pendente ? "pendente" : "salvo");
  const [modo, setModo] = useState<ModoDoPrompt>(modoInicial ?? (campos.texto.trim() ? "usar" : "escrever"));
  const atual = useRef(campos);
  atual.current = campos;
  const salvo = useRef(inicio.salvo);
  const relogio = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gravando = useRef<Promise<boolean> | null>(null);
  const campoTexto = useRef<HTMLTextAreaElement | null>(null);

  const gravar = useCallback(async (): Promise<boolean> => {
    if (relogio.current) clearTimeout(relogio.current);
    relogio.current = null;
    if (gravando.current) await gravando.current;
    const v = { ...atual.current };
    if (iguais(v, salvo.current)) return true;
    setSituacao("salvando");
    const agora = agoraISO();
    const tarefa = salvarPrompts((items) => items.map((p) => (p.id === id ? normalizarPromptGuardado({ ...p, ...v, atualizadoEm: agora }) : p)));
    gravando.current = tarefa;
    const ok = await tarefa;
    gravando.current = null;
    if (!ok) {
      setSituacao("erro");
      return false;
    }
    salvo.current = v;
    if (iguais(atual.current, v)) {
      apagarPromptPendente(id);
      setSituacao("salvo");
    } else setSituacao("pendente");
    return true;
  }, [id, salvarPrompts]);

  const agendar = useCallback(() => {
    if (relogio.current) clearTimeout(relogio.current);
    relogio.current = setTimeout(() => void gravar(), ESPERA_MS);
  }, [gravar]);

  const mudar = (parte: Partial<Campos>) => {
    const prox = { ...atual.current, ...parte };
    atual.current = prox;
    setCampos(prox);
    gravarPromptPendente(id, prox);
    setSituacao("pendente");
    agendar();
  };

  useEffect(() => {
    if (inicio.pendente) void gravar();
    const aoEsconder = () => { if (document.visibilityState === "hidden") void gravar(); };
    document.addEventListener("visibilitychange", aoEsconder);
    return () => {
      document.removeEventListener("visibilitychange", aoEsconder);
      void gravar();
    };
  }, [gravar, inicio.pendente]);

  useEffect(() => {
    if (situacao === "pendente" && !relogio.current) agendar();
  }, [situacao, agendar]);

  /** Troca o texto inteiro (melhorar, restaurar), guardando o de antes em Versões anteriores. */
  const trocarTexto = async (novo: string, motivo: string, variaveis?: DefinicaoDeVariavel[]) => {
    if (!(await gravar())) return false;
    const agora = agoraISO();
    const defs = variaveis ?? atual.current.variaveis;
    const ok = await salvarPrompts((items) => items.map((p) => (p.id === id ? normalizarPromptGuardado({ ...comTextoNovo(p, novo, motivo, agora), variaveis: defs }) : p)));
    if (!ok) return false;
    const v = { ...atual.current, texto: novo, variaveis: defs };
    atual.current = v;
    salvo.current = v;
    setCampos(v);
    apagarPromptPendente(id);
    setSituacao("salvo");
    return true;
  };

  const mudarNaHora = (fn: (p: PromptGuardado) => PromptGuardado) => salvarPrompts((items) => items.map((p) => (p.id === id ? fn(p) : p)));

  const duplicar = async () => {
    await gravar();
    const agora = agoraISO();
    const novo = normalizarPromptGuardado({
      ...prompt, ...atual.current, id: novoId("pr"), titulo: `${atual.current.titulo || "Prompt"} (cópia)`, fixado: false, usos: 0, usadoEm: null, anteriores: [], criadoEm: agora, atualizadoEm: agora,
    });
    await aoCriar(novo, "escrever");
  };

  const excluir = async () => {
    const ok = await confirmar({
      titulo: "Excluir este prompt?",
      descricao: `“${campos.titulo || "Prompt sem nome"}” vai para a lixeira da pasta de dados.`,
      confirmar: "Excluir",
      perigo: true,
    });
    if (!ok) return;
    if (relogio.current) clearTimeout(relogio.current);
    if (await salvarPrompts((items) => items.filter((p) => p.id !== id))) {
      apagarPromptPendente(id);
      apagarValoresDoPrompt(id);
      toast("Prompt excluído. Ele fica na lixeira da pasta de dados.");
      aoExcluir();
    }
  };

  const comoEstaAgora = (): PromptGuardado => ({ ...prompt, ...atual.current });
  const copiarSemPreencher = async () => {
    if (await copiarTexto(campos.texto)) toast("Texto copiado como está, com os campos entre chaves.");
  };
  const copiarParaCompartilhar = async () => {
    if (await copiarTexto(promptEmTexto(comoEstaAgora()))) toast("Copiado com o nome, os campos e o texto. Cole numa conversa ou num e-mail.");
  };
  const baixar = () => {
    const nome = `nexo-prompt-${slugify(campos.titulo || "prompt")}.json`;
    salvarArquivo(new Blob([arquivoDePrompts([comoEstaAgora()])], { type: "application/json" }), nome);
    toast("Arquivo baixado. Quem recebe importa em Prompts, no menu Importar prompts.");
  };

  const [melhorar, setMelhorar] = useState(false);
  const [foco, setFoco] = useState("");
  const [comoNovo, setComoNovo] = useState(false);
  const [versoes, setVersoes] = useState(false);
  const [aba, setAba] = useState<"campos" | "conferencia">("campos");
  const [campoAberto, setCampoAberto] = useState<string | null>(null);
  const qtdCampos = useMemo(() => camposDoPrompt(campos.texto, campos.variaveis).campos.length, [campos.texto, campos.variaveis]);
  const conferencia = useMemo(() => conferirPrompt(campos.texto, limite), [campos.texto, limite]);

  return (
    <div data-slot="editor-prompt" data-modo={modo} className="flex h-full min-h-0 flex-col">
      <header className="border-b px-6 pt-3 pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Segmentado<ModoDoPrompt> valor={modo} aoMudar={(m) => { setModo(m); if (m === "usar") void gravar(); }} aria-label="Modo"
            opcoes={[{ valor: "usar", rotulo: "Usar", icone: <Play /> }, { valor: "escrever", rotulo: "Escrever", icone: <PenLine /> }]} />
          <span data-slot="situacao-prompt" data-situacao={situacao} className={cn("mr-auto ml-2 text-xs", situacao === "erro" ? "text-destructive" : "text-muted-foreground")}>
            {situacao === "salvo" ? <span className="inline-flex items-center gap-1"><Check className="size-3.5 text-sucesso" /> Salvo</span>
              : situacao === "salvando" ? "Salvando..." : situacao === "erro" ? "Não salvou. O texto continua guardado neste navegador." : "Alterações a salvar"}
          </span>
          <Button variant="ghost" size="sm" onClick={() => { setComoNovo(false); setMelhorar(true); }} disabled={!campos.texto.trim() || somenteLeitura} data-slot="melhorar-prompt">
            <WandSparkles /> Melhorar com o Copilot
          </Button>
          <Dica texto={prompt.fixado ? "Tirar do topo da lista" : "Prender no topo da lista"}>
            <Button variant="ghost" size="icon-sm" aria-label={prompt.fixado ? "Tirar do topo" : "Prender no topo"} disabled={somenteLeitura}
              onClick={() => void mudarNaHora((p) => ({ ...p, fixado: !p.fixado }))}>
              {prompt.fixado ? <PinOff /> : <Pin />}
            </Button>
          </Dica>
          <DropdownMenu>
            <Dica texto="Mais ações">
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="Mais ações do prompt" data-slot="menu-do-prompt"><Ellipsis /></Button>
              </DropdownMenuTrigger>
            </Dica>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuItem onSelect={() => void duplicar()} disabled={somenteLeitura}><CopyPlus /> Duplicar</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setVersoes(true)} data-slot="versoes-do-prompt">
                <History /> Versões anteriores{(prompt.anteriores?.length ?? 0) > 0 && <span className="ml-auto text-xs text-muted-foreground tabular-nums">{prompt.anteriores?.length}</span>}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void copiarSemPreencher()}><ClipboardCopy /> Copiar sem preencher</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void copiarParaCompartilhar()}><Share2 /> Copiar para compartilhar</DropdownMenuItem>
              <DropdownMenuItem onSelect={baixar} data-slot="baixar-prompt"><Download /> Baixar para compartilhar</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void excluir()} disabled={somenteLeitura} perigo><Trash2 /> Excluir</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {modo === "escrever" ? (
          <div className="mt-3 grid gap-2">
            <Input value={campos.titulo} onChange={(e) => mudar({ titulo: e.target.value })} disabled={somenteLeitura} placeholder="Nome do prompt. Ex.: Resumir e-mail longo"
              aria-label="Nome do prompt" className="h-9 text-sm font-medium" />
            <div className="grid gap-2 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <Input value={campos.quando} onChange={(e) => mudar({ quando: e.target.value })} disabled={somenteLeitura} placeholder="Para que serve (aparece na lista)" aria-label="Para que serve" />
              <CampoChips valor={prompt.tags} aoMudar={(tags) => void mudarNaHora((p) => ({ ...p, tags }))} sugestoes={sugestoesDeTag} placeholder="Tags" />
            </div>
          </div>
        ) : (
          <div className="mt-2.5">
            <h2 className="text-lg leading-snug font-semibold" data-slot="titulo-do-prompt">{campos.titulo || "Prompt sem nome"}</h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              {campos.quando && <span className="text-[13px]">{campos.quando}</span>}
              {prompt.tags.map((t) => <span key={t} className="rounded-md bg-muted px-1.5 py-0.5">{t}</span>)}
              {(prompt.usos ?? 0) > 0 && (
                <span className="tabular-nums">
                  Usado {prompt.usos === 1 ? "1 vez" : `${prompt.usos} vezes`}{prompt.usadoEm && `, a última em ${formatarDataHora(prompt.usadoEm)}`}
                </span>
              )}
            </p>
          </div>
        )}
      </header>

      {modo === "usar" ? (
        <PainelDeUso promptId={id} texto={campos.texto} definicoes={campos.variaveis} limite={limite} somenteLeitura={somenteLeitura}
          aoEscrever={() => setModo("escrever")} aoCopiar={() => void mudarNaHora((p) => comUso(p))} />
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_23rem]">
          <div className="flex min-h-0 flex-col overflow-y-auto px-6 pt-4 pb-6">
            <EditorDeTexto texto={campos.texto} definicoes={campos.variaveis} somenteLeitura={somenteLeitura} campoRef={campoTexto}
              aoMudarTexto={(texto) => mudar({ texto })}
              aoMudarTudo={(texto, variaveis) => mudar({ texto, variaveis })} />
          </div>
          <aside className="flex min-h-0 flex-col overflow-y-auto border-t px-4 py-3 lg:border-t-0 lg:border-l">
            <Tabs value={aba} onValueChange={(v) => setAba(v as typeof aba)} className="flex min-h-0 flex-col">
              <TabsList className="w-full">
                <TabsTrigger value="campos" className="flex-1" data-slot="aba-campos">Campos{qtdCampos > 0 && <span className="text-muted-foreground tabular-nums"> {qtdCampos}</span>}</TabsTrigger>
                <TabsTrigger value="conferencia" className="flex-1" data-slot="aba-conferencia">Conferência<span className="text-muted-foreground"> · {NOME_DO_NIVEL[conferencia.nivel]}</span></TabsTrigger>
              </TabsList>
              <TabsContent value="campos" className="mt-3">
                <PainelDeCampos texto={campos.texto} definicoes={campos.variaveis} somenteLeitura={somenteLeitura} aberto={campoAberto} aoAbrir={setCampoAberto}
                  aoMudar={(texto, variaveis) => mudar({ texto, variaveis })} />
              </TabsContent>
              <TabsContent value="conferencia" className="mt-3">
                <PainelConferencia texto={campos.texto} c={conferencia} aoAcrescentar={(t) => mudar({ texto: t })} somenteLeitura={somenteLeitura} />
              </TabsContent>
            </Tabs>
          </aside>
        </div>
      )}

      <PromptModal
        aberto={melhorar}
        fechar={() => setMelhorar(false)}
        titulo="Melhorar com o Copilot"
        explicacao="O Copilot reescreve o prompt seguindo as boas práticas e explica o que mudou. Os campos vão junto, com o tipo de cada um. Você vê a diferença antes de trocar."
        antes={
          <div className="mb-3 grid gap-1.5">
            <Label htmlFor="foco-da-melhoria">O que melhorar</Label>
            <Seletor id="foco-da-melhoria" valor={foco} aoMudar={setFoco} opcoes={FOCOS_DA_MELHORIA.map((f) => ({ valor: f.valor, rotulo: f.rotulo }))} aria-label="O que melhorar" className="max-w-sm" />
          </div>
        }
        prompt={melhorar ? promptMelhorar(campos.texto, campos.quando, campos.variaveis, foco) : ""}
        rotuloSalvar={comoNovo ? "Guardar como novo prompt" : "Usar o melhorado"}
        placeholder="Cole a resposta do Copilot (inteira, ou só o prompt do bloco de código)..."
        analisar={(resposta) => {
          const m = lerMelhoria(resposta, campos.texto);
          const igual = m.texto === campos.texto;
          return {
            podeSalvar: !!m.texto && !igual,
            conteudo: <PreviaDaMelhoria antes={campos.texto} m={m} igual={igual} comoNovo={comoNovo} aoMudarComoNovo={setComoNovo} />,
          };
        }}
        aoSalvarResposta={async (resposta) => {
          const m = lerMelhoria(resposta, campos.texto);
          if (!m.texto) return false;
          // opções escritas no nome ({{tom: a | b}}) viram campos de escolha, sem passar por cima dos que já existem
          const ex = extrairOpcoesDoTexto(m.texto, campos.variaveis);
          if (comoNovo) {
            const agora = agoraISO();
            const novo = normalizarPromptGuardado({
              id: novoId("pr"), titulo: `${campos.titulo || "Prompt"} (melhorado)`, quando: campos.quando, texto: ex.texto, variaveis: ex.variaveis, tags: prompt.tags, criadoEm: agora, atualizadoEm: agora,
            });
            const ok = await salvarPrompts((items) => [novo, ...items]);
            if (ok) {
              toast("Guardado como um prompt novo. Este ficou como estava.");
              aoAbrir(novo.id, "escrever");
            }
            return ok;
          }
          const ok = await trocarTexto(ex.texto, "Melhorado com o Copilot", ex.variaveis);
          if (ok) toast("Prompt melhorado. O texto de antes está em Versões anteriores.");
          return ok;
        }}
        className="max-w-[860px]"
      />

      <JanelaVersoes aberta={versoes} fechar={() => setVersoes(false)} prompt={prompt} textoAtual={campos.texto} somenteLeitura={somenteLeitura}
        aoRestaurar={async (texto) => {
          const ok = await trocarTexto(texto, "Antes de restaurar uma versão");
          if (ok) {
            toast("Versão restaurada. O texto que estava antes também ficou guardado.");
            setVersoes(false);
          }
        }} />
    </div>
  );
}

/** O que falta pelas boas práticas, com o porquê de cada item e o trecho pronto para acrescentar. */
function PainelConferencia({ texto, c, aoAcrescentar, somenteLeitura }: {
  texto: string; c: ReturnType<typeof conferirPrompt>; aoAcrescentar: (t: string) => void; somenteLeitura: boolean;
}) {
  const [aberto, setAberto] = useState<string | null>(null);
  if (!texto.trim())
    return <p className="text-xs leading-relaxed text-muted-foreground">Escreva o prompt e a conferência mostra o que ajudaria a resposta a sair melhor: papel, contexto, tarefa, formato, limites e o que fazer na dúvida.</p>;
  return (
    <div data-slot="conferencia-do-prompt" className="flex flex-col gap-2.5">
      <div data-slot="nota-do-prompt" data-nivel={c.nivel} className="flex items-center gap-2.5">
        <Progress valor={c.nota} className="h-1.5 flex-1" />
        <span className="text-xs font-medium tabular-nums">{NOME_DO_NIVEL[c.nivel]}</span>
      </div>
      {c.avisos.map((a) => <p key={a} className="text-xs leading-snug text-alerta">{a}</p>)}
      <ul className="flex flex-col">
        {c.itens.map((i) => (
          <li key={i.id} data-slot="item-conferencia" data-ok={i.ok || undefined} data-item={i.id} className="border-b py-1.5 last:border-b-0">
            <button type="button" onClick={() => setAberto(aberto === i.id ? null : i.id)} aria-expanded={aberto === i.id}
              className="flex w-full items-center gap-2 rounded-md text-left text-[13px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35">
              {i.ok ? <CircleCheck className="size-4 shrink-0 text-sucesso" aria-label="Tem" /> : <CircleAlert className="size-4 shrink-0 text-muted-foreground" aria-label="Falta" />}
              <span className={cn("min-w-0 flex-1", i.ok && "text-muted-foreground")}>{i.titulo}</span>
            </button>
            {aberto === i.id && (
              <div className="mt-1 ml-6 flex flex-col gap-1.5">
                <p className="text-xs leading-relaxed text-muted-foreground">{i.porque}</p>
                {!i.ok && !somenteLeitura && (
                  <Button size="sm" variant="outline" className="self-start" onClick={() => aoAcrescentar(comTrecho(texto, i))} data-slot="acrescentar-trecho">
                    <Plus /> Acrescentar {i.onde === "inicio" ? "no começo" : "no fim"}
                  </Button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs leading-snug text-muted-foreground">É um guia, não uma regra: um prompt curto e certeiro pode não precisar de tudo.</p>
    </div>
  );
}

function PreviaDaMelhoria({ antes, m, igual, comoNovo, aoMudarComoNovo }: {
  antes: string; m: ReturnType<typeof lerMelhoria>; igual: boolean; comoNovo: boolean; aoMudarComoNovo: (v: boolean) => void;
}) {
  if (!m.texto) return <p role="alert" className="text-xs text-destructive">Não achei o prompt na resposta. Cole a resposta inteira do Copilot, ou só o texto do bloco de código.</p>;
  if (igual) return <p className="text-xs text-muted-foreground">O prompt da resposta é igual ao de agora.</p>;
  return (
    <div data-slot="previa-melhoria" className="flex flex-col gap-2.5">
      {m.variaveisPerdidas.length > 0 && (
        <p role="alert" className="text-xs text-alerta">
          O Copilot tirou {m.variaveisPerdidas.length === 1 ? "o campo" : "os campos"} {m.variaveisPerdidas.map((v) => `{{${v}}}`).join(", ")}. Confira antes de usar.
        </p>
      )}
      {m.mudancas.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-medium">O que mudou</p>
          <ul className="list-disc pl-5 text-xs leading-relaxed text-muted-foreground">{m.mudancas.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </div>
      )}
      {m.perguntas.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-medium">O Copilot perguntou</p>
          <ul className="list-disc pl-5 text-xs leading-relaxed text-muted-foreground">{m.perguntas.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </div>
      )}
      <div className="max-h-[30vh] overflow-y-auto">
        <Comparacao antes={{ titulo: "", texto: antes }} depois={{ titulo: "", texto: m.texto }} rotulo="no melhorado" />
      </div>
      <CampoSwitch marcado={comoNovo} aoMudar={aoMudarComoNovo}>Guardar como um prompt novo, sem mexer neste</CampoSwitch>
    </div>
  );
}

function JanelaVersoes({ aberta, fechar, prompt, textoAtual, aoRestaurar, somenteLeitura }: {
  aberta: boolean; fechar: () => void; prompt: PromptGuardado; textoAtual: string; aoRestaurar: (texto: string) => void; somenteLeitura: boolean;
}) {
  const versoes = prompt.anteriores ?? [];
  const [i, setI] = useState(0);
  useEffect(() => { if (aberta) setI(0); }, [aberta]);
  const v = versoes[i];
  return (
    <Modal titulo="Versões anteriores" descricao="Como o texto estava antes de cada troca grande (melhorar com o Copilot, restaurar). Ficam as 10 mais recentes." aberto={aberta} fechar={fechar} largo
      rodape={<>
        <Button variant="ghost" onClick={fechar}>Fechar</Button>
        {v && <Button onClick={() => aoRestaurar(v.texto)} disabled={somenteLeitura || v.texto === textoAtual} data-slot="restaurar-versao-prompt"><RotateCcw /> Restaurar esta versão</Button>}
      </>}>
      {!versoes.length ? (
        <p className="text-[13px] text-muted-foreground">Ainda não há versões. Quando você troca o texto pelo Melhorar com o Copilot, o de antes fica guardado aqui.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-[14rem_minmax(0,1fr)]">
          <ul className="flex flex-col gap-0.5">
            {versoes.map((x, k) => (
              <li key={k}>
                <button type="button" onClick={() => setI(k)} data-ativo={k === i || undefined}
                  className={cn("w-full rounded-md px-2.5 py-1.5 text-left text-[13px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35", k === i ? "bg-accent" : "hover:bg-accent/60")}>
                  <span className="block tabular-nums">{formatarDataHora(x.em)}</span>
                  <span className="block truncate text-xs text-muted-foreground">{x.motivo || "Troca do texto"}</span>
                </button>
              </li>
            ))}
          </ul>
          {v && <div className="min-w-0"><Comparacao antes={{ titulo: "", texto: v.texto }} depois={{ titulo: "", texto: textoAtual }} rotulo="de lá para cá" /></div>}
        </div>
      )}
    </Modal>
  );
}
