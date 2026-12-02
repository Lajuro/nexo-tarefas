// Baixar páginas em HTML ou PDF (3.29), a pedido do dono: "baixar não só uma página, mas selecionar uma pasta e
// baixar todas as que eu quiser, juntando tudo em um só PDF ou separado".
//
// Aqui fica tudo o que é conta e texto, sem disco: que páginas entram e em que ordem, o HTML de cada uma (a partir
// da mesma árvore que a tela desenha, lib/texto-rico.ts), o documento com capa e índice, os nomes dos arquivos e as
// pastas dentro do .zip, os links entre as páginas baixadas. Quem lê a pasta de dados é o servidor
// (lib/armazenamento.ts). O PDF (desde a 3.30.1) é este mesmo HTML impresso pelo navegador do usuário, na janela de
// imprimir ("Salvar como PDF"), num quadro isolado (components/paginas/baixar.ts): o app não chama programa nenhum.
//
// O HTML baixado é um arquivo só, que abre em qualquer navegador sem o Nexo: o estilo vai dentro dele, as imagens
// anexadas e os diagramas vão como data: (imagem embutida). Segurança: o texto das páginas é entrada não confiável
// e tudo o que vem dele passa por `esc()`; HTML escrito no texto continua texto (o leitor nunca o interpreta);
// imagem só de anexo da pasta de dados; link só http, https e mailto (já filtrado pelo leitor). O documento leva uma
// política de conteúdo (CSP) que não deixa rodar script nem buscar nada fora do próprio arquivo, nem no quadro em
// que o PDF é impresso.

import { ehMermaid } from "./mermaid";
import { type ItemDoSumario, emOrdemDeLeitura, montarArvore, nomeDaPagina, sumarioDosBlocos } from "./paginas";
import { NOMES_DE_LINGUAGEM, realcar } from "./realce";
import { type Bloco, type Inline, NOME_DO_DESTAQUE, analisarMarkdown, anexoDoSrc } from "./texto-rico";
import { ESTADOS_PAGINA, type Categoria, ID_VALIDO, type Pagina, formatarData } from "./tipos";

export const FORMATOS_DE_EXPORTACAO = ["pdf", "html"] as const;
export type FormatoDeExportacao = (typeof FORMATOS_DE_EXPORTACAO)[number];

/** O que a tela pede. `juntar`: um arquivo só com todas; senão, um arquivo por página dentro de um .zip. */
export interface PedidoDeExportacao {
  ids: string[];
  formato: FormatoDeExportacao;
  juntar: boolean;
  /** Capa com o índice das páginas (só quando junta mais de uma). */
  indice: boolean;
  /** Embaixo do título: categoria, tags, estado e a data da última mudança. */
  detalhes: boolean;
  /** Os diagramas já desenhados no navegador: código → SVG. O servidor não desenha (o Mermaid precisa de uma tela). */
  diagramas: Record<string, string>;
}

export const MAX_PAGINAS_POR_EXPORTACAO = 500;
export const MAX_DIAGRAMAS_POR_EXPORTACAO = 300;
/** Soma dos SVGs. O pedido passa pelo proxy do Next, que corta o corpo em 10 MB sem avisar (ver AGENTS.md, seção 10). */
export const MAX_BYTES_DOS_DIAGRAMAS = 8 * 1024 * 1024;

const ABERTURA_SVG = /^\s*(?:<\?xml[^>]*\?>\s*)?<svg\b[^>]*>/i;

