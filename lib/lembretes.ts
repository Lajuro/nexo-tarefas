// Motor de lembretes: olha os dados e devolve tudo o que merece a atenção do usuário hoje.
// É função pura (sem estado, sem disco): a interface decide o que mostrar e o que adiar.
// Nada aqui é gravado. "Adiar" um lembrete fica em localStorage (ver components/useLembretes.ts).

import { type LinkDoc, type Modelo, type Passo, type Registro, STATUS_ABERTOS, type Tarefa, dataCurta, dataLocal, dataRelativa, diasAte, hojeISO, semAcento } from "./tipos";
import { esperaMaisAntiga, esperasAtivas, nomesEsperados } from "./espera";
import { DIAS_CHAMADO_PARADO, chamadoAberto, destravouPeloLink, diasNoEstado, nomeDoEstado, tarefasDoLink, travando } from "./links";
import { recorrenciasDevidas, textoDaRepeticao } from "./recorrencia";

/** Limites, em dias, que disparam cada tipo de lembrete. */
export const LIMITES = {
  /** Prazo chegando: avisa quando faltam até N dias. */
  prazoProximo: 3,
  /** Tarefa a fazer/em andamento sem nenhum registro novo. */
  parada: 7,
  /** Tarefa aguardando terceiros sem novidade: hora de cobrar. */
  aguardando: 5,
  /** Tarefa bloqueada sem novidade. */
  bloqueada: 3,
  /** Próximo passo (sem prazo próprio) aberto há muito tempo. */
  passoAntigo: 14,
  /** Chamado (link com status em aberto) ligado à tarefa sem mudar de status. */
  chamadoParado: DIAS_CHAMADO_PARADO,
};

export type TipoLembrete =
  | "prazo_vencido"
  | "prazo_hoje"
  | "prazo_proximo"
  | "passo_vencido"
  | "passo_hoje"
  | "followup"
  | "bloqueada"
  | "aguardando"
  | "parada"
  | "passos_antigos"
  | "sem_proximo_passo"
  /** Todas as tarefas de que ela dependia terminaram (3.8). */
  | "destravou"
  /** Um modelo que se repete chegou no dia (3.8). Não tem tarefa: tarefaId é "". */
  | "recorrencia"
  /** Um chamado ligado à tarefa (link com status em aberto) está há dias sem mudar de status (3.14). */
  | "chamado_parado";

export type Gravidade = "critico" | "atencao" | "info";

export interface Lembrete {
  /** Estável entre recargas (usado para adiar). */
  id: string;
  tipo: TipoLembrete;
  gravidade: Gravidade;
  /** Frase curta do que está acontecendo. Ex.: "Prazo venceu há 3 dias". */
  titulo: string;
  /** Complemento. Ex.: o texto do passo ou uma sugestão do que fazer. */
  detalhe: string;
  tarefaId: string;
  tarefaTitulo: string;
  registroId?: string;
  passoId?: string;
  /** Número usado para ordenar dentro da mesma gravidade (quanto maior, mais antigo/urgente). */
  dias: number;
  /** Lembrete de repetição: o modelo e a ocorrência (AAAA-MM-DD) que ele lembra. */
  modeloId?: string;
  data?: string;
}

export interface PassoAberto {
  tarefa: Tarefa;
  registro: Registro;
  passo: Passo;
}

// dataLocal e dataRelativa moram em lib/tipos.ts (regra única de data na tela, 3.10); continuam exportadas daqui
// porque boa parte do app as importa deste arquivo.
export { dataLocal, dataRelativa };

export const aberta = (t: Tarefa) => STATUS_ABERTOS.includes(t.status);

/** Data (AAAA-MM-DD) do último sinal de vida da tarefa: registro, passo concluído ou criação. */
export function ultimaAtividade(t: Tarefa): string {
  let ult = dataLocal(t.criadaEm);
  const hoje = hojeISO();
  for (const r of t.registros) {
    if (r.data > ult && r.data <= hoje) ult = r.data;
    for (const p of r.proximosPassos) {
      const f = dataLocal(p.feitoEm);
      if (f && f > ult) ult = f;
    }
  }
  return ult;
}

export function diasSemAtividade(t: Tarefa): number {
  return Math.max(0, -(diasAte(ultimaAtividade(t)) ?? 0));
}

