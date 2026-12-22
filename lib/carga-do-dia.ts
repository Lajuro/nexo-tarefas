// O dia que cabe (4.3): quanto do dia ainda está livre, quanto pedem os focos escolhidos e se uma coisa cabe na outra.
// Tudo aqui é conta feita na hora, a partir das tarefas e da rotina. Nada é gravado, a não ser o que o usuário diz:
// o tamanho de um passo (`passo.tamanhoMin`) e o tempo que ele quer dar a um foco (`tarefa.tempoDoFoco`).
//
// De onde sai o tempo de um foco, nesta ordem:
//   1. "dito": o usuário escolheu (vale só para aquele dia);
//   2. "passos": a soma dos passos dele que têm tamanho (até TETO_DOS_PASSOS, porque ninguém faz a tarefa inteira num dia);
//   3. "palpite": 1h, sempre mostrado como palpite.
// O que já foi feito hoje e o que já tem horário na rotina saem da conta.

import { blocosDoDia, contarPonto, duracao, emHora, emMinutos, esperadoNoDia, type Jornada, minutosCobertos, novoBloco, pausaPlanejada } from "./jornada";
import { horarioHabitual, horariosVagos } from "./lancamentos";
import { passoEhMeu } from "./lembretes";
import { ehNotaDosAvulsos } from "./passos";
import { type BlocoDaJornada, type Passo, STATUS_ABERTOS, type Tarefa, dataLocal, passosAbertos } from "./tipos";

/** Os tamanhos oferecidos de um clique. Outro valor pode ser digitado. */
export const TAMANHOS = [15, 30, 60, 120, 240] as const;
export const PALPITE_DO_FOCO = 60;
export const PALPITE_DO_PASSO = 30;
export const TETO_DOS_PASSOS = 240;
/** Com menos que isto de folga, o dia cabe, mas qualquer imprevisto estoura. */
export const FOLGA_MINIMA = 30;

export type OrigemDoTempo = "dito" | "passos" | "palpite";

/** Os passos meus em aberto que têm tamanho, somados, e quantos ficaram sem. */
export function tamanhoDosPassos(t: Tarefa): { minutos: number; com: number; sem: number } {
  let minutos = 0, com = 0, sem = 0;
  for (const { passo } of passosAbertos(t)) {
    if (!passoEhMeu(passo)) continue;
    if (passo.tamanhoMin) { minutos += passo.tamanhoMin; com++; } else sem++;
  }
  return { minutos, com, sem };
}

/** O tempo que o usuário deu à tarefa naquele dia, ou null. */
export const tempoDoFocoNoDia = (t: Tarefa, data: string) => (t.tempoDoFoco?.data === data ? t.tempoDoFoco.min : null);

/** Quanto tempo um foco pede no dia, antes de descontar o que já foi feito. */
export function tempoDoFoco(t: Tarefa, data: string): { minutos: number; origem: OrigemDoTempo } {
  const dito = tempoDoFocoNoDia(t, data);
  if (dito) return { minutos: dito, origem: "dito" };
  const passos = tamanhoDosPassos(t).minutos + tamanhoConcluidoEm(t, data);
  if (passos) return { minutos: Math.min(TETO_DOS_PASSOS, passos), origem: "passos" };
  return { minutos: PALPITE_DO_FOCO, origem: "palpite" };
}

/** O tamanho somado dos passos concluídos no dia. */
function tamanhoConcluidoEm(t: Tarefa, data: string) {
  let n = 0;
  for (const r of t.registros) for (const p of r.proximosPassos) if (p.feito && p.tamanhoMin && p.feitoEm && dataLocal(p.feitoEm) === data) n += p.tamanhoMin;
  return n;
}

/** Um bloco que ainda vai ocupar horário: nem cumprido, nem dado como perdido. */
const porFazer = (b: BlocoDaJornada) => !b.feito && !b.naoDeu;

/** Minutos trabalhados na tarefa no dia: os registros com duração e os blocos cumpridos que não viraram registro. */
function trabalhadoNoDia(t: Tarefa, data: string, blocos: readonly BlocoDaJornada[]) {
  let n = 0;
  for (const r of t.registros) if (r.data === data && r.tipo !== "marco") n += r.duracaoMin || 0;
  for (const b of blocos)
    if (b.tarefaId === t.id && b.feito && !(b.registroId && t.registros.some((r) => r.id === b.registroId))) n += emMinutos(b.fim) - emMinutos(b.inicio);
  return n;
}