/** Confere o pedido campo a campo. Devolve o pedido limpo ou o motivo da recusa. */
export function lerPedidoDeExportacao(bruto: unknown): { pedido: PedidoDeExportacao } | { erro: string } {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return { erro: "Pedido inválido." };
  const b = bruto as Record<string, unknown>;
  if (!Array.isArray(b.ids) || !b.ids.length) return { erro: "Escolha ao menos uma página." };
  if (b.ids.length > MAX_PAGINAS_POR_EXPORTACAO) return { erro: `Dá para baixar até ${MAX_PAGINAS_POR_EXPORTACAO} páginas de uma vez.` };
  const ids: string[] = [];
  for (const id of b.ids) {
    if (typeof id !== "string" || !ID_VALIDO.test(id)) return { erro: "Página inválida no pedido." };
    if (!ids.includes(id)) ids.push(id);
  }
  if (!FORMATOS_DE_EXPORTACAO.includes(b.formato as FormatoDeExportacao)) return { erro: "Formato inválido: escolha PDF ou HTML." };
  const diagramas: Record<string, string> = {};
  if (b.diagramas !== undefined && b.diagramas !== null) {
    if (typeof b.diagramas !== "object" || Array.isArray(b.diagramas)) return { erro: "Diagramas inválidos no pedido." };
    const entradas = Object.entries(b.diagramas as Record<string, unknown>);
    if (entradas.length > MAX_DIAGRAMAS_POR_EXPORTACAO) return { erro: "Diagramas demais no pedido." };
    let soma = 0;
    for (const [codigo, svg] of entradas) {
      // um SVG estranho não derruba o pedido: aquele diagrama sai como código
      if (typeof svg !== "string" || codigo.length > 50_000 || !ABERTURA_SVG.test(svg) || !/<\/svg>\s*$/i.test(svg)) continue;
      soma += svg.length;
      if (soma > MAX_BYTES_DOS_DIAGRAMAS) return { erro: "Os diagramas destas páginas são grandes demais para baixar de uma vez. Baixe menos páginas." };
      diagramas[codigo] = svg;
    }
  }
  return {
    pedido: {
      ids,
      formato: b.formato as FormatoDeExportacao,
      juntar: b.juntar !== false,
      indice: b.indice !== false,
      detalhes: b.detalhes !== false,
      diagramas,
    },
  };
}

// ---------- quais páginas, em que ordem ----------

export interface PaginaParaBaixar {
  pagina: Pagina;
  /** Quantas mães dela também estão sendo baixadas (o recuo no índice e a pasta no .zip). */
  nivel: number;
  /** A mãe dentro do que está sendo baixado (null = é uma das "de cima"). */
  maeId: string | null;
  /** Os nomes das mães de verdade, da raiz até a mãe (para o "onde fica" acima do título). */
  caminho: string[];
}

/**
 * As páginas pedidas, na ordem de leitura da documentação (mãe, depois as filhas). Arquivada só entra se foi
 * pedida pelo id. Id que não existe é ignorado (a página pode ter sido excluída noutra aba).
 */
export function paginasParaBaixar(todas: Pagina[], ids: string[]): PaginaParaBaixar[] {
  const pedidas = new Set(ids);
  const visiveis = todas.filter((p) => !p.arquivadaEm || pedidas.has(p.id));
  const porId = new Map(visiveis.map((p) => [p.id, p]));
  const ordem = emOrdemDeLeitura(montarArvore(visiveis));
  // a mãe de verdade de cada uma, como a árvore resolveu (ciclo e mãe sumida já viraram raiz)
  const maeNaArvore = new Map<string, string | null>();
  const andar = (nos: ReturnType<typeof montarArvore>, mae: string | null) => {
    for (const n of nos) {
      maeNaArvore.set(n.pagina.id, mae);
      andar(n.filhos, n.pagina.id);
    }
  };
  andar(montarArvore(visiveis), null);
  const out: PaginaParaBaixar[] = [];
  for (const no of ordem) {
    const p = no.pagina;
    if (!pedidas.has(p.id)) continue;
    const caminho: string[] = [];
    let maeId: string | null = null;
    let nivel = 0;
    let cursor = maeNaArvore.get(p.id) ?? null;
    while (cursor) {
      const m = porId.get(cursor);
      if (!m) break;
      caminho.unshift(nomeDaPagina(m));
      if (pedidas.has(cursor)) {
        nivel++;
        maeId ??= cursor;
      }
      cursor = maeNaArvore.get(cursor) ?? null;
    }
    out.push({ pagina: p, nivel, maeId, caminho });
  }
  return out;
}

/** O nome do conjunto: a página de cima, se tudo está dentro de uma só; senão, "Páginas". */
export function tituloDoConjunto(lista: PaginaParaBaixar[]): string {
  const deCima = lista.filter((x) => x.maeId === null);
  return deCima.length === 1 ? nomeDaPagina(deCima[0].pagina) : "Páginas";
}

// ---------- nomes de arquivo e pastas do .zip ----------

