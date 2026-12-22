// Como foi cada bloco da rotina (4.2): "Fiz", "Continuar" ou "Não deu".
//
// Até a 4.1 um bloco que passava sem ser marcado ficava para trás em silêncio: o plano de manhã só valia até o primeiro
// imprevisto. Aqui o bloco que terminou pede uma resposta, e a resposta já arruma o resto do dia:
//   - Fiz: o bloco fica cumprido;
//   - Continuar: mais meia hora, ali mesmo se o horário seguinte está livre, ou no próximo horário livre;
//   - Não deu: o bloco fica no dia como "não deu" (o plano não é reescrito) e uma cópia entra no próximo horário livre.
// Reunião e atividade que já se repete mais tarde (ou amanhã) não ganham cópia: a reunião depende de outra gente, e a
// atividade já tem o lugar dela.
//
// Funções puras: o dia e o minuto de agora são parâmetros. planoDoDesfecho() devolve os dias que mudam, a função que
// muda cada um e o texto do aviso; quem grava é a tela (salvarDias) ou a porta do agente. Testadas em testes/desfecho.test.mjs.

import { type Jornada, blocosDoDia, comBloco, contarPonto, duracao, emHora, emMinutos, novoBloco, proximoVago, semRotina } from "./jornada";
import { horarioHabitual, proximoDiaComExpediente } from "./lancamentos";
import { type BlocoDaJornada, type ConfigDaJornada, type DiaDaJornada, agoraISO, semAcento } from "./tipos";

export type Desfecho = "fiz" | "continuar" | "nao_deu";
export const DESFECHOS: readonly Desfecho[] = ["fiz", "continuar", "nao_deu"];

/** Quanto "Continuar" soma. */
export const MINUTOS_DE_CONTINUAR = 30;
/** Até quantos minutos depois do fim "Continuar" ainda estica o próprio bloco (depois disso, abre outro). */
const AINDA_NO_BLOCO = 15;
/** Quantos dias de expediente são olhados à procura de um horário livre. */
const DIAS_A_PROCURAR = 5;

// ---------- a situação de um bloco ----------

export type SituacaoDoBloco = "pausa" | "feito" | "nao_deu" | "sem_resposta" | "agora" | "por_vir";

/** Em que pé está o bloco. `agora`: o minuto do dia, ou null num dia que já passou (tudo terminou). */
export function situacaoDoBloco(b: BlocoDaJornada, agora: number | null): SituacaoDoBloco {
  if (b.tipo === "pausa") return "pausa";
  if (b.feito) return "feito";
  if (b.naoDeu) return "nao_deu";
  if (agora == null || emMinutos(b.fim) <= agora) return "sem_resposta";
  return emMinutos(b.inicio) <= agora ? "agora" : "por_vir";
}

/** Os blocos que terminaram e ainda não têm resposta, do mais antigo para o mais novo. */
export const blocosSemResposta = (blocos: readonly BlocoDaJornada[], agora: number | null): BlocoDaJornada[] =>
  blocos.filter((b) => situacaoDoBloco(b, agora) === "sem_resposta").sort((a, b) => a.fim.localeCompare(b.fim));

export interface PlanejadoEFeito {
  /** Blocos de trabalho do plano (sem as pausas) e os minutos deles. */
  total: number;
  minutos: number;
  feitos: BlocoDaJornada[];
  minutosFeitos: number;
  naoDeu: BlocoDaJornada[];
  semResposta: BlocoDaJornada[];
  /** Em andamento ou ainda por vir. */
  porVir: BlocoDaJornada[];
}

const tamanho = (b: Pick<BlocoDaJornada, "inicio" | "fim">) => emMinutos(b.fim) - emMinutos(b.inicio);
const soma = (l: readonly BlocoDaJornada[]) => l.reduce((n, b) => n + tamanho(b), 0);

/** O plano do dia posto ao lado do que aconteceu. */
export function planejadoEFeito(blocos: readonly BlocoDaJornada[], agora: number | null): PlanejadoEFeito {
  const de = (s: SituacaoDoBloco) => blocos.filter((b) => situacaoDoBloco(b, agora) === s);
  const feitos = de("feito");
  const trabalho = blocos.filter((b) => b.tipo !== "pausa");
  return { total: trabalho.length, minutos: soma(trabalho), feitos, minutosFeitos: soma(feitos), naoDeu: de("nao_deu"), semResposta: blocosSemResposta(blocos, agora), porVir: [...de("agora"), ...de("por_vir")] };
}

// ---------- para onde o bloco vai ----------

export interface Destino {
  data: string;
  inicio: string;
  fim: string;
  /** Já havia um bloco igual nesse horário: nada é criado. */
  jaTinha: boolean;
}

