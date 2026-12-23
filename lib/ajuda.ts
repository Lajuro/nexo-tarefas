// Ajuda desta tela (3.22): para que serve cada tela, como usar em poucos passos, o que dá para "mostrar na tela"
// e os atalhos que só valem ali. É o conteúdo do painel de ajuda (tecla ?), em components/shell/Ajuda.tsx.
//
// Só dados e funções puras: o painel desenha, o holofote aponta. Toda tela do menu tem uma entrada
// (testes/ajuda.test.mjs confere), e o e2e confere que cada alvo de "mostrar na tela" existe na tela dele.
// Textos em português do Brasil, com os nomes do glossário da seção 13 do AGENTS.md, e sem travessão.

/** Um lugar da interface para o holofote apontar. */
export interface Alvo {
  /** A tela em que o lugar fica. null = a tela em que o usuário já está (o lugar existe em todas, como a barra lateral). */
  rota: string | null;
  /** Seletor CSS do elemento. Use data-slot ou data-acao, que não mudam com o texto. */
  seletor: string;
  titulo: string;
  texto: string;
}

export interface AjudaDaTela {
  /** A rota do menu ("/tarefas"), ou um padrão com [id] ("/tarefas/[id]"). */
  rota: string;
  titulo: string;
  /** Para que serve, em uma ou duas frases. */
  paraQue: string;
  /** Como usar, em três a cinco passos curtos. */
  como: string[];
  mostrar: { rotulo: string; alvo: Alvo }[];
  /** Atalhos que só valem nesta tela (os gerais ficam em components/shell/navegacao.ts). */
  atalhos: { teclas: string[]; descricao: string }[];
}

const NOVA_TAREFA: Alvo = {
  rota: null, seletor: "[data-slot=nova-tarefa], [data-slot=lateral] [aria-label='Nova tarefa']", titulo: "Nova tarefa",
  texto: "Cria uma tarefa de qualquer tela. A tecla N faz o mesmo. A setinha ao lado cria categoria, página, folha, link, pessoa, time ou modelo.",
};
const PERFIL: Alvo = {
  rota: null, seletor: "[data-slot=seletor-perfil]", titulo: "Perfil de uso",
  texto: "Troca o arranjo do app para o dia que você tem: Completo, Foco, Reuniões, Gestão, Estudo ou os seus. A tecla P abre este menu.",
};