const RESERVADOS = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** Um nome que serve de arquivo no Windows: sem \ / : * ? " < > |, sem ponto ou espaço no fim, até 80 caracteres. */
export function nomeDeArquivo(titulo: string, padrao = "Página"): string {
  let n = (titulo || "").normalize("NFC").replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (n.length > 80) n = n.slice(0, 80).trim();
  n = n.replace(/[. ]+$/g, "").replace(/^[. ]+/g, "");
  if (!n) n = padrao;
  if (RESERVADOS.test(n)) n = `_${n}`;
  return n;
}

/**
 * Onde cada página fica dentro do .zip: a página de cima na raiz e as de dentro numa pasta com o nome dela
 * ("Processos.pdf" e "Processos/Acesso.pdf"). Dois nomes iguais na mesma pasta ganham " (2)", " (3)"...
 */
export function caminhosNoZip(lista: PaginaParaBaixar[], extensao: string): Map<string, string> {
  const pastaDe = new Map<string, string>(); // id → pasta das filhas ("Processos/")
  const usados = new Map<string, Set<string>>(); // pasta → nomes já usados (sem diferença de maiúsculas)
  const out = new Map<string, string>();
  for (const x of lista) {
    const pasta = x.maeId ? pastaDe.get(x.maeId) ?? "" : "";
    const nomes = usados.get(pasta) ?? new Set<string>();
    usados.set(pasta, nomes);
    const base = nomeDeArquivo(nomeDaPagina(x.pagina));
    let nome = base;
    for (let i = 2; nomes.has(nome.toLowerCase()); i++) nome = `${base} (${i})`;
    nomes.add(nome.toLowerCase());
    out.set(x.pagina.id, `${pasta}${nome}.${extensao}`);
    pastaDe.set(x.pagina.id, `${pasta}${nome}/`);
  }
  return out;
}

/** O endereço relativo de um arquivo do .zip para outro ("Processos/Acesso.html" → "../Contatos.html"). */
export function caminhoRelativo(de: string, para: string): string {
  const a = de.split("/").slice(0, -1);
  const b = para.split("/");
  let comum = 0;
  while (comum < a.length && comum < b.length - 1 && a[comum] === b[comum]) comum++;
  return [...a.slice(comum).map(() => ".."), ...b.slice(comum)].map((s) => (s === ".." ? s : encodeURIComponent(s))).join("/");
}

// ---------- anexos e diagramas que as páginas usam ----------

/** O caminho dentro de arquivos/ de uma imagem já lida (a árvore guarda o endereço da rota: /api/arquivos?p=...). */
function relDaImagem(url: string): string | null {
  const p = /[?&]p=([^&]*)/.exec(url)?.[1];
  if (!p) return null;
  try {
    return anexoDoSrc(`arquivos/${decodeURIComponent(p)}`);
  } catch {
    return null;
  }
}

function inlinesDe(bs: Bloco[], fazer: (i: Inline) => void) {
  const nosInlines = (f: Inline[]) => {
    for (const i of f) {
      fazer(i);
      if ("f" in i && Array.isArray(i.f)) nosInlines(i.f);
    }
  };
  for (const b of bs) {
    if (b.t === "paragrafo" || b.t === "titulo") nosInlines(b.f);
    else if (b.t === "lista") b.itens.forEach((it) => inlinesDe(it.f, fazer));
    else if (b.t === "citacao") inlinesDe(b.f, fazer);
    else if (b.t === "destaque") {
      nosInlines(b.titulo);
      inlinesDe(b.f, fazer);
    } else if (b.t === "tabela") {
      b.cabecalho.forEach((c) => nosInlines(c.f));
      b.linhas.forEach((l) => l.forEach((c) => nosInlines(c)));
    }
  }
}

/** As imagens anexadas que um texto mostra (caminhos dentro de arquivos/), sem repetir. */
export function imagensDoMarkdown(md: string): string[] {
  const out = new Set<string>();
  inlinesDe(analisarMarkdown(md || ""), (i) => {
    if (i.t !== "imagem") return;
    const rel = relDaImagem(i.url);
    if (rel) out.add(rel);
  });
  return [...out];
}

/**
 * Os tipos de imagem que entram no arquivo baixado, pela extensão. O SVG entra desde a 3.31: vai como o endereço de
 * uma <img> (data:), onde não roda nada, e o arquivo baixado tem a política que não busca nada de fora.
 */
