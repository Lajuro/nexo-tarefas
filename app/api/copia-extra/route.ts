import { definirCopiaExtra, estadoDaCopiaExtra, fazerCopiaExtra } from "@/lib/armazenamento";
import { tratar } from "@/lib/resposta";
export const dynamic = "force-dynamic";

// Cópia extra dos dados numa pasta deste PC, fora da pasta de dados (3.27).
export const GET = () => tratar(() => estadoDaCopiaExtra());

export const POST = (req: Request) =>
  tratar(async () => {
    const corpo = await req.json().catch(() => ({}));
    const acao = corpo && typeof corpo === "object" ? corpo.acao : null;
    if (acao === "definir") {
      if (typeof corpo.dir !== "string" || corpo.dir.length > 1000) throw new Error("Caminho inválido.");
      await definirCopiaExtra(corpo.dir);
      await fazerCopiaExtra();
    } else if (acao === "tirar") {
      await definirCopiaExtra(null);
    } else if (acao === "agora") {
      await fazerCopiaExtra();
    } else {
      throw new Error("Ação desconhecida.");
    }
    return estadoDaCopiaExtra();
  });
