"use client";

// Escrever um prompt (3.30): o texto num campo que pinta os {{campos}} por trás do que se digita (o texto
// continua sendo só texto), a lista que abre ao digitar {{ com os campos que já existem, e a barra com Inserir
// campo (nome, tipo e opções) e Inserir bloco (as partes de um bom prompt, prontas). O que é inserido pelo app
// entra pelo "inserir texto" do navegador, então Ctrl Z desfaz como se tivesse sido digitado.

import { type KeyboardEvent, useMemo, useRef, useState } from "react";
import { Braces, ChevronDown, ListPlus, Plus, Puzzle } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { Button } from "@/components/ui/button";
import { CampoChips } from "@/components/ui/chips";
import { CampoSwitch, Label } from "@/components/ui/controles";
import { Flutuante } from "@/components/ui/flutuante";
import { Input, Textarea } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Seletor } from "@/components/ui/select";
import {
  BLOCOS_DE_PROMPT, type BlocoDePrompt, TIPOS_DE_CAMPO, VARIAVEIS_AUTOMATICAS, camposDoPrompt, campoSendoDigitado, comBloco, comDefinicao, marcasDoTexto, nomeDeVariavel,
} from "@/lib/biblioteca-prompts";
import { type DefinicaoDeVariavel, TIPOS_DE_VARIAVEL, type TipoDeVariavel, chaveDaVariavel, semAcento } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { IconeDoTipo, retanguloDoCursor } from "./pecas";

/**
 * Troca o texto do campo pelo "inserir texto" do navegador, para o Ctrl Z desfazer de uma vez. Onde o navegador não
 * deixa, quem chama recebe false e troca o texto pelo estado (o desfazer do navegador não pega, mas nada se perde).
 */
function trocarComDesfazer(el: HTMLTextAreaElement, novo: string, cursor: number): boolean {
  el.focus();
  el.setSelectionRange(0, el.value.length);
  let ok = false;
  try {
    ok = document.execCommand("insertText", false, novo);
  } catch {
    ok = false;
  }
  if (ok && el.value === novo) {
    el.setSelectionRange(cursor, cursor);
    return true;
  }
  return false;
}