export const TIPOS_DE_IMAGEM: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" };
export const tipoDaImagem = (rel: string) => TIPOS_DE_IMAGEM[(rel.split(".").pop() ?? "").toLowerCase()] ?? null;

// ---------- HTML ----------

/** Escapa texto para HTML (conteúdo e atributo). */
export const esc = (s: string) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

interface Contexto {
  /** Caminho dentro de arquivos/ → imagem embutida (data:). */
  imagens: Map<string, string>;
  /** Código do diagrama → imagem embutida (data:). */
  diagramas: Map<string, string>;
  /** Para onde aponta o link para outra página: a âncora (arquivo único) ou o arquivo vizinho (.zip). null = não foi baixada. */
  hrefDaPagina: (id: string) => string | null;
  /** Começo das âncoras dos títulos desta página (no arquivo único, cada página tem o seu). */
  prefixo: string;
}

function html(f: Inline[], c: Contexto): string {
  return f
    .map((i) => {
      switch (i.t) {
        case "texto":
          return esc(i.v);
        case "negrito":
          return `<strong>${html(i.f, c)}</strong>`;
        case "italico":
          return `<em>${html(i.f, c)}</em>`;
        case "riscado":
          return `<s>${html(i.f, c)}</s>`;
        case "codigo":
          return `<code>${esc(i.v)}</code>`;
        case "quebra":
          return "<br>";
        case "link":
          return `<a href="${esc(i.href)}" rel="noopener noreferrer">${html(i.f, c)}</a>`;
        case "interno": {
          // a página que também foi baixada vira link; o resto (tarefa, pessoa, página que ficou de fora) é só o nome
          const href = i.tipo === "pagina" ? c.hrefDaPagina(i.alvo) : null;
          return href ? `<a class="interno" href="${esc(href)}">${html(i.f, c)}</a>` : `<span class="interno">${html(i.f, c)}</span>`;
        }
        case "anexo":
          return `<span class="anexo" title="Arquivo anexado no Nexo">${html(i.f, c)}</span>`;
        case "tempo":
          return `<span class="tempo">${html(i.f, c)}</span>`;
        case "imagem": {
          const rel = relDaImagem(i.url);
          const dado = rel ? c.imagens.get(rel) : undefined;
          return dado
            ? `<img src="${esc(dado)}" alt="${esc(i.alt)}">`
            : `<span class="sem-imagem">[imagem${i.alt ? `: ${esc(i.alt)}` : ""}]</span>`;
        }
      }
    })
    .join("");
}

function codigoEmHtml(codigo: string, lang: string): string {
  const linhas = realcar(codigo, lang)
    .map((l) => l.map((p) => (p.t ? `<span class="rc-${p.t}">${esc(p.v)}</span>` : esc(p.v))).join(""))
    .join("\n");
  const nome = lang ? NOMES_DE_LINGUAGEM[lang.toLowerCase()] ?? lang : "";
  return `<div class="codigo">${nome ? `<div class="codigo-lang">${esc(nome)}</div>` : ""}<pre><code>${linhas}</code></pre></div>`;
}

