"use client";

// Usar um prompt (3.30): à esquerda, um campo de verdade para cada {{variável}} (texto, texto longo, escolha,
// várias opções, número, data, sim ou não, tarefa e página do Nexo); à direita, o prompt como vai ficar, com o que
// foi preenchido destacado (clicar leva ao campo). Copiar respeita os campos obrigatórios e o limite do Copilot.
// O que foi preenchido volta na próxima vez (lib/rascunhos.ts, 14 dias).

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ClipboardPaste, Eraser, Minus, PenLine, Plus, X } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { copiarTexto } from "@/components/comum";
import { tarefasParaEscolher } from "@/components/links/SeletorDeTarefas";
import { CopiarPrompt } from "@/components/tarefa/CopiarPrompt";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/command";
import { Switch } from "@/components/ui/controles";
import { SeletorData } from "@/components/ui/data";
import { Kbd } from "@/components/ui/diversos";
import { Input, Textarea } from "@/components/ui/input";
import { Seletor } from "@/components/ui/select";
import { Dica } from "@/components/ui/popover";
import {
  type CampoDoPrompt, type ContextoDoPreenchimento, type ValorDaVariavel, type ValoresDoPrompt, VARIAVEIS_AUTOMATICAS, camposDoPrompt, listaDoValor,
  obrigatoriasFaltando, pedacosDoPrompt, preencherPrompt, valorEmTexto, valorVazio, valoresIniciais,
} from "@/lib/biblioteca-prompts";
import { partesDoPrompt } from "@/lib/copilot";
import { textoDaPaginaParaPrompt, textoDaTarefaParaPrompt } from "@/lib/prompts";
import { apagarValoresDoPrompt, gravarValoresDoPrompt, lerValoresDoPrompt } from "@/lib/rascunhos";
import { type DefinicaoDeVariavel, STATUS_ABERTOS, hojeISO, nomeStatus, semAcento } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { IconeDoTipo, TextoComCampos } from "./pecas";

/** Quem monta o texto de uma tarefa ou página escolhida num campo. */
export function useResolverDoPrompt() {
  const { dados } = useNexo();
  return useCallback(
    (tipo: "tarefa" | "pagina", id: string, def: DefinicaoDeVariavel) => {
      if (!dados) return null;
      if (tipo === "tarefa") {
        const t = dados.tarefas.find((x) => x.id === id);
        if (!t) return null;
        const cat = dados.categorias.items.find((c) => c.id === t.categoriaId);
        return textoDaTarefaParaPrompt(t, cat, def.detalhe === "completo" ? "completo" : "resumo");
      }
      const p = dados.paginas?.items.find((x) => x.id === id);
      return p ? textoDaPaginaParaPrompt(p) : null;
    },
    [dados],
  );
}