export function EditorDeTexto({ texto, definicoes, aoMudarTexto, aoMudarTudo, somenteLeitura, campoRef }: {
  texto: string;
  definicoes: DefinicaoDeVariavel[];
  aoMudarTexto: (texto: string) => void;
  /** O texto e os campos juntos (inserir um campo ou um bloco). */
  aoMudarTudo: (texto: string, definicoes: DefinicaoDeVariavel[]) => void;
  somenteLeitura: boolean;
  campoRef: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const marcas = useMemo(() => marcasDoTexto(texto, definicoes), [texto, definicoes]);
  const { campos } = useMemo(() => camposDoPrompt(texto, definicoes), [texto, definicoes]);

  // ---- a lista do {{ ----
  const [digitando, setDigitando] = useState<{ inicio: number; busca: string } | null>(null);
  const [indice, setIndice] = useState(0);
  const cursor = useRef<DOMRect | null>(null);
  const opcoes = useMemo(() => {
    if (!digitando) return [];
    const q = semAcento(digitando.busca);
    const vistos = new Set<string>();
    const lista: { nome: string; chave: string; tipo: TipoDeVariavel | "automatica"; detalhe: string; novo?: boolean }[] = [];
    for (const c of campos) {
      if (vistos.has(c.chave)) continue;
      vistos.add(c.chave);
      lista.push({ nome: c.nome, chave: c.chave, tipo: c.def.tipo, detalhe: TIPOS_DE_CAMPO[c.def.tipo].nome });
    }
    for (const d of definicoes) {
      if (vistos.has(d.chave)) continue;
      vistos.add(d.chave);
      lista.push({ nome: d.rotulo || d.chave, chave: d.chave, tipo: d.tipo, detalhe: `${TIPOS_DE_CAMPO[d.tipo].nome}, fora do texto` });
    }
    for (const [chave, a] of Object.entries(VARIAVEIS_AUTOMATICAS)) {
      if (vistos.has(chave)) continue;
      lista.push({ nome: a.nome, chave, tipo: "automatica", detalhe: `Sozinho: ${a.descricao}` });
    }
    const filtrada = lista.filter((o) => !q || semAcento(o.nome).includes(q) || o.chave.includes(q)).slice(0, 12);
    const nome = nomeDeVariavel(digitando.busca);
    if (nome && !lista.some((o) => o.chave === chaveDaVariavel(nome))) filtrada.push({ nome, chave: chaveDaVariavel(nome), tipo: "texto", detalhe: "Campo novo", novo: true });
    return filtrada;
  }, [digitando, campos, definicoes]);
  const listaAberta = !!digitando && opcoes.length > 0;

  const conferirDigitacao = (el: HTMLTextAreaElement) => {
    if (el.selectionStart !== el.selectionEnd) return setDigitando(null);
    const d = campoSendoDigitado(el.value.slice(0, el.selectionStart));
    if (d) cursor.current = retanguloDoCursor(el);
    setDigitando((antes) => {
      if (!d) return null;
      if (!antes || antes.busca !== d.busca) setIndice(0);
      return d;
    });
  };

  const escolher = (nome: string) => {
    const el = campoRef.current;
    if (!el || !digitando) return;
    const fim = el.selectionStart;
    const depois = el.value.slice(fim);
    const fecha = depois.startsWith("}}") ? 2 : 0;
    const trecho = `{{${nome}}}`;
    const novo = el.value.slice(0, digitando.inicio) + trecho + depois.slice(fecha);
    const pos = digitando.inicio + trecho.length;
    setDigitando(null);
    if (!trocarComDesfazer(el, novo, pos)) {
      aoMudarTexto(novo);
      requestAnimationFrame(() => { el.focus(); el.setSelectionRange(pos, pos); });
    }
  };

  const aoTeclar = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!listaAberta) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setIndice((i) => (i + 1) % opcoes.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setIndice((i) => (i <= 0 ? opcoes.length - 1 : i - 1)); }
    else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); escolher(opcoes[Math.min(indice, opcoes.length - 1)].nome); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setDigitando(null); }
  };

  // ---- inserir pelo app (campo, bloco) ----
  const inserir = (calcular: (texto: string, inicio: number, fim: number) => { texto: string; cursor: number; variaveis?: DefinicaoDeVariavel[] }) => {
    const el = campoRef.current;
    const inicio = el?.selectionStart ?? texto.length;
    const fim = el?.selectionEnd ?? texto.length;
    const r = calcular(texto, inicio, fim);
    const defs = r.variaveis ?? definicoes;
    if (el && trocarComDesfazer(el, r.texto, r.cursor)) {
      if (r.variaveis) aoMudarTudo(r.texto, defs);
    } else {
      aoMudarTudo(r.texto, defs);
      requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(r.cursor, r.cursor); });
    }
  };

  const selecionado = () => {
    const el = campoRef.current;
    return el && el.selectionEnd > el.selectionStart ? el.value.slice(el.selectionStart, el.selectionEnd) : "";
  };

  return (
    <div className="flex shrink-0 grow flex-col">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <InserirCampo desabilitado={somenteLeitura} existentes={campos.map((c) => c.chave)} trechoSelecionado={selecionado}
          aoInserir={(def, nome, usarSelecao) =>
            inserir((t, a, b) => {
              const trecho = `{{${nome}}}`;
              const sel = t.slice(a, b);
              const comPadrao = usarSelecao && sel.trim() && !def.padrao ? { ...def, padrao: sel.trim() } : def;
              return { texto: t.slice(0, a) + trecho + t.slice(b), cursor: a + trecho.length, variaveis: comDefinicao(definicoes, comPadrao) };
            })} />
        <InserirBloco desabilitado={somenteLeitura} aoInserir={(b) => inserir((t, a, z) => comBloco(t, definicoes, b, a, z))} />
        <span className="ml-auto text-xs text-muted-foreground tabular-nums" data-slot="contagem-do-texto">
          {campos.length === 1 ? "1 campo" : `${campos.length} campos`} · {texto.length.toLocaleString("pt-BR")} caracteres
        </span>
      </div>
      <div data-slot="editor-de-texto-prompt" className="relative shrink-0 rounded-md bg-card dark:bg-input/20">
        <div aria-hidden data-slot="destaque-do-texto"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-md border border-transparent px-3 py-2.5 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap break-words text-transparent">
          {marcas.map((m, i) =>
            m.t === "texto" ? <span key={i}>{m.v}</span>
              : m.t === "aberta" ? <span key={i} className="rounded-[3px] bg-alerta/25 ring-2 ring-alerta/25">{m.v}</span>
                : <span key={i} className={cn("rounded-[3px] [box-decoration-break:clone]", m.t === "automatica" ? "bg-muted-foreground/15 ring-2 ring-muted-foreground/15" : "bg-primary/15 ring-2 ring-primary/15")}>{m.v}</span>,
          )}
          {"​"}
        </div>
        <Textarea
          ref={campoRef}
          data-slot="texto-do-prompt"
          value={texto}
          onChange={(e) => { aoMudarTexto(e.target.value); conferirDigitacao(e.target); }}
          onSelect={(e) => conferirDigitacao(e.currentTarget)}
          onKeyDown={aoTeclar}
          onBlur={() => setDigitando(null)}
          disabled={somenteLeitura}
          spellCheck
          rows={18}
          placeholder={"Escreva o prompt. O que muda a cada uso vira um campo: digite {{ e o nome, como {{nome do squad}}.\n\nDica: comece pelo papel (Aja como...), depois o contexto, a tarefa e o formato da resposta. A Conferência ao lado ajuda, e Inserir bloco traz cada parte pronta."}
          aria-label="Texto do prompt"
          className="relative max-h-none min-h-[24rem] bg-transparent px-3 py-2.5 font-mono text-[12.5px] leading-relaxed dark:bg-transparent"
        />
        <Flutuante aberto={listaAberta} ancora={() => cursor.current} largura={280} alturaMaxima={300} distancia={6} role="listbox" aria-label="Campos" data-slot="lista-de-campos">
          <p className="px-2 pt-1 pb-1.5 text-xs text-muted-foreground sem-selecao">Campos (Enter escolhe, Esc fecha)</p>
          {opcoes.map((o, i) => (
            <div key={`${o.chave}-${o.novo ? "n" : ""}`} role="option" aria-selected={i === indice} data-campo={o.chave}
              onMouseDown={(e) => { e.preventDefault(); escolher(o.nome); }} onMouseEnter={() => setIndice(i)}
              className={cn("flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] sem-selecao", i === indice && "bg-accent text-accent-foreground")}>
              {o.novo ? <Plus className="size-3.5 shrink-0" /> : <IconeDoTipo tipo={o.tipo} className="text-muted-foreground" />}
              <span className="min-w-0 flex-1 truncate">{o.novo ? <>Criar <strong>{`{{${o.nome}}}`}</strong></> : o.nome}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{o.detalhe}</span>
            </div>
          ))}
        </Flutuante>
      </div>
    </div>
  );
}

