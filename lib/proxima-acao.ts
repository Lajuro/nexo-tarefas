// Próxima ação (3.21): uma coisa a fazer agora, com o motivo, e o que vem depois dela.
//
// "O que eu faço agora?" estava espalhado em cinco lugares (o cartão da rotina, o foco, "Precisa de você", o
// balão do Foco e a agenda), cada um com a sua resposta. Aqui fica uma conta só, que os outros lugares usam.
//
// A ordem, a primeira que valer:
//   1. reunião em andamento;
//   2. reunião que começa em até 15 minutos (abrir a pauta);
//   3. outro bloco da rotina em andamento (o plano do usuário vale mais que os lembretes; o que é crítico entra no motivo);
//      a pausa (almoço, jantar) NÃO é uma ação (3.28): vem à parte, em `pausa`, e a próxima ação é o que fazer na volta;
//   4. o que está estourado e depende do usuário (prazo vencido ou de hoje, passo dele atrasado), foco primeiro;
//   5. próximo passo do usuário numa tarefa em foco (sem passo dele, mas com alguém devendo: cobrar);
//   5b. o que está estourado e depende de outra pessoa: cobrar (4.2);
//   6. sem foco: planejar o dia, ou a melhor sugestão de foco;
//   7. o que pede atenção sem ser crítico (cobrar retorno primeiro);
//   8. jornada cumprida: fechar o dia.
//
// Só entra o que o usuário pode fazer (4.2). Passo atrasado de outra pessoa e tarefa que aguarda retorno não são
// trabalho dele: viram "Cobrar Fulano", com a mensagem pronta, e somem por uns dias depois de cobradas. Antes, a tarefa
// parada na mão de outro ocupava o topo da tela com um "Abrir a tarefa" que não levava a nada.
//
// O app nunca age sozinho: a função devolve DADOS (o que fazer, por quê e um Comando), nunca funções. Quem executa
// o comando é a tela, com o clique do usuário. "Agora não" dispensa aquela sugestão por hoje (a chave dela).
//
// Função pura: o dia e o minuto de agora são parâmetros. Testada em testes/proxima-acao.test.mjs.

import { passoQueCabe } from "./carga-do-dia";
import type { Desfecho } from "./desfecho";
import { diasDaEspera, esperasAtivas } from "./espera";
import { MINUTOS_ANTES_DA_REUNIAO, duracao, emMinutos, reunioesDoDia } from "./jornada";
import { type GrupoDeLembretes, type Lembrete, aberta, passoEhMeu, sugestoesDeFoco } from "./lembretes";
import { type BlocoDaJornada, type Passo, type Registro, type Tarefa, diasAte } from "./tipos";

/** O que se cobra: uma espera da tarefa ou um passo que ficou com outra pessoa. */
export interface AlvoDaCobranca { esperaId?: string; registroId?: string; passoId?: string }

/** O que o botão faz. Só dados: a tela decide como executar. */
export type Comando =
  | { tipo: "abrir_tarefa"; tarefaId: string; registroId?: string }
  | { tipo: "concluir_passo"; tarefaId: string; registroId: string; passoId: string }
  | { tipo: "focar"; tarefaId: string }
  | { tipo: "reuniao"; tarefaId: string; blocoId: string }
  /** Copia a mensagem pronta. De uma espera (`esperaId`) ou de um passo com outra pessoa. */
  | ({ tipo: "cobrar"; tarefaId: string } & AlvoDaCobranca)
  /** Anota que a cobrança foi feita. */
  | ({ tipo: "cobrei"; tarefaId: string } & AlvoDaCobranca)
  | { tipo: "desfecho"; blocoId: string; desfecho: Desfecho }
  | { tipo: "rotina" }
  | { tipo: "planejar_dia" }
  | { tipo: "fechar_dia" };

export type TipoDaAcao = "reuniao_agora" | "reuniao_em_breve" | "bloco" | "critico" | "cobrar" | "passo" | "foco_sem_passo" | "planejar" | "sugestao" | "atencao" | "fechar";

/** A pausa da rotina que está acontecendo agora (3.28): mostrada à parte, nunca como "a próxima ação". */
export interface PausaDeAgora { titulo: string; fim: string; resta: string }

