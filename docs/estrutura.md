# Estrutura do código

> Parte do contexto do projeto para agentes, tirada do `AGENTS.md` (na raiz) para ele caber na memória de quem trabalha. As regras gerais continuam lá: leia o `AGENTS.md` antes. Aqui, "seção N" quer dizer a seção N do `AGENTS.md`. Este repositório é público: nada de nome da empresa, de sistema interno, de pessoa real ou de dado de trabalho.

Onde fica cada arquivo e o que ele tem. Arquivo novo entra aqui, na pasta dele.

```
app/
  layout.tsx              Provider, Raiz e Shell em todas as páginas; injeta os scripts de tema e aparência no <head>
  template.tsx            entrada animada de cada tela (o Next remonta o template a cada troca de rota)
  globals.css             Tailwind, tokens de cor (claro e escuro), utilitários
  fontes/                 as duas letras do app (Mona Sans e Figtree, .woff2) e as licenças delas (OFL)
  icon.svg                ícone do app (aba e instalação)
  manifest.ts             manifesto para instalar o Nexo pelo navegador
  page.tsx                Hoje (página inicial)
  tarefas/page.tsx        lista de tarefas (grade, lista e quadro)
  tarefas/[id]/page.tsx   página da tarefa + timeline (CardRegistro)
  tarefas/[id]/reuniao/page.tsx  modo reunião: pauta, captura e ata
  categorias/             lista de categorias com a aba Tags (?aba=tags) e página de cada categoria ([id])
  pendencias/page.tsx     passos em aberto
  assistente/page.tsx     Assistente (3.36): começar o dia com o Copilot (o que mudou, um prompt só, prévia) e, depois, o plano de hoje;
                          desde a 3.37, os modos da tela (começar, durante o dia, fim, plano e dia fechado) e o pedido de abrir num momento
  notas/page.tsx          bloco de notas (folhas abertas e arquivadas)
  rotina/page.tsx         rotina: o dia em blocos, o ponto com a hora de sair e o banco de horas
  diario/page.tsx         diário: o que aconteceu dia a dia, com mapa de atividade
  conquistas/page.tsx     conquistas: nível, XP, meta do dia e conquistas (gamificação)
  paginas/page.tsx        documentação: explorador em árvore, abas, página aberta e as visões Quadro e Lista
  radar/page.tsx          radar das frentes: saúde de cada assunto, linha de prazos e status em texto
  perguntar/page.tsx      perguntar ao Copilot (3.33): conversas sobre as tarefas escolhidas, com fontes, resposta em JSON e levar para a tarefa (?c=<conversa>, ?tarefa=<id>, ?q=)
  prompts/page.tsx        estúdio de prompts (3.29, 3.30): lista com busca, tags e ordem, o prompt aberto (EditorDePrompt), galeria de modelos, importar (?p=<id>&modo=, ?p=novo)
  pessoas/page.tsx        pessoas envolvidas e detalhe (?p=Nome)
  links/page.tsx          banco de links e arquivos
  revisao/page.tsx        revisão semanal guiada
  relatorios/page.tsx     relatório do período: prompt para o Copilot, copiar resumo e preparar o 1:1 (sem IA)
  decisoes/page.tsx       decisões de todas as tarefas, por mês (?cat=<id>)
  busca/page.tsx          busca global (?q=)
  configuracoes/page.tsx  dados, aparência, rotina, atalhos
  api/
    estado/      GET   estado do app (configurado? pasta, schema, somente leitura, erro)
    config/      POST  { dataDir }  define a pasta de dados
    dados/       GET   tudo: { tarefas, categorias, links, avisos }
    tarefas/[id] PUT   { tarefa, revEsperada|null }   DELETE → lixeira
    categorias/  PUT   { items, revEsperada }   (lista inteira; removidos vão pra lixeira)
    links/       PUT   { items, revEsperada }
    pessoas/     PUT   { items, revEsperada }   (ids validados por ID_VALIDO, sem repetição)
    times/       PUT   { items, revEsperada }
    notas/       PUT   { items, revEsperada }   (folhas do bloco de notas)
    modelos/     PUT   { items, revEsperada }   (modelos de tarefa)
    paginas/     PUT   { items, revEsperada }   (páginas de conhecimento; atualiza o espelho em markdown/paginas/)
    paginas/historico/ GET ?id=<página> lista as versões guardadas; &v=<versão> devolve uma (só leitura)
    jornada/     PUT   { items, revEsperada }   (rotina e ponto: cada id tem que ser uma data de verdade ou "config")
    assuntos/    PUT   { items, revEsperada }   (falar com: assuntos para a próxima conversa com cada pessoa)
    prompts/     PUT   { items, revEsperada }   (biblioteca de prompts, 3.29; ids validados, removidos vão pra lixeira)
    conversas/   PUT   { items, revEsperada }   (conversas com o Copilot do Perguntar, 3.33; ids validados, removidas vão pra lixeira)
    transcricoes/ GET  as transcrições das páginas de vídeo, para a busca e o Perguntar (só leitura)
    midia/       POST  ?nome=<arquivo>, corpo cru → grava o vídeo em pedaços   GET ?p=<arquivo> ou ?pagina=<id> → toca, com Range
    arquivos/    POST  multipart "arquivo" → { arquivo, nomeArquivo, tamanho }
                 GET   ?p=<caminho relativo>[&baixar=1]  (inline com CSP sandbox; &ver=1 num PDF deixa o próprio app embuti-lo)
    backup/      GET lista (ou ?nome=<backup>: prévia do que mudaria ao restaurar), POST backup manual
    backup/restaurar/ POST { nome }  volta os dados àquele backup (foto do estado atual antes; o que não existia vai para a lixeira)
    importar/    POST  corpo = texto de um nexo-export-*.json → prévia do que entra e do que conflita (só lê);
                       ?aplicar=1&modo=manter|recente|arquivo importa (foto do estado atual antes; nada é apagado)
    verificar/   GET   verificação de integridade dos dados e da pasta (só leitura)
    marca/       GET   marca da pasta (nome, tamanho e data dos arquivos de dados): a interface relê ao voltar o foco se ela mudou (3.27)
    assistente/  PUT   { items, revEsperada }: o que o Assistente guarda (3.44: o plano do dia, o fechamento e a revisão da semana, um item por tipo)
    agente/      GET   o guia curto e as ferramentas, com o esquema de cada uma   POST { ferramenta, argumentos, agente } chama uma ferramenta (3.43: a porta do agente; 403 com a porta desligada)
    agente/atividade/ GET  o interruptor e "O que o agente fez" (?depois=N: o pulso, em memória)   POST { acao: "desfazer", id } | { acao: "ligar" } | { acao: "desligar" } | { acao: "modo", modo } (ligar, desligar e trocar o modo só vindos da tela do app)
    agente/caixa/ GET  a caixa do agente como a tela mostra (3.45: o que espera o dono, o que já foi resolvido e o que o agente fez hoje)
                  POST { acao: "aprovar" | "recusar" | "dispensar", id } | { acao: "responder", id, opcao | texto } | { acao: "aprovar_todas" | "recusar_todas" } (só vindo da tela do app)
    copia-extra/ GET   estado da cópia extra   POST { acao: "definir", dir } | { acao: "agora" } | { acao: "tirar" } (3.27)
    exportar/    GET   JSON completo para download
    exportar/paginas/ POST { ids, formato: pdf|html, juntar, indice, detalhes, diagramas } → HTML ou .zip (3.29, só lê); em pdf, o HTML para o navegador imprimir, um documento por pedido (3.30.1)
    lixeira/     GET lista, POST { arquivo } restaura tarefa
components/
  Provider.tsx            estado global, fetch, fila de gravação, atualizarTarefa(id, fn), toasts
  Raiz.tsx                provedores de interface: tema, confirmação, dicas, toasts, MotionConfig
  Shell.tsx               moldura: barra lateral, barra superior, barra de status, atalhos
  MenuTarefa.tsx          menu de ações da tarefa (botão direito e "...") e useAcoesTarefa()
  MoverEJuntar.tsx        janelas de mover registro para outra tarefa, de mover um passo para outra tarefa (3.46, pedirMoverPasso) e de juntar duas tarefas
  Esperando.tsx           "Esperando quem?": janela, faixa de cobrança (FaixaEspera) e useCobranca()
  Modelos.tsx             modelos de tarefa: janela (ModeloForm), painel de Configurações e pedirModelo()
  Citacoes.tsx            "quem aponta para cá": useCitacoes() e PainelCitacoes
  Criar.tsx               criar de qualquer tela: CriarAqui (montado no Shell), COISAS_PARA_CRIAR e ItensDeCriar (menu da barra lateral)
  criar-evento.ts         pedirCriar(tipo): o pedido de criar, sem importar os formulários
  tags/                   GerenciarTags (aba Tags de /categorias, useTrocarTag), useTags (vocabulário único e inventário) e FiltroDeTags (o botão Tags das listas e LinkDaTag)
  links/                  IconeLink (ícone por tipo e endereço curto), EstadoLink (ícone, selo, seletor e menus do status de um link) e SeletorDeTarefas (as tarefas a que um link, página ou folha serve)
  desfazer.ts             pilha do desfazer (aviso com "Desfazer" e Ctrl Z): oferecerDesfazer(), desfazerUltimo()
  Assuntos.tsx            "falar com": pedirAssunto(), JanelaAssunto (montada no Shell) e PainelFalarCom (detalhe da pessoa)
  AvisosDoSistema.tsx     lembretes críticos como aviso do Windows e o clique na notificação ("nexo:ir")
  Impressao.tsx           folha de impressão da tarefa e da categoria (pedirImpressao) e copiarTarefaEmMarkdown
  VisorDeImagem.tsx       visor de imagem por cima do app (montado no Shell): abrirImagem()
  VisorDeArquivo.tsx      visor de arquivos por cima do app (montado no Shell): abrirArquivo(), aoClicarEmArquivo() e o desenho de cada tipo (PDF, planilha, Word, slides, texto, ZIP, mídia)
  visor/                  TabelaDeDados (a grade da planilha e do CSV: cabeçalhos presos, filtro, célula inteira, copiar)
  useTranscricoes.ts      transcrições dos vídeos pedidas a /api/transcricoes (busca e Perguntar)
  reuniao/                TranscricaoDaReuniao (colar a transcrição, prompt por partes, trazer para a captura)
  useGravacao.ts          gravação automática de título + texto (usada pelas páginas)
  paginas/BaixarPaginas.tsx  janela de baixar páginas (árvore com caixas de pasta, PDF ou HTML, juntas ou separadas, 3.29; a fila de um PDF por página, 3.30.1)
  paginas/baixar.ts       baixar sem tela: pedirBaixarPaginas(ids), useBaixarPaginas(), desenhar os diagramas, salvar (HTML) ou imprimirHtml() (PDF pela janela de imprimir, 3.30.1)
  paginas/                documentação: Explorador (árvore, favoritas, busca, arrastar com três zonas e Alt+setas), Abas, EditorPagina (a página aberta e o sumário), QuadroPaginas, ListaPaginas, MapaDePaginas (quem cita quem), Historico (versões guardadas), MoverPagina (a janela "para dentro de outra página") e pecas (ações, menu com Mover, ícone, estado)
  paginas/video/          página de vídeo: Player (controles próprios), Transcricao (painel sincronizado), VisaoDeVideo (player, anotações, capítulos) e GaleriaDeVideos
  atrasados/              os atrasados aos poucos (4.5): DecidirEmLote (AcoesEmLote, useDecidirEmLote) e useLote (o lote de cinco do dia)
  carga/                  o dia que cabe (4.3): Tempo (SeletorTamanho, TamanhoDoPasso, TempoDoFoco) e CargaDoDia (BarraDaCarga, useCargaDoDia, useReservarFocos)
  jogo/                   gamificação: useJogo (placar e preferências), Celebracao, NivelLateral e pecas (CartaoConquista, Confete; o Anel foi para ui/graficos.tsx na 3.40)
  jornada/                rotina e ponto: FaixaDaSemana (a semana no topo, com o que falta lançar), PainelDaJornada (a hora de sair, o ponto e lançar no lugar), LinhaDoDia (linha do tempo com arrastar), ComoFoi e useDesfecho (4.2: a resposta de cada bloco), MenuDoBloco, VisaoSemana,
                          BancoDeHoras (calendário e tabela do mês) e NumeroDoBanco, LancarDias (em lote, e folga por período), Paineis (hora extra e focos sem horário), situacao (ícone, nome e cor de cada situação do dia), Formularios (bloco, ajustar o ponto, dia padrão, configuração),
                          Ferramenta (ficha da barra superior, avisos, cartão da tela Hoje), pecas (useJornada, usePonto, useMinuto, CampoHora) e, desde a 3.46, useRegistrarBloco.ts (o bloco cumprido vira registro da tarefa)
  editor/                 editor de texto rico: EditorRico (barra, menu "/", imagens) e extensoes (Tiptap, regras de segurança, prévia do diagrama);
                          JanelaSvg (a janela "Desenho SVG": colar o código, ver antes, pedir ao Copilot) e svg.ts (medirDesenho e desenhoParaEnviar, no navegador; 3.31)
  mermaid.ts              desenhar um diagrama Mermaid no navegador (import dinâmico, um de cada vez, guardado por código e tema; 3.29)
  prompts/                estúdio de prompts (3.29; estúdio na 3.30):
                          EditorDePrompt (grava sozinho, modos Usar e Escrever, Melhorar com o Copilot, versões anteriores, baixar),
                          Usar (PainelDeUso: o formulário com um campo de cada tipo, a prévia, copiar; useResolverDoPrompt),
                          Escrever (EditorDeTexto: o texto com os campos destacados, {{ que completa, Inserir campo, Inserir bloco),
                          Campos (PainelDeCampos: tipo, nomes, opções e o resto de cada campo; os que saíram do texto),
                          Galeria (GaleriaDeModelos com a prévia, CriarComCopilot), Importar (ImportarPrompts) e
                          pecas (IconeDoTipo, SeloDoTipo, TextoComCampos, retanguloDoCursor)
  comum.tsx               peças de domínio: Pagina, Secao, StatusBadge, PrioBadge, Modal etc.; desde a 3.46, SinaisCalmos (os motivos de um item: um selo e o resto em texto calmo)
  useLembretes.ts         lembretes ativos e adiar()
  useHoje.ts              dia de hoje que se atualiza sozinho na virada do dia
  TarefaForm.tsx          criar e editar tarefa, aplicarStatus() na tela
  RegistroEditor.tsx      editor de registro com fluxo Copilot
  PromptModal.tsx         copiar prompt / colar resposta genérico
  LinkForm.tsx            link ou arquivo, hrefLink()
  CategoriaForm.tsx       criar e editar categoria
  CardTarefa.tsx          cartão de tarefa (grade, quadro e categorias)
  ui/                     kit genérico no padrão Shadcn sobre Radix (seção 13); ui/flutuante.tsx é a lista presa a um campo, desenhada por cima de tudo; ui/graficos.tsx (3.40) são os dados desenhados: Anel (com partes), AnelMini, Unidades e BarraEmPartes; ui/desenhos.tsx (3.41) são os doze desenhos das telas vazias (Desenho, DESENHOS), com as cores nas classes d-* do globals.css; desde a 3.42, a caixa de concluir de ui/controles.tsx solta a onda do visto e as formas de ui/graficos.tsx enchem ao entrar (data-enche)
                          (sugestões de CampoChips e CampoSugestoes, menu "/" do editor), e haListaFlutuanteAberta() para o Esc da janela e do balão
  shell/                  moldura: Novidades (o que há de novo), Lateral (navegação e seções), BarraSuperior, Ferramentas (agenda, foco, anotar rápido, menu Mais),
                          Acompanhar (abas das telas de acompanhar, última aba, revisão atrasada),
                          SessaoFoco (cronômetro e registro), Personalizar (painel), Aparencia (controles de tema, cor, cantos...),
                          Paleta, Sino, Logo, Telas, navegacao
  hoje/                   tela Hoje: horizonte do dia (Horizonte.tsx e ceu.ts, 4.0) e o dia numa lista só (4.4): ProximaAcao (Agora), Depois (o trilho),
                          FocoHoje (a linha de uma tarefa e o convite), SeSobrarTempo, Resto (as listas recolhidas e FeitoHoje), useListaDoDia,
                          CapturaRapida, Laterais (progresso, aguardando, bloqueadas), Semana, ReunioesDeHoje (Pauta e Participantes; o painel é do Assistente)
  rotina/                 ComecarDia (4.5; antes "Planejar o dia"): o ritual em 3 etapas (EtapaAtras, EtapaFocos ou EtapaComOCopilot, EtapaPronto), Jeito (com ou sem o Copilot), abrir (abrirComecarDia, abrirFecharDia) e FecharDia (o que saiu, o que fica, daily; useEncerrarDia)
  tarefas/                lista de tarefas: filtros (e visões salvas), grade, lista, quadro (Kanban), ComboCategoria (campo e ListaDeCategorias, com "Criar"), criar (useCriarTarefa), Lote (seleção e ações em lote, com tags), Visoes
  tarefa/                 página da tarefa: propriedades, timeline, passos, Copilot, lateral, Dependencias, Referencias (painel "Links e documentos", useTrava e FaixaTravas),
                          Checklist (o checklist próprio da tarefa), ColarEmail (janela de colar um e-mail no registro) e Panorama (cartão da lateral, janela com as partes e gerar com prévia);
                          Texto.tsx (TextoRico) desenha Markdown; Diagrama.tsx desenha o bloco de código mermaid na leitura (3.29);
                          Timeline.tsx (a linha do tempo, com os cards que recolhem e os ícones do que têm dentro) e ExibicaoDaLinha.tsx (o botão e o balão de como mostrar os registros; 3.31);
                          Passos.tsx (3.34: um passo editável no lugar, com o texto, o responsável e o menu; o campo de passo solto e os descartados do registro) e PassosRepetidos.tsx (3.19)
  assistentes/            assistentes do Copilot (3.35): Janela (JanelaDoAssistente: a janela comum, com copiar o prompt, colar a resposta e a prévia;
                          GrupoDaPrevia, ItemDaPrevia, MotivoDoCopilot, useMarcadas, useAplicarEmTarefas; desde a 3.36, PassosDoCopilot e PreviaDoAssistente, as duas metades fora da janela), Limpar (JanelaLimpar), Destravar (JanelaDestravar),
                          Semana (JanelaSemana, JanelaPlano, usePlanoDaSemana), Quebrar (JanelaQuebrar), Revisao (JanelaRevisao: revisar a semana, 3.38), evento.ts (pedirAssistente) e
                          Assistentes (o anfitrião, montado no Shell, que abre a janela pedida de qualquer tela)
  agente/                 porta do agente (3.43): PainelAgente (a aba Agente de Configurações: o interruptor, os avisos, o texto para colar na conversa
                          com o agente, a configuração de MCP, a lista "O que o agente fez", com Desfazer, e desde a 3.45 o seletor "O agente grava direto / só propõe")
                          e CaixaDoAgente (3.45: useCaixaDoAgente, ItensDaCaixa, AcoesDeTodas, FeitoHoje, BlocoDoAgente (o bloco da tela Hoje) e PainelDaCaixa ("Esperando você"))
  assistente/             tela Assistente (3.36, 3.37): FluxoDoDia (as três etapas nos três momentos do dia: o que mudou, levar ao Copilot, conferir e aplicar;
                          até a 3.36 era o ComecarODia), Etapa (a caixa de uma etapa, Opcao, ListaCurta), Previa (AtualizacoesDaPrevia e PlanoDaPrevia: o plano de hoje,
                          o resto do dia com o que sai do plano, ou o próximo dia com a daily), PlanoDeHoje (o plano aplicado: próxima ação, "Aconteceu uma coisa?",
                          cada tarefa com o que fazer, o horário, os passos e "Contar novidade"; o que ainda pede atualização; a daily pronta), Deixado
                          (DeixadoNoFechamento: "Você deixou para hoje", na manhã seguinte; useCopiarDailyDoFechamento), DiaFechado (o dia fechado: resumo,
                          para amanhã, daily; useDailyDoDiaFechado) e plano.ts (usePlanoDoDia, useRascunhoDoDia, useFechamentoDoDia, pedirMomentoDoDia)
                          desde a 3.38: Habito (PainelDoHabito, BarraEmDia, SeloEmDia, LinhaDaRevisao: o "em dia", o mapa das últimas semanas (3.40; até a 3.39, a grade dos dias) e a sequência) e useHabito.ts (até a 3.38 era habito.ts; useMarcarDia, useEmDia, useHabito, useRevisaoDaSemana)
  perguntar/              conversa com o Copilot (3.33): TelaPerguntar (a tela: lista, conversa, colar com Ctrl V em qualquer lugar),
                          Compositor (o campo, Enter manda, OQueVai: as fontes e o prompt), Contexto (BarraDoContexto: as tarefas da conversa),
                          Mensagens (BolhaDaPergunta, BolhaDaResposta, BolhaPendente com os três passos), ListaDeConversas, Comecar (ComecarConversa),
                          LevarParaTarefa (a prévia do registro que vai para a linha do tempo) e pecas (SeloDaFonte, FonteCitadaChip, SeloConfianca, AvatarCopilot)
  pendencias/             tela de pendências: agrupamento e linhas (LinhaPendencia: o passo editável na linha; GrupoPendencias: o grupo, com "Adicionar passo" no pé, 3.34, e o teto de linhas, 4.5; Selecao: escolher vários e a barra de lote, 4.5)
  notas/                  bloco de notas: EditorNota (grava sozinho) e OrganizarNota (prompt, JSON, prévia, aplicar)
  categorias/             cartões de categoria, emblema, ações e Escolher (useCriarCategoria, SeletorCategoria: escolher criando a que falta)
  pessoas/                lista e detalhe de pessoas e times
    AbasPessoas.tsx       alternância Pessoas | Times
    ListaPessoas.tsx      aba Pessoas: cadastradas e nomes sem cadastro
    ListaTimes.tsx        aba Times: cartões com cor, responsáveis e membros
    DetalhePessoa.tsx     página da pessoa (?p=Nome): ajuda, times, passos, histórico
    DetalheTime.tsx       página do time (?time=id): responsáveis, membros, tarefas
    PessoaForm.tsx        cadastrar/editar pessoa
    TimeForm.tsx          cadastrar/editar time
    ImportarPessoas.tsx   assistente do Outlook (colar, CSV, vCard)
    ListaPassos.tsx       passos em aberto com a pessoa ou o time, marcáveis
    SeletorMultiplo.tsx   seleção múltipla com busca (chips + popover)
    SeletorCor.tsx        bolinhas de cor do time
    SemCadastro.tsx       "Sem cadastro: + Fulano" embaixo de um campo de participantes e useCadastrarPessoa()
    pecas.tsx             links, etiquetas, avatares, ações e menus
    dados.ts              reexporta lib/pessoas.ts com os nomes antigos
  busca/                  campo de busca e filtro
  revisao/                cartão da revisão semanal e contas do retrato; ComOCopilot (3.38: RevisaoComOCopilot, a última revisão da semana guardada, na abertura da tela)
  configuracoes/          painéis de dados (pasta, backups com restauração, saúde dos dados, lixeira), de preferências e Notificacoes (avisos do Windows)
lib/
  tipos.ts                tipos, normalização e helpers (servidor e cliente)
  armazenamento.ts        TODO acesso a disco (só servidor)
  migracoes.ts            SCHEMA_APP e MIGRACOES
  acoes.ts                transformações puras da tarefa (aplicarStatus, comFoco, comLembrete...); desde a 3.46, comRegistroDoBloco e blocoRegistrado (o bloco cumprido da rotina que vira registro)
  lista-do-dia.ts         o dia numa lista só (4.4): listaDoDia (Agora sai, Depois na ordem da hora, Se sobrar tempo, de olho) e feitoNoDia
  lembretes.ts            motor de lembretes (função pura sobre os dados)
  preferencias.ts         usePref() e useRotina() (localStorage com prefixo nexo:)
  aparencia.ts            aparência escolhida (cor de destaque da lista ou livre, tons neutros, escuro profundo, cantos, letra, movimento, lateral, fundo), temas prontos e o script do <head>
  tela-hoje.ts            a tela Hoje sob medida: blocos escondidos, ordem dos painéis e das listas recolhidas e o nome da saudação (useTelaHoje)
  personalizacao.ts       levar a personalização para outro computador: textoDaPersonalizacao e lerPersonalizacao (funções puras)
  moldura.ts              barra lateral e barra superior do jeito do usuário: useMoldura(), useRecentes(), abrirPersonalizar()
  prompts.ts              prompts do Copilot e parser da resposta
  rascunhos.ts            rascunho automático do editor de registro, texto pendente das folhas e dos prompts, valores preenchidos dos prompts, reunião em andamento, o que foi escrito no Destravar (3.35) e o que foi contado ao começar o dia (3.36) (localStorage, só cliente)
  paginas.ts              documentação: árvore de páginas, ordem de leitura, sumário, busca por seção, modelos de página (funções puras)
  grafo.ts                mapa das páginas: montarGrafo (nós e ligações), disporGrafo (posições, determinístico) e vizinhosDe (funções puras)
  fechamento.ts           fechamento do dia e daily: montarFechamento, dailyDoFechamento, dailyDaManha, proximoDiaDeTrabalho (funções puras)
  dependencias.ts         dependências entre tarefas: dependenciasDe, quemDependeDe, criaCiclo, comDependencia, destravouEm (funções puras)
  recorrencia.ts          tarefas que se repetem: ocorrenciaDevida, proximaOcorrencia, comOcorrenciaAtendida, textoDaRepeticao (funções puras)
  assuntos.ts             falar com: assuntosCom, contagemPorPessoa, assuntoNovo, comAssuntoResolvido (funções puras)
  diff.ts                 comparação de versões: diffDeTexto (linhas e palavras), comTrechosRecolhidos (função pura)
  notificar.ts            avisos do Windows pelo navegador: preferência, permissão e notificar() (só cliente)
  horizonte.ts            horizonte do dia (4.0): o céu de cada hora, sol e lua, o pedaço do dia que o fio mostra, a régua e o desenho da crista (funções puras)
  jornada.ts              rotina e ponto: contarPonto (hora de sair, trabalhado, saldo), resumoDoPlano (hora extra), blocoNoInstante, avisosDoMinuto, bancoDeHoras e as mudanças no dia (funções puras)
  transcricao.ts          transcrição de vídeo: lerTranscricao (VTT, SRT, texto com tempos), falaNoInstante, emTrechos, busca e promptDoVideo (funções puras)
  biblioteca-prompts.ts   estúdio de prompts: variáveis {{assim}} e os campos com tipo (inferirVariavel, camposDoPrompt, preencherPrompt,
                          pedacosDoPrompt, marcasDoTexto, renomear, extrairOpcoesDoTexto), BLOCOS_DE_PROMPT, conferirPrompt (boas práticas),
                          promptMelhorar/lerMelhoria, promptCriar/lerPromptCriado, arquivoDePrompts/lerArquivoDePrompts, versões, ordem e busca,
                          MODELOS_DE_PROMPT (funções puras)
  mermaid.ts              diagramas Mermaid: ehMermaid, diagramasDoMarkdown, svgAceitavel, svgComTamanho, mensagemDoErro, MODELOS_DE_DIAGRAMA (funções puras)
  exportar-paginas.ts     baixar páginas: lerPedidoDeExportacao, paginasParaBaixar, nomeDeArquivo, caminhosNoZip, documentoHtml, documentosDoPedido (funções puras)
  perguntar.ts            perguntar ao Nexo: buscarFontes, fontesDasTarefas, fontesDeNovo, promptPergunta, ligarFontes, paginaDaResposta, normalizarConsulta (funções puras)
  conversa.ts             conversa com o Copilot (3.33): montarTurno (o prompt de cada pergunta), lerRespostaDaConversa (o JSON colado, tolerante),
                          comPergunta, comResposta, registroDaResposta, tarefaSugeridaParaLevar, grupos e busca da lista, rascunhos da tela (funções puras)
  integridade.ts          verificação de integridade: verificarIntegridade(dados, inventário da pasta) (função pura)
  radar.ts                radar das frentes: montarRadar (saúde, números, movimento, prazos, espera média) e textoDoRadar (função pura)
  decisoes.ts             registro de decisões: decisoesDe, filtrarDecisoes, decisoesPorMes, textoDasDecisoes (funções puras)
  copilot.ts              o limite do Copilot: partesDoPrompt (prompt em partes dentro do teto), tamanhoDaParte (transcrições) e os limites oferecidos (funções puras)
  posicao-da-lista.ts     onde uma lista presa a um campo abre: embaixo ou em cima, com a altura que cabe na janela (posicaoDaLista, função pura)
  panorama.ts             panorama da tarefa: promptPanorama, lerPanorama (JSON, títulos, livre), panoramaEmMarkdown, textoDoPanorama, comPanorama, comPassoDoPanorama; desde a 3.34, os códigos dos passos no prompt (apelidosDosPassos, refDosPassos), ligarPassos, passoDaRef, oQueFalta e sugestoesNaTela (funções puras)
  passos.ts               passos da tarefa: sem repetição (3.19: passosRepetidos, separarPassosNovos, comPassoJuntado, comPassoSeparado), mexidos no lugar (3.34: comPassoEditado, comPassoDescartado, comPassoRestaurado, comPassoAvulso) e levados para outra tarefa (3.35: comPassoMovido); funções puras; desde a 3.46, moverPasso (o passo vai para outra tarefa)
  agente.ts               porta do agente (3.43), só regras: FERRAMENTAS (o catálogo: nome, descrição, parâmetros e a função pura de cada uma), lerArgumentos (o que o agente
                          manda é entrada não confiável), executarFerramenta (devolve o Efeito: a resposta e o que gravar), esquemaDosParametros (JSON Schema),
                          manifestoDasFerramentas, GUIA_DO_AGENTE, ErroDoAgente, dataDoAgente, COLECOES_DO_AGENTE, VERSAO_DA_PORTA
  guardado.ts             o que o Assistente guarda na pasta (3.44, assistente.json): guardadoDe, comGuardado e maisNovo (entre a pasta e o espelho do navegador, o mais novo);
                          funções puras. As ferramentas do dia, da rotina, do ponto, das pessoas e dos times (3.44) estão em agente.ts
  agente-servidor.ts      porta do agente, lado do servidor (3.43): chamarFerramenta (lê a pasta, roda, grava pela fila com rev, guarda a foto de antes e anota a ação),
                          desfazerAcao, atividadeDoAgente e pulsoDoAgente (o contador em memória que a tela aberta consulta); desde a 3.45, o modo em que o agente só propõe
                          (estadoCombinado, a proposta guardada com os ids combinados), caixaParaATela e resolverNaCaixa (aprovar, recusar, responder, dispensar)
  caixa.ts                a caixa do agente (3.45, caixa.json), só regras: pendentesDaCaixa, propostasPendentes, resolvidosDaCaixa, comItemResolvido, comErroNoItem, caixaPodada,
                          comoPedido (o resumo no infinitivo) e detalhesDaProposta (os argumentos em texto, para "O que vai ser gravado"); funções puras
  assistente.ts           peças comuns dos quatro assistentes do Copilot (3.35): lerRaiz (acha o JSON colado e confere o "nexo"), codigo, refDosIds, linha, paragrafo, lista, dataValida (funções puras)
  limpeza.ts              limpar pendências (3.35): passosParaLimpar, promptLimpeza, lerLimpeza (juntar, reescrever, descartar, já feito), comLimpeza, resumoDaLimpeza
  destravar.ts            destravar (3.35): promptDestravar, lerDestravar, comDestravado (etapas no checklist, passos e o registro "Destravar: ..."), assuntosDoDestravar
  semana.ts               planejar a semana (3.35): diasParaPlanejar, promptSemana, lerSemana, comFocoPlanejado, planoAplicado, normalizarPlanoDaSemana, doPlano, textoDoPlano
  quebrar.ts              quebrar a tarefa (3.35): promptQuebrar, lerQuebra, quebraDaTarefa (as tarefas novas, os passos movidos e o que muda na original)
  dia.ts                  os momentos do dia do Assistente (3.36, 3.37): oQueConferir (o que parece desatualizado, sem IA), oQuePerguntar (por momento), promptDia, lerDia, comAtualizacaoDoDia, comFocoDoPlano, semFocoDeHoje, planoAplicado, replanejamento, planoRefeito, normalizarPlanoDoDia, situacaoNoPlano, textoDoPlanoDoDia (funções puras)
  fechar-dia.ts           o fechamento do dia com o Copilot (3.37): fechamentoAplicado, normalizarFechamentoDoDia, diaFechado, fechamentoDeAntes, itensDeixados, planoDoFechamento (a manhã seguinte), textoDaDailyDoCopilot (funções puras)
  lancamentos.ts          Rotina (4.1): situacaoDoDia e diasParaLancar (o que falta lançar), saidaPara/entradaPara e cenariosDeSaida (a hora de sair), horarioHabitual, lançar em lote, folga por período, copiar e deslocar o plano, semanasDoMes, textoDoMes e csvDoMes (funções puras)
  atrasados.ts            os atrasados (4.5): atrasadosDe, loteDoDia (cinco por dia), situacaoDoAtraso, mudancasEmLote, diasParaEspalhar, normalizarLote
  carga-do-dia.ts         o dia que cabe (4.3): cargaDoDia, fraseDaCarga, encaixarFocos, tempoDoFoco, tamanhoDosPassos, metaDosFocos, passoQueCabe
  desfecho.ts             como foi cada bloco (4.2): situacaoDoBloco, blocosSemResposta, planoDoDesfecho (fiz, continuar, não deu e para onde vai), planejadoEFeito, paraOndeFoi
  feriados.ts             feriados nacionais do Brasil por conta (4.1): pascoa, feriadosDoAno, feriadoEm
  habito.ts               manter o hábito (3.38): comDiaMarcado (as marcas planejouEm e fechouEm do dia da jornada), diaDeTrabalho, sequenciaDoHabito, ritmoDosDias, mapaDoHabito (3.40: as últimas semanas, dia a dia), contarNoPeriodo, habitoDosDias (funções puras; o "em dia" é emDia() de dia.ts)
  revisao-semana.ts       revisar a semana com o Copilot (3.38): periodoDaRevisao, promptRevisao, lerRevisao, comSugestaoDaRevisao, revisaoAplicada, normalizarRevisaoDaSemana, revisaoVale, textoDaRevisao, paginasComARevisao (a página da semana dentro de "Revisões da semana")
  tempo-status.ts         tempo em cada status: tempoPorStatus (dos marcos, com o que é estimado) e mediaDeEspera (funções puras)
  resumo-periodo.ts       resumo de um período sem IA: resumoDoPeriodo, textoDoResumo, textoDoUmAUm (funções puras)
  reuniao.ts              modo reunião: montarPauta, normalizarReuniao, registroDaReuniao, comReuniao, textoDaPauta, textoDaAta (funções puras)
  notas.ts                bloco de notas: promptNotas, interpretarNotas (leitor do JSON da IA) e aplicação das propostas
  texto-rico.ts           Markdown → árvore saneada (analisarMarkdown), paraTextoPlano, regras de imagem, de link, de destaque e de anexo
  realce.ts               cores do bloco de código na leitura (realce próprio, sem biblioteca)
  ligacoes.ts             quem cita quem: índice de citações a partir dos links internos (função pura)
  tags.ts                 tags: inventário das cinco coleções, troca em lote (planoDaTroca, comPlano), tags parecidas (funções puras)
  checklist.ts            checklist próprio da tarefa: itensDoTexto, comItensNoChecklist, comItemAlternado, comItemEditado, comItemMovido, semItemDoChecklist, progresso e os textos para fora (funções puras); desde a 3.46, comItemViradoPasso
  email.ts                colar um e-mail num registro ou numa tarefa nova: lerEmail (cabeçalho do Outlook), dataDoEmail, pessoasDoCampo, textoComoMarkdown, comEmailNoRegistro, registroDoEmail, resumoDoEmail (funções puras)
  importar-dados.ts       importar um arquivo exportado: lerExportacao, previaDaImportacao, planoDaImportacao, colecaoComPlano, os três modos de conflito (funções puras)
  links.ts                links e documentos como material de trabalho: um link em várias tarefas, status, trava, páginas e folhas ligadas (funções puras)
  svg.ts                  desenho SVG no texto (3.31): pareceSvg (o que colado conta como desenho), prepararSvg (recusa o que não é um SVG inteiro e <!ENTITY>, ajusta xmlns e tamanho), nomeDoDesenho, promptDesenhoSvg (funções puras)
  linha-do-tempo.ts       linha do tempo recolhível (3.31): a preferência (normalizarExibicaoDaLinha), quem está aberto (estaAberto, formaDoRegistro, escolhasDeTodos, contarAbertos), o que o registro tem dentro (conteudoDoRegistro, indicadoresDoRegistro, descricaoDoConteudo) e trechoDoRegistro (funções puras)
  visor.ts                visores: o que eles aceitam mostrar (só anexo do app), o jeito de ver cada tipo de arquivo (jeitoDeVer), tetos de tamanho, degraus do zoom (funções puras)
  zip.ts                  leitor de ZIP feito em casa (índice, descompactação com teto), o mínimo de XML para os arquivos do Office e, desde a 3.29, escreverZip e crc32 (funções puras)
  planilha.ts             ler planilha para mostrar: lerXlsx, lerTabelaDeTexto (CSV e TSV), números e datas do Excel, busca e cópia (funções puras)
  documento.ts            ler o texto de um .docx (blocos) e de um .pptx (slides) (funções puras)
  jogo.ts                 gamificação: calcularJogo (XP, nível, meta do dia, conquistas), função pura sobre os dados
  diario.ts               diário: eventos por dia, mapa de atividade, sequência e texto para copiar (função pura)
  espera.ts               esperando quem: as esperas da tarefa (esperasDe, uma ou várias pessoas, 3.32), dias, a mais antiga, resumos e mensagem de cobrança
  modelos.ts              modelos de tarefa: passosDoTexto, checklistDoTexto, modeloDaTarefa, registroDosPassos, checklistDoModelo
  pessoas.ts              diretório unificado (cadastradas + nomes soltos), pessoasDaCategoria, nomesConhecidos
  importar-pessoas.ts     importador do Outlook sem API (colagem, CSV, vCard, ANSI) e compararComCadastro
  markdown.ts             espelho .md de cada tarefa
  resposta.ts             tratar(): erro → 409 (conflito), 423 (somente leitura), 500
  origem.ts               quem pode falar com o servidor (Host, Sec-Fetch-Site, Origin): a regra do proxy.ts e de recusaDaRota() nas rotas de envio
  animacoes.ts            presets do motion (suave, mola, lista, subir...)
  tema.ts                 script que aplica o tema antes da primeira pintura
  utils.ts                cn() (junta classes do Tailwind; desde a 3.39, elevado e elevado-alto são do grupo de sombra)
proxy.ts                  segurança das telas e da API, menos as três rotas de envio (ver seção 10)
postcss.config.mjs        Tailwind CSS v4 via @tailwindcss/postcss
components.json           configuração do kit Shadcn (estilo, aliases)
next.config.ts            configuração do Next.js
scripts/                  instalação/atualização sem git (seção 9)
  baixar-nexo.sh          instalador do Git Bash pela rede (pacote, API ou lista embutida); os blocos COMUM e MANIFESTO são gerados
  nexo-offline.sh         instalador do Git Bash sem rede, com o projeto embutido (gerado inteiro, não edite)
  instalar-nexo.ps1       instalador do PowerShell
  gerar-scripts-de-copia.sh  monta os dois scripts do Git Bash a partir do HEAD; --check confere, --commit faz o commit
  nexo.mjs                o Nexo pela linha de comando, para um agente de IA (3.43): node scripts/nexo.mjs <ferramenta> --parametro valor (ou --json), estado,
                          ferramentas, e "mcp" (servidor MCP por stdio). Sem dependência; fala só com /api/agente do Nexo aberto nesta máquina (npm run nexo)
  copia/comum.sh          a parte de CLI comum aos dois instaladores do Git Bash (colada neles pelo gerador)
  copia/offline.modelo.sh o modelo do nexo-offline.sh
.githooks/pre-push        barra push para a main com os scripts de cópia velhos (ligar: git config core.hooksPath .githooks)
testes/documentacao.test.mjs testes da documentação para agentes: o AGENTS.md abaixo do teto, o mapa apontando para arquivos e seções que existem, cada teste descrito aqui
testes/rodar-testes.mjs   o "npm test": roda todos os testes/*.test.mjs (alguns ao mesmo tempo) e diz quais falharam; npm test -- <nome> roda só alguns
testes/api.sh             testes de fumaça da API e da segurança
testes/copia.test.sh      testes dos scripts de cópia sem git (bash testes/copia.test.sh, sem rede)
testes/e2e.cjs            teste ponta a ponta da interface (Playwright para Node)
testes/semear.mjs         cenário de demonstração numa pasta de dados vazia e descartável (--so-pessoas: só pessoas e times)
testes/pessoas.test.mjs   testes das funções puras de pessoas e do importador (node testes/pessoas.test.mjs)
testes/notas.test.mjs     testes do prompt e do leitor de JSON do bloco de notas (node testes/notas.test.mjs)
testes/aparencia.test.mjs testes da personalização (cor livre, temas prontos, tela Hoje, código colado) e do script do <head> com valores hostis (node testes/aparencia.test.mjs)
testes/diario.test.mjs    testes do Diário, de "esperando quem", dos modelos e da sessão de foco (node testes/diario.test.mjs)
testes/texto-rico.test.mjs testes do leitor de Markdown: formatação, HTML, imagens de fora, links (node testes/texto-rico.test.mjs)
testes/jogo.test.mjs      testes da gamificação: XP, níveis, meta do dia, conquistas (node testes/jogo.test.mjs)
testes/ligacoes.test.mjs  testes dos links internos e das citações (node testes/ligacoes.test.mjs)
testes/reuniao.test.mjs   testes do modo reunião (node testes/reuniao.test.mjs)
testes/perguntar.test.mjs testes de "Perguntar ao Nexo" (node testes/perguntar.test.mjs)
testes/conversa.test.mjs  testes da conversa com o Copilot: prompt de cada pergunta, leitura do JSON colado, registro levado para a tarefa, lista e rascunhos
testes/radar.test.mjs     testes do Radar das frentes (node testes/radar.test.mjs)
testes/integridade.test.mjs testes da verificação de integridade (node testes/integridade.test.mjs)
testes/paginas.test.mjs   testes da árvore de páginas, do sumário, da busca e dos modelos (node testes/paginas.test.mjs)
testes/grafo.test.mjs     testes do mapa das páginas (node testes/grafo.test.mjs)
testes/atrasados.test.mjs  testes dos atrasados aos poucos (4.5): o lote do dia e a ordem dele, o que conta como decidido, os antigos à parte, espalhar por dias de trabalho e cada decisão em lote
testes/carga-do-dia.test.mjs  testes da carga do dia (4.3): capacidade, compromissos, de onde vem o tempo de cada foco, o que deixar, encaixar na rotina, meta dos focos e os campos novos (node testes/carga-do-dia.test.mjs)
testes/desfecho.test.mjs  testes do "como foi?" (4.2): situação de cada bloco, fiz, continuar, não deu, remarcar sem repetir e planejado e feito (node testes/desfecho.test.mjs)
testes/lancamentos.test.mjs testes da Rotina replanejada (4.1): feriados, dias sem lançar, hora de sair nos dois sentidos, lançar em lote e desfazer, folga por período, plano copiado e deslocado, mês em texto e em CSV (node testes/lancamentos.test.mjs)
testes/jornada.test.mjs   testes da rotina, do ponto e do banco de horas (node testes/jornada.test.mjs)
testes/lembretes.test.mjs testes do motor de lembretes e do agrupamento por tarefa (node testes/lembretes.test.mjs)
testes/fechamento.test.mjs testes do fechamento do dia, da daily e da transcrição no modo reunião
testes/dependencias.test.mjs testes de dependências, repetição de modelos e "falar com"
testes/versoes.test.mjs   testes da comparação de versões, do vídeo no Perguntar e das preferências novas
testes/lista-do-dia.test.mjs  testes da lista do dia (4.4): cada tarefa uma vez, a ordem da hora, a hora sugerida, o que vence hoje, o que sobra e o feito
testes/links.test.mjs     testes dos links em várias tarefas (e do campo antigo), do status, da trava, dos lembretes de chamado, do link interno para folhas e da lista do "#"
testes/visor.test.mjs     testes do visor de imagem (node testes/visor.test.mjs)
testes/tags.test.mjs      testes das tags: inventário, renomear, juntar e tirar com a volta, parecidas (node testes/tags.test.mjs)
testes/checklist.test.mjs testes do checklist da tarefa (node testes/checklist.test.mjs)
testes/passos.test.mjs    testes dos passos sem repetição e do passo mexido no lugar: editar, descartar, restaurar e passo solto (node testes/passos.test.mjs)
testes/perfis.test.mjs    testes dos perfis de uso (node testes/perfis.test.mjs)
testes/proxima-acao.test.mjs testes da próxima ação (node testes/proxima-acao.test.mjs)
testes/decisoes.test.mjs  testes do registro de decisões (node testes/decisoes.test.mjs)
testes/tempo-status.test.mjs testes do tempo em cada status e da média de espera (node testes/tempo-status.test.mjs)
testes/resumo-periodo.test.mjs testes do resumo do período e do roteiro do 1:1 (node testes/resumo-periodo.test.mjs)
testes/panorama.test.mjs  testes do panorama da tarefa (node testes/panorama.test.mjs)
testes/assistentes.test.mjs  testes dos quatro assistentes do Copilot (3.35): prompt, leitura do JSON colado e o que cada um grava, mais o passo movido e o plano da semana (node testes/assistentes.test.mjs)
testes/dia.test.mjs       testes dos momentos do dia do Assistente (3.36, 3.37): o que conferir e o que perguntar, os três prompts, a leitura do JSON colado, o que é gravado em cada tarefa, o plano de hoje, o plano refeito, o fechamento e a manhã seguinte (node testes/dia.test.mjs)
testes/classes.test.mjs  testes de cn() com as sombras de cartão (3.39): elevado e elevado-alto entram no grupo de sombra do tailwind-merge, então shadow-none depois de elevado tira a sombra (node testes/classes.test.mjs)
testes/nomes-de-arquivo.test.mjs testes dos nomes de arquivo (3.38.1): nenhum caminho se repete quando maiúsculas não contam, e na mesma pasta dois arquivos de código não têm o mesmo nome sem a extensão, porque no Windows o import acharia o errado (node testes/nomes-de-arquivo.test.mjs)
testes/guardado.test.mjs  testes do que o Assistente guarda na pasta (3.44): comGuardado, guardadoDe, maisNovo (pasta contra o espelho do navegador, empate, o que foi tirado),
                          o normalizador do item e a coleção no export (node testes/guardado.test.mjs)
testes/pontas-do-backlog.test.mjs  testes da 3.46: moverPasso (mover, juntar no destino, recusas), comItemViradoPasso, comRegistroDoBloco e blocoRegistrado, o registroId do bloco,
                          sinaisDeConferir e as ferramentas mover_passo e checklist com virar_passo (node testes/pontas-do-backlog.test.mjs)
testes/caixa.test.mjs     testes da caixa do agente (3.45): o normalizador do item, pendentes e resolvidos, a poda, comoPedido, os detalhes da proposta, os ids combinados (comIdsCombinados),
                          perguntar_ao_dono (opções, chamada pronta conferida a seco, pergunta repetida), caixa_de_entrada e aplicarEfeito (node testes/caixa.test.mjs)
testes/agente.test.mjs    testes da porta do agente (3.43): o catálogo (nomes, descrições, nada de apagar), o esquema, a leitura dos argumentos (tipos, tetos, listas fechadas,
                          parâmetro desconhecido), cada ferramenta como função pura (sem mudar o que recebe), o passo que não se repete, o panorama, viaAgente e a linha de comando
testes/acabamento.test.mjs testes do acabamento (3.42): toda marca data-enche tem regra e keyframe, a onda e o encher saem no movimento sutil, nada em laço, as listas de passos em aberto usam LinhaDePasso e o clique grava na hora (node testes/acabamento.test.mjs)
testes/desenhos.test.mjs testes dos desenhos das telas vazias (3.41): toda classe d-* usada está no globals.css, nenhuma cor escrita no desenho, todo desenho="..." de uma tela existe e nenhum desenho ficou sem uso (node testes/desenhos.test.mjs)
testes/horizonte.test.mjs testes do horizonte do dia (4.0): os seis céus, letra clara ou escura, sol e lua, a janela do fio, a régua e o caminho da crista (node testes/horizonte.test.mjs)
testes/habito.test.mjs    testes do hábito (3.38): a marca do dia, o que quebra a sequência, a grade dos dias, o mapa das semanas (3.40), a contagem do período, o "em dia" e as conquistas (node testes/habito.test.mjs)
testes/revisao-semana.test.mjs testes da revisão da semana com o Copilot (3.38): o prompt, a leitura do JSON colado, as recusas, a sugestão que vira passo, a revisão guardada e a página (node testes/revisao-semana.test.mjs)
testes/copilot.test.mjs   testes do limite do Copilot e do prompt em partes (node testes/copilot.test.mjs)
testes/posicao-da-lista.test.mjs testes de onde uma lista presa a um campo abre (embaixo, em cima, altura que cabe, nunca some)
testes/listas.cjs         listas de seleção que aparecem inteiras: abre cada tela e janela em 1366x768, abre cada seletor, menu, balão, campo com
                          sugestão e menu do editor, e confere que a lista está dentro da janela, sem nada por cima, com opções à vista, que rola
                          com a roda do mouse e que o Esc fecha só a lista (NEXO_URL=... node testes/listas.cjs, servidor de teste com o cenário de semear.mjs)
testes/auditoria.cjs      auditoria visual das telas nos dois temas (NEXO_URL=... node testes/auditoria.cjs, servidor de teste com o cenário de semear.mjs)
testes/exemplo.test.mjs   testes dos dados de exemplo (node testes/exemplo.test.mjs)
testes/ajuda.test.mjs     testes da ajuda de cada tela e dos primeiros passos (node testes/ajuda.test.mjs)
testes/email.test.mjs     testes de colar um e-mail num registro (node testes/email.test.mjs)
testes/importar.test.mjs  testes de importar um arquivo exportado (node testes/importar.test.mjs)
testes/arquivos.test.mjs  testes dos leitores de arquivo: ZIP (inclusive cortado e "zip bomba"), XLSX, CSV, DOCX, PPTX e o jeito de ver cada tipo
testes/zip-de-teste.mjs   monta na memória ZIP, XLSX, DOCX, PPTX e PDF de exemplo para os testes (independente do escreverZip do app, para um conferir o outro)
testes/svg.test.mjs       testes do desenho SVG: o que conta como SVG colado, o que é recusado (cortado, <!ENTITY>, outro formato), os ajustes (xmlns, tamanho do viewBox), o título, o nome do arquivo e o prompt (node testes/svg.test.mjs)
testes/esperas.test.mjs   testes das várias esperas da tarefa (3.32): dado antigo, versão antiga mexendo só na primeira, ids, a lista do formulário, cobrar, receber, sair de aguardando, juntar e os textos (node testes/esperas.test.mjs)
testes/linha-do-tempo.test.mjs testes da linha do tempo recolhível: preferência, aberto ou recolhido, abrir e recolher todos, o que o registro tem dentro, ícones, descrição e trecho (node testes/linha-do-tempo.test.mjs)
testes/mermaid.test.mjs   testes dos diagramas Mermaid: onde estão no texto, SVG aceito, tamanho natural, mensagens de erro (node testes/mermaid.test.mjs)
testes/exportar-paginas.test.mjs testes de baixar páginas: pedido, ordem, nomes, pastas do .zip, HTML escapado, o ZIP escrito e lido de volta, argumentos do PDF
testes/biblioteca-prompts.test.mjs testes do estúdio de prompts: variáveis e tipos (adivinhados e guardados), preenchimento de cada tipo, conferência, blocos, melhorar e criar (leitura da resposta), arquivo para compartilhar, versões, modelos e os normalizadores
testes/transcricao.test.mjs testes da leitura de transcrições e do vídeo da página (node testes/transcricao.test.mjs)
testes/carga.mjs          desempenho com um ano de dados simulados numa pasta vazia; sai com erro se algo passar do teto (--telas mede as telas com Playwright)
Iniciar Nexo.cmd          abre o Nexo em janela própria (modo aplicativo do Edge) e roda npm start
```