function blocosEmHtml(bs: Bloco[], c: Contexto, sumario?: ItemDoSumario[]): string {
  let titulo = 0;
  return bs
    .map((b) => {
      switch (b.t) {
        case "paragrafo":
          return `<p>${html(b.f, c)}</p>`;
        case "titulo": {
          // o título da página é o h1: os do texto descem um nível
          const n = Math.min(6, b.nivel + 1);
          const a = sumario?.[titulo++];
          return `<h${n}${a ? ` id="${esc(c.prefixo + a.id)}"` : ""}>${html(b.f, c)}</h${n}>`;
        }
        case "lista": {
          const tarefas = b.itens.length > 0 && b.itens.every((i) => i.tarefa);
          const itens = b.itens
            .map((it) =>
              it.tarefa
                ? `<li class="${it.feito ? "feito" : "a-fazer"}"><span class="caixa" aria-label="${it.feito ? "Feito" : "A fazer"}">${it.feito ? "&#10003;" : ""}</span><div class="texto">${blocosEmHtml(it.f, c)}</div></li>`
                : `<li>${blocosEmHtml(it.f, c)}</li>`,
            )
            .join("");
          if (tarefas) return `<ul class="tarefas">${itens}</ul>`;
          return b.ordenada ? `<ol${b.inicio !== 1 ? ` start="${Math.max(0, Math.round(b.inicio))}"` : ""}>${itens}</ol>` : `<ul>${itens}</ul>`;
        }
        case "citacao":
          return `<blockquote>${blocosEmHtml(b.f, c)}</blockquote>`;
        case "destaque": {
          const t = b.titulo.length ? html(b.titulo, c) : esc(NOME_DO_DESTAQUE[b.tipo]);
          const corpo = blocosEmHtml(b.f, c);
          // o que abre e fecha vai aberto: no papel não há como clicar
          return b.recolhivel
            ? `<details class="destaque destaque-${b.tipo}" open><summary>${t}</summary>${corpo}</details>`
            : `<aside class="destaque destaque-${b.tipo}"><p class="destaque-titulo">${t}</p>${corpo}</aside>`;
        }
        case "indice": {
          if (!sumario?.length) return "";
          const itens = sumario
            .map((s) => `<li style="padding-left:${(s.nivel - 1) * 1.2}em"><a href="#${esc(c.prefixo + s.id)}">${esc(s.texto)}</a></li>`)
            .join("");
          return `<nav class="indice-da-pagina" aria-label="Nesta página"><p>Nesta página</p><ul>${itens}</ul></nav>`;
        }
        case "codigo": {
          if (ehMermaid(b.lang)) {
            const dado = c.diagramas.get(b.v);
            if (dado) return `<figure class="diagrama"><img src="${esc(dado)}" alt="Diagrama"></figure>`;
          }
          return codigoEmHtml(b.v, b.lang);
        }
        case "divisor":
          return "<hr>";
        case "tabela": {
          const alinhar = (a: "left" | "center" | "right" | null) => (a ? ` style="text-align:${a}"` : "");
          const cab = b.cabecalho.map((h) => `<th${alinhar(h.alinhar)}>${html(h.f, c)}</th>`).join("");
          const linhas = b.linhas.map((l) => `<tr>${l.map((cel, k) => `<td${alinhar(b.cabecalho[k]?.alinhar ?? null)}>${html(cel, c)}</td>`).join("")}</tr>`).join("");
          return `<table><thead><tr>${cab}</tr></thead><tbody>${linhas}</tbody></table>`;
        }
      }
    })
    .join("\n");
}

/** O corpo de uma página em HTML (sem o título). */
export function corpoDaPaginaEmHtml(md: string, c: Contexto): string {
  const blocos = analisarMarkdown(md || "");
  return blocosEmHtml(blocos, c, sumarioDosBlocos(blocos));
}

/** A linha embaixo do título: categoria, tags, estado e a última mudança. */
function linhaDeDetalhes(p: Pagina, categorias: Categoria[]): string {
  const partes: string[] = [];
  const cat = categorias.find((x) => x.id === p.categoriaId);
  if (cat) partes.push(`Categoria: ${esc(cat.nome)}`);
  if (p.tags.length) partes.push(`Tags: ${p.tags.map(esc).join(", ")}`);
  const estado = ESTADOS_PAGINA.find((e) => e.id === (p.estado ?? "rascunho"));
  if (estado) partes.push(esc(estado.nome));
  if (p.atualizadaEm) partes.push(`Atualizada em ${esc(formatarData(p.atualizadaEm.slice(0, 10)))}`);
  return partes.length ? `<p class="detalhes">${partes.join(" &middot; ")}</p>` : "";
}

/**
 * O estilo do arquivo baixado: claro (é papel), letra do sistema, nada de fora.
 *
 * As caixas da margem da folha (`@top-left`, `@bottom-right`, do Chrome e do Edge 131 em diante) fazem duas coisas:
 * o número da página no rodapé e, por existirem, tiram o cabeçalho e o rodapé que o navegador põe por conta própria
 * quando "Cabeçalhos e rodapés" está ligado (a data, o título e o endereço, que no PDF do Nexo seria "about:srcdoc").
 * O navegador tira o dele de cada lado em que o documento define uma caixa, por isso o `@top-left` vazio (medido no
 * Chromium 158 com `printToPDF`). Navegador mais antigo ignora as caixas e mostra os dele, se a opção estiver ligada.
 * Nada do usuário entra aqui: o estilo é texto fixo.
 */