export const AJUDA: AjudaDaTela[] = [
  {
    rota: "/", titulo: "Hoje",
    paraQue: "O seu dia numa lista só: o que fazer agora, o que vem depois e o que dá para fazer se sobrar tempo. Cada tarefa aparece uma vez.",
    como: [
      "Comece por Agora: uma coisa a fazer, com o motivo, um botão e os passos da tarefa para marcar ali. \"Agora não\" passa para a seguinte.",
      "Depois é o resto do dia, na ordem da hora: reuniões, blocos da rotina e focos. A hora com ~ é onde a tarefa caberia; clique nela para reservar.",
      "Começar o dia resolve até cinco atrasados e escolhe poucas tarefas como foco de hoje, por você ou com o Copilot. A barra diz se elas cabem no que resta do expediente. Em 7 dias, no fim da tela, Planejar a semana pede ao Copilot um foco para cada dia.",
      "Se sobrar tempo guarda o que pede atenção e não está no seu dia. O alvo traz a tarefa para hoje; o relógio adia o lembrete.",
      "Anote o que surgir no campo de captura e aperte Enter. No fim do expediente, Fechar o dia mostra o que saiu e monta a daily.",
    ],
    mostrar: [
      { rotulo: "O que fazer agora", alvo: { rota: "/", seletor: "[data-slot=proxima-acao]", titulo: "Agora", texto: "A próxima ação: uma coisa a fazer, escolhida por uma ordem fixa: reunião, o bloco da rotina, o que está estourado, o próximo passo do seu foco. O botão faz; \"Agora não\" dispensa por hoje." } },
      { rotulo: "O resto do dia", alvo: { rota: "/", seletor: "[data-slot=foco-hoje]", titulo: "Depois", texto: "Focos, reuniões e blocos da rotina na ordem da hora. Em cima, a conta de se tudo isso cabe no que resta do dia." } },
      { rotulo: "Começar o dia", alvo: { rota: "/", seletor: "[data-acao=planejar-o-dia]", titulo: "Começar o dia", texto: "Um ritual curto: o que ficou para trás (cinco por dia), o plano de hoje, com ou sem o Copilot, e pronto. Depois de começado, o botão vira Rever o plano. A tecla D abre de qualquer tela." } },
      { rotulo: "O campo de captura", alvo: { rota: "/", seletor: "[data-slot=captura-rapida]", titulo: "Captura rápida", texto: "Escreva e aperte Enter. A tarefa nasce sem formulário, para você não perder o que lembrou." } },
      { rotulo: "Planejar a semana", alvo: { rota: "/", seletor: "[data-slot=planejar-semana-botao], [data-bloco=semana]", titulo: "Planejar a semana", texto: "Fica em 7 dias, no fim da tela. O Copilot recebe os seus dias de trabalho e as tarefas abertas e propõe um foco por dia. Você confere, troca o dia do que quiser e aplica." } },
      { rotulo: "O perfil de uso", alvo: PERFIL },
    ],
    atalhos: [],
  },
  {
    rota: "/assistente", titulo: "Assistente",
    paraQue: "O dia guiado pelo Copilot, em três momentos. De manhã você conta o que mudou e volta com as tarefas atualizadas e o plano de hoje. No meio do dia, conta a novidade e o resto do dia é refeito. No fim, fecha o dia e sai com a daily.",
    como: [
      "De manhã, em O que mudou, o app lista as tarefas que parecem desatualizadas. Escreva uma frase em cada uma que andou. Nada mudou marca a tarefa como conferida hoje, sem criar registro, e Concluí fecha a tarefa ali mesmo.",
      "Levar ao Copilot monta um prompt com o que você contou, as tarefas abertas e a rotina de hoje. Copie, cole no Copilot e cole a resposta de volta.",
      "Confira a prévia: cada atualização vira um registro na tarefa e as tarefas do plano viram o foco de hoje. Concluir passo e mudar status, só o que você marcar. Depois de aplicar, a tela mostra o plano na ordem, com os passos de cada tarefa e o horário sugerido.",
      "Aconteceu uma coisa? Escreva no campo do plano (ou em Contar novidade, na tarefa) e leve ao Copilot: ele atualiza a tarefa e refaz só o que falta do dia. O que já foi feito continua no plano.",
      "Fechar o dia pergunta primeiro pelo que era foco e ficou sem registro, depois pelo que continua desatualizado. A resposta traz o que fica para o próximo dia de trabalho, com o motivo, e a daily. Na manhã seguinte, Começar com este plano dispensa o Copilot.",
    ],
    mostrar: [
      { rotulo: "Em que momento o dia está", alvo: { rota: "/assistente", seletor: "[data-slot=momento-do-dia], [data-slot=assistente]", titulo: "O momento do dia", texto: "Antes de começar o dia, a tela mostra as três etapas: o que mudou, o Copilot, conferir e aplicar. Depois de aplicar, mostra o plano de hoje. Atualizar e replanejar e Fechar o dia voltam às mesmas etapas, cada um com a sua pergunta. Com o dia fechado, a tela mostra o fechamento e a daily." } },
      { rotulo: "O hábito", alvo: { rota: "/assistente", seletor: "[data-slot=habito], [data-slot=selo-em-dia], [data-slot=assistente]", titulo: "Hábito", texto: "Depois de começar o dia, o painel Hábito mostra os últimos dias de trabalho em duas linhas (começou e fechou), a sequência e a revisão da semana. Em dia, no alto da tela, é quantas tarefas abertas o Assistente não tem por que perguntar: contar a novidade ou marcar Nada mudou põe a tarefa em dia." } },
      { rotulo: "O perfil de uso", alvo: PERFIL },
    ],
    atalhos: [],
  },
  {
    rota: "/tarefas", titulo: "Tarefas",
    paraQue: "Todas as tarefas, com filtros, ordenação e três visões: grade, lista e quadro por status.",
    como: [
      "Crie com Nova tarefa (tecla N). Só o título é obrigatório.",
      "Filtre por texto, categoria, status ou tag. A combinação que você usa sempre pode virar uma visão salva.",
      "No quadro, arrastar um cartão muda o status.",
      "Marque várias tarefas para mudar status, prioridade, categoria, prazo ou foco de uma vez. Tem um desfazer só.",
    ],
    mostrar: [
      { rotulo: "Nova tarefa", alvo: NOVA_TAREFA },
      { rotulo: "Ordenar", alvo: { rota: "/tarefas", seletor: "[data-slot=ordenacao]", titulo: "Ordenação", texto: "Muda a ordem em que as tarefas aparecem. A escolha fica lembrada." } },
      { rotulo: "Visões salvas", alvo: { rota: "/tarefas", seletor: "[data-slot=visoes-salvas]", titulo: "Visões salvas", texto: "Guarda a combinação de filtros e ordem de agora com um nome, para voltar com um clique ou pela paleta." } },
    ],
    atalhos: [
      { teclas: ["J"], descricao: "Próxima tarefa (ou seta para baixo)" },
      { teclas: ["K"], descricao: "Tarefa anterior (ou seta para cima)" },
      { teclas: ["Enter"], descricao: "Abrir a tarefa" },
      { teclas: ["F"], descricao: "Pôr ou tirar do foco de hoje" },
      { teclas: ["M"], descricao: "Abrir o menu da tarefa" },
      { teclas: ["X"], descricao: "Marcar a tarefa para ações em lote" },
      { teclas: ["Ctrl", "A"], descricao: "Marcar todas as que estão na tela" },
    ],
  },
  {
    rota: "/tarefas/[id]", titulo: "Página da tarefa",
    paraQue: "A história da tarefa numa linha do tempo: cada reunião, atividade, decisão e impedimento vira um registro, com os próximos passos que ficaram combinados.",
    como: [
      "Registre o que aconteceu com os botões Reunião, Atividade e os outros tipos. Pode escrever solto, do seu jeito, e digitar # para citar um link ou documento da tarefa.",
      "Se quiser, copie o prompt, cole no Copilot e traga a resposta: os campos se preenchem e você revisa antes de salvar.",
      "O Panorama da IA, no topo da lateral, faz o mesmo com a tarefa inteira: saúde, situação, pendências, riscos e a mensagem para o gestor. Uma sugestão vira passo com um clique. Travou? No botão Copilot, Não sei como seguir devolve um caminho em etapas pequenas, e Quebrar em tarefas menores divide a tarefa que ficou grande.",
      "Os próximos passos de cada registro aparecem em Pendências, à direita: marque quando fizer, clique no texto para corrigir, troque o responsável na linha ou anote um passo novo ali mesmo. O Checklist é o seu como fazer: as etapas que você segue, sem responsável nem prazo.",
      "Modo reunião abre a pauta e captura decisões e passos durante a conversa. Linha do tempo comprida? O botão de linhas, na barra dela, mostra os registros em prévia ou numa linha só, com ícones do que cada um tem dentro.",
    ],
    mostrar: [
      { rotulo: "Registrar uma reunião", alvo: { rota: "/tarefas/[id]", seletor: "[data-slot=registrar][data-tipo=reuniao]", titulo: "Registrar", texto: "Cada conversa vira um registro na linha do tempo, com resumo, decisões, próximos passos e impedimentos." } },
      { rotulo: "O panorama da IA", alvo: { rota: "/tarefas/[id]", seletor: "[data-slot=panorama-tarefa]", titulo: "Panorama da IA", texto: "O resumo da tarefa feito pelo Copilot. Gere, cole a resposta e ele mostra cada parte no seu lugar; gerar de novo guarda o anterior." } },
      { rotulo: "O checklist", alvo: { rota: "/tarefas/[id]", seletor: "[data-slot=checklist-tarefa]", titulo: "Checklist", texto: "As etapas para fazer a tarefa, na ordem. Enter adiciona, e colar uma lista cria um item por linha. A faísca pede o caminho ao Copilot." } },
      { rotulo: "Só o que foi decidido", alvo: { rota: "/tarefas/[id]", seletor: "[data-slot=so-decisoes]", titulo: "Só com decisão", texto: "Mostra só os registros em que algo foi decidido. Vale junto com os filtros ao lado." } },
      { rotulo: "Ver os registros recolhidos", alvo: { rota: "/tarefas/[id]", seletor: "[data-slot=timeline-exibicao]", titulo: "Como mostrar os registros", texto: "Completos, em prévia (até uma altura) ou compactos (uma linha por registro, com ícones do que tem dentro). Abrir todos e Recolher todos ficam aqui também." } },
    ],
    atalhos: [{ teclas: ["Ctrl", "Enter"], descricao: "Salvar o registro aberto" }],
  },
  {
    rota: "/tarefas/[id]/reuniao", titulo: "Modo reunião",
    paraQue: "O antes, o durante e o depois de uma reunião da tarefa: a pauta à esquerda, as anotações no meio e as decisões e os passos à direita.",
    como: [
      "Antes: confira a pauta (pendências, últimas decisões e o que está com cada participante) e copie para mandar.",
      "Durante: anote solto no meio. Decisão e próximo passo têm campo próprio à direita. # cita um link ou documento da tarefa.",
      "Marque na pauta os passos antigos que foram resolvidos na conversa.",
      "Encerrar grava tudo como um registro de reunião e monta a ata para copiar.",
    ],
    mostrar: [],
    atalhos: [
      { teclas: ["Alt", "1"], descricao: "Ir para o campo de decisão" },
      { teclas: ["Alt", "2"], descricao: "Ir para o campo de próximo passo" },
    ],
  },
  {
    rota: "/rotina", titulo: "Rotina",
    paraQue: "Saber a que horas você sai, o que falta lançar e o que fazer em cada hora do dia.",
    como: [
      "Digite a hora em que entrou (ou vai entrar) e veja a que horas sai. Também funciona ao contrário: digite a saída e veja a entrada. Só o botão registra.",
      "A faixa do topo mostra a semana. O que está tracejado em âmbar ficou sem lançar: clique no dia, ou em Lançar todos para resolver de uma vez.",
      "Reserve horários com Novo bloco e arraste para mudar. A barra do dia diz se os focos cabem, e Encaixar põe cada um num horário vago.",
      "Quando um bloco termina, diga como foi: Fiz, Continuar (mais 30 minutos) ou Não deu, que já leva o bloco para o próximo horário livre.",
      "O dia padrão é o que se repete em cada dia da semana. Mexer num dia não muda o padrão.",
    ],
    mostrar: [
      { rotulo: "Novo bloco", alvo: { rota: "/rotina", seletor: "[data-slot=novo-bloco]", titulo: "Novo bloco", texto: "Reserva um horário do dia. Ligue \"É uma reunião\" para informar os participantes e a tarefa." } },
      { rotulo: "O que falta lançar", alvo: { rota: "/rotina", seletor: "[data-slot=faixa-da-semana]", titulo: "A semana", texto: "Cada dia com as horas e o saldo. Dia de trabalho sem entrada ou sem saída fica marcado, e a linha de baixo lista todos os que faltam." } },
      { rotulo: "A hora de sair", alvo: { rota: "/rotina", seletor: "[data-slot=painel-do-ponto]", titulo: "Jornada", texto: "A hora de sair, antes e depois de entrar, com a pausa na conta. Aqui também se registram a entrada, as pausas e a saída." } },
    ],
    atalhos: [],
  },
  {
    rota: "/pendencias", titulo: "Pendências",
    paraQue: "Todos os passos em aberto, de todas as tarefas, para bater o olho e ir marcando.",
    como: [
      "Agrupe por tarefa, por prazo ou por pessoa. Marque o passo quando fizer; dá para desfazer logo em seguida. Cada grupo mostra o começo, e Mostrar mais abre o resto.",
      "Clique no texto para corrigir, e troque o responsável, o tamanho (quanto tempo leva) e o prazo na própria linha.",
      "Muita coisa vencida? Selecionar escolhe vários passos, ou o grupo inteiro, para remarcar, espalhar, passar para alguém, concluir ou descartar de uma vez. Descartar tira o que não vai ser feito e guarda no registro.",
      "Por tarefa, Adicionar passo anota um passo novo sem abrir um registro. Por pessoa, Copiar mensagem gera a cobrança pronta.",
      "Se o mesmo passo aparecer duas vezes, o aviso de passos repetidos junta sem perder nada. Limpar com o Copilot acha também os repetidos com outras palavras, os vagos e os que já foram feitos.",
    ],
    mostrar: [{ rotulo: "Agrupar", alvo: { rota: "/pendencias", seletor: "[data-slot=pagina] [data-slot=segmentado]", titulo: "Agrupar", texto: "Por tarefa, por prazo ou por pessoa. \"Só os meus\" esconde o que é de outras pessoas." } }],
    atalhos: [],
  },
  {
    rota: "/notas", titulo: "Notas",
    paraQue: "Um bloco de notas para escrever sem pensar em onde guardar. Depois, o Copilot ajuda a transformar a folha em registros e tarefas.",
    como: [
      "Abra uma folha e escreva. Salva sozinho.",
      "Organizar com o Copilot monta um prompt com a folha e as tarefas abertas. Você cola a resposta e confere a prévia.",
      "Nada é gravado antes de você aplicar, e a folha original fica arquivada com o texto inteiro.",
    ],
    mostrar: [],
    atalhos: [{ teclas: ["A"], descricao: "Anotar rápido, de qualquer tela" }],
  },
  {
    rota: "/paginas", titulo: "Páginas",
    paraQue: "O conhecimento que vale além de uma tarefa: como se faz, decisões que ficam, guias. Em árvore, com links entre páginas.",
    como: [
      "Crie uma página e escreva com títulos, listas, tabelas, imagens e anexos.",
      "Digite [[ para ligar a outra página, @ para citar tarefa, pessoa, folha ou link, e # para um link ou documento (os das tarefas da página primeiro).",
      "Uma página pode ter subpáginas e servir a várias tarefas.",
      "Para mudar a ordem, arraste na árvore: a linha azul mostra se a página vai antes, depois ou para dentro da outra. Ou use Mover, no menu da página (botão direito ou \"...\"), que também põe em ordem alfabética.",
      "O histórico guarda as versões: dá para comparar e restaurar.",
    ],
    mostrar: [],
    atalhos: [
      { teclas: ["Alt", "↑"], descricao: "Subir a página na árvore (com o foco nela)" },
      { teclas: ["Alt", "↓"], descricao: "Descer a página na árvore" },
      { teclas: ["Alt", "Shift", "→"], descricao: "Pôr a página dentro da de cima" },
      { teclas: ["Alt", "Shift", "←"], descricao: "Tirar a página de dentro da mãe" },
      { teclas: ["Ctrl", "Z"], descricao: "Desfazer o último movimento" },
    ],
  },
  {
    rota: "/perguntar", titulo: "Perguntar",
    paraQue: "Uma conversa com o Copilot sobre o seu trabalho. O Nexo junta o que você registrou das tarefas escolhidas num prompt, o Copilot responde só com isso, e a resposta volta para cá, pronta para ir para a linha do tempo.",
    como: [
      "Escolha as tarefas da conversa (ou pergunte sobre o Nexo inteiro) e escreva a pergunta. Enter manda e copia o prompt.",
      "Cole no Copilot do navegador. Quando ele responder, copie a resposta pelo botão do bloco de código.",
      "Volte e aperte Ctrl V em qualquer lugar da tela. A resposta chega com as fontes ligadas e as perguntas seguintes.",
      "Levar para a tarefa mostra antes o que vai para a linha do tempo. Guardar como página vira conhecimento.",
    ],
    mostrar: [
      { rotulo: "Sobre o que é a conversa", alvo: { rota: "/perguntar", seletor: "[data-slot=contexto-da-conversa]", titulo: "Sobre", texto: "As tarefas da conversa. Tudo o que está nelas vai como fonte; com Procurar também no resto do Nexo, o resto entra junto." } },
      { rotulo: "O que vai para o Copilot", alvo: { rota: "/perguntar", seletor: "[data-slot=o-que-vai]", titulo: "O que vai", texto: "As fontes desta pergunta, numeradas como F1, F2... Dá para tirar alguma, trocar o tamanho e ver o prompt." } },
    ],
    atalhos: [],
  },
  {
    rota: "/prompts", titulo: "Prompts",
    paraQue: "Os prompts que você usa no dia a dia, guardados num lugar só, com modelos prontos que seguem as boas práticas e um jeito de melhorar cada um com o Copilot.",
    como: [
      "Comece por um modelo ou escreva o seu. Partes que mudam a cada uso vão entre chaves duplas, como {{nome do squad}}.",
      "Em Usar, preencha as variáveis e copie: o prompt vai pronto para o Copilot.",
      "A conferência ao lado mostra o que falta (contexto, formato, o que fazer na dúvida) e acrescenta o trecho com um clique.",
      "Melhorar com o Copilot pede uma versão melhor e mostra o que mudou antes de trocar. O texto de antes fica em Versões anteriores.",
    ],
    mostrar: [{ rotulo: "Novo prompt", alvo: { rota: "/prompts", seletor: "[data-slot=novo-prompt]", titulo: "Novo prompt", texto: "Em branco ou a partir de um dos modelos prontos." } }],
    atalhos: [],
  },
  {
    rota: "/categorias", titulo: "Categorias",
    paraQue: "Os assuntos em que as tarefas se agrupam. Cada categoria tem a sua página, com as tarefas, as pessoas e a referência do assunto. A aba Tags cuida das etiquetas livres.",
    como: [
      "Crie uma categoria com nome e cor.",
      "Abra a categoria para ver tudo o que é dela e gerar um panorama com o Copilot.",
      "Na aba Tags, renomeie, junte as parecidas e tire as que não servem mais.",
    ],
    mostrar: [{ rotulo: "Nova categoria", alvo: { rota: "/categorias", seletor: "[data-slot=nova-categoria]", titulo: "Nova categoria", texto: "Um nome e uma cor. Onde se escolhe uma categoria também dá para criar a que falta, digitando o nome." } }],
    atalhos: [],
  },
  {
    rota: "/pessoas", titulo: "Pessoas",
    paraQue: "Com quem você trabalha: o que cada pessoa faz, em que pode ajudar, o que está com ela e o que você anotou para falar com ela.",
    como: [
      "As pessoas aparecem sozinhas a partir dos participantes dos registros. Cadastre as que importam.",
      "Na página da pessoa: os passos em aberto com ela, as tarefas em que você espera retorno e os assuntos para a próxima conversa.",
      "Times juntam pessoas e categorias.",
    ],
    mostrar: [],
    atalhos: [],
  },
  {
    rota: "/links", titulo: "Links e docs",
    paraQue: "O material de trabalho: links, documentos e arquivos, ligados às tarefas e às categorias a que servem, com status para o que é chamado ou leitura.",
    como: [
      "Adicione um link ou arraste um arquivo. Um mesmo item pode servir a várias tarefas.",
      "Dê um status (para ler, em andamento, aguardando retorno, concluído) e filtre por ele.",
      "Um chamado pode ser marcado como trava de uma tarefa: aparece no cabeçalho dela.",
      "Clique num arquivo para ver por dentro do app, sem baixar.",
    ],
    mostrar: [],
    atalhos: [],
  },
  {
    rota: "/radar", titulo: "Radar",
    paraQue: "A saúde de cada categoria e os prazos, num olhar: o que está em dia, o que pede atenção e o que travou.",
    como: ["Veja cada categoria com o que está aberto, atrasado e parado.", "Copie o status de uma categoria para mandar.", "Use a linha de prazos para ver o que vence nas próximas semanas.", "A espera média diz quanto cada tarefa da categoria ficou aguardando terceiros ou bloqueada. Só aparece com três tarefas de histórico completo."],
    mostrar: [],
    atalhos: [],
  },
  {
    rota: "/diario", titulo: "Diário",
    paraQue: "O que aconteceu, dia a dia: registros, passos concluídos e tarefas fechadas, na ordem em que foram feitos.",
    como: ["Role pelos dias, do mais recente para o mais antigo.", "Clique num item para ir à tarefa."],
    mostrar: [],
    atalhos: [],
  },
  {
    rota: "/decisoes", titulo: "Decisões",
    paraQue: "O que foi decidido, quando e com quem, em todas as tarefas, num lugar só. Responde \"quando decidimos isso?\" sem abrir tarefa por tarefa.",
    como: [
      "As decisões aparecem sozinhas: vêm do campo Decisões de cada registro (uma por linha) e dos registros do tipo Decisão.",
      "Filtre por texto, categoria, quem estava e período.",
      "Clique no nome da tarefa para ir ao registro em que a decisão foi tomada.",
      "Copie o que está no filtro, em texto simples, para colar num e-mail ou numa ata.",
    ],
    mostrar: [],
    atalhos: [],
  },
  {
    rota: "/revisao", titulo: "Revisão semanal",
    paraQue: "Uma passada por todas as tarefas abertas, das mais esquecidas para as mais recentes, para nada ficar parado sem você saber.",
    como: [
      "Para cada tarefa: registre o que mudou, ajuste prazo e status, ou marque um lembrete de voltar.",
      "A barra lateral avisa quando faz sete dias da última revisão.",
      "Em A semana com o Copilot, Revisar a semana monta um prompt com o que aconteceu nos últimos sete dias. A resposta volta em três partes: o que andou, o que emperrou e o que mudar. A ação sugerida para uma tarefa só vira passo se você marcar, e a revisão pode ser guardada como página.",
    ],
    mostrar: [
      { rotulo: "A semana com o Copilot", alvo: { rota: "/revisao", seletor: "[data-slot=revisao-guardada]", titulo: "A semana com o Copilot", texto: "A última revisão feita com o Copilot fica aqui: o que andou, o que emperrou e o que você combinou mudar. O que está em O que mudar volta no prompt da revisão seguinte." } },
    ],
    atalhos: [],
  },
  {
    rota: "/relatorios", titulo: "Relatórios",
    paraQue: "O que foi feito num período, pronto para virar status report: entregas, reuniões, pendências e impedimentos.",
    como: [
      "Escolha o período e, se quiser, uma categoria.",
      "Copiar resumo leva o período em texto simples, sem IA: concluído, o que andou, o que travou, decisões e seus próximos passos.",
      "Preparar o 1:1 arruma o mesmo material para a conversa e mostra antes de copiar.",
      "Para um relatório redigido, copie o prompt e cole no Copilot: ele escreve com base só nos seus registros.",
    ],
    mostrar: [],
    atalhos: [],
  },
  {
    rota: "/conquistas", titulo: "Conquistas",
    paraQue: "O seu progresso: o nível e a meta do dia. É um incentivo, não uma cobrança.",
    como: ["Com foco escolhido, a meta do dia é cada foco andar. Num dia sem foco, é quantos passos e registros você quer fechar.", "Dá para ajustar a meta ou desligar as comemorações em Configurações, na aba Aparência."],
    mostrar: [],
    atalhos: [],
  },
  {
    rota: "/configuracoes", titulo: "Configurações",
    paraQue: "Quatro abas: Dados (a pasta, os backups, a cópia extra, a saúde dos dados e a lixeira), Trabalho (modelos de tarefa, rotina e lembretes, avisos do Windows, como você aparece nos passos e o tamanho que o seu Copilot aceita), Aparência (aparência, conquistas e atalhos) e Agente (deixar um agente de IA usar o Nexo e ver o que ele fez).",
    como: [
      "A pasta de dados é sua: de preferência no OneDrive, para ter backup e histórico. Na mesma aba dá para guardar uma cópia extra fora dele.",
      "Em Trabalho, \"Como você aparece nos passos\": ponha os nomes pelos quais você é citado. É isso que faz \"só os meus\" funcionar.",
      "Backups são diários e automáticos. Qualquer um pode ser restaurado, com prévia.",
      "Exportar gera um arquivo com tudo. Importar soma o que falta e nunca apaga.",
      "Em Agente, a porta nasce desligada. Ligada, um agente de IA desta máquina lê e muda as suas tarefas, e tudo fica na lista ao lado, com Desfazer. Com \"O agente só propõe\", ele prepara e você aprova em \"Esperando você\".",
    ],
    mostrar: [],
    atalhos: [],
  },
  {
    rota: "/busca", titulo: "Busca",
    paraQue: "Procura em tudo: tarefas, registros, checklist, links, pessoas e times, sem diferenciar acento nem maiúscula.",
    como: ["Com várias palavras, o resultado precisa ter todas.", "O resultado de um registro abre a tarefa já no ponto certo.", "Perguntar ao Copilot leva o termo para a tela Perguntar."],
    mostrar: [],
    atalhos: [{ teclas: ["/"], descricao: "Buscar, de qualquer tela" }],
  },
];