export function PainelDeUso({ promptId, texto, definicoes, limite, aoCopiar, aoEscrever, somenteLeitura }: {
  promptId: string; texto: string; definicoes: DefinicaoDeVariavel[]; limite: number;
  aoCopiar: () => void; aoEscrever: () => void; somenteLeitura: boolean;
}) {
  const { toast } = useNexo();
  const resolver = useResolverDoPrompt();
  const hoje = hojeISO();
  const ctx: ContextoDoPreenchimento = useMemo(() => ({ hoje, resolver }), [hoje, resolver]);
  const { campos, automaticas } = useMemo(() => camposDoPrompt(texto, definicoes), [texto, definicoes]);

  const [valores, setValores] = useState<ValoresDoPrompt>(() => valoresIniciais(campos, hoje, lerValoresDoPrompt(promptId)));
  // os campos mudaram (o texto ou um tipo foi trocado em Escrever): quem continua guarda o valor se ainda servir
  const assinatura = campos.map((c) => `${c.chave}:${c.def.tipo}`).join("|");
  const ultima = useRef(assinatura);
  useEffect(() => {
    if (ultima.current === assinatura) return;
    ultima.current = assinatura;
    setValores((v) => valoresIniciais(campos, hoje, v));
  }, [assinatura, campos, hoje]);

  // guarda o que foi preenchido (depois de uma pausa), para a próxima vez
  const primeira = useRef(true);
  useEffect(() => {
    if (primeira.current) { primeira.current = false; return; }
    const t = setTimeout(() => gravarValoresDoPrompt(promptId, valores), 500);
    return () => clearTimeout(t);
  }, [promptId, valores]);

  const mudar = (chave: string, v: ValorDaVariavel) => setValores((x) => ({ ...x, [chave]: v }));
  const limpar = () => {
    apagarValoresDoPrompt(promptId);
    setValores(valoresIniciais(campos, hoje, {}));
    toast("Campos limpos. O que estava preenchido saiu deste navegador.");
  };

  const pronto = useMemo(() => preencherPrompt(texto, valores, ctx, definicoes), [texto, valores, ctx, definicoes]);
  const pedacos = useMemo(() => pedacosDoPrompt(texto, valores, ctx, definicoes), [texto, valores, ctx, definicoes]);
  const faltamObrigatorias = useMemo(() => obrigatoriasFaltando(texto, valores, definicoes, ctx), [texto, valores, definicoes, ctx]);
  const preenchidos = campos.filter((c) => c.def.tipo !== "sim_nao" && !valorVazio(c.def, valores[c.chave], ctx)).length;
  const contaveis = campos.filter((c) => c.def.tipo !== "sim_nao").length;
  const partes = useMemo(() => partesDoPrompt(pronto, limite), [pronto, limite]);
  const [tentou, setTentou] = useState(false);

  const elementos = useRef(new Map<string, HTMLElement>());
  const irPara = (chave: string) => {
    const el = elementos.current.get(chave);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    const alvo = el.querySelector<HTMLElement>("input, textarea, button[role=combobox], [role=radio], [role=checkbox], button[role=switch], button");
    alvo?.focus({ preventScroll: true });
  };

  const pedirObrigatorias = () => {
    setTentou(true);
    toast(`Falta preencher: ${faltamObrigatorias.map((f) => f.rotulo).join(", ")}.`, "erro");
    if (faltamObrigatorias[0]) irPara(faltamObrigatorias[0].chave);
  };

  const copiarDeUmaVez = async () => {
    if (faltamObrigatorias.length) return pedirObrigatorias();
    if (partes.length > 1) {
      toast("Este prompt passa do limite do seu Copilot: copie parte por parte nos botões.", "info");
      return;
    }
    if (!(await copiarTexto(pronto))) {
      toast("Não consegui copiar automaticamente. Selecione o texto da prévia e copie à mão.", "erro");
      return;
    }
    toast("Prompt copiado. Agora cole no Copilot.");
    aoCopiar();
  };

  return (
    <div data-slot="painel-de-uso" className="grid min-h-0 flex-1 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]"
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          void copiarDeUmaVez();
        }
      }}>
      <div className="flex min-h-0 flex-col overflow-y-auto px-6 pt-4 pb-6 esmaece-fim-y">
        {campos.length > 0 ? (
          <>
            <div className="mb-3 flex items-center gap-2">
              <p className="mr-auto text-xs text-muted-foreground tabular-nums" data-slot="campos-preenchidos">
                {contaveis ? `${preenchidos} de ${contaveis} ${contaveis === 1 ? "campo preenchido" : "campos preenchidos"}` : "Escolha as opções"}
              </p>
              <Button variant="ghost" size="sm" onClick={limpar} data-slot="limpar-campos"><Eraser /> Limpar campos</Button>
            </div>
            <div data-slot="variaveis-do-prompt" className="flex flex-col gap-5">
              {campos.map((c) => (
                <div key={c.chave} ref={(el) => { if (el) elementos.current.set(c.chave, el); else elementos.current.delete(c.chave); }}>
                  <CampoDeValor campo={c} valor={valores[c.chave]} aoMudar={(v) => mudar(c.chave, v)} ctx={ctx}
                    pedeAtencao={tentou && faltamObrigatorias.some((f) => f.chave === c.chave)} />
                </div>
              ))}
            </div>
            {automaticas.length > 0 && (
              <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
                Preenchido sozinho: {automaticas.map((a) => `{{${a.nome}}} (${VARIAVEIS_AUTOMATICAS[a.chave]?.descricao ?? a.nome})`).join(", ")}.
              </p>
            )}
          </>
        ) : (
          <div className="flex max-w-[60ch] flex-col gap-2 rounded-xl bg-muted/60 px-4 py-3">
            <p className="text-[13px] font-medium">Este prompt não tem campos: vai como está.</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              O que muda a cada uso (um nome, um texto para analisar, o tom) pode virar um campo. Em Escrever, ponha a parte entre chaves duplas, como {"{{assunto}}"}, ou use Inserir campo.
            </p>
            {!somenteLeitura && <Button variant="outline" size="sm" className="self-start" onClick={aoEscrever}><PenLine /> Escrever</Button>}
          </div>
        )}
      </div>

      <div className="flex min-h-0 flex-col border-t xl:border-t-0 xl:border-l">
        <div className="flex items-center gap-2 px-5 pt-3 pb-2">
          <p className="mr-auto text-[13px] font-semibold">Como vai ficar</p>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">{pronto.length.toLocaleString("pt-BR")} caracteres</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4 esmaece-fim-y">
          <div data-slot="previa-do-prompt" className="rounded-xl border bg-card px-4 py-3 shadow-xs dark:bg-input/20">
            <TextoComCampos pedacos={pedacos} aoClicar={irPara} vazio={<p className="text-xs text-muted-foreground">O prompt está em branco.</p>} />
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t px-5 py-3">
          {faltamObrigatorias.length > 0 ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Button data-slot="copiar-prompt-guardado" data-falta onClick={pedirObrigatorias}>Copiar para o Copilot</Button>
              <span className="text-xs text-muted-foreground">
                Falta {faltamObrigatorias.length === 1 ? "o campo" : "os campos"} {faltamObrigatorias.map((f) => `“${f.rotulo}”`).join(", ")}.
              </span>
            </div>
          ) : (
            <CopiarPrompt prompt={pronto} rotulo="Copiar para o Copilot" slot="copiar-prompt-guardado" aoCopiar={(i, n) => i === n - 1 && aoCopiar()} mostrarTamanho={false}
              extra={partes.length === 1 ? <span className="hidden text-xs text-muted-foreground sm:inline"><Kbd>Ctrl</Kbd> <Kbd>Enter</Kbd> também copia</span> : undefined} />
          )}
          {contaveis > preenchidos && faltamObrigatorias.length === 0 && (
            <p className="text-xs text-muted-foreground">O que ficar vazio vai como está, entre chaves duplas: o Copilot vê que ali faltou algo.</p>
          )}
        </div>
      </div>
    </div>
  );
}

