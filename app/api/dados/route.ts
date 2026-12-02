import { lerTudo, marcaDaPasta } from "@/lib/armazenamento";
import { tratar } from "@/lib/resposta";
export const dynamic = "force-dynamic";
// A marca é tirada ANTES de ler: se algo mudar durante a leitura, a próxima conferência acusa e relê.
export const GET = () => tratar(async () => {
  const marca = await marcaDaPasta();
  return { ...(await lerTudo()), marca };
});
