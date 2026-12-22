// Transformações puras sobre uma Tarefa. Sempre use dentro de atualizarTarefa(id, fn):
//   atualizarTarefa(t.id, (x) => comFoco(x, true))
// Assim toda tela muda a tarefa do mesmo jeito (e os marcos da timeline nunca são esquecidos).

import { comChecklistRecebido } from "./checklist";
import { diasDaEspera, esperasDe, notaDasEsperas } from "./espera";
import { type BlocoDaJornada, type Espera, MAX_ESPERAS, type Registro, type Status, type Tarefa, agoraISO, formatarData, hojeISO, nomeStatus, normalizarRegistro, normalizarTamanho, normalizarTarefa, novoId } from "./tipos";

/** Muda o status e registra um marco na timeline (o marco de "concluida" é o card verde do fim). */
export function aplicarStatus(t: Tarefa, novo: Status, anterior: Tarefa = t, obs = ""): Tarefa {
  if (anterior.status === novo) return t;
  const fim = novo === "concluida" || novo === "cancelada";
  // Saiu de "aguardando": de quem se esperava deixa de valer, mas fica escrito no marco para a história não se perder.
  const notaDaEspera = novo !== "aguardando" ? notaDasEsperas(esperasDe(t)) : "";
  return {
    ...comEsperas(t, novo === "aguardando" ? esperasDe(t) : []),
    status: novo,
    concluidaEm: fim ? agoraISO() : null,
    focoEm: fim ? null : t.focoEm,
    // concluir tira do foco; o plano do dia (4.3) precisa saber que ela era dele. Reabrir hoje a devolve ao plano
    ...(novo === "concluida" && t.focoEm === hojeISO() ? { focoConcluidoEm: t.focoEm } : t.focoConcluidoEm ? { focoConcluidoEm: null } : {}),
    registros: [
      ...t.registros,
      normalizarRegistro({
        tipo: "marco",
        data: hojeISO(),
        titulo: nomeStatus(novo),
        anotacoes: [obs, notaDaEspera].filter(Boolean).join("\n"),
        alteracoes: { status: { de: anterior.status, para: novo } },
      }),
    ],
  };
}

/** Grava a lista de esperas e mantém `esperando` igual à primeira, que é o que uma versão antiga do app lê (3.32). */
export function comEsperas(t: Tarefa, lista: Espera[]): Tarefa {
  const esperas = lista.slice(0, MAX_ESPERAS);
  return { ...t, esperas, esperando: esperas[0] ?? null };
}

/** Uma linha da janela "Esperando quem?": a espera que já existia (pelo id) ou uma nova. */
export interface LinhaDeEspera {
  id?: string;
  quem: string;
  oQue: string;
}