/** Um campo do formulário de Usar, do tipo certo. */
function CampoDeValor({ campo, valor, aoMudar, ctx, pedeAtencao }: {
  campo: CampoDoPrompt; valor: ValorDaVariavel | undefined; aoMudar: (v: ValorDaVariavel) => void; ctx: ContextoDoPreenchimento; pedeAtencao: boolean;
}) {
  const { def, rotulo, chave } = campo;
  const idCampo = `campo-${semAcento(chave).replace(/[^a-z0-9]+/g, "-")}`;
  const texto = typeof valor === "string" ? valor : "";
  let controle: ReactNode;
  let acao: ReactNode = null;
  switch (def.tipo) {
    case "longo":
      controle = <Textarea id={idCampo} rows={5} value={texto} onChange={(e) => aoMudar(e.target.value)} aria-label={rotulo} placeholder={def.ajuda ? "" : `Escreva ou cole: ${rotulo}`} className="min-h-28 max-h-[55vh] text-[13px]" spellCheck />;
      acao = <ColarNoCampo aoColar={(t) => aoMudar(texto && !texto.endsWith("\n") ? `${texto}\n${t}` : texto + t)} />;
      break;
    case "escolha":
      controle = <Escolha def={def} valor={texto} aoMudar={aoMudar} rotulo={rotulo} />;
      break;
    case "varias":
      controle = <VariasOpcoes def={def} valor={listaDoValor(valor)} aoMudar={aoMudar} rotulo={rotulo} />;
      break;
    case "numero":
      controle = <Numero id={idCampo} valor={texto} aoMudar={aoMudar} rotulo={rotulo} />;
      break;
    case "data":
      controle = (
        <div className="flex flex-wrap items-center gap-2">
          <SeletorData id={idCampo} valor={/^\d{4}-\d{2}-\d{2}$/.test(texto) ? texto : texto === "hoje" ? ctx.hoje : ""} aoMudar={aoMudar} aria-label={rotulo} className="w-56" />
          {texto !== ctx.hoje && <Button variant="ghost" size="sm" onClick={() => aoMudar(ctx.hoje)}>Hoje</Button>}
        </div>
      );
      break;
    case "sim_nao": {
      const ligado = valor === true;
      const entra = valorEmTexto(def, ligado, ctx);
      controle = (
        <div className="flex flex-col gap-1.5">
          <label className="flex w-fit cursor-pointer items-center gap-2 text-[13px] sem-selecao">
            <Switch id={idCampo} checked={ligado} onCheckedChange={(v) => aoMudar(v)} aria-label={rotulo} />
            {ligado ? "Sim" : "Não"}
          </label>
          <p className="text-xs leading-snug text-muted-foreground">{entra ? <>Entra no prompt: <span className="text-foreground">“{entra}”</span></> : "Não entra nada no prompt."}</p>
        </div>
      );
      break;
    }
    case "tarefa":
      controle = <EscolherTarefa valor={texto} aoMudar={aoMudar} rotulo={rotulo} completo={def.detalhe === "completo"} />;
      break;
    case "pagina":
      controle = <EscolherPagina valor={texto} aoMudar={aoMudar} rotulo={rotulo} />;
      break;
    default:
      controle = <Input id={idCampo} value={texto} onChange={(e) => aoMudar(e.target.value)} aria-label={rotulo} placeholder={def.ajuda ? "" : rotulo} className="h-9 text-[13px]" spellCheck />;
  }
  return (
    <div data-slot="campo-de-uso" data-variavel={chave} data-tipo={def.tipo} data-atencao={pedeAtencao || undefined} className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        <IconeDoTipo tipo={def.tipo} className="text-muted-foreground" />
        <label htmlFor={idCampo} className="min-w-0 truncate text-[13px] font-medium sem-selecao">{rotulo}</label>
        {def.obrigatoria && <span className={cn("text-xs", pedeAtencao ? "font-medium text-alerta" : "text-muted-foreground")}>obrigatório</span>}
        <span className="ml-auto flex items-center gap-1">{acao}</span>
      </div>
      {def.ajuda && <p className="-mt-0.5 text-xs leading-snug text-muted-foreground">{def.ajuda}</p>}
      {controle}
    </div>
  );
}