/**
 * A tarefa andou neste dia: teve registro, passo concluído, bloco cumprido ou foi concluída. É o que faz um foco contar.
 * A nota que só guarda passos anotados direto não vale: anotar o que falta fazer ainda não é andar.
 */
export function andouNoDia(t: Tarefa, data: string, blocos: readonly BlocoDaJornada[] = []): boolean {
  if (t.status === "concluida" && t.concluidaEm && dataLocal(t.concluidaEm) === data) return true;
  if (blocos.some((b) => b.tarefaId === t.id && b.feito)) return true;
  return t.registros.some((r) =>
    (r.tipo !== "marco" && r.data === data && !ehNotaDosAvulsos(r)) || r.proximosPassos.some((p) => p.feito && !!p.feitoEm && dataLocal(p.feitoEm) === data));
}

export interface MetaDosFocos { total: number; andaram: Tarefa[]; faltam: Tarefa[] }

/** Os focos do dia (com os que foram concluídos nele) e quais já andaram. Sem foco, `total` é 0. */
export function metaDosFocos(tarefas: readonly Tarefa[], blocos: readonly BlocoDaJornada[], hoje: string): MetaDosFocos {
  const doPlano = tarefas.filter((t) => (STATUS_ABERTOS.includes(t.status) ? t.focoEm === hoje : t.status === "concluida" && t.focoConcluidoEm === hoje));
  const andaram = doPlano.filter((t) => andouNoDia(t, hoje, blocos));
  return { total: doPlano.length, andaram, faltam: doPlano.filter((t) => !andaram.includes(t)) };
}

// ---------- a janela do dia ----------

export interface JanelaDoDia {
  /** De que minuto a que minuto ainda dá para trabalhar. */
  de: number;
  ate: number;
  /** A pausa que ainda falta fazer dentro da janela. */
  pausa: number;
  /** A hora de sair veio do costume, porque ainda não há entrada registrada. */
  porCostume: boolean;
}

/** O que sobra do expediente num dia. null: não é dia de expediente, ou ele já foi encerrado. */
export function janelaDeTrabalho(j: Jornada, data: string, hoje: string, agora: number): JanelaDoDia | null {
  const dia = j.dias.get(data);
  if (dia?.folga || dia?.ponto.saida || data < hoje) return null;
  const { blocos } = blocosDoDia(j, data);
  const ehHoje = data === hoje;
  const conta = contarPonto(j.config, dia, data, ehHoje ? agora : null);
  const esperado = esperadoNoDia(j.config, dia, data);
  if (esperado <= 0 && !conta.saidaPrevista) return null;
  const planejada = pausaPlanejada(j.config, dia);
  const habitual = horarioHabitual(j, hoje);

  let de: number, ate: number;
  if (conta.saidaPrevista != null) {
    de = Math.max(ehHoje ? agora : 0, emMinutos(dia!.ponto.entrada));
    ate = conta.saidaPrevista;
  } else {
    // sem entrada: o expediente de sempre. Quem ainda não registrou a entrada e já passou da hora continua saindo na hora de sempre
    const entrada = emMinutos(habitual.entrada);
    de = ehHoje ? Math.max(agora, entrada) : entrada;
    ate = Math.max(emMinutos(habitual.saida), entrada + esperado + planejada);
  }
  ate = Math.min(ate, 24 * 60);
  if (ate <= de) return null;

  // a pausa que falta: a do plano, se há bloco de pausa; senão a planejada, enquanto ainda faz sentido esperar por ela
  const pausas = blocos.filter((b) => b.tipo === "pausa");
  let pausa: number;
  if (dia?.ponto.pausas.length) pausa = Math.max(0, conta.pausaNaPrevisao - conta.pausas);
  else if (dia?.pausaInformada) pausa = 0;
  else if (pausas.length) pausa = minutosCobertos(dentro(pausas.filter((b) => !b.naoDeu), de, ate));
  else pausa = conta.bruto > 300 || (conta.saidaPrevista == null && de >= 14 * 60) ? 0 : planejada;
  return { de, ate, pausa: Math.min(pausa, ate - de), porCostume: conta.saidaPrevista == null };
}