export interface Acao {
  /** Estável durante o dia: é o que "Agora não" guarda. */
  chave: string;
  tipo: TipoDaAcao;
  /** O que fazer, em uma linha. */
  titulo: string;
  /** Por que isto agora, em uma linha. */
  motivo: string;
  tarefaId?: string;
  tarefaTitulo?: string;
  comando: Comando;
  /** O texto do botão principal. */
  rotulo: string;
  /** Um segundo caminho, quando faz sentido (abrir a tarefa de um passo, por exemplo). */
  outro?: { comando: Comando; rotulo: string };
}

export interface EntradaDaProximaAcao {
  /** AAAA-MM-DD */
  hoje: string;
  /** Minutos desde a meia-noite. */
  agoraMin: number;
  tarefas: Tarefa[];
  /** Os blocos do plano de hoje. */
  blocos: BlocoDaJornada[];
  /** Os lembretes de agora, por tarefa, já sem os adiados (de useLembretes). */
  grupos: GrupoDeLembretes[];
  /** O ponto está aberto e as horas do dia já foram cumpridas. */
  jornadaCumprida: boolean;
  /** O ritual de planejar o dia já foi feito (ou dispensado) hoje. */
  planejouHoje: boolean;
  /** Chaves das ações que o usuário dispensou hoje com "Agora não". */
  dispensadas?: readonly string[];
  /**
   * Tarefas que a tela já mostra logo abaixo (a lista "Precisa de você" da tela Hoje, 3.28): o lembrete delas
   * (crítico ou atenção) fica fora de "depois", para o mesmo aviso não aparecer duas vezes seguidas. A próxima
   * ação em si continua valendo, e um passo ou uma sugestão da mesma tarefa também.
   */
  jaAVista?: readonly string[];
}

export const MAX_DEPOIS = 3;
/** Quem foi cobrado há menos dias que isto não é cobrado de novo pela Próxima ação. */
export const DIAS_ENTRE_COBRANCAS = 2;