function ColarNoCampo({ aoColar }: { aoColar: (t: string) => void }) {
  const { toast } = useNexo();
  return (
    <Dica texto="Colar o que está copiado">
      <Button variant="ghost" size="sm" data-slot="colar-no-campo" onClick={async () => {
        try {
          const t = await navigator.clipboard.readText();
          if (t) aoColar(t);
          else toast("A área de transferência está vazia.", "info");
        } catch {
          toast("O navegador não deixou ler a área de transferência. Clique no campo e use Ctrl V.", "erro");
        }
      }}><ClipboardPaste /> Colar</Button>
    </Dica>
  );
}

const pilula = (ativo: boolean) =>
  cn(
    "inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-lg border px-2.5 py-1 text-left text-[13px] transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35 sem-selecao",
    ativo ? "border-primary-solido bg-primary-solido text-primary-foreground" : "bg-card hover:border-ring/40 hover:bg-accent/50 dark:bg-input/20",
  );

/** Uma opção entre várias: pílulas quando cabem, uma lista quando são muitas; "Outra" abre um campo. */
function Escolha({ def, valor, aoMudar, rotulo }: { def: DefinicaoDeVariavel; valor: string; aoMudar: (v: string) => void; rotulo: string }) {
  const opcoes = def.opcoes ?? [];
  const daLista = opcoes.includes(valor);
  const [outra, setOutra] = useState(!!valor && !daLista);
  const campoOutra = useRef<HTMLInputElement>(null);
  const comPilulas = opcoes.length <= 7 && opcoes.every((o) => o.length <= 48);
  const escolher = (o: string) => { setOutra(false); aoMudar(valor === o && !def.obrigatoria ? "" : o); };
  if (!comPilulas) {
    const OUTRA = "\u0001outra";
    return (
      <div className="flex flex-col gap-2">
        <Seletor valor={outra ? OUTRA : daLista ? valor : ""} aoMudar={(v) => { if (v === OUTRA) { setOutra(true); aoMudar(""); setTimeout(() => campoOutra.current?.focus(), 0); } else escolher(v); }}
          opcoes={[...(def.obrigatoria ? [] : [{ valor: "", rotulo: "Nenhuma" }]), ...opcoes.map((o) => ({ valor: o, rotulo: o })), ...(def.outro ? [{ valor: OUTRA, rotulo: "Outra..." }] : [])]}
          aria-label={rotulo} placeholder="Escolha uma opção" className="h-9 max-w-md" />
        {outra && <Input ref={campoOutra} value={valor} onChange={(e) => aoMudar(e.target.value)} aria-label={`${rotulo}: outra`} placeholder="Escreva a sua opção" className="h-9 max-w-md text-[13px]" />}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div role="radiogroup" aria-label={rotulo} className="flex flex-wrap gap-1.5">
        {opcoes.map((o) => (
          <button key={o} type="button" role="radio" aria-checked={!outra && valor === o} data-opcao={o} onClick={() => escolher(o)} className={pilula(!outra && valor === o)}>{o}</button>
        ))}
        {def.outro && (
          <button type="button" role="radio" aria-checked={outra} onClick={() => { setOutra(true); if (daLista) aoMudar(""); setTimeout(() => campoOutra.current?.focus(), 0); }} className={pilula(outra)}>
            <Plus className="size-3.5" /> Outra
          </button>
        )}
      </div>
      {outra && <Input ref={campoOutra} value={valor} onChange={(e) => aoMudar(e.target.value)} aria-label={`${rotulo}: outra`} placeholder="Escreva a sua opção" className="h-9 max-w-md text-[13px]" />}
    </div>
  );
}

/** Marcar quantas quiser; com "Outra", dá para acrescentar opções próprias. */
function VariasOpcoes({ def, valor, aoMudar, rotulo }: { def: DefinicaoDeVariavel; valor: string[]; aoMudar: (v: string[]) => void; rotulo: string }) {
  const opcoes = def.opcoes ?? [];
  const proprias = valor.filter((v) => !opcoes.includes(v));
  const [nova, setNova] = useState("");
  const alternar = (o: string) => aoMudar(valor.includes(o) ? valor.filter((x) => x !== o) : [...valor, o]);
  const acrescentar = () => {
    const t = nova.trim();
    if (!t) return;
    if (!valor.some((v) => semAcento(v) === semAcento(t))) aoMudar([...valor, t]);
    setNova("");
  };
  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label={rotulo} className="flex flex-wrap gap-1.5">
        {opcoes.map((o) => (
          <button key={o} type="button" role="checkbox" aria-checked={valor.includes(o)} data-opcao={o} onClick={() => alternar(o)} className={pilula(valor.includes(o))}>
            {valor.includes(o) && <Check className="size-3.5" />}{o}
          </button>
        ))}
        {proprias.map((o) => (
          <button key={o} type="button" role="checkbox" aria-checked onClick={() => alternar(o)} className={pilula(true)} aria-label={`${o} (tirar)`}>
            {o}<X className="size-3.5" />
          </button>
        ))}
      </div>
      {def.outro && (
        <div className="flex max-w-md items-center gap-1.5">
          <Input value={nova} onChange={(e) => setNova(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); acrescentar(); } }}
            aria-label={`${rotulo}: acrescentar outra`} placeholder="Outra opção (Enter acrescenta)" className="h-8 text-[13px]" />
          <Button variant="outline" size="sm" onClick={acrescentar} disabled={!nova.trim()}><Plus /> Acrescentar</Button>
        </div>
      )}
    </div>
  );
}

