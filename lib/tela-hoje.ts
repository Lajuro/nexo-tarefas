"use client";

// A tela Hoje do jeito do usuário (3.13): quais blocos aparecem, a ordem do que não faz parte da lista do dia e o nome na
// saudação. Desde a 4.4 a coluna principal é uma sequência (Agora, Depois, Se sobrar tempo) e a ordem dela é fixa; os ids
// dos blocos continuam os de antes, para o que já estava escondido continuar escondido.
// É preferência (localStorage "nexo:telaHoje"), não dado: pode ser perdida sem prejuízo.

import { useCallback, useMemo } from "react";
import { usePref } from "./preferencias";

/** Todos os blocos da tela Hoje, na ordem em que aparecem por padrão. */
export const BLOCOS_HOJE = ["horizonte", "proxima", "agente", "foco", "captura", "precisa", "rotina", "progresso", "aguardando", "bloqueadas", "semana"] as const;
export type BlocoHoje = (typeof BLOCOS_HOJE)[number];
/** O que o usuário pode reordenar: os painéis da direita e as listas recolhidas no fim (LINHAS_HOJE). */
export const LATERAIS_HOJE = ["rotina", "progresso", "aguardando", "bloqueadas"] as const;
export type LateralHoje = (typeof LATERAIS_HOJE)[number];
/** Destes, os que ficam recolhidos na linha do fim da tela (4.4); os outros são os painéis da direita. */
export const LINHAS_HOJE = ["aguardando", "bloqueadas"] as const;
export const PRIMEIROS_HOJE = ["auto", "precisa", "foco"] as const;
export type PrimeiroHoje = (typeof PRIMEIROS_HOJE)[number];

export const NOME_BLOCO_HOJE: Record<BlocoHoje, { nome: string; descricao: string }> = {
  horizonte: { nome: "Horizonte do dia", descricao: "O céu da hora no topo da tela, com a rotina de hoje correndo pelo fio. Desligado, fica só a saudação." },
  proxima: { nome: "Agora", descricao: "Uma coisa a fazer agora, com o motivo, e os passos da tarefa para marcar ali." },
  agente: { nome: "Agente", descricao: "O que o agente de IA deixou esperando você (perguntas e propostas) e o que ele fez hoje. Só aparece quando há algo." },
  captura: { nome: "Captura rápida", descricao: "O campo para anotar uma tarefa e apertar Enter." },
  precisa: { nome: "Se sobrar tempo", descricao: "O que pede atenção e não está no seu dia: prazo estourado, passo atrasado, retorno pendente. E o que dá para adiantar." },
  foco: { nome: "Depois", descricao: "O resto do dia, na ordem da hora: focos, reuniões e blocos da rotina, com a conta de se cabe." },
  rotina: { nome: "Ponto de hoje", descricao: "A entrada, a hora de sair e os botões do ponto." },
  progresso: { nome: "Progresso de hoje", descricao: "A meta do dia e o que já saiu: passos, registros e tarefas concluídas." },
  aguardando: { nome: "Aguardando", descricao: "De quem você espera resposta e há quantos dias." },
  bloqueadas: { nome: "Bloqueadas e paradas", descricao: "O que travou ou ficou sem novidade." },
  semana: { nome: "7 dias", descricao: "Os prazos e os focos da semana, dia a dia, e o Planejar a semana." },
};

export const TAMANHO_DO_NOME = 24;

export interface TelaHoje {
  ocultos: BlocoHoje[];
  /** Ordem dos painéis da direita e das listas recolhidas. */
  laterais: LateralHoje[];
  /** Até a 4.3, qual dos dois blocos principais vinha primeiro. Sem uso desde a 4.4: continua lido e gravado porque os perfis e códigos de personalização o trazem. */
  primeiro: PrimeiroHoje;
  /** Como chamar o usuário na saudação ("Boa tarde, Fulano"). Vazio: só a saudação. */
  nome: string;
}

export const TELA_HOJE_PADRAO: TelaHoje = { ocultos: [], laterais: [...LATERAIS_HOJE], primeiro: "auto", nome: "" };

const dentro = <T extends string>(lista: readonly T[], x: unknown) =>
  [...new Set(Array.isArray(x) ? x.filter((v): v is string => typeof v === "string").slice(0, 40) : [])].filter((v): v is T => lista.includes(v as T));

/** Nome de saudação: uma linha curta de texto, sem caracteres de controle. É desenhado como texto pelo React. */
export function nomeDeSaudacao(x: unknown) {
  if (typeof x !== "string") return "";
  // caracteres de controle e separadores de linha viram espaço
  return x.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, TAMANHO_DO_NOME).trim();
}

/** Aceita qualquer coisa que venha do localStorage e devolve uma configuração válida. */
export function normalizarTelaHoje(x: unknown): TelaHoje {
  const t = (x && typeof x === "object" ? x : {}) as Partial<Record<keyof TelaHoje, unknown>>;
  const laterais = dentro(LATERAIS_HOJE, t.laterais);
  return {
    ocultos: dentro(BLOCOS_HOJE, t.ocultos),
    laterais: [...laterais, ...LATERAIS_HOJE.filter((l) => !laterais.includes(l))],
    primeiro: PRIMEIROS_HOJE.includes(t.primeiro as PrimeiroHoje) ? (t.primeiro as PrimeiroHoje) : "auto",
    nome: nomeDeSaudacao(t.nome),
  };
}

export function useTelaHoje() {
  const [bruta, setBruta] = usePref<unknown>("telaHoje", {});
  const telaHoje = useMemo(() => normalizarTelaHoje(bruta), [bruta]);
  const mudarTelaHoje = useCallback(
    (parte: Partial<TelaHoje> | ((atual: TelaHoje) => Partial<TelaHoje>)) =>
      setBruta((atual: unknown) => {
        const t = normalizarTelaHoje(atual);
        return normalizarTelaHoje({ ...t, ...(typeof parte === "function" ? parte(t) : parte) });
      }),
    [setBruta],
  );
  const restaurarTelaHoje = useCallback(() => setBruta(TELA_HOJE_PADRAO), [setBruta]);
  return { telaHoje, mudarTelaHoje, restaurarTelaHoje };
}