const nome = (b: BlocoDaJornada) => semAcento(b.titulo).trim();
/** O mesmo trabalho: a mesma tarefa, ou a atividade de mesmo nome. */
const mesmoTrabalho = (a: BlocoDaJornada, b: BlocoDaJornada) =>
  a.id !== b.id && a.tipo === b.tipo && !b.reuniao && (a.tipo === "tarefa" ? !!a.tarefaId && a.tarefaId === b.tarefaId : !!nome(a) && nome(a) === nome(b));

/** Até que minuto dá para marcar trabalho num dia: a saída (batida ou prevista) ou, sem entrada, o fim do expediente de sempre. */
function fimDoTrabalho(j: Jornada, data: string, hoje: string, agora: number): number {
  const dia = j.dias.get(data);
  if (dia?.ponto.saida) return 0;
  const conta = data === hoje ? contarPonto(j.config, dia, data, agora) : null;
  return conta?.saidaPrevista ?? emMinutos(horarioHabitual(j, hoje).saida);
}

/** O próximo horário livre para `minutos` deste trabalho, de hoje em diante. `repete`: um bloco igual já marcado serve. */
function acharDestino(j: Jornada, e: { bloco: BlocoDaJornada; minutos: number; hoje: string; agora: number; repete: boolean }): Destino | null {
  let data = e.hoje;
  for (let n = 0; n <= DIAS_A_PROCURAR; n++) {
    const ehHoje = data === e.hoje;
    if (!ehHoje || !semRotina(j.config, j.dias.get(data), data)) {
      const { blocos } = blocosDoDia(j, data);
      const desde = ehHoje ? e.agora : emMinutos(horarioHabitual(j, e.hoje).entrada);
      if (e.repete) {
        // o dia padrão repete os ids de um dia para o outro: num dia diferente, o mesmo id é outro bloco
        const igual = blocos.find((b) => !b.feito && !b.naoDeu && mesmoTrabalho(e.bloco, ehHoje ? b : { ...b, id: "" }) && (!ehHoje || emMinutos(b.inicio) >= e.agora));
        if (igual) return { data, inicio: igual.inicio, fim: igual.fim, jaTinha: true };
      }
      const vago = proximoVago(blocos, desde, e.minutos, fimDoTrabalho(j, data, e.hoje, e.agora));
      if (vago) return { data, inicio: emHora(vago.inicio), fim: emHora(vago.fim), jaTinha: false };
    }
    data = proximoDiaComExpediente(j, data);
  }
  return null;
}

export interface PedidoDeDesfecho {
  data: string;
  bloco: BlocoDaJornada;
  hoje: string;
  /** O minuto de agora (de hoje). */
  agora: number;
}

/** Para onde vai o bloco que não deu. null: reunião, pausa ou nenhum horário livre nos próximos dias. */
export function destinoDoNaoDeu(j: Jornada, p: PedidoDeDesfecho): Destino | null {
  if (p.bloco.reuniao || p.bloco.tipo === "pausa") return null;
  const minutos = tamanho(p.bloco);
  const achar = (m: number) => acharDestino(j, { bloco: p.bloco, minutos: m, hoje: p.hoje, agora: p.agora, repete: true });
  // bloco grande que não cabe inteiro em dia nenhum: vale um pedaço de uma hora
  return achar(minutos) ?? (minutos > 60 ? achar(60) : null);
}

/** Para onde vai o "mais meia hora". `estica`: o próprio bloco cresce, sem criar outro. */
export function destinoDoContinuar(j: Jornada, p: PedidoDeDesfecho): (Destino & { estica: boolean }) | null {
  if (p.bloco.tipo === "pausa") return null;
  const fim = emMinutos(p.bloco.fim);
  if (p.data === p.hoje && p.agora <= fim + AINDA_NO_BLOCO) {
    const base = Math.max(fim, Math.ceil(p.agora / 5) * 5);
    const seguinte = blocosDoDia(j, p.data).blocos.filter((b) => b.id !== p.bloco.id && !b.naoDeu && emMinutos(b.fim) > base).map((b) => emMinutos(b.inicio));
    const ate = Math.min(base + MINUTOS_DE_CONTINUAR, 1439, ...seguinte);
    if (ate - base >= 15) return { data: p.data, inicio: p.bloco.inicio, fim: emHora(ate), jaTinha: false, estica: true };
  }
  if (p.bloco.reuniao) return null;
  const d = acharDestino(j, { bloco: p.bloco, minutos: MINUTOS_DE_CONTINUAR, hoje: p.hoje, agora: p.agora, repete: true });
  return d && { ...d, estica: false };
}

/** "às 16:00", "amanhã às 09:00" ou "em 26/12 às 09:00". */
export function quandoEh(d: Pick<Destino, "data" | "inicio">, hoje: string): string {
  if (d.data === hoje) return `às ${d.inicio}`;
  const [a, m, dia] = hoje.split("-").map(Number);
  const amanha = new Date(a, m - 1, dia + 1);
  const iso = `${amanha.getFullYear()}-${String(amanha.getMonth() + 1).padStart(2, "0")}-${String(amanha.getDate()).padStart(2, "0")}`;
  return `${d.data === iso ? "amanhã" : `em ${d.data.slice(8)}/${d.data.slice(5, 7)}`} às ${d.inicio}`;
}

