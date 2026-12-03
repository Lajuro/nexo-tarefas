import { salvarColecao } from "@/lib/armazenamento";
import { tratar } from "@/lib/resposta";
import { type Conversa, normalizarConversa } from "@/lib/tipos";

// Conversas com o Copilot (conversas.json, 3.33). Lista inteira, com rev, como as outras coleções.
export const dynamic = "force-dynamic";
export const PUT = (req: Request) =>
  tratar(async () => {
    const { items, revEsperada } = await req.json();
    if (!Array.isArray(items)) throw new Error("Lista inválida.");
    return salvarColecao<Conversa>("conversas", items, Number(revEsperada), normalizarConversa);
  });