/** Os blocos cortados para caber entre dois minutos. */
function dentro(blocos: readonly BlocoDaJornada[], de: number, ate: number): BlocoDaJornada[] {
  return blocos
    .map((b) => ({ ...b, inicio: emHora(Math.max(de, emMinutos(b.inicio))), fim: emHora(Math.min(ate, emMinutos(b.fim), 1439)) }))
    .filter((b) => emMinutos(b.fim) > emMinutos(b.inicio));
}

// ---------- a carga ----------

export interface CargaDoFoco {
  tarefa: Tarefa;
  /** O tempo que ele pede no dia, por inteiro. */
  minutos: number;
  origem: OrigemDoTempo;
  /** O que já foi trabalhado nele no dia. */
  feito: number;
  /** O que já tem horário marcado daqui para a frente. */
  reservado: number;
  /** O que ainda precisa achar lugar no tempo livre. */
  semHorario: number;
  andou: boolean;
}
export interface CargaDoPasso { tarefa: Tarefa; registroId: string; passo: Passo; minutos: number; palpite: boolean }

/**
 * vazio: nada escolhido · cabe · justo: cabe com menos de FOLGA_MINIMA de sobra · nao-cabe · sem-expediente: não há conta a fazer
 */
export type EstadoDaCarga = "vazio" | "cabe" | "justo" | "nao-cabe" | "sem-expediente";

export interface CargaDoDia {
  data: string;
  estado: EstadoDaCarga;
  janela: JanelaDoDia | null;
  /** O que ainda dá para trabalhar no dia, já sem a pausa. */
  capacidade: number;
  /** O que a rotina já ocupa daqui para a frente (reuniões e blocos, inclusive os reservados para os focos). */
  ocupado: number;
  /** Desse ocupado, quanto é de horário reservado para os focos. */
  reservadoParaFocos: number;
  focos: CargaDoFoco[];
  /** Passos meus que vencem no dia, em tarefas que não são foco. */
  passos: CargaDoPasso[];
  /** O que os focos e os passos do dia ainda pedem, fora o que já tem horário. */
  semHorario: number;
  /** capacidade - ocupado - semHorario. Negativo: é quanto passa do dia. */
  sobra: number;
  /** Quantos focos estão com o tempo no palpite. */
  palpites: number;
  /** Passos meus atrasados que não entraram na conta. */
  atrasadosFora: number;
  /** Não cabe: o foco que, saindo, resolve (o menos urgente que dá conta). null: nenhum sozinho resolve, ou todos vencem no dia. */
  deixar: Tarefa | null;
}

const urgenciaNoDia = (t: Tarefa, data: string) => {
  const dias = t.prazo ? Math.round((Date.parse(`${t.prazo}T12:00:00`) - Date.parse(`${data}T12:00:00`)) / 86_400_000) : 999;
  return dias * 10 - t.prioridade;
};

export interface EntradaDaCarga {
  tarefas: readonly Tarefa[];
  jornada: Jornada;
  data: string;
  hoje: string;
  /** Minuto do dia, agora. */
  agora: number;
  /** Os focos a considerar, quando a escolha ainda não foi gravada. Sem dizer, os que têm `focoEm` na data. */
  focos?: readonly string[];
}