const chaveDaLinha = (quem: string, oQue: string) =>
  `${quem}|${oQue}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * O que a janela "Esperando quem?" grava (3.32): uma linha por pessoa e assunto, na ordem da tela.
 * Linha vazia sai; a mesma pessoa com o mesmo assunto duas vezes entra uma vez. Uma espera que já existia
 * guarda desde quando; se mudou quem ou o quê, a cobrança antiga era de outra coisa e é zerada.
 */
export function comListaDeEsperas(t: Tarefa, linhas: LinhaDeEspera[]): Tarefa {
  const antes = new Map(esperasDe(t).map((e) => [e.id, e]));
  const vistas = new Set<string>();
  const lista: Espera[] = [];
  for (const l of linhas) {
    const quem = l.quem.replace(/\s+/g, " ").trim().slice(0, 120);
    const oQue = l.oQue.replace(/\s+/g, " ").trim().slice(0, 300);
    const chave = chaveDaLinha(quem, oQue);
    if ((!quem && !oQue) || vistas.has(chave)) continue;
    vistas.add(chave);
    const velha = l.id ? antes.get(l.id) : undefined;
    const mesma = !!velha && velha.quem === quem && velha.oQue === oQue;
    lista.push({ ...velha, id: velha?.id ?? novoId("es"), quem, oQue, desde: velha?.desde ?? hojeISO(), cobradoEm: mesma ? velha.cobradoEm ?? null : null });
  }
  return comEsperas(t, lista);
}

/** Troca a primeira espera (o jeito de antes da 3.32); as outras ficam. Sem quem e sem o quê, tira a primeira. */
export function comEspera(t: Tarefa, espera: { quem: string; oQue: string } | null): Tarefa {
  const [primeira, ...resto] = esperasDe(t);
  return comListaDeEsperas(t, [...(espera ? [{ ...espera, id: primeira?.id }] : []), ...resto]);
}

/** A espera pelo id; sem id (ou id que não existe mais), a primeira. */
function acharEspera(t: Tarefa, esperaId?: string | null): Espera | undefined {
  const lista = esperasDe(t);
  return (esperaId ? lista.find((e) => e.id === esperaId) : undefined) ?? (esperaId ? undefined : lista[0]);
}

/**
 * Chegou o retorno de uma das esperas (3.32): ela sai da lista e fica um registro na linha do tempo com de quem,
 * sobre o quê e quanto tempo levou. As outras continuam. A tarefa não muda de status sozinha: quem decide é o usuário.
 */
export function comRetornoRecebido(t: Tarefa, esperaId: string): Tarefa {
  const e = esperasDe(t).find((x) => x.id === esperaId);
  if (!e) return t;
  const desde = diasDaEspera({ ...e, cobradoEm: null });
  const quanto = desde === 0 ? "" : desde === 1 ? " (1 dia)" : ` (${desde} dias)`;
  return {
    ...comEsperas(t, esperasDe(t).filter((x) => x.id !== esperaId)),
    registros: [
      ...t.registros,
      normalizarRegistro({
        tipo: "atividade",
        data: hojeISO(),
        titulo: e.quem ? `Retorno de ${e.quem}` : "Chegou o retorno",
        anotacoes: [
          e.oQue ? `Sobre: ${e.oQue}` : "",
          `Esperado desde ${formatarData(e.desde)}${quanto}${e.cobradoEm ? `, cobrado em ${formatarData(e.cobradoEm)}` : ""}.`,
        ].filter(Boolean).join("\n"),
      }),
    ],
  };
}

/**
 * Um link (em geral um chamado) passou a travar a tarefa (3.14): fica um registro de impedimento na linha
 * do tempo, com a data, para o histórico mostrar quando e por quê ela parou. Só usa o que o usuário escreveu.
 */
export function comImpedimentoDoLink(t: Tarefa, titulo: string, endereco?: string): Tarefa {
  return {
    ...t,
    registros: [
      ...t.registros,
      normalizarRegistro({
        tipo: "impedimento",
        data: hojeISO(),
        titulo: `Travada por “${titulo}”`,
        impedimentos: `Depende de “${titulo}”, que ainda não foi resolvido.`,
        anotacoes: endereco && /^https?:\/\//i.test(endereco) ? endereco : "",
      }),
    ],
  };
}

/** "Cobrei hoje": anota na timeline e zera a contagem de dias daquela espera (sem id, da primeira). */
export function comCobranca(t: Tarefa, esperaId?: string | null): Tarefa {
  const e = acharEspera(t, esperaId);
  if (esperaId && !e) return t;
  return {
    ...comEsperas(t, esperasDe(t).map((x) => (x === e || (!!e?.id && x.id === e.id) ? { ...x, cobradoEm: hojeISO() } : x))),
    registros: [
      ...t.registros,
      normalizarRegistro({
        tipo: "atividade",
        data: hojeISO(),
        titulo: e?.quem ? `Cobrei ${e.quem}` : "Cobrei o retorno",
        anotacoes: e?.oQue ? `Sobre: ${e.oQue}` : "",
      }),
    ],
  };
}

/** "Já cobrei" de um passo que ficou com outra pessoa (4.2): anota na linha do tempo e guarda o dia no próprio passo. */
export function comPassoCobrado(t: Tarefa, registroId: string, passoId: string, hoje = hojeISO()): Tarefa {
  const passo = t.registros.find((r) => r.id === registroId)?.proximosPassos.find((p) => p.id === passoId && !p.feito);
  if (!passo) return t;
  const quem = (passo.responsavel ?? "").trim();
  return {
    ...t,
    registros: [
      ...t.registros.map((r) => (r.id !== registroId ? r : { ...r, proximosPassos: r.proximosPassos.map((p) => (p.id === passoId ? { ...p, cobradoEm: hoje } : p)) })),
      normalizarRegistro({ tipo: "atividade", data: hoje, titulo: quem ? `Cobrei ${quem}` : "Cobrei o retorno", anotacoes: `Sobre: ${passo.texto}` }),
    ],
  };
}

/** Registra uma sessão de foco na timeline: uma atividade com a duração e o que o usuário escreveu que saiu dela. */
export function comSessaoDeFoco(t: Tarefa, minutos: number, nota: string): Tarefa {
  const min = Math.max(1, Math.round(minutos));
  return {
    ...t,
    registros: [
      ...t.registros,
      normalizarRegistro({
        tipo: "atividade",
        data: hojeISO(),
        hora: new Date().toTimeString().slice(0, 5),
        titulo: `Sessão de foco (${min} min)`,
        anotacoes: nota.trim(),
        duracaoMin: min,
      }),
    ],
  };
}

/**
 * O bloco cumprido da rotina vira um registro da tarefa dele (3.46): uma atividade no dia do bloco, na hora
 * em que ele começou, com a duração do bloco e a observação dele como anotação. O id do registro vem de
 * quem chama, porque o bloco guarda o mesmo id (`bloco.registroId`). Chamar de novo com o mesmo id não
 * repete o registro. Bloco que não é desta tarefa devolve a tarefa como está.
 */
export function comRegistroDoBloco(t: Tarefa, bloco: BlocoDaJornada, data: string, registroId: string, agora = agoraISO()): Tarefa {
  if (bloco.tipo !== "tarefa" || bloco.tarefaId !== t.id) return t;
  if (t.registros.some((r) => r.id === registroId)) return t;
  const [hi, mi] = bloco.inicio.split(":").map(Number);
  const [hf, mf] = bloco.fim.split(":").map(Number);
  const minutos = Math.max(1, hf * 60 + mf - (hi * 60 + mi));
  const nome = bloco.titulo.trim();
  // o nome do bloco só vira título quando diz algo além do nome da tarefa
  const titulo = nome && nome !== t.titulo.trim() ? nome : `Bloco da rotina (${bloco.inicio} a ${bloco.fim})`;
  return {
    ...t,
    registros: [
      ...t.registros,
      normalizarRegistro({
        id: registroId,
        tipo: "atividade",
        data,
        hora: bloco.inicio,
        titulo,
        anotacoes: (bloco.nota ?? "").trim(),
        duracaoMin: minutos,
        criadoEm: agora,
        atualizadoEm: agora,
      }),
    ],
    atualizadaEm: agora,
  };
}

/** O bloco já virou um registro que a tarefa ainda tem? (Registro removido depois: o bloco pode virar outro.) */
export const blocoRegistrado = (bloco: BlocoDaJornada, tarefa: Tarefa | null | undefined) =>
  !!bloco.registroId && !!tarefa && tarefa.id === bloco.tarefaId && tarefa.registros.some((r) => r.id === bloco.registroId);

/** Minutos somados de todas as sessões de foco registradas na tarefa. */
export const minutosEmFoco = (t: Tarefa) => t.registros.reduce((n, r) => n + (r.duracaoMin || 0), 0);

/** "45 min", "1h", "2h 15min". */
export function formatarMinutos(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h ${m}min` : `${h}h`;
}

