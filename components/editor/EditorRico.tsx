"use client";

// Editor de texto rico do Nexo, no estilo "blocos": digite "/" para escolher o bloco, use os atalhos de
// Markdown ("# ", "- ", "[] ", "> ", "```"), cole ou arraste imagens, monte tabelas e listas de tarefas.
// O valor é sempre uma string em Markdown (lib/texto-rico.ts explica o formato e a segurança).
//
// Imagens: colar (Ctrl V), arrastar ou escolher. O arquivo vai para a pasta de dados (arquivos/AAAA/...) pela
// mesma rota dos anexos e o texto guarda só o caminho. Nada é buscado de fora.
// Desenho SVG (3.31): o arquivo .svg entra como as outras imagens, e o código de um SVG colado como texto vira
// desenho (com "Deixar como código" no aviso). O menu "/" tem "Desenho SVG", com prévia (JanelaSvg.tsx).
//
// Citar: "@" (tarefa, página, pessoa, folha, categoria, link do banco), "[[" (página) e, desde a 3.25, "#" (links e
// documentos, os da tarefa do texto primeiro, com "Novo link" para guardar no banco e citar de uma vez).

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Editor, Range } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { exitSuggestion } from "@tiptap/suggestion";
import { toast as sonner } from "sonner";
import {
  AtSign, Bold, CalendarDays, ChevronsUpDown, Hash, Plus, CircleAlert, CircleCheckBig, CircleHelp, Clock, Code, ExternalLink, FilePlus2, FileText, Heading1, Heading2, Heading3, ImagePlus, Info, Italic, Lightbulb,
  Link2, Link2Off, List, ListChecks, ListOrdered, ListTodo, ListTree, Minus, OctagonAlert, Paperclip, PenTool, Pilcrow, Quote, Redo2, Shapes, SquareCode, StickyNote, Strikethrough, Table2, Trash2,
  TriangleAlert, Undo2, UserRound, Workflow, type LucideIcon,
} from "lucide-react";
import { LinkForm } from "@/components/LinkForm";
import { useNexo } from "@/components/Provider";
import { abrirArquivo } from "@/components/VisorDeArquivo";
import { abrirImagem } from "@/components/VisorDeImagem";
import { Button } from "@/components/ui/button";
import { Flutuante } from "@/components/ui/flutuante";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { Dica, Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { aberta } from "@/lib/lembretes";
import { type CitavelDeLink, hrefDoLink, linkDoDigitado, linksParaCitar, nomeDaFolha } from "@/lib/links";
import { nomesConhecidos } from "@/lib/pessoas";
import { paginaNova } from "@/lib/paginas";
import { MODELOS_DE_DIAGRAMA } from "@/lib/mermaid";
import { LINGUAGENS, NOMES_DE_LINGUAGEM } from "@/lib/realce";
import { ehArquivoSvg, pareceSvg } from "@/lib/svg";
import { anexoDoSrc, hrefInterno, linkInterno, linkPermitido, srcDoAnexo, urlDoAnexo } from "@/lib/texto-rico";
import { type LinkDoc, formatarData, hojeISO } from "@/lib/tipos";
import { nomeNaUrl } from "@/lib/visor";
import { cn } from "@/lib/utils";
import { type ItemDoMenu, type PonteDoMenu, extensoesDoEditor, linkDoEditor, pareceMarkdown } from "./extensoes";
import { JanelaSvg } from "./JanelaSvg";
import { desenhoParaEnviar } from "./svg";

const MAX_IMAGEM = 15 * 1024 * 1024;
const TIPOS_DE_IMAGEM = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml"];
const EXTENSAO: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/svg+xml": "svg" };
/** É imagem que entra no texto? (O SVG arrastado do Windows às vezes chega sem tipo: vale a extensão.) */
const ehImagemDoTexto = (f: File) => TIPOS_DE_IMAGEM.includes(f.type) || ehArquivoSvg(f);

const ICONE: Record<string, LucideIcon> = {
  texto: Pilcrow, h1: Heading1, h2: Heading2, h3: Heading3, lista: List, numerada: ListOrdered, tarefas: ListChecks, citacao: Quote,
  codigo: SquareCode, divisor: Minus, tabela: Table2, imagem: ImagePlus, pessoa: UserRound, tarefa: ListTodo, pagina: FileText, nova: FilePlus2, subpagina: FilePlus2,
  nota: Info, dica: Lightbulb, importante: CircleAlert, atencao: TriangleAlert, perigo: OctagonAlert, sucesso: CircleCheckBig, pergunta: CircleHelp, detalhes: ChevronsUpDown,
  indice: ListTree, arquivo: Paperclip, folha: StickyNote, link: Link2, documento: Paperclip, categoria: Shapes, hoje: CalendarDays, agora: Clock, citar: AtSign,
  "citar-link": Hash, "novo-link": Plus, diagrama: Workflow, svg: PenTool,
};

/** Nome de cada menu para o leitor de tela, pelo caractere que o abriu. */
const NOME_DO_MENU: Record<string, string> = { "/": "Blocos", "@": "Citar", "[": "Ligar a uma página", "#": "Links e documentos" };

/** Ícone de um link ou documento na lista do "#" e do "@". */
const iconeDoCitavel = (c: CitavelDeLink) => (c.tipo === "arquivo" ? "documento" : c.tipo === "nota" ? "folha" : c.tipo);

/** O que foi digitado, curto o bastante para caber no nome do item. */
const curto = (t: string, max = 36) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);
const MAX_ANEXO = 200 * 1024 * 1024;

const p2 = (n: number) => String(n).padStart(2, "0");
/** Print colado chega como "image.png": ganha um nome que dá para reconhecer na pasta de anexos. */
function nomeDoPrint(tipo: string) {
  const d = new Date();
  return `print-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.${EXTENSAO[tipo] ?? "png"}`;
}

/** O que quem está em volta do editor pode pedir a ele (a página de vídeo põe instantes e citações no texto). */
export interface ApiDoEditor {
  /** Põe um link no cursor (ou no fim, se o editor não está em foco). */
  inserirLink: (rotulo: string, href: string) => void;
  /** Põe um trecho em Markdown como um bloco novo. */
  inserirMarkdown: (markdown: string) => void;
}

/** O Markdown do editor como vai para o campo: sem os parágrafos vazios do fim (que ele grava como "&nbsp;"). */
const paraGuardar = (ed: Editor) => (ed.isEmpty ? "" : ed.getMarkdown().replace(/(?:\s|&nbsp;)+$/, ""));

interface EstadoMenu {
  itens: ItemDoMenu[];
  indice: number;
  /** O que foi digitado depois do caractere: mudou, a escolha com a seta recomeça. */
  consulta: string;
  /** O usuário andou com as setas: aí o Enter escolhe até um item fraco. */
  navegou: boolean;
  rotulo: string;
  /** Onde o caractere que abriu o menu está na tela (o plugin recalcula a cada chamada). */
  ancora: () => DOMRect | null;
  escolher: (i: ItemDoMenu) => void;
}

