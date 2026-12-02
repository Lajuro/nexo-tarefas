import { salvarColecao } from "@/lib/armazenamento";
import { tratar } from "@/lib/resposta";
import { type PromptGuardado, normalizarPromptGuardado } from "@/lib/tipos";

// Biblioteca de prompts (prompts.json, 3.29). Lista inteira, com rev, como as outras coleções.
export const dynamic = "force-dynamic";
export const PUT = (req: Request) =>
  tratar(async () => {
    const { items, revEsperada } = await req.json();
    if (!Array.isArray(items)) throw new Error("Lista inválida.");
    return salvarColecao<PromptGuardado>("prompts", items, Number(revEsperada), normalizarPromptGuardado);
  });