export const ESTILO_DO_DOCUMENTO = `
@page {
  size: A4; margin: 18mm 16mm;
  @top-left { content: ""; }
  @bottom-right { content: "Página " counter(page) " de " counter(pages); font-family: "Segoe UI", system-ui, -apple-system, Arial, sans-serif; font-size: 8pt; color: #8c959f; }
}
:root { color-scheme: light; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; background: #fff; color: #1f2328; font-family: "Segoe UI", system-ui, -apple-system, Arial, sans-serif; font-size: 10.5pt; line-height: 1.55; }
main { max-width: 860px; margin: 0 auto; padding: 36px 32px 56px; }
@media print { main { max-width: none; padding: 0; } }
h1 { font-size: 22pt; line-height: 1.2; margin: 0 0 6px; letter-spacing: -0.01em; }
h2 { font-size: 15pt; line-height: 1.3; margin: 1.6em 0 0.5em; padding-bottom: 0.2em; border-bottom: 1px solid #e3e6ea; }
h3 { font-size: 12.5pt; margin: 1.35em 0 0.4em; }
h4, h5, h6 { font-size: 11pt; margin: 1.2em 0 0.3em; }
h2, h3, h4 { break-after: avoid; }
p { margin: 0.55em 0; }
a { color: #3451b2; }
ul, ol { padding-left: 1.5em; margin: 0.5em 0; }
li { margin: 0.15em 0; }
li > p { margin: 0.15em 0; }
hr { border: 0; border-top: 1px solid #d0d7de; margin: 1.6em 0; }
img { max-width: 100%; height: auto; }
p > img { display: block; margin: 0.6em 0; border: 1px solid #e3e6ea; border-radius: 6px; }
code { font-family: Consolas, "Cascadia Mono", ui-monospace, monospace; font-size: 0.9em; background: #f1f3f5; border-radius: 4px; padding: 0.1em 0.35em; }
blockquote { margin: 0.8em 0; padding: 0.1em 0 0.1em 1em; border-left: 3px solid #d0d7de; color: #57606a; }
table { width: 100%; border-collapse: collapse; margin: 0.9em 0; font-size: 0.95em; }
th, td { border: 1px solid #d0d7de; padding: 5px 9px; text-align: left; vertical-align: top; }
th { background: #f6f8fa; font-weight: 600; }
tr { break-inside: avoid; }
.codigo { margin: 0.9em 0; border: 1px solid #e3e6ea; border-radius: 8px; background: #f6f8fa; overflow: hidden; break-inside: avoid; }
.codigo-lang { padding: 4px 12px; border-bottom: 1px solid #e3e6ea; color: #6a737d; font-size: 8pt; }
.codigo pre { margin: 0; padding: 10px 12px; white-space: pre-wrap; word-break: break-word; font-family: Consolas, "Cascadia Mono", ui-monospace, monospace; font-size: 9pt; line-height: 1.45; }
.codigo code { background: none; padding: 0; font-size: inherit; }
.rc-comentario { color: #6a737d; font-style: italic; }
.rc-texto { color: #116329; }
.rc-numero { color: #953800; }
.rc-palavra { color: #3451b2; font-weight: 600; }
.rc-chave { color: #0550ae; }
.rc-sinal { color: #cf222e; }
.destaque { margin: 0.9em 0; padding: 0.6em 0.95em; border: 1px solid #d0d7de; border-left-width: 4px; border-radius: 8px; background: #f6f8fa; break-inside: avoid; }
.destaque > :last-child { margin-bottom: 0.2em; }
.destaque-titulo, .destaque > summary { margin: 0 0 0.3em; font-weight: 600; list-style: none; }
.destaque > summary::-webkit-details-marker { display: none; }
.destaque-nota, .destaque-pergunta { border-color: #b6c8f0; border-left-color: #3451b2; background: #f2f6fd; }
.destaque-dica, .destaque-sucesso { border-color: #b7dfc1; border-left-color: #1f883d; background: #f1faf3; }
.destaque-importante, .destaque-exemplo { border-color: #d6c6f5; border-left-color: #8250df; background: #f7f3fe; }
.destaque-atencao { border-color: #ecd59a; border-left-color: #b8860b; background: #fdf8ea; }
.destaque-perigo { border-color: #f1c0c0; border-left-color: #cf222e; background: #fdf3f3; }
ul.tarefas { list-style: none; padding-left: 0.2em; }
ul.tarefas li { display: flex; gap: 0.55em; align-items: flex-start; }
ul.tarefas .caixa { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 1em; height: 1em; margin-top: 0.28em; border: 1.5px solid #8c959f; border-radius: 3px; font-size: 0.8em; line-height: 1; }
ul.tarefas li.feito .caixa { border-color: #1f883d; background: #1f883d; color: #fff; }
ul.tarefas li.feito > .texto { color: #6a737d; text-decoration: line-through; }
ul.tarefas .texto { min-width: 0; }
ul.tarefas .texto > p { margin: 0; }
figure.diagrama { margin: 1em 0; text-align: center; break-inside: avoid; }
figure.diagrama img { max-height: 235mm; }
.interno { font-weight: 600; }
span.interno { color: #1f2328; }
.anexo { font-weight: 600; }
.anexo::after { content: " (anexo)"; font-weight: 400; color: #6a737d; font-size: 0.9em; }
.sem-imagem { color: #6a737d; font-style: italic; }
.indice-da-pagina { margin: 1em 0; padding: 0.7em 1em; border: 1px solid #e3e6ea; border-radius: 8px; break-inside: avoid; }
.indice-da-pagina p { margin: 0 0 0.3em; font-weight: 600; }
.indice-da-pagina ul { list-style: none; margin: 0; padding: 0; }
.caminho { margin: 0 0 4px; color: #6a737d; font-size: 9pt; }
.detalhes { margin: 0; color: #57606a; font-size: 9pt; }
.cabecalho-da-pagina { margin-bottom: 18px; padding-bottom: 12px; border-bottom: 1px solid #e3e6ea; }
.aviso-de-video { margin: 0.4em 0 0; color: #57606a; font-size: 9pt; }
.pagina + .pagina { margin-top: 64px; padding-top: 40px; border-top: 2px solid #e3e6ea; }
@media print { .pagina + .pagina { break-before: page; margin-top: 0; padding-top: 0; border-top: 0; } }
.capa { margin-bottom: 36px; }
.capa h1 { font-size: 26pt; }
.capa .detalhes { margin-top: 4px; }
.indice-geral { margin-top: 24px; }
.indice-geral h2 { margin-top: 0; }
.indice-geral ol { list-style: none; margin: 0; padding: 0; }
.indice-geral li { margin: 0.2em 0; }
.indice-geral a { color: #1f2328; text-decoration: none; }
@media print { .capa { break-after: page; } }
.rodape { margin-top: 48px; padding-top: 8px; border-top: 1px solid #e3e6ea; color: #8c959f; font-size: 8.5pt; }
`;

