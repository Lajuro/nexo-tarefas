// Passos sem repetição (3.19).
//
// O mesmo passo aparecia duas vezes na mesma tarefa quando vinha de dois lugares: da folha organizada pelo
// Copilot e da reunião do mesmo dia, ou da resposta do Copilot num registro novo que repetia o que já estava em
// aberto. Passo repetido infla o número de pendências (sino, menu, tela Hoje) e tira a confiança na lista.
//
// Aqui estão as duas metades:
//   - prevenção: antes de criar um passo, ver se ele já está em aberto na tarefa (separarPassosNovos);
//   - limpeza: achar os repetidos que já existem (passosRepetidos, passosParecidos) e juntar (comPassoJuntado).
//
// Juntar não apaga nada: a cópia sai de proximosPassos e fica guardada no próprio registro, em passosJuntados,
// com a data e com quem foi juntada. Dá para separar depois (comPassoSeparado). É o mesmo espírito de
// registrosRemovidos: o que saiu da vista continua no arquivo.
//
// "Repetido" é texto IGUAL (sem contar acento, maiúsculas e pontuação) com o mesmo responsável. Texto contido em
// outro ("Enviar" e "Enviar o relatório ao Bruno") é só "parecido": nunca junta sozinho, o usuário decide.
// Responsáveis diferentes nunca são o mesmo passo.
//
// Funções puras, usadas dentro de atualizarTarefa(id, fn). Testadas em testes/passos.test.mjs.

import { acharPessoa, chaveNome, nomeEhMeu } from "./pessoas";
import { dataReal, type DestinoDoPassoMovido,
  type Passo, type PassoDescartado, type PassoJuntado, type Pessoa, type Registro, type Tarefa,
  agoraISO, formatarData, hojeISO, normalizarPasso, normalizarRegistro, normalizarTamanho, novoId, semAcento,
} from "./tipos";

export interface PassoNaTarefa { registro: Registro; passo: Passo }

/** O texto do passo para comparar: sem acento, sem maiúsculas, sem pontuação, espaços colapsados. */
export const chaveDoPasso = (texto: unknown) => semAcento(typeof texto === "string" ? texto : "").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Quem responde pelo passo, para comparar. "" = ninguém escrito. "eu" = o próprio usuário ("Eu" ou um dos nomes
 * dele). Quem está no cadastro é reconhecido também pelos apelidos ("Marina" e "Marina Souza" são a mesma pessoa).
 */
export function chaveDoResponsavel(nome: string | null | undefined, pessoas: Pessoa[] = []): string {
  const n = (nome ?? "").replace(/\s+/g, " ").trim();
  if (!n) return "";
  if (nomeEhMeu(n)) return "eu";
  const p = acharPessoa(pessoas, n);
  return p ? `id:${p.id}` : `nome:${chaveNome(n)}`;
}

/** Passo sem responsável é do próprio usuário (a regra de "meu passo" do app): "" e "eu" são o mesmo dono. */
const dono = (chave: string) => (chave === "" ? "eu" : chave);

/** Os dois passos têm o mesmo dono? */
const mesmoDono = (a: string, b: string) => dono(a) === dono(b);

/**
 * A chave que diz se dois passos são o mesmo: texto igual e mesmo dono. "" quando o passo não tem texto
 * (passo em branco nunca é repetido de outro).
 */
export function chaveDeRepeticao(texto: unknown, responsavel: string | null | undefined, pessoas: Pessoa[] = []): string {
  const k = chaveDoPasso(texto);
  return k ? `${k}|${dono(chaveDoResponsavel(responsavel, pessoas))}` : "";
}

/** "Marina" e "Marina Souza": um nome é o começo do outro, palavra por palavra. */
function nomesParecem(a: string | null | undefined, b: string | null | undefined): boolean {
  const [ka, kb] = [chaveNome(a ?? ""), chaveNome(b ?? "")];
  return !!ka && !!kb && ka !== kb && (`${kb} `.startsWith(`${ka} `) || `${ka} `.startsWith(`${kb} `));
}