const OPCOES_DE_TIPO = TIPOS_DE_VARIAVEL.map((t) => ({
  valor: t,
  rotulo: <span className="inline-flex items-center gap-2"><IconeDoTipo tipo={t} className="text-muted-foreground" />{TIPOS_DE_CAMPO[t].nome}</span>,
}));

/** Um campo novo: nome, tipo e, quando é escolha, as opções. O trecho selecionado no texto vira o valor inicial. */
function InserirCampo({ aoInserir, existentes, desabilitado, trechoSelecionado }: {
  aoInserir: (def: DefinicaoDeVariavel, nome: string, usarSelecao: boolean) => void; existentes: string[]; desabilitado: boolean; trechoSelecionado: () => string;
}) {
  const { toast } = useNexo();
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<TipoDeVariavel>("texto");
  const [opcoes, setOpcoes] = useState<string[]>([]);
  const [obrigatoria, setObrigatoria] = useState(false);
  const [selecao, setSelecao] = useState("");
  const [usarSelecao, setUsarSelecao] = useState(true);
  const comOpcoes = tipo === "escolha" || tipo === "varias";
  const limpo = nomeDeVariavel(nome);
  const jaExiste = !!limpo && existentes.includes(chaveDaVariavel(limpo));

  const confirmar = () => {
    if (!limpo) return;
    if (comOpcoes && opcoes.length < 2) {
      toast("Uma escolha precisa de pelo menos duas opções.", "erro");
      return;
    }
    const def: DefinicaoDeVariavel = { chave: chaveDaVariavel(limpo), tipo, ...(comOpcoes ? { opcoes } : {}), ...(obrigatoria ? { obrigatoria: true } : {}) };
    if (tipo === "sim_nao") Object.assign(def, { seSim: "Sim", seNao: "Não" });
    aoInserir(def, limpo, usarSelecao && !!selecao && tipo !== "sim_nao" && tipo !== "tarefa" && tipo !== "pagina");
    setAberto(false);
    setNome("");
    setOpcoes([]);
    setObrigatoria(false);
    setTipo("texto");
  };

  return (
    <Popover open={aberto} onOpenChange={(a) => { if (a) { setSelecao(trechoSelecionado()); setUsarSelecao(true); } setAberto(a); }}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" disabled={desabilitado} data-slot="inserir-campo"><Braces /> Inserir campo</Button>
      </PopoverTrigger>
      <PopoverContent className="w-[22rem]" onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).querySelector<HTMLInputElement>("input")?.focus(); }}
        onCloseAutoFocus={(e) => e.preventDefault()}>
        <div className="flex flex-col gap-3" onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT" && !(e.target as HTMLElement).closest("[data-slot=campo-chips]")) { e.preventDefault(); confirmar(); } }}>
          <div className="grid gap-1.5">
            <Label htmlFor="nome-campo-novo">Nome do campo</Label>
            <Input id="nome-campo-novo" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: nome do squad" />
            {jaExiste && <p className="text-xs text-muted-foreground">Já existe um campo com esse nome: entra mais um lugar para o mesmo valor.</p>}
          </div>
          <div className="grid gap-1.5">
            <Label>Tipo</Label>
            <Seletor valor={tipo} aoMudar={(v) => setTipo(v as TipoDeVariavel)} opcoes={OPCOES_DE_TIPO} aria-label="Tipo do campo" />
            <p className="text-xs leading-snug text-muted-foreground">{TIPOS_DE_CAMPO[tipo].explicacao}</p>
          </div>
          {comOpcoes && (
            <div className="grid gap-1.5">
              <Label>Opções</Label>
              <CampoChips valor={opcoes} aoMudar={setOpcoes} placeholder="Digite uma opção e Enter" />
            </div>
          )}
          {selecao && tipo !== "sim_nao" && tipo !== "tarefa" && tipo !== "pagina" && (
            <CampoSwitch marcado={usarSelecao} aoMudar={setUsarSelecao}>
              O trecho selecionado (“{selecao.length > 40 ? `${selecao.slice(0, 40)}...` : selecao}”) vira o valor inicial
            </CampoSwitch>
          )}
          <CampoSwitch marcado={obrigatoria} aoMudar={setObrigatoria}>Obrigatório para copiar</CampoSwitch>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setAberto(false)}>Cancelar</Button>
            <Button size="sm" onClick={confirmar} disabled={!limpo} data-slot="confirmar-campo"><Plus /> Inserir no texto</Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** As partes de um bom prompt, prontas para pôr no cursor. */
function InserirBloco({ aoInserir, desabilitado }: { aoInserir: (b: BlocoDePrompt) => void; desabilitado: boolean }) {
  const secoes = BLOCOS_DE_PROMPT.filter((b) => b.bloco);
  const frases = BLOCOS_DE_PROMPT.filter((b) => !b.bloco);
  const item = (b: BlocoDePrompt) => (
    <DropdownMenuItem key={b.id} data-bloco={b.id} onSelect={() => aoInserir(b)} className="items-start">
      {b.variaveis?.[0] ? <IconeDoTipo tipo={b.variaveis[0].tipo} className="mt-0.5 text-muted-foreground" /> : <Puzzle className="mt-0.5 text-muted-foreground" />}
      <span className="min-w-0">
        <span className="block text-[13px]">{b.nome}</span>
        <span className="block text-xs leading-snug text-muted-foreground">{b.descricao}</span>
      </span>
    </DropdownMenuItem>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={desabilitado} data-slot="inserir-bloco"><ListPlus /> Inserir bloco <ChevronDown className="opacity-60" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-80" align="start">
        <DropdownMenuLabel>Seções</DropdownMenuLabel>
        {secoes.map(item)}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Frases</DropdownMenuLabel>
        {frases.map(item)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
