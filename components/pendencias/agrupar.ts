// Lógica pura da tela de Pendências: junta os passos em aberto e os organiza
// por tarefa, por prazo ou por pessoa. Nada aqui grava dados.

import { DIAS_ANTIGO, chaveDoAtraso } from "@/lib/atrasados";
import { LIMITES, aberta, passoEhMeu } from "@/lib/lembretes";
import { chaveDoResponsavel } from "@/lib/passos";
import { acharPessoa } from "@/lib/pessoas";
import { Passo, Pessoa, Registro, Tarefa, diasAte, semAcento } from "@/lib/tipos";

export type Agrupamento = "tarefa" | "prazo" | "pessoa";
export const AGRUPAMENTOS: Agrupamento[] = ["tarefa", "prazo", "pessoa"];

/** `antigos` (4.5): o que venceu há mais de 30 dias fica à parte, para não esconder o atraso que ainda está vivo. */
export type Faixa = "atrasados" | "hoje" | "semana" | "depois" | "antigos" | "sem";

/** O recorte pedido por outra tela (`/pendencias?ver=`): só os atrasados, ou só os antigos. */
export type Ver = "atrasados" | "antigos";
export const lerVer = (x: string | null): Ver | null => (x === "atrasados" || x === "antigos" ? x : null);

export interface Pendencia {
  tarefa: Tarefa;
  registro: Registro;
  passo: Passo;
  /** Dias desde o registro que criou o passo. */
  idade: number;
  /** Aberto há tempo demais (LIMITES.passoAntigo): merece um empurrão. */
  antigo: boolean;
  meu: boolean;
}

export interface Grupo {
  chave: string;
  tipo: Agrupamento;
  itens: Pendencia[];
  tarefa?: Tarefa;
  faixa?: Faixa;
  /** Nome do responsável, ou "" para o grupo "Meus". */
  pessoa?: string;
}

/**
 * Todos os passos de tarefas abertas que ainda não foram feitos.
 * `manter` segura na lista os passos recém-marcados, para o visto aparecer antes de o item sair.
 */
export function coletarPendencias(tarefas: Tarefa[], manter?: ReadonlySet<string>): Pendencia[] {
  const out: Pendencia[] = [];
  for (const tarefa of tarefas) {
    if (!aberta(tarefa)) continue;
    for (const registro of tarefa.registros) {
      const idade = Math.max(0, -(diasAte(registro.data) ?? 0));
      for (const passo of registro.proximosPassos) {
        if (passo.feito && !manter?.has(passo.id)) continue;
        out.push({ tarefa, registro, passo, idade, antigo: idade >= LIMITES.passoAntigo, meu: passoEhMeu(passo) });
      }
    }
  }
  return out;
}

export function combinaComFiltro(p: Pendencia, termo: string) {
  const t = semAcento(termo.trim());
  if (!t) return true;
  return [p.passo.texto, p.passo.responsavel ?? "", p.tarefa.titulo, p.registro.titulo].some((s) => semAcento(s).includes(t));
}

export function faixaDoPasso(p: Passo): Faixa {
  if (!p.prazo) return "sem";
  const d = diasAte(p.prazo);
  if (d === null) return "sem";
  if (d < 0) return d < -DIAS_ANTIGO ? "antigos" : "atrasados";
  if (d === 0) return "hoje";
  return d <= 7 ? "semana" : "depois";
}

export const estaAtrasado = (p: Passo) => faixaDoPasso(p) === "atrasados" || faixaDoPasso(p) === "antigos";
export const combinaComVer = (p: Pendencia, ver: Ver | null) => !ver || (ver === "antigos" ? faixaDoPasso(p.passo) === "antigos" : estaAtrasado(p.passo));

/** A pendência como alvo de uma decisão em lote, e a chave dela na seleção. */
export const alvoDe = (p: Pendencia) => ({ tipo: "passo" as const, tarefaId: p.tarefa.id, registroId: p.registro.id, passoId: p.passo.id });
export const chaveDaPendencia = (p: Pendencia) => chaveDoAtraso(alvoDe(p));