export function cargaDoDia(e: EntradaDaCarga): CargaDoDia {
  const { data, hoje, agora, jornada: j } = e;
  const { blocos } = blocosDoDia(j, data);
  const janela = janelaDeTrabalho(j, data, hoje, agora);
  const abertas = e.tarefas.filter((t) => STATUS_ABERTOS.includes(t.status));
  const escolhidas = e.focos ? new Set(e.focos) : null;
  const ehFoco = (t: Tarefa) => (escolhidas ? escolhidas.has(t.id) : t.focoEm === data);

  const deFora = janela ? dentro(blocos.filter((b) => b.tipo !== "pausa" && porFazer(b)), janela.de, janela.ate) : [];
  const reservadoPara = (id: string) => minutosCobertos(deFora.filter((b) => b.tarefaId === id));

  const focos: CargaDoFoco[] = abertas.filter(ehFoco).sort((a, b) => urgenciaNoDia(a, data) - urgenciaNoDia(b, data) || a.criadaEm.localeCompare(b.criadaEm)).map((t) => {
    const { minutos, origem } = tempoDoFoco(t, data);
    const andou = data <= hoje && andouNoDia(t, data, blocos);
    const feito = Math.max(trabalhadoNoDia(t, data, blocos), tamanhoConcluidoEm(t, data));
    const reservado = reservadoPara(t.id);
    // palpite de uma tarefa que já andou hoje, ou a que o usuário já deu um horário, não cobra mais nada: seria inventar trabalho
    const falta = origem === "palpite" && (andou || reservado > 0) ? 0 : Math.max(0, minutos - feito);
    return { tarefa: t, minutos, origem, feito: Math.min(feito, minutos), reservado, semHorario: Math.max(0, falta - reservado), andou };
  });

  const passos: CargaDoPasso[] = [];
  let atrasadosFora = 0;
  for (const t of abertas) {
    if (ehFoco(t)) continue;
    let coberto = reservadoPara(t.id);
    for (const { registro, passo } of passosAbertos(t)) {
      if (!passo.prazo || !passoEhMeu(passo)) continue;
      if (passo.prazo < data) { atrasadosFora++; continue; }
      if (passo.prazo !== data) continue;
      const inteiro = passo.tamanhoMin ?? PALPITE_DO_PASSO;
      const usa = Math.min(coberto, inteiro);
      coberto -= usa;
      passos.push({ tarefa: t, registroId: registro.id, passo, minutos: inteiro - usa, palpite: !passo.tamanhoMin });
    }
  }

  const ocupado = minutosCobertos(deFora);
  const idsDeFoco = new Set(focos.map((f) => f.tarefa.id));
  const reservadoParaFocos = minutosCobertos(deFora.filter((b) => !!b.tarefaId && idsDeFoco.has(b.tarefaId)));
  const semHorario = focos.reduce((n, f) => n + f.semHorario, 0) + passos.reduce((n, p) => n + p.minutos, 0);
  const capacidade = janela ? Math.max(0, janela.ate - janela.de - janela.pausa) : 0;
  const sobra = capacidade - ocupado - semHorario;
  const estado: EstadoDaCarga = !janela ? "sem-expediente"
    : !focos.length && !passos.length ? "vazio"
      : semHorario > 0 && sobra < 0 ? "nao-cabe"
        : semHorario > 0 && sobra < FOLGA_MINIMA ? "justo" : "cabe";

  let deixar: Tarefa | null = null;
  if (estado === "nao-cabe" && focos.length > 1) {
    // do menos urgente para o mais urgente; o que vence no dia (ou já venceu) não é sugerido, nem o que já andou
    const podem = [...focos].reverse().filter((f) => f.semHorario > 0 && !f.andou && !(f.tarefa.prazo && f.tarefa.prazo <= data));
    deixar = podem.find((f) => f.semHorario >= -sobra)?.tarefa ?? null;
  }
  return {
    data, estado, janela, capacidade, ocupado, reservadoParaFocos, focos, passos, semHorario, sobra,
    palpites: focos.filter((f) => f.origem === "palpite" && f.semHorario > 0).length, atrasadosFora, deixar,
  };
}

// ---------- dizer em palavras ----------

/** A frase da carga: "Cabe: 5h20 livres para 3h de foco". Uma só, para todas as telas dizerem o mesmo. */
export function fraseDaCarga(c: CargaDoDia): { titulo: string; detalhe: string } {
  const livre = Math.max(0, c.capacidade - c.ocupado);
  const pede = duracao(c.semHorario);
  const ateQuando = c.janela ? `até as ${emHora(c.janela.ate % 1440)}` : "";
  switch (c.estado) {
    case "sem-expediente": return { titulo: "Sem expediente", detalhe: "Não há horário de trabalho para comparar com os focos." };
    case "vazio": return { titulo: `${duracao(livre)} livres`, detalhe: `É o que sobra do dia ${ateQuando}, fora o que já tem horário.` };
    case "nao-cabe": return { titulo: `Não cabe: passa ${duracao(-c.sobra)}`, detalhe: livre === 0 ? `O escolhido pede ${pede} e não há mais tempo livre ${ateQuando}.` : `O escolhido pede ${pede} e o dia tem ${duracao(livre)} livres ${ateQuando}.` };
    case "justo": return { titulo: c.sobra ? `Cabe justo: sobram ${duracao(c.sobra)}` : "Cabe justo: não sobra nada", detalhe: `O escolhido pede ${pede} e o dia tem ${duracao(livre)} livres ${ateQuando}. Um imprevisto já estoura.` };
    default: return c.semHorario > 0
      ? { titulo: `Cabe: sobram ${duracao(c.sobra)}`, detalhe: `O escolhido pede ${pede} e o dia tem ${duracao(livre)} livres ${ateQuando}.` }
      : { titulo: "Cabe no dia", detalhe: `O escolhido já tem horário ou já foi feito. Sobram ${duracao(livre)} ${ateQuando}.` };
  }
}