/** O dia em que a tarefa foi conferida ("nada mudou", 3.36), se foi depois do último sinal de vida. Senão, "". */
export function conferidaDepois(t: Tarefa): string {
  const c = t.conferidaEm ?? "";
  return c && c <= hojeISO() && c > ultimaAtividade(t) ? c : "";
}

/**
 * Há quantos dias ninguém olha a tarefa: conta do último sinal de vida ou de quando o usuário a conferiu, o que
 * for mais recente. É o que decide se "sem movimento", "bloqueada sem novidade" e "sem retorno" aparecem;
 * o texto do aviso continua dizendo há quanto tempo não há atividade de verdade (diasSemAtividade).
 */
export function diasSemConferir(t: Tarefa): number {
  const c = conferidaDepois(t);
  return c ? Math.max(0, -(diasAte(c) ?? 0)) : diasSemAtividade(t);
}

// Nomes pelos quais o usuário aparece como responsável de um passo, além de "Eu".
// A interface define isto a partir da preferência "meusNomes" (Configurações); ver components/Provider.tsx.
// Fica aqui, e não como parâmetro, porque passoEhMeu() é chamada em muitos lugares.
let nomesDoUsuario: string[] = [];
let chavesDoUsuario: string[] = [];

export function definirMeusNomes(nomes: string[]) {
  nomesDoUsuario = nomes.map((n) => n.trim()).filter(Boolean);
  chavesDoUsuario = nomesDoUsuario.map((n) => semAcento(n));
}

/** Os nomes como o usuário digitou (para os prompts dizerem ao Copilot quem é "eu"). */
export const meusNomes = () => nomesDoUsuario;

/** A vez de um passo dentro da tarefa: o que é para hoje vem antes do que venceu sem decisão (4.6), depois pela data; sem data no fim. */
export const vezDoPasso = (p: Pick<Passo, "prazo">, hoje = hojeISO()) => (p.prazo === hoje ? "0" : p.prazo || "9999");

/** Passo sem responsável, atribuído a "Eu" ou a um dos nomes do usuário conta como dele. */
export function passoEhMeu(p: Passo): boolean {
  const r = semAcento((p.responsavel || "").trim());
  return !r || /^(eu|eu mesmo|eu mesma|me|mim)$/.test(r) || chavesDoUsuario.includes(r);
}

