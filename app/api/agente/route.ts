import { NextResponse } from "next/server";
import pacote from "@/package.json";
import { ErroDoAgente, GUIA_DO_AGENTE, VERSAO_DA_PORTA, manifestoDasFerramentas } from "@/lib/agente";
import { chamarFerramenta } from "@/lib/agente-servidor";
import { ErroConflito, ErroSomenteLeitura, estadoDoAgente } from "@/lib/armazenamento";
export const dynamic = "force-dynamic";

// Porta do agente (3.43): por aqui um agente de IA (Devin, Claude Code, Codex...) usa o Nexo em nome do dono.
// Passa pelo proxy como toda rota comum: só a própria máquina, e nunca uma página de outro site ou de outra porta.
//   GET  /api/agente                      o que dá para fazer (guia curto e as ferramentas, com o esquema de cada uma)
//   POST /api/agente  { ferramenta, argumentos, agente }   chama uma ferramenta
// O cliente de linha de comando (scripts/nexo.mjs) e o servidor MCP dele só falam com estas duas.

export const GET = async () => {
  const { ligado, modo } = await estadoDoAgente();
  return NextResponse.json({
    nexo: "agente",
    versao_da_porta: VERSAO_DA_PORTA,
    versao_do_app: pacote.version,
    ligado,
    ...(ligado ? {} : { como_ligar: DESLIGADA }),
    modo,
    ...(modo === "propor" ? { sobre_o_modo: PROPOR } : {}),
    guia: GUIA_DO_AGENTE,
    como_chamar: 'POST /api/agente com { "ferramenta": "<nome>", "argumentos": { ... }, "agente": "<seu nome>" }. Erro 400 traz em "erro" o que corrigir.',
    ferramentas: manifestoDasFerramentas(),
  });
};

const PROPOR = 'O dono escolheu que o agente só propõe: toda mudança que você pedir fica esperando ele aprovar na tela do Nexo (a resposta vem com "gravado": false e "proposta"). Ler funciona normalmente e já conta com as suas propostas.';
const DESLIGADA = "A porta do agente está desligada. Peça ao dono para ligar no Nexo, em Configurações > Agente.";

export const POST = async (req: Request) => {
  try {
    // desligada, nem lê: 403 antes de olhar o pedido
    if (!(await estadoDoAgente()).ligado) return NextResponse.json({ erro: DESLIGADA }, { status: 403 });
    const corpo: unknown = await req.json().catch(() => null);
    if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) throw new ErroDoAgente('Mande um JSON: { "ferramenta": "<nome>", "argumentos": { ... } }.');
    const { ferramenta, argumentos, agente } = corpo as { ferramenta?: unknown; argumentos?: unknown; agente?: unknown };
    return NextResponse.json(await chamarFerramenta(ferramenta, argumentos, agente ?? req.headers.get("x-nexo-agente")));
  } catch (e) {
    const doAgente = e instanceof ErroDoAgente || (e as Error)?.name === "ErroDoAgente";
    const status = doAgente ? 400 : e instanceof ErroConflito ? 409 : e instanceof ErroSomenteLeitura ? 423 : 500;
    return NextResponse.json({ erro: (e as Error).message }, { status });
  }
};
