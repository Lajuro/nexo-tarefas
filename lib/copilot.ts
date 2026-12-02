// Quanto o Copilot do navegador aceita numa mensagem, e como mandar um prompt que passa disso (3.28).
//
// O Copilot do navegador tem um teto de caracteres por mensagem e, acima dele, corta o fim sem avisar: a IA
// responde sobre metade da reunião como se fosse a reunião inteira. O teto muda com o plano e com a versão do
// Copilot, então é o usuário quem diz qual é o dele (preferência `limiteCopilot`), e todo prompt do app passa
// por aqui: se cabe, vai inteiro; se não cabe, vai em partes numeradas, e só a última pede a resposta.
// Funções puras: nada aqui lê preferência nem tela.

/** Os tetos que a tela oferece. 0 = sem teto (o Copilot do usuário aceita tudo). */
export const LIMITES_DO_COPILOT = [4000, 8000, 10000, 16000, 32000, 0] as const;
export type LimiteDoCopilot = (typeof LIMITES_DO_COPILOT)[number];
/** Padrão conservador: abaixo do que as versões comuns do Copilot do navegador aceitam. */
export const LIMITE_PADRAO: LimiteDoCopilot = 10000;

export function normalizarLimite(v: unknown): LimiteDoCopilot {
  return (LIMITES_DO_COPILOT as readonly unknown[]).includes(v) ? (v as LimiteDoCopilot) : LIMITE_PADRAO;
}

export function nomeDoLimite(l: LimiteDoCopilot) {
  return l === 0 ? "Sem limite" : `${l.toLocaleString("pt-BR")} caracteres`;
}

/** Espaço reservado em cada parte para o aviso de "parte X de N" (o aviso mais longo tem uns 330 caracteres). */
const AVISO = 420;
/** Abaixo disto não vale dividir: as partes seriam quase só aviso. */
const MENOR_LIMITE_UTIL = 1500;

function aviso(i: number, n: number) {
  if (i === n)
    return `Parte ${n} de ${n} (a última). Agora junte as ${n} partes, na ordem, e faça o que o pedido da parte 1 diz, no formato que ele pede.`;
  if (i === 1)
    return `Vou mandar um pedido em ${n} partes, porque ele é grande demais para uma mensagem só. Esta é a parte 1 de ${n}. Não responda ainda: só escreva "Recebi a parte 1" e espere as outras.`;
  return `Parte ${i} de ${n}. Continue guardando, sem responder: só escreva "Recebi a parte ${i}".`;
}

/** Corta um texto em pedaços de até `max` caracteres, de preferência no fim de uma linha, depois num espaço. */
function pedacos(texto: string, max: number): string[] {
  const out: string[] = [];
  let resto = texto;
  while (resto.length > max) {
    let corte = resto.lastIndexOf("\n", max);
    if (corte < max * 0.5) corte = resto.lastIndexOf(" ", max);
    if (corte < max * 0.5) corte = max;
    out.push(resto.slice(0, corte).replace(/\s+$/, ""));
    resto = resto.slice(corte).replace(/^\n/, "");
  }
  if (resto.trim() || !out.length) out.push(resto);
  return out;
}

/**
 * O prompt pronto para o Copilot: uma mensagem só, se couber no teto; senão, as partes, cada uma com o aviso
 * de qual é e todas dentro do teto. Juntas, as partes trazem o prompt inteiro, na ordem.
 */
export function partesDoPrompt(prompt: string, limite: number): string[] {
  if (!limite || limite <= 0 || prompt.length <= limite) return [prompt];
  const max = Math.max(MENOR_LIMITE_UTIL, limite) - AVISO;
  const corpo = pedacos(prompt, max);
  const n = corpo.length;
  return corpo.map((c, i) => `${aviso(i + 1, n)}\n\n-----\n${c}\n-----`);
}

/** O trecho do prompt original que vai em cada parte (sem o aviso), para conferir que nada se perdeu. */
export function corpoDaParte(parte: string): string {
  const m = /\n\n-----\n([\s\S]*)\n-----$/.exec(parte);
  return m ? m[1] : parte;
}

/** Teto de cada parte de uma transcrição quando o usuário diz que o Copilot dele aceita qualquer tamanho. */
const PARTE_SEM_LIMITE = 40_000;

/**
 * Quanto texto de uma transcrição vai em cada parte, para a parte inteira (o texto mais o `resto` do prompt:
 * instruções e contexto) caber no que o Copilot aceita. Com o contexto muito grande, a parte fica no mínimo útil
 * e o próprio prompt da parte é dividido por `partesDoPrompt`.
 */
export function tamanhoDaParte(limite: number, resto: number): number {
  if (!limite || limite <= 0) return PARTE_SEM_LIMITE;
  return Math.max(MENOR_LIMITE_UTIL, limite - Math.max(0, resto) - 200);
}
