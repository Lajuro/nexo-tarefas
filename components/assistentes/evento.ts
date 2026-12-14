// O pedido de abrir um assistente do Copilot (3.35) de qualquer tela, separado das janelas
// (components/assistentes/Assistentes.tsx) para quem só precisa pedir não puxar as quatro janelas junto.

export type PedidoDeAssistente =
  /** Limpar pendências: sem `tarefaIds`, todas as tarefas abertas; com, só essas (a página da tarefa, o filtro de Pendências). */
  | { tipo: "limpar"; tarefaIds?: string[] }
  | { tipo: "destravar"; tarefaId: string }
  | { tipo: "quebrar"; tarefaId: string }
  | { tipo: "semana" }
  /** Ver o plano da semana que está guardado no navegador. */
  | { tipo: "plano" }
  /** Revisar a semana (3.38): o que andou, o que emperrou e o que mudar. */
  | { tipo: "revisao" };

export const EVENTO_ASSISTENTE = "nexo:assistente";

/** Abre o assistente por cima de onde o usuário está. */
export function pedirAssistente(pedido: PedidoDeAssistente) {
  window.dispatchEvent(new CustomEvent<PedidoDeAssistente>(EVENTO_ASSISTENTE, { detail: pedido }));
}