/** Os registros na ordem em que os passos devem ser lidos: do mais antigo para o mais novo; no mesmo dia, a reunião antes. */
function registrosEmOrdem(t: Tarefa): Registro[] {
  const momento = (r: Registro) => `${r.data} ${r.tipo === "reuniao" ? 0 : 1} ${r.hora || "99:99"} ${r.criadoEm}`;
  return [...t.registros].sort((a, b) => (momento(a) < momento(b) ? -1 : momento(a) > momento(b) ? 1 : 0));
}

/** Os passos em aberto da tarefa, do registro mais antigo para o mais novo. */
export function abertosEmOrdem(t: Tarefa): PassoNaTarefa[] {
  return registrosEmOrdem(t).flatMap((registro) => registro.proximosPassos.filter((p) => !p.feito).map((passo) => ({ registro, passo })));
}

// ---------- prevenção ----------

/**
 * O passo em aberto da tarefa que é o mesmo que este texto: texto igual e mesmo dono. `foraDoRegistro` deixa de
 * fora o registro que está sendo editado (os passos dele são conferidos pelo próprio editor).
 */
export function passoJaAberto(t: Tarefa, texto: string, responsavel: string | null | undefined, pessoas: Pessoa[] = [], foraDoRegistro?: string): PassoNaTarefa | undefined {
  const k = chaveDeRepeticao(texto, responsavel, pessoas);
  if (!k) return undefined;
  return abertosEmOrdem(t).find((x) => x.registro.id !== foraDoRegistro && chaveDeRepeticao(x.passo.texto, x.passo.responsavel, pessoas) === k);
}

/**
 * Separa os passos que vão entrar na tarefa dos que já estão em aberto nela. Também tira os repetidos dentro
 * da própria lista (o segundo igual fica de fora). Quem chama mostra os que ficaram de fora e deixa incluir assim mesmo.
 */
export function separarPassosNovos<P extends { texto: string; responsavel?: string | null }>(
  t: Tarefa, novos: readonly P[], pessoas: Pessoa[] = [], foraDoRegistro?: string,
): { entram: P[]; jaExistiam: P[] } {
  const entram: P[] = [];
  const jaExistiam: P[] = [];
  const vistos = new Set<string>();
  for (const p of novos) {
    const k = chaveDeRepeticao(p.texto, p.responsavel, pessoas);
    if (!k) { entram.push(p); continue; }
    if (vistos.has(k) || passoJaAberto(t, p.texto, p.responsavel, pessoas, foraDoRegistro)) { jaExistiam.push(p); continue; }
    vistos.add(k);
    entram.push(p);
  }
  return { entram, jaExistiam };
}

/** Da lista `passos`, os que também estão em `outros` (texto igual, mesmo dono). Para não repetir entre dois registros que nascem juntos. */
export function semOsRepetidosEm<P extends { texto: string; responsavel?: string | null }>(passos: readonly P[], outros: readonly { texto: string; responsavel?: string | null }[], pessoas: Pessoa[] = []): P[] {
  const chaves = new Set(outros.map((o) => chaveDeRepeticao(o.texto, o.responsavel, pessoas)));
  return passos.filter((p) => !chaveDoPasso(p.texto) || !chaves.has(chaveDeRepeticao(p.texto, p.responsavel, pessoas)));
}

// ---------- achar ----------

/** Um passo que fica e as cópias dele que saem. */
export interface GrupoDeRepetidos { fica: PassoNaTarefa; saem: PassoNaTarefa[] }

/**
 * Os passos em aberto repetidos dentro da tarefa: texto igual e mesmo dono. Fica o do registro mais antigo
 * (assim "aberto há N dias" continua verdadeiro); no mesmo dia, o da reunião.
 */
export function passosRepetidos(t: Tarefa, pessoas: Pessoa[] = []): GrupoDeRepetidos[] {
  const grupos = new Map<string, GrupoDeRepetidos>();
  for (const x of abertosEmOrdem(t)) {
    const k = chaveDeRepeticao(x.passo.texto, x.passo.responsavel, pessoas);
    if (!k) continue;
    const g = grupos.get(k);
    if (g) g.saem.push(x);
    else grupos.set(k, { fica: x, saem: [] });
  }
  return [...grupos.values()].filter((g) => g.saem.length > 0);
}