/** Para onde foi um bloco que não deu, como está agora. null: não foi remarcado, ou a cópia saiu do plano. */
export function paraOndeFoi(j: Jornada, b: BlocoDaJornada): { data: string; bloco: BlocoDaJornada } | null {
  const para = b.naoDeu?.para;
  const bloco = para && blocosDoDia(j, para.data).blocos.find((x) => x.id === para.blocoId);
  return bloco ? { data: para.data, bloco } : null;
}

// ---------- a mudança ----------

export interface PlanoDoDesfecho {
  /** Os dias que mudam (o do bloco sempre, e o do destino quando é outro). */
  datas: string[];
  /** Muda um desses dias. Procura o bloco pelo id no dia que recebe, então serve para reaplicar sobre uma versão mais nova. */
  aplicar: (dia: DiaDaJornada, config: ConfigDaJornada) => DiaDaJornada;
  /** O que aconteceu, para o aviso. */
  texto: string;
  destino: Destino | null;
}

/** `remarcar: false`: só diz que não deu, sem procurar outro horário. */
export function planoDoDesfecho(j: Jornada, p: PedidoDeDesfecho & { desfecho: Desfecho; remarcar?: boolean }): PlanoDoDesfecho {
  const { data, bloco, hoje } = p;
  const titulo = `“${bloco.titulo || "Bloco"}”`;
  const naData = (dia: DiaDaJornada, config: ConfigDaJornada, muda: Partial<BlocoDaJornada>) => {
    const atual = blocosDoDia({ config, dias: new Map([[dia.data, dia]]) }, dia.data).blocos.find((b) => b.id === bloco.id);
    return comBloco(dia, config, { ...(atual ?? bloco), ...muda });
  };
  /** O bloco muda no dia dele e, se há um novo, ele entra no dia do destino (que pode ser o mesmo). */
  const montar = (muda: Partial<BlocoDaJornada>, texto: string, destino: Destino | null, novo: BlocoDaJornada | null): PlanoDoDesfecho => ({
    datas: novo && destino && destino.data !== data ? [data, destino.data] : [data],
    aplicar: (dia, config) => {
      const d = dia.data === data ? naData(dia, config, muda) : dia;
      return novo && destino && dia.data === destino.data ? comBloco(d, config, novo) : d;
    },
    texto,
    destino,
  });
  const copia = (d: Destino) => {
    const { registroId: _r, naoDeu: _n, ...resto } = bloco;
    return novoBloco({ ...resto, feito: false, inicio: d.inicio, fim: d.fim });
  };

  if (p.desfecho === "fiz") return montar({ feito: true, naoDeu: undefined }, `${titulo} cumprido.`, null, null);

  if (p.desfecho === "continuar") {
    const d = destinoDoContinuar(j, p);
    if (!d) return montar({ feito: true, naoDeu: undefined }, bloco.reuniao ? `${titulo} cumprido.` : `${titulo} cumprido. Não achei horário livre para continuar nos próximos dias.`, null, null);
    if (d.estica) return montar({ fim: d.fim, feito: false, naoDeu: undefined }, `${titulo} vai até as ${d.fim}.`, d, null);
    const quando = quandoEh(d, hoje);
    // a parte que já aconteceu fica cumprida; o que falta entra em outro horário
    if (d.jaTinha) return montar({ feito: true, naoDeu: undefined }, `${titulo} continua ${quando}, no bloco que já estava marcado.`, d, null);
    return montar({ feito: true, naoDeu: undefined }, `${titulo} continua ${quando}, por ${duracao(emMinutos(d.fim) - emMinutos(d.inicio))}.`, d, copia(d));
  }

  const em = agoraISO();
  const d = p.remarcar === false ? null : destinoDoNaoDeu(j, p);
  if (!d) {
    const porque = p.remarcar === false ? "" : bloco.reuniao ? " Quando remarcarem, crie o bloco no novo horário." : " Não achei horário livre nos próximos dias.";
    return montar({ feito: false, naoDeu: { em, para: null } }, `${titulo} ficou como não deu.${porque}`, null, null);
  }
  if (d.jaTinha) return montar({ feito: false, naoDeu: { em, para: null } }, `${titulo} ficou como não deu. Já tem outro marcado ${quandoEh(d, hoje)}.`, d, null);
  const novo = copia(d);
  return montar({ feito: false, naoDeu: { em, para: { data: d.data, blocoId: novo.id } } }, `${titulo} foi para ${d.data === hoje ? "hoje " : ""}${quandoEh(d, hoje)}.`, d, novo);
}
