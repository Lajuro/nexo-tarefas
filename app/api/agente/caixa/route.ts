import { NextResponse } from "next/server";
import { ErroDoAgente } from "@/lib/agente";
import { caixaParaATela, resolverNaCaixa } from "@/lib/agente-servidor";
import { ErroConflito, ErroSomenteLeitura } from "@/lib/armazenamento";
export const dynamic = "force-dynamic";

// A caixa do agente, do lado do DONO (3.45): é o que a tela usa.
//   GET  /api/agente/caixa   o modo, o que espera o dono (com a prévia de agora), os últimos resolvidos e o que o agente fez hoje
//   POST /api/agente/caixa   { acao: "aprovar" | "recusar" | "dispensar", id }  |  { acao: "aprovar_todas" | "recusar_todas" }
//                            |  { acao: "responder", id, opcao: <número> }  |  { acao: "responder", id, texto }
// Resolver é só pela tela do app (o navegador diz "same-origin"), como ligar a porta: é o dono quem aprova, não o
// agente. Não é barreira contra um programa malicioso nesta máquina, que já alcança a pasta de dados.
// O agente lê a caixa pela ferramenta caixa_de_entrada, em /api/agente.

const erroEmJson = (e: unknown) => {
  const doAgente = e instanceof ErroDoAgente || (e as Error)?.name === "ErroDoAgente";
  const status = doAgente ? 400 : e instanceof ErroConflito ? 409 : e instanceof ErroSomenteLeitura ? 423 : 500;
  return NextResponse.json({ erro: (e as Error).message }, { status });
};

export const GET = async () => {
  try {
    return NextResponse.json(await caixaParaATela());
  } catch (e) {
    return erroEmJson(e);
  }
};

export const POST = async (req: Request) => {
  try {
    if (req.headers.get("sec-fetch-site") !== "same-origin") {
      return NextResponse.json({ erro: "Aprovar, recusar e responder na caixa do agente é só pela tela do Nexo. Para ver o que o dono respondeu, use a ferramenta caixa_de_entrada." }, { status: 403 });
    }
    const corpo: unknown = await req.json().catch(() => null);
    if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) throw new ErroDoAgente("Pedido inválido.");
    return NextResponse.json(await resolverNaCaixa(corpo as Record<string, unknown>));
  } catch (e) {
    return erroEmJson(e);
  }
};