const lista = (nomes: string[]) => (nomes.length <= 1 ? nomes.join("") : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`);
const com = (gente: string[]) => (gente.length ? `, com ${lista(gente.slice(0, 3))}${gente.length > 3 ? ` e mais ${gente.length - 3}` : ""}` : "");
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** O primeiro passo em aberto do usuário na tarefa: com prazo primeiro (o mais cedo), depois o do registro mais antigo. */
export function proximoPassoMeu(t: Tarefa): { registro: Registro; passo: Passo } | null {
  const meus = t.registros
    .flatMap((registro) => registro.proximosPassos.filter((p) => !p.feito && passoEhMeu(p)).map((passo) => ({ registro, passo })))
    .sort((a, b) => (a.passo.prazo ?? "9999").localeCompare(b.passo.prazo ?? "9999") || a.registro.data.localeCompare(b.registro.data));
  return meus[0] ?? null;
}

/** O lembrete depende de outra pessoa? Passo dela, ou prazo e silêncio numa tarefa que aguarda retorno. */
function dependeDeOutro(t: Tarefa, l: Lembrete): boolean {
  if (l.passoId) {
    const p = t.registros.find((r) => r.id === l.registroId)?.proximosPassos.find((x) => x.id === l.passoId);
    return !!p && !passoEhMeu(p);
  }
  // aguardando sem dizer quem: não há de quem cobrar, e o que falta (abrir e anotar quem) é do usuário
  return esperasAtivas(t).length > 0 && (l.tipo === "aguardando" || l.tipo === "prazo_vencido" || l.tipo === "prazo_hoje" || l.tipo === "prazo_proximo");
}

const haDias = (n: number) => (n === 1 ? "há 1 dia" : `há ${n} dias`);

/**
 * Quem vale cobrar nesta tarefa agora: o passo mais atrasado de outra pessoa ou a espera há mais tempo sem retorno.
 * null quando não há ninguém devendo, ou quando todos foram cobrados há pouco.
 */
export function cobrancaDaTarefa(t: Tarefa): Acao | null {
  const montar = (chave: string, quem: string, motivo: string, alvo: AlvoDaCobranca): Acao => ({
    chave: `cobrar:${chave}`, tipo: "cobrar", titulo: quem ? `Cobrar ${quem}` : "Cobrar o retorno", motivo, tarefaId: t.id, tarefaTitulo: t.titulo,
    comando: { tipo: "cobrar", tarefaId: t.id, ...alvo }, rotulo: "Copiar mensagem", outro: { comando: { tipo: "cobrei", tarefaId: t.id, ...alvo }, rotulo: "Já cobrei" },
  });
  const atraso = (p: Passo) => -(diasAte(p.prazo) ?? 0);
  const passo = t.registros
    .flatMap((registro) => registro.proximosPassos.filter((p) => !p.feito && !passoEhMeu(p) && atraso(p) > 0).map((p) => ({ registro, p })))
    .filter(({ p }) => !p.cobradoEm || -(diasAte(p.cobradoEm) ?? 0) >= DIAS_ENTRE_COBRANCAS)
    .sort((a, b) => atraso(b.p) - atraso(a.p))[0];
  if (passo) {
    const texto = passo.p.texto.trim().replace(/[.!?;:]+$/, "");
    return montar(passo.p.id, passo.p.responsavel!.trim(), `“${texto}” está atrasado ${haDias(atraso(passo.p))}, em “${t.titulo}”.`, { registroId: passo.registro.id, passoId: passo.p.id });
  }
  const espera = esperasAtivas(t).filter((x) => diasDaEspera(x) >= DIAS_ENTRE_COBRANCAS).sort((a, b) => diasDaEspera(b) - diasDaEspera(a))[0];
  if (!espera) return null;
  const dias = diasDaEspera(espera);
  const desde = espera.cobradoEm ? `Cobrado ${haDias(dias)} e ainda sem retorno` : `Sem retorno ${haDias(dias)}`;
  return montar(espera.id ?? t.id, espera.quem.trim(), `${desde}${espera.oQue ? `: ${espera.oQue.trim().replace(/[.!?;:]+$/, "")}` : ""}, em “${t.titulo}”.`, { esperaId: espera.id });
}

export function proximaAcao(e: EntradaDaProximaAcao): { agora: Acao | null; depois: Acao[]; pausa: PausaDeAgora | null } {
  const candidatas: Acao[] = [];
  const porId = new Map(e.tarefas.map((t) => [t.id, t]));
  const abertas = e.tarefas.filter(aberta);
  const focos = abertas.filter((t) => t.focoEm === e.hoje).sort((a, b) => b.prioridade - a.prioridade);
  const ehFoco = (id: string) => focos.some((t) => t.id === id);
  /** O grupo só com os lembretes que dependem do usuário e têm esta gravidade na frente. null: nenhum. */
  const soMeus = (g: GrupoDeLembretes, gravidade: Lembrete["gravidade"]): GrupoDeLembretes | null => {
    const t = porId.get(g.tarefaId);
    const lembretes = t ? g.lembretes.filter((l) => !dependeDeOutro(t, l)) : [];
    return lembretes.some((l) => l.gravidade === gravidade) ? { ...g, lembretes } : null;
  };
  const deTarefa = e.grupos.filter((g) => g.tarefaId && !g.modeloId);
  const estourados = deTarefa.filter((g) => g.gravidade === "critico");
  const criticos = estourados.map((g) => soMeus(g, "critico")).filter((g): g is GrupoDeLembretes => !!g);
  const esperam = criticos.length ? ` ${plural(criticos.length, "tarefa com prazo estourado espera", "tarefas com prazo estourado esperam")}.` : "";
  const abrir = (tarefaId: string): Comando => ({ tipo: "abrir_tarefa", tarefaId });

  // 1 e 2. reuniões: a que está acontecendo e a que começa em instantes
  const reunioes = reunioesDoDia(e.blocos, e.agoraMin);
  for (const r of reunioes) {
    if (r.momento !== "agora" && r.momento !== "em-breve") continue;
    const t = r.tarefaId ? porId.get(r.tarefaId) : undefined;
    const nome = r.bloco.titulo || "Reunião";
    const gente = com(r.bloco.reuniao?.participantes ?? []);
    const agora = r.momento === "agora";
    candidatas.push({
      chave: `reuniao:${r.bloco.id}:${agora ? "agora" : "antes"}`,
      tipo: agora ? "reuniao_agora" : "reuniao_em_breve",
      titulo: agora ? `Reunião: ${nome}` : `Preparar a reunião: ${nome}`,
      motivo: agora ? `Começou às ${r.bloco.inicio} e vai até as ${r.bloco.fim}${gente}.` : `Começa em ${r.emQuanto} min, às ${r.bloco.inicio}${gente}.`,
      tarefaId: t?.id,
      tarefaTitulo: t?.titulo,
      comando: t ? { tipo: "reuniao", tarefaId: t.id, blocoId: r.bloco.id } : { tipo: "rotina" },
      rotulo: t ? (agora ? "Entrar no modo reunião" : "Ver a pauta") : "Abrir a rotina",
      outro: t ? { comando: abrir(t.id), rotulo: "Abrir a tarefa" } : undefined,
    });
  }
  candidatas.sort((a, b) => Number(b.tipo === "reuniao_agora") - Number(a.tipo === "reuniao_agora"));

  // 3. o bloco de agora na rotina (se dois se sobrepõem, o que começou por último), sem contar o que é reunião.
  // A pausa não é ação: "Almoço, abrir a rotina" no topo da tela não diz nada que o relógio já não diga.
  const emAndamento = [...e.blocos]
    .filter((b) => !b.reuniao && !b.feito && !b.naoDeu && emMinutos(b.inicio) <= e.agoraMin && e.agoraMin < emMinutos(b.fim))
    .sort((a, b) => b.inicio.localeCompare(a.inicio));
  const blocoDaPausa = emAndamento.find((b) => b.tipo === "pausa");
  const pausa: PausaDeAgora | null = blocoDaPausa
    ? { titulo: blocoDaPausa.titulo || "Pausa", fim: blocoDaPausa.fim, resta: duracao(emMinutos(blocoDaPausa.fim) - e.agoraMin) }
    : null;
  const blocoAgora = emAndamento.find((b) => b.tipo !== "pausa");
  let jaTemDoBloco: string | null = null;
  if (blocoAgora) {
    const resta = duracao(emMinutos(blocoAgora.fim) - e.agoraMin);
    {
      const t = blocoAgora.tipo === "tarefa" && blocoAgora.tarefaId ? porId.get(blocoAgora.tarefaId) : undefined;
      const passo = t && aberta(t) ? proximoPassoMeu(t) : null;
      candidatas.push({
        chave: `bloco:${blocoAgora.id}`, tipo: "bloco", titulo: blocoAgora.titulo || t?.titulo || "Bloco da rotina",
        motivo: `É o bloco de agora na sua rotina, até as ${blocoAgora.fim} (faltam ${resta}).${passo ? ` Próximo passo: ${passo.passo.texto.trim().replace(/[.!?;:]+$/, "")}.` : ""}${esperam}`,
        tarefaId: t?.id, tarefaTitulo: t?.titulo,
        // atividade (chamados, e-mails) não tem tela para abrir: o que dá para fazer com ela é dizer que foi feita (4.2)
        comando: t ? abrir(t.id) : { tipo: "desfecho", blocoId: blocoAgora.id, desfecho: "fiz" }, rotulo: t ? "Abrir a tarefa" : "Fiz",
        // o passo citado no motivo se conclui daqui, e por isso não volta em "Depois disso" (3.28)
        outro: t && passo
          ? { comando: { tipo: "concluir_passo", tarefaId: t.id, registroId: passo.registro.id, passoId: passo.passo.id }, rotulo: "Concluir o passo" }
          : { comando: { tipo: "rotina" }, rotulo: "Ver a rotina" },
      });
      if (t && passo) jaTemDoBloco = t.id;
    }
  }

  // 4. o que está estourado: as tarefas em foco primeiro
  const jaTem = new Set<string>(jaTemDoBloco ? [jaTemDoBloco] : []);
  for (const g of [...criticos].sort((a, b) => Number(ehFoco(b.tarefaId)) - Number(ehFoco(a.tarefaId)))) {
    const principal = g.lembretes[0];
    const t = porId.get(g.tarefaId);
    if (!t) continue;
    // passo atrasado que é do próprio usuário: o botão conclui; o resto abre a tarefa
    const doPasso = g.lembretes.find((l) => l.passoId && l.registroId && l.gravidade === "critico");
    const passo = doPasso ? t.registros.find((r) => r.id === doPasso.registroId)?.proximosPassos.find((p) => p.id === doPasso.passoId) : undefined;
    const concluir = principal === doPasso && passo && passoEhMeu(passo);
    jaTem.add(g.tarefaId);
    candidatas.push({
      chave: `critico:${g.tarefaId}`, tipo: "critico",
      titulo: concluir ? passo.texto : g.tarefaTitulo,
      motivo: `${principal.titulo}${concluir ? ` em “${g.tarefaTitulo}”` : ""}${g.lembretes.length > 1 ? ` e mais ${plural(g.lembretes.length - 1, "motivo", "motivos")}` : ""}.`,
      tarefaId: g.tarefaId, tarefaTitulo: g.tarefaTitulo,
      comando: concluir ? { tipo: "concluir_passo", tarefaId: g.tarefaId, registroId: doPasso!.registroId!, passoId: passo.id } : abrir(g.tarefaId),
      rotulo: concluir ? "Concluir o passo" : "Abrir a tarefa",
      outro: concluir ? { comando: abrir(g.tarefaId), rotulo: "Abrir a tarefa" } : undefined,
    });
  }

  // 5. o próximo passo do usuário em cada tarefa em foco. Com um compromisso perto (4.3), se o próximo passo não cabe
  // no tempo que falta e a tarefa tem outro que cabe, vai o que cabe: começar 2h de trabalho a 20 min da reunião não anda
  const seguinte = [...e.blocos].filter((b) => !b.feito && !b.naoDeu && emMinutos(b.inicio) > e.agoraMin).sort((a, b) => a.inicio.localeCompare(b.inicio))[0];
  const janela = seguinte ? emMinutos(seguinte.inicio) - e.agoraMin : Infinity;
  const antesDe = seguinte ? `antes de “${seguinte.titulo || (seguinte.tipo === "pausa" ? "Pausa" : "o próximo bloco")}”, às ${seguinte.inicio}` : "";
  for (const t of focos) {
    if (jaTem.has(t.id)) continue;
    const primeiro = proximoPassoMeu(t);
    const naoCabe = !!primeiro?.passo.tamanhoMin && primeiro.passo.tamanhoMin > janela;
    const cabe = naoCabe ? passoQueCabe(t, janela) : null;
    const p = cabe ?? primeiro;
    const tamanho = p?.passo.tamanhoMin ? cabe ? ` Leva ${duracao(p.passo.tamanhoMin)}: cabe ${antesDe}.` : naoCabe ? ` Leva ${duracao(p.passo.tamanhoMin)} e só há ${duracao(janela)} ${antesDe}: dá para começar.` : ` Leva ${duracao(p.passo.tamanhoMin)}.` : "";
    const cobrar = p ? null : cobrancaDaTarefa(t);
    // foco parado na mão de alguém: o que dá para fazer é cobrar. Já cobrou: não há nada a fazer nela agora
    if (cobrar) { jaTem.add(t.id); candidatas.push(cobrar); continue; }
    if (!p && t.status === "aguardando") continue;
    jaTem.add(t.id);
    candidatas.push(
      p
        ? {
            chave: `passo:${p.passo.id}`, tipo: "passo", titulo: p.passo.texto, motivo: `${cabe ? "É um passo" : "É o próximo passo"} do seu foco de hoje: ${t.titulo}.${tamanho}`,
            tarefaId: t.id, tarefaTitulo: t.titulo,
            comando: { tipo: "concluir_passo", tarefaId: t.id, registroId: p.registro.id, passoId: p.passo.id }, rotulo: "Concluir o passo",
            outro: { comando: abrir(t.id), rotulo: "Abrir a tarefa" },
          }
        : {
            chave: `foco:${t.id}`, tipo: "foco_sem_passo", titulo: t.titulo, motivo: "Está no seu foco de hoje e não tem próximo passo seu. Registre o que falta fazer.",
            tarefaId: t.id, tarefaTitulo: t.titulo, comando: abrir(t.id), rotulo: "Abrir a tarefa",
          },
    );
  }

  // 5b. o que está estourado, mas na mão de outra pessoa
  const cobrarDe = (grupos: GrupoDeLembretes[]) => {
    for (const g of grupos) {
      const t = porId.get(g.tarefaId);
      if (!t || jaTem.has(t.id) || !g.lembretes.some((l) => dependeDeOutro(t, l))) continue;
      const cobrar = cobrancaDaTarefa(t);
      if (!cobrar) continue;
      jaTem.add(t.id);
      candidatas.push(cobrar);
    }
  };
  cobrarDe(estourados);

  // 6. sem foco escolhido: planejar o dia, ou a melhor sugestão
  if (!focos.length && abertas.length) {
    if (!e.planejouHoje)
      candidatas.push({
        chave: "planejar", tipo: "planejar", titulo: "Planejar o dia",
        motivo: `Você ainda não escolheu o foco de hoje. ${plural(abertas.length, "tarefa aberta", "tarefas abertas")}.`, comando: { tipo: "planejar_dia" }, rotulo: "Planejar o dia",
      });
    for (const s of sugestoesDeFoco(abertas, 2)) {
      if (jaTem.has(s.tarefa.id) || s.tarefa.status === "aguardando" || s.tarefa.status === "bloqueada") continue;
      jaTem.add(s.tarefa.id);
      candidatas.push({
        chave: `sugestao:${s.tarefa.id}`, tipo: "sugestao", titulo: s.tarefa.titulo,
        motivo: s.motivos.length ? `Sugestão de foco: ${s.motivos.join(", ")}.` : "Sugestão de foco: é a de maior prioridade entre as abertas.",
        tarefaId: s.tarefa.id, tarefaTitulo: s.tarefa.titulo, comando: { tipo: "focar", tarefaId: s.tarefa.id }, rotulo: "Pôr no foco de hoje",
        outro: { comando: abrir(s.tarefa.id), rotulo: "Abrir a tarefa" },
      });
    }
  }

  // 7. o que pede atenção sem ser crítico: cobrar retorno primeiro
  cobrarDe(deTarefa.filter((g) => g.lembretes.some((l) => l.tipo === "aguardando")));
  for (const bruto of deTarefa) {
    const g = jaTem.has(bruto.tarefaId) ? null : soMeus(bruto, "atencao");
    if (!g) continue;
    jaTem.add(g.tarefaId);
    const principal = g.lembretes[0];
    candidatas.push({
      chave: `atencao:${g.tarefaId}`, tipo: "atencao", titulo: g.tarefaTitulo,
      motivo: `${principal.titulo}${g.lembretes.length > 1 ? ` e mais ${plural(g.lembretes.length - 1, "motivo", "motivos")}` : ""}.`,
      tarefaId: g.tarefaId, tarefaTitulo: g.tarefaTitulo, comando: abrir(g.tarefaId), rotulo: "Abrir a tarefa",
    });
  }

  // 8. as horas do dia já foram cumpridas
  if (e.jornadaCumprida)
    candidatas.push({
      chave: "fechar", tipo: "fechar", titulo: "Fechar o dia", motivo: "Você completou as horas de hoje. Veja o que saiu e o que fica para amanhã.",
      comando: { tipo: "fechar_dia" }, rotulo: "Fechar o dia",
    });

  const fora = new Set(e.dispensadas ?? []);
  // só dados de verdade: campo sem valor não vai (o resultado pode ir para uma preferência ou para um teste sem surpresa)
  const limpa = (a: Acao) => Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)) as unknown as Acao;
  const validas = candidatas.filter((a) => !fora.has(a.chave)).map(limpa);
  const aVista = new Set(e.jaAVista ?? []);
  // só o lembrete repetido sai (crítico, atenção ou cobrança da mesma tarefa que está logo abaixo); um passo, uma sugestão
  // ou o planejar dizem outra coisa e ficam
  const repetida = (a: Acao) => (a.tipo === "critico" || a.tipo === "atencao" || a.tipo === "cobrar") && !!a.tarefaId && aVista.has(a.tarefaId);
  const depois = validas.slice(1).filter((a) => !repetida(a)).slice(0, MAX_DEPOIS);
  return { agora: validas[0] ?? null, depois, pausa };
}

/** A janela, em minutos, em que uma reunião conta como "em breve" (para a tela explicar o que vê). */
export const JANELA_DA_REUNIAO = MINUTOS_ANTES_DA_REUNIAO;
