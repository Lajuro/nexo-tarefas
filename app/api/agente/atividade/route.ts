import { NextResponse } from "next/server";
import { ErroDoAgente } from "@/lib/agente";
import { atividadeDoAgente, desfazerAcao, pulsoDoAgente } from "@/lib/agente-servidor";
import { ErroConflito, ErroSomenteLeitura, definirAgente, definirModoDoAgente, estadoDoAgente } from "@/lib/armazenamento";
export const dynamic = "force-dynamic";

// O lado do DONO da porta do agente (3.43): é o que a tela usa.
//   GET  /api/agente/atividade              o interruptor e a lista "O que o agente fez"
//   GET  /api/agente/atividade?depois=N     o pulso: o que mudou depois da batida N (em memória, sem ler a pasta)
//   POST /api/agente/atividade  { acao: "desfazer", id }  |  { acao: "ligar" }  |  { acao: "desligar" }  |  { acao: "modo", modo: "direto" | "propor" }
// Ligar, desligar e trocar o modo (3.45) só valem vindos da própria tela do app (o navegador diz "same-origin"): um agente não liga a
// porta sozinho por engano. Não é barreira contra um programa malicioso nesta máquina, que já alcança a pasta de dados.

export const GET = async (req: Request) => {
  try {
    const depois = new URL(req.url).searchParams.get("depois");
    if (depois !== null) return NextResponse.json(await pulsoDoAgente(Number.isFinite(Number(depois)) ? Number(depois) : 0));
    const estado = await estadoDoAgente();
    // a pasta do app vai junto para a tela montar o texto que o dono cola na conversa com o agente
    return NextResponse.json({ ...estado, pastaDoApp: process.cwd(), acoes: await atividadeDoAgente(60).catch(() => []) });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 500 });
  }
};

export const POST = async (req: Request) => {
  try {
    const corpo = ((await req.json().catch(() => null)) ?? {}) as { acao?: unknown; id?: unknown; modo?: unknown };
    if (corpo.acao === "desfazer") {
      if (typeof corpo.id !== "string") throw new ErroDoAgente("Falta o id da ação.");
      return NextResponse.json(await desfazerAcao(corpo.id, "Você"));
    }
    if (corpo.acao === "ligar" || corpo.acao === "desligar") {
      if (req.headers.get("sec-fetch-site") !== "same-origin") {
        return NextResponse.json({ erro: "Ligar ou desligar a porta do agente é só pela tela do Nexo, em Configurações > Agente." }, { status: 403 });
      }
      const antes = await estadoDoAgente();
      if (antes.porVariavel) throw new ErroDoAgente("A porta está ligada pela variável NEXO_AGENTE_LIGADO do servidor. Para desligar, tire a variável e reinicie o Nexo.");
      return NextResponse.json(await definirAgente(corpo.acao === "ligar"));
    }
    if (corpo.acao === "modo") {
      if (req.headers.get("sec-fetch-site") !== "same-origin") {
        return NextResponse.json({ erro: "Escolher se o agente grava direto ou só propõe é só pela tela do Nexo, em Configurações > Agente." }, { status: 403 });
      }
      if (corpo.modo !== "direto" && corpo.modo !== "propor") throw new ErroDoAgente('O modo é "direto" ou "propor".');
      return NextResponse.json(await definirModoDoAgente(corpo.modo));
    }
    throw new ErroDoAgente("Ação desconhecida.");
  } catch (e) {
    const doAgente = e instanceof ErroDoAgente || (e as Error)?.name === "ErroDoAgente";
    const status = doAgente ? 400 : e instanceof ErroConflito ? 409 : e instanceof ErroSomenteLeitura ? 423 : 500;
    return NextResponse.json({ erro: (e as Error).message }, { status });
  }
};
