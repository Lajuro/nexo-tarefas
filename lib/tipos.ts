// Tipos compartilhados entre o servidor (que grava os JSON) e a interface.
// Regra de ouro: campos novos SEMPRE entram como opcionais e ganham valor padrão
// em normalizar*(). Assim um arquivo antigo continua abrindo numa versão nova.

export type Status =
  | "a_fazer"
  | "em_andamento"
  | "aguardando"
  | "bloqueada"
  | "concluida"
  | "cancelada";

export const STATUS: { id: Status; nome: string }[] = [
  { id: "a_fazer", nome: "A fazer" },
  { id: "em_andamento", nome: "Em andamento" },
  { id: "aguardando", nome: "Aguardando terceiros" },
  { id: "bloqueada", nome: "Bloqueada" },
  { id: "concluida", nome: "Concluída" },
  { id: "cancelada", nome: "Cancelada" },
];

export const STATUS_ABERTOS: Status[] = ["a_fazer", "em_andamento", "aguardando", "bloqueada"];

export type TipoRegistro = "reuniao" | "atividade" | "impedimento" | "decisao" | "nota" | "marco";

export const TIPOS_REGISTRO: { id: TipoRegistro; nome: string; icone: string }[] = [
  { id: "reuniao", nome: "Reunião", icone: "👥" },
  { id: "atividade", nome: "Atividade", icone: "🛠️" },
  { id: "impedimento", nome: "Impedimento", icone: "⛔" },
  { id: "decisao", nome: "Decisão", icone: "✅" },
  { id: "nota", nome: "Nota", icone: "📝" },
  { id: "marco", nome: "Marco", icone: "🚩" },
];

export interface Passo {
  id: string;
  texto: string;
  feito: boolean;
  feitoEm?: string | null;
  responsavel?: string;
  prazo?: string | null;
  /** AAAA-MM-DD: a última vez que o usuário cobrou este passo de quem responde por ele (4.2). */
  cobradoEm?: string | null;
  /** Quanto tempo o passo leva, em minutos (4.3). Ausente ou null: ninguém disse. Leia com `tamanhoDoPasso()`. */
  tamanhoMin?: number | null;
  [extra: string]: unknown;
}

/**
 * Um passo que foi juntado com outro igual (3.19). Deixou de ser pendência, mas não some: fica guardado no
 * registro de onde veio, com a data e com qual passo foi juntado, e dá para separar de novo.
 */
export interface PassoJuntado extends Passo {
  juntadoEm: string;
  juntadoCom?: { registroId: string; passoId: string } | null;
}

/**
 * Um passo que foi descartado (3.34): não foi feito e não vai ser. Sai das pendências sem contar como concluído,
 * e fica guardado no registro de onde veio, com a data, para dar para restaurar.
 */
export interface PassoDescartado extends Passo {
  descartadoEm: string;
  /**
   * O passo não foi abandonado: foi para outra tarefa (3.35, ao quebrar uma tarefa em menores). Diz onde ele
   * está agora. Uma versão antiga mostra o passo como descartado, que para ela é o efeito certo (saiu daqui).
   */
  movidoPara?: DestinoDoPassoMovido;
}

export interface DestinoDoPassoMovido { tarefaId: string; registroId: string; passoId: string }

export interface Alteracao<T = string | number | null> {
  de: T;
  para: T;
}

export interface Registro {
  id: string;
  tipo: TipoRegistro;
  data: string; // AAAA-MM-DD
  hora?: string; // HH:MM
  titulo: string;
  participantes: string[];
  anotacoes: string; // anotações brutas
  resumoIA: string;
  decisoes: string;
  proximosPassos: Passo[];
  /** Passos deste registro que foram juntados com outro igual da mesma tarefa (3.19). Só existe quando há algum. */
  passosJuntados?: PassoJuntado[];
  /** Passos deste registro que foram descartados: não são pendência nem contam como feitos (3.34). Só existe quando há algum. */
  passosDescartados?: PassoDescartado[];
  impedimentos: string;
  respostaIABruta?: string;
  /** Folha do bloco de notas de onde este registro nasceu (para voltar ao texto original). */
  notaId?: string;
  /** Conhecimento que vale além desta tarefa: aparece em "Referência do assunto" na página da categoria. */
  referencia?: boolean;
  /** Minutos de uma sessão de foco registrada (0 ou ausente = não veio de uma sessão). */
  duracaoMin?: number;
  /** Conversa com o Copilot de onde este registro nasceu (3.33). Só existe quando há. */
  conversaId?: string;
  /** Nome do agente de IA que escreveu este registro pela porta do agente (3.43). Só existe quando foi um agente. */
  viaAgente?: string;
  alteracoes?: {
    status?: Alteracao<string>;
    prioridade?: Alteracao<number>;
    prazo?: Alteracao<string | null>;
  };
  criadoEm: string;
  atualizadoEm: string;
  [extra: string]: unknown;
}

/** De quem (e do quê) a tarefa está esperando retorno. Só faz sentido com status "aguardando". */
export interface Espera {
  /** "es..." (3.32): para mexer numa espera da lista sem mexer nas outras. A que veio sem id ganha um fixo na leitura. */
  id?: string;
  quem: string;
  oQue: string;
  /** AAAA-MM-DD em que a espera começou. */
  desde: string;
  /** AAAA-MM-DD da última cobrança, se houve. */
  cobradoEm?: string | null;
}

export interface TempoDoFoco { data: string; min: number }

/** O menor e o maior tamanho que um passo ou um foco aceita, em minutos. */
export const TAMANHO_MIN = 5;
export const TAMANHO_MAX = 600;
/** Um tamanho em minutos como é guardado: inteiro, dentro dos limites. Qualquer outra coisa é null. */
export function normalizarTamanho(v: unknown): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  const n = Math.round(v);
  return n >= TAMANHO_MIN && n <= TAMANHO_MAX ? n : null;
}
/** O tempo dado a um foco: um dia de verdade e um tamanho que serve, ou null. */
export function normalizarTempoDoFoco(v: unknown): TempoDoFoco | null {
  if (!v || typeof v !== "object") return null;
  const { data, min } = v as Partial<TempoDoFoco>;
  const minutos = normalizarTamanho(min);
  return dataReal(data) && minutos ? { data, min: minutos } : null;
}

export interface Tarefa {
  id: string;
  rev: number;
  titulo: string;
  descricao: string;
  categoriaId: string | null;
  status: Status;
  prioridade: number; // 1 a 10, quanto maior mais urgente
  prazo: string | null;
  tags: string[];
  registros: Registro[];
  /**
   * O último panorama da IA. `texto` é Markdown e é o que uma versão antiga do app mostra (e o que vai para o
   * espelho, a busca e o Perguntar); desde a 3.26 o panorama também guarda as partes (`estrutura`).
   */
  panoramaIA?: PanoramaDaTarefa | null;
  /** Os panoramas anteriores, do mais novo para o mais antigo (3.26): gerar de novo não apaga o que havia. */
  panoramasAnteriores?: PanoramaDaTarefa[];
  criadaEm: string;
  atualizadaEm: string;
  concluidaEm?: string | null;
  /** Data (AAAA-MM-DD) em que o usuário quer ser lembrado de voltar nesta tarefa (follow-up). */
  lembrarEm?: string | null;
  /** Dia (AAAA-MM-DD) em que a tarefa foi escolhida como foco. Só vale como foco se for hoje. */
  focoEm?: string | null;
  /** Quanto tempo o usuário quer dar à tarefa no dia em que ela é foco (4.3). Só vale para `data`. Leia com `tempoDoFocoNoDia()`. */
  tempoDoFoco?: TempoDoFoco | null;
  /** O dia em que foi concluída sendo o foco dele (4.3): concluir tira do foco, e o plano do dia precisa lembrar que ela era dele. */
  focoConcluidoEm?: string | null;
  /**
   * Dia (AAAA-MM-DD) em que o usuário olhou a tarefa e disse "nada mudou" (3.36). Não é atividade: não entra na
   * linha do tempo. Só faz os avisos de "sem movimento" contarem a partir desse dia.
   */
  conferidaEm?: string | null;
  /** Presa na barra lateral, para abrir com um clique. */
  fixada?: boolean;
  /**
   * Quem ficou de responder e o quê. Limpo quando a tarefa sai de "aguardando" (vira observação do marco).
   * Desde a 3.32 é sempre a primeira de `esperas`, para uma versão antiga do app ainda mostrar uma.
   */
  esperando?: Espera | null;
  /**
   * Todas as esperas da tarefa (3.32): de mais de uma pessoa, cada uma sobre um assunto. Lida com
   * `normalizarEsperas()`, que concilia com `esperando`; para mexer, use as funções de lib/acoes.ts.
   */
  esperas?: Espera[];
  /** Ids das tarefas de que esta depende (3.8). As contas (quem segura quem, o que destravou) estão em lib/dependencias.ts. */
  dependeDe?: string[];
  /** Checklist próprio da tarefa (3.17): o que ela precisa para ficar pronta. As mudanças passam por lib/checklist.ts. */
  checklist?: ItemDoChecklist[];
  [extra: string]: unknown;
}

// ---------- panorama da tarefa (3.26) ----------

/** A saúde que a IA vê na tarefa. Os nomes são os mesmos do Radar. */
export type SaudeDoPanorama = "em_dia" | "atencao" | "risco";
export const SAUDES_DO_PANORAMA: { id: SaudeDoPanorama; nome: string }[] = [
  { id: "em_dia", nome: "Em dia" },
  { id: "atencao", nome: "Pede atenção" },
  { id: "risco", nome: "Em risco" },
];
export type GravidadeDoRisco = "alta" | "media" | "baixa";
export const GRAVIDADES_DO_RISCO: { id: GravidadeDoRisco; nome: string }[] = [
  { id: "alta", nome: "Alta" },
  { id: "media", nome: "Média" },
  { id: "baixa", nome: "Baixa" },
];

/**
 * O que um item de "O que falta" é (3.34): um passo que já está em aberto na tarefa, um retorno que alguém
 * ficou de dar, uma dependência (outra tarefa, um chamado) ou algo que falta e ainda não é passo.
 */
export type TipoDeFalta = "passo" | "retorno" | "dependencia" | "outro";
export const TIPOS_DE_FALTA: TipoDeFalta[] = ["passo", "retorno", "dependencia", "outro"];

/** Um passo da tarefa, apontado pelo registro e pelo id dele. */
export interface RefDePasso { registroId: string; passoId: string }

/** O que falta e com quem está. `passo` liga o item ao passo da tarefa de que ele fala (3.34). */
export interface PendenciaDoPanorama {
  texto: string;
  responsavel: string;
  prazo: string | null;
  tipo?: TipoDeFalta;
  passo?: RefDePasso;
  /** O código do passo como veio na resposta ("P3"). Só existe entre ler a resposta e guardar: ao guardar vira `passo`. */
  apelido?: string;
}

/** Uma ação sugerida. `passo` existe quando ela já virou (ou já era) um passo da tarefa. */
export interface SugestaoDoPanorama {
  texto: string;
  responsavel: string;
  passo?: RefDePasso;
  apelido?: string;
}

/** O panorama separado em partes: é o que a tela desenha (lib/panorama.ts lê a resposta do Copilot). */
export interface PanoramaEstruturado {
  saude: SaudeDoPanorama | null;
  /** Por que essa saúde, numa frase. */
  motivo: string;
  /** Onde a tarefa está hoje. */
  situacao: string;
  /** O que mudou o rumo, com a data do registro. */
  marcos: { data: string | null; texto: string }[];
  /** O que falta e com quem está. */
  pendencias: PendenciaDoPanorama[];
  riscos: { texto: string; gravidade: GravidadeDoRisco | null }[];
  /** Ações sugeridas que ainda não são passos da tarefa. */
  proximos: SugestaoDoPanorama[];
  /** O que não está claro nos registros e vale perguntar. */
  perguntas: string[];
  /** O que mudou desde o panorama anterior. */
  mudancas: string[];
  /** Parágrafo pronto para mandar ao gestor. */
  mensagem: string;
  /**
   * A conferência dos códigos dos passos (3.34): o prompt manda um código feito dos passos em aberto e a resposta
   * o devolve. Se os passos mudaram entre copiar o prompt e colar a resposta, os códigos não valem mais.
   * Só existe entre ler a resposta e guardar.
   */
  ref?: string;
}

export interface PanoramaDaTarefa {
  /** Markdown com tudo (montado das partes, ou o texto colado quando ele não tinha partes reconhecíveis). */
  texto: string;
  geradoEm: string;
  estrutura?: PanoramaEstruturado | null;
  /** A resposta do Copilot como foi colada. */
  bruto?: string;
  /** Quantos registros (sem os marcos) a tarefa tinha quando o panorama foi guardado. */
  registros?: number;
  /** O registro em que entram os passos criados a partir deste panorama ("Virar passo"). */
  registroId?: string | null;
}

/**
 * Um item do checklist da tarefa (3.17). Não é um passo: o passo nasce de um registro (uma conversa), tem
 * responsável e prazo e aparece em Pendências; o item do checklist é da própria tarefa e só diz feito ou não.
 */
export interface ItemDoChecklist {
  id: string;
  texto: string;
  feito: boolean;
  /** Carimbo ISO de quando foi marcado como feito. null = em aberto. */
  feitoEm?: string | null;
  [extra: string]: unknown;
}

export const MAX_ITENS_NO_CHECKLIST = 200;
export const MAX_TEXTO_DO_ITEM = 500;

/** Lê tarefa.checklist do arquivo: itens com texto, ids válidos e sem repetir, até o teto. */
export function normalizarChecklist(v: unknown): ItemDoChecklist[] {
  if (!Array.isArray(v)) return [];
  const out: ItemDoChecklist[] = [];
  const vistos = new Set<string>();
  for (const x of v) {
    if (!x || typeof x !== "object" || Array.isArray(x)) continue;
    const item = x as Partial<ItemDoChecklist>;
    const texto = (typeof item.texto === "string" ? item.texto : "").replace(/\s+/g, " ").trim().slice(0, MAX_TEXTO_DO_ITEM);
    if (!texto) continue;
    let id = typeof item.id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(item.id) ? item.id : novoId("ck");
    while (vistos.has(id)) id = novoId("ck");
    vistos.add(id);
    const feito = item.feito === true;
    out.push({ ...item, id, texto, feito, feitoEm: feito && typeof item.feitoEm === "string" && item.feitoEm ? item.feitoEm : null });
    if (out.length >= MAX_ITENS_NO_CHECKLIST) break;
  }
  return out;
}