function BotaoBarra({
  dica, atalho, ativo, aoClicar, children, desabilitado, className,
}: {
  dica: string; atalho?: string; ativo?: boolean; aoClicar: () => void; children: React.ReactNode; desabilitado?: boolean; className?: string;
}) {
  return (
    <Dica texto={dica} atalho={atalho}>
      <button type="button" aria-label={dica} aria-pressed={ativo} disabled={desabilitado}
        // mousedown não pode tirar o foco (e a seleção) do texto
        onMouseDown={(e) => e.preventDefault()}
        onClick={aoClicar}
        className={cn(
          "inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/35 disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-3.5",
          ativo && "bg-accent text-primary",
          className,
        )}>
        {children}
      </button>
    </Dica>
  );
}

/** Só aparece quando a barra tem largura para tudo numa linha (o editor é um contêiner): o que tem atalho ou outro caminho. */
const SO_COM_ESPACO = "hidden @[40rem]/editor:inline-flex";

export function EditorRico({
  valor, aoMudar, placeholder = "Escreva, ou digite / para escolher um bloco", className, classeConteudo, variante = "campo", focoInicial, desabilitado, paginaAtualId, folhaAtualId, aoPronto,
  tarefaIds, textoDaTarefa, "aria-label": rotulo, "data-slot": slot = "editor-rico",
}: {
  /** Markdown. */
  valor: string;
  aoMudar: (markdown: string) => void;
  placeholder?: string;
  className?: string;
  /** Classes da área de escrita (altura mínima e máxima, tamanho da letra). */
  classeConteudo?: string;
  /**
   * "campo": caixa com borda, para formulários. "pagina": sem moldura, ocupa o espaço que tiver e rola por dentro.
   * "documento": sem moldura e sem rolagem própria (cresce com o texto); a barra gruda no topo de quem rola em volta.
   */
  variante?: "campo" | "pagina" | "documento";
  /** Página em que o editor está: página criada por "[[" ou pelo bloco "Subpágina" nasce dentro dela. */
  paginaAtualId?: string;
  /** Folha do bloco de notas em que o editor está: ela não aparece na lista de citar (não faz sentido citar a si mesma). */
  folhaAtualId?: string;
  /**
   * As tarefas de onde o texto é (a do registro; as que a página ou a folha servem): os links e documentos delas vêm
   * primeiro no "#" e no "@", e um link novo guardado pelo "#" já nasce ligado a elas.
   */
  tarefaIds?: string[];
  /** O texto é da própria tarefa (registro, reunião): a lista diz "Desta tarefa" em vez do nome dela. */
  textoDaTarefa?: boolean;
  /** Recebe a API do editor quando ele fica pronto (e null quando sai da tela). */
  aoPronto?: (api: ApiDoEditor | null) => void;
  focoInicial?: boolean;
  desabilitado?: boolean;
  "aria-label"?: string;
  "data-slot"?: string;
}) {
  const { enviarArquivo, toast, dados, salvarPaginas } = useNexo();
  // O que dá para citar com "@": páginas, tarefas (as abertas primeiro), pessoas e, desde a 3.14, links do banco,
  // folhas do bloco de notas e categorias. Lido na hora em que o menu abre.
  const dadosRef = useRef(dados);
  dadosRef.current = dados;
  const folhaAtual = useRef(folhaAtualId);
  folhaAtual.current = folhaAtualId;
  const contexto = useRef({ tarefaIds: tarefaIds ?? [], textoDaTarefa: !!textoDaTarefa });
  contexto.current = { tarefaIds: tarefaIds ?? [], textoDaTarefa: !!textoDaTarefa };
  const paginaAtual = useRef(paginaAtualId);
  paginaAtual.current = paginaAtualId;
  // links e documentos (do banco, e as páginas e folhas ligadas à tarefa), na ordem do "#": os da tarefa primeiro
  const paraCitar = () => {
    const d = dadosRef.current;
    if (!d) return [];
    return linksParaCitar(d, contexto.current.tarefaIds, { naTarefa: contexto.current.textoDaTarefa, semPagina: paginaAtual.current, semNota: folhaAtual.current });
  };
  const porLink = (rotulo: string, href: string) => (ed: Editor, r: Range) =>
    ed.chain().focus().deleteRange(r).insertContent([{ type: "text", text: rotulo, marks: [{ type: "link", attrs: { href } }] }, { type: "text", text: " " }]).run();
  const comoItem = (c: CitavelDeLink): ItemDoMenu => ({ id: c.chave, nome: c.titulo, dica: c.dica, palavras: c.palavras, icone: iconeDoCitavel(c), fazer: porLink(c.titulo, c.href) });
  const citaveis = useRef((): ItemDoMenu[] => {
    const d = dadosRef.current;
    if (!d) return [];
    const citar = (tipo: "pessoa" | "tarefa" | "pagina" | "nota" | "categoria", alvo: string, rotulo: string) => (ed: Editor, r: Range) =>
      ed.chain().focus().deleteRange(r)
        .insertContent([{ type: "text", text: rotulo, marks: [{ type: "link", attrs: { href: hrefInterno(tipo, alvo) } }] }, { type: "text", text: " " }])
        .run();
    const pessoas = nomesConhecidos(d).map((n): ItemDoMenu => ({ id: `pessoa:${n}`, nome: n, dica: "Pessoa", palavras: "pessoa", icone: "pessoa", fazer: citar("pessoa", n, `@${n}`) }));
    const tarefas = [...d.tarefas]
      .sort((a, b) => Number(aberta(b)) - Number(aberta(a)) || b.atualizadaEm.localeCompare(a.atualizadaEm))
      .map((t): ItemDoMenu => ({ id: `tarefa:${t.id}`, nome: t.titulo, dica: aberta(t) ? "Tarefa" : "Tarefa fechada", palavras: `tarefa ${t.tags.join(" ")}`, icone: "tarefa", fazer: citar("tarefa", t.id, t.titulo) }));
    const paginas = (d.paginas?.items ?? [])
      .filter((p) => !p.arquivadaEm)
      .map((p): ItemDoMenu => ({ id: `pagina:${p.id}`, nome: p.titulo || "Página sem título", dica: "Página", palavras: "pagina", icone: "pagina", fazer: citar("pagina", p.id, p.titulo || "Página sem título") }));
    // 3.14: também dá para citar o que está no banco de links (entra o endereço de verdade, ou o arquivo
    // guardado), as folhas do bloco de notas e as categorias. Os links vêm de linksParaCitar (lib/links.ts),
    // os da tarefa do texto primeiro; caminho de rede (\\servidor) fica de fora.
    const links = paraCitar().filter((c) => c.tipo === "link" || c.tipo === "arquivo").map(comoItem);
    const folhas = (d.notas?.items ?? [])
      .filter((n) => n.id !== folhaAtual.current)
      .sort((a, b) => Number(!!a.arquivadaEm) - Number(!!b.arquivadaEm) || b.atualizadaEm.localeCompare(a.atualizadaEm))
      .map((n): ItemDoMenu => ({ id: `nota:${n.id}`, nome: nomeDaFolha(n), dica: n.arquivadaEm ? "Folha arquivada" : "Folha do bloco de notas", palavras: "folha nota bloco", icone: "folha", fazer: citar("nota", n.id, nomeDaFolha(n)) }));
    const categorias = d.categorias.items
      .filter((c) => !c.arquivada)
      .map((c): ItemDoMenu => ({ id: `categoria:${c.id}`, nome: c.nome, dica: "Categoria", palavras: "categoria assunto", icone: "categoria", fazer: citar("categoria", c.id, c.nome) }));
    // intercala para todos os tipos aparecerem mesmo com a lista curta (páginas, tarefas e pessoas vêm antes)
    const grupos = [paginas, tarefas, pessoas, links, folhas, categorias];
    const out: ItemDoMenu[] = [];
    for (let i = 0; i < Math.max(...grupos.map((g) => g.length)); i++) for (const g of grupos) if (g[i]) out.push(g[i]);
    return out;
  });
  // "[[" liga a uma página; se o que foi digitado não existe, oferece criar (nasce dentro da página atual).
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const criarPaginaRef = useRef((titulo: string): string => {
    const mae = dadosRef.current?.paginas?.items.find((p) => p.id === paginaAtual.current);
    const nova = paginaNova({ titulo, paiId: mae?.id ?? null, categoriaId: mae?.categoriaId ?? null, ordem: Date.now() / 1e9 });
    void salvarPaginas((items) => [...items, nova]);
    return nova.id;
  });
  const ligar = (alvo: string, rotulo: string) => (ed: Editor, r: Range) =>
    ed.chain().focus().deleteRange(r)
      .insertContent([{ type: "text", text: rotulo, marks: [{ type: "link", attrs: { href: hrefInterno("pagina", alvo) } }] }, { type: "text", text: " " }])
      .run();
  const paginasParaLigar = useRef((): ItemDoMenu[] =>
    (dadosRef.current?.paginas?.items ?? [])
      .filter((p) => !p.arquivadaEm && p.id !== paginaAtual.current)
      .sort((a, b) => b.atualizadaEm.localeCompare(a.atualizadaEm))
      .map((p): ItemDoMenu => ({ id: `pagina:${p.id}`, nome: p.titulo || "Página sem título", dica: "Página", palavras: "pagina", icone: "pagina", fazer: ligar(p.id, p.titulo || "Página sem título") })));
  const criarAoLigar = useRef((digitado: string): ItemDoMenu[] => {
    const titulo = digitado.replace(/\]+$/, "").trim().slice(0, 200);
    const existe = (dadosRef.current?.paginas?.items ?? []).some((p) => !p.arquivadaEm && p.titulo.trim().toLowerCase() === titulo.toLowerCase());
    if (!titulo || existe) return [];
    return [{ id: "nova", nome: `Criar página “${titulo}”`, dica: "Ainda não existe: cria e liga", palavras: "", icone: "nova", fazer: (ed, r) => ligar(criarPaginaRef.current(titulo), titulo)(ed, r) }];
  });
  // "#": links e documentos. O último item guarda um link novo no banco (já ligado às tarefas do texto) e o cita
  // onde estava o "#": o formulário abre por cima e, ao salvar, o link entra no texto.
  const linksDoTexto = useRef((): ItemDoMenu[] => paraCitar().map(comoItem));
  const [novoLink, setNovoLink] = useState<{ pos: number; titulo: string; url: string } | null>(null);
  const novoLinkRef = useRef((digitado: string): ItemDoMenu[] => {
    const { titulo, url } = linkDoDigitado(digitado);
    const daTarefa = contexto.current.tarefaIds.length > 0;
    return [{
      id: "novo-link",
      nome: url ? `Guardar ${curto(url.replace(/^https?:\/\//i, ""))}` : titulo ? `Novo link «${curto(titulo, 28)}»` : "Novo link ou documento",
      dica: daTarefa ? "Guarda no banco, nesta tarefa, e cita aqui" : "Guarda no banco e cita aqui",
      palavras: "", icone: "novo-link", fraco: true,
      fazer: (ed, r) => {
        ed.chain().focus().deleteRange(r).run();
        setNovoLink({ pos: r.from, titulo, url });
      },
    }];
  });
  const caixa = useRef<HTMLDivElement>(null);
  const arquivo = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState<EstadoMenu | null>(null);
  const menuRef = useRef<EstadoMenu | null>(null);
  menuRef.current = menu;
  const emitido = useRef(valor);
  // O editor regrava o Markdown do jeito dele (escapa "[", alinha tabela). Só de abrir um texto isso já daria
  // uma "mudança". `base` guarda o texto como veio e como o editor o escreve: enquanto o conteúdo for esse,
  // o que vale é o texto original, e nada é avisado para fora.
  const base = useRef<{ original: string; doEditor: string | null }>({ original: valor, doEditor: null });
  const editorRef = useRef<Editor | null>(null);
  // callbacks sempre atuais para o que é registrado uma vez só no editor
  const acoes = useRef({ aoMudar, enviarArquivo, toast });
  acoes.current = { aoMudar, enviarArquivo, toast };

  /** Manda as imagens para a pasta de dados e põe cada uma no texto (na posição dada ou onde está o cursor). */
  async function anexar(arquivos: File[], pos?: number) {
    const ed = editorRef.current;
    if (!ed) return;
    let onde = pos;
    for (const f of arquivos) {
      if (!ehImagemDoTexto(f)) {
        acoes.current.toast("Só dá para pôr no texto imagens PNG, JPG, GIF, WebP ou SVG. Outros arquivos vão em Links e docs.", "erro");
        continue;
      }
      if (f.size > MAX_IMAGEM) {
        acoes.current.toast("Essa imagem passa de 15 MB. Recorte ou reduza antes de colar.", "erro");
        continue;
      }
      let envio: File = f;
      let alt = "";
      if (ehArquivoSvg(f)) {
        // o SVG é conferido antes de ir: se o navegador não desenha, nem vai para a pasta (lib/svg.ts)
        const d = await desenhoParaEnviar(await f.text(), f.name);
        if (!d.ok) { acoes.current.toast(`${f.name}: ${d.erro}`, "erro"); continue; }
        envio = d.arquivo;
        alt = d.titulo;
      } else if (!f.name || /^image\.[a-z]+$/i.test(f.name)) envio = new File([f], nomeDoPrint(f.type), { type: f.type });
      const r = await acoes.current.enviarArquivo(envio);
      if (!r) continue;
      const no = { type: "image", attrs: { src: srcDoAnexo(r.arquivo), alt: alt || r.nomeArquivo.replace(/\.[a-z0-9]+$/i, "") } };
      if (onde === undefined) ed.chain().focus().insertContent(no).run();
      else {
        ed.chain().focus().insertContentAt(onde, no).run();
        onde = undefined;
      }
    }
  }
  const anexarRef = useRef(anexar);
  anexarRef.current = anexar;

  /** Arquivo qualquer (PDF, planilha...): vai para a pasta de dados e entra no texto como um link para ele. */
  async function anexarArquivos(arquivos: File[]) {
    const ed = editorRef.current;
    if (!ed) return;
    for (const f of arquivos) {
      if (ehImagemDoTexto(f)) { await anexar([f]); continue; }
      if (f.size > MAX_ANEXO) { acoes.current.toast("Esse arquivo passa de 200 MB. Guarde numa pasta e ponha aqui o link para ele.", "erro"); continue; }
      const r = await acoes.current.enviarArquivo(f);
      if (!r) continue;
      ed.chain().focus().insertContent([{ type: "text", text: r.nomeArquivo, marks: [{ type: "link", attrs: { href: srcDoAnexo(r.arquivo) } }] }, { type: "text", text: " " }]).run();
    }
  }
  const anexarArquivosRef = useRef(anexarArquivos);
  anexarArquivosRef.current = anexarArquivos;

  /**
   * O código de um SVG vira um arquivo .svg na pasta de dados e entra no texto como imagem. `comVolta`: o aviso
   * oferece "Deixar como código" (quem colou um SVG para documentar o código, e não o desenho, desfaz num clique).
   */
  async function porDesenho(codigo: string, opcoes: { comVolta?: boolean; descricao?: string } = {}): Promise<boolean> {
    const ed = editorRef.current;
    if (!ed) return false;
    const d = await desenhoParaEnviar(codigo);
    if (!d.ok) { acoes.current.toast(d.erro, "erro"); return false; }
    const r = await acoes.current.enviarArquivo(d.arquivo);
    if (!r || ed.isDestroyed) return false;
    const src = srcDoAnexo(r.arquivo);
    ed.chain().focus().insertContent({ type: "image", attrs: { src, alt: opcoes.descricao || d.titulo || "Desenho" } }).run();
    if (opcoes.comVolta) {
      sonner.success(d.ajustes.length ? "O código SVG virou desenho (com um ajuste para aparecer)." : "O código SVG virou desenho.", {
        duration: 8000,
        action: { label: "Deixar como código", onClick: () => trocarPorCodigo(src, codigo) },
      });
    }
    return true;
  }
  const porDesenhoRef = useRef(porDesenho);
  porDesenhoRef.current = porDesenho;

  /** Volta o desenho recém-colado a ser o código, num bloco de código XML. O arquivo fica na pasta (sem uso). */
  function trocarPorCodigo(src: string, codigo: string) {
    const ed = editorRef.current;
    if (!ed || ed.isDestroyed) return;
    const alvo = { from: -1, to: -1 };
    ed.state.doc.descendants((n, p) => {
      if (alvo.from >= 0) return false;
      if (n.type.name === "image" && n.attrs.src === src) Object.assign(alvo, { from: p, to: p + n.nodeSize });
      return true;
    });
    if (alvo.from < 0) return;
    ed.chain().focus().insertContentAt(alvo, { type: "codeBlock", attrs: { language: "xml" }, content: [{ type: "text", text: codigo.trim() }] }).run();
  }
  const [janelaSvg, setJanelaSvg] = useState(false);
  const qualquerArquivo = useRef<HTMLInputElement>(null);

  /** Abre o destino de um link do texto: o interno navega dentro do app; anexo e link de fora abrem em outra aba. */
  const abrirHref = (bruto: string) => {
    const href = linkDoEditor(bruto);
    if (!href) return false;
    const interno = linkInterno(href);
    if (interno) routerRef.current.push(interno.rota);
    else {
      const anexo = urlDoAnexo(href);
      // anexo que dá para ver por dentro (PDF, planilha, imagem...) abre no visor, por cima do app
      if (anexo && abrirArquivo(anexo, nomeNaUrl(anexo))) return true;
      const url = anexo ?? linkPermitido(href);
      if (!url) return false;
      window.open(url, "_blank", "noopener,noreferrer");
    }
    return true;
  };
  const abrirHrefRef = useRef(abrirHref);
  abrirHrefRef.current = abrirHref;

  const itens = useMemo<ItemDoMenu[]>(() => {
    const bloco = (fn: (ed: Editor, r: Range) => void) => fn;
    const limpo = (ed: Editor, r: Range) => ed.chain().focus().deleteRange(r);
    return [
      { id: "texto", nome: "Texto", dica: "Parágrafo comum", palavras: "paragrafo normal", fazer: bloco((ed, r) => limpo(ed, r).setParagraph().run()) },
      { id: "h1", nome: "Título 1", dica: "Título grande", palavras: "titulo cabecalho h1 #", fazer: bloco((ed, r) => limpo(ed, r).setHeading({ level: 1 }).run()) },
      { id: "h2", nome: "Título 2", dica: "Título de seção", palavras: "titulo subtitulo h2 ##", fazer: bloco((ed, r) => limpo(ed, r).setHeading({ level: 2 }).run()) },
      { id: "h3", nome: "Título 3", dica: "Título pequeno", palavras: "titulo h3 ###", fazer: bloco((ed, r) => limpo(ed, r).setHeading({ level: 3 }).run()) },
      { id: "lista", nome: "Lista", dica: "Lista com marcadores", palavras: "lista marcadores topicos bullet -", fazer: bloco((ed, r) => limpo(ed, r).toggleBulletList().run()) },
      { id: "numerada", nome: "Lista numerada", dica: "1, 2, 3...", palavras: "lista numerada ordenada 1.", fazer: bloco((ed, r) => limpo(ed, r).toggleOrderedList().run()) },
      { id: "tarefas", nome: "Lista de tarefas", dica: "Itens com caixinha para marcar", palavras: "tarefas checklist afazeres todo caixa []", fazer: bloco((ed, r) => limpo(ed, r).toggleTaskList().run()) },
      { id: "citacao", nome: "Citação", dica: "Destaque do que alguém disse", palavras: "citacao quote >", fazer: bloco((ed, r) => limpo(ed, r).toggleBlockquote().run()) },
      { id: "codigo", nome: "Bloco de código", dica: "Comando, trecho de log ou de código", palavras: "codigo comando log terminal ```", fazer: bloco((ed, r) => limpo(ed, r).toggleCodeBlock().run()) },
      // diagramas Mermaid (3.29): um bloco de código "mermaid" já com um modelo; a prévia aparece embaixo dele
      ...MODELOS_DE_DIAGRAMA.map((m): ItemDoMenu => ({
        id: `diagrama-${m.id}`, nome: `Diagrama: ${m.nome}`, dica: m.dica, palavras: `diagrama mermaid desenho grafico ${m.id} ${m.nome}`, icone: "diagrama",
        fazer: bloco((ed, r) => limpo(ed, r).insertContent({ type: "codeBlock", attrs: { language: "mermaid" }, content: [{ type: "text", text: m.codigo }] }).run()),
      })),
      { id: "tabela", nome: "Tabela", dica: "3 colunas por 3 linhas, para começar", palavras: "tabela grade planilha colunas", fazer: bloco((ed, r) => limpo(ed, r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()) },
      { id: "imagem", nome: "Imagem", dica: "Escolher um arquivo (ou cole com Ctrl V)", palavras: "imagem foto print captura anexo svg", fazer: bloco((ed, r) => { limpo(ed, r).run(); arquivo.current?.click(); }) },
      { id: "svg", nome: "Desenho SVG", dica: "Colar o código de um desenho e ver antes, ou pedir ao Copilot", palavras: "svg desenho vetor icone ilustracao figura codigo copilot", fazer: bloco((ed, r) => { limpo(ed, r).run(); setJanelaSvg(true); }) },
      { id: "divisor", nome: "Divisor", dica: "Linha separando dois assuntos", palavras: "divisor linha separador ---", fazer: bloco((ed, r) => limpo(ed, r).setHorizontalRule().run()) },
      // destaques: uma citação que começa com a marca. A marca fica no texto (Markdown comum) e vira etiqueta na tela
      ...([
        ["nota", "Nota", "Informação que vale destacar", "info aviso callout destaque"],
        ["dica", "Dica", "Um jeito mais fácil ou um atalho", "tip sugestao callout destaque"],
        ["importante", "Importante", "O que não pode passar batido", "callout destaque"],
        ["atencao", "Atenção", "Cuidado com isto", "aviso warning cuidado callout destaque"],
        ["perigo", "Perigo", "Risco de perder algo ou de quebrar", "danger erro risco callout destaque"],
        ["sucesso", "Deu certo", "Como é o resultado esperado", "success ok resultado callout destaque"],
      ] as const).map(([id, nome, dica, palavras]): ItemDoMenu => ({
        id, nome: `Destaque: ${nome}`, dica, palavras,
        fazer: bloco((ed, r) => limpo(ed, r).insertContent(`[!${id.toUpperCase()}] `).setBlockquote().run()),
      })),
      { id: "detalhes", nome: "Bloco que abre e fecha", dica: "Um título que esconde o resto até clicar", palavras: "toggle recolher expandir detalhes sanfona", fazer: bloco((ed, r) => limpo(ed, r).insertContent("[!DETALHES]- ").setBlockquote().run()) },
      { id: "pergunta", nome: "Pergunta e resposta", dica: "A pergunta aparece; a resposta abre ao clicar", palavras: "faq duvida pergunta resposta", fazer: bloco((ed, r) => limpo(ed, r).insertContent("[!PERGUNTA]- ").setBlockquote().run()) },
      { id: "indice", nome: "Índice", dica: "Lista dos títulos da página, montada sozinha", palavras: "indice sumario toc titulos", fazer: bloco((ed, r) => limpo(ed, r).insertContent({ type: "paragraph", content: [{ type: "text", text: "[TOC]" }] }).run()) },
      { id: "arquivo", nome: "Arquivo", dica: "Anexa um PDF, planilha ou outro arquivo", palavras: "arquivo anexo pdf planilha documento upload", fazer: bloco((ed, r) => { limpo(ed, r).run(); qualquerArquivo.current?.click(); }) },
      // abre o menu de citar no mesmo lugar: tarefa, página, pessoa, folha, categoria ou algo do banco de links
      { id: "citar", nome: "Citar ou ligar", dica: "Tarefa, página, pessoa, folha ou link do banco", palavras: "citar mencionar ligar link tarefa pagina pessoa folha chamado @", fazer: bloco((ed, r) => limpo(ed, r).insertContent("@").run()) },
      // abre o "#": só links e documentos, os da tarefa primeiro
      { id: "citar-link", nome: "Link ou documento", dica: "Um link do banco, um arquivo, uma página ou folha da tarefa", palavras: "citar link documento arquivo chamado banco anexo url endereco #", fazer: bloco((ed, r) => limpo(ed, r).insertContent("#").run()) },
      { id: "hoje", nome: "Data de hoje", dica: "Escreve a data de hoje", palavras: "data hoje dia", fazer: bloco((ed, r) => limpo(ed, r).insertContent(`${formatarData(hojeISO())} `).run()) },
      { id: "agora", nome: "Hora de agora", dica: "Escreve a hora deste instante", palavras: "hora agora horario relogio", fazer: bloco((ed, r) => { const d = new Date(); limpo(ed, r).insertContent(`${p2(d.getHours())}:${p2(d.getMinutes())} `).run(); }) },
      // só dentro de uma página: cria uma página filha e já deixa o link para ela
      ...(paginaAtualId
        ? [{
            id: "subpagina", nome: "Subpágina", dica: "Cria uma página dentro desta e põe o link aqui", palavras: "pagina subpagina filha nova documento",
            fazer: bloco((ed, r) => ligar(criarPaginaRef.current("Nova página"), "Nova página")(ed, r)),
          }]
        : []),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!paginaAtualId]);

  // A "ponte" liga o plugin do menu "/" (que vive dentro do editor) ao estado do React que desenha a lista.
  const ponte = useRef<PonteDoMenu | null>(null);
  ponte.current = {
    abrir: (p) => ponte.current?.atualizar(p),
    atualizar: (p) => {
      if (!p.clientRect?.() || p.items.length === 0) return setMenu(null);
      setMenu((atual) => ({
        itens: p.items,
        indice: Math.min(atual?.indice ?? 0, p.items.length - 1),
        consulta: p.query,
        navegou: !!atual && atual.consulta === p.query && atual.navegou,
        rotulo: NOME_DO_MENU[p.text?.[0] ?? "/"] ?? "Blocos",
        ancora: () => p.clientRect?.() ?? null,
        escolher: (i) => p.command(i),
      }));
    },
    tecla: ({ event }) => {
      const m = menuRef.current;
      if (!m) return false;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const passo = event.key === "ArrowDown" ? 1 : -1;
        setMenu({ ...m, indice: (m.indice + passo + m.itens.length) % m.itens.length, navegou: true });
        return true;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        const item = m.itens[m.indice];
        // item fraco sem ter andado com a seta: o Enter faz o que faria sem o menu (quebrar a linha)
        if (item?.fraco && !m.navegou) {
          setMenu(null);
          return false;
        }
        m.escolher(item);
        return true;
      }
      if (event.key === "Escape") {
        setMenu(null);
        return true;
      }
      return false;
    },
    fechar: () => setMenu(null),
  };

  const editor = useEditor({
    extensions: extensoesDoEditor({
      placeholder, itens, ponte: () => ponte.current, citaveis: () => citaveis.current(),
      paginas: () => paginasParaLigar.current(), criarPagina: (q) => criarAoLigar.current(q),
      linksDoTexto: () => linksDoTexto.current(), novoLink: (q) => novoLinkRef.current(q),
    }),
    content: valor,
    contentType: "markdown",
    editable: !desabilitado,
    autofocus: focoInicial ? "end" : false,
    // a página é montada no navegador (o Shell só desenha depois de ler os dados), mas o Next ainda passa pelo servidor
    immediatelyRender: false,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        ...(rotulo ? { "aria-label": rotulo } : {}),
        "data-slot": "editor-rico-conteudo",
        class: cn("prosa min-h-24 px-3 py-2.5 text-sm outline-none", classeConteudo),
        spellcheck: "true",
      },
      handlePaste: (_view, evento) => {
        const cd = evento.clipboardData;
        if (!cd) return false;
        const imagens = Array.from(cd.files).filter((f) => f.type.startsWith("image/") || ehArquivoSvg(f));
        const outros = Array.from(cd.files).filter((f) => !f.type.startsWith("image/") && !ehArquivoSvg(f));
        const texto = cd.getData("text/plain");
        // arquivo copiado do Explorador (PDF, planilha...): vai para a pasta de dados e entra como link para ele
        if (outros.length > 0 && !texto.trim()) {
          evento.preventDefault();
          void anexarArquivosRef.current(Array.from(cd.files));
          return true;
        }
        // print ou imagem copiada (sem texto junto): vira anexo. Planilha e Word mandam texto E imagem: fica o texto.
        if (imagens.length > 0 && !texto.trim()) {
          evento.preventDefault();
          anexarRef.current(imagens);
          return true;
        }
        // o código de um desenho SVG (de um programa, de um ícone, do Copilot) vira o desenho. Dentro de um bloco de
        // código continua sendo texto: lá, quem cola quer o código.
        if (texto && pareceSvg(texto) && !editorRef.current?.isActive("codeBlock")) {
          evento.preventDefault();
          void porDesenhoRef.current(texto, { comVolta: true });
          return true;
        }
        // texto puro com cara de Markdown (resposta do Copilot copiada como texto): entra formatado
        if (texto && !cd.getData("text/html") && pareceMarkdown(texto)) {
          evento.preventDefault();
          editorRef.current?.commands.insertContent(texto, { contentType: "markdown" });
          return true;
        }
        return false;
      },
      handleDrop: (view, evento) => {
        const soltos = Array.from(evento.dataTransfer?.files ?? []);
        if (soltos.length === 0) return false;
        evento.preventDefault();
        const imagens = soltos.filter((f) => f.type.startsWith("image/") || ehArquivoSvg(f));
        const pos = view.posAtCoords({ left: evento.clientX, top: evento.clientY })?.pos;
        if (imagens.length === soltos.length) anexarRef.current(imagens, pos);
        else {
          // arquivo que não é imagem (PDF, planilha...): o cursor vai para onde foi solto e o arquivo entra como link
          if (pos !== undefined) editorRef.current?.commands.setTextSelection(pos);
          void anexarArquivosRef.current(soltos);
        }
        return true;
      },
      // Duplo clique numa imagem amplia por cima do app (um clique só seleciona, para dar para apagar ou mover)
      handleDoubleClick: (_view, _pos, evento) => {
        const alvo = evento.target as HTMLElement | null;
        if (alvo?.tagName !== "IMG") return false;
        evento.preventDefault();
        return abrirImagem(alvo.getAttribute("src") || "", alvo.getAttribute("alt") || "", alvo);
      },
      // Ctrl + clique num link abre o destino (e numa imagem, amplia) (clique simples continua pondo o cursor, para dar para editar o texto)
      handleClick: (_view, _pos, evento) => {
        if (!evento.ctrlKey && !evento.metaKey) return false;
        const alvo = evento.target as HTMLElement | null;
        if (alvo?.tagName === "IMG") {
          evento.preventDefault();
          return abrirImagem(alvo.getAttribute("src") || "", alvo.getAttribute("alt") || "", alvo);
        }
        const a = alvo?.closest?.("a[href]");
        const href = a?.getAttribute("href");
        if (!href) return false;
        evento.preventDefault();
        return abrirHrefRef.current(href);
      },
    },
    onCreate: ({ editor: ed }) => {
      if (!ed.isFocused || base.current.doEditor === null) base.current.doEditor = paraGuardar(ed);
    },
    onUpdate: ({ editor: ed }) => {
      let md = paraGuardar(ed);
      // Tabela e lista de tarefas "arrumam" o documento assim que ele é montado, antes do aviso de "criado":
      // essa primeira mexida, sem o cursor no texto, ainda é o documento como foi aberto.
      if (base.current.doEditor === null && !ed.isFocused) base.current.doEditor = md;
      // voltou a ser exatamente o que foi aberto: vale o texto original, sem a reescrita do editor
      if (md === base.current.doEditor) md = base.current.original;
      if (md === emitido.current) return;
      emitido.current = md;
      acoes.current.aoMudar(md);
    },
  });
  editorRef.current = editor;

  // Valor trocado por fora (rascunho recuperado, "descartar", outra folha): o editor acompanha, sem avisar de volta.
  useEffect(() => {
    if (!editor || valor === emitido.current) return;
    emitido.current = valor;
    editor.commands.setContent(valor, { contentType: "markdown", emitUpdate: false });
    base.current = { original: valor, doEditor: paraGuardar(editor) };
  }, [editor, valor]);

  useEffect(() => {
    editor?.setEditable(!desabilitado);
  }, [editor, desabilitado]);

  const aoProntoRef = useRef(aoPronto);
  aoProntoRef.current = aoPronto;
  useEffect(() => {
    if (!editor) return;
    aoProntoRef.current?.({
      inserirLink: (rotulo, href) => {
        const c = editor.isFocused ? editor.chain() : editor.chain().focus("end");
        c.insertContent([{ type: "text", text: rotulo, marks: [{ type: "link", attrs: { href } }] }, { type: "text", text: " " }]).run();
      },
      inserirMarkdown: (markdown) => {
        editor.chain().focus("end").insertContent(markdown, { contentType: "markdown" }).run();
      },
    });
    return () => aoProntoRef.current?.(null);
  }, [editor]);

  // Esc dentro de uma janela (components/ui/dialog.tsx): fecha o menu de blocos sem fechar a janela.
  useEffect(() => {
    if (!editor) return;
    const fechar = () => {
      if (!menuRef.current) return;
      exitSuggestion(editor.view);
      setMenu(null);
    };
    document.addEventListener("nexo:fechar-menu-editor", fechar);
    return () => document.removeEventListener("nexo:fechar-menu-editor", fechar);
  }, [editor]);

  const estado = useEditorState({
    editor,
    selector: ({ editor: ed }) =>
      ed
        ? {
            negrito: ed.isActive("bold"), italico: ed.isActive("italic"), riscado: ed.isActive("strike"), codigo: ed.isActive("code"),
            h1: ed.isActive("heading", { level: 1 }), h2: ed.isActive("heading", { level: 2 }), h3: ed.isActive("heading", { level: 3 }),
            lista: ed.isActive("bulletList"), numerada: ed.isActive("orderedList"), tarefas: ed.isActive("taskList"),
            citacao: ed.isActive("blockquote"), bloco: ed.isActive("codeBlock"), link: ed.isActive("link"), tabela: ed.isActive("table"),
            href: (ed.getAttributes("link").href as string | undefined) ?? "",
            podeDesfazer: ed.can().undo(), podeRefazer: ed.can().redo(),
            linguagem: (ed.getAttributes("codeBlock").language as string | undefined) ?? "",
          }
        : null,
  });

  const [linkAberto, setLinkAberto] = useState(false);
  const [url, setUrl] = useState("");
  const aplicarLink = () => {
    if (!editor) return;
    const bruto = url.trim();
    if (!bruto) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return setLinkAberto(false);
    }
    const href = linkPermitido(/^[a-z][a-z0-9+.-]*:/i.test(bruto) ? bruto : `https://${bruto}`);
    if (!href) return toast("Esse endereço não é aceito. Use um link que comece com http, https ou mailto.", "erro");
    const { empty } = editor.state.selection;
    // sem texto selecionado e fora de um link: o próprio endereço vira o texto
    if (empty && !estado?.link) editor.chain().focus().insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] }).run();
    else editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    setLinkAberto(false);
  };

  const c = () => editor!.chain().focus();
  const documento = variante === "documento";
  const pagina = variante === "pagina" || documento;

  // o link guardado pelo "#" entra onde estava o "#" (o texto não muda enquanto o formulário está aberto por cima)
  const citarLinkNovo = (l: LinkDoc) => {
    const ed = editorRef.current;
    const href = hrefDoLink(l);
    if (!ed || ed.isDestroyed || !novoLink) return;
    if (!href) {
      toast("Link guardado no banco. Caminho de rede não vira link no texto: o navegador não abre.", "info");
      return;
    }
    const pos = Math.max(0, Math.min(novoLink.pos, ed.state.doc.content.size));
    ed.chain().focus().insertContentAt(pos, [{ type: "text", text: l.titulo, marks: [{ type: "link", attrs: { href } }] }, { type: "text", text: " " }]).run();
  };
  const idsDoContexto = (tarefaIds ?? []).join(",");
  const inicialDoLink = useMemo(
    () => (novoLink ? { titulo: novoLink.titulo, url: novoLink.url, tarefaIds: idsDoContexto ? idsDoContexto.split(",") : [] } : undefined),
    [novoLink, idsDoContexto],
  );
  const categoriaDoContexto = (tarefaIds?.[0] && dados?.tarefas.find((t) => t.id === tarefaIds[0])?.categoriaId) || null;

  return (
    <>
    <div ref={caixa} data-slot={slot} data-variante={variante}
      className={cn(
        "editor-rico @container/editor relative flex min-w-0 flex-col",
        documento ? "" : pagina ? "h-full min-h-0" : "rounded-md border border-input bg-card shadow-xs transition-[border-color,box-shadow] duration-150 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/25 hover:border-ring/40 focus-within:hover:border-ring dark:bg-input/20",
        desabilitado && "pointer-events-none opacity-60",
        className,
      )}>
      <div data-slot="editor-barra" role="toolbar" aria-label="Formatação"
        className={cn(
          "flex shrink-0 flex-wrap items-center gap-0.5 border-b px-1.5 py-1 sem-selecao", pagina && "px-4",
          documento && "sticky top-0 z-20 -mx-2 rounded-lg border bg-background/95 px-1.5 shadow-xs backdrop-blur-sm",
        )}>
        {/* desfazer, refazer e anexar só entram quando cabem na mesma linha: os três têm outro caminho (Ctrl Z, Ctrl Y, o bloco "Arquivo" do menu / e arrastar) */}
        <BotaoBarra className={SO_COM_ESPACO} dica="Desfazer" atalho="Ctrl Z" desabilitado={!estado?.podeDesfazer} aoClicar={() => c().undo().run()}><Undo2 /></BotaoBarra>
        <BotaoBarra className={SO_COM_ESPACO} dica="Refazer" atalho="Ctrl Y" desabilitado={!estado?.podeRefazer} aoClicar={() => c().redo().run()}><Redo2 /></BotaoBarra>
        <span aria-hidden className="mx-1 hidden h-4 w-px bg-border @[40rem]/editor:block" />
        <BotaoBarra dica="Título 1" ativo={estado?.h1} aoClicar={() => c().toggleHeading({ level: 1 }).run()}><Heading1 /></BotaoBarra>
        <BotaoBarra dica="Título 2" ativo={estado?.h2} aoClicar={() => c().toggleHeading({ level: 2 }).run()}><Heading2 /></BotaoBarra>
        <BotaoBarra dica="Título 3" ativo={estado?.h3} aoClicar={() => c().toggleHeading({ level: 3 }).run()}><Heading3 /></BotaoBarra>
        <span aria-hidden className="mx-1 h-4 w-px bg-border" />
        <BotaoBarra dica="Negrito" atalho="Ctrl B" ativo={estado?.negrito} aoClicar={() => c().toggleBold().run()}><Bold /></BotaoBarra>
        <BotaoBarra dica="Itálico" atalho="Ctrl I" ativo={estado?.italico} aoClicar={() => c().toggleItalic().run()}><Italic /></BotaoBarra>
        <BotaoBarra dica="Riscado" ativo={estado?.riscado} aoClicar={() => c().toggleStrike().run()}><Strikethrough /></BotaoBarra>
        <BotaoBarra dica="Código no meio do texto" ativo={estado?.codigo} aoClicar={() => c().toggleCode().run()}><Code /></BotaoBarra>
        <Popover open={linkAberto} onOpenChange={(a) => { setLinkAberto(a); if (a) setUrl(estado?.href ?? ""); }}>
          <Dica texto="Link">
            <PopoverTrigger asChild>
              <button type="button" aria-label="Link" aria-pressed={estado?.link} onMouseDown={(e) => e.preventDefault()}
                className={cn(
                  "inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/35 [&_svg]:size-3.5",
                  estado?.link && "bg-accent text-primary",
                )}>
                <Link2 />
              </button>
            </PopoverTrigger>
          </Dica>
          <PopoverContent className="w-80 p-2.5" onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).querySelector("input")?.focus(); }}>
            <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); aplicarLink(); }}>
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." aria-label="Endereço do link" className="h-7 text-xs" />
              <Button type="submit" size="sm">Aplicar</Button>
              {estado?.link && (
                <Dica texto="Abrir o link (ou Ctrl + clique nele)">
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Abrir o link" data-slot="abrir-link-do-texto"
                    onClick={() => { if (abrirHref(estado.href)) setLinkAberto(false); }}>
                    <ExternalLink />
                  </Button>
                </Dica>
              )}
              {estado?.link && (
                <Dica texto="Tirar o link">
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Tirar o link"
                    onClick={() => { editor?.chain().focus().extendMarkRange("link").unsetLink().run(); setLinkAberto(false); }}>
                    <Link2Off />
                  </Button>
                </Dica>
              )}
            </form>
          </PopoverContent>
        </Popover>
        <span aria-hidden className="mx-1 h-4 w-px bg-border" />
        <BotaoBarra dica="Lista" ativo={estado?.lista} aoClicar={() => c().toggleBulletList().run()}><List /></BotaoBarra>
        <BotaoBarra dica="Lista numerada" ativo={estado?.numerada} aoClicar={() => c().toggleOrderedList().run()}><ListOrdered /></BotaoBarra>
        <BotaoBarra dica="Lista de tarefas" ativo={estado?.tarefas} aoClicar={() => c().toggleTaskList().run()}><ListChecks /></BotaoBarra>
        <BotaoBarra dica="Citação" ativo={estado?.citacao} aoClicar={() => c().toggleBlockquote().run()}><Quote /></BotaoBarra>
        <BotaoBarra dica="Bloco de código" ativo={estado?.bloco} aoClicar={() => c().toggleCodeBlock().run()}><SquareCode /></BotaoBarra>
        {estado?.bloco && (
          <DropdownMenu>
            <Dica texto="Linguagem do bloco de código (dá as cores na leitura)">
              <DropdownMenuTrigger asChild>
                <button type="button" aria-label="Linguagem do bloco de código" data-slot="linguagem-do-codigo" onMouseDown={(e) => e.preventDefault()}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-accent px-2 text-xs font-medium text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35">
                  {estado.linguagem ? NOMES_DE_LINGUAGEM[estado.linguagem.toLowerCase()] ?? estado.linguagem : "sem linguagem"}
                </button>
              </DropdownMenuTrigger>
            </Dica>
            <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">
              {LINGUAGENS.map((l) => (
                <DropdownMenuItem key={l} data-linguagem={l} onSelect={() => c().updateAttributes("codeBlock", { language: l }).run()}>{NOMES_DE_LINGUAGEM[l] ?? l}</DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => c().updateAttributes("codeBlock", { language: null }).run()}>Sem linguagem</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <span aria-hidden className="mx-1 h-4 w-px bg-border" />
        <BotaoBarra dica="Imagem (ou cole com Ctrl V)" aoClicar={() => arquivo.current?.click()}><ImagePlus /></BotaoBarra>
        <BotaoBarra className={SO_COM_ESPACO} dica="Anexar um arquivo (PDF, planilha...) ou arraste para o texto" aoClicar={() => qualquerArquivo.current?.click()}><Paperclip /></BotaoBarra>
        <BotaoBarra dica="Citar tarefa, página, pessoa, folha ou link do banco (ou digite @)" aoClicar={() => c().insertContent("@").run()}><AtSign /></BotaoBarra>
        {estado?.tabela ? (
          <DropdownMenu>
            <Dica texto="Mexer na tabela">
              <DropdownMenuTrigger asChild>
                <button type="button" aria-label="Mexer na tabela" onMouseDown={(e) => e.preventDefault()}
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-accent text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35 [&_svg]:size-3.5">
                  <Table2 />
                </button>
              </DropdownMenuTrigger>
            </Dica>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onSelect={() => c().addRowAfter().run()}>Nova linha abaixo</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => c().addRowBefore().run()}>Nova linha acima</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => c().addColumnAfter().run()}>Nova coluna à direita</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => c().addColumnBefore().run()}>Nova coluna à esquerda</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => c().deleteRow().run()}>Apagar esta linha</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => c().deleteColumn().run()}>Apagar esta coluna</DropdownMenuItem>
              <DropdownMenuItem perigo onSelect={() => c().deleteTable().run()}><Trash2 /> Apagar a tabela</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <BotaoBarra dica="Tabela" aoClicar={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table2 /></BotaoBarra>
        )}
        {pagina && (
          <span className="ml-auto hidden pr-1.5 text-xs text-muted-foreground @[50rem]/editor:inline">
            digite <kbd className="rounded border bg-muted px-1 font-mono text-[11px]">/</kbd> para blocos
          </span>
        )}
      </div>

      <div className={cn("min-h-0", documento ? "" : pagina ? "flex-1 overflow-y-auto" : "max-h-[55vh] overflow-y-auto")}
        // clicar no espaço vazio abaixo do texto põe o cursor no fim
        onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); editor?.chain().focus("end").run(); } }}>
        {editor ? <EditorContent editor={editor} /> : <div className={cn("min-h-24 px-3 py-2.5", classeConteudo)} />}
      </div>

      {/* escolha de arquivo de imagem: o seletor do sistema abre pelo botão da barra ou pelo bloco "Imagem" */}
      <input ref={arquivo} type="file" accept={[...TIPOS_DE_IMAGEM, ".svg"].join(",")} multiple hidden tabIndex={-1} aria-hidden
        onChange={(e) => {
          const lista = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (lista.length) anexar(lista);
        }} />

      {/* arquivo qualquer (bloco "Arquivo"): vai para a pasta de dados e entra no texto como link */}
      <input ref={qualquerArquivo} type="file" multiple hidden tabIndex={-1} aria-hidden data-slot="anexar-arquivo"
        onChange={(e) => {
          const lista = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (lista.length) anexarArquivos(lista);
        }} />

      {/* por cima de tudo e presa ao cursor (components/ui/flutuante.tsx): dentro de uma janela, com absolute, a
          borda dela cortava o menu */}
      <Flutuante aberto={!!menu} ancora={() => menuRef.current?.ancora() ?? null} largura={256} alturaMaxima={320} distancia={6}
        data-slot="menu-editor" role="listbox" aria-label={menu?.rotulo}>
        {menu && (<>
          {menu.itens.map((i, k) => {
            const Icone = ICONE[i.icone ?? i.id] ?? Pilcrow;
            return (
              <button key={i.id} type="button" role="option" aria-selected={k === menu.indice} data-item={i.id} data-fraco={i.fraco || undefined}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setMenu((m) => (m ? { ...m, indice: k } : m))}
                onClick={() => menu.escolher(i)}
                ref={(el) => { if (el && k === menu.indice) el.scrollIntoView({ block: "nearest" }); }}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left outline-none",
                  k === menu.indice && "bg-accent",
                  // a ação de guardar um link novo fica separada da lista
                  i.fraco && k > 0 && "relative mt-1.5 before:absolute before:inset-x-1 before:-top-1 before:h-px before:bg-border",
                )}>
                <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md border bg-card text-muted-foreground"><Icone className="size-3.5" /></span>
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium">{i.nome}</span>
                  <span className="block truncate text-xs text-muted-foreground">{i.dica}</span>
                </span>
              </button>
            );
          })}
        </>)}
      </Flutuante>
    </div>
    {/* Fora da caixa do editor e com as teclas presas aqui: o React passa os eventos do formulário (que é desenhado num
        portal) para quem está em volta na árvore, e o Ctrl Enter do formulário de link salvaria também o registro. */}
    <div hidden onKeyDown={(e) => e.stopPropagation()}>
    <LinkForm
      aberto={!!novoLink}
      fechar={() => {
        setNovoLink(null);
        editorRef.current?.commands.focus();
      }}
      inicial={inicialDoLink}
      categoriaId={categoriaDoContexto}
      aoSalvar={citarLinkNovo}
    />
    <JanelaSvg
      aberto={janelaSvg}
      fechar={() => {
        setJanelaSvg(false);
        editorRef.current?.commands.focus();
      }}
      aoInserir={(codigo, descricao) => porDesenho(codigo, { descricao })}
    />
    </div>
    </>
  );
}