/** Tarefa "A fazer" só com o título e o marco de criação: a captura rápida (tela Hoje e barra superior). */
export function tarefaRapida(titulo: string): Tarefa {
  const base = normalizarTarefa({ id: novoId("t"), titulo, status: "a_fazer" });
  base.registros.push(
    normalizarRegistro({
      tipo: "marco", data: hojeISO(), titulo: "Tarefa criada",
      anotacoes: "", alteracoes: { status: { de: "", para: "a_fazer" } },
    }),
  );
  return base;
}

/** Marca (ou desmarca) a tarefa como foco de hoje. */
export function comFoco(t: Tarefa, ligado: boolean): Tarefa {
  return { ...t, focoEm: ligado ? hojeISO() : null };
}

export const ehFocoHoje = (t: Tarefa) => t.focoEm === hojeISO();

/** Deixa a tarefa como foco de um dia que ainda vai chegar (o fechamento do dia "leva para amanhã"). null solta. */
export function comFocoEm(t: Tarefa, data: string | null): Tarefa {
  // o tempo que o usuário deu ao foco vai junto quando o foco muda de dia (4.3)
  const levaTempo = !!data && !!t.tempoDoFoco && t.tempoDoFoco.data === t.focoEm && data !== t.focoEm;
  return { ...t, focoEm: data || null, ...(levaTempo ? { tempoDoFoco: { ...t.tempoDoFoco!, data } } : {}) };
}

/** Diz quanto tempo dar à tarefa no dia em que ela é foco (4.3). null: volta a valer a conta do app. */
export function comTempoDoFoco(t: Tarefa, data: string, minutos: number | null): Tarefa {
  const min = normalizarTamanho(minutos);
  return { ...t, tempoDoFoco: min ? { data, min } : null };
}

/** Prende (ou solta) a tarefa na barra lateral. */
export function comFixada(t: Tarefa, ligado: boolean): Tarefa {
  return { ...t, fixada: ligado };
}

/** Define a data de follow-up ("me lembre de voltar nisso em..."). null remove. */
/**
 * "Nada mudou" (3.36): o usuário olhou a tarefa e ela continua como está. Guarda o dia; os avisos de "sem
 * movimento" passam a contar dele. Não cria registro: não aconteceu nada para registrar.
 */
export function comConferida(t: Tarefa, dia: string | null = hojeISO()): Tarefa {
  if ((t.conferidaEm ?? null) === (dia || null)) return t;
  const { conferidaEm: _antes, ...resto } = t;
  return dia ? { ...resto, conferidaEm: dia } : resto;
}

export function comLembrete(t: Tarefa, data: string | null): Tarefa {
  return { ...t, lembrarEm: data || null };
}