/**
 * Quanto a lista mostra de início e quanto abre a cada "Mostrar mais" (4.5). Com um ano de uso são centenas de
 * passos: a tela inteira de uma vez eram cem telas de rolagem, e ninguém lê o fim. A contagem do grupo é sempre a
 * de verdade, e selecionar o grupo pega também o que está escondido.
 */
export const TETO_DO_GRUPO: Record<Agrupamento, number> = { tarefa: 5, prazo: 10, pessoa: 10 };
export const MAIS_LINHAS = 25;
export const TETO_DE_GRUPOS = 8;
/** Quantos mostrar: não esconde uma ou duas linhas só para pôr um botão no lugar delas. */
export const quantosCabem = (total: number, teto: number) => (total <= teto + 2 ? total : teto);

const ORDEM_FAIXAS: Faixa[] = ["atrasados", "hoje", "semana", "depois", "antigos", "sem"];

// Com prazo primeiro (o mais próximo antes); sem prazo, o mais antigo antes.
const porPrazoDoPasso = (a: Pendencia, b: Pendencia) =>
  (a.passo.prazo ?? "9999").localeCompare(b.passo.prazo ?? "9999") || b.idade - a.idade;

const porTarefa = (a: Tarefa, b: Tarefa) =>
  b.prioridade - a.prioridade || (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999") || a.titulo.localeCompare(b.titulo);

/** `pessoas`: o cadastro. Por pessoa, "Marina" e "Marina Souza" (apelido dela) caem no mesmo grupo, com o nome do cadastro. */
export function agrupar(itens: Pendencia[], modo: Agrupamento, pessoas: Pessoa[] = []): Grupo[] {
  if (modo === "tarefa") {
    const mapa = new Map<string, Grupo>();
    for (const p of itens) {
      let g = mapa.get(p.tarefa.id);
      if (!g) mapa.set(p.tarefa.id, (g = { chave: `t:${p.tarefa.id}`, tipo: "tarefa", tarefa: p.tarefa, itens: [] }));
      g.itens.push(p);
    }
    return [...mapa.values()]
      .map((g) => ({ ...g, itens: g.itens.sort(porPrazoDoPasso) }))
      .sort((a, b) => porTarefa(a.tarefa!, b.tarefa!));
  }

  if (modo === "prazo") {
    return ORDEM_FAIXAS.map<Grupo>((faixa) => ({
      chave: `f:${faixa}`,
      tipo: "prazo",
      faixa,
      itens: itens
        .filter((p) => faixaDoPasso(p.passo) === faixa)
        .sort((a, b) => porPrazoDoPasso(a, b) || porTarefa(a.tarefa, b.tarefa)),
    })).filter((g) => g.itens.length);
  }

  const meus: Grupo = { chave: "p:", tipo: "pessoa", pessoa: "", itens: [] };
  const outros = new Map<string, Grupo>();
  for (const p of itens) {
    if (p.meu) {
      meus.itens.push(p);
      continue;
    }
    const escrito = (p.passo.responsavel ?? "").trim();
    const chave = chaveDoResponsavel(escrito, pessoas);
    let g = outros.get(chave);
    if (!g) outros.set(chave, (g = { chave: `p:${chave}`, tipo: "pessoa", pessoa: acharPessoa(pessoas, escrito)?.nome ?? escrito, itens: [] }));
    g.itens.push(p);
  }
  const ordenar = (g: Grupo) => ({ ...g, itens: g.itens.sort((a, b) => porPrazoDoPasso(a, b) || porTarefa(a.tarefa, b.tarefa)) });
  return [
    ...(meus.itens.length ? [ordenar(meus)] : []),
    ...[...outros.values()].map(ordenar).sort((a, b) => b.itens.length - a.itens.length || a.pessoa!.localeCompare(b.pessoa!)),
  ];
}