export interface Categoria {
  id: string;
  nome: string;
  descricao: string;
  cor: string;
  arquivada?: boolean;
  criadaEm: string;
  atualizadaEm: string;
  [extra: string]: unknown;
}

export interface LinkDoc {
  id: string;
  tipo: "link" | "arquivo";
  titulo: string;
  url?: string;
  arquivo?: string; // caminho relativo dentro de /arquivos
  nomeArquivo?: string;
  tamanho?: number;
  descricao: string;
  tags: string[];
  /**
   * A primeira tarefa em que o link é usado. Até a 3.13 era o único vínculo; continua sendo gravado
   * (igual a tarefaIds[0]) para uma versão antiga do app ainda mostrar o link em uma tarefa.
   */
  tarefaId?: string | null;
  /** Todas as tarefas em que o link é usado (3.14). */
  tarefaIds?: string[];
  categoriaId?: string | null;
  /** Em que pé está (3.14): leitura (para ler, lido) ou chamado (aberto, em andamento...). null = sem status. */
  estado?: EstadoLink | null;
  /** Carimbo de quando o status mudou pela última vez (para "aberto há 5 dias"). */
  estadoEm?: string | null;
  /** Ids das tarefas que este link está travando (um chamado de que a tarefa depende). Sempre dentro de tarefaIds. */
  trava?: string[];
  criadoEm: string;
  [extra: string]: unknown;
}

/**
 * Status de um link ou documento (3.14). Dois grupos: leitura ("já li?") e chamado ("em que pé está?").
 * `aberto` diz se ainda pede alguma coisa; os fechados (lido, concluído, cancelado) não travam tarefa.
 */
export const ESTADOS_LINK = [
  { id: "para_ler", nome: "Para ler", grupo: "leitura", aberto: true },
  { id: "lido", nome: "Lido", grupo: "leitura", aberto: false },
  { id: "aberto", nome: "Aberto", grupo: "chamado", aberto: true },
  { id: "em_andamento", nome: "Em andamento", grupo: "chamado", aberto: true },
  { id: "aguardando", nome: "Aguardando retorno", grupo: "chamado", aberto: true },
  { id: "concluido", nome: "Concluído", grupo: "chamado", aberto: false },
  { id: "cancelado", nome: "Cancelado", grupo: "chamado", aberto: false },
] as const;
export type EstadoLink = (typeof ESTADOS_LINK)[number]["id"];

/**
 * Pessoa cadastrada (pessoas.json). Os registros e passos continuam guardando nomes como texto;
 * a ligação com o cadastro é feita na leitura, comparando o nome normalizado com `nome` e `apelidos`.
 */
export interface Pessoa {
  id: string; // novoId("pe")
  nome: string;
  /** Outros nomes pelos quais aparece nos registros (ex.: "Marina", "Marina S."). */
  apelidos: string[];
  email: string;
  /** Função ou papel. */
  cargo: string;
  /** Área, squad ou empresa (texto livre). */
  area: string;
  /** Com o que essa pessoa pode ajudar. */
  ajudaCom: string;
  anotacoes: string;
  /** Assuntos (categorias) aos quais está ligada. */
  categoriaIds: string[];
  tags: string[];
  arquivada?: boolean;
  origem?: "manual" | "registros" | "outlook";
  criadaEm: string;
  atualizadaEm: string;
  [extra: string]: unknown;
}

/** Time (times.json). Os vínculos com pessoas ficam aqui, não na Pessoa. */
export interface Time {
  id: string; // novoId("ti")
  nome: string;
  descricao: string;
  /** Uma das CORES. */
  cor: string;
  responsavelIds: string[];
  /** Inclui os responsáveis. */
  membroIds: string[];
  categoriaIds: string[];
  arquivado?: boolean;
  criadoEm: string;
  atualizadoEm: string;
  [extra: string]: unknown;
}

export interface Colecao<T> {
  rev: number;
  items: T[];
  [extra: string]: unknown;
}

/** O que nasceu de uma nota quando ela foi organizada (para achar depois de onde veio cada coisa). */
export interface FrutoDaNota {
  tipo: "registro" | "tarefa" | "passo";
  tarefaId: string;
  registroId?: string;
  /** Texto curto para mostrar na nota arquivada. Ex.: "Reunião em Onboarding do squad X". */
  rotulo: string;
}

/**
 * Folha do bloco de notas: texto livre, escrito sem escolher tarefa nem campo.
 * Depois o Copilot organiza (prompt + JSON de volta) e a folha é arquivada, nunca apagada.
 */
export interface Nota {
  id: string; // novoId("n")
  titulo: string;
  texto: string;
  /** Preenchido quando a nota foi organizada ou guardada à mão. Arquivada sai da lista do dia. */
  arquivadaEm?: string | null;
  /** O que foi criado a partir dela. */
  gerou?: FrutoDaNota[];
  /** O que a IA não conseguiu encaixar e o usuário não guardou em nenhuma tarefa. */
  sobras?: string;
  /** Tarefas para as quais esta folha serve (3.14): ela aparece em "Links e documentos" de cada uma. */
  tarefaIds?: string[];
  criadaEm: string;
  atualizadaEm: string;
  [extra: string]: unknown;
}

/**
 * Modelo de tarefa: o esqueleto de uma demanda que se repete (ex.: levar uma ferramenta para mais um squad).
 * Criar uma tarefa a partir dele preenche o formulário e já traz os passos de sempre.
 */
export interface Modelo {
  id: string; // novoId("mo")
  nome: string;
  /** Quando usar este modelo (aparece na lista de modelos). */
  quando: string;
  /** Título sugerido para a tarefa. O usuário completa (ex.: o nome do squad). */
  titulo: string;
  descricao: string;
  categoriaId: string | null;
  prioridade: number;
  tags: string[];
  /** Próximos passos que toda tarefa deste modelo começa tendo. */
  passos: string[];
  /** Itens do checklist com que toda tarefa deste modelo nasce (3.18). Só os textos: na tarefa, todos começam em aberto. */
  checklist?: string[];
  /** Prazo sugerido, em dias a partir da criação (null = sem prazo). */
  prazoEmDias?: number | null;
  /** Quantas tarefas já nasceram dele. */
  usos?: number;
  /** Demanda que se repete (3.8): de quanto em quanto tempo o app lembra de criar uma tarefa dele. */
  repetir?: RepeticaoDoModelo | null;
  criadoEm: string;
  atualizadoEm: string;
  [extra: string]: unknown;
}

/**
 * Prompt guardado na biblioteca de prompts (3.29, prompts.json): o texto que o usuário cola no Copilot no dia a
 * dia, com variáveis {{assim}} que a tela pede antes de copiar. Coleção nova e opcional, sem migração.
 */
export interface PromptGuardado {
  id: string; // novoId("pr")
  titulo: string;
  /** O prompt. As variáveis são {{nome}}; {{hoje}} é preenchida sozinha. */
  texto: string;
  /** Para que serve, quando usar (uma linha, aparece na lista). */
  quando: string;
  tags: string[];
  /** Preso no topo da lista. */
  fixado?: boolean;
  /** Quantas vezes foi copiado. */
  usos?: number;
  /** A última vez que foi copiado (carimbo ISO). */
  usadoEm?: string | null;
  /** O modelo da biblioteca de onde nasceu (só informação, nunca é seguido). */
  modeloId?: string | null;
  /** Como o texto estava antes de cada troca grande (melhorar com o Copilot, restaurar), a mais nova primeiro. */
  anteriores?: VersaoDoPrompt[];
  /**
   * Como cada variável é pedida no formulário (3.30): tipo do campo, rótulo, opções, valor inicial. Ligada ao texto
   * pela chave do nome ({{Tom}} e {{tom}} são a mesma). Variável sem definição tem o tipo adivinhado pelo nome.
   */
  variaveis?: DefinicaoDeVariavel[];
  criadoEm: string;
  atualizadoEm: string;
  [extra: string]: unknown;
}

/**
 * Os tipos de campo de uma variável do prompt (3.30). Lista fechada: valor desconhecido vira "texto".
 * - texto: uma linha; longo: várias linhas (material, contexto); escolha: uma opção da lista; varias: várias opções;
 * - numero; data (vira dd/mm/aa no texto); sim_nao: liga e desliga um trecho;
 * - tarefa e pagina: escolher uma tarefa ou uma página do Nexo, que entra no prompt como texto.
 */
export const TIPOS_DE_VARIAVEL = ["texto", "longo", "escolha", "varias", "numero", "data", "sim_nao", "tarefa", "pagina"] as const;
export type TipoDeVariavel = (typeof TIPOS_DE_VARIAVEL)[number];

export interface DefinicaoDeVariavel {
  /** A chave do nome no texto (sem acento, minúsculas, espaços simples): liga a definição ao {{nome}}. */
  chave: string;
  tipo: TipoDeVariavel;
  /** O nome que aparece no formulário (vazio = o nome escrito no texto). */
  rotulo?: string;
  /** Uma linha de ajuda embaixo do campo. */
  ajuda?: string;
  /**
   * Valor com que o campo começa. Em "varias", as opções separadas por quebra de linha; em "data", AAAA-MM-DD ou
   * "hoje"; em "sim_nao", "sim" ou "nao"; em "tarefa" e "pagina", o id.
   */
  padrao?: string;
  /** As opções de "escolha" e "varias". */
  opcoes?: string[];
  /** "escolha": aceita também uma resposta fora da lista. */
  outro?: boolean;
  /** Avisa antes de copiar com o campo vazio. */
  obrigatoria?: boolean;
  /** "sim_nao": o que entra no texto quando ligado e quando desligado (vazio some com a linha). */
  seSim?: string;
  seNao?: string;
  /** "varias": separadas por vírgula ou uma por linha, como lista. */
  juntar?: "virgula" | "lista";
  /** "tarefa": só o essencial (cabeçalho, passos em aberto, últimos registros) ou a linha do tempo inteira. */
  detalhe?: "resumo" | "completo";
  [extra: string]: unknown;
}

export const MAX_VARIAVEIS_DO_PROMPT = 40;
export const MAX_OPCOES_DA_VARIAVEL = 40;

/** A chave de uma variável: "{{Nome do Squad}}" e "{{nome do  squad}}" são a mesma. */
export const chaveDaVariavel = (nome: string) => semAcento(nome || "").replace(/\s+/g, " ").trim();

/** As definições de variáveis, conferidas (vêm do disco ou de um arquivo importado: entrada não confiável). */
export function normalizarDefinicoes(v: unknown): DefinicaoDeVariavel[] {
  if (!Array.isArray(v)) return [];
  const out: DefinicaoDeVariavel[] = [];
  const vistas = new Set<string>();
  const texto = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : undefined);
  for (const bruto of v) {
    if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) continue;
    const d = bruto as Partial<DefinicaoDeVariavel>;
    const chave = chaveDaVariavel(str(d.chave)).slice(0, 60);
    if (!chave || /[{}\n]/.test(chave) || vistas.has(chave)) continue;
    vistas.add(chave);
    const tipo: TipoDeVariavel = (TIPOS_DE_VARIAVEL as readonly string[]).includes(d.tipo as string) ? (d.tipo as TipoDeVariavel) : "texto";
    const opcoes = arrStr(d.opcoes).map((o) => o.replace(/\s+/g, " ").trim().slice(0, 200)).filter(Boolean);
    const def: DefinicaoDeVariavel = { ...d, chave, tipo };
    const rotulo = texto(d.rotulo, 80)?.replace(/\s+/g, " ").trim();
    const ajuda = texto(d.ajuda, 300)?.replace(/\s+/g, " ").trim();
    const padrao = texto(d.padrao, 5000);
    const seSim = texto(d.seSim, 2000);
    const seNao = texto(d.seNao, 2000);
    for (const k of ["rotulo", "ajuda", "padrao", "opcoes", "outro", "obrigatoria", "seSim", "seNao", "juntar", "detalhe"] as const) delete def[k];
    if (rotulo) def.rotulo = rotulo;
    if (ajuda) def.ajuda = ajuda;
    if (padrao) def.padrao = padrao;
    if (opcoes.length) def.opcoes = [...new Map(opcoes.map((o) => [semAcento(o), o])).values()].slice(0, MAX_OPCOES_DA_VARIAVEL);
    if (d.outro === true) def.outro = true;
    if (d.obrigatoria === true) def.obrigatoria = true;
    if (seSim !== undefined) def.seSim = seSim;
    if (seNao !== undefined) def.seNao = seNao;
    if (d.juntar === "lista") def.juntar = "lista";
    if (d.detalhe === "completo") def.detalhe = "completo";
    out.push(def);
    if (out.length >= MAX_VARIAVEIS_DO_PROMPT) break;
  }
  return out;
}

export interface VersaoDoPrompt {
  texto: string;
  /** Quando foi trocado (carimbo ISO). */
  em: string;
  /** Por que mudou ("Melhorado com o Copilot", "Antes de restaurar"). */
  motivo: string;
}

export const MAX_TEXTO_DO_PROMPT = 50_000;
export const MAX_VERSOES_DO_PROMPT = 10;

// ---------- conversas com o Copilot (3.33, conversas.json) ----------

/**
 * Uma fonte que foi mandada ao Copilot numa pergunta da conversa. Só o que a citação precisa para voltar a apontar
 * para ela ("F3" leva ao registro): o trecho não fica guardado, e a rota é recalculada dos dados de agora.
 */
export interface FonteDaConversa {
  /** "F1", "F2"... Vale para a conversa inteira: a numeração continua de uma pergunta para a outra. */
  rotulo: string;
  /** "registro:<tarefaId>:<registroId>", "tarefa:<id>", "pagina:<id>"... (as chaves de lib/perguntar.ts). */
  chave: string;
  titulo: string;
  contexto: string;
  data: string | null;
}

export interface PassoProposto {
  texto: string;
  responsavel: string;
  prazo: string | null;
}

/** O que o Copilot sugeriu guardar na tarefa junto com a resposta. Nada disso vai para a tarefa sem a prévia. */
export interface ParaATarefa {
  titulo: string;
  resumo: string;
  decisoes: string[];
  passos: PassoProposto[];
  impedimentos: string[];
}

/** Onde uma resposta foi guardada (pode ser em mais de uma tarefa). */
export interface LevadoPara {
  tarefaId: string;
  registroId: string;
  em: string;
}