function Numero({ id, valor, aoMudar, rotulo }: { id: string; valor: string; aoMudar: (v: string) => void; rotulo: string }) {
  const n = Number(valor.replace(",", "."));
  const passo = (d: number) => aoMudar(String(Math.max(0, (Number.isFinite(n) && valor.trim() ? Math.round(n) : 0) + d)));
  return (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="icon" aria-label={`Diminuir ${rotulo}`} onClick={() => passo(-1)}><Minus /></Button>
      <Input id={id} value={valor} inputMode="decimal" onChange={(e) => aoMudar(e.target.value.replace(/[^\d.,-]/g, ""))} aria-label={rotulo}
        onKeyDown={(e) => { if (e.key === "ArrowUp") { e.preventDefault(); passo(1); } else if (e.key === "ArrowDown") { e.preventDefault(); passo(-1); } }}
        className="h-8 w-24 text-center text-[13px] tabular-nums" />
      <Button variant="outline" size="icon" aria-label={`Aumentar ${rotulo}`} onClick={() => passo(1)}><Plus /></Button>
    </div>
  );
}

function EscolherTarefa({ valor, aoMudar, rotulo, completo }: { valor: string; aoMudar: (v: string) => void; rotulo: string; completo: boolean }) {
  const { dados } = useNexo();
  const opcoes = useMemo(
    () => tarefasParaEscolher(dados?.tarefas ?? []).map((t) => ({ valor: t.id, rotulo: t.titulo, detalhe: STATUS_ABERTOS.includes(t.status) ? undefined : nomeStatus(t.status) })),
    [dados?.tarefas],
  );
  return (
    <div className="flex flex-col gap-1.5">
      <Combobox valor={valor} aoMudar={aoMudar} opcoes={opcoes} placeholder="Escolher uma tarefa" buscaPlaceholder="Buscar tarefa..." vazio="Nenhuma tarefa com esse nome." aria-label={rotulo} className="h-9 max-w-md" />
      <p className="text-xs leading-snug text-muted-foreground">
        {completo ? "Entra o cabeçalho, os passos em aberto e a linha do tempo inteira." : "Entra o cabeçalho, os passos em aberto e os 8 últimos registros."}
        {valor && !opcoes.some((o) => o.valor === valor) && " A tarefa escolhida antes não existe mais."}
      </p>
    </div>
  );
}

function EscolherPagina({ valor, aoMudar, rotulo }: { valor: string; aoMudar: (v: string) => void; rotulo: string }) {
  const { dados } = useNexo();
  const opcoes = useMemo(
    () => (dados?.paginas?.items ?? []).filter((p) => !p.arquivadaEm).sort((a, b) => a.titulo.localeCompare(b.titulo, "pt-BR")).map((p) => ({ valor: p.id, rotulo: p.titulo })),
    [dados?.paginas?.items],
  );
  return (
    <div className="flex flex-col gap-1.5">
      <Combobox valor={valor} aoMudar={aoMudar} opcoes={opcoes} placeholder="Escolher uma página" buscaPlaceholder="Buscar página..." vazio="Nenhuma página com esse nome." aria-label={rotulo} className="h-9 max-w-md" />
      <p className="text-xs leading-snug text-muted-foreground">Entra o texto da página (as imagens viram só uma menção).</p>
    </div>
  );
}