## Os instaladores do Git Bash (3.24.1)
Pedido do dono: cara de CLI (cores, passos, perguntas), flags em inglês com letra curta, e perguntar antes de usar uma pasta que já tem arquivos. O CLI é o mesmo nos dois e mora em `scripts/copia/comum.sh`.
- **Flags** (`-h` mostra todas): `-f, --force`, `-i, --install` (npm install + build), `-y, --yes`, `-n, --dry-run`, `-q, --quiet`, `-v, --version`, `-h, --help`, `--no-backup`, `--no-color` (ou `NO_COLOR=1`). Só no offline: `-l, --list`. Só no baixar: `-r, --ref`, `-m, --method` (`auto`, `archive`, `api`, `manifest`), `-g, --git`, `-k, --insecure`. Letras juntas valem (`-fi`, `-fm archive`, `-rmain`). **Os nomes antigos em português** (`--forcar`, `--instalar`, `--inseguro`, `--metodo`, `--ajuda`, e os modos `zip` e `lista`) **continuam aceitos**, sem aparecer na ajuda, para comando salvo em algum lugar não quebrar.
- **Pasta de destino** (`analisar_destino` e `confirmar_destino`): nova ou vazia, segue; com o Nexo, pergunta se atualiza (padrão sim); com outra coisa, pergunta se usa mesmo assim (padrão não); com o mesmo conteúdo (no offline, o carimbo bate com o da instalação), diz que já está em dia e não faz nada. A pergunta lê de `/dev/tty`, então funciona com `curl ... | bash`. **Sem terminal, ou com a variável `CI`, nunca pergunta**: para e ensina o `-f`. `-y` responde sim a tudo.
- **Atualizar não perde nada**: (1) a versão atual vai para `<pasta>-anterior` antes de qualquer mudança (sem `node_modules`, `.next` e `.git`), o mesmo nome que o PowerShell usa; (2) `node_modules` e `.next` ficam onde estão; (3) os arquivos que saíram do Nexo são retirados (uma rota apagada no repositório continuaria sendo compilada na pasta antiga). A lista do que é do Nexo vem do `.nexo-instalacao`, que cada instalação grava na pasta (versão, commit, carimbo, método e os arquivos; está no `.gitignore`). Sem ele (instalação feita por um script antigo ou pelo PowerShell), só sai o que está nas pastas de código (`app components lib scripts testes .github`) e só com a cópia anterior garantida; (4) caminho com `..` ou que passa por um atalho para fora da pasta é ignorado.
- **A pasta de dados é sagrada** (`conferir_pasta_de_dados`): lê `NEXO_DATA_DIR` ou o `dataDir` do `~/.nexo/config.json` (no Git Bash, também o de `%USERPROFILE%`, com `cygpath`) e recusa instalar numa pasta que contém a pasta de dados, antes de tocar em qualquer coisa. Mesma regra do app e do PowerShell.
- **`-i`**: confere o Node antes (`>= 20.9`, o que o Next 16 pede), avisa se o Nexo está aberto (no Windows, o build pode falhar com arquivos travados) e, com `-q`, guarda a saída do npm e mostra o fim dela se falhar.
- **O offline se defende de cópia ruim**: confere o SHA-256 do pacote, avisa logo de cara quando o arquivo foi cortado ao copiar (a última linha é `# fim do nexo-offline.sh`) e aceita fim de linha do Windows (CRLF, reescrito num temporário).
- **WSL**: avisa que o Nexo ficaria dentro do Linux do WSL (no Windows, o certo é o Git Bash).
- **Testes**: `bash testes/copia.test.sh` monta um repositório temporário com o estado da pasta e testa o gerador, o gancho num push de verdade e os dois instaladores, sem rede: o GitHub é de mentira (`file://`), o npm é um script falso e as perguntas são respondidas por um terminal simulado (`script`).