export function passosAbertosDe(tarefas: Tarefa[]): PassoAberto[] {
  const out: PassoAberto[] = [];
  for (const tarefa of tarefas) {
    if (!aberta(tarefa)) continue;
    for (const registro of tarefa.registros)
      for (const passo of registro.proximosPassos) if (!passo.feito) out.push({ tarefa, registro, passo });
  }
  return out;
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const dias = (n: number) => plural(n, "dia", "dias");

const PESO: Record<Gravidade, number> = { critico: 0, atencao: 1, info: 2 };

/** Quantos dias o "destravou" continua aparecendo depois que a última dependência fechou. */
const DIAS_DESTRAVOU = 7;

/**
 * `extras.comReuniao`: ids das tarefas com reunião marcada nos próximos dias (3.21, de tarefasComReuniaoMarcada()).
 * Para elas não saem "parada" nem "sem próximo passo": o assunto tem data para andar, e cobrar movimento antes
 * da reunião só faria barulho.
 */
/**
 * O lembrete de quem não respondeu. Com mais de uma espera (3.32), o título fala da que está há mais tempo sem
 * retorno e o detalhe diz quem mais falta, para o lembrete continuar sendo um só por tarefa.
 */
function textoDoAguardando(t: Tarefa, parado: number): { titulo: string; detalhe: string } {
  const e = esperaMaisAntiga(t);
  const outras = esperasAtivas(t).filter((x) => x !== e);
  const tambem = outras.length ? ` Também espera ${nomesEsperados(outras) || (outras.length === 1 ? "mais um retorno" : `mais ${outras.length} retornos`)}.` : "";
  return {
    titulo: e?.quem ? `Sem retorno de ${e.quem} há ${dias(parado)}` : `Aguardando retorno há ${dias(parado)}`,
    detalhe: e?.oQue ? `Esperando: ${e.oQue}.${tambem} Hora de cobrar.` : `Hora de cobrar quem ficou de responder.${tambem}`,
  };
}

export function gerarLembretes(tarefas: Tarefa[], extras: { modelos?: Modelo[]; links?: LinkDoc[]; comReuniao?: ReadonlySet<string> } = {}): Lembrete[] {
  const out: Lembrete[] = [];
  const porId = new Map(tarefas.map((x) => [x.id, x]));
  const hoje = hojeISO();
  for (const t of tarefas) {
    if (!aberta(t)) continue;
    const base = { tarefaId: t.id, tarefaTitulo: t.titulo };
    const parado = diasSemAtividade(t);
    // "nada mudou" (3.36): quem conferiu a tarefa há pouco não é avisado de novo antes do prazo de cada aviso
    const semOlhar = diasSemConferir(t);
    const conferida = conferidaDepois(t);
    const jaConferi = conferida ? ` Você conferiu em ${dataCurta(conferida)} e nada tinha mudado.` : "";

    // dependia de outras e todas fecharam: destravou (aparece por uns dias, ou enquanto ela segue parada esperando)
    const deps = (t.dependeDe ?? []).map((id) => porId.get(id)).filter((x): x is Tarefa => !!x);
    if (deps.length && deps.every((d) => !aberta(d))) {
      const quando = deps.map((d) => dataLocal(d.concluidaEm || d.atualizadaEm)).sort().at(-1) ?? "";
      const ha = quando ? Math.max(0, -(diasAte(quando) ?? 0)) : 0;
      if (ha <= DIAS_DESTRAVOU || t.status === "bloqueada" || t.status === "aguardando")
        out.push({ ...base, id: `destravou:${t.id}:${quando}`, tipo: "destravou", gravidade: "atencao", dias: ha,
          titulo: deps.length === 1 ? `Destravou: “${deps[0].titulo}” terminou` : `Destravou: as ${deps.length} tarefas de que dependia terminaram`,
          detalhe: t.status === "bloqueada" || t.status === "aguardando" ? "Ela pode andar agora. Vale tirar do status de espera." : "Ela pode andar agora." });
    }

    if (t.prazo) {
      const d = diasAte(t.prazo)!;
      if (d < 0)
        out.push({ ...base, id: `prazo:${t.id}:${t.prazo}`, tipo: "prazo_vencido", gravidade: "critico", dias: -d,
          titulo: `Prazo venceu há ${dias(-d)}`, detalhe: `Era para ${dataCurta(t.prazo)}. Renegocie o prazo ou conclua.` });
      else if (d === 0)
        out.push({ ...base, id: `prazo:${t.id}:${t.prazo}`, tipo: "prazo_hoje", gravidade: "critico", dias: 0,
          titulo: "O prazo é hoje", detalhe: "Última chamada para entregar ou avisar que vai atrasar." });
      else if (d <= LIMITES.prazoProximo)
        out.push({ ...base, id: `prazo:${t.id}:${t.prazo}`, tipo: "prazo_proximo", gravidade: "atencao", dias: LIMITES.prazoProximo - d,
          titulo: d === 1 ? "O prazo é amanhã" : `Prazo em ${dias(d)}`, detalhe: `Vence em ${dataCurta(t.prazo)}.` });
    }

    if (t.lembrarEm && (diasAte(t.lembrarEm) ?? 1) <= 0) {
      const d = -diasAte(t.lembrarEm)!;
      out.push({ ...base, id: `followup:${t.id}:${t.lembrarEm}`, tipo: "followup", gravidade: "atencao", dias: d,
        titulo: d === 0 ? "Lembrete de voltar: é hoje" : `Lembrete de voltar: era há ${dias(d)}`,
        detalhe: "Você pediu para ser lembrado de voltar nesta tarefa." });
    }

    let abertos = 0;
    let antigos = 0;
    let maisAntigo = 0;
    for (const r of t.registros)
      for (const p of r.proximosPassos) {
        if (p.feito) continue;
        abertos++;
        if (p.prazo) {
          const d = diasAte(p.prazo)!;
          if (d < 0)
            out.push({ ...base, id: `passo:${p.id}:${p.prazo}`, tipo: "passo_vencido", gravidade: "critico", dias: -d,
              registroId: r.id, passoId: p.id, titulo: `Passo ${passoEhMeu(p) ? "" : `de ${p.responsavel!.trim()} `}atrasado há ${dias(-d)}`, detalhe: p.texto });
          else if (d === 0)
            out.push({ ...base, id: `passo:${p.id}:${p.prazo}`, tipo: "passo_hoje", gravidade: "atencao", dias: 0,
              registroId: r.id, passoId: p.id, titulo: passoEhMeu(p) ? "Passo para hoje" : `Passo de ${p.responsavel!.trim()} para hoje`, detalhe: p.texto });
        } else {
          const idade = Math.max(0, -(diasAte(r.data) ?? 0));
          if (idade >= LIMITES.passoAntigo) {
            antigos++;
            maisAntigo = Math.max(maisAntigo, idade);
          }
        }
      }

    if (antigos > 0)
      out.push({ ...base, id: `passos-antigos:${t.id}:${antigos}`, tipo: "passos_antigos", gravidade: "info", dias: maisAntigo,
        titulo: antigos === 1 ? `Um passo em aberto há ${dias(maisAntigo)}` : `${antigos} passos em aberto há mais de ${dias(LIMITES.passoAntigo)}`,
        detalhe: "Conclua, delegue ou descarte o que não faz mais sentido." });

    if (t.status === "bloqueada" && semOlhar >= LIMITES.bloqueada)
      out.push({ ...base, id: `bloqueada:${t.id}`, tipo: "bloqueada", gravidade: "atencao", dias: parado,
        titulo: `Bloqueada há ${dias(parado)} sem novidade`, detalhe: `Vale escalar ou procurar outro caminho.${jaConferi}` });
    else if (t.status === "aguardando" && semOlhar >= LIMITES.aguardando) {
      const texto = textoDoAguardando(t, parado);
      out.push({ ...base, id: `aguardando:${t.id}`, tipo: "aguardando", gravidade: "atencao", dias: parado, titulo: texto.titulo, detalhe: `${texto.detalhe}${jaConferi}` });
    } else if ((t.status === "a_fazer" || t.status === "em_andamento") && semOlhar >= LIMITES.parada && !extras.comReuniao?.has(t.id))
      out.push({ ...base, id: `parada:${t.id}`, tipo: "parada", gravidade: "info", dias: parado,
        titulo: `Sem movimento há ${dias(parado)}`, detalhe: `Registre o que aconteceu ou reveja a prioridade.${jaConferi}` });

    if (abertos === 0 && t.status === "em_andamento" && !extras.comReuniao?.has(t.id))
      out.push({ ...base, id: `sem-passo:${t.id}`, tipo: "sem_proximo_passo", gravidade: "info", dias: parado,
        titulo: "Em andamento sem próximo passo", detalhe: "Defina qual é a próxima ação para não travar." });
  }
  // Chamados ligados a tarefas abertas (3.14): o que travava e fechou (destravou) e o que está em aberto há dias sem novidade.
  for (const l of extras.links ?? []) {
    for (const id of tarefasDoLink(l)) {
      const t = porId.get(id);
      if (!t || !aberta(t)) continue;
      const base = { tarefaId: t.id, tarefaTitulo: t.titulo };
      const fechou = destravouPeloLink(l, t.id);
      if (fechou) {
        const ha = Math.max(0, -(diasAte(fechou) ?? 0));
        if (ha <= DIAS_DESTRAVOU || t.status === "bloqueada" || t.status === "aguardando")
          out.push({ ...base, id: `destravou-link:${l.id}:${t.id}:${fechou}`, tipo: "destravou", gravidade: "atencao", dias: ha,
            titulo: `Destravou: “${l.titulo}” está como ${nomeDoEstado(l.estado).toLowerCase()}`,
            detalhe: t.status === "bloqueada" || t.status === "aguardando" ? "Ela pode andar agora. Vale tirar do status de espera." : "Ela pode andar agora." });
        continue;
      }
      if (!chamadoAberto(l)) continue;
      const ha = diasNoEstado(l);
      if (ha < LIMITES.chamadoParado) continue;
      const trava = travando(l, t.id);
      out.push({ ...base, id: `chamado:${l.id}:${t.id}:${dataLocal(l.estadoEm || l.criadoEm)}`, tipo: "chamado_parado", gravidade: trava ? "atencao" : "info", dias: ha,
        titulo: trava ? `Chamado que trava: sem novidade há ${dias(ha)}` : `Chamado sem novidade há ${dias(ha)}`,
        detalhe: `“${l.titulo}” está como ${nomeDoEstado(l.estado).toLowerCase()}${trava ? " e está travando a tarefa" : ""}. Confira o andamento e atualize o status.` });
    }
  }
  for (const { modelo, data } of recorrenciasDevidas(extras.modelos ?? [], hoje)) {
    const d = Math.max(0, -(diasAte(data) ?? 0));
    out.push({
      id: `recorrencia:${modelo.id}:${data}`, tipo: "recorrencia", gravidade: "atencao", dias: d,
      tarefaId: "", tarefaTitulo: modelo.nome, modeloId: modelo.id, data,
      titulo: d === 0 ? "Hora de criar a tarefa de sempre" : `Tarefa de sempre esperando desde ${dataCurta(data)}`,
      detalhe: `${modelo.repetir ? textoDaRepeticao(modelo.repetir) : ""}: crie a tarefa do modelo ou pule esta vez.`,
    });
  }
  return out.sort((a, b) => PESO[a.gravidade] - PESO[b.gravidade] || b.dias - a.dias);
}

/** Os lembretes de uma mesma tarefa, juntos: a interface mostra a tarefa uma vez só, com os motivos dentro. */
export interface GrupoDeLembretes {
  /** Estável entre recargas: o id da tarefa. */
  id: string;
  tarefaId: string;
  tarefaTitulo: string;
  /** A gravidade mais alta entre os lembretes do grupo: é ela que decide onde a tarefa aparece. */
  gravidade: Gravidade;
  /** Do mais grave para o menos, na ordem em que gerarLembretes() devolveu. */
  lembretes: Lembrete[];
  /** Grupo de um modelo que se repete (não há tarefa ainda): o modelo e a ocorrência. */
  modeloId?: string;
  data?: string;
}

/**
 * Junta os lembretes por tarefa. Uma tarefa atrasada, com passo vencido e sem retorno rende três
 * lembretes, mas é um problema só para o usuário: contar por tarefa mantém o número do sino e da tela
 * Hoje honesto. A ordem dos grupos é a do lembrete mais grave de cada tarefa (a entrada já vem ordenada).
 */
export function agruparLembretes(lembretes: Lembrete[]): GrupoDeLembretes[] {
  const grupos = new Map<string, GrupoDeLembretes>();
  for (const l of lembretes) {
    // o lembrete de repetição não tem tarefa: cada modelo é um grupo próprio
    const chave = l.modeloId ? `modelo:${l.modeloId}` : l.tarefaId;
    const g = grupos.get(chave);
    if (g) {
      g.lembretes.push(l);
      if (PESO[l.gravidade] < PESO[g.gravidade]) g.gravidade = l.gravidade;
    } else
      grupos.set(chave, {
        id: chave, tarefaId: l.tarefaId, tarefaTitulo: l.tarefaTitulo, gravidade: l.gravidade, lembretes: [l],
        ...(l.modeloId ? { modeloId: l.modeloId, data: l.data } : {}),
      });
  }
  return [...grupos.values()]
    .map((g) => ({ ...g, lembretes: [...g.lembretes].sort((a, b) => PESO[a.gravidade] - PESO[b.gravidade] || b.dias - a.dias) }))
    .sort((a, b) => PESO[a.gravidade] - PESO[b.gravidade]);
}

export interface ResumoDia {
  /** Tarefas marcadas como foco de hoje. */
  focos: Tarefa[];
  atrasadas: Tarefa[];
  venceHoje: Tarefa[];
  /** Prazo entre amanhã e daqui a 7 dias. */
  semana: Tarefa[];
  /** lembrarEm chegou (hoje ou antes). */
  followups: Tarefa[];
  /** Passos com prazo próprio vencido ou para hoje. */
  passosDoDia: PassoAberto[];
  /** Passos abertos do próprio usuário, das tarefas em foco. */
  passosDosFocos: PassoAberto[];
  aguardando: Tarefa[];
  bloqueadas: Tarefa[];
  paradas: Tarefa[];
  /** O que já andou hoje (para dar sensação de progresso). */
  feitoHoje: { passos: number; registros: number; concluidas: number };
  totalAbertas: number;
}

export function resumoDoDia(tarefas: Tarefa[]): ResumoDia {
  const hoje = hojeISO();
  const abertas = tarefas.filter(aberta);
  const porPrio = (a: Tarefa, b: Tarefa) => b.prioridade - a.prioridade;
  const porPrazo = (a: Tarefa, b: Tarefa) => (a.prazo ?? "9").localeCompare(b.prazo ?? "9") || porPrio(a, b);
  const focos = abertas.filter((t) => t.focoEm === hoje).sort(porPrio);
  const todosPassos = passosAbertosDe(tarefas);

  const feitoHoje = { passos: 0, registros: 0, concluidas: 0 };
  for (const t of tarefas) {
    if (t.status === "concluida" && dataLocal(t.concluidaEm) === hoje) feitoHoje.concluidas++;
    for (const r of t.registros) {
      if (r.tipo !== "marco" && dataLocal(r.criadoEm) === hoje) feitoHoje.registros++;
      for (const p of r.proximosPassos) if (p.feito && dataLocal(p.feitoEm) === hoje) feitoHoje.passos++;
    }
  }

  return {
    focos,
    atrasadas: abertas.filter((t) => t.prazo && diasAte(t.prazo)! < 0).sort(porPrazo),
    venceHoje: abertas.filter((t) => t.prazo === hoje).sort(porPrio),
    semana: abertas.filter((t) => t.prazo && diasAte(t.prazo)! >= 1 && diasAte(t.prazo)! <= 7).sort(porPrazo),
    followups: abertas.filter((t) => t.lembrarEm && t.lembrarEm <= hoje).sort(porPrio),
    passosDoDia: todosPassos.filter((x) => x.passo.prazo && x.passo.prazo <= hoje)
      .sort((a, b) => (a.passo.prazo ?? "").localeCompare(b.passo.prazo ?? "")),
    passosDosFocos: todosPassos.filter((x) => x.tarefa.focoEm === hoje && passoEhMeu(x.passo)),
    aguardando: abertas.filter((t) => t.status === "aguardando").sort((a, b) => diasSemAtividade(b) - diasSemAtividade(a)),
    bloqueadas: abertas.filter((t) => t.status === "bloqueada").sort((a, b) => diasSemAtividade(b) - diasSemAtividade(a)),
    paradas: abertas
      .filter((t) => (t.status === "a_fazer" || t.status === "em_andamento") && diasSemConferir(t) >= LIMITES.parada)
      .sort((a, b) => diasSemAtividade(b) - diasSemAtividade(a)),
    feitoHoje,
    totalAbertas: abertas.length,
  };
}

export interface SugestaoFoco {
  tarefa: Tarefa;
  pontos: number;
  /** Por que está sendo sugerida. Ex.: "prazo hoje", "prioridade 9". */
  motivos: string[];
}

/** Ranking das tarefas abertas que mais merecem ser o foco de hoje (para o ritual de começar o dia). */
export function sugestoesDeFoco(tarefas: Tarefa[], limite = 8): SugestaoFoco[] {
  const hoje = hojeISO();
  return tarefas
    .filter(aberta)
    .map((t) => {
      let pontos = t.prioridade * 10;
      const motivos: string[] = [];
      if (t.prazo) {
        const d = diasAte(t.prazo)!;
        if (d < 0) { pontos += 60; motivos.push(`atrasada há ${dias(-d)}`); }
        else if (d === 0) { pontos += 50; motivos.push("prazo hoje"); }
        else if (d <= LIMITES.prazoProximo) { pontos += 30; motivos.push(d === 1 ? "prazo amanhã" : `prazo em ${dias(d)}`); }
      }
      if (t.lembrarEm && t.lembrarEm <= hoje) { pontos += 35; motivos.push("lembrete de voltar"); }
      if (t.status === "em_andamento") pontos += 8;
      if (t.status === "aguardando") { pontos -= 25; if (diasSemConferir(t) >= LIMITES.aguardando) { pontos += 30; motivos.push("cobrar retorno"); } }
      if (t.status === "bloqueada") pontos -= 20;
      if (t.prioridade >= 8) motivos.push(`prioridade ${t.prioridade}`);
      if (!motivos.length && diasSemConferir(t) >= LIMITES.parada) motivos.push(`parada há ${dias(diasSemAtividade(t))}`);
      return { tarefa: t, pontos, motivos };
    })
    .sort((a, b) => b.pontos - a.pontos)
    .slice(0, limite);
}

/** Saudação conforme a hora local. */
export function saudacao(agora = new Date()): string {
  const h = agora.getHours();
  return h < 5 ? "Boa madrugada" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}