export type PapelNaConversa = "eu" | "copilot";
export type ConfiancaDaResposta = "alta" | "media" | "baixa";
export const CONFIANCAS: { id: ConfiancaDaResposta; nome: string }[] = [
  { id: "alta", nome: "Confiança alta" },
  { id: "media", nome: "Confiança média" },
  { id: "baixa", nome: "Confiança baixa" },
];

export interface MensagemDaConversa {
  id: string; // novoId("m")
  papel: PapelNaConversa;
  /** eu: a pergunta (texto puro); copilot: a resposta em Markdown, com as citações [F1]. */
  texto: string;
  /** Carimbo ISO. */
  em: string;
  /** eu: as fontes que foram NOVAS no prompt desta pergunta (as de antes continuam valendo). */
  fontes?: FonteDaConversa[];
  /** eu: o prompt mandou a conversa inteira de novo (o Copilot tinha perdido a conversa). */
  recomecou?: boolean;
  /**
   * eu: o prompt copiado, só enquanto a resposta não chega (para copiar de novo em outro PC ou depois do F5).
   * Sai quando a resposta chega: o prompt é conta, não dado.
   */
  prompt?: string;
  /** copilot: a resposta como foi colada. */
  bruta?: string;
  /** copilot: "json" (seguiu o formato pedido) ou "livre" (veio em texto e foi mostrada como veio). */
  formato?: "json" | "livre";
  confianca?: ConfiancaDaResposta | null;
  /** copilot: o que as fontes não responderam, segundo o Copilot. */
  faltou?: string;
  paraATarefa?: ParaATarefa | null;
  /** copilot: perguntas que o Copilot sugeriu fazer em seguida (até 3). */
  seguintes?: string[];
  levadoPara?: LevadoPara[];
  /** copilot: a página de conhecimento em que a resposta virou, se virou. */
  paginaId?: string | null;
  [extra: string]: unknown;
}

export type TamanhoDoContexto = "curto" | "medio" | "longo";
export const TAMANHOS_DO_CONTEXTO: TamanhoDoContexto[] = ["curto", "medio", "longo"];

/**
 * Uma conversa com o Copilot sobre o trabalho (3.33, conversas.json): as perguntas, as respostas que voltaram e o
 * contexto (as tarefas). Coleção nova e opcional, sem migração. A conversa é do usuário; o que vai para a tarefa
 * passa pela prévia de "Levar para a tarefa" e vira um registro comum.
 */
export interface Conversa {
  id: string; // novoId("cv")
  titulo: string;
  /** As tarefas sobre as quais se conversa: elas e o que está ligado a elas vão como fontes. */
  tarefaIds: string[];
  /** Procurar também no resto do Nexo. Sem tarefa, a conversa procura sempre em tudo. */
  noNexo: boolean;
  /** Ao procurar no resto do Nexo, só nesta categoria (null = em tudo). */
  categoriaId: string | null;
  /** Quanto texto das fontes vai em cada pergunta. */
  tamanho: TamanhoDoContexto;
  mensagens: MensagemDaConversa[];
  fixada?: boolean;
  criadaEm: string;
  atualizadaEm: string;
  [extra: string]: unknown;
}

export const MAX_MENSAGENS_DA_CONVERSA = 200;
export const MAX_TAREFAS_DA_CONVERSA = 10;
export const MAX_PERGUNTA_DA_CONVERSA = 4000;
export const MAX_RESPOSTA_DA_CONVERSA = 40_000;
export const MAX_BRUTA_DA_CONVERSA = 60_000;
export const MAX_PROMPT_DA_CONVERSA = 300_000;
/** As citações são F1 a F99 (a forma de lib/perguntar.ts): uma conversa manda no máximo 99 fontes. */
export const MAX_FONTES_DA_CONVERSA = 99;

/**
 * Assunto para levar a uma pessoa na próxima conversa (assuntos.json, 3.8): "falar com Fulano sobre X".
 * O nome fica como texto, como nos registros e passos; a ligação com o cadastro é feita na leitura.
 */
export interface AssuntoParaFalar {
  id: string; // novoId("as")
  /** Com quem falar (nome como o usuário escreveu). */
  pessoa: string;
  texto: string;
  /** Tarefa de onde o assunto nasceu, se houver. */
  tarefaId?: string | null;
  /** Quando foi tratado (carimbo ISO). null = ainda em aberto. */
  resolvidoEm?: string | null;
  /** Onde foi tratado: o registro da reunião em que ele saiu da lista. */
  registroId?: string | null;
  criadoEm: string;
  atualizadoEm: string;
  [extra: string]: unknown;
}

/**
 * De quanto em quanto tempo um modelo vira tarefa. O app só LEMBRA (lembrete com "Criar agora" e "Pular esta vez"):
 * nunca cria tarefa sozinho, para não aparecer tarefa fantasma nas férias. As contas estão em lib/recorrencia.ts.
 */
export interface RepeticaoDoModelo {
  /** "semana": num dia da semana; "mes": num dia do mês; "dias": a cada N dias contados de `desde`. */
  tipo: "semana" | "mes" | "dias";
  /** 0 = domingo ... 6 = sábado (tipo "semana"). */
  diaDaSemana?: number;
  /** 1 a 31 (tipo "mes"). Mês mais curto: o último dia dele. */
  diaDoMes?: number;
  /** 1 a 365 (tipo "dias"). */
  cadaDias?: number;
  /** A partir de quando vale (AAAA-MM-DD). */
  desde: string;
  /** A última ocorrência já atendida, criada ou pulada (AAAA-MM-DD). */
  ultima?: string | null;
}

/**
 * Página de conhecimento: um documento em Markdown que não é tarefa nem reunião (um processo, um "como fazer",
 * os contatos de um assunto). Pode citar tarefas, pessoas e outras páginas com links internos ("nexo:...").
 */
export interface Pagina {
  id: string; // novoId("pg")
  titulo: string;
  texto: string; // Markdown
  categoriaId: string | null;
  tags: string[];
  /** Arquivada sai da lista, mas continua existindo (e os links para ela continuam funcionando). */
  arquivadaEm?: string | null;
  /** Página mãe (3.1): as páginas formam uma árvore. null = raiz. Mãe que não existe mais = raiz. */
  paiId?: string | null;
  /** Posição entre as irmãs (menor primeiro). Empate: ordem alfabética. */
  ordem?: number;
  /** Ícone escolhido, uma das chaves de ICONES_DE_PAGINA (lib/paginas.ts). "" = o padrão do tipo. */
  icone?: string;
  /** Em que pé está o documento (colunas do quadro de páginas). */
  estado?: EstadoPagina;
  /** Presa em "Favoritas" no explorador. É dado, para valer em qualquer PC. */
  fixada?: boolean;
  /** "video": a página gira em torno de um vídeo (player, transcrição, capítulos). Ausente = documento. */
  tipo?: "doc" | "video";
  /** O vídeo da página (3.3). O texto da página são as anotações sobre ele. */
  video?: VideoDaPagina | null;
  /** Tarefas para as quais esta página serve (3.14): ela aparece em "Links e documentos" de cada uma. */
  tarefaIds?: string[];
  criadaEm: string;
  atualizadaEm: string;
  [extra: string]: unknown;
}

/**
 * O vídeo (ou áudio) de uma página de vídeo. De onde ele vem, em ordem de preferência:
 * `arquivo` (copiado para a pasta de dados), `caminho` (um arquivo deste computador, não copiado: só toca aqui)
 * ou `url` (link de fora: o app não toca, só abre em outra aba).
 */
export interface VideoDaPagina {
  /** Caminho relativo dentro de arquivos/ ("2026/abc-gravacao.mp4"). */
  arquivo?: string;
  nomeArquivo?: string;
  tamanho?: number;
  /** Caminho completo de um arquivo neste computador. Não é copiado nem vai para o backup. */
  caminho?: string;
  /** Link de fora (http ou https). */
  url?: string;
  /** Duração em segundos, anotada quando o vídeo abre. */
  duracao?: number;
  /** Transcrição: arquivo dentro de arquivos/ (VTT, SRT ou texto com tempos). */
  transcricao?: string;
  nomeTranscricao?: string;
  /** Capa: imagem dentro de arquivos/ (um quadro do vídeo). */
  capa?: string;
  /** Capítulos marcados pelo usuário, em ordem de tempo. */
  capitulos?: { t: number; titulo: string }[];
  [extra: string]: unknown;
}

const ANEXO_VALIDO = /^\d{4}\/[^/\\?#]{1,200}$/;
const anexo = (x: unknown) => (typeof x === "string" && ANEXO_VALIDO.test(x) && !x.includes("..") ? x : undefined);

export function normalizarVideo(v: unknown): VideoDaPagina | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const x = v as Partial<VideoDaPagina>;
  const duracao = Number(x.duracao);
  const url = typeof x.url === "string" && /^https?:\/\/[^\s]{1,2000}$/i.test(x.url.trim()) ? x.url.trim() : undefined;
  const caminho = typeof x.caminho === "string" && x.caminho.trim() && x.caminho.length <= 1000 && !/[\u0000-\u001f]/.test(x.caminho) ? x.caminho.trim() : undefined;
  const capitulos = (Array.isArray(x.capitulos) ? x.capitulos : [])
    .filter((c): c is { t: number; titulo: string } => !!c && typeof c === "object" && Number.isFinite(Number((c as { t?: unknown }).t)) && Number((c as { t: unknown }).t) >= 0)
    .slice(0, 200)
    .map((c) => ({ t: Math.round(Number(c.t)), titulo: str(c.titulo).slice(0, 200) }))
    .sort((a, b) => a.t - b.t);
  return {
    ...x,
    arquivo: anexo(x.arquivo),
    nomeArquivo: typeof x.nomeArquivo === "string" ? x.nomeArquivo.slice(0, 300) : undefined,
    tamanho: Number.isFinite(Number(x.tamanho)) && Number(x.tamanho) > 0 ? Number(x.tamanho) : undefined,
    caminho,
    url,
    duracao: Number.isFinite(duracao) && duracao > 0 ? Math.round(duracao) : undefined,
    transcricao: anexo(x.transcricao),
    nomeTranscricao: typeof x.nomeTranscricao === "string" ? x.nomeTranscricao.slice(0, 300) : undefined,
    capa: anexo(x.capa),
    capitulos,
  };
}

export type EstadoPagina = "rascunho" | "revisao" | "publicada";
export const ESTADOS_PAGINA: { id: EstadoPagina; nome: string }[] = [
  { id: "rascunho", nome: "Rascunho" },
  { id: "revisao", nome: "Em revisão" },
  { id: "publicada", nome: "Pronta" },
];

// ---------- jornada: a rotina do dia em blocos de horário e o ponto ----------

/** "tarefa": um bloco para uma tarefa do app. "atividade": trabalho que não é tarefa (chamados, e-mails). "pausa": almoço, jantar, intervalo. */
export type TipoDeBloco = "tarefa" | "atividade" | "pausa";
export const TIPOS_DE_BLOCO: TipoDeBloco[] = ["tarefa", "atividade", "pausa"];

/** Um bloco de horário do plano do dia. Sempre dentro do mesmo dia: o fim vem depois do início. */
export interface BlocoDaJornada {
  id: string;
  /** "HH:MM" */
  inicio: string;
  /** "HH:MM", depois do início */
  fim: string;
  titulo: string;
  tipo: TipoDeBloco;
  tarefaId?: string | null;
  nota?: string;
  /** O usuário marcou que cumpriu o bloco. */
  feito?: boolean;
  /**
   * O registro da tarefa em que este bloco cumprido virou (3.46). Só existe em bloco de tarefa. O bloco só
   * conta como registrado enquanto a tarefa tiver esse registro (`blocoRegistrado()` de lib/acoes.ts).
   */
  registroId?: string;
  /**
   * O usuário disse que não deu para fazer (4.2). O bloco continua no plano do dia, para o fechamento mostrar o
   * planejado e o feito; `para` é a cópia que entrou em outro horário. Só existe quando foi dito, e bloco feito não tem.
   */
  naoDeu?: { em: string; para?: { data: string; blocoId: string } | null };
  /**
   * O bloco é uma reunião (3.21): quem participa e a tarefa a que ela serve. É um campo opcional, e não um
   * tipo novo de bloco, de propósito: uma versão antiga trocaria um tipo que não conhece por "atividade" na
   * primeira gravação da rotina, em todos os dias de uma vez. Um campo a mais ela preserva (faz spread).
   * Só existe quando o bloco é reunião.
   */
  reuniao?: ReuniaoDoBloco;
}

export interface ReuniaoDoBloco {
  participantes: string[];
  /** A tarefa a que a reunião serve (num bloco do tipo "tarefa", a tarefa do próprio bloco vale). */
  tarefaId?: string | null;
}

export const MAX_PARTICIPANTES_DO_BLOCO = 20;

export interface PausaDoPonto {
  inicio: string;
  /** null = a pausa ainda não acabou */
  fim: string | null;
}

/** O ponto do dia: a que horas entrou, as pausas e a que horas saiu. */
export interface PontoDoDia {
  entrada: string | null;
  saida: string | null;
  pausas: PausaDoPonto[];
}

/** Um dia da jornada. O id é a própria data (AAAA-MM-DD). */
export interface DiaDaJornada {
  id: string;
  tipo: "dia";
  data: string;
  /** false: o plano ainda é o dia padrão daquele dia da semana. true: "blocos" é o plano deste dia (mesmo vazio). */
  planejado: boolean;
  blocos: BlocoDaJornada[];
  ponto: PontoDoDia;
  /** Folga, feriado, férias: nada é esperado; o que for trabalhado conta como extra. */
  folga: boolean;
  /** Jornada esperada neste dia, em minutos, fixada quando a entrada é registrada (a configuração pode mudar depois). */
  jornadaMin: number | null;
  /** Pausa planejada neste dia, em minutos, fixada junto com a jornada. */
  pausaMin: number | null;
  /**
   * A pausa do dia foi informada pela duração, sem os horários (4.1): `pausaMin` é o que aconteceu, e é tirada
   * sempre, sem depender da regra das 6 horas. Pausa com horário registrado vale mais.
   */
  pausaInformada?: boolean;
  obs: string;
  /** Quando o dia foi começado (planejado), com ou sem o Copilot (3.38). Carimbo; ausente = não foi. Ver lib/habito.ts. */
  planejouEm?: string;
  /** Quando o dia foi fechado, com ou sem o Copilot (3.38). Carimbo; ausente = não foi. */
  fechouEm?: string;
  criadoEm: string;
  atualizadoEm: string;
}