// ---------- pôr os focos nos horários vagos ----------

export interface Encaixe {
  /** Blocos novos, prontos para entrar no plano do dia. */
  blocos: BlocoDaJornada[];
  /** O que não achou lugar. */
  ficou: { tarefa: Tarefa; minutos: number }[];
}

const PEDACO_MINIMO = 30;
const arredonda5 = (n: number) => Math.ceil(n / 5) * 5;

/**
 * Põe o que os focos ainda pedem nos horários vagos do dia, do mais urgente para o menos. Um foco pode ser dividido
 * em pedaços de pelo menos 30 min. `emCurso` é o foco que já está sendo feito: ocupa o tempo desde agora, sem esperar um
 * horário em que caiba inteiro. Se a pausa ainda não tem bloco, o horário dela (ao meio-dia) é respeitado.
 */
export function encaixarFocos(c: CargaDoDia, j: Jornada, so?: string, emCurso?: string): Encaixe {
  const { janela } = c;
  const pedem = c.focos.filter((f) => f.semHorario > 0 && (!so || f.tarefa.id === so));
  if (!janela) return { blocos: [], ficou: pedem.map((f) => ({ tarefa: f.tarefa, minutos: f.semHorario })) };
  const ocupam = blocosDoDia(j, c.data).blocos.filter((b) => !b.naoDeu);
  if (janela.pausa > 0 && !ocupam.some((b) => b.tipo === "pausa" && emMinutos(b.fim) > janela.de)) {
    const inicio = Math.min(Math.max(janela.de, 12 * 60), janela.ate - janela.pausa);
    ocupam.push(novoBloco({ tipo: "pausa", titulo: "", inicio: emHora(inicio), fim: emHora(inicio + janela.pausa) }));
  }
  const vagos = horariosVagos(ocupam, arredonda5(janela.de), Math.min(janela.ate, 1439), 15);
  const blocos: BlocoDaJornada[] = [];
  const ficou: Encaixe["ficou"] = [];
  for (const f of pedem) {
    let falta = f.semHorario;
    // se cabe inteiro num horário só, melhor do que dividir
    const inteiro = f.tarefa.id === emCurso ? undefined : vagos.find((v) => v.fim - v.inicio >= falta);
    for (const v of inteiro ? [inteiro] : vagos) {
      const cabe = v.fim - v.inicio;
      if (falta <= 0) break;
      if (cabe < Math.min(PEDACO_MINIMO, falta)) continue;
      const usa = Math.min(cabe, falta);
      blocos.push(novoBloco({ tipo: "tarefa", tarefaId: f.tarefa.id, titulo: f.tarefa.titulo, inicio: emHora(v.inicio), fim: emHora(v.inicio + usa) }));
      v.inicio += usa;
      falta -= usa;
    }
    if (falta > 0) ficou.push({ tarefa: f.tarefa, minutos: falta });
  }
  return { blocos: blocos.sort((a, b) => a.inicio.localeCompare(b.inicio)), ficou };
}

/** O próximo passo meu, com tamanho, que cabe em `minutos`: o de prazo mais cedo, e entre iguais o maior que cabe. */
export function passoQueCabe(t: Tarefa, minutos: number) {
  return passosAbertos(t)
    .filter((x) => passoEhMeu(x.passo) && !!x.passo.tamanhoMin && x.passo.tamanhoMin <= minutos)
    .sort((a, b) => (a.passo.prazo ?? "9").localeCompare(b.passo.prazo ?? "9") || (b.passo.tamanhoMin ?? 0) - (a.passo.tamanhoMin ?? 0))[0] ?? null;
}
