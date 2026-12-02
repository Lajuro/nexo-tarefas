// Extensões do editor de texto rico (Tiptap). O que o editor grava é Markdown (lib/texto-rico.ts explica por quê).
//
// Regras de segurança que moram aqui, porque texto colado pode vir de qualquer lugar:
//   - imagem só existe no documento se for um anexo da pasta de dados ("arquivos/AAAA/nome"). <img> de página
//     colada e ![](http...) de Markdown não viram imagem (não há chamada externa nem pixel de rastreio);
//   - link só com http, https ou mailto;
//   - sublinhado fica desligado: não existe em Markdown e voltaria como HTML solto.

import { Extension, type Editor, type MarkdownParseHelpers, type MarkdownParseResult, type MarkdownToken, type Range } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Link from "@tiptap/extension-link";
import Paragraph from "@tiptap/extension-paragraph";
import { TableKit } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { Suggestion, type SuggestionKeyDownProps, type SuggestionProps, findSuggestionMatch } from "@tiptap/suggestion";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { desenharDiagrama, desenhoPronto, temaDaTela } from "@/components/mermaid";
import { ehMermaid } from "@/lib/mermaid";
import { anexoDoSrc, ehMarcaDeIndice, linkInterno, linkPermitido, marcaDeDestaque, srcDoAnexo, tamanhoDaMarca, tempoDoLink, urlDaImagem } from "@/lib/texto-rico";