export const ID_CONFIG_JORNADA = "config";

/** A configuração da jornada e o dia padrão de cada dia da semana. Mora na mesma coleção, com o id "config". */
export interface ConfigDaJornada {
  id: typeof ID_CONFIG_JORNADA;
  tipo: "config";
  /** Minutos de trabalho por dia (padrão 480 = 8h). */
  jornadaMin: number;
  /** Minutos de pausa por dia (padrão 60 = 1h de almoço). */
  pausaMin: number;
  /** Dias da semana em que há expediente: 0 = domingo ... 6 = sábado. */
  diasDeTrabalho: number[];
  /** Se a pausa não for registrada num dia de mais de 6h, desconta a pausa planejada. */
  descontarPausa: boolean;
  /** Saldo de banco de horas que já existia antes de começar a usar o app, em minutos. */
  saldoInicialMin: number;
  /** Os feriados nacionais contam como dia sem expediente (4.1). Sem valor: sim. */
  feriados?: boolean;
  /** A partir de que dia o app cobra os dias sem lançar (4.1). Sem valor: desde o primeiro dia com entrada. */
  lancarDesde?: string | null;
  /** O dia padrão de cada dia da semana ("0" a "6"). */
  padrao: Record<string, BlocoDaJornada[]>;
  atualizadoEm: string;
}

export type ItemDaJornada = DiaDaJornada | ConfigDaJornada;

export interface Dados {
  tarefas: Tarefa[];
  categorias: Colecao<Categoria>;
  links: Colecao<LinkDoc>;
  pessoas: Colecao<Pessoa>;
  times: Colecao<Time>;
  notas: Colecao<Nota>;
  /** Ausente em dados lidos por código antigo: trate como vazio. */
  modelos: Colecao<Modelo>;
  /** Páginas de conhecimento. Ausente em dados lidos por código antigo: trate como vazio. */
  paginas: Colecao<Pagina>;
  /** Rotina do dia e ponto. Ausente em dados lidos por código antigo: trate como vazio. */
  jornada: Colecao<ItemDaJornada>;
  /** Assuntos para falar com alguém (3.8). Ausente em dados lidos por código antigo: trate como vazio. */
  assuntos?: Colecao<AssuntoParaFalar>;
  /** Biblioteca de prompts (3.29). Ausente em dados lidos por código antigo: trate como vazio. */
  prompts?: Colecao<PromptGuardado>;
  /** Conversas com o Copilot (3.33). Ausente em dados lidos por código antigo: trate como vazio. */
  conversas?: Colecao<Conversa>;
  /** O que o Assistente guarda (3.44): o plano de hoje, o fechamento e a revisão da semana. Ausente em dados antigos: trate como vazio. */
  assistente?: Colecao<ItemDoAssistente>;
  /** A caixa do agente (3.45): o que um agente de IA perguntou ao dono e o que ele propôs. Ausente em dados antigos: trate como vazio. */
  caixa?: Colecao<ItemDaCaixa>;
  avisos: string[];
  /** Marca da pasta tirada antes desta leitura (3.27): ao voltar o foco, a interface relê só se ela mudou. */
  marca?: string;
}

export interface EstadoApp {
  configurado: boolean;
  dataDir: string | null;
  sugestao: string;
  origem: "env" | "config" | null;
  schemaApp: number;
  schemaDados: number | null;
  somenteLeitura: boolean;
  erro: string | null;
  /**
   * O app está mostrando os dados de exemplo (3.22), numa pasta separada da pasta de dados de verdade.
   * Ausente em resposta de versão antiga: trate como false.
   */
  exemplo?: boolean;
  /** No exemplo: a pasta de dados de verdade, para a faixa dizer para onde "Usar meus dados" volta. */
  pastaReal?: string | null;
}

export const CORES = [
  "#e5484d", "#f76b15", "#ffb224", "#46a758", "#12a594",
  "#0090ff", "#3e63dd", "#8e4ec6", "#d6409f", "#8d8d86",
];

// ---------- helpers ----------

export function agoraISO() {
  return new Date().toISOString();
}

export function hojeISO() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function idGerado(prefixo: string) {
  const t = Date.now().toString(36);
  const r = Math.random().toString(36).slice(2, 8);
  return `${prefixo}${t}${r}`;
}

// Ids combinados (3.45): no modo em que o agente só propõe, a ferramenta roda uma vez "a seco" (para a prévia) e de
// novo quando o dono aprova. Para a segunda rodada dar os MESMOS ids da primeira (uma proposta pode citar a tarefa
// que outra proposta cria), quem roda guarda os ids gerados e os devolve aqui. Vale só dentro de comIdsCombinados,
// que é síncrono. Fica em globalThis porque o Next pode carregar este módulo mais de uma vez.
const FONTE_DE_IDS = ((globalThis as { __nexoIdsCombinados?: { fila: string[]; usados: string[] | null } }).__nexoIdsCombinados ??= { fila: [], usados: null });

export function novoId(prefixo = "") {
  const f = FONTE_DE_IDS;
  if (!f.usados) return idGerado(prefixo);
  const combinado = f.fila.shift();
  // id combinado de outro tipo: o caminho mudou desde a primeira rodada, e dali em diante os ids são novos
  const serve = typeof combinado === "string" && ID_VALIDO.test(combinado) && combinado.startsWith(prefixo) && !f.usados.includes(combinado);
  if (!serve) f.fila = [];
  const id = serve ? (combinado as string) : idGerado(prefixo);
  f.usados.push(id);
  return id;
}

/**
 * Roda `fn` (síncrona) com os ids combinados: cada novoId() lá dentro usa o próximo de `ids` enquanto o prefixo
 * bater, e gera um novo quando a lista acaba. Devolve o valor e os ids que foram usados, na ordem.
 */
export function comIdsCombinados<T>(ids: readonly string[], fn: () => T): { valor: T; ids: string[] } {
  const antes = { fila: FONTE_DE_IDS.fila, usados: FONTE_DE_IDS.usados };
  FONTE_DE_IDS.fila = [...ids];
  FONTE_DE_IDS.usados = [];
  try {
    const valor = fn();
    return { valor, ids: FONTE_DE_IDS.usados };
  } finally {
    FONTE_DE_IDS.fila = antes.fila;
    FONTE_DE_IDS.usados = antes.usados;
  }
}

const str = (v: unknown, padrao = "") => (typeof v === "string" ? v : padrao);
const arrStr = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);

export function normalizarPasso(p: Partial<Passo>): Passo {
  return {
    ...p,
    id: str(p.id) || novoId("p"),
    texto: str(p.texto),
    feito: Boolean(p.feito),
    feitoEm: p.feitoEm ?? null,
    responsavel: str(p.responsavel),
    prazo: p.prazo ?? null,
    ...(p.cobradoEm === undefined ? {} : { cobradoEm: dataReal(p.cobradoEm) ? p.cobradoEm : null }),
    ...(p.tamanhoMin === undefined ? {} : { tamanhoMin: normalizarTamanho(p.tamanhoMin) }),
  };
}

export function normalizarPassoJuntado(p: Partial<PassoJuntado>): PassoJuntado {
  const com = p.juntadoCom;
  return {
    ...normalizarPasso(p),
    feito: false,
    feitoEm: null,
    juntadoEm: str(p.juntadoEm) || agoraISO(),
    juntadoCom: com && typeof com === "object" && str(com.registroId) && str(com.passoId) ? { registroId: str(com.registroId), passoId: str(com.passoId) } : null,
  };
}

export function normalizarPassoDescartado(p: Partial<PassoDescartado>): PassoDescartado {
  const { movidoPara: bruto, ...resto } = p;
  const m = bruto && typeof bruto === "object" && !Array.isArray(bruto) ? (bruto as unknown as Record<string, unknown>) : null;
  const id = (v: unknown) => (typeof v === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(v) ? v : "");
  // o destino de um passo movido só vale inteiro e com ids no formato do app
  const movidoPara = m && id(m.tarefaId) && id(m.registroId) && id(m.passoId) ? { tarefaId: id(m.tarefaId), registroId: id(m.registroId), passoId: id(m.passoId) } : null;
  return { ...normalizarPasso(resto), feito: false, feitoEm: null, descartadoEm: str(p.descartadoEm) || agoraISO(), ...(movidoPara ? { movidoPara } : {}) };
}