/** A política de conteúdo do arquivo baixado: nada de script, nada de fora (nem no quadro em que o PDF é impresso). */
export const POLITICA_DO_DOCUMENTO = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

export interface OpcoesDoDocumento {
  /** O que vai no <title> e na capa. */
  titulo: string;
  paginas: PaginaParaBaixar[];
  categorias: Categoria[];
  imagens: Map<string, string>;
  diagramas: Map<string, string>;
  /** Link para outra página baixada: devolve o endereço, ou null para deixar só o nome. */
  hrefDaPagina: (id: string) => string | null;
  /** Capa com o índice (só faz sentido com mais de uma página). */
  indice: boolean;
  detalhes: boolean;
  /** Hoje (AAAA-MM-DD), para o rodapé. */
  hoje: string;
}

/** Um documento HTML completo, com uma ou várias páginas. */
export function documentoHtml(o: OpcoesDoDocumento): string {
  const varias = o.paginas.length > 1;
  const artigos = o.paginas
    .map((x) => {
      const p = x.pagina;
      const c: Contexto = { imagens: o.imagens, diagramas: o.diagramas, hrefDaPagina: o.hrefDaPagina, prefixo: varias ? `pg-${p.id}-` : "" };
      const caminho = x.caminho.length ? `<p class="caminho">${x.caminho.map(esc).join(" &rsaquo; ")}</p>` : "";
      const video = p.tipo === "video" ? `<p class="aviso-de-video">Página de vídeo: o vídeo fica no Nexo; aqui estão as anotações.</p>` : "";
      return [
        `<article class="pagina" id="pg-${esc(p.id)}">`,
        `<header class="cabecalho-da-pagina">${caminho}<h1>${esc(nomeDaPagina(p))}</h1>${o.detalhes ? linhaDeDetalhes(p, o.categorias) : ""}${video}</header>`,
        corpoDaPaginaEmHtml(p.texto, c),
        `</article>`,
      ].join("\n");
    })
    .join("\n");
  const capa =
    varias && o.indice
      ? [
          `<header class="capa"><h1>${esc(o.titulo)}</h1><p class="detalhes">${o.paginas.length} páginas &middot; baixadas do Nexo em ${esc(formatarData(o.hoje))}</p>`,
          `<nav class="indice-geral" aria-label="Índice"><h2>Índice</h2><ol>`,
          o.paginas.map((x) => `<li style="padding-left:${x.nivel * 1.4}em"><a href="#pg-${esc(x.pagina.id)}">${esc(nomeDaPagina(x.pagina))}</a></li>`).join(""),
          `</ol></nav></header>`,
        ].join("")
      : "";
  return [
    "<!DOCTYPE html>",
    `<html lang="pt-BR">`,
    "<head>",
    `<meta charset="utf-8">`,
    `<meta http-equiv="Content-Security-Policy" content="${POLITICA_DO_DOCUMENTO}">`,
    `<meta name="referrer" content="no-referrer">`,
    `<meta name="viewport" content="width=device-width, initial-scale=1">`,
    `<meta name="generator" content="Nexo">`,
    `<title>${esc(o.titulo)}</title>`,
    `<style>${ESTILO_DO_DOCUMENTO}</style>`,
    "</head>",
    "<body>",
    "<main>",
    capa,
    artigos,
    `<footer class="rodape">Baixado do Nexo em ${esc(formatarData(o.hoje))}.</footer>`,
    "</main>",
    "</body>",
    "</html>",
  ].join("\n");
}