/** Marca um próximo passo como feito ou reabre. */
export function comPassoAlternado(t: Tarefa, registroId: string, passoId: string, feito: boolean): Tarefa {
  return {
    ...t,
    registros: t.registros.map((r) =>
      r.id !== registroId
        ? r
        : { ...r, proximosPassos: r.proximosPassos.map((p) => (p.id === passoId ? { ...p, feito, feitoEm: feito ? agoraISO() : null } : p)) },
    ),
  };
}

/** Define o prazo próprio de um próximo passo. null remove. */
export function comPrazoDoPasso(t: Tarefa, registroId: string, passoId: string, prazo: string | null): Tarefa {
  return {
    ...t,
    registros: t.registros.map((r) =>
      r.id !== registroId ? r : { ...r, proximosPassos: r.proximosPassos.map((p) => (p.id === passoId ? { ...p, prazo: prazo || null } : p)) },
    ),
  };
}

/** Tira um registro da timeline guardando-o em registrosRemovidos (nada é apagado de verdade). */
export function semRegistro(t: Tarefa, registroId: string): Tarefa {
  const r = t.registros.find((x) => x.id === registroId);
  if (!r) return t;
  return {
    ...t,
    registros: t.registros.filter((x) => x.id !== registroId),
    registrosRemovidos: [...((t.registrosRemovidos as Registro[]) || []), { ...r, removidoEm: agoraISO() }],
  };
}

/** Recebe um registro vindo de outra tarefa. Não duplica se ele já estiver aqui. */
export function comRegistroRecebido(t: Tarefa, r: Registro): Tarefa {
  if (t.registros.some((x) => x.id === r.id)) return t;
  return { ...t, registros: [...t.registros, r] };
}

/**
 * Tira um registro que foi MOVIDO para outra tarefa. Diferente de semRegistro(): ele não vai
 * para registrosRemovidos, porque continua existindo na tarefa de destino.
 */
export function semRegistroMovido(t: Tarefa, registroId: string): Tarefa {
  return { ...t, registros: t.registros.filter((x) => x.id !== registroId) };
}

/**
 * Junta `origem` dentro de `destino`: os registros (menos os marcos, que contam a história da
 * outra tarefa), as tags e os itens do checklist vêm para cá, e um marco registra a junção com a descrição que a outra
 * tinha. Prazo e follow-up só são herdados se o destino não tiver os seus.
 * Pode rodar duas vezes sem duplicar nada (o marco tem id fixo).
 */
export function comTarefaJuntada(destino: Tarefa, origem: Tarefa): Tarefa {
  const ja = new Set(destino.registros.map((r) => r.id));
  const vindos = origem.registros.filter((r) => r.tipo !== "marco" && !ja.has(r.id));
  const idMarco = `junta-${origem.id}`;
  // as duas esperando alguém: as esperas da outra vêm para cá (3.32); senão, ficam escritas no marco
  const daOutra = origem.status === "aguardando" ? esperasDe(origem) : [];
  const juntarEsperas = destino.status === "aguardando" && daOutra.length > 0;
  const marco = ja.has(idMarco)
    ? []
    : [
        normalizarRegistro({
          id: idMarco, tipo: "marco", data: hojeISO(), titulo: `Juntou a tarefa “${origem.titulo}”`,
          anotacoes: [origem.descricao ? `Descrição que ela tinha: ${origem.descricao}` : "", juntarEsperas ? "" : notaDasEsperas(daOutra)].filter(Boolean).join("\n"),
        }),
      ];
  const daqui = esperasDe(destino);
  const chaves = new Set(daqui.map((e) => chaveDaLinha(e.quem, e.oQue)));
  const ids = new Set(daqui.map((e) => e.id));
  const vindas = daOutra.filter((e) => !chaves.has(chaveDaLinha(e.quem, e.oQue))).map((e) => (e.id && !ids.has(e.id) ? e : { ...e, id: novoId("es") }));
  return {
    ...(juntarEsperas ? comEsperas(destino, [...daqui, ...vindas]) : destino),
    registros: [...destino.registros, ...vindos, ...marco],
    tags: [...new Set([...destino.tags, ...origem.tags])],
    // o checklist da outra vem para o fim do daqui (3.17)
    checklist: comChecklistRecebido(destino, origem),
    prazo: destino.prazo ?? origem.prazo,
    lembrarEm: destino.lembrarEm ?? origem.lembrarEm ?? null,
  };
}

/**
 * Marca (ou desmarca) um registro como referência do assunto: conhecimento que vale para várias
 * tarefas (como um processo funciona, quem cuida do quê). Aparece na página da categoria.
 */
export function comReferencia(t: Tarefa, registroId: string, ligado: boolean): Tarefa {
  return { ...t, registros: t.registros.map((r) => (r.id === registroId ? { ...r, referencia: ligado } : r)) };
}
