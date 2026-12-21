import { salvarColecao } from "@/lib/armazenamento";
import { tratar } from "@/lib/resposta";
import { type ItemDoAssistente, normalizarItemDoAssistente } from "@/lib/tipos";

// O que o Assistente guarda (assistente.json, 3.44): o plano de hoje, o fechamento do dia e a revisão da semana.
// Lista inteira, com rev, como as outras coleções.
export const dynamic = "force-dynamic";
export const PUT = (req: Request) =>
  tratar(async () => {
    const { items, revEsperada } = await req.json();
    if (!Array.isArray(items)) throw new Error("Lista inválida.");
    return salvarColecao<ItemDoAssistente>("assistente", items, Number(revEsperada), normalizarItemDoAssistente);
  });