/**
 * Os documentos a montar para um pedido: um só (juntar, ou uma página só) ou um por página, com o caminho de
 * cada um dentro do .zip e os links entre eles. Não lê nada: recebe as páginas, as imagens e os diagramas prontos.
 */
export function documentosDoPedido(entrada: {
  pedido: Pick<PedidoDeExportacao, "formato" | "juntar" | "indice" | "detalhes">;
  lista: PaginaParaBaixar[];
  categorias: Categoria[];
  imagens: Map<string, string>;
  diagramas: Map<string, string>;
  hoje: string;
}): { arquivo: string; html: string }[] {
  const { pedido, lista } = entrada;
  if (!lista.length) return [];
  const comuns = { categorias: entrada.categorias, imagens: entrada.imagens, diagramas: entrada.diagramas, detalhes: pedido.detalhes, hoje: entrada.hoje };
  if (pedido.juntar || lista.length === 1) {
    const incluidas = new Set(lista.map((x) => x.pagina.id));
    const titulo = lista.length === 1 ? nomeDaPagina(lista[0].pagina) : tituloDoConjunto(lista);
    return [{
      arquivo: `${nomeDeArquivo(titulo)}.${pedido.formato}`,
      html: documentoHtml({ ...comuns, titulo, paginas: lista, indice: pedido.indice, hrefDaPagina: (id) => (incluidas.has(id) ? `#pg-${id}` : null) }),
    }];
  }
  const caminhos = caminhosNoZip(lista, pedido.formato);
  return lista.map((x) => {
    const meu = caminhos.get(x.pagina.id)!;
    // no .zip em HTML, o link para outra página baixada abre o arquivo vizinho; no PDF, fica só o nome
    // (o link de um PDF para outro arquivo depende de onde ele for parar, e quase sempre quebra)
    const hrefDaPagina = (id: string) => {
      if (id === x.pagina.id) return "#";
      const outro = caminhos.get(id);
      return outro && pedido.formato === "html" ? caminhoRelativo(meu, outro) : null;
    };
    return { arquivo: meu, html: documentoHtml({ ...comuns, titulo: nomeDaPagina(x.pagina), paginas: [x], indice: false, hrefDaPagina }) };
  });
}

/** O nome do .zip de um pedido separado. */
export const nomeDoZip = (lista: PaginaParaBaixar[]) => `${nomeDeArquivo(tituloDoConjunto(lista))}.zip`;