/** A ajuda da tela em que o usuário está. Cai na da tela Hoje se a rota não tiver uma (não deveria acontecer). */
export function ajudaDaRota(pathname: string): AjudaDaTela {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (/^\/tarefas\/[^/]+\/reuniao$/.test(p)) return AJUDA.find((a) => a.rota === "/tarefas/[id]/reuniao")!;
  if (/^\/tarefas\/[^/]+$/.test(p)) return AJUDA.find((a) => a.rota === "/tarefas/[id]")!;
  const exata = AJUDA.find((a) => a.rota === p);
  if (exata) return exata;
  // "/categorias/abc" usa a ajuda de "/categorias"
  const porPrefixo = AJUDA.filter((a) => a.rota !== "/" && !a.rota.includes("[") && p.startsWith(a.rota + "/")).sort((a, b) => b.rota.length - a.rota.length)[0];
  return porPrefixo ?? AJUDA[0];
}

/** O alvo está na tela em que o usuário está? (Rota nula = existe em todas.) */
export function alvoEstaAqui(alvo: Alvo, pathname: string): boolean {
  if (alvo.rota === null) return true;
  return ajudaDaRota(pathname).rota === alvo.rota;
}

/** As palavras do app que confundem quem está chegando. */
export const GLOSSARIO: { termo: string; explicacao: string }[] = [
  { termo: "Registro", explicacao: "Um acontecimento na linha do tempo da tarefa: reunião, atividade, decisão, impedimento ou nota." },
  { termo: "Passo", explicacao: "O que ficou combinado de fazer num registro, com responsável e prazo. Os não feitos são os passos em aberto." },
  { termo: "Pendências", explicacao: "A lista de todos os passos em aberto. É uma tela e também um painel na página da tarefa." },
  { termo: "Panorama da IA", explicacao: "O resumo da tarefa feito pelo Copilot: saúde, situação, pendências, riscos, sugestões de passo e a mensagem para o gestor." },
  { termo: "Checklist", explicacao: "O como fazer da tarefa: as etapas que você mesmo segue, na ordem. Não tem responsável nem prazo, e não entra em Pendências." },
  { termo: "Conferida hoje", explicacao: "Você olhou a tarefa e nada mudou. Não cria registro: só faz os avisos de tarefa parada voltarem a contar de hoje." },
  { termo: "Plano de hoje", explicacao: "As tarefas do dia na ordem combinada com o Copilot no Assistente, com o que fazer em cada uma. As tarefas do plano são o foco de hoje." },
  { termo: "Em dia", explicacao: "A tarefa aberta que o Assistente não tem por que perguntar: teve novidade ou Nada mudou há pouco e não tem aviso pendente. O indicador conta quantas das abertas estão assim." },
  { termo: "Hábito", explicacao: "Os dias de trabalho em que você começou e fechou o dia, com ou sem o Copilot. A sequência conta os dias seguidos; fim de semana e folga não quebram." },
  { termo: "Dia fechado", explicacao: "Você fechou o dia no Assistente: as tarefas ficaram atualizadas, o que fica para o próximo dia de trabalho já é foco dele e a daily está pronta para copiar." },
  { termo: "Foco de hoje", explicacao: "As poucas tarefas que você escolheu para o dia. No dia seguinte deixam de ser foco sozinhas." },
  { termo: "Próxima ação", explicacao: "A coisa a fazer agora, escolhida pelo app por uma ordem fixa. Na tela Hoje é o bloco Agora. Você pode dispensar com \"Agora não\"." },
  { termo: "Lembrete de voltar", explicacao: "Uma data para a tarefa voltar a aparecer na tela Hoje e no sino." },
  { termo: "Perfil de uso", explicacao: "Um arranjo do app com nome: o que aparece no menu, nas barras e na tela Hoje. Não muda suas tarefas." },
  { termo: "Rotina", explicacao: "O dia em blocos de horário, com o ponto e o banco de horas." },
];