/** Imagem anexada: no documento o endereço é "arquivos/AAAA/nome"; na tela, o <img> aponta para a API local. */
export const ImagemAnexada = Image.extend({
  parseHTML() {
    return [
      {
        tag: "img[data-anexo]",
        getAttrs: (el) => {
          const anexo = (el as HTMLElement).getAttribute("data-anexo") || "";
          const rel = anexoDoSrc(anexo);
          return rel ? { src: srcDoAnexo(rel), alt: (el as HTMLElement).getAttribute("alt") } : false;
        },
      },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    const src = String(HTMLAttributes.src ?? "");
    return ["img", { src: urlDaImagem(src) ?? "", "data-anexo": src, alt: HTMLAttributes.alt ?? "", loading: "lazy", draggable: "false" }];
  },
  parseMarkdown: (token, helpers) => {
    const rel = anexoDoSrc(String(token.href ?? ""));
    // imagem de fora: fica o que foi escrito, como texto, e nada é carregado
    if (!rel) return helpers.createTextNode(String(token.raw ?? ""));
    return helpers.createNode("image", { src: srcDoAnexo(rel), alt: token.text || null, title: null });
  },
});

/**
 * O parágrafo padrão, ao ler Markdown, tira de dentro dele uma imagem que esteja sozinha (ele supõe imagem em
 * bloco). Aqui a imagem é "inline", então ela continua dentro do parágrafo. O resto fica com o comportamento original.
 */
const lerParagrafoOriginal = Paragraph.config.parseMarkdown as unknown as
  | ((token: MarkdownToken, helpers: MarkdownParseHelpers) => MarkdownParseResult)
  | undefined;
export const Paragrafo = Paragraph.extend({
  parseMarkdown: (token, helpers) => {
    const tokens = token.tokens || [];
    if (tokens.length === 1 && tokens[0].type === "image") return helpers.createNode("paragraph", undefined, helpers.parseInline(tokens));
    return lerParagrafoOriginal ? lerParagrafoOriginal(token, helpers) : helpers.createNode("paragraph", undefined, helpers.parseInline(tokens));
  },
});

/**
 * Endereços que um link pode ter dentro do app: http, https e mailto; os internos ("nexo:tarefa/...",
 * "nexo:nota/...", "nexo:tempo/754"); e um arquivo anexado da pasta de dados ("arquivos/AAAA/nome").
 */
export function linkDoEditor(bruto: string): string | null {
  const h = (bruto || "").trim();
  if (linkInterno(h) || tempoDoLink(h) !== null) return h;
  const anexo = anexoDoSrc(h);
  return anexo ? srcDoAnexo(anexo) : linkPermitido(h);
}

/** Link que, ao ler Markdown, já descarta endereço proibido (javascript:, arquivo local...): fica só o texto. */
export const LinkSeguro = Link.extend({
  parseMarkdown: (token, helpers) => {
    const filhos = helpers.parseInline(token.tokens || []);
    const href = linkDoEditor(String(token.href ?? ""));
    return href ? helpers.applyMark("link", filhos, { href, title: null }) : filhos;
  },
});

/**
 * Componentes que são Markdown comum com uma marca: a citação que começa com "[!NOTA]" é um destaque e o
 * parágrafo "[TOC]" é o índice. O documento não muda (continua citação e parágrafo): aqui só se põe uma
 * decoração para o editor mostrá-los com a cara que terão na leitura.
 */
const MarcasDeComponente = Extension.create({
  name: "marcasDeComponente",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("marcasDeComponente"),
        props: {
          decorations(state) {
            const decos: Decoration[] = [];
            state.doc.descendants((no, pos, mae) => {
              if (no.type.name === "blockquote") {
                const primeiro = no.firstChild;
                const linha = primeiro?.type.name === "paragraph" ? primeiro.textContent.split("\n")[0] : "";
                const marca = marcaDeDestaque(linha);
                if (marca) {
                  decos.push(Decoration.node(pos, pos + no.nodeSize, { "data-destaque": marca.tipo }));
                  // pos + 1 entra na citação, + 1 entra no parágrafo
                  decos.push(Decoration.inline(pos + 2, pos + 2 + tamanhoDaMarca(linha), { class: "marca-de-destaque" }));
                }
              } else if (no.type.name === "paragraph" && mae === state.doc && ehMarcaDeIndice(no.textContent)) {
                decos.push(Decoration.node(pos, pos + no.nodeSize, { class: "marca-de-indice" }));
              }
              return no.type.name !== "paragraph" && no.type.name !== "codeBlock";
            });
            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },
});

/** Um número curto que muda quando o texto muda (chave da prévia: o mesmo código reaproveita o mesmo desenho). */
function resumoDoTexto(t: string): string {
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
  return `${t.length}-${(h >>> 0).toString(36)}`;
}

/** O último desenho de cada bloco (pela posição), para a prévia não piscar a cada tecla: o anterior fica, esmaecido, até o novo ficar pronto. */
const ultimoDesenho = new Map<number, string>();

function previaDoDiagrama(codigo: string, tema: "claro" | "escuro", pos: number): HTMLElement {
  const dom = document.createElement("div");
  dom.setAttribute("data-slot", "previa-diagrama");
  dom.setAttribute("contenteditable", "false");
  dom.setAttribute("aria-label", "Prévia do diagrama");
  const img = document.createElement("img");
  img.alt = "Prévia do diagrama";
  img.draggable = false;
  const mostrar = (d: Awaited<ReturnType<typeof desenharDiagrama>>) => {
    dom.replaceChildren();
    dom.removeAttribute("data-velho");
    if (d.ok) {
      dom.removeAttribute("data-erro");
      img.src = d.url;
      dom.append(img);
      ultimoDesenho.set(pos, d.url);
    } else {
      dom.setAttribute("data-erro", "");
      dom.textContent = d.erro;
    }
  };
  const pronto = desenhoPronto(codigo, tema);
  if (pronto) {
    mostrar(pronto);
    return dom;
  }
  const anterior = ultimoDesenho.get(pos);
  if (anterior) {
    img.src = anterior;
    dom.setAttribute("data-velho", "");
    dom.append(img);
  } else dom.textContent = "Desenhando o diagrama...";
  // enquanto se digita, espera uma pausa curta antes de desenhar (cada tecla cria uma prévia nova)
  setTimeout(() => {
    if (!dom.isConnected) return;
    desenharDiagrama(codigo, tema).then((d) => dom.isConnected && mostrar(d));
  }, anterior ? 350 : 0);
  return dom;
}

/**
 * Diagrama Mermaid (3.29): embaixo de cada bloco de código "mermaid", a prévia do desenho. O documento não muda
 * (continua um bloco de código); a prévia é uma decoração, como as marcas de componente.
 */
const PreviaDeDiagrama = Extension.create({
  name: "previaDeDiagrama",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("previaDeDiagrama"),
        props: {
          decorations(state) {
            const decos: Decoration[] = [];
            const tema = temaDaTela();
            state.doc.descendants((no, pos) => {
              if (no.type.name !== "codeBlock") return no.isBlock;
              if (ehMermaid(no.attrs.language as string | null)) {
                const codigo = no.textContent;
                decos.push(Decoration.widget(pos + no.nodeSize, () => previaDoDiagrama(codigo, tema, pos), {
                  side: -1, key: `diagrama:${tema}:${resumoDoTexto(codigo)}`, ignoreSelection: true, stopEvent: () => true,
                }));
              }
              return false;
            });
            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },
});

// ---------- menu "/" ----------

export interface ItemDoMenu {
  id: string;
  nome: string;
  dica: string;
  /** Palavras extras para a busca (sem acento). */
  palavras: string;
  /** Ícone a mostrar (chave do mapa do EditorRico). Sem isso, usa o id. */
  icone?: string;
  /**
   * Item "fraco" (como "Novo link «texto»"): o Enter sozinho não o escolhe, só a seta ou o clique. Assim, escrever
   * "chamado #4521" e apertar Enter quebra a linha, em vez de abrir um formulário.
   */
  fraco?: boolean;
  fazer: (editor: Editor, range: Range) => void;
}

export interface PonteDoMenu {
  abrir: (p: SuggestionProps<ItemDoMenu, ItemDoMenu>) => void;
  atualizar: (p: SuggestionProps<ItemDoMenu, ItemDoMenu>) => void;
  tecla: (p: SuggestionKeyDownProps) => boolean;
  fechar: () => void;
}

const limpar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Menu que abre ao digitar um caractere: "/" lista os blocos, "@" lista o que dá para citar (páginas, tarefas,
 * pessoas, links do banco, folhas e categorias), "[[" liga a uma página e "#" (3.25) lista os links e documentos,
 * os da tarefa primeiro. A tela é desenhada pelo EditorRico, que entrega a "ponte". `itens` é uma função para a lista de
 * citações acompanhar os dados sem recriar o editor.
 */
interface OpcoesDoMenu {
  char: string; chave: string; itens: () => ItemDoMenu[]; ponte: () => PonteDoMenu | null; limite: number;
  /** Itens que dependem do que foi digitado ("Criar página «texto»"), postos no fim da lista. */
  extra?: (digitado: string) => ItemDoMenu[];
  /**
   * O menu não abre quando o caractere vem seguido de espaço. É o caso do "#": "# " no começo da linha é título em
   * Markdown, e "item # 3" no meio do texto não é uma citação.
   */
  semEspacoDepois?: boolean;
}
export const MenuBarra = Extension.create<OpcoesDoMenu>({
  name: "menuBarra",
  addOptions() {
    return { char: "/", chave: "menuBarra", itens: () => [], ponte: () => null, limite: 50 };
  },
  addProseMirrorPlugins() {
    const { char, chave, itens, ponte, limite, extra, semEspacoDepois } = this.options;
    return [
      Suggestion<ItemDoMenu, ItemDoMenu>({
        editor: this.editor,
        pluginKey: new PluginKey(chave),
        char,
        // nome de pessoa e título de página têm espaço
        allowSpaces: char !== "/",
        ...(semEspacoDepois
          ? { findSuggestionMatch: (config: Parameters<typeof findSuggestionMatch>[0]) => {
              const achado = findSuggestionMatch(config);
              return achado && /^\s/.test(achado.query) ? null : achado;
            } }
          : {}),
        // cada palavra digitada precisa aparecer, em qualquer ordem ("@silva ana" acha "Ana Silva")
        items: ({ query }) => {
          const palavras = limpar(query).split(/\s+/).filter(Boolean);
          const passa = (i: ItemDoMenu) => { const alvo = limpar(`${i.nome} ${i.palavras}`); return palavras.every((p) => alvo.includes(p)); };
          let achados = itens().filter(passa);
          // no menu "/", quem tem o nome começando pelo que foi digitado vem primeiro ("/desenho" é o Desenho SVG, não
          // um diagrama que tem "desenho" nas palavras). A ordem do resto não muda. No "@" e no "#" a ordem é a da lista.
          if (char === "/" && palavras.length) {
            const nota = (i: ItemDoMenu) => { const n = limpar(i.nome); return n.startsWith(palavras[0]) ? 0 : n.split(/\s+/).some((w) => w.startsWith(palavras[0])) ? 1 : 2; };
            achados = achados.map((i, k) => ({ i, k, n: nota(i) })).sort((a, b) => a.n - b.n || a.k - b.k).map((x) => x.i);
          }
          return [...achados.slice(0, limite), ...(extra?.(query.trim()) ?? [])];
        },
        command: ({ editor, range, props }) => props.fazer(editor, range),
        // dentro de bloco de código, "/" é só uma barra
        allow: ({ editor }) => !editor.isActive("codeBlock"),
        render: () => ({
          onStart: (p) => ponte()?.abrir(p),
          onUpdate: (p) => ponte()?.atualizar(p),
          onKeyDown: (p) => ponte()?.tecla(p) ?? false,
          onExit: () => ponte()?.fechar(),
        }),
      }),
    ];
  },
});

/** Ctrl Enter salva o formulário em volta (regra do app). Aqui só impedimos o editor de inserir uma quebra antes. */
const SemQuebraNoCtrlEnter = Extension.create({
  name: "semQuebraNoCtrlEnter",
  priority: 1000,
  addKeyboardShortcuts() {
    return { "Mod-Enter": () => true };
  },
});

export function extensoesDoEditor(opcoes: {
  placeholder: string; itens: ItemDoMenu[]; ponte: () => PonteDoMenu | null;
  /** O que dá para citar com "@" (páginas, tarefas, pessoas, links do banco, folhas e categorias). */
  citaveis: () => ItemDoMenu[];
  /** As páginas que "[[" lista, e o item "criar página" para o que foi digitado. */
  paginas: () => ItemDoMenu[];
  criarPagina: (digitado: string) => ItemDoMenu[];
  /** O que "#" lista (links e documentos, os da tarefa primeiro) e o item de guardar um link novo. */
  linksDoTexto: () => ItemDoMenu[];
  novoLink: (digitado: string) => ItemDoMenu[];
}) {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      underline: false,
      paragraph: false, // entra o Paragrafo daqui, logo abaixo
      link: false, // entra o LinkSeguro daqui, logo abaixo
    }),
    LinkSeguro.configure({
      openOnClick: false,
      autolink: true,
      defaultProtocol: "https",
      protocols: ["http", "https", "mailto"],
      isAllowedUri: (url) => !!linkDoEditor(url),
      HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
    }),
    Paragrafo,
    TaskList,
    TaskItem.configure({
      nested: true,
      a11y: { checkboxLabel: (no, feito) => `${feito ? "Feito" : "A fazer"}: ${no.textContent || "item vazio"}` },
    }),
    TableKit.configure({ table: { resizable: false } }),
    // "inline": a imagem mora dentro do parágrafo, como no Markdown. Assim "texto ![x](...) texto" é um documento
    // válido, e a imagem de fora que vira texto (ver parseMarkdown acima) cabe no mesmo lugar.
    ImagemAnexada.configure({ inline: true, allowBase64: false }),
    Placeholder.configure({ placeholder: opcoes.placeholder }),
    // uma quebra de linha simples conta como quebra: o texto antigo do app era texto puro
    Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
    MenuBarra.configure({ itens: () => opcoes.itens, ponte: opcoes.ponte }),
    MenuBarra.extend({ name: "menuCitar" }).configure({ char: "@", chave: "menuCitar", itens: opcoes.citaveis, ponte: opcoes.ponte, limite: 12 }),
    // "[[" liga a outra página (e cria a página se ela ainda não existe), como numa wiki
    MenuBarra.extend({ name: "menuLigar" }).configure({ char: "[[", chave: "menuLigar", itens: opcoes.paginas, ponte: opcoes.ponte, limite: 8, extra: opcoes.criarPagina }),
    // "#" cita um link ou documento (3.25): os ligados à tarefa do texto vêm primeiro, depois o resto do banco
    MenuBarra.extend({ name: "menuLinks" }).configure({ char: "#", chave: "menuLinks", itens: opcoes.linksDoTexto, ponte: opcoes.ponte, limite: 14, extra: opcoes.novoLink, semEspacoDepois: true }),
    MarcasDeComponente,
    PreviaDeDiagrama,
    SemQuebraNoCtrlEnter,
  ];
}

/** Texto colado que tem cara de Markdown (vindo do Copilot em texto puro, por exemplo) entra já formatado. */
export function pareceMarkdown(texto: string): boolean {
  return /(^|\n)\s{0,3}(#{1,6}\s|[-*+]\s+\S|\d+[.)]\s+\S|>\s|```|- \[[ xX]\]\s|\|.+\|\s*\n\s*\|[\s:|-]+\|)/.test(texto) || /\*\*[^*\n]+\*\*/.test(texto);
}
