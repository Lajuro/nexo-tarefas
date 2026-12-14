"use client";

// O anfitrião dos assistentes do Copilot (3.35): montado uma vez na moldura, ouve `pedirAssistente()` e abre a
// janela pedida por cima da tela em que o usuário está. Uma janela por vez.

import { useEffect, useState } from "react";
import { JanelaDestravar } from "./Destravar";
import { EVENTO_ASSISTENTE, type PedidoDeAssistente } from "./evento";
import { JanelaLimpar } from "./Limpar";
import { JanelaQuebrar } from "./Quebrar";
import { JanelaRevisao } from "./Revisao";
import { JanelaPlano, JanelaSemana } from "./Semana";

export function Assistentes() {
  // o pedido continua guardado depois de fechar, para a janela sair com animação sem perder o conteúdo
  const [pedido, setPedido] = useState<PedidoDeAssistente | null>(null);
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    const abrir = (e: Event) => {
      setPedido((e as CustomEvent<PedidoDeAssistente>).detail);
      setAberto(true);
    };
    window.addEventListener(EVENTO_ASSISTENTE, abrir);
    return () => window.removeEventListener(EVENTO_ASSISTENTE, abrir);
  }, []);
  const fechar = () => setAberto(false);
  const de = (tipo: PedidoDeAssistente["tipo"]) => aberto && pedido?.tipo === tipo;

  return (
    <>
      <JanelaLimpar aberto={de("limpar")} fechar={fechar} tarefaIds={pedido?.tipo === "limpar" ? pedido.tarefaIds : undefined} />
      <JanelaSemana aberto={de("semana")} fechar={fechar} />
      <JanelaPlano aberto={de("plano")} fechar={fechar} />
      <JanelaRevisao aberto={de("revisao")} fechar={fechar} />
      {pedido?.tipo === "destravar" && <JanelaDestravar aberto={de("destravar")} fechar={fechar} tarefaId={pedido.tarefaId} />}
      {pedido?.tipo === "quebrar" && <JanelaQuebrar aberto={de("quebrar")} fechar={fechar} tarefaId={pedido.tarefaId} />}
    </>
  );
}
