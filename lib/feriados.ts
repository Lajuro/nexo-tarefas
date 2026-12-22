// Feriados nacionais do Brasil (4.1): conta pura, sem internet e sem lista para atualizar todo ano. Servem para a
// Rotina não cobrar o lançamento de um dia em que ninguém trabalhou. Feriado do estado ou da cidade, carnaval e
// Corpus Christi (que são ponto facultativo) não entram: variam de um lugar para outro, e o usuário marca como folga.

const p2 = (n: number) => String(n).padStart(2, "0");

/** O domingo de Páscoa do ano (algoritmo de Meeus, calendário gregoriano). */
export function pascoa(ano: number): string {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const resto = h + l - 7 * m + 114;
  return `${ano}-${p2(Math.floor(resto / 31))}-${p2((resto % 31) + 1)}`;
}

const FIXOS: readonly [string, string][] = [
  ["01-01", "Confraternização Universal"],
  ["04-21", "Tiradentes"],
  ["05-01", "Dia do Trabalho"],
  ["09-07", "Independência"],
  ["10-12", "Nossa Senhora Aparecida"],
  ["11-02", "Finados"],
  ["11-15", "Proclamação da República"],
  ["12-25", "Natal"],
];

const porAno = new Map<number, Map<string, string>>();

export function feriadosDoAno(ano: number): Map<string, string> {
  const pronto = porAno.get(ano);
  if (pronto) return pronto;
  const dias = new Map(FIXOS.map(([d, nome]) => [`${ano}-${d}`, nome]));
  // a Consciência Negra virou feriado nacional em 2024 (Lei 14.759/2023)
  if (ano >= 2024) dias.set(`${ano}-11-20`, "Consciência Negra");
  const [, mes, dia] = pascoa(ano).split("-").map(Number);
  const sexta = new Date(ano, mes - 1, dia - 2);
  dias.set(`${ano}-${p2(sexta.getMonth() + 1)}-${p2(sexta.getDate())}`, "Sexta-feira Santa");
  porAno.set(ano, dias);
  return dias;
}

/** O nome do feriado nacional daquele dia (AAAA-MM-DD), ou null. */
export function feriadoEm(data: string): string | null {
  const ano = Number(data.slice(0, 4));
  return Number.isInteger(ano) && ano > 1900 && ano < 2200 ? feriadosDoAno(ano).get(data) ?? null : null;
}