/** O nome com que um agente de IA se apresenta (3.43): uma linha, até 40 caracteres, sem nada que vire marcação. */
export function nomeDoAgente(v: unknown): string {
  return (typeof v === "string" ? v : "").replace(/[^\p{L}\p{N} ._-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 40);
}

export function normalizarRegistro(r: Partial<Registro>): Registro {
  const tipo = TIPOS_REGISTRO.some((t) => t.id === r.tipo) ? (r.tipo as TipoRegistro) : "nota";
  const juntados = Array.isArray(r.passosJuntados) ? r.passosJuntados.filter((p) => p && typeof p === "object").map(normalizarPassoJuntado) : [];
  const descartados = Array.isArray(r.passosDescartados) ? r.passosDescartados.filter((p) => p && typeof p === "object").map(normalizarPassoDescartado) : [];
  const registro: Registro = {
    ...r,
    id: str(r.id) || novoId("r"),
    tipo,
    data: str(r.data) || hojeISO(),
    hora: str(r.hora),
    titulo: str(r.titulo),
    participantes: arrStr(r.participantes),
    anotacoes: str(r.anotacoes),
    resumoIA: str(r.resumoIA),
    decisoes: str(r.decisoes),
    proximosPassos: Array.isArray(r.proximosPassos) ? r.proximosPassos.map(normalizarPasso) : [],
    impedimentos: str(r.impedimentos),
    respostaIABruta: str(r.respostaIABruta),
    notaId: str(r.notaId),
    referencia: Boolean(r.referencia),
    duracaoMin: Number.isFinite(Number(r.duracaoMin)) ? Math.min(24 * 60, Math.max(0, Math.round(Number(r.duracaoMin)))) : 0,
    criadoEm: str(r.criadoEm) || agoraISO(),
    atualizadoEm: str(r.atualizadoEm) || agoraISO(),
  };
  // campo opcional: só vai para o arquivo quando tem algo (registro sem junção fica igual ao de antes)
  if (juntados.length) registro.passosJuntados = juntados;
  else delete registro.passosJuntados;
  if (descartados.length) registro.passosDescartados = descartados;
  else delete registro.passosDescartados;
  // a conversa de onde veio (3.33): o mesmo cuidado, e só um id que serve (ele vira parte de um endereço)
  if (typeof r.conversaId === "string" && ID_VALIDO.test(r.conversaId)) registro.conversaId = r.conversaId;
  else delete registro.conversaId;
  // quem escreveu foi um agente (3.43): só o nome, curto, e só quando há
  const agente = nomeDoAgente(r.viaAgente);
  if (agente) registro.viaAgente = agente;
  else delete registro.viaAgente;
  return registro;
}

export function normalizarTarefa(t: Partial<Tarefa>): Tarefa {
  const status = STATUS.some((s) => s.id === t.status) ? (t.status as Status) : "a_fazer";
  const prio = Number(t.prioridade);
  // conferidaEm (3.36) só fica se for um dia de verdade; valor torto sai, e tarefa nunca conferida não ganha o campo
  const { conferidaEm, ...resto } = t;
  return {
    ...resto,
    id: str(t.id) || novoId("t"),
    rev: Number(t.rev) || 0,
    titulo: str(t.titulo, "Sem título"),
    descricao: str(t.descricao),
    categoriaId: typeof t.categoriaId === "string" && t.categoriaId ? t.categoriaId : null,
    status,
    prioridade: Number.isFinite(prio) ? Math.min(10, Math.max(1, Math.round(prio))) : 5,
    prazo: typeof t.prazo === "string" && t.prazo ? t.prazo : null,
    tags: arrStr(t.tags),
    registros: Array.isArray(t.registros) ? t.registros.map(normalizarRegistro) : [],
    panoramaIA: normalizarPanoramaDaTarefa(t.panoramaIA),
    ...(t.panoramasAnteriores !== undefined ? { panoramasAnteriores: normalizarPanoramasAnteriores(t.panoramasAnteriores) } : {}),
    criadaEm: str(t.criadaEm) || agoraISO(),
    atualizadaEm: str(t.atualizadaEm) || agoraISO(),
    concluidaEm: t.concluidaEm ?? null,
    lembrarEm: typeof t.lembrarEm === "string" && t.lembrarEm ? t.lembrarEm : null,
    focoEm: typeof t.focoEm === "string" && t.focoEm ? t.focoEm : null,
    ...(t.tempoDoFoco === undefined ? {} : { tempoDoFoco: normalizarTempoDoFoco(t.tempoDoFoco) }),
    ...(t.focoConcluidoEm === undefined ? {} : { focoConcluidoEm: dataReal(t.focoConcluidoEm) ? t.focoConcluidoEm : null }),
    ...(dataReal(conferidaEm) ? { conferidaEm } : {}),
    fixada: t.fixada === true,
    ...comEsperasNormalizadas(t),
    dependeDe: normalizarDependencias(t.dependeDe, typeof t.id === "string" ? t.id : undefined),
    checklist: normalizarChecklist(t.checklist),
  };
}

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

// ---------- panorama (3.26): o que vem do disco, de um export ou da resposta do Copilot passa por aqui ----------

export const MAX_PANORAMAS_ANTERIORES = 10;
const MAX_TEXTO_PANORAMA = 40_000;
const ID_DE_REGISTRO = /^[a-zA-Z0-9_-]{1,80}$/;

/** Data de calendário de verdade: AAAA-MM-DD, DD/MM/AAAA ou DD/MM/AA. Qualquer outra coisa vira null. */
export function dataDoPanorama(v: unknown): string | null {
  const s = str(v).trim();
  let a = "", m = "", d = "";
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s);
  if (iso) [, a, m, d] = iso;
  else if (br) { [, d, m, a] = br; if (a.length === 2) a = `20${a}`; }
  else return null;
  const out = `${a}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const x = new Date(`${out}T12:00:00`);
  return !Number.isNaN(x.getTime()) && x.getMonth() + 1 === Number(m) && x.getDate() === Number(d) ? out : null;
}

/** Texto de uma linha só (item de lista, nome), sem caracteres de controle, com teto. */
const linhaDoPanorama = (v: unknown, max = 500) =>
  (typeof v === "string" ? v : typeof v === "number" ? String(v) : "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
/** Texto que pode ter parágrafos (situação, mensagem). */
const blocoDoPanorama = (v: unknown, max = 4000) =>
  (Array.isArray(v) ? v.map((x) => linhaDoPanorama(x, 1000)).filter(Boolean).join("\n") : str(v))
    .replace(/\r/g, "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
/** "Nenhum", "-", "n/a": o jeito de a IA dizer que não tem. */
export const vazioDoPanorama = (s: string) => !s || /^(nenhum|nenhuma|nada|n\/a|-+|—|não há|nao ha|sem (informação|informacao|dados))\.?$/i.test(s.trim());

const SAUDE_POR_TEXTO: Record<string, SaudeDoPanorama> = {
  em_dia: "em_dia", emdia: "em_dia", em_dias: "em_dia", ok: "em_dia", verde: "em_dia", no_prazo: "em_dia", bem: "em_dia",
  atencao: "atencao", pede_atencao: "atencao", amarelo: "atencao", alerta: "atencao", cuidado: "atencao",
  risco: "risco", em_risco: "risco", vermelho: "risco", critico: "risco", critica: "risco", atrasada: "risco", bloqueada: "risco",
};
/** A saúde escrita do jeito que a IA escrever ("Em risco", "atenção", "em_dia"). */
export function saudeDoTexto(v: unknown): SaudeDoPanorama | null {
  const k = semAcento(linhaDoPanorama(v, 40)).replace(/[^a-z]+/g, "_").replace(/^_+|_+$/g, "");
  // hasOwn: "constructor" e afins não podem escapar pela cadeia de protótipos
  return Object.hasOwn(SAUDE_POR_TEXTO, k) ? SAUDE_POR_TEXTO[k] : null;
}
const GRAVIDADE_POR_TEXTO: Record<string, GravidadeDoRisco> = {
  alta: "alta", alto: "alta", grave: "alta", critica: "alta", critico: "alta",
  media: "media", medio: "media", moderada: "media", moderado: "media",
  baixa: "baixa", baixo: "baixa", leve: "baixa",
};
export function gravidadeDoTexto(v: unknown): GravidadeDoRisco | null {
  const k = semAcento(linhaDoPanorama(v, 20)).replace(/[^a-z]+/g, "");
  return Object.hasOwn(GRAVIDADE_POR_TEXTO, k) ? GRAVIDADE_POR_TEXTO[k] : null;
}

const LIMITES_DO_PANORAMA = { marcos: 30, pendencias: 30, riscos: 20, proximos: 20, perguntas: 15, mudancas: 15 } as const;

/** Uma lista de itens: aceita texto solto ou objeto, tira o vazio e o repetido, com teto. */
function itensDoPanorama<T extends { texto: string }>(v: unknown, max: number, ler: (o: Record<string, unknown>, texto: string) => T): T[] {
  if (!Array.isArray(v)) return [];
  const vistos = new Set<string>();
  const out: T[] = [];
  for (const bruto of v) {
    if (out.length >= max) break;
    const o: Record<string, unknown> = typeof bruto === "string" ? { texto: bruto } : bruto && typeof bruto === "object" && !Array.isArray(bruto) ? (bruto as Record<string, unknown>) : {};
    const texto = linhaDoPanorama(o.texto ?? o.descricao ?? o.acao ?? o.item);
    if (vazioDoPanorama(texto)) continue;
    const chave = semAcento(texto).replace(/[^a-z0-9]+/g, " ").trim();
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    out.push(ler(o, texto));
  }
  return out;
}

const TIPO_DE_FALTA_POR_TEXTO: Record<string, TipoDeFalta> = {
  passo: "passo", passo_em_aberto: "passo", passo_aberto: "passo",
  retorno: "retorno", aguardando: "retorno", espera: "retorno", esperando: "retorno", resposta: "retorno",
  dependencia: "dependencia", depende: "dependencia", chamado: "dependencia", bloqueio: "dependencia",
  outro: "outro", outros: "outro", novo: "outro", falta: "outro",
};
/** O tipo do item de "O que falta", escrito do jeito que a IA escrever. Desconhecido fica sem tipo. */
export function tipoDeFaltaDoTexto(v: unknown): TipoDeFalta | undefined {
  const k = semAcento(linhaDoPanorama(v, 40)).replace(/[^a-z]+/g, "_").replace(/^_+|_+$/g, "");
  return Object.hasOwn(TIPO_DE_FALTA_POR_TEXTO, k) ? TIPO_DE_FALTA_POR_TEXTO[k] : undefined;
}

/** A ligação com um passo da tarefa, quando já está guardada: os dois ids com forma de id. */
function refDePassoGuardada(v: unknown): RefDePasso | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const { registroId, passoId } = v as Record<string, unknown>;
  return typeof registroId === "string" && typeof passoId === "string" && ID_DE_REGISTRO.test(registroId) && ID_DE_REGISTRO.test(passoId)
    ? { registroId, passoId }
    : undefined;
}

/** O código de um passo na resposta: "P3", "[P3]", "p 3". Qualquer outra coisa não é código. */
export function apelidoDePasso(v: unknown): string | undefined {
  if (typeof v !== "string" && typeof v !== "number") return undefined;
  const m = /^\s*\[?\s*p?\s*(\d{1,3})\s*\]?\s*$/i.exec(String(v));
  return m && Number(m[1]) > 0 ? `P${Number(m[1])}` : undefined;
}

/** O que liga um item do panorama a um passo: a ligação guardada, ou o código que veio na resposta. */
function ligacaoComPasso(o: Record<string, unknown>): { passo?: RefDePasso; apelido?: string } {
  const passo = refDePassoGuardada(o.passo);
  if (passo) return { passo };
  const apelido = apelidoDePasso(o.passo ?? o.apelido ?? o.codigo ?? o.passo_existente);
  return apelido ? { apelido } : {};
}

const responsavelDe = (o: Record<string, unknown>) => {
  const r = linhaDoPanorama(o.responsavel ?? o.quem ?? o.dono, 120);
  return vazioDoPanorama(r) || /^(ninguem|ninguém|nao definido|não definido|indefinido|a definir)$/i.test(r) ? "" : r;
};

/** As partes do panorama conferidas uma a uma. Sem nada que se aproveite, devolve null. */
export function normalizarEstruturaDoPanorama(e: unknown): PanoramaEstruturado | null {
  if (!e || typeof e !== "object" || Array.isArray(e)) return null;
  const x = e as Record<string, unknown>;
  const L = LIMITES_DO_PANORAMA;
  const texto = (v: unknown, max?: number) => { const b = blocoDoPanorama(v, max); return vazioDoPanorama(b) ? "" : b; };
  const out: PanoramaEstruturado = {
    saude: saudeDoTexto(x.saude),
    motivo: texto(x.motivo ?? x.saude_motivo ?? x.saudeMotivo, 600).replace(/\n+/g, " "),
    situacao: texto(x.situacao ?? x.situacao_atual ?? x.resumo),
    marcos: itensDoPanorama(x.marcos ?? x.linha_do_tempo, L.marcos, (o, t) => ({ data: dataDoPanorama(o.data), texto: t })),
    pendencias: itensDoPanorama(x.pendencias ?? x.o_que_falta, L.pendencias, (o, t) => {
      const liga = ligacaoComPasso(o);
      const tipo = liga.passo || liga.apelido ? "passo" : tipoDeFaltaDoTexto(o.tipo);
      // "tipo": "passo" sem dizer qual passo não liga nada: fica sem tipo, e a tela procura pelo texto
      return { texto: t, responsavel: responsavelDe(o), prazo: dataDoPanorama(o.prazo), ...(tipo && (tipo !== "passo" || liga.passo || liga.apelido) ? { tipo } : {}), ...liga };
    }),
    riscos: itensDoPanorama(x.riscos ?? x.riscos_e_impedimentos, L.riscos, (o, t) => ({ texto: t, gravidade: gravidadeDoTexto(o.gravidade ?? o.nivel) })),
    proximos: itensDoPanorama(x.proximos ?? x.proximos_passos ?? x.proximosPassos ?? x.sugestoes, L.proximos, (o, t) => ({ texto: t, responsavel: responsavelDe(o), ...ligacaoComPasso(o) })),
    perguntas: itensDoPanorama(x.perguntas, L.perguntas, (_o, t) => ({ texto: t })).map((i) => i.texto),
    mudancas: itensDoPanorama(x.mudancas ?? x.o_que_mudou, L.mudancas, (_o, t) => ({ texto: t })).map((i) => i.texto),
    mensagem: texto(x.mensagem ?? x.mensagem_de_status ?? x.status),
  };
  // a conferência dos códigos: só letras e números, curta (vem da resposta)
  if (typeof x.ref === "string" && /^[a-z0-9]{1,16}$/i.test(x.ref.trim())) out.ref = x.ref.trim().toLowerCase();
  const temAlgo = out.saude || out.situacao || out.mensagem || out.marcos.length || out.pendencias.length || out.riscos.length || out.proximos.length || out.perguntas.length;
  return temAlgo ? out : null;
}

/** O panorama guardado na tarefa: texto e data conferidos, partes pelo normalizador, teto em tudo. */
export function normalizarPanoramaDaTarefa(p: unknown): PanoramaDaTarefa | null {
  if (!p || typeof p !== "object" || Array.isArray(p)) return null;
  const x = p as Partial<PanoramaDaTarefa> & Record<string, unknown>;
  const estrutura = normalizarEstruturaDoPanorama(x.estrutura);
  const texto = str(x.texto).slice(0, MAX_TEXTO_PANORAMA);
  if (!texto.trim() && !estrutura) return null;
  const registros = Number(x.registros);
  return {
    ...x,
    texto,
    geradoEm: str(x.geradoEm),
    estrutura,
    ...(typeof x.bruto === "string" ? { bruto: x.bruto.slice(0, MAX_TEXTO_PANORAMA) } : {}),
    ...(Number.isFinite(registros) && registros >= 0 ? { registros: Math.floor(registros) } : {}),
    registroId: typeof x.registroId === "string" && ID_DE_REGISTRO.test(x.registroId) ? x.registroId : null,
  };
}

export function normalizarPanoramasAnteriores(v: unknown): PanoramaDaTarefa[] {
  if (!Array.isArray(v)) return [];
  return v.map(normalizarPanoramaDaTarefa).filter((p): p is PanoramaDaTarefa => !!p).slice(0, MAX_PANORAMAS_ANTERIORES);
}

export const MAX_ESPERAS = 20;

/** As duas esperas dizem o mesmo (o id só conta quando as duas têm um). */
export function mesmaEspera(a: Espera | null, b: Espera | null): boolean {
  if (!a || !b) return !a && !b;
  return a.quem === b.quem && a.oQue === b.oQue && a.desde === b.desde && (a.cobradoEm ?? null) === (b.cobradoEm ?? null) && (!a.id || !b.id || a.id === b.id);
}

/** Id fixo para a espera gravada sem id (antes da 3.32): o mesmo texto dá o mesmo id em toda leitura. */
function idDaEspera(e: Espera, i: number): string {
  let h = 2166136261;
  for (const c of `${i}|${e.quem}|${e.oQue}|${e.desde}`) {
    h ^= c.codePointAt(0) ?? 0;
    h = Math.imul(h, 16777619);
  }
  return `es${(h >>> 0).toString(36)}`;
}

/**
 * A lista de esperas da tarefa (3.32), conciliada com `esperando`, que uma versão antiga do app lê e grava:
 * - sem `esperas` (dado de antes da 3.32): a lista é o `esperando`;
 * - com os dois e a primeira diferente do `esperando`: uma versão antiga mexeu nela, e o que ela fez vale
 *   (trocou ou cobrou a primeira, ou tirou: ela grava null ao limpar ou ao sair de "aguardando"). As outras ficam.
 * Sem "quem" e sem "o quê" não entra; id que falta, é torto ou repete ganha outro; no máximo `MAX_ESPERAS`.
 */
export function normalizarEsperas(t: { esperas?: unknown; esperando?: unknown }): Espera[] {
  const primeira = t.esperando === undefined ? undefined : normalizarEspera(t.esperando);
  let lista: Espera[] = Array.isArray(t.esperas) ? t.esperas.map(normalizarEspera).filter((e): e is Espera => !!e) : primeira ? [primeira] : [];
  if (Array.isArray(t.esperas) && primeira !== undefined && !mesmaEspera(primeira, lista[0] ?? null))
    lista = primeira ? [{ ...primeira, id: primeira.id ?? lista[0]?.id }, ...lista.slice(1)] : lista.slice(1);
  const vistos = new Set<string>();
  return lista.slice(0, MAX_ESPERAS).map((e, i) => {
    let id = typeof e.id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(e.id) ? e.id : idDaEspera(e, i);
    for (let n = 2; vistos.has(id); n++) id = `${idDaEspera(e, i)}-${n}`;
    vistos.add(id);
    return { ...e, id };
  });
}

/** `esperas` e `esperando` sempre juntos: o segundo é a primeira do primeiro. */
function comEsperasNormalizadas(t: Partial<Tarefa>): { esperas: Espera[]; esperando: Espera | null } {
  const esperas = normalizarEsperas(t);
  return { esperas, esperando: esperas[0] ?? null };
}

/** Espera sem "quem" e sem "o quê" não diz nada: vira null. */
export function normalizarEspera(e: unknown): Espera | null {
  if (!e || typeof e !== "object") return null;
  const x = e as Partial<Espera>;
  const quem = str(x.quem).trim().slice(0, 120);
  const oQue = str(x.oQue).trim().slice(0, 300);
  if (!quem && !oQue) return null;
  return {
    ...x,
    quem,
    oQue,
    desde: DATA_ISO.test(str(x.desde)) ? str(x.desde) : hojeISO(),
    cobradoEm: DATA_ISO.test(str(x.cobradoEm)) ? str(x.cobradoEm) : null,
  };
}

export function normalizarPagina(p: Partial<Pagina>): Pagina {
  return {
    ...p,
    id: str(p.id) || novoId("pg"),
    titulo: str(p.titulo),
    texto: str(p.texto),
    categoriaId: typeof p.categoriaId === "string" && p.categoriaId ? p.categoriaId : null,
    tags: arrStr(p.tags),
    arquivadaEm: typeof p.arquivadaEm === "string" && p.arquivadaEm ? p.arquivadaEm : null,
    paiId: typeof p.paiId === "string" && ID_VALIDO.test(p.paiId) && p.paiId !== p.id ? p.paiId : null,
    ordem: Number.isFinite(Number(p.ordem)) ? Number(p.ordem) : 0,
    icone: typeof p.icone === "string" && /^[a-z0-9-]{1,30}$/.test(p.icone) ? p.icone : "",
    estado: ESTADOS_PAGINA.some((e) => e.id === p.estado) ? (p.estado as EstadoPagina) : "rascunho",
    fixada: p.fixada === true,
    tipo: p.tipo === "video" ? "video" : "doc",
    video: p.tipo === "video" ? normalizarVideo(p.video) ?? {} : p.video ? normalizarVideo(p.video) : null,
    tarefaIds: normalizarDependencias(p.tarefaIds),
    criadaEm: str(p.criadaEm) || agoraISO(),
    atualizadaEm: str(p.atualizadaEm) || agoraISO(),
  };
}

// ---------- jornada ----------

const HORA_VALIDA = /^([01]\d|2[0-3]):[0-5]\d$/;
export const horaValida = (v: unknown): v is string => typeof v === "string" && HORA_VALIDA.test(v);
const emMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const emHora = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Data de calendário que existe de verdade (2026-02-30 não vale). */
export function dataReal(v: unknown): v is string {
  if (typeof v !== "string" || !DATA_ISO.test(v)) return false;
  const [a, m, d] = v.split("-").map(Number);
  const dt = new Date(a, m - 1, d);
  return dt.getFullYear() === a && dt.getMonth() === m - 1 && dt.getDate() === d;
}

const inteiro = (v: unknown, padrao: number, minimo: number, maximo: number) => {
  const n = Number(v);
  return v != null && v !== "" && Number.isFinite(n) ? Math.min(maximo, Math.max(minimo, Math.round(n))) : padrao;
};

export function normalizarBloco(b: Partial<BlocoDaJornada>): BlocoDaJornada {
  // horário torto não some com o bloco: volta para um horário válido, com o fim depois do início
  let inicio = horaValida(b.inicio) ? emMin(b.inicio) : 8 * 60;
  if (inicio > 23 * 60 + 54) inicio = 23 * 60 + 54;
  let fim = horaValida(b.fim) ? emMin(b.fim) : inicio + 60;
  if (fim <= inicio) fim = inicio + 60;
  if (fim > 23 * 60 + 59) fim = 23 * 60 + 59;
  const tipo = TIPOS_DE_BLOCO.includes(b.tipo as TipoDeBloco) ? (b.tipo as TipoDeBloco) : "atividade";
  const bloco: BlocoDaJornada = {
    ...b,
    id: typeof b.id === "string" && ID_VALIDO.test(b.id) ? b.id : novoId("bl"),
    inicio: emHora(inicio),
    fim: emHora(fim),
    titulo: str(b.titulo).trim().slice(0, 160),
    tipo,
    tarefaId: tipo === "tarefa" && typeof b.tarefaId === "string" && ID_VALIDO.test(b.tarefaId) ? b.tarefaId : null,
    nota: str(b.nota).slice(0, 600),
    feito: b.feito === true,
  };
  // reunião: só num bloco de trabalho (pausa não é reunião), e o campo só vai para o arquivo quando existe
  const r = b.reuniao as Partial<ReuniaoDoBloco> | null | undefined;
  if (r && typeof r === "object" && !Array.isArray(r) && tipo !== "pausa") {
    const vistos = new Set<string>();
    const participantes = arrStr(r.participantes)
      .map((p) => p.replace(/\s+/g, " ").trim().slice(0, 120))
      .filter((p) => p && !vistos.has(p.toLowerCase()) && !!vistos.add(p.toLowerCase()))
      .slice(0, MAX_PARTICIPANTES_DO_BLOCO);
    bloco.reuniao = { ...r, participantes, tarefaId: typeof r.tarefaId === "string" && ID_VALIDO.test(r.tarefaId) ? r.tarefaId : null };
  } else delete bloco.reuniao;
  // o registro em que o bloco virou (3.46): só num bloco de tarefa, e só vai para o arquivo quando existe
  if (bloco.tarefaId && typeof b.registroId === "string" && ID_VALIDO.test(b.registroId)) bloco.registroId = b.registroId;
  else delete bloco.registroId;
  // "não deu" (4.2): só num bloco de trabalho que não foi cumprido; o destino só vale inteiro
  const nd = b.naoDeu as BlocoDaJornada["naoDeu"] | null;
  if (nd && typeof nd === "object" && !Array.isArray(nd) && tipo !== "pausa" && !bloco.feito) {
    const para = nd.para && typeof nd.para === "object" ? nd.para : null;
    bloco.naoDeu = {
      ...nd, em: str(nd.em).slice(0, 40) || agoraISO(),
      para: para && dataReal(para.data) && typeof para.blocoId === "string" && ID_VALIDO.test(para.blocoId) ? { data: para.data, blocoId: para.blocoId } : null,
    };
  } else delete bloco.naoDeu;
  return bloco;
}

const MAX_BLOCOS = 60;
const blocos = (v: unknown) =>
  (Array.isArray(v) ? v : [])
    .filter((x) => x && typeof x === "object")
    .slice(0, MAX_BLOCOS)
    .map((x) => normalizarBloco(x as Partial<BlocoDaJornada>))
    .sort((a, b) => a.inicio.localeCompare(b.inicio) || a.fim.localeCompare(b.fim));

export function normalizarPonto(p: unknown): PontoDoDia {
  const x = (p && typeof p === "object" ? p : {}) as Partial<PontoDoDia>;
  const entrada = horaValida(x.entrada) ? x.entrada : null;
  return {
    ...x,
    entrada,
    // sem entrada não há saída; saída antes da entrada não é saída
    saida: entrada && horaValida(x.saida) && x.saida > entrada ? x.saida : null,
    pausas: (Array.isArray(x.pausas) ? x.pausas : [])
      .filter((q) => q && typeof q === "object" && horaValida((q as PausaDoPonto).inicio))
      .slice(0, 20)
      .map((q) => {
        const pausa = q as PausaDoPonto;
        return { ...pausa, inicio: pausa.inicio, fim: horaValida(pausa.fim) && pausa.fim > pausa.inicio ? pausa.fim : null };
      })
      .sort((a, b) => a.inicio.localeCompare(b.inicio)),
  };
}

export function normalizarConfigDaJornada(c: Partial<ConfigDaJornada> | null | undefined): ConfigDaJornada {
  const x = (c && typeof c === "object" ? c : {}) as Partial<ConfigDaJornada>;
  const dias = [...new Set((Array.isArray(x.diasDeTrabalho) ? x.diasDeTrabalho : [1, 2, 3, 4, 5]).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  const padrao: Record<string, BlocoDaJornada[]> = {};
  const bruto = (x.padrao && typeof x.padrao === "object" ? x.padrao : {}) as Record<string, unknown>;
  for (const d of ["0", "1", "2", "3", "4", "5", "6"]) padrao[d] = blocos(bruto[d]).map((b) => ({ ...b, feito: false }));
  const { feriados, lancarDesde, ...resto } = x;
  return {
    ...resto,
    // ausentes em quem nunca mexeu; depois disso vão sempre, porque o servidor mescla com o que está no disco
    ...(typeof feriados === "boolean" ? { feriados } : {}),
    ...(lancarDesde !== undefined ? { lancarDesde: dataReal(lancarDesde) ? lancarDesde : null } : {}),
    id: ID_CONFIG_JORNADA,
    tipo: "config",
    jornadaMin: inteiro(x.jornadaMin, 480, 30, 16 * 60),
    pausaMin: inteiro(x.pausaMin, 60, 0, 4 * 60),
    diasDeTrabalho: dias,
    descontarPausa: x.descontarPausa !== false,
    saldoInicialMin: inteiro(x.saldoInicialMin, 0, -600000, 600000),
    padrao,
    atualizadoEm: str(x.atualizadoEm) || agoraISO(),
  };
}

/** Um carimbo de data e hora que o relógio entende, ou "" (o que veio torto não vale). */
const carimboValido = (v: unknown) => (typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? v : "");

export function normalizarDiaDaJornada(d: Partial<DiaDaJornada>): DiaDaJornada {
  const data = dataReal(d.id) ? d.id : dataReal(d.data) ? d.data : str(d.id);
  // as marcas do hábito (3.38) só são gravadas quando existem: dia antigo continua com a forma de sempre
  const { planejouEm: _p, fechouEm: _f, pausaInformada: _i, ...resto } = d;
  const planejouEm = carimboValido(d.planejouEm);
  const fechouEm = carimboValido(d.fechouEm);
  return {
    ...resto,
    ...(planejouEm ? { planejouEm } : {}),
    ...(fechouEm ? { fechouEm } : {}),
    // o servidor mescla com o que está no disco: desligar tem que ir como false, não como ausência
    ...(typeof d.pausaInformada === "boolean" ? { pausaInformada: d.pausaInformada && d.pausaMin != null } : {}),
    id: str(d.id) || data,
    tipo: "dia",
    data,
    planejado: d.planejado === true,
    blocos: blocos(d.blocos),
    ponto: normalizarPonto(d.ponto),
    folga: d.folga === true,
    jornadaMin: d.jornadaMin == null ? null : inteiro(d.jornadaMin, 480, 0, 16 * 60),
    pausaMin: d.pausaMin == null ? null : inteiro(d.pausaMin, 60, 0, 4 * 60),
    obs: str(d.obs).slice(0, 600),
    criadoEm: str(d.criadoEm) || agoraISO(),
    atualizadoEm: str(d.atualizadoEm) || agoraISO(),
  };
}

/** O item de id "config" é a configuração; qualquer outro é um dia. */
export function normalizarItemDaJornada(x: Partial<ItemDaJornada>): ItemDaJornada {
  return x && x.id === ID_CONFIG_JORNADA ? normalizarConfigDaJornada(x as Partial<ConfigDaJornada>) : normalizarDiaDaJornada(x as Partial<DiaDaJornada>);
}

export function normalizarModelo(m: Partial<Modelo>): Modelo {
  const prio = Number(m.prioridade);
  const dias = Number(m.prazoEmDias);
  return {
    ...m,
    id: str(m.id) || novoId("mo"),
    nome: str(m.nome, "Modelo sem nome"),
    quando: str(m.quando),
    titulo: str(m.titulo),
    descricao: str(m.descricao),
    categoriaId: typeof m.categoriaId === "string" && m.categoriaId ? m.categoriaId : null,
    prioridade: Number.isFinite(prio) ? Math.min(10, Math.max(1, Math.round(prio))) : 5,
    tags: arrStr(m.tags),
    passos: arrStr(m.passos).map((p) => p.trim()).filter(Boolean),
    checklist: arrStr(m.checklist).map((p) => p.replace(/\s+/g, " ").trim().slice(0, MAX_TEXTO_DO_ITEM)).filter(Boolean).slice(0, MAX_ITENS_NO_CHECKLIST),
    prazoEmDias: m.prazoEmDias != null && Number.isFinite(dias) && dias > 0 ? Math.min(3650, Math.round(dias)) : null,
    usos: Number.isFinite(Number(m.usos)) ? Math.max(0, Math.round(Number(m.usos))) : 0,
    repetir: normalizarRepeticao(m.repetir),
    criadoEm: str(m.criadoEm) || agoraISO(),
    atualizadoEm: str(m.atualizadoEm) || agoraISO(),
  };
}

const inteiroEntre = (v: unknown, min: number, max: number) => {
  const n = Number(v);
  return v != null && v !== "" && Number.isInteger(n) && n >= min && n <= max ? n : null;
};

/** Repetição sem forma válida vira null (o modelo continua existindo, só não lembra mais). */
export function normalizarRepeticao(r: unknown): RepeticaoDoModelo | null {
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  const x = r as Partial<Record<keyof RepeticaoDoModelo, unknown>>;
  const desde = dataReal(x.desde) ? (x.desde as string) : null;
  if (!desde) return null;
  const ultima = dataReal(x.ultima) ? (x.ultima as string) : null;
  if (x.tipo === "semana") {
    const d = inteiroEntre(x.diaDaSemana, 0, 6);
    return d == null ? null : { tipo: "semana", diaDaSemana: d, desde, ultima };
  }
  if (x.tipo === "mes") {
    const d = inteiroEntre(x.diaDoMes, 1, 31);
    return d == null ? null : { tipo: "mes", diaDoMes: d, desde, ultima };
  }
  if (x.tipo === "dias") {
    const d = inteiroEntre(x.cadaDias, 1, 365);
    return d == null ? null : { tipo: "dias", cadaDias: d, desde, ultima };
  }
  return null;
}

export function normalizarAssunto(a: Partial<AssuntoParaFalar>): AssuntoParaFalar {
  return {
    ...a,
    id: str(a.id) || novoId("as"),
    pessoa: str(a.pessoa).trim().slice(0, 120),
    texto: str(a.texto).trim().slice(0, 1000),
    tarefaId: typeof a.tarefaId === "string" && ID_VALIDO.test(a.tarefaId) ? a.tarefaId : null,
    resolvidoEm: typeof a.resolvidoEm === "string" && a.resolvidoEm ? a.resolvidoEm.slice(0, 40) : null,
    registroId: typeof a.registroId === "string" && ID_VALIDO.test(a.registroId) ? a.registroId : null,
    criadoEm: str(a.criadoEm) || agoraISO(),
    atualizadoEm: str(a.atualizadoEm) || agoraISO(),
  };
}

export function normalizarPromptGuardado(p: Partial<PromptGuardado>): PromptGuardado {
  const usos = Number(p.usos);
  const anteriores = (Array.isArray(p.anteriores) ? p.anteriores : [])
    .filter((v): v is VersaoDoPrompt => !!v && typeof v === "object" && typeof (v as VersaoDoPrompt).texto === "string")
    .map((v) => ({ ...v, texto: v.texto.slice(0, MAX_TEXTO_DO_PROMPT), em: str(v.em) || agoraISO(), motivo: str(v.motivo).slice(0, 120) }))
    .slice(0, MAX_VERSOES_DO_PROMPT);
  return {
    ...p,
    id: str(p.id) || novoId("pr"),
    titulo: str(p.titulo).replace(/\s+/g, " ").trim().slice(0, 200) || "Prompt sem nome",
    texto: str(p.texto).slice(0, MAX_TEXTO_DO_PROMPT),
    quando: str(p.quando).replace(/\s+/g, " ").trim().slice(0, 300),
    tags: arrStr(p.tags),
    fixado: p.fixado === true,
    usos: Number.isFinite(usos) ? Math.max(0, Math.round(usos)) : 0,
    usadoEm: typeof p.usadoEm === "string" && p.usadoEm ? p.usadoEm.slice(0, 40) : null,
    modeloId: typeof p.modeloId === "string" && ID_VALIDO.test(p.modeloId) ? p.modeloId : null,
    anteriores,
    variaveis: normalizarDefinicoes(p.variaveis),
    criadoEm: str(p.criadoEm) || agoraISO(),
    atualizadoEm: str(p.atualizadoEm) || agoraISO(),
  };
}

// ---------- o que o Assistente guarda (3.44, assistente.json) ----------

/**
 * Um item de assistente.json. Até a 3.43 o plano de hoje, o fechamento do dia e a revisão da semana eram
 * preferência do navegador; viraram dado para valer em qualquer PC e para um agente de IA poder gravá-los.
 * Há um item por tipo, com o id igual ao tipo: a lista guarda só o que vale agora, não o histórico.
 * `valor` é o objeto como o app o entende (PlanoDoDia, FechamentoDoDia, RevisaoDaSemana) e NÃO é conferido aqui:
 * quem lê passa pelo normalizador do tipo (lib/dia.ts, lib/fechar-dia.ts, lib/revisao-semana.ts), que já trata o
 * que lê como entrada não confiável. Assim um valor de formato mais novo fica guardado como veio.
 * `valor: null` é "não há" (o dia foi reaberto, o plano foi tirado): o item fica, para a data de quando saiu valer.
 */
export interface ItemDoAssistente {
  id: string;
  tipo: string;
  valor: Record<string, unknown> | null;
  /** Quem gravou: "" (a tela) ou o nome do agente de IA. */
  por?: string;
  atualizadoEm: string;
}

/** Os tipos que esta versão conhece. Item de outro tipo (versão mais nova) é preservado como veio. */
export const TIPOS_DO_ASSISTENTE = ["plano", "fechamento", "revisao"] as const;
export type TipoDoAssistente = (typeof TIPOS_DO_ASSISTENTE)[number];

/** Teto do valor guardado (o maior de verdade, uma revisão cheia, tem perto de 10 mil caracteres). */
const MAX_VALOR_DO_ASSISTENTE = 200_000;

export function normalizarItemDoAssistente(x: Partial<ItemDoAssistente>): ItemDoAssistente {
  const id = str(x?.id);
  const bruto = x?.valor;
  const objeto = !!bruto && typeof bruto === "object" && !Array.isArray(bruto);
  let cabe = objeto;
  if (objeto) {
    try {
      cabe = JSON.stringify(bruto).length <= MAX_VALOR_DO_ASSISTENTE;
    } catch {
      cabe = false;
    }
  }
  const por = nomeDoAgente(x?.por);
  const { por: _por, ...resto } = (x ?? {}) as Partial<ItemDoAssistente>;
  return { ...resto, id, tipo: str(x?.tipo) || id, valor: cabe ? (bruto as Record<string, unknown>) : null, ...(por ? { por } : {}), atualizadoEm: str(x?.atualizadoEm) || agoraISO() };
}

// ---------- caixa do agente (3.45) ----------

/**
 * Um item de caixa.json: o que um agente de IA deixou esperando o dono. Dois tipos:
 *  - "pergunta": o agente não soube onde encaixar algo. Pode vir com opções, e uma opção pode trazer uma chamada
 *    de ferramenta já pronta (o dono resolve com um clique);
 *  - "proposta": no modo em que o agente só propõe, a mudança que ele quis fazer. Nada foi gravado: guarda a
 *    ferramenta, os argumentos já conferidos, o dia e a hora do pedido e os ids combinados (ver comIdsCombinados).
 * Resolvido, o item fica na lista com a resolução (aprovada, recusada, respondida, dispensada, retirada pelo agente).
 * Tudo aqui é ENTRADA NÃO CONFIÁVEL de novo na hora de usar: aprovar roda a ferramenta pelo caminho de sempre.
 */
export const TIPOS_DA_CAIXA = ["pergunta", "proposta"] as const;
export type TipoDaCaixa = (typeof TIPOS_DA_CAIXA)[number];
export const RESOLUCOES_DA_CAIXA = ["aprovada", "recusada", "respondida", "dispensada", "retirada"] as const;
export type ResolucaoDaCaixa = (typeof RESOLUCOES_DA_CAIXA)[number];

export interface OpcaoDaCaixa {
  rotulo: string;
  /** Com ferramenta: escolher a opção roda esta chamada. Sem: a escolha fica como resposta para o agente ler. */
  ferramenta?: string;
  argumentos?: Record<string, unknown>;
}

export interface ItemDaCaixa {
  id: string;
  tipo: TipoDaCaixa;
  agente: string;
  criadoEm: string;
  /** A pergunta. Na proposta, vazio. */
  texto: string;
  /** Pergunta: o que o dono disse e o agente não soube encaixar (para não se perder). */
  contexto?: string;
  opcoes?: OpcaoDaCaixa[];
  /** Pergunta: a tarefa de que ela fala, se houver. */
  tarefaId?: string;
  /** Proposta: a chamada que fica esperando. */
  ferramenta?: string;
  argumentos?: Record<string, unknown>;
  /** Proposta: a linha "o que muda", como saiu da rodada a seco. A tela mostra a de agora, recalculada. */
  resumo?: string;
  alvo?: { tarefaId?: string; rota?: string };
  /** Proposta: os ids que a rodada a seco gerou, na ordem. */
  ids?: string[];
  /** Proposta: o dia (AAAA-MM-DD) e a hora (HH:MM) do pedido; aprovar depois grava com eles. */
  hoje?: string;
  hora?: string;
  resolvidoEm?: string | null;
  resolucao?: ResolucaoDaCaixa | null;
  /** O que o dono respondeu (o rótulo da opção ou um texto livre). */
  resposta?: string;
  /** A ação de agente (em _historico/agente) que a aprovação ou a opção escolhida gravou. */
  acaoId?: string;
  /** A última tentativa de aprovar não deu: por quê. */
  erro?: string;
}

export const MAX_OPCOES_DA_CAIXA = 6;
export const MAX_ARGUMENTOS_DA_CAIXA = 260_000;
const MAX_IDS_DA_CAIXA = 600;

/** Um objeto simples de JSON que cabe no teto, ou null. */
function argumentosDaCaixa(v: unknown): Record<string, unknown> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  try {
    return JSON.stringify(v).length <= MAX_ARGUMENTOS_DA_CAIXA ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const NOME_DE_FERRAMENTA = /^[a-z][a-z0-9_]{1,60}$/;

export function normalizarItemDaCaixa(x: Partial<ItemDaCaixa>): ItemDaCaixa {
  const o = (x ?? {}) as Partial<ItemDaCaixa>;
  const tipo: TipoDaCaixa = o.tipo === "proposta" ? "proposta" : "pergunta";
  const opcoes = (Array.isArray(o.opcoes) ? o.opcoes : []).flatMap((op): OpcaoDaCaixa[] => {
    const rotulo = str((op as OpcaoDaCaixa)?.rotulo).replace(/\s+/g, " ").trim().slice(0, 120);
    if (!rotulo) return [];
    const ferramenta = str((op as OpcaoDaCaixa)?.ferramenta);
    const argumentos = argumentosDaCaixa((op as OpcaoDaCaixa)?.argumentos);
    return [NOME_DE_FERRAMENTA.test(ferramenta) ? { rotulo, ferramenta, argumentos: argumentos ?? {} } : { rotulo }];
  }).slice(0, MAX_OPCOES_DA_CAIXA);
  const ferramenta = str(o.ferramenta);
  const argumentos = argumentosDaCaixa(o.argumentos);
  const alvoBruto = (o.alvo && typeof o.alvo === "object" ? o.alvo : {}) as { tarefaId?: unknown; rota?: unknown };
  const alvo = {
    ...(typeof alvoBruto.tarefaId === "string" && ID_VALIDO.test(alvoBruto.tarefaId) ? { tarefaId: alvoBruto.tarefaId } : {}),
    // rota: só um caminho do próprio app
    ...(typeof alvoBruto.rota === "string" && /^\/[^/\\]/.test(alvoBruto.rota) && alvoBruto.rota.length <= 300 ? { rota: alvoBruto.rota } : {}),
  };
  const resolucao = RESOLUCOES_DA_CAIXA.includes(o.resolucao as ResolucaoDaCaixa) ? (o.resolucao as ResolucaoDaCaixa) : null;
  const resolvidoEm = resolucao ? str(o.resolvidoEm) || agoraISO() : null;
  const { contexto: _c, opcoes: _o, tarefaId: _t, ferramenta: _f, argumentos: _a, resumo: _r, alvo: _al, ids: _i, hoje: _h, hora: _ho, resposta: _re, acaoId: _ac, erro: _e, ...resto } = o;
  const contexto = str(o.contexto).slice(0, 8000);
  const resposta = str(o.resposta).slice(0, 2000);
  const erro = str(o.erro).slice(0, 600);
  return {
    ...resto,
    id: str(o.id),
    tipo,
    agente: nomeDoAgente(o.agente) || "Agente",
    criadoEm: str(o.criadoEm) || agoraISO(),
    texto: str(o.texto).slice(0, 2000),
    ...(contexto ? { contexto } : {}),
    ...(opcoes.length ? { opcoes } : {}),
    ...(typeof o.tarefaId === "string" && ID_VALIDO.test(o.tarefaId) ? { tarefaId: o.tarefaId } : {}),
    ...(tipo === "proposta" ? {
      ferramenta: NOME_DE_FERRAMENTA.test(ferramenta) ? ferramenta : "",
      argumentos: argumentos ?? {},
      resumo: str(o.resumo).slice(0, 300),
      ...(Object.keys(alvo).length ? { alvo } : {}),
      ids: (Array.isArray(o.ids) ? o.ids : []).filter((i): i is string => typeof i === "string" && ID_VALIDO.test(i)).slice(0, MAX_IDS_DA_CAIXA),
      hoje: dataReal(o.hoje) ? o.hoje : "",
      hora: horaValida(o.hora) ? o.hora : "",
    } : {}),
    resolvidoEm,
    resolucao,
    ...(resposta ? { resposta } : {}),
    ...(typeof o.acaoId === "string" && ID_VALIDO.test(o.acaoId) ? { acaoId: o.acaoId } : {}),
    ...(erro && !resolucao ? { erro } : {}),
  };
}

// ---------- conversas (3.33): o que vem do disco, de um export ou da resposta do Copilot passa por aqui ----------

const ID_DA_CHAVE = "[a-zA-Z0-9_-]{1,80}";
/** A chave de uma fonte do Perguntar (lib/perguntar.ts usa a mesma): tipo e ids, nunca um caminho. */
export const CHAVE_DE_FONTE = new RegExp(`^(?:registro:${ID_DA_CHAVE}:${ID_DA_CHAVE}|video:${ID_DA_CHAVE}:\\d{1,6}|(?:tarefa|pagina|nota|link|pessoa):${ID_DA_CHAVE})$`);
export const ROTULO_DE_FONTE = /^F([1-9]\d?)$/;

const linha = (v: unknown, max: number) => str(v).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const lista = <T,>(v: unknown, max: number, fn: (x: unknown) => T | null): T[] =>
  (Array.isArray(v) ? v : []).map(fn).filter((x): x is T => x !== null).slice(0, max);

export function normalizarFonteDaConversa(f: unknown): FonteDaConversa | null {
  if (!f || typeof f !== "object") return null;
  const x = f as Record<string, unknown>;
  if (typeof x.rotulo !== "string" || !ROTULO_DE_FONTE.test(x.rotulo) || typeof x.chave !== "string" || !CHAVE_DE_FONTE.test(x.chave)) return null;
  return { rotulo: x.rotulo, chave: x.chave, titulo: linha(x.titulo, 300), contexto: linha(x.contexto, 400), data: dataReal(x.data) ? x.data : null };
}

export function normalizarParaATarefa(p: unknown): ParaATarefa | null {
  if (!p || typeof p !== "object" || Array.isArray(p)) return null;
  const x = p as Record<string, unknown>;
  const frase = (v: unknown) => { const s = linha(v, 1000); return s && !vazioDoPanorama(s) ? s : null; };
  const out: ParaATarefa = {
    titulo: linha(x.titulo, 200),
    resumo: vazioDoPanorama(str(x.resumo)) ? "" : str(x.resumo).trim().slice(0, 3000),
    decisoes: lista(x.decisoes, 20, frase),
    passos: lista(x.passos, 20, (v) => {
      const o = typeof v === "string" ? { texto: v } : v && typeof v === "object" ? (v as Record<string, unknown>) : null;
      const texto = o ? linha(o.texto, 500) : "";
      if (!texto || vazioDoPanorama(texto)) return null;
      const resp = linha(o!.responsavel, 120);
      return { texto, responsavel: vazioDoPanorama(resp) ? "" : resp, prazo: dataDoPanorama(o!.prazo) };
    }),
    impedimentos: lista(x.impedimentos, 10, frase),
  };
  return out.titulo || out.resumo || out.decisoes.length || out.passos.length || out.impedimentos.length ? out : null;
}

export function normalizarMensagemDaConversa(m: Partial<MensagemDaConversa>): MensagemDaConversa {
  const papel: PapelNaConversa = m.papel === "copilot" ? "copilot" : "eu";
  const msg: MensagemDaConversa = {
    ...m,
    id: typeof m.id === "string" && ID_VALIDO.test(m.id) ? m.id : novoId("m"),
    papel,
    texto: str(m.texto).slice(0, papel === "eu" ? MAX_PERGUNTA_DA_CONVERSA : MAX_RESPOSTA_DA_CONVERSA),
    em: str(m.em).slice(0, 40) || agoraISO(),
  };
  // os campos de cada lado só existem quando têm algo: a mensagem fica pequena no arquivo
  const apagar = (...k: string[]) => k.forEach((c) => delete msg[c]);
  if (papel === "eu") {
    const fontes = lista(m.fontes, MAX_FONTES_DA_CONVERSA, normalizarFonteDaConversa);
    if (fontes.length) msg.fontes = fontes; else apagar("fontes");
    if (m.recomecou === true) msg.recomecou = true; else apagar("recomecou");
    if (typeof m.prompt === "string" && m.prompt) msg.prompt = m.prompt.slice(0, MAX_PROMPT_DA_CONVERSA); else apagar("prompt");
    apagar("bruta", "formato", "confianca", "faltou", "paraATarefa", "seguintes", "levadoPara", "paginaId");
  } else {
    if (typeof m.bruta === "string" && m.bruta) msg.bruta = m.bruta.slice(0, MAX_BRUTA_DA_CONVERSA); else apagar("bruta");
    msg.formato = m.formato === "json" ? "json" : "livre";
    const confianca = CONFIANCAS.find((c) => c.id === m.confianca)?.id;
    if (confianca) msg.confianca = confianca; else apagar("confianca");
    const faltou = str(m.faltou).trim().slice(0, 2000);
    if (faltou && !vazioDoPanorama(faltou)) msg.faltou = faltou; else apagar("faltou");
    const para = normalizarParaATarefa(m.paraATarefa);
    if (para) msg.paraATarefa = para; else apagar("paraATarefa");
    const seguintes = lista(m.seguintes, 3, (v) => { const s = linha(v, 300); return s && !vazioDoPanorama(s) ? s : null; });
    if (seguintes.length) msg.seguintes = seguintes; else apagar("seguintes");
    const levado = lista(m.levadoPara, 20, (v) => {
      const x = v && typeof v === "object" ? (v as Record<string, unknown>) : null;
      if (!x || typeof x.tarefaId !== "string" || !ID_VALIDO.test(x.tarefaId) || typeof x.registroId !== "string" || !ID_VALIDO.test(x.registroId)) return null;
      return { tarefaId: x.tarefaId, registroId: x.registroId, em: str(x.em).slice(0, 40) || agoraISO() };
    });
    if (levado.length) msg.levadoPara = levado; else apagar("levadoPara");
    if (typeof m.paginaId === "string" && ID_VALIDO.test(m.paginaId)) msg.paginaId = m.paginaId; else apagar("paginaId");
    apagar("fontes", "recomecou", "prompt");
  }
  return msg;
}

export function normalizarConversa(c: Partial<Conversa>): Conversa {
  const mensagens = (Array.isArray(c.mensagens) ? c.mensagens : [])
    .filter((m): m is MensagemDaConversa => !!m && typeof m === "object")
    .map(normalizarMensagemDaConversa)
    .slice(-MAX_MENSAGENS_DA_CONVERSA);
  // um id de mensagem repetido (cópia de conflito, export mexido à mão) ganha outro: a tela usa o id como chave
  const vistos = new Set<string>();
  for (const m of mensagens) {
    if (vistos.has(m.id)) m.id = novoId("m");
    vistos.add(m.id);
  }
  return {
    ...c,
    id: str(c.id) || novoId("cv"),
    titulo: linha(c.titulo, 200) || linha(mensagens.find((m) => m.papel === "eu")?.texto, 80) || "Conversa",
    tarefaIds: normalizarDependencias(c.tarefaIds).slice(0, MAX_TAREFAS_DA_CONVERSA),
    noNexo: c.noNexo === true,
    categoriaId: typeof c.categoriaId === "string" && ID_VALIDO.test(c.categoriaId) ? c.categoriaId : null,
    tamanho: TAMANHOS_DO_CONTEXTO.includes(c.tamanho as TamanhoDoContexto) ? (c.tamanho as TamanhoDoContexto) : "medio",
    mensagens,
    fixada: c.fixada === true,
    criadaEm: str(c.criadaEm) || agoraISO(),
    atualizadaEm: str(c.atualizadaEm) || agoraISO(),
  };
}

export function normalizarCategoria(c: Partial<Categoria>): Categoria {
  return {
    ...c,
    id: str(c.id) || novoId("c"),
    nome: str(c.nome, "Sem nome"),
    descricao: str(c.descricao),
    cor: str(c.cor) || CORES[5],
    arquivada: Boolean(c.arquivada),
    criadaEm: str(c.criadaEm) || agoraISO(),
    atualizadaEm: str(c.atualizadaEm) || agoraISO(),
  };
}

/**
 * As tarefas de um link, lendo os dois campos. O app novo grava sempre tarefaId === tarefaIds[0]. Se os dois
 * estão gravados e não batem, quem mexeu foi uma versão antiga (que só conhece tarefaId e grava null quando
 * desvincula): ela trocou ou tirou a primeira tarefa, e é isso que vale. Sem tarefaIds (dado antigo), a lista
 * é só o tarefaId; sem tarefaId (objeto montado em código, só com a lista), vale a lista.
 */
export function tarefasDoLinkBruto(l: { tarefaId?: unknown; tarefaIds?: unknown }): string[] {
  const unico = typeof l.tarefaId === "string" && l.tarefaId ? l.tarefaId : null;
  if (!Array.isArray(l.tarefaIds)) return normalizarDependencias(unico ? [unico] : []);
  const lista = normalizarDependencias(l.tarefaIds);
  if (l.tarefaId === undefined || (lista[0] ?? null) === unico) return lista;
  return normalizarDependencias([unico, ...lista.slice(1)]);
}

export function normalizarLink(l: Partial<LinkDoc>): LinkDoc {
  const tarefaIds = tarefasDoLinkBruto(l);
  const estado = ESTADOS_LINK.some((e) => e.id === l.estado) ? (l.estado as EstadoLink) : null;
  return {
    ...l,
    id: str(l.id) || novoId("l"),
    tipo: l.tipo === "arquivo" ? "arquivo" : "link",
    titulo: str(l.titulo, "Sem título"),
    url: str(l.url),
    arquivo: str(l.arquivo),
    nomeArquivo: str(l.nomeArquivo),
    tamanho: typeof l.tamanho === "number" ? l.tamanho : undefined,
    descricao: str(l.descricao),
    tags: arrStr(l.tags),
    tarefaId: tarefaIds[0] ?? null,
    tarefaIds,
    categoriaId: l.categoriaId || null,
    estado,
    estadoEm: estado && typeof l.estadoEm === "string" && l.estadoEm ? l.estadoEm : null,
    trava: normalizarDependencias(l.trava).filter((id) => tarefaIds.includes(id)),
    criadoEm: str(l.criadoEm) || agoraISO(),
  };
}

const ORIGENS_PESSOA = ["manual", "registros", "outlook"] as const;
const semRepetir = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];

export function normalizarPessoa(p: Partial<Pessoa>): Pessoa {
  return {
    ...p,
    id: str(p.id) || novoId("pe"),
    nome: str(p.nome).trim() || "Sem nome",
    apelidos: semRepetir(arrStr(p.apelidos)),
    email: str(p.email).trim(),
    cargo: str(p.cargo),
    area: str(p.area),
    ajudaCom: str(p.ajudaCom),
    anotacoes: str(p.anotacoes),
    categoriaIds: semRepetir(arrStr(p.categoriaIds)),
    tags: arrStr(p.tags),
    arquivada: Boolean(p.arquivada),
    origem: ORIGENS_PESSOA.includes(p.origem as (typeof ORIGENS_PESSOA)[number]) ? p.origem : "manual",
    criadaEm: str(p.criadaEm) || agoraISO(),
    atualizadaEm: str(p.atualizadaEm) || agoraISO(),
  };
}

export function normalizarTime(t: Partial<Time>): Time {
  const responsavelIds = semRepetir(arrStr(t.responsavelIds));
  return {
    ...t,
    id: str(t.id) || novoId("ti"),
    nome: str(t.nome).trim() || "Sem nome",
    descricao: str(t.descricao),
    cor: str(t.cor) || CORES[6],
    responsavelIds,
    // os responsáveis também são membros
    membroIds: semRepetir([...arrStr(t.membroIds), ...responsavelIds]),
    categoriaIds: semRepetir(arrStr(t.categoriaIds)),
    arquivado: Boolean(t.arquivado),
    criadoEm: str(t.criadoEm) || agoraISO(),
    atualizadoEm: str(t.atualizadoEm) || agoraISO(),
  };
}

const TIPOS_FRUTO = ["registro", "tarefa", "passo"] as const;

export function normalizarNota(n: Partial<Nota>): Nota {
  const gerou = Array.isArray(n.gerou)
    ? n.gerou
        .filter((f): f is FrutoDaNota => !!f && typeof f === "object" && typeof f.tarefaId === "string" && !!f.tarefaId)
        .map((f) => ({
          ...f,
          tipo: TIPOS_FRUTO.includes(f.tipo) ? f.tipo : "registro",
          tarefaId: f.tarefaId,
          registroId: typeof f.registroId === "string" && f.registroId ? f.registroId : undefined,
          rotulo: str(f.rotulo),
        }))
    : [];
  return {
    ...n,
    id: str(n.id) || novoId("n"),
    titulo: str(n.titulo),
    texto: str(n.texto),
    arquivadaEm: typeof n.arquivadaEm === "string" && n.arquivadaEm ? n.arquivadaEm : null,
    gerou,
    sobras: str(n.sobras),
    tarefaIds: normalizarDependencias(n.tarefaIds),
    criadaEm: str(n.criadaEm) || agoraISO(),
    atualizadaEm: str(n.atualizadaEm) || agoraISO(),
  };
}

export const ID_VALIDO = /^[a-zA-Z0-9_-]{1,80}$/;

export const MAX_DEPENDENCIAS = 50;

/** Lê tarefa.dependeDe do arquivo: só ids válidos, sem repetir, sem a própria tarefa. */
export function normalizarDependencias(v: unknown, proprioId?: string): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    if (typeof x !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(x) || x === proprioId || out.includes(x)) continue;
    out.push(x);
    if (out.length >= MAX_DEPENDENCIAS) break;
  }
  return out;
}

export function nomeStatus(s: Status) {
  return STATUS.find((x) => x.id === s)?.nome ?? s;
}

export function tipoInfo(t: TipoRegistro) {
  return TIPOS_REGISTRO.find((x) => x.id === t) ?? TIPOS_REGISTRO[4];
}

export function formatarData(iso: string | null | undefined, comAno = true) {
  if (!iso) return "";
  const [a, m, d] = iso.slice(0, 10).split("-");
  if (!a || !m || !d) return iso;
  return comAno ? `${d}/${m}/${a.slice(2)}` : `${d}/${m}`;
}

// ---------- datas na tela (3.10): uma regra só ----------
// Na interface toda data aparece de um jeito só:
//   absoluta: dataCurta() → "20/11", com o ano só quando não é o ano corrente ("20/11/25");
//   relativa: dataRelativa() → "hoje", "amanhã", "ontem", "em 5 dias", "há 3 dias" (sempre por extenso);
//   prazo:    prazoRelativo() → igual à relativa, mas o que passou vira "3 dias de atraso";
//   as duas juntas: "20/11 · em 2 dias" (dataComRelativo, PrazoTag).
// Título de um dia (Diário, Rotina, Relatórios) pode vir por extenso ("quarta, 18 de novembro"): é título, não data solta.
// O que sai do app (espelho .md, prompts, textos de "Copiar", marcos gravados) continua com formatarData(), data completa.

const pluralDias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;

/** Converte um carimbo ISO (UTC) na data de calendário local AAAA-MM-DD. Data pura passa direto. */
export function dataLocal(carimbo: string | null | undefined): string {
  if (!carimbo) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(carimbo)) return carimbo;
  const d = new Date(carimbo);
  if (Number.isNaN(d.getTime())) return carimbo.slice(0, 10);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** "20/11" (ano corrente) ou "20/11/25" (outro ano). Aceita data ou carimbo. */
export function dataCurta(iso: string | null | undefined, hoje = hojeISO()): string {
  const local = dataLocal(iso);
  if (!local) return "";
  return formatarData(local, local.slice(0, 4) !== hoje.slice(0, 4));
}

/** "hoje", "ontem", "há 3 dias", "amanhã", "em 5 dias". Aceita data ou carimbo. */
export function dataRelativa(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = diasAte(dataLocal(iso));
  if (d === null) return "";
  if (d === 0) return "hoje";
  if (d === -1) return "ontem";
  if (d === 1) return "amanhã";
  return d < 0 ? `há ${pluralDias(-d)}` : `em ${pluralDias(d)}`;
}

/** Como dataRelativa, mas para prazo: o que já passou é atraso ("1 dia de atraso", "3 dias de atraso"). */
export function prazoRelativo(iso: string | null | undefined): string {
  const d = diasAte(iso);
  if (d === null) return "";
  return d < 0 ? `${pluralDias(-d)} de atraso` : dataRelativa(iso);
}

/** "20/11 · em 2 dias". O relativo só entra quando ajuda: até `ate` dias para a frente ou para trás (padrão 7). */
export function dataComRelativo(iso: string | null | undefined, { prazo = false, ate = 7 } = {}): string {
  if (!iso) return "";
  const d = diasAte(dataLocal(iso));
  const rel = d !== null && (Math.abs(d) <= ate || (prazo && d < 0)) ? (prazo ? prazoRelativo(iso) : dataRelativa(iso)) : "";
  return rel ? `${dataCurta(iso)} · ${rel}` : dataCurta(iso);
}

// Carimbo ISO (UTC) mostrado no fuso local, ex.: "13/11 14:32".
export function formatarDataHora(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function semAcento(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function slugify(s: string) {
  return semAcento(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "tarefa";
}

export function diasAte(iso: string | null | undefined) {
  if (!iso) return null;
  const alvo = new Date(iso.slice(0, 10) + "T00:00:00");
  const hoje = new Date(hojeISO() + "T00:00:00");
  return Math.round((alvo.getTime() - hoje.getTime()) / 86400000);
}

export function ordenarRegistros(regs: Registro[], recentesPrimeiro = false) {
  const ord = [...regs].sort((a, b) => {
    const ka = `${a.data} ${a.hora || "99:99"} ${a.criadoEm}`;
    const kb = `${b.data} ${b.hora || "99:99"} ${b.criadoEm}`;
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
  return recentesPrimeiro ? ord.reverse() : ord;
}

export function passosAbertos(t: Tarefa) {
  const out: { registro: Registro; passo: Passo }[] = [];
  for (const r of t.registros) for (const p of r.proximosPassos) if (!p.feito) out.push({ registro: r, passo: p });
  return out;
}

export function ultimoRegistro(t: Tarefa) {
  const o = ordenarRegistros(t.registros, true);
  return o[0] ?? null;
}