/** Quantos passos sairiam da lista se os repetidos fossem juntados. */
export const quantosRepetidos = (t: Tarefa, pessoas: Pessoa[] = []) => passosRepetidos(t, pessoas).reduce((n, g) => n + g.saem.length, 0);

/**
 * Um par de passos que parecem o mesmo, mas não são iguais: o usuário decide. `chave` identifica o par para
 * "São diferentes". Ela é feita dos TEXTOS (e donos), não dos ids: se o mesmo passo existe em dois registros,
 * dizer uma vez que "Agendar a revisão" e "Agendar a revisão com o time" são diferentes vale para as duas cópias.
 */
export interface ParParecido { fica: PassoNaTarefa; sai: PassoNaTarefa; chave: string }

/** Um resumo curto e estável de um texto, para a chave do par caber numa preferência. */
function resumoCurto(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

const MIN_PARA_PARECER = 8;

/**
 * Pares de passos em aberto que parecem o mesmo: um texto está contido no outro (e o menor tem tamanho para não
 * casar por acaso), com o mesmo dono. Os que são iguais ficam de fora (esses estão em passosRepetidos).
 * `dispensados` são as chaves dos pares que o usuário já disse que são diferentes.
 */
export function passosParecidos(t: Tarefa, pessoas: Pessoa[] = [], dispensados: readonly string[] = []): ParParecido[] {
  const abertos = abertosEmOrdem(t);
  const out: ParParecido[] = [];
  const usados = new Set<string>();
  for (let i = 0; i < abertos.length; i++) {
    for (let j = i + 1; j < abertos.length; j++) {
      const [a, b] = [abertos[i], abertos[j]];
      if (usados.has(a.passo.id) || usados.has(b.passo.id)) continue;
      const [ka, kb] = [chaveDoPasso(a.passo.texto), chaveDoPasso(b.passo.texto)];
      if (!ka || !kb) continue;
      const [da, db] = [chaveDoResponsavel(a.passo.responsavel, pessoas), chaveDoResponsavel(b.passo.responsavel, pessoas)];
      if (ka === kb) {
        // texto igual: com o mesmo dono é repetido (não entra aqui). Só parece o mesmo quando um dos dois
        // não tem ninguém escrito e o outro tem um nome (o mesmo passo anotado com menos cuidado), ou quando
        // os nomes parecem a mesma pessoa e o cadastro não diz que são duas ("Marina" e "Marina Souza").
        if (mesmoDono(da, db)) continue;
        const umSemNome = da === "" || db === "";
        const duasDoCadastro = da.startsWith("id:") && db.startsWith("id:");
        if (!umSemNome && (duasDoCadastro || !nomesParecem(a.passo.responsavel, b.passo.responsavel))) continue;
      } else {
        const [menor, maior] = ka.length <= kb.length ? [ka, kb] : [kb, ka];
        if (menor.length < MIN_PARA_PARECER || !maior.includes(menor)) continue;
        if (!mesmoDono(da, db)) continue;
      }
      const chave = `${t.id}:${[`${ka}|${dono(da)}`, `${kb}|${dono(db)}`].map(resumoCurto).sort().join("+")}`;
      if (dispensados.includes(chave)) continue;
      // fica o mais completo (o texto maior); no empate de tamanho, o mais antigo
      const [fica, sai] = kb.length > ka.length ? [b, a] : [a, b];
      out.push({ fica, sai, chave });
      usados.add(a.passo.id);
      usados.add(b.passo.id);
    }
  }
  return out;
}

// ---------- juntar e separar ----------

const maisCedo = (a: string | null | undefined, b: string | null | undefined) => (a && b ? (a <= b ? a : b) : a || b || null);

/** Os passos juntados guardados num registro (campo opcional; registro antigo não tem). */
export const passosJuntadosDe = (r: Registro): PassoJuntado[] => (Array.isArray(r.passosJuntados) ? r.passosJuntados : []);

/**
 * Junta um passo em outro, na mesma tarefa. O que sai deixa de ser pendência e fica guardado em passosJuntados
 * do registro dele. O que fica herda o responsável e o tamanho (se não tinha) e o prazo mais cedo.
 * Só mexe se os dois ainda estão em aberto: devolve a mesma tarefa quando não há o que fazer.
 */
export function comPassoJuntado(t: Tarefa, fica: { registroId: string; passoId: string }, sai: { registroId: string; passoId: string }): Tarefa {
  if (fica.passoId === sai.passoId && fica.registroId === sai.registroId) return t;
  const achar = (ref: { registroId: string; passoId: string }) => t.registros.find((r) => r.id === ref.registroId)?.proximosPassos.find((p) => p.id === ref.passoId && !p.feito);
  const [pFica, pSai] = [achar(fica), achar(sai)];
  if (!pFica || !pSai) return t;
  const guardado: PassoJuntado = { ...pSai, juntadoEm: agoraISO(), juntadoCom: { registroId: fica.registroId, passoId: fica.passoId } };
  return {
    ...t,
    registros: t.registros.map((r) => {
      let novo = r;
      if (r.id === sai.registroId) novo = { ...novo, proximosPassos: novo.proximosPassos.filter((p) => p.id !== sai.passoId), passosJuntados: [...passosJuntadosDe(novo), guardado] };
      if (r.id === fica.registroId)
        novo = {
          ...novo,
          proximosPassos: novo.proximosPassos.map((p) => (p.id === fica.passoId ? { ...p, responsavel: p.responsavel?.trim() ? p.responsavel : pSai.responsavel ?? "", prazo: maisCedo(p.prazo, pSai.prazo), ...(!p.tamanhoMin && pSai.tamanhoMin ? { tamanhoMin: pSai.tamanhoMin } : {}) } : p)),
        };
      return novo;
    }),
  };
}

/** Junta todos os repetidos da tarefa de uma vez. Rodar de novo não muda nada. */
export function comRepetidosJuntados(t: Tarefa, pessoas: Pessoa[] = []): Tarefa {
  let atual = t;
  for (const g of passosRepetidos(t, pessoas))
    for (const x of g.saem) atual = comPassoJuntado(atual, { registroId: g.fica.registro.id, passoId: g.fica.passo.id }, { registroId: x.registro.id, passoId: x.passo.id });
  return atual;
}

/** Desfaz uma junção: o passo guardado volta a ser um passo em aberto do registro dele. */
export function comPassoSeparado(t: Tarefa, registroId: string, passoId: string): Tarefa {
  const r = t.registros.find((x) => x.id === registroId);
  const guardado = r ? passosJuntadosDe(r).find((p) => p.id === passoId) : undefined;
  if (!r || !guardado) return t;
  const { juntadoEm: _quando, juntadoCom: _comQuem, ...passo } = guardado;
  // se, por algum caminho, o id voltou a existir entre os passos, não duplica
  const jaEsta = r.proximosPassos.some((p) => p.id === passoId);
  return {
    ...t,
    registros: t.registros.map((x) =>
      x.id !== registroId
        ? x
        : { ...x, proximosPassos: jaEsta ? x.proximosPassos : [...x.proximosPassos, passo as Passo], passosJuntados: passosJuntadosDe(x).filter((p) => p.id !== passoId) },
    ),
  };
}

/** O texto do passo com que um passo guardado foi juntado (para "juntado com ..."). "" se ele não existe mais. */
export function textoDoPassoQueFicou(t: Tarefa, guardado: PassoJuntado): string {
  const alvo = guardado.juntadoCom;
  if (!alvo) return "";
  return t.registros.find((r) => r.id === alvo.registroId)?.proximosPassos.find((p) => p.id === alvo.passoId)?.texto ?? "";
}

// ---------- mexer num passo no lugar (3.34) ----------
//
// Até a 3.33, fora do editor de registro um passo só aceitava duas coisas: concluir e mudar o prazo. Para
// corrigir o texto, passar para outra pessoa ou tirar um passo que não fazia mais sentido, o jeito era
// concluir e anotar de novo. Aqui estão as três coisas que faltavam, mais o passo que nasce sem reunião.

export const MAX_TEXTO_DO_PASSO = 500;
export const MAX_NOME_DO_RESPONSAVEL = 120;

/** O texto de um passo como ele é guardado: uma linha só, sem espaço sobrando, com teto. */
export const textoDePasso = (v: unknown) => (typeof v === "string" ? v : "").replace(/\s+/g, " ").trim().slice(0, MAX_TEXTO_DO_PASSO);
/** O nome do responsável como é guardado. "" = ninguém escrito (que, no app, quer dizer que é do próprio usuário). */
export const nomeDoResponsavel = (v: unknown) => (typeof v === "string" ? v : "").replace(/\s+/g, " ").trim().slice(0, MAX_NOME_DO_RESPONSAVEL);

/**
 * Muda o texto, o responsável e/ou o tamanho (4.3) de um passo em aberto. Texto vazio não é aceito (para tirar um passo existe
 * descartar). Devolve a MESMA tarefa quando nada muda: quem chama confere antes de gravar.
 */
export function comPassoEditado(
  t: Tarefa, registroId: string, passoId: string, mudanca: { texto?: string; responsavel?: string; tamanhoMin?: number | null }, agora = agoraISO(),
): Tarefa {
  const r = t.registros.find((x) => x.id === registroId);
  const atual = r?.proximosPassos.find((p) => p.id === passoId);
  if (!r || !atual) return t;
  const texto = mudanca.texto === undefined ? atual.texto : textoDePasso(mudanca.texto) || atual.texto;
  const responsavel = mudanca.responsavel === undefined ? atual.responsavel ?? "" : nomeDoResponsavel(mudanca.responsavel);
  const tamanho = mudanca.tamanhoMin === undefined ? atual.tamanhoMin ?? null : normalizarTamanho(mudanca.tamanhoMin);
  if (texto === atual.texto && responsavel === (atual.responsavel ?? "") && tamanho === (atual.tamanhoMin ?? null)) return t;
  return {
    ...t,
    registros: t.registros.map((x) =>
      x.id !== registroId ? x : { ...x, proximosPassos: x.proximosPassos.map((p) => (p.id === passoId ? { ...p, texto, responsavel, ...(tamanho === (atual.tamanhoMin ?? null) ? {} : { tamanhoMin: tamanho }), ...(p.cobradoEm && responsavel !== (atual.responsavel ?? "") ? { cobradoEm: null } : {}) } : p)), atualizadoEm: agora },
    ),
  };
}

/** Os passos descartados guardados num registro (campo opcional; registro antigo não tem). */
export const passosDescartadosDe = (r: Registro): PassoDescartado[] => (Array.isArray(r.passosDescartados) ? r.passosDescartados : []);

/**
 * Descarta um passo em aberto: ele não foi feito e não vai ser. Sai das pendências SEM contar como concluído
 * (não entra no progresso, nas conquistas nem nos relatórios) e fica guardado no registro dele, com a data.
 * Nada é apagado: dá para restaurar (comPassoRestaurado). Passo já feito não é descartado.
 */
export function comPassoDescartado(t: Tarefa, registroId: string, passoId: string, agora = agoraISO()): Tarefa {
  const r = t.registros.find((x) => x.id === registroId);
  const passo = r?.proximosPassos.find((p) => p.id === passoId && !p.feito);
  if (!r || !passo) return t;
  const guardado: PassoDescartado = { ...passo, descartadoEm: agora };
  return {
    ...t,
    registros: t.registros.map((x) =>
      x.id !== registroId ? x : { ...x, proximosPassos: x.proximosPassos.filter((p) => p.id !== passoId), passosDescartados: [...passosDescartadosDe(x), guardado] },
    ),
  };
}

/**
 * O passo mudou de tarefa (3.35, ao quebrar uma tarefa em menores): aqui ele sai das pendências e fica guardado
 * no registro, como um descartado que sabe para onde foi (`movidoPara`). Não é apagado, não conta como feito, e
 * a linha do tempo mostra "foi para ...". Restaurar o traz de volta para cá (e aí ele existe nos dois lugares:
 * quem restaura decide). Passo que já não está em aberto devolve a mesma tarefa.
 */
export function comPassoMovido(t: Tarefa, registroId: string, passoId: string, para: DestinoDoPassoMovido, agora = agoraISO()): Tarefa {
  const r = t.registros.find((x) => x.id === registroId);
  const passo = r?.proximosPassos.find((p) => p.id === passoId && !p.feito);
  if (!r || !passo) return t;
  const guardado: PassoDescartado = { ...passo, descartadoEm: agora, movidoPara: { tarefaId: para.tarefaId, registroId: para.registroId, passoId: para.passoId } };
  return {
    ...t,
    registros: t.registros.map((x) =>
      x.id !== registroId ? x : { ...x, proximosPassos: x.proximosPassos.filter((p) => p.id !== passoId), passosDescartados: [...passosDescartadosDe(x), guardado] },
    ),
  };
}

/** Desfaz um descarte: o passo guardado volta a ser um passo em aberto do registro dele, como era. */
export function comPassoRestaurado(t: Tarefa, registroId: string, passoId: string): Tarefa {
  const r = t.registros.find((x) => x.id === registroId);
  const guardado = r ? passosDescartadosDe(r).find((p) => p.id === passoId) : undefined;
  if (!r || !guardado) return t;
  const { descartadoEm: _quando, movidoPara: _paraOnde, ...passo } = guardado;
  // se, por algum caminho, o id voltou a existir entre os passos, não duplica
  const jaEsta = r.proximosPassos.some((p) => p.id === passoId);
  return {
    ...t,
    registros: t.registros.map((x) => {
      if (x.id !== registroId) return x;
      const { passosDescartados: _todos, ...semOCampo } = x;
      const sobram = passosDescartadosDe(x).filter((p) => p.id !== passoId);
      return {
        ...semOCampo,
        proximosPassos: jaEsta ? x.proximosPassos : [...x.proximosPassos, passo as Passo],
        // o campo só existe quando tem algo (registro sem descarte fica igual ao de antes)
        ...(sobram.length ? { passosDescartados: sobram } : {}),
      } as Registro;
    }),
  };
}

/** O título do registro que guarda os passos anotados direto num dia (sem reunião nem atividade por trás). */
export const tituloDosPassosAvulsos = (dia: string) => `Passos anotados em ${formatarData(dia)}`;
const NOTA_DOS_AVULSOS = "Passos que anotei direto na lista, sem uma reunião ou atividade por trás.";

/**
 * Cria um passo direto na tarefa. Todo passo mora num registro; o passo anotado direto entra numa nota do dia
 * ("Passos anotados em DD/MM/AA"): o primeiro do dia cria a nota, os outros entram nela. Assim ele aparece na
 * linha do tempo no dia em que foi anotado, e "aberto há N dias" conta a partir dali.
 * Não confere repetição: quem chama passa antes por separarPassosNovos() e avisa.
 */
export function comPassoAvulso(
  t: Tarefa, novo: { texto: string; responsavel?: string; prazo?: string | null; tamanhoMin?: number | null }, hoje = hojeISO(), agora = agoraISO(),
  /** Só para quem precisa saber de antemão onde o passo vai morar (mover um passo entre tarefas, 3.46). */
  ids?: { registroId: string; passoId: string },
): Tarefa {
  const texto = textoDePasso(novo.texto);
  if (!texto) return t;
  const passo = normalizarPasso({ id: ids?.passoId ?? novoId("p"), texto, feito: false, responsavel: nomeDoResponsavel(novo.responsavel), prazo: dataReal(novo.prazo) ? novo.prazo : null, ...(novo.tamanhoMin ? { tamanhoMin: novo.tamanhoMin } : {}) });
  const alvo = ids ? t.registros.find((r) => r.id === ids.registroId) : notaDosAvulsos(t, hoje);
  if (alvo) {
    return { ...t, registros: t.registros.map((r) => (r.id === alvo.id ? { ...r, proximosPassos: [...r.proximosPassos, passo], atualizadoEm: agora } : r)) };
  }
  const registro = normalizarRegistro({
    id: ids?.registroId ?? novoId("r"), tipo: "nota", data: hoje, titulo: tituloDosPassosAvulsos(hoje), anotacoes: NOTA_DOS_AVULSOS, proximosPassos: [passo], criadoEm: agora, atualizadoEm: agora,
  });
  return { ...t, registros: [...t.registros, registro] };
}

/** O registro é a nota que só guarda os passos anotados direto num dia? */
export const ehNotaDosAvulsos = (r: Registro) => r.tipo === "nota" && r.titulo === tituloDosPassosAvulsos(r.data) && r.anotacoes === NOTA_DOS_AVULSOS;

/** A nota do dia que guarda os passos anotados direto, se já existe. */
const notaDosAvulsos = (t: Tarefa, hoje: string) => t.registros.find((r) => r.data === hoje && ehNotaDosAvulsos(r));

/** O que mover um passo faz em cada tarefa. `juntou`: o destino já tinha o mesmo passo em aberto, e nada foi criado lá. */
export interface MudancaDeTarefaDoPasso { naOrigem: (t: Tarefa) => Tarefa; noDestino: (t: Tarefa) => Tarefa; para: DestinoDoPassoMovido; juntou: boolean }

/**
 * Leva um passo em aberto para outra tarefa (3.46, à mão; ao quebrar uma tarefa é a 3.35). Na origem ele sai das
 * pendências e fica guardado no registro, como "foi para ..." (comPassoMovido): nada é apagado. No destino entra
 * em aberto, com o mesmo texto, responsável e prazo, na nota do dia dos passos anotados direto. Se o destino já
 * tem o mesmo passo em aberto (texto igual, mesmo dono), nada é criado lá: o daqui passa a apontar para aquele.
 * Devolve as duas mudanças (cada uma parte do que recebe, para valer sobre a versão mais nova de cada tarefa) ou
 * null quando não dá: mesma tarefa, destino fechado, passo que não está em aberto.
 */
export function moverPasso(
  origem: Tarefa, destino: Tarefa, registroId: string, passoId: string, pessoas: Pessoa[] = [], hoje = hojeISO(), agora = agoraISO(),
): MudancaDeTarefaDoPasso | null {
  if (origem.id === destino.id || destino.status === "concluida" || destino.status === "cancelada") return null;
  const passo = origem.registros.find((r) => r.id === registroId)?.proximosPassos.find((p) => p.id === passoId && !p.feito);
  if (!passo) return null;
  const igual = passoJaAberto(destino, passo.texto, passo.responsavel, pessoas);
  // onde o passo vai morar é decidido já, porque a origem guarda o endereço: a nota de hoje do destino, ou uma nova
  const para: DestinoDoPassoMovido = igual
    ? { tarefaId: destino.id, registroId: igual.registro.id, passoId: igual.passo.id }
    : { tarefaId: destino.id, registroId: notaDosAvulsos(destino, hoje)?.id ?? novoId("r"), passoId: novoId("p") };
  return {
    para,
    juntou: !!igual,
    naOrigem: (t) => comPassoMovido(t, registroId, passoId, para, agora),
    noDestino: (t) =>
      igual || t.registros.some((r) => r.proximosPassos.some((p) => p.id === para.passoId))
        ? t
        : comPassoAvulso(t, { texto: passo.texto, responsavel: passo.responsavel ?? "", prazo: passo.prazo ?? null, tamanhoMin: passo.tamanhoMin }, hoje, agora, { registroId: para.registroId, passoId: para.passoId }),
  };
}

// ---------- cobrança ----------

/** A mensagem com tudo o que está em aberto com uma pessoa, em todas as tarefas: é só colar na conversa. */
export function mensagemDePendencias(nome: string, itens: readonly { tarefa: Pick<Tarefa, "titulo">; registro: Pick<Registro, "data">; passo: Pick<Passo, "texto" | "prazo"> }[]): string {
  return [
    `Pendências com ${nome}:`,
    ...itens.map(({ tarefa, registro, passo }) => `- ${passo.texto} (${tarefa.titulo}, desde ${formatarData(registro.data, false)}${passo.prazo ? `, prazo ${formatarData(passo.prazo, false)}` : ""})`),
  ].join("\n");
}
