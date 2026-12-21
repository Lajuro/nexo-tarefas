// Caixa do agente (3.45): o que um agente de IA deixou esperando o dono. Aqui só as regras puras: o que está
// pendente, como um item fica resolvido, quando a lista é podada e como a linha "o que muda" vira um pedido.
// Quem lê a pasta, roda a ferramenta e grava é lib/agente-servidor.ts.

import { type ItemDaCaixa, type ResolucaoDaCaixa, agoraISO } from "./tipos";

/** Quantas propostas e perguntas podem esperar o dono ao mesmo tempo. Acima disso o agente é avisado para parar. */
export const MAX_PENDENTES_DA_CAIXA = 60;
/** Resolvidos que ficam na lista (os mais recentes). O que sai vai para a lixeira, como em toda coleção. */
export const MAX_RESOLVIDOS_DA_CAIXA = 100;
/** Só poda quando passa disto, para não gerar um arquivo de lixeira a cada resposta. */
const FOLGA_DOS_RESOLVIDOS = 40;

export const pendente = (i: ItemDaCaixa) => !i.resolucao;
/** Os pendentes, do mais antigo para o mais novo (a ordem em que as propostas têm que ser aplicadas). */
export function pendentesDaCaixa(items: readonly ItemDaCaixa[] | undefined): ItemDaCaixa[] {
  return (items ?? []).filter(pendente).sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
}
export const propostasPendentes = (items: readonly ItemDaCaixa[] | undefined) => pendentesDaCaixa(items).filter((i) => i.tipo === "proposta");
export const perguntasPendentes = (items: readonly ItemDaCaixa[] | undefined) => pendentesDaCaixa(items).filter((i) => i.tipo === "pergunta");

/** Os resolvidos, do mais recente para o mais antigo. */
export function resolvidosDaCaixa(items: readonly ItemDaCaixa[] | undefined): ItemDaCaixa[] {
  return (items ?? []).filter((i) => !pendente(i)).sort((a, b) => (b.resolvidoEm ?? "").localeCompare(a.resolvidoEm ?? ""));
}

/** A lista com o item resolvido. `erro: ""` vai junto de propósito: o servidor mescla com o disco, e é assim que o erro antigo sai. */
export function comItemResolvido(
  items: readonly ItemDaCaixa[], id: string, resolucao: ResolucaoDaCaixa, extra: { resposta?: string; acaoId?: string } = {}, agora = agoraISO(),
): ItemDaCaixa[] {
  return items.map((i) => (i.id === id ? { ...i, resolucao, resolvidoEm: agora, erro: "", ...(extra.resposta ? { resposta: extra.resposta.slice(0, 2000) } : {}), ...(extra.acaoId ? { acaoId: extra.acaoId } : {}) } : i));
}

/** A lista com o erro da última tentativa de aprovar anotado no item (que continua pendente). */
export function comErroNoItem(items: readonly ItemDaCaixa[], id: string, erro: string): ItemDaCaixa[] {
  return items.map((i) => (i.id === id ? { ...i, erro: erro.slice(0, 600) } : i));
}

/** Tira os resolvidos mais antigos quando eles passam do teto com folga. Pendente nunca sai. */
export function caixaPodada(items: readonly ItemDaCaixa[]): ItemDaCaixa[] {
  const resolvidos = resolvidosDaCaixa(items);
  if (resolvidos.length <= MAX_RESOLVIDOS_DA_CAIXA + FOLGA_DOS_RESOLVIDOS) return [...items];
  const ficam = new Set(resolvidos.slice(0, MAX_RESOLVIDOS_DA_CAIXA).map((i) => i.id));
  return items.filter((i) => pendente(i) || ficam.has(i.id));
}

const IRREGULARES: Record<string, string> = { Pôs: "Pôr", Refez: "Refazer", Fez: "Fazer", Desfez: "Desfazer" };

/**
 * A linha do que a ação fez ("Registrou a reunião em X") como pedido ("Registrar a reunião em X"), para a proposta
 * que ainda não aconteceu. Só troca o primeiro verbo, e só quando o reconhece; senão devolve a linha como veio.
 */
export function comoPedido(resumo: string): string {
  const m = /^(\p{Lu}\p{L}+)(?=\s|$)/u.exec(resumo);
  if (!m) return resumo;
  const v = m[1];
  const infinitivo = IRREGULARES[v] ?? (v.endsWith("ou") ? `${v.slice(0, -2)}ar` : v.endsWith("iu") ? `${v.slice(0, -2)}ir` : v.endsWith("eu") ? `${v.slice(0, -2)}er` : null);
  return infinitivo ? infinitivo + resumo.slice(v.length) : resumo;
}

/** O nome de um parâmetro como rótulo ("proximos_passos" vira "Proximos passos"): é o que a prévia da proposta mostra. */
export function rotuloDoParametro(nome: string): string {
  const t = nome.replace(/_/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Um valor de argumento como texto para o dono ler na prévia. Nunca é interpretado: só mostrado. */
export function valorEmTextoDaProposta(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "sim" : "não";
  if (Array.isArray(v)) {
    return v.map((x) => {
      if (x && typeof x === "object" && !Array.isArray(x)) {
        const o = x as Record<string, unknown>;
        const principal = typeof o.texto === "string" ? o.texto : "";
        const resto = Object.entries(o).filter(([k, y]) => k !== "texto" && y !== null && y !== undefined && y !== "").map(([k, y]) => `${k.replace(/_/g, " ")}: ${typeof y === "string" ? y : JSON.stringify(y)}`);
        return `- ${[principal, resto.join(", ")].filter(Boolean).join(principal ? " (" : "")}${principal && resto.length ? ")" : ""}`;
      }
      return `- ${valorEmTextoDaProposta(x)}`;
    }).join("\n");
  }
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return "";
  }
}

/** Os argumentos de uma proposta como linhas para ler (rótulo e texto), sem os vazios. */
export function detalhesDaProposta(argumentos: Record<string, unknown> | undefined): { rotulo: string; texto: string }[] {
  return Object.entries(argumentos ?? {}).flatMap(([k, v]) => {
    const texto = valorEmTextoDaProposta(v).slice(0, 6000);
    return texto ? [{ rotulo: rotuloDoParametro(k), texto }] : [];
  });
}
