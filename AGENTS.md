# AGENTS.md · Nexo (cérebro de tarefas)

Este arquivo é o contexto do projeto para qualquer agente (Claude Code, Codex, Devin, Copilot): as regras que valem em qualquer mudança. Leia inteiro antes de mexer no código. O detalhe de cada assunto está em `docs/` (seção 0). O README é para o usuário final; este arquivo é para quem desenvolve.

---

## 0. Mapa: onde está cada coisa

Este arquivo tem as regras que valem em qualquer mudança. O detalhe de cada assunto fica em `docs/`, para este arquivo caber inteiro na memória de quem trabalha. **Antes de mexer em algo, leia o arquivo de `docs/` do assunto**:

| Vai mexer em... | Leia antes |
|---|---|
| uma tela ou funcionalidade (o que faz, onde está o código, as regras, o que ficou de fora) | `docs/funcionalidades.md`, a seção dela (lista na seção 6) |
| algo que uma versão decidiu (por que é assim, o que já foi tentado e recusado), ou o backlog | `docs/decisoes.md` |
| rota da API, campo gravado, leitor de arquivo, texto que vem de fora | seção 10 e `docs/seguranca.md` |
| onde fica um arquivo, ou onde pôr um novo | `docs/estrutura.md` |
| dados gravados | seções 4 e 5 (aqui mesmo) |
| prompt do Copilot | seção 7 |
| tela, componente, cor, texto da interface | seção 13 |

Quando um texto daqui manda ver uma seção pelo nome (por exemplo "ver Panorama da tarefa (3.26)"), ela está em `docs/funcionalidades.md`. **Ao mudar o comportamento de uma tela, atualize a seção dela em `docs/funcionalidades.md`; ao tomar uma decisão que vale explicar, acrescente a entrada no topo de `docs/decisoes.md`.** Regra que vale para o app inteiro continua vindo para cá.

---

## 1. O que é e para quem

**Nexo** é um organizador pessoal de tarefas de trabalho, 100% local (offline-first), criado para o **Roh** (dono do repositório), especialista de Cyber numa instituição financeira (AppSec, DevSecOps, gestão de vulnerabilidades).

> Este repositório é público. Não escreva aqui (nem em código, testes ou exemplos) nome da empresa, nomes internos de sistemas/programas, pessoas reais ou qualquer dado de trabalho. Exemplos usam nomes genéricos ("Ferramenta X", "squad de Pagamentos").

### O problema
Ele recebe várias tarefas ao mesmo tempo (ex.: frentes como **Security Champion**, gestão de vulnerabilidades, adoção de ferramentas pelos squads). Cada tarefa avança por **reuniões** (com pessoas diferentes) e por **atividades** que ele mesmo faz. Antes, as informações ficavam espalhadas em anotações, arquivos e conversas soltas, e ele se perdia. A ideia é ter um "cérebro das tarefas": um lugar único com a **linha do tempo** de cada tarefa (o que aconteceu em cada data, com quem, o que foi decidido, o que ficou pendente, quais os impedimentos), busca em tudo e um banco de links e documentos.

### O esboço original (feito à mão pelo usuário)
- Tela "Tarefas" com cards **T1, T2, T3, T4**, cada um com a **prioridade** embaixo (5, 2, 3, 8).
- Ao abrir T1: uma **timeline vertical** de cards de "Atualizações" datados (10/05/26 → 15/06/26 → ...) que termina num card **"Concluída"** (30/09/26).
- Cada atualização tem: **Informações da reunião, Participantes, Data, Resumo IA, Status, Prazo, Prioridade**.

Tudo isso foi implementado. Ver seção 6.

### Pedidos explícitos do usuário (requisitos)
1. Centralizar todas as informações de cada tarefa, com visão de timeline.
2. **Categorias**: de um mesmo assunto/aplicação nascem várias tarefas; abrir a categoria tem que mostrar todas as tarefas que já saíram dela.
3. Integração com IA **sem API**: copiar um prompt pronto → colar no **Microsoft Copilot do navegador** (o único disponível no trabalho) → colar a resposta de volta no app.
4. Busca: achar quais tarefas tinham a informação pesquisada.
5. Banco de **links e documentos** importantes.
6. **Offline-first**, rodando na máquina dele, com os dados numa pasta escolhida (normalmente dentro do **OneDrive**, que faz backup).
7. **"Não perder os dados anteriores conforme a ferramenta evolui. Isso é o mais crucial de tudo."** (palavras dele). Ver seção 4.
8. Ele vai pedir melhorias continuamente conforme usa. O app tem que ficar cada vez melhor sem quebrar o que já existe.

---

## 2. Restrições do ambiente (máquina corporativa)

Estas restrições definem várias decisões de arquitetura. Não as viole.

- **Node.js está instalado** e `npm install` funciona pelo proxy corporativo. Ele já rodou outros projetos Next.js lá (ex.: Sonora).
- **`git clone` é bloqueado**, mas o GitHub abre e repositórios **públicos** podem ser baixados por HTTP. Por isso este repositório é **público** e existe o kit de cópia sem git (seção 9).
- **Não existe API de IA** liberada. Só o **Copilot no navegador**. Toda IA do app é "copiar prompt / colar resposta". Nunca adicione dependência de API de LLM.
- **Nada sensível vai para o repositório.** Dados do trabalho ficam só na pasta local do usuário. O repo é público.
- Ele usa **Windows**, Edge/Chrome, PowerShell e Git Bash.
- **Dependências com parcimônia.** Cada pacote precisa passar pelo npm do proxy (funciona, mas é mais um ponto de falha). A v2 adotou, a pedido do dono, a pilha de interface que ele usa nos outros projetos: `tailwindcss` + `@tailwindcss/postcss`, `radix-ui`, `class-variance-authority`, `clsx`, `tailwind-merge`, `tw-animate-css`, `motion`, `lucide-react`, `cmdk`, `sonner`, `@dnd-kit/core` e `geist` (fonte empacotada, sem buscar nada na internet). A 2.9 somou o editor de texto rico, também a pedido do dono: **Tiptap** (`@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/markdown`, `@tiptap/suggestion`, `@tiptap/extensions`, `@tiptap/extension-image`, `-link`, `-list`, `-paragraph`, `-table`, todos na mesma versão) e `marked` (o leitor de Markdown que o Tiptap já usa). A 3.29 somou `mermaid` (desenhar diagramas a partir do código, pedido pelo nome; carregado só quando aparece um diagrama). Versões **fixadas** no `package.json`; ao atualizar o Tiptap, suba todos os pacotes juntos e prefira uma versão com pelo menos duas semanas de publicada. Antes de somar outra, veja se o kit em `components/ui` já resolve. Continua sem banco e sem API de IA.
- **Fontes e ícones são locais.** Nunca use `next/font/google` nem CDN: o build roda na máquina corporativa e o app não faz chamadas externas.
- O servidor sobe **só em `127.0.0.1:3210`** (nunca `0.0.0.0`), porque está numa rede corporativa.

---

## 3. Stack e comandos

- **Next.js 16.4.6** (App Router, Turbopack), **React 19.3.1**, **TypeScript** estrito. Versões fixadas no `package.json`.
- **Tailwind CSS v4** (configurado só por CSS em `app/globals.css`, sem `tailwind.config`), componentes no padrão **Shadcn** sobre **Radix** em `components/ui`, animações com **motion**, ícones **lucide-react**. Tema claro, escuro ou do sistema. Detalhes e regras na seção 13.
- Atenção às mudanças do Next 16: o antigo `middleware.ts` agora é **`proxy.ts`** (exporta `function proxy`); `params` de rotas dinâmicas é uma **Promise** (`await ctx.params` nos route handlers, `useParams()` nos client components); `useSearchParams()` exige `<Suspense>`. Na dúvida, leia `node_modules/next/dist/docs/`.

```bash
npm install
npm run dev         # http://127.0.0.1:3210 (Turbopack)
npm run build       # build de produção
npm start           # produção em 127.0.0.1:3210
npm run typecheck   # tsc --noEmit
npm test            # todos os testes de unidade (testes/*.test.mjs, funções puras, uns 3 s); npm test -- tags links roda só os que têm esses nomes
bash testes/api.sh  # (npm run test:api) testes de fumaça da camada de dados e segurança (precisa de build)
NEXO_URL=http://127.0.0.1:3311 node testes/e2e.cjs  # ponta a ponta da interface (Playwright para Node; usa Chromium, Chrome ou Edge), pasta de dados VAZIA, ver cabeçalho
node testes/semear.mjs # cenário de demonstração numa pasta de dados VAZIA e descartável
NEXO_URL=http://127.0.0.1:3312 node testes/auditoria.cjs # auditoria visual: cada tela em 1366x768 nos dois temas (contraste, barra cortada, nome acessível), pasta de dados com o cenário de testes/semear.mjs, ver cabeçalho
NEXO_URL=http://127.0.0.1:3312 node testes/listas.cjs   # listas de seleção inteiras: abre cada seletor, menu, balão, sugestão e menu do editor de cada tela e janela e confere que aparece inteiro, rola e que o Esc fecha só a lista (cenário de testes/semear.mjs)
NEXO_URL=http://127.0.0.1:3311 node testes/carga.mjs --telas # desempenho com um ano de dados simulados, pasta de dados VAZIA, ver cabeçalho
bash testes/copia.test.sh     # (npm run test:copia) testes dos scripts de cópia sem git: gerador, --check, gancho de pre-push, nexo-offline.sh e baixar-nexo.sh (sem rede)
bash scripts/gerar-scripts-de-copia.sh --commit  # gera os scripts de cópia a partir do HEAD e faz o commit deles: ANTES DE TODO PUSH PARA A MAIN (seção 9)
git config core.hooksPath .githooks              # uma vez por cópia do repositório: liga o gancho que barra push para a main com os scripts de cópia velhos
```

Para desenvolver sem sujar dados reais, use pasta descartável:
```bash
HOME=/tmp/nexo-home NEXO_DATA_DIR=/tmp/nexo-dados npm run dev
```

**Ao subir um servidor de teste à mão, confira que o antigo morreu.** O processo do Next se chama `next-server`, então `pkill -f "next start"` não o pega; um servidor novo na mesma porta falha com `EADDRINUSE` (no log, não na tela) e o teste conversa com o build velho. Use `pkill -f next-server` e veja o log do servidor novo. Já fez uma correção parecer não funcionar (3.24.2).

**Antes de entregar qualquer mudança:** `npm run typecheck`, `npm test`, `npm run build` e `bash testes/api.sh` precisam passar. Teste de unidade novo é um arquivo `testes/<assunto>.test.mjs` (o `npm test` acha sozinho), descrito em `docs/estrutura.md`. Se mexeu em tela, rode o `testes/e2e.cjs` ou ao menos abra no navegador e confira; se mexeu num formulário, menu, balão ou lista de escolher, rode também o `testes/listas.cjs`. Se mexeu em `scripts/`, rode `bash testes/copia.test.sh`.

**Antes de todo push para a `main`: gere os scripts de cópia** (`bash scripts/gerar-scripts-de-copia.sh --commit`, depois do commit das suas mudanças). Sem isso, quem instala sem git recebe uma versão velha. Detalhes e o porquê na seção 9.

---

## 4. Regra número 1: nunca perder dados

O usuário vai usar o app todo dia e pedir mudanças. **Qualquer versão nova tem que abrir os dados de qualquer versão anterior sem perder nada.**

### Regras de evolução do modelo de dados
- **Campo novo**: sempre **opcional** no tipo (`lib/tipos.ts`) e com **valor padrão** na função `normalizar*()` correspondente. Isso não precisa de migração.
- **Nunca renomeie nem remova um campo diretamente.** Se a estrutura precisar mudar (renomear, mover, mudar tipo, mudar significado de um valor como a escala de prioridade), faça uma **migração**:
  1. suba `SCHEMA_APP` em `lib/migracoes.ts` (ex.: 1 → 2);
  2. adicione `{ de: 1, executar: async (dir, { lerJson, escreverAtomico }) => { ... } }` em `MIGRACOES`;
  3. a migração deve ser idempotente e conservadora (na dúvida, mantenha o campo antigo também);
  4. o app tira um **backup completo** em `_backups/pre-migracao-v1-para-v2-<data>` antes de rodar.
- As funções `normalizar*()` fazem `...spread` do objeto original para **preservar campos desconhecidos** (gravados por versões mais novas). Não remova esse spread.
- O servidor **mescla** o que recebe com o que está no disco (`{...existente, ...recebido}`), também para não perder campos.
- Se os dados tiverem `schemaVersion` **maior** que o do app (app velho abrindo dado novo), o app entra em **somente leitura** (HTTP 423 nas escritas).

### Garantias implementadas em `lib/armazenamento.ts` (não enfraqueça)
- **Escrita atômica** (`escreverAtomico`): grava em `arquivo.tmp` e faz `rename`. Tenta de novo até 8 vezes se o OneDrive/antivírus segurar o arquivo; fallback com `copyFile`.
- **Arquivo corrompido nunca vira vazio** (`lerJson`): se o JSON não parsear, lança erro com mensagem clara. Uma coleção ilegível volta com `rev: -1` e a interface bloqueia gravações nela. **Nunca troque por `catch { return padrao }`.**
- **Controle de concorrência otimista**: toda tarefa e coleção tem `rev`. A gravação manda `revEsperada`; se não bater, o servidor responde **409**. Isso protege contra duas abas ou dois PCs (OneDrive) gravando por cima.
- **Fila de escrita no servidor** (3.27, `emFila()` e `naFila()` em `lib/armazenamento.ts`): toda função que grava na pasta de dados roda uma de cada vez no processo, então conferir a `rev` e gravar acontecem sem ninguém no meio. **Até a 3.26 não havia**: dois pedidos que chegavam juntos (duas abas) passavam os dois pela conferência, um gravava por cima do outro sem aviso, e o arquivo temporário (nome só com pid e milissegundo) colidia e dava erro 500 depois de 3,4 s (medido: 2 perdas em 40 pares; o teste novo do `api.sh` falha 15 em 15 com o código antigo). A fila é **reentrante** (`AsyncLocalStorage`: uma gravação que chama outra, como entrar no exemplo, não espera por si mesma) e mora em `globalThis`, porque o Next pode carregar o módulo uma vez por rota. As exportações que gravam são `naFila(<nome>SemFila)` no fim do arquivo. **Função nova que grava na pasta de dados: escreva `<nome>SemFila` e exporte `naFila(...)`.** Ficam fora, de propósito, o envio de anexo e de vídeo (grava sempre um arquivo novo, com `wx`, e pode levar minutos) e a cópia extra (só lê a pasta de dados). A rota de páginas faz histórico, gravação e espelho numa vez só (`emFila` na rota). O nome do temporário ganhou um sufixo aleatório.
- **Conflito não perde o clique** (3.27, `components/Provider.tsx`): no 409, `atualizarTarefa` e as coleções relêem a pasta e aplicam `fn` **de novo, uma vez**, sobre a versão nova, com o aviso "Sua mudança foi aplicada sobre a versão mais nova". Isso é seguro porque `fn` sempre parte do que recebe. **A exceção é quem devolve uma foto antiga** (os desfazer: `{ ...copia, rev: x.rev }`), que passa `{ repetir: false }` para não apagar a mudança de outro lugar. **Função de mudança nova que ignore o que recebe tem que passar `{ repetir: false }`.** Até a 3.26 o clique era descartado e o aviso mandava recarregar. Consequência aceita: se o outro lugar mudou o mesmo registro, a versão daqui vale.
- **Volta do foco relê o que mudou** (3.27, `marcaDaPasta()` em `lib/armazenamento.ts`, `GET /api/marca`): a marca é um resumo de nome, tamanho e data de cada arquivo de dados (tarefas e coleções), sem ler o conteúdo. `/api/dados` a devolve (tirada antes de ler) e a interface a guarda; depois das próprias gravações (800 ms depois de a fila esvaziar) pede a marca nova. Quando a janela volta a ter foco (no máximo uma conferência a cada 5 s, e só sem gravação pendente), compara: se mudou (outro PC pelo OneDrive, outra aba), relê tudo. Antes, o app só relia ao abrir e na virada do dia.
- **Fila de gravação por recurso** no cliente (`components/Provider.tsx`, `enfileirar`): cliques rápidos não disputam a mesma revisão. Sempre altere tarefa via `atualizarTarefa(id, fn)`, que aplica `fn` sobre a **versão mais recente** do estado. Depois de cada gravação, a referência usada pela fila (`ref.current`) é atualizada na hora, sem esperar o próximo render: assim duas gravações seguidas com `await` na mesma tarefa ou coleção (como aplicar várias propostas do bloco de notas) usam a rev certa.
- **Backup diário automático**: antes da primeira escrita de cada dia, cópia dos JSON em `_backups/AAAA-MM-DD/` (mantém as 45 mais recentes; `manual-*` e `pre-migracao-*` nunca são podados). Duas primeiras gravações do dia ao mesmo tempo esperam a mesma foto (`fotosDoDia`, 3.27).
- **Cópia extra fora do OneDrive** (3.27, `fazerCopiaExtra()` e `definirCopiaExtra()` em `lib/armazenamento.ts`, `/api/copia-extra`, bloco em Configurações > Proteção dos dados): os backups moram dentro da pasta de dados; se ela sumir, eles vão junto. O usuário escolhe uma pasta **deste PC** (guardada em `~/.nexo/config.json` como `copiaExtra.dir`, não nos dados) e, junto com o backup diário (sem segurar a gravação) e no botão "Copiar agora", o app grava nela `backups/AAAA-MM-DD/` (a foto dos JSON, montada numa pasta `.parcial` e trocada no fim; ficam as 30 mais recentes) e `arquivos/` (os anexos que ela ainda não tem, pelo tamanho; **vídeo e áudio ficam de fora**). O resultado da última cópia fica em `~/.nexo/copia-extra.json` e aparece na tela. Regras: a pasta nunca é a de dados, nem está dentro dela, nem a contém, nem fica na pasta do app ou em `~/.nexo`; dentro dela o app só escreve em `backups/` e `arquivos/` e só apaga fotos diárias antigas (nome `AAAA-MM-DD`); o exemplo nunca é copiado; falha na cópia nunca impede uma gravação. Pasta que parece estar no OneDrive ganha um aviso (não é recusada). Desligar não apaga o que foi copiado. Restaurar a partir da cópia é à mão (copiar a foto de volta), de propósito: é a rede para quando a pasta de dados se perdeu.
- **Restaurar um backup pelo app** (`restaurarBackup()` em `lib/armazenamento.ts`, tela em Configurações): mostra uma prévia do que muda (`previaDoBackup()`, só leitura) e, ao confirmar: (1) lê e confere o backup inteiro antes da primeira escrita (backup com arquivo ilegível é recusado e nada muda); (2) tira uma foto do estado de agora em `_backups/pre-restauracao-<carimbo>` (nunca é podada), então **restaurar tem volta**; (3) regrava tarefas e coleções do backup com a revisão acima da atual, para uma aba aberta com dados velhos receber 409 em vez de gravar por cima; (4) só depois manda para a `_lixeira` as tarefas que não existiam no backup. Coleção que não existe no backup (backup de versão antiga) fica como está. Anexos (`arquivos/`) nunca entram em backup nem são apagados. Backup de formato mais novo que o app é recusado; de formato mais antigo, a versão volta junto e a migração roda na leitura seguinte.
- **Importar um arquivo exportado** (3.17, `importarExportacao()` em `lib/armazenamento.ts`, lógica pura em `lib/importar-dados.ts`, tela em Configurações): **importar soma, não substitui**. O que está no `nexo-export-*.json` e não está na pasta, entra; **nada do que está na pasta é apagado nem vai para a lixeira** por uma importação. Mesmo id nos dois lados com conteúdo diferente é conflito, e o usuário escolhe uma vez para a importação inteira: `manter` (padrão: fica o daqui), `recente` (fica o lado com o carimbo de alteração mais novo; empate fica o daqui) ou `arquivo`. Antes da primeira escrita: (1) o arquivo é lido e conferido inteiro (JSON, ids no formato de `ID_VALIDO`, dia da rotina só com data de verdade; item sem id que sirva fica de fora e é contado); (2) export de formato mais novo ou mais antigo que `SCHEMA_APP` é recusado; (3) se o arquivo traz itens para uma coleção que está ilegível nesta pasta, a importação é recusada; (4) o estado de agora vai para `_backups/pre-importacao-<carimbo>` (nunca é podada, e o nome é sempre de uma pasta nova), então **importar tem volta** por "Restaurar". A revisão do que é gravado sobe além da atual (aba aberta com dado velho recebe 409). "Igual" ignora `rev` e os carimbos de gravação, compara com as chaves em ordem e depois de normalizar os dois lados, para um export feito por versão antiga (sem um campo que hoje tem valor padrão) não virar conflito. Item do arquivo sem data ganha a data do export (fixa), para o mesmo arquivo importado duas vezes não parecer diferente. Anexos (`arquivos/`) não fazem parte do export: a prévia conta quantos links citam anexo que falta. **Quando criar uma coleção nova, acrescente-a em `COLECOES_IMPORTAVEIS` e em `NORMALIZAR`** (`lib/importar-dados.ts`), senão ela é exportada e não volta.
- **Histórico de versões das páginas** (3.4, `guardarVersoesDasPaginas()` em `lib/armazenamento.ts`): antes de uma página ter o texto ou o título mudado, o que ela tinha é guardado em `_historico/paginas/<id>/<carimbo>.json`. No máximo uma versão a cada 10 minutos por página (a gravação automática acontece a cada pausa na digitação) e as 40 mais recentes ficam. **Exceção: corte grande** (o texto perde de uma vez 30% ou mais, e pelo menos 40 caracteres) guarda a versão na hora, mesmo dentro dos 10 minutos, porque apagar sem querer é o acidente que o histórico existe para desfazer. Só mudança de texto conta: página em branco não gera versão, e mudar só título, estado, ícone ou mãe também não (senão renomear uma página recém-criada gastaria a versão da sessão). Consequência aceita: fora o corte grande, dá para perder até 10 minutos de mudanças pequenas entre duas versões. **Restaurar uma versão é uma edição comum** (passa pelo Provider, com rev), então o texto que estava antes de restaurar também vai para o histórico: restaurar tem volta. Excluir a página não apaga as versões dela. Falha ao guardar a versão nunca impede a gravação da página. O histórico **não entra nos backups** (como os anexos): é uma rede a mais, não a principal.
- **Desfazer** (3.8, `components/desfazer.ts`): ações rápidas mostram um aviso com "Desfazer" e entram numa pilha que o `Ctrl Z` (fora de campos de texto) percorre. Quem desfaz é sempre uma gravação comum pelo Provider, com rev: `atualizarComVolta(id, fn, texto)` guarda a tarefa como estava e, ao desfazer, só volta se a rev de agora for a que a ação gravou (se alguém mexeu depois, recusa e avisa em vez de passar por cima). Excluir uma tarefa devolve o nome do arquivo na `_lixeira` (`DELETE /api/tarefas/<id>` responde `{ arquivo }`) e o desfazer usa a restauração normal da lixeira (`restaurarTarefa`). A pilha vive só na aba: é atalho, não proteção; a proteção continua sendo lixeira, `registrosRemovidos` e backups.
- **Verificação de integridade** (`GET /api/verificar`, `lib/integridade.ts`): só lê. Acusa arquivo ilegível e anexo citado que falta (erro), cópia de conflito do OneDrive, id repetido, categoria que sumiu e falta de backup (aviso) e vínculos órfãos, citações quebradas, anexos sem uso, sobras `.tmp` e tarefa muito grande (informação). **Não conserta nada sozinha**: cada achado diz o que fazer.
- **Nada é apagado de verdade**:
  - tarefa excluída → `_lixeira/tarefa-<id>-<carimbo>.json` (restaurável em Configurações);
  - item removido de categorias/links → `_lixeira/<colecao>-removidos-<carimbo>.json`;
  - registro removido da timeline → fica dentro da própria tarefa em `registrosRemovidos[]`;
  - passo descartado ("não vai ser feito", 3.34) → sai das pendências e fica no próprio registro, em `passosDescartados[]`, com a data; dá para restaurar pela linha do tempo. **Para tirar um passo em aberto, use `comPassoDescartado()`; nunca o apague da lista nem o marque como feito para sumir com ele**;
  - folha do bloco de notas organizada → é **arquivada** (`arquivadaEm`), com o texto original, a lista do que criou e as sobras que não foram guardadas (`sobras`); folha excluída → `_lixeira/notas-removidos-<carimbo>.json`;
  - o que foi escrito numa folha nunca depende da IA para sobreviver: cada registro criado guarda `notaId` (link "abrir a folha original" na timeline) e, quando a folha rende um único conteúdo, o registro leva o **texto inteiro** da folha em `anotacoes`, não o trecho que a IA copiou.
- **Espelho em Markdown** (`markdown/<slug>--<id>.md`) regenerado a cada gravação: se o app morrer, os dados continuam legíveis e pesquisáveis no Windows.
- **Nada digitado se perde antes de salvar**:
  - o editor de registro guarda um **rascunho automático** a cada mudança (`lib/rascunhos.ts`, no `localStorage`, chave `nexo:rascunho:<tarefaId>:<registroId|novo>`). Esc, clique fora, F5, janela fechada ou navegador travado não perdem as anotações: o rascunho volta ao reabrir o editor e a página da tarefa mostra um aviso com Continuar/Descartar. Só some ao salvar ou ao descartar com confirmação;
  - se o navegador não deixar gravar o rascunho, o editor avisa no rodapé e pergunta antes de fechar;
  - a folha do bloco de notas grava sozinha na pasta de dados 1,5 s depois de o usuário parar de digitar (e ao trocar de folha ou a janela ir para o fundo). Nesse intervalo, ou se a gravação falhar, o texto fica em `nexo:nota-pendente:<id>` no `localStorage` e é regravado na próxima abertura;
  - o "Anotar rápido" da barra superior guarda o que foi digitado em `nexo:anotarPendente` a cada tecla: fechar o balão, apertar F5 ou trocar de tela não perde o texto, e um ponto no botão avisa que há texto esperando;
  - o **modo reunião** guarda tudo o que está sendo capturado (título, participantes, anotações, decisões, passos, impedimentos, pendências marcadas) em `nexo:reuniao:<tarefaId>` a cada mudança. Nada vai para a tarefa antes de "Encerrar e salvar"; até lá, F5 ou sair da tela não perdem nada e a página da tarefa mostra o aviso "Reunião ainda não salva" com Continuar/Descartar;
  - a tela **Perguntar** (conversa com o Copilot, 3.33) guarda o que está sendo escrito em `nexo:conversa-rascunhos`: o texto do campo de cada conversa, o contexto da conversa nova e a resposta colada num campo. A pergunta mandada já é dado (fica em `conversas.json` com o prompt), então F5 com o Copilot ainda respondendo não perde nada;
  - um **prompt da biblioteca** (3.29) grava sozinho na pasta de dados 1,2 s depois de o usuário parar de digitar (e ao trocar de prompt ou a janela ir para o fundo); até lá, ou se a gravação falhar, o nome, o "para que serve" e o texto ficam em `nexo:prompt-pendente:<id>` e voltam ao reabrir;
  - a sessão de foco guarda o cronômetro e o texto de "o que saiu?" em `nexo:sessao`: F5, fechar a janela do registro ou o app não perdem nem o tempo nem o que foi escrito;
  - os formulários de tarefa, link, modelo e resposta colada do Copilot não têm rascunho, mas perguntam antes de fechar se algo foi digitado (`useFecharComCuidado()` em `components/Raiz.tsx`). **Formulário novo com texto longo tem que usar um dos dois mecanismos.**
- **Conflitos do OneDrive** (dois arquivos com a mesma tarefa, ex.: `t1-NOMEDOPC.json`) são detectados e viram **avisos** na interface; nada é descartado em silêncio.
- A **pasta de dados nunca fica dentro da pasta do app**. A configuração fica em `~/.nexo/config.json` (ou na variável `NEXO_DATA_DIR`). Atualizar o app não toca nos dados. Desde a 3.0 o servidor também recusa (`definirDataDir`): o atualizador espelha a pasta do app e apagaria os dados.

---

## 5. Onde e como os dados são gravados

```
<pasta de dados>/                ex.: C:\Users\<user>\OneDrive - <empresa>\Nexo
  nexo.json                      { app: "nexo", schemaVersion, criadoEm, migradoEm? }
  categorias.json                { rev, items: Categoria[] }
  links.json                     { rev, items: LinkDoc[] }
  pessoas.json                   { rev, items: Pessoa[] }   (ausente = vazio, rev 0)
  times.json                     { rev, items: Time[] }     (ausente = vazio, rev 0)
  notas.json                     { rev, items: Nota[] }     (ausente = vazio, rev 0) folhas do bloco de notas
  modelos.json                   { rev, items: Modelo[] }   (ausente = vazio, rev 0) modelos de tarefa
  paginas.json                   { rev, items: Pagina[] }   (ausente = vazio, rev 0) páginas de conhecimento
  jornada.json                   { rev, items: ItemDaJornada[] } (ausente = vazio, rev 0) rotina e ponto: um item por dia (id = data) e o item "config"
  assuntos.json                  { rev, items: AssuntoParaFalar[] } (ausente = vazio, rev 0) o que levar para a próxima conversa com cada pessoa
  prompts.json                   { rev, items: PromptGuardado[] } (ausente = vazio, rev 0) biblioteca de prompts (3.29)
  conversas.json                 { rev, items: Conversa[] } (ausente = vazio, rev 0) conversas com o Copilot do Perguntar (3.33)
  markdown/paginas/<slug>--<id>.md  espelho legível de cada página, gerado (pode apagar)
  tarefas/<id>.json              uma Tarefa por arquivo, com a timeline inteira dentro
  arquivos/AAAA/<base36>-<nome>  documentos anexados (gravação com flag "wx": nunca sobrescreve). Também os vídeos, as transcrições e as capas das páginas de vídeo
  markdown/<slug>--<id>.md       espelho legível, gerado (pode apagar)
  _backups/AAAA-MM-DD/           backups diários
  _backups/manual-*/             backups manuais (botão em Configurações)
  _backups/pre-migracao-*/       antes de migração de formato
  _backups/pre-restauracao-*/    estado de antes de restaurar um backup pelo app (nunca é podado)
  _backups/pre-importacao-*/     estado de antes de importar um arquivo exportado (nunca é podado)
<cópia extra, se escolhida>/      pasta deste PC fora do OneDrive (3.27): backups/AAAA-MM-DD/ (últimas 30) e arquivos/ (anexos, sem vídeo)
  _historico/paginas/<id>/       como cada página estava antes de ser editada (até 40 versões por página; não entra em backup)
  _lixeira/                      tudo que foi "excluído"
```

### Modelo (fonte da verdade: `lib/tipos.ts`)
- **Tarefa**: `id, rev, titulo, descricao, categoriaId|null, status, prioridade (1..10, maior = mais urgente), prazo (AAAA-MM-DD|null), tags[], registros[], panoramaIA?{texto, geradoEm}, criadaEm, atualizadaEm, concluidaEm?`, e opcionalmente `registrosRemovidos[]`. Desde a 3.26 (campos opcionais, sem migração): `panoramaIA` também pode ter `estrutura?` (`PanoramaEstruturado`: `saude` (`em_dia | atencao | risco | null`), `motivo`, `situacao`, `marcos[{data, texto}]`, `pendencias[{texto, responsavel, prazo}]`, `riscos[{texto, gravidade (alta | media | baixa | null)}]`, `proximos[{texto, responsavel}]`, `perguntas[]`, `mudancas[]`, `mensagem`), `bruto?` (a resposta como foi colada), `registros?` (quantos registros, sem marcos, a tarefa tinha ao guardar) e `registroId?` (o registro em que entram os passos criados a partir dele); **`texto` continua sendo gravado, como Markdown montado das partes** (`panoramaEmMarkdown()`), que é o que uma versão antiga, o espelho, a busca e o Perguntar leem. E `panoramasAnteriores?` (os panoramas que foram substituídos, do mais novo para o mais antigo, até `MAX_PANORAMAS_ANTERIORES` = 10). Tudo passa por `normalizarPanoramaDaTarefa()` (`lib/tipos.ts`). Desde a 3.34 (opcionais, sem migração): cada item de `pendencias` pode ter `tipo?` (`passo | retorno | dependencia | outro`, lista fechada `TIPOS_DE_FALTA`) e `passo?` (`{ registroId, passoId }`: o passo da tarefa que aquele item é), e cada item de `proximos` pode ter `passo?` (o passo que ele virou). Para saber o que mostrar, use `oQueFalta()` e `sugestoesNaTela()` (`lib/panorama.ts`), nunca os campos na mão. Desde a v2 (campos opcionais, sem migração): `lembrarEm?` (AAAA-MM-DD|null: follow-up, "me lembre de voltar nisso") e `focoEm?` (AAAA-MM-DD|null: dia em que foi escolhida como foco; só vale como foco se for hoje). Desde a 2.7: `fixada?` (boolean: presa na barra lateral; é dado, para valer em qualquer PC). Desde a 2.8: `esperando?` (`{ quem, oQue, desde (AAAA-MM-DD), cobradoEm? } | null`: de quem a tarefa espera retorno; só faz sentido em `aguardando` e é limpo por `aplicarStatus()` quando a tarefa sai desse status, virando observação do marco). Desde a 3.32: `esperas?` (`Espera[]`, cada uma com `id?` ("es..."), até `MAX_ESPERAS` = 20: a tarefa pode esperar várias pessoas, cada uma sobre um assunto). **`esperando` continua sendo gravado, sempre igual a `esperas[0]`**, para uma versão antiga mostrar a primeira; `normalizarEsperas()` lê os dois e, se só o `esperando` mudou (versão antiga), o que ela fez vale para a primeira da lista e as outras ficam. Espera sem id ganha um id fixo tirado do conteúdo (a leitura dá sempre o mesmo). Ler com `esperasDe()`/`esperasAtivas()` (`lib/espera.ts`) e mexer com as funções de `lib/acoes.ts` (`comListaDeEsperas`, `comEspera`, `comCobranca(t, id)`, `comRetornoRecebido`), nunca os campos na mão. Desde a 3.8: `dependeDe?` (ids das tarefas que precisam terminar antes desta; `normalizarDependencias()` aceita só ids válidos, sem repetir, sem a própria tarefa, até 50). Desde a 3.17: `checklist?` (`ItemDoChecklist[]`: `{ id ("ck..."), texto (uma linha, até 500), feito, feitoEm? (carimbo|null) }`, até 200 itens; `normalizarChecklist()` tira item sem texto e dá id novo a id inválido ou repetido). **Item do checklist não é `Passo`**: não tem responsável nem prazo, não entra em `passosAbertos()` nem nos lembretes. Para mexer, use as funções de `lib/checklist.ts`.
- **Status**: `a_fazer | em_andamento | aguardando | bloqueada | concluida | cancelada`. "Abertos" = os quatro primeiros (`STATUS_ABERTOS`).
- **Registro** (cada card da timeline): `id, tipo, data, hora?, titulo, participantes[], anotacoes (brutas), resumoIA, decisoes, proximosPassos: Passo[], impedimentos, respostaIABruta?, notaId? (folha do bloco de notas de onde nasceu), conversaId? (3.33: a conversa do Perguntar de onde nasceu), referencia? (conhecimento que vale para o assunto todo), duracaoMin? (minutos de uma sessão de foco; 0 = não veio de uma sessão), alteracoes?{status?, prioridade?, prazo?: {de, para}}, criadoEm, atualizadoEm`. Desde a 3.19: `passosJuntados?` (`PassoJuntado[]`: um `Passo` com `juntadoEm` (carimbo) e `juntadoCom? ({ registroId, passoId } | null)`). São os passos deste registro que foram juntados com outro igual da mesma tarefa: **saíram de `proximosPassos`, não são pendência, mas continuam no arquivo** e dão para separar. O campo só é gravado quando tem algo (`normalizarRegistro()` tira a lista vazia). Nenhuma tela, exportação ou prompt lê `passosJuntados` como passo: só `lib/passos.ts` e a linha do tempo. Desde a 3.34: `passosDescartados?` (`PassoDescartado[]`: um `Passo` com `descartadoEm` (carimbo)), os passos deste registro que o usuário decidiu não fazer. Vale tudo o que vale para `passosJuntados`: fora de `proximosPassos`, não é pendência nem "feito", fica no arquivo, só é gravado quando tem algo e só `lib/passos.ts`, a linha do tempo e o panorama (`passoDaRef()`) o leem.
- **TipoRegistro**: `reuniao | atividade | impedimento | decisao | nota | marco`. `marco` é gerado pelo sistema (tarefa criada, mudança de status; o marco de status `concluida` é o card verde "Concluída" do esboço).
- **Passo**: `id, texto, feito, feitoEm?, responsavel?, prazo?`. As "pendências" do app são todos os passos com `feito=false` de tarefas abertas.
- **Categoria**: `id, nome, descricao, cor, arquivada?, criadaEm, atualizadaEm`.
- **LinkDoc**: `id, tipo ("link"|"arquivo"), titulo, url?, arquivo? (caminho relativo em arquivos/), nomeArquivo?, tamanho?, descricao, tags[], tarefaId?, categoriaId?, criadoEm`. Desde a 3.14 (campos opcionais, sem migração): `tarefaIds?` (todas as tarefas em que o link é usado, até 50), `estado?` (`EstadoLink | null`, lista fechada `ESTADOS_LINK`: `para_ler`, `lido`, `aberto`, `em_andamento`, `aguardando`, `concluido`, `cancelado`), `estadoEm?` (carimbo da última mudança de status) e `trava?` (ids das tarefas que o link está travando, sempre dentro de `tarefaIds`). **`tarefaId` continua sendo gravado, sempre igual a `tarefaIds[0]`**, para uma versão antiga do app ainda mostrar o link em uma tarefa. `tarefasDoLinkBruto()` (`lib/tipos.ts`) lê os dois campos: sem `tarefaIds` (dado antigo), a lista é o `tarefaId`; com os dois gravados e diferentes, uma versão antiga mexeu (ela só conhece `tarefaId` e grava `null` ao desvincular), e o que ela fez vale: a primeira tarefa da lista é trocada ou tirada. Para mexer nos vínculos, use as funções de `lib/links.ts`, nunca os campos na mão.
- **Pessoa**: `id ("pe..."), nome, apelidos[], email, cargo, area, ajudaCom, anotacoes, categoriaIds[], tags[], arquivada?, origem? ("manual"|"registros"|"outlook"), criadaEm, atualizadaEm`. Registros e passos continuam guardando nomes como texto; a ligação com o cadastro é feita na leitura (`lib/pessoas.ts`, `chaveNome` contra `nome` e `apelidos`). Nada é reescrito nas tarefas.
- **Time**: `id ("ti..."), nome, descricao, cor, responsavelIds[], membroIds[] (inclui os responsáveis), categoriaIds[], arquivado?, criadoEm, atualizadoEm`. Os vínculos com pessoas ficam no Time.
- **Nota** (folha do bloco de notas): `id ("n..."), titulo, texto, arquivadaEm? (carimbo|null), gerou?: FrutoDaNota[], sobras? (o que a IA não encaixou e o usuário não guardou), criadaEm, atualizadaEm`. `FrutoDaNota` = `{ tipo ("registro"|"tarefa"|"passo"), tarefaId, registroId?, rotulo }`: o que nasceu da folha quando ela foi organizada. Coleção nova e opcional, sem migração. Desde a 3.14: `tarefaIds?` (tarefas a que a folha serve; ela aparece em "Links e documentos" de cada uma).
- **Modelo** (modelo de tarefa): `id ("mo..."), nome, quando (quando usar), titulo (sugerido), descricao, categoriaId|null, prioridade, tags[], passos[] (textos), checklist?[] (textos; desde a 3.18, o checklist com que a tarefa nasce), prazoEmDias? (a partir da criação), usos?, criadoEm, atualizadoEm`. Coleção nova e opcional, sem migração. Desde a 3.8: `repetir?` (`RepeticaoDoModelo | null`: `{ tipo: "semana" | "mes" | "dias", diaDaSemana? (0-6), diaDoMes? (1-31), cadaDias? (1-365), desde, ultima? }`; `normalizarRepeticao()` devolve null para qualquer forma torta).
- **AssuntoParaFalar** (3.8, `assuntos.json`): `id ("as..."), pessoa (nome como texto), texto, tarefaId?, resolvidoEm? (carimbo|null), registroId? (a reunião em que foi tratado), criadoEm, atualizadoEm`. Como nos registros, o nome é texto e a ligação com o cadastro é feita na leitura (`lib/assuntos.ts`, por nome e apelidos). Coleção nova e opcional, sem migração.
- **Conversa** (3.33, `conversas.json`): `id ("cv..."), titulo, tarefaIds[] (as tarefas da conversa, até 10), noNexo (procurar também no resto do Nexo), categoriaId|null (onde procurar no Nexo), tamanho (`curto | medio | longo`), mensagens: MensagemDaConversa[] (até 200), fixada?, criadaEm, atualizadaEm`. **MensagemDaConversa**: `id ("m..."), papel ("eu" | "copilot"), texto, em`; a pergunta (`eu`) guarda `fontes?` (`FonteDaConversa[]`: `{ rotulo (F1 a F99), chave (`CHAVE_DE_FONTE`), titulo, contexto, data }`, as fontes mandadas com ela), `prompt?` (o que foi copiado) e `recomecou?` (mandou tudo de novo); a resposta (`copilot`) guarda `bruta?` (como foi colada), `formato` (`json | livre`), `confianca?` (`alta | media | baixa`), `faltou?`, `paraATarefa?` (`{ titulo, resumo, decisoes[], passos[{texto, responsavel, prazo}], impedimentos[] }`), `seguintes?` (até 3), `levadoPara?` (`[{ tarefaId, registroId, em }]`) e `paginaId?`. Cada lado só grava os campos dele. Normalizada por `normalizarConversa()`; coleção nova e opcional, sem migração; entra em `COLECOES_IMPORTAVEIS`. **Rota e link de fonte não são guardados**: o destino sai da chave na leitura (`destinoDaChave()`). A lógica (prompt de cada pergunta, leitura da resposta, o registro levado) está em `lib/conversa.ts`.
- **PromptGuardado** (3.29, `prompts.json`): `id ("pr..."), titulo, texto (até 50 mil; `{{variável}}` é parte que muda a cada uso), quando (para que serve), tags[], fixado?, usos? (quantas vezes foi copiado), usadoEm? (carimbo|null), modeloId? (o modelo de `MODELOS_DE_PROMPT` de onde veio), anteriores? (`VersaoDoPrompt[]`: `{ texto, em, motivo }`, as mais novas primeiro, até `MAX_VERSOES_DO_PROMPT` = 10; só as trocas inteiras: melhorar com o Copilot e restaurar), criadoEm, atualizadoEm`. Normalizado por `normalizarPromptGuardado()`. Coleção nova e opcional, sem migração; entra em `COLECOES_IMPORTAVEIS`. Os modelos prontos vêm com o app (`lib/biblioteca-prompts.ts`) e não são gravados. Desde a 3.30 (campo opcional, sem migração): `variaveis?` (`DefinicaoDeVariavel[]`, até 40: `{ chave (o nome do `{{campo}}` por `chaveDaVariavel()`: sem acento, minúsculas), tipo (`texto | longo | escolha | varias | numero | data | sim_nao | tarefa | pagina`, lista fechada `TIPOS_DE_VARIAVEL`; desconhecido vira `texto`), rotulo?, ajuda?, padrao?, opcoes? (até 40), outro?, obrigatoria?, seSim?, seNao?, juntar? ("virgula" | "lista"), detalhe? ("resumo" | "completo") }`, normalizado por `normalizarDefinicoes()`, que preserva campos desconhecidos). **O texto continua só com `{{nome}}`**: o tipo mora ao lado, ligado pela chave; sem definição, o tipo é adivinhado pelo nome (`inferirVariavel()`). Definição de um campo que saiu do texto fica guardada (a tela oferece pôr de volta ou esquecer).
- **Pagina** (página de conhecimento, 2.11): `id ("pg..."), titulo, texto (Markdown), categoriaId|null, tags[], arquivadaEm?, criadaEm, atualizadaEm`. Coleção nova e opcional, sem migração. Desde a 3.1 (campos opcionais, sem migração): `paiId?` (página mãe: as páginas formam uma árvore; mãe que não existe ou ciclo = raiz), `ordem?` (posição entre as irmãs), `icone?` (chave de `ICONES_DE_PAGINA`, lista fechada), `estado?` (`rascunho | revisao | publicada`, as colunas do quadro) e `fixada?` (favorita). Desde a 3.3: `tipo?` (`"doc"` ou `"video"`) e `video?` (`VideoDaPagina`: `arquivo?` em `arquivos/`, ou `caminho?` de um arquivo deste computador que não é copiado, ou `url?` de fora; `duracao?`, `transcricao?` e `capa?` em `arquivos/`, `capitulos?: { t, titulo }[]`). `normalizarVideo()` confere tudo: caminho de anexo no formato `AAAA/nome` sem `..`, link só `http(s)`, capítulos com tempo válido. Desde a 3.14: `tarefaIds?` (tarefas a que a página serve; ela aparece em "Links e documentos" de cada uma).
- **Jornada** (rotina do dia e ponto, 3.5; coleção nova e opcional `jornada.json`, sem migração). Os itens são de dois tipos, separados pelo id:
  - **DiaDaJornada** (`id` = a data `AAAA-MM-DD`, `tipo: "dia"`): `data, planejado (false = o plano ainda é o dia padrão daquele dia da semana), blocos: BlocoDaJornada[], ponto: { entrada, saida, pausas: { inicio, fim|null }[] } (horas "HH:MM"), folga, jornadaMin|null e pausaMin|null (o esperado no dia, fixado quando a entrada é registrada), obs, criadoEm, atualizadoEm`.
  - **ConfigDaJornada** (`id: "config"`, `tipo: "config"`): `jornadaMin (480), pausaMin (60), diasDeTrabalho (0 = domingo ... 6 = sábado; padrão 1 a 5), descontarPausa (true), saldoInicialMin, padrao: { "0".."6": BlocoDaJornada[] } (o dia padrão de cada dia da semana), atualizadoEm`.
  - **BlocoDaJornada**: `id ("bl..."), inicio, fim ("HH:MM", fim depois do início, no mesmo dia), titulo, tipo ("tarefa" | "atividade" | "pausa"), tarefaId? (só em bloco de tarefa), nota?, feito?`.
  - `lerJornada(dados.jornada)` (`lib/jornada.ts`) separa a configuração dos dias. **A hora de saída, a hora extra e os saldos não são gravados**: são conta (ver seção 6).
- **Link interno** (2.11): dentro de qualquer texto em Markdown, `[rótulo](nexo:tarefa/<id>)`, `nexo:pagina/<id>`, `nexo:categoria/<id>`, `nexo:pessoa/<nome codificado>` ou, desde a 3.14, `nexo:nota/<id>` (folha do bloco de notas; leva a `/notas?n=<id>`). É só texto no campo: versão antiga do app mostra o link cru. A rota de destino é calculada por `linkInterno()` (`lib/texto-rico.ts`), nunca lida do texto.
- **Texto rico = Markdown no mesmo campo de texto** (2.9, sem migração): `nota.texto` e `registro.anotacoes` são editados no editor rico e guardam **Markdown**. Continua sendo uma string no JSON: versões antigas do app abrem e mostram o texto com a marcação à vista, sem perder nada. O texto antigo (puro) é Markdown válido; uma quebra de linha simples conta como quebra (`breaks: true`). O editor escreve `<` como `&lt;` e põe `\` antes de `* _ [ ] ~` soltos: por isso, **para mostrar um trecho como texto use `paraTextoPlano()`** (`lib/texto-rico.ts`), nunca o campo cru. Imagem colada vira arquivo em `arquivos/AAAA/` e no texto fica `![nome](arquivos/AAAA/arquivo.png)` (caminho relativo à pasta de dados; no espelho `.md` vira `../arquivos/...`). Os demais campos (`resumoIA`, `decisoes`, `impedimentos`, `descricao`) continuam sendo digitados como texto puro, mas são mostrados pelo mesmo leitor de Markdown.
- **Tags** (3.16, nenhum campo novo): `tags: string[]` existe em Tarefa, LinkDoc, Pagina, Pessoa e Modelo. **Não há cadastro de tags**: a tag é o texto dentro de cada item, e o inventário (quais existem, quantos itens usam cada uma) é conta feita na hora por `inventarioDeTags()` (`lib/tags.ts`). Duas tags são a mesma quando só mudam maiúsculas e espaços (`chaveDaTag()`); acento, plural e hífen diferentes são tags diferentes, mostradas como "parecidas". Renomear, juntar e tirar regravam os itens que usam a tag, cada um pela gravação normal.
- IDs: `novoId(prefixo)` = prefixo + base36(timestamp) + aleatório. Validados no servidor por `ID_VALIDO` (`/^[a-zA-Z0-9_-]{1,80}$/`).
- Datas de calendário são strings `AAAA-MM-DD` no fuso local (`hojeISO()`); carimbos são ISO UTC (`agoraISO()`).

### Preferências de interface (localStorage, não são dados)
Ficam no navegador com o prefixo `nexo:` (via `usePref` de `lib/preferencias.ts`) e podem ser perdidas sem prejuízo: `tema`, `lateralRecolhida`, `ordem`, `filtroStatus`, `visaoTarefas`, `recentesPrimeiro`, `agrupamentoPendencias`, `soMeus`, `rotina` (`{ ultimoPlanejamento, ultimaRevisao, abrirSozinho }`) e `lembretesAdiados` (`{ idDoLembrete: dataAtéQuando }`) e `meusNomes` (lista de nomes pelos quais o usuário aparece como responsável de um passo), `aparencia` (`{ acento, matiz, intensidade, neutros, escuro, cantos, fonte, movimento, lateral, fundo }`, ver `lib/aparencia.ts`; `matiz`, `intensidade`, `neutros` e `escuro` são da 3.13 e entram com o padrão em quem já tinha a preferência gravada), `moldura` (largura da barra lateral, ordem e itens escondidos, seções, ferramentas da barra superior, barra de status e, desde a 3.9, `acompanharSeparado`: as cinco telas de acompanhar como itens soltos no menu, padrão `false`; ver `lib/moldura.ts`) e `recentes` (ids das últimas tarefas abertas), `novidadesVistas` (para qual versão o aviso "o que há de novo" já apareceu), `paginasArea` (jeito de trabalhar na tela de Páginas: visão (documentos, quadro, lista, vídeos ou mapa), abas abertas, o que está recolhido na árvore, painel, modo ler/editar), `player` (velocidade, volume, mudo e legenda do player) e `videoPosicoes` (onde cada vídeo parou, para retomar) e `sessao` (a sessão de foco em andamento: `{ tarefaId, inicio, alvoMin, fim?, nota? }`), `jogo` (`{ ligado, meta, celebrar }`) e `jogoVisto` (o que já foi comemorado: `{ conquistas[], nivel, meta, concluidas }`), `jornadaAvisos` (avisar quando um bloco da rotina começa ou está acabando) e `jornadaAvisados` (`{ data, chaves[] }`: os avisos da rotina que já apareceram hoje, para não repetir). Desde a 3.8: `visoesTarefas` (visões salvas da lista de tarefas, `normalizarVisoes()` em `components/tarefas/filtros.ts`), `fechamento` (`{ abrirAoSair }`), `notificacoes` (`{ ligado, rotina, lembretes }`, desligado por padrão, `lib/notificar.ts`) e `notificados` (`{ data, ids[] }`: lembretes críticos que já viraram aviso do Windows ou já foram vistos hoje). Desde a 3.9: `acompanharAba` (a última das cinco telas de acompanhar aberta, para o item "Acompanhar" do menu abrir nela; só vale um dos cinco endereços, senão Radar). Desde a 3.13: `telaHoje` (`{ ocultos, laterais, primeiro, nome }`: blocos escondidos da tela Hoje, ordem dos painéis da direita, o que vem primeiro e o nome da saudação; `normalizarTelaHoje()` em `lib/tela-hoje.ts`). Desde a 3.16: `boasVindas` ("feito" depois que a tela de boas-vindas foi concluída ou pulada), `primeirosPassos` ("ativo" ou "dispensado": o bloco de primeiros passos da tela Hoje; quem liga são as boas-vindas), `antesDoExemplo` (as preferências que falam de dados, postas de lado enquanto se vê o exemplo e devolvidas na volta), `proximaAcaoDispensadas` (`{ data, chaves[] }`: as sugestões da Próxima ação dispensadas hoje com "Agora não"; no dia seguinte começa do zero), `perfis` (`{ v: 1, ativo, proprios[], memoria{} }`: o perfil de uso em uso, os perfis próprios e como cada perfil foi deixado; lido por `normalizarPerfis()`; perder esta chave perde os nomes e as memórias, **nunca o arranjo em uso**, que continua em `moldura` e `telaHoje`), `telaInicial` (a tela em que o app abre, lista fechada `INICIOS`), `passosDiferentes` (pares de passos parecidos que o usuário disse que são diferentes, até 300; a chave é feita do texto, não do id), `tagsDiferentes` (grupos de tags parecidas que o usuário disse que são diferentes, para a aba Tags não perguntar de novo; lista de textos, até 200). Desde a 3.30: `promptsOrdem` (ordem da lista de prompts: `recentes`, `usados` ou `nome`) e os **valores preenchidos de cada prompt** (`nexo:prompt-valores:<id>`, `lerValoresDoPrompt()` em `lib/rascunhos.ts`: `{ em, valores }`, valem 14 dias, até 400 mil caracteres; são do momento, não do prompt, e perder não prejudica). Desde a 3.31: `linhaDoTempo` (`{ modo, altura, recenteAberto }`: como a linha do tempo mostra os registros, `completos | previa | compactos`, a altura da prévia `baixa | media | alta` e se o mais recente fica aberto; `normalizarExibicaoDaLinha()` em `lib/linha-do-tempo.ts`; o que está aberto ou recolhido em cada tarefa não é guardado). Desde a 3.33: `conversa-rascunhos` (`{ nova: { tarefaIds, noNexo, categoriaId, tamanho }, textos: { nova | <id da conversa> | resposta:<id>: texto } }`: o que está sendo escrito no Perguntar; `normalizarRascunhosDaConversa()` em `lib/conversa.ts`, que recusa `__proto__` e afins; a chave antiga `nexo:pergunta` vira conversa uma vez e é apagada). Desde a 3.28: `limiteCopilot` (quantos caracteres o Copilot do usuário aceita numa mensagem; lista fechada `LIMITES_DO_COPILOT` de `lib/copilot.ts`, 0 = sem limite, padrão 10.000). Desde a 3.11: `tarefaMaisOpcoes` (se "Mais opções" do formulário de nova tarefa abre aberto; só o booleano `true` liga, qualquer outra coisa vale fechado; muda só quando o usuário abre ou fecha ao criar). Tudo o que é lido do localStorage passa por uma função `normalizar*()` com listas fechadas: valor desconhecido vira o padrão. O `usePref` já nasce com o valor lido (não monta no padrão para depois "pular"), o que é seguro porque nada que depende de preferência é desenhado no servidor. Nada que o usuário não possa perder vai para o localStorage. As únicas coisas além de preferência que moram lá são os **rascunhos do editor de registro** (`nexo:rascunho:...`), o **texto pendente de uma folha do bloco de notas** (`nexo:nota-pendente:...`), o **texto ainda não guardado do "Anotar rápido"** (`nexo:anotarPendente`) **o que foi escrito sobre uma sessão de foco ainda não registrada** (dentro de `nexo:sessao`) , **a reunião em andamento no modo reunião** (`nexo:reuniao:<tarefaId>`) **o que está sendo escrito na tela Perguntar** (`nexo:conversa-rascunhos`) e **o texto ainda não gravado de um prompt da biblioteca** (`nexo:prompt-pendente:<id>`), ver seção 4: são cópia de segurança do que ainda não foi salvo, não dado. O registro só existe de verdade quando é gravado na pasta de dados.

---

## 6. Funcionalidades (telas)

O detalhe de cada tela está em `docs/funcionalidades.md` (a tabela completa e uma seção por funcionalidade). Aqui, o resumo:

| Rota | O que é |
|---|---|
| `/` Hoje | Página inicial: próxima ação, reuniões de hoje, captura rápida, precisa de você, foco de hoje, semana, aguardando, rotina e progresso. Sob medida pelo Personalizar > Hoje. |
| `/tarefas` | Lista em grade, lista ou quadro; filtros (texto, categoria, status, tags), visões salvas, seleção e ações em lote. |
| `/tarefas/[id]` | A tarefa: propriedades editáveis no lugar, linha do tempo, panorama da IA (com "O que falta" e "Sugestões do Copilot"), pendências (cada passo editável no lugar, passo solto, descartar), checklist, links e documentos, dependências, pessoas. |
| `/tarefas/[id]/reuniao` | Modo reunião: pauta, anotações, captura de decisões e passos, transcrição, ata. |
| `/rotina` | O dia em blocos de horário, o ponto com a hora de sair e o banco de horas. |
| `/pendencias` | Todos os passos em aberto, por tarefa, prazo ou pessoa; cada um editável na linha (texto, responsável, prazo), com descartar e "Adicionar passo"; juntar repetidos; mensagem de cobrança. |
| `/notas` | Bloco de notas: folhas livres organizadas pelo Copilot (JSON com prévia). |
| `/paginas` | Documentação: páginas em árvore, abas, leitura, quadro, lista, vídeos, mapa e histórico de versões; diagramas Mermaid; baixar em PDF ou HTML (uma, várias, juntas ou num `.zip`). |
| `/perguntar` | Perguntar ao Copilot (conversa, 3.33): conversas sobre as tarefas escolhidas, fontes numeradas, resposta em JSON com citações, guardar como página e levar para a tarefa. |
| `/prompts` | Estúdio de prompts: modos Usar (formulário com campos de tipo e prévia) e Escrever (texto com os campos destacados, `{{` que completa, blocos, painel Campos e Conferência); modelos com prévia, criar e melhorar com o Copilot, baixar e importar. |
| `/categorias`, `/categorias/[id]` | Categorias (com a página de cada uma) e a aba Tags (`?aba=tags`). |
| `/pessoas` | Pessoas e times, detalhe de cada um, "para falar com", importar do Outlook. |
| `/links` | Banco de links e arquivos, com status e vínculo a várias tarefas. |
| Acompanhar | Item do menu que junta `/radar`, `/diario`, `/decisoes`, `/revisao`, `/relatorios` e `/conquistas` com abas em comum. |
| `/busca?q=` | Busca em tudo, com todas as palavras, em lotes. |
| `/configuracoes` | Três abas: Dados, Trabalho (`?aba=trabalho`) e Aparência (`?aba=aparencia`). |

As seções de `docs/funcionalidades.md`, por assunto (procure pelo título):

- **Tela Hoje e o dia**: “Próxima ação e reuniões do dia (3.21)”; “Piloto visual da tela Hoje (3.12)”; “Rotina e lembretes (o app lembra o usuário do que fazer)”; “Rotina: blocos do dia, ponto e banco de horas (3.5)”; “Aprender usando (3.22)”.
- **Moldura, personalização e perfis**: “Moldura (components/Shell.tsx)”; “Perfis de uso (3.20)”; “Personalização (3.13)”; “O que há de novo (3.0, atualizado na 3.23)”.
- **Tarefa, linha do tempo e passos**: “Página da tarefa (3.7)”; “Editor de registro, formulário de tarefa e regras da tarefa”; “Passo no lugar e "o que falta" do panorama (3.34)”; “Panorama da tarefa (3.26)”; “Linha do tempo recolhível (3.31)”; “Novidades da 3.19 (passos sem repetição)”; “Novidades da 3.18 (a tarefa nasce pronta)”; “Novidades da 3.17 (cinco itens do backlog, a pedido do dono: "faça todos")”; “Novidades da 3.8 (dia a dia, UX e pontas do backlog)”; “Esperando quem, modelos de tarefa e sessão de foco (2.8)”; “Esperando mais de uma pessoa (3.32)”; “Modo reunião (2.12)”.
- **Links, anexos e visores**: “Links e documentos como material de trabalho (3.14)”; “Citar links e documentos com # (3.25)”; “Visor de arquivos: ver o anexo por dentro do app (3.15)”; “Visor de imagem (3.14.1)”.
- **Texto, editor e documentação**: “Editor de texto rico (2.9)”; “Componentes do documento (3.2)”; “Páginas de conhecimento e links internos (2.11)”; “Documentação: páginas em árvore, abas, leitura e quadro (3.1)”; “Reorganizar as páginas (3.24.2)”; “Mapa das páginas e histórico de versões (3.4)”; “Página de vídeo (3.3)”; “Diagramas Mermaid (3.29)”; “Desenho SVG no texto (3.31)”; “Baixar páginas em PDF e HTML (3.29)”.
- **Organizar: pessoas, categorias e tags**: “Pessoas e times”; “Criar sem sair de onde está e tags (3.16)”.
- **Acompanhar, perguntar e prompts**: “Radar (2.14; "Radar das frentes" até a 3.5)”; “Visões de acompanhamento (3.23)”; “Conquistas: nível, meta do dia e comemorações (2.10)”; “Conversar com o Copilot (3.33)”; “Perguntar ao Nexo (2.13)”; “Estúdio de prompts (3.30)”; “Biblioteca de prompts (3.29)”.
- **Acabamento e medição**: “Passada final e auditoria visual (3.24)”; “Listas de seleção sempre à vista (3.28.1)”.

---


## 7. Integração com o Copilot (sem API)

Tudo em `lib/prompts.ts`.

### Prompts disponíveis
| Função | Onde aparece | Retorno colado volta para |
|---|---|---|
| `promptRegistro(t, cat, r)` | Editor de registro | campos do registro (via `interpretarResposta`) |
| `promptPanorama(t, cat, ctx)` (em `lib/panorama.ts`, desde a 3.26) | Página da tarefa (cartão da lateral e menu Copilot) | `tarefa.panoramaIA` (via `lerPanorama`: JSON, ou o formato antigo por títulos), o anterior vai para `panoramasAnteriores` |
| `promptPrepararReuniao(t, cat)` | Página da tarefa | não é salvo (uso livre) |
| `promptTranscricao(t, cat, parte, opcoes)` | Modo reunião (Transcrição) | campos da reunião em andamento (via `interpretarResposta` e `comRespostaDaTranscricao`) |
| `promptCategoria(cat, tarefas)` | Página da categoria | não é salvo |
| `promptRelatorio(tarefas, cats, ini, fim, foco)` | Relatórios | não é salvo |
| `promptNotas(nota, tarefas, cats)` (em `lib/notas.ts`) | Bloco de notas | propostas (via `interpretarNotas`), aplicadas só depois da prévia |
| `montarTurno(conversa, pergunta, dados)` (em `lib/conversa.ts`, 3.33; a primeira pergunta leva o prompt completo, as outras só a continuação) | Perguntar (conversa) | a resposta da conversa (via `lerRespostaDaConversa`: JSON, ou texto livre se o usuário aceitar), com as citações ligadas; vira página ou registro da tarefa (`registroDaResposta`) depois da prévia |
| `promptPergunta(pergunta, fontes)` (em `lib/perguntar.ts`) | não é mais usado por tela desde a 3.33 (continua testado) | |
| `promptMelhorar(texto, objetivo, definicoes, foco)` (em `lib/biblioteca-prompts.ts`, 3.29; campos com tipo e "o que melhorar" na 3.30) | Prompts > Melhorar com o Copilot | o texto do prompt (via `lerMelhoria`: bloco de código, títulos `## PROMPT MELHORADO`, `## O QUE MUDOU`, `## PERGUNTAS` com ou sem `##`, ou a resposta inteira), depois da comparação; o de antes vai para `anteriores`; opções escritas no nome (`{{tom: a | b}}`) viram definição ao guardar |
| `promptCriar(pedido)` (em `lib/biblioteca-prompts.ts`, 3.30) | Prompts > Criar com o Copilot | um prompt novo (via `lerPromptCriado`: seções `NOME`, `PARA QUE SERVE`, `PROMPT` (bloco de código) e `PERGUNTAS`, com ou sem `##`), depois da prévia; as opções no nome viram definições |
| `promptDesenhoSvg(pedido)` (em `lib/svg.ts`, 3.31) | Editor rico > `/` Desenho SVG > Peça ao Copilot | o código do desenho na janela (via `prepararSvg`: acha o `<svg>` no meio da conversa e da cerca de código), depois da prévia; vira um arquivo `.svg` e uma imagem no texto |
| os prompts da biblioteca (`/prompts`) | Prompts > Usar | não é salvo (é o prompt do usuário, com os campos preenchidos por `preencherPrompt()`, tarefa e página puxadas dos dados na hora; conta um uso) |

Todos incluem o contexto (cabeçalho da tarefa, histórico resumido, passos em aberto) e regras: português do Brasil, **não inventar** nada fora do que foi dado, seção vazia = "Nenhum", títulos de seção sozinhos na linha com `## `.

### Tamanho: o limite do Copilot (3.28)
O Copilot do navegador tem um teto de caracteres por mensagem e, acima dele, corta o fim **sem avisar** (a resposta sai sobre meia reunião como se fosse a reunião inteira). O teto muda com o plano e a versão, então quem diz qual é o usuário (preferência `limiteCopilot`, em Configurações > Trabalho, padrão 10.000).
- **Todo prompt que vai para o Copilot passa por `CopiarPrompt`** (`components/tarefa/CopiarPrompt.tsx`), ou, quando a tela tem um botão próprio, confere `partesDoPrompt(prompt, limite)` e troca para o `CopiarPrompt` quando há mais de uma parte (Relatórios e Perguntar fazem assim). Prompt que cabe é um botão só, como sempre. Prompt maior vira uma parte por botão (`data-slot="prompt-em-partes"`, botões com `data-parte`), com o aviso e o seletor do limite: a parte 1 pede para o Copilot não responder ainda, as do meio pedem "Recebi a parte N" e só a última manda juntar e responder no formato da parte 1. Cada parte, aviso incluído, fica dentro do teto, e juntas trazem o prompt inteiro (`corpoDaParte()`, testado).
- **Transcrições** (modo reunião e vídeo) continuam em partes que são prompts completos (cada uma pede a sua resposta), mas o tamanho de cada parte agora sai do limite: `tamanhoDaParte(limite, resto)`, onde `resto` é o tamanho do prompt sem a transcrição.
- **"Colar o que copiei"** (`ColarDoCopilot`, `data-slot="colar-do-copilot"`) fica no título de todo passo de colar a resposta (`PassoCopilot` ganhou `acao`): lê a área de transferência com o clique e põe no campo. Se o que está copiado ainda é o prompt (`aindaEhOPrompt()`: começa como uma das partes, ou com os primeiros 200 caracteres do prompt), avisa e não cola.
- **Prompt novo**: use `CopiarPrompt` e, se a resposta volta para o app, `ColarDoCopilot` no passo de colar. Não escreva outro botão de copiar prompt.

### Contrato do formato de resposta (registro)
```
## RESUMO
## DECISÕES
## PRÓXIMOS PASSOS        - ação (responsável: Nome)
## IMPEDIMENTOS
## PARTICIPANTES
## PASSOS CONCLUÍDOS      texto exato de passos antigos que foram resolvidos
```
`interpretarResposta()` é tolerante porque o texto copiado do Copilot perde formatação: aceita título com ou sem `##`, `**negrito**`, `:` no final, número na frente, acentos ou não, maiúsculas ou não. Itens de lista aceitam `-`, `*`, `•`, `1.`, `[ ]`. Se nenhuma seção for reconhecida, tudo vai para o resumo e a interface avisa. `PASSOS CONCLUÍDOS` é casado com os passos abertos por `mesmoTexto()` (normalizado, por inclusão) e o usuário confirma na tela antes de salvar.

**Se mudar o formato pedido em qualquer prompt, atualize `interpretarResposta` e o `MAPA` de títulos junto, e teste com uma resposta colada de verdade.**

### Panorama: resposta em JSON (`lib/panorama.ts`, 3.26)
O contrato está no próprio prompt: `{ "nexo": "panorama", "ref", "saude", "motivo", "situacao", "marcos": [{data, texto}], "pendencias": [{passo, tipo, texto, responsavel, prazo}], "riscos": [{texto, gravidade}], "proximos_passos": [{texto, responsavel}], "perguntas": [], "mudancas": [], "mensagem" }`, dentro de um bloco ```json. **Desde a 3.34 os passos em aberto vão com código** (`[P1]`, `[P2]`..., `apelidosDosPassos()`) e a resposta devolve o código em `pendencias[].passo`, com o `tipo` (`passo | retorno | dependencia | outro`); `ref` é a conferência da lista de passos (`refDosPassos()`), copiada de volta. `lerPanorama(resposta, tarefa)` troca o código pela ligação com o passo (`ligarPassos()`); se a `ref` não bate (os passos mudaram entre copiar e colar), os códigos não valem, a prévia avisa e a comparação volta a ser pelo texto. **O código e a `ref` nunca são gravados.** `proximos_passos` são só ações novas: o prompt proíbe repetir um passo em aberto ali. `lerPanorama()` só devolve a leitura (não grava nada); quem grava é a tela, depois da prévia. O formato antigo por títulos (`## SITUAÇÃO ATUAL`, `## LINHA DO TEMPO RESUMIDA`, `## PENDÊNCIAS E RESPONSÁVEIS`, `## RISCOS E IMPEDIMENTOS`, `## SUGESTÃO DE PRÓXIMOS PASSOS`, `## MENSAGEM DE STATUS`) continua sendo lido, com ou sem `##`. Detalhes em "Panorama da tarefa (3.26)".

### Conversa do Perguntar: resposta em JSON (`lib/conversa.ts`, 3.33)
O contrato está em `FORMATO_DA_RESPOSTA`: `{ "nexo": "conversa", "resposta" (Markdown com as citações [F1]), "confianca" (alta | media | baixa), "faltou", "para_a_tarefa": { titulo, resumo, decisoes[], proximos_passos[{texto, responsavel, prazo}], impedimentos[] }, "perguntas_seguintes" [] }`, num bloco ```json. As perguntas seguintes levam só `LEMBRETE_DO_FORMATO`. `lerRespostaDaConversa()` só devolve a leitura (não grava): acha o JSON puro, na cerca ou com conversa em volta, conserta o que a IA costuma errar (`repararJson`: quebra de linha crua dentro do texto, `\*` do Markdown, vírgula sobrando), aceita nomes de campo parecidos e recusa o próprio prompt colado de volta. JSON cortado ou sem `resposta` é erro, e a tela oferece `PEDIR_O_FORMATO`. A numeração das fontes vale para a conversa inteira (F1 a F99, `CITACAO` de `lib/perguntar.ts`). **Se mudar o contrato, mude `FORMATO_DA_RESPOSTA`, o leitor e `testes/conversa.test.mjs` juntos.**

### Bloco de notas: resposta em JSON (`lib/notas.ts`)
Pede **JSON** (como o panorama, desde a 3.26), porque uma folha pode render vários itens em várias tarefas. O contrato está no cabeçalho de `lib/notas.ts`: `{ "nexo": 1, "itens": [...], "sobras": "..." }`, com itens de tipo `registro`, `tarefa` e `passo_concluido`.
- As tarefas abertas vão no prompt com um **apelido** (`[T1]`, `[T2]`...), que a IA copia com mais segurança do que o id. `apelidosDasTarefas()` dá sempre a mesma ordem (criação, depois id). O leitor confere o apelido contra o título que a IA devolve e, se não baterem, deixa o item em dúvida para o usuário escolher a tarefa.
- `interpretarNotas()` só devolve **propostas**: não grava nada. Acha o JSON puro, dentro de cercas de código ou com conversa em volta; se vier cortado, devolve erro claro.
- A primeira versão não deixa a IA mudar status, prazo ou prioridade de tarefa existente, de propósito: é arriscado aplicar em lote.
- **Tarefa nova com o que aconteceu dentro dela**: o item `tarefa` pode trazer um `ref` (`N1`, `N2`...) e os itens `registro` apontam para ele no campo `tarefa`. É o caso comum de "anotei uma reunião de uma demanda que ainda não está no app": a demanda vira tarefa e a reunião vira um registro dentro dela. O prompt diz com todas as letras que reunião nunca vira tarefa.
- **Não perder informação é regra do prompt e do app.** O prompt pede um resumo completo e organizado (sem limite de linhas), em tópicos quando as notas explicam um processo, e que dúvidas viram passos. Como a IA encurta mesmo assim, o app não depende dela: guarda o texto original (ver seção 4), avisa quando os trechos copiados somam menos de 60% da folha e transforma as `sobras` numa proposta de nota, desmarcada, que o usuário pode guardar numa tarefa. Sobras não guardadas ficam em `nota.sobras`, em destaque na folha arquivada.
- A data de um registro sem data nas notas vem como hoje, marcada para conferir, e é editável na prévia. O marco "Tarefa criada" de uma tarefa nova leva a data do registro mais antigo que entra nela.
- **Se mudar o contrato, mude o prompt, o leitor e `testes/notas.test.mjs` juntos.**

---

## 8. Estrutura do código

A árvore completa, arquivo por arquivo, está em `docs/estrutura.md`. Em resumo: `app/` (as telas e `app/api/`, as rotas), `components/` (`ui/` é o kit genérico; o resto é do app, por assunto), `lib/` (regras puras, servidor e cliente; **acesso a disco só em `lib/armazenamento.ts`**), `testes/`, `scripts/` (instalação sem git) e `proxy.ts`.

Convenções:
- **Código, nomes e textos em português** (variáveis, funções, rotas, mensagens). Mantenha.
- Componentes de tela são client components (`"use client"`); acesso a disco só em `lib/armazenamento.ts`, chamado pelos route handlers.
- Toda escrita de dados passa pelo Provider (nunca `fetch` direto para gravar, exceto backup/lixeira em Configurações).
- Textos da interface: tom natural, direto, sem "cara de IA". **Não use travessão (—)** em textos visíveis nem em documentos (preferência do usuário).
- Interface sempre com o kit de `components/ui` e `components/comum.tsx` (seção 13). Nada de elemento nativo do navegador onde o kit tem substituto.

---


## 9. Distribuição para a máquina corporativa (sem git clone)

O repositório é **público** de propósito. Três caminhos, do mais simples ao mais resistente:

1. **PowerShell** (`scripts/instalar-nexo.ps1`): baixa o zip do codeload (ou arquivo por arquivo via API + raw), guarda a versão atual em `<pasta>-anterior`, espelha com `robocopy /MIR /XD node_modules .next`, roda `npm install` + `npm run build` e cria atalho "Nexo" na área de trabalho. Recusa rodar se a pasta de dados estiver dentro da pasta do app. Texto só ASCII (PowerShell 5.1 lê .ps1 sem BOM como ANSI). Usa `throw` (não `exit`) para não fechar a janela quando rodado via `irm | iex`.
   ```powershell
   irm https://raw.githubusercontent.com/Lajuro/nexo-tarefas/main/scripts/instalar-nexo.ps1 | iex
   ```
2. **Git Bash** (`scripts/baixar-nexo.sh`): tenta o pacote tar.gz/zip, depois API + arquivo por arquivo, depois a **lista de arquivos embutida** no próprio script; nos dois últimos confere cada arquivo pelo hash do git (com git instalado, numa chamada só).
   ```bash
   bash baixar-nexo.sh -i nexo-app    # primeira vez: baixa, instala e faz o build
   bash baixar-nexo.sh -fi nexo-app   # atualizar sem perguntar
   ```
3. **Offline** (`scripts/nexo-offline.sh`): o projeto inteiro embutido em base64 (tar.gz + SHA-256). Para quando nada de rede funciona: levar o arquivo para a máquina e rodar com `bash`.
   ```bash
   bash nexo-offline.sh -i nexo-app
   ```

### Os instaladores do Git Bash (3.24.1)
Pedido do dono: cara de CLI (cores, passos, perguntas), flags em inglês com letra curta, e perguntar antes de usar uma pasta que já tem arquivos. O CLI é o mesmo nos dois e mora em `scripts/copia/comum.sh`.
- **Flags** (`-h` mostra todas): `-f, --force`, `-i, --install` (npm install + build), `-y, --yes`, `-n, --dry-run`, `-q, --quiet`, `-v, --version`, `-h, --help`, `--no-backup`, `--no-color` (ou `NO_COLOR=1`). Só no offline: `-l, --list`. Só no baixar: `-r, --ref`, `-m, --method` (`auto`, `archive`, `api`, `manifest`), `-g, --git`, `-k, --insecure`. Letras juntas valem (`-fi`, `-fm archive`, `-rmain`). **Os nomes antigos em português** (`--forcar`, `--instalar`, `--inseguro`, `--metodo`, `--ajuda`, e os modos `zip` e `lista`) **continuam aceitos**, sem aparecer na ajuda, para comando salvo em algum lugar não quebrar.
- **Pasta de destino** (`analisar_destino` e `confirmar_destino`): nova ou vazia, segue; com o Nexo, pergunta se atualiza (padrão sim); com outra coisa, pergunta se usa mesmo assim (padrão não); com o mesmo conteúdo (no offline, o carimbo bate com o da instalação), diz que já está em dia e não faz nada. A pergunta lê de `/dev/tty`, então funciona com `curl ... | bash`. **Sem terminal, ou com a variável `CI`, nunca pergunta**: para e ensina o `-f`. `-y` responde sim a tudo.
- **Atualizar não perde nada**: (1) a versão atual vai para `<pasta>-anterior` antes de qualquer mudança (sem `node_modules`, `.next` e `.git`), o mesmo nome que o PowerShell usa; (2) `node_modules` e `.next` ficam onde estão; (3) os arquivos que saíram do Nexo são retirados (uma rota apagada no repositório continuaria sendo compilada na pasta antiga). A lista do que é do Nexo vem do `.nexo-instalacao`, que cada instalação grava na pasta (versão, commit, carimbo, método e os arquivos; está no `.gitignore`). Sem ele (instalação feita por um script antigo ou pelo PowerShell), só sai o que está nas pastas de código (`app components lib scripts testes .github`) e só com a cópia anterior garantida; (4) caminho com `..` ou que passa por um atalho para fora da pasta é ignorado.
- **A pasta de dados é sagrada** (`conferir_pasta_de_dados`): lê `NEXO_DATA_DIR` ou o `dataDir` do `~/.nexo/config.json` (no Git Bash, também o de `%USERPROFILE%`, com `cygpath`) e recusa instalar numa pasta que contém a pasta de dados, antes de tocar em qualquer coisa. Mesma regra do app e do PowerShell.
- **`-i`**: confere o Node antes (`>= 20.9`, o que o Next 16 pede), avisa se o Nexo está aberto (no Windows, o build pode falhar com arquivos travados) e, com `-q`, guarda a saída do npm e mostra o fim dela se falhar.
- **O offline se defende de cópia ruim**: confere o SHA-256 do pacote, avisa logo de cara quando o arquivo foi cortado ao copiar (a última linha é `# fim do nexo-offline.sh`) e aceita fim de linha do Windows (CRLF, reescrito num temporário).
- **WSL**: avisa que o Nexo ficaria dentro do Linux do WSL (no Windows, o certo é o Git Bash).
- **Testes**: `bash testes/copia.test.sh` monta um repositório temporário com o estado da pasta e testa o gerador, o gancho num push de verdade e os dois instaladores, sem rede: o GitHub é de mentira (`file://`), o npm é um script falso e as perguntas são respondidas por um terminal simulado (`script`).

### Os scripts de cópia são gerados: sempre antes do push para a `main`
**Regra: todo push para a `main` leva o `baixar-nexo.sh` e o `nexo-offline.sh` gerados a partir daquele commit.** Os dois são fotos do repositório; se não forem refeitos, quem instala sem git recebe uma versão velha. Foi o que aconteceu da 3.17 à 3.24: o workflow que fazia isso não rodava (a conta do GitHub está bloqueada por cobrança) e ninguém viu.
1. **Faça o commit** das suas mudanças. O gerador monta a partir do commit, nunca da pasta, e recusa rodar com mudança fora dele.
2. `bash scripts/gerar-scripts-de-copia.sh --commit` gera os dois e faz o commit `chore: atualiza scripts de cópia sem git` só com eles. Sem `--commit`, gera e mostra o comando (útil para um agente que precisa pôr as linhas de autoria no commit).
3. `git push`.

- **Gancho de pre-push** (`.githooks/pre-push`): barra o push para a `main` se os scripts não estiverem em dia com o commit enviado, e mostra o comando. **Ligue em cada cópia do repositório, uma vez: `git config core.hooksPath .githooks`** (sessão nova de agente: ligue no começo, junto com o passo 8 da seção 12). Só em emergência: `git push --no-verify`, e gere os scripts logo depois. Push para outras branches não é conferido.
- **Como "em dia" é medido**: os dois scripts levam o **carimbo do conteúdo** (`CONTEUDO` no offline, `MANIFEST_CONTEUDO` no baixar): um hash de tudo o que está no commit, fora as partes geradas (o próprio `nexo-offline.sh` e os blocos `COMUM` e `MANIFESTO` do `baixar-nexo.sh`). Por isso o carimbo é o mesmo antes e depois do commit dos scripts, e `--check` (`bash scripts/gerar-scripts-de-copia.sh --check [commit]`) só compara textos: rápido e igual em qualquer sistema. **Qualquer arquivo mudado, até um `.md`, deixa os scripts velhos.**
- **O pacote sai do git** (`git archive` de uma árvore montada com o `baixar-nexo.sh` recém-gerado e sem o offline), não da pasta de trabalho: os mesmos bytes, modos e fins de linha do repositório em qualquer sistema (no Windows, com `core.autocrlf`, a pasta tem CRLF e o pacote não). Gerar de novo o mesmo commit dá os mesmos bytes.
- **Onde mexer**: o CLI comum está em `scripts/copia/comum.sh` (o gerador cola o que vem depois de `# >>> corpo` dentro dos dois instaladores); o instalador offline é `scripts/copia/offline.modelo.sh`; o resto do `baixar-nexo.sh` é editado nele mesmo, fora dos blocos gerados (o gerador recusa rodar se essa parte tiver mudança fora do commit). Depois de mexer: commit, `bash scripts/gerar-scripts-de-copia.sh --commit` e `bash testes/copia.test.sh`.
- **Workflow** (`.github/workflows/scripts-de-copia.yml`): a cada push na `main`, roda o `--check` e só gera e faz o commit se os scripts estiverem velhos. **Desde 18/11/2026 ele não roda**: o GitHub não inicia os jobs ("your account is locked due to a billing issue"). A regra acima não depende dele.

---

## 10. Segurança (o usuário é de AppSec, capriche)

- Servidor só em `127.0.0.1` (flag `-H` nos scripts do `package.json`).
- `proxy.ts` vale para as telas e para a API (menos os estáticos do build e as três rotas de envio, abaixo): recusa `Host` que não seja `localhost`/`127.0.0.1`/`[::1]` (DNS rebinding). Na API, recusa também qualquer pedido que o navegador marque como vindo de outro site ou de outra porta (`Sec-Fetch-Site` diferente de `same-origin`/`none`): em escrita barra CSRF, em leitura impede outra página aberta no navegador de pedir os dados. Em escrita confere ainda o `Origin`. A regra mora em `lib/origem.ts` (`motivoDaRecusa()`).
- **Rotas de envio ficam fora do proxy (3.24.2)**: `/api/midia`, `/api/arquivos` e `/api/importar` (`ROTAS_DE_ENVIO`). Com o proxy no caminho, o Next copia o corpo de todo pedido para a memória e **para em 10 MB sem dar erro** (`experimental.proxyClientMaxBodySize`): o resto é descartado e a rota recebe só o começo. Até a 3.24.1, vídeo acima de 10 MB era gravado cortado, e anexo e export acima disso falhavam. Subir o limite não serve (a cópia é na memória, e um vídeo pode ter 4 GB). Por isso as três ficam fora do `matcher` (que é texto fixo, lido no build) e **cada handler começa com `recusaDaRota(req)`**, a mesma regra do proxy. `testes/api.sh` confere, no build de produção, que um vídeo de 25 MB e um anexo de 15 MB chegam inteiros, que o log não tem o aviso de corpo cortado, e que as três rotas recusam Host estranho, outro site, outra porta e Origin de fora, em leitura e em escrita. **Rota nova que recebe corpo grande: entra nas duas listas (o `matcher` e `ROTAS_DE_ENVIO`), chama `recusaDaRota()` em todo handler e ganha a mesma checagem no `testes/api.sh`.** Rota nova comum fica no proxy, sem fazer nada.
- **Cabeçalhos das telas** (`next.config.ts`): `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy` e `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy` (câmera, microfone, localização, pagamento, USB e serial desligados) e, no build de produção, uma **CSP** que só deixa o app falar com a própria máquina (`connect-src`, `img-src`, `font-src`, `form-action 'self'`), proíbe ser embutido (`frame-ancestors 'none'`) e plugin (`object-src 'none'`). `script-src` mantém `'unsafe-inline'` porque o Next inicia cada tela com scripts em linha (e o app injeta o do tema): a defesa contra script injetado continua sendo não interpretar HTML de usuário. Em desenvolvimento a CSP não é enviada (o Next usa eval e WebSocket). **Ao acrescentar recurso novo, não afrouxe a CSP para buscar algo de fora: o app não faz chamada externa.**
- IDs validados por regex antes de virar caminho; leitura de anexos confere se o caminho resolvido está dentro de `arquivos/` (path traversal).
- Anexos são servidos com `X-Content-Type-Options: nosniff` e `Content-Security-Policy: sandbox; frame-ancestors 'none'`; HTML e SVG de terceiros não executam no origin do app (HTML é servido como texto). **Quem manda nesses cabeçalhos é a rota** (`app/api/arquivos/route.ts`): os cabeçalhos de `next.config.ts` passam por cima dos da rota quando têm o mesmo nome, então a CSP das telas e o `X-Frame-Options` são aplicados a tudo **menos** a `/api/arquivos` (`SEM_POLITICA_DE_TELA`). **Da 3.0 à 3.14 isso estava errado**: a CSP das telas (que tem `script-src 'unsafe-inline'`) substituía o `sandbox` em produção, e um SVG anexado aberto direto no navegador podia rodar script na origem do app. Corrigido na 3.15 e travado por `testes/api.sh`, que roda contra o build de produção. Ao mexer em cabeçalho, confira com `curl -D -` no build, não só em desenvolvimento (onde a CSP das telas não é enviada e o problema não aparece).
- Upload grava com flag `wx` (nunca sobrescreve) e nome saneado, com teto de 200 MB (o arquivo passa pela memória do servidor).
- Restaurar backup só aceita nomes no padrão que o app cria (`NOME_DE_BACKUP`) e confere que o caminho resolvido está dentro de `_backups/`.
- **A resposta da IA é entrada não confiável.** O JSON colado no bloco de notas (`lib/notas.ts`) é validado campo a campo: tipos em lista fechada, datas reais no formato `AAAA-MM-DD`, tamanhos limitados (texto, itens, passos, pessoas), tarefa precisa existir e estar aberta. Ids são sempre gerados pelo app, nunca aceitos da resposta. Nada do que vem dela vira caminho, id ou código, e nada é gravado sem a prévia e a confirmação do usuário.
- **Texto colado é entrada não confiável** (2.9). O editor rico e o leitor de Markdown seguem as mesmas três regras, cobertas por `testes/texto-rico.test.mjs` e pelo e2e: (1) **HTML nunca é interpretado** na leitura (`lib/texto-rico.ts` devolve uma árvore própria e a tela desenha com React, sem `innerHTML`); no editor, HTML colado passa pelo esquema do ProseMirror, que só conhece os blocos do app; (2) **imagem só carrega se for anexo da pasta de dados** (`arquivos/AAAA/nome`, validado por `anexoDoSrc()`): `<img>` de página colada e `![](http...)` não viram imagem, então colar conteúdo de fora não dispara chamada externa nem pixel de rastreio; (3) **link só com `http`, `https` ou `mailto`** (`linkPermitido()`), aberto em nova aba com `rel="noopener noreferrer nofollow"`. Upload de imagem pelo editor aceita só PNG, JPG, GIF e WebP até 15 MB e, desde a 3.31, SVG (sempre mostrado numa `<img>`, ver "Desenho SVG" abaixo).
- **Diagrama e arquivo baixado** (3.29). O SVG do Mermaid **só aparece como `<img>`** (`data:image/svg+xml`), nunca como marcação (`securityLevel: "strict"`, `htmlLabels: false`): quem mostrar um diagrama em lugar novo usa `desenharDiagrama()` e o `url` dele. O HTML de uma página baixada (`lib/exportar-paginas.ts`) é montado da árvore do leitor com **tudo escapado por `esc()`** e leva a política `POLITICA_DO_DOCUMENTO` (sem script, sem nada de fora); imagem entra embutida, só anexo da pasta de dados. **O PDF sai da janela de imprimir do navegador do usuário** (3.30.1): o servidor devolve esse HTML, que é impresso num quadro isolado (`imprimirHtml()`, sandbox sem scripts). **O app não chama programa nenhum por fora** para fazer arquivo: até a 3.30 o servidor abria o Edge sem janela, e numa máquina corporativa o Edge fechava sem gravar (e um programa que abre o navegador escondido é o que antivírus e monitoração de empresa vigiam). Detalhes em `docs/seguranca.md`, 3.29 e 3.30.1.
- **Desenho SVG** (3.31). SVG é código e pode ter script: **na tela ele é sempre `<img>`** (anexo da pasta de dados no texto e no visor, `blob:` na prévia), nunca marcação, e o app não o limpa (a defesa é a `<img>`). Aberto direto, é servido com `SVG_FECHADO` (`sandbox; default-src 'none'`, `app/api/arquivos/route.ts`), conferido pelo `testes/api.sh`. `prepararSvg()` (`lib/svg.ts`) recusa `<!ENTITY>`. Quem mostrar um SVG em lugar novo usa uma `<img>`. Detalhes em `docs/seguranca.md`, 3.31.
- **O localStorage também é entrada não confiável.** O script que aplica a aparência antes da primeira pintura (`SCRIPT_APARENCIA` em `lib/aparencia.ts`) é texto fixo, gerado só de constantes, e aplica apenas valores das listas fechadas do app (consulta com `hasOwnProperty`, para `constructor` e afins não escaparem pela cadeia de protótipos). Nada lido do localStorage vira CSS, HTML ou código. `testes/aparencia.test.mjs` cobre isso.
- Nada de telemetria, analytics ou chamadas externas em tempo de execução.
- **O que cada versão fez em segurança** (rota por rota, campo por campo) está em `docs/seguranca.md`. Ao criar rota, campo gravado, leitor de arquivo ou lugar que recebe texto de fora, leia a entrada parecida lá e acrescente a sua no topo.

---

## 11. Decisões tomadas e pontos em aberto

O que vale para o app inteiro está aqui. **O porquê de cada versão, o que ficou de fora de propósito e o backlog estão em `docs/decisoes.md`**: leia a entrada da versão antes de mudar o que ela decidiu.

- **Prioridade 1 a 10, quanto maior mais urgente.** Confirmado pelo usuário. Mudar o sentido no futuro altera o significado de um valor gravado, então **é migração** (seção 4).
- Pasta de dados é um caminho digitado (o servidor é local, então pode ler qualquer pasta do usuário). Não há seletor de pasta nativo.
- Timeline em ordem crescente por padrão (como no esboço), com alternância.
- **v2: a página inicial é a tela Hoje** e a lista de tarefas foi para `/tarefas`. A ideia é abrir o app de manhã e já saber o que fazer.
- **v2: interface com Tailwind + Shadcn/Radix + motion**, a pedido do dono (seção 13). A regra antiga de "sem Tailwind, sem libs de UI" deixou de valer.
- Lembretes são calculados na hora a partir dos dados (não há tabela de lembretes para manter). O que é preferência (adiar, tema, rotina) fica no localStorage; o que é dado (`lembrarEm`, `focoEm`, prazo do passo) fica na tarefa.
- Avisos do Windows são opcionais (3.8, desligados por padrão) e só existem com o app aberto: os lembretes vivem dentro do app (sino, Hoje, ritual do dia).
- Categorias e links são salvos como lista inteira (arquivo único), tarefas são um arquivo cada, para reduzir conflito no OneDrive.
- **Rascunho do editor de registro fica no `localStorage`**, não na pasta de dados: gravar em disco a cada tecla faria o OneDrive sincronizar sem parar. Consequência aceita: vale só naquele navegador e naquele endereço (`127.0.0.1:3210` e `localhost:3210` são origens diferentes) e some se o navegador limpar os dados do site. "Atualizar a tarefa junto" só entra no rascunho se foi mexido, para um rascunho antigo não desfazer uma mudança de status feita depois. Fechar o editor guarda o rascunho em vez de perguntar "descartar?", porque assim dá para fechar no meio de uma reunião, olhar a timeline e voltar.
- **Bloco de notas** (`/notas`): existe para tirar o atrito de registrar. O usuário escreve solto e a organização fica para depois, com o Copilot. As folhas são dado (ficam em `notas.json`), a resposta vem em JSON e sempre passa por uma prévia. A folha organizada é arquivada, nunca apagada, para dar para voltar ao texto original.
- **Não há "escala da interface" própria.** O `zoom` do CSS no `<html>` desalinha os menus e balões do Radix (testado na 2.7), e escalar pela fonte raiz não pega os tamanhos em px. Para aumentar tudo, vale o zoom do navegador (`Ctrl +`/`Ctrl -`), que o Edge lembra.
- **O espelho em Markdown é gravado mesmo com `categorias.json` ilegível** (sem o nome da categoria). Antes, uma coleção corrompida impedia o espelho de se atualizar.
- **Pessoas e times são coleções novas e opcionais** (`pessoas.json`, `times.json`). Uma versão antiga do app ignora os arquivos sem perder nada. A importação do Outlook é só por colagem ou arquivo, sem API.

---

## 12. Como pedir/entregar mudanças neste projeto

1. Leia este arquivo, o arquivo de `docs/` do assunto (seção 0) e o trecho de código envolvido.
2. Se a mudança toca dados gravados: siga a seção 4 (campo opcional + padrão, ou migração).
3. Implemente em português, no estilo existente, com o kit de `components/ui` e `components/comum.tsx` (seção 13). Dependência nova só com motivo forte.
4. `npm run typecheck && npm test && npm run build && bash testes/api.sh` (e o e2e, a auditoria e o `testes/listas.cjs` se mexeu em tela; `bash testes/copia.test.sh` se mexeu em `scripts/`).
5. Atualize a documentação: a seção da tela em `docs/funcionalidades.md`, a entrada da versão no topo de `docs/decisoes.md` (e de `docs/seguranca.md`, se abriu rota, campo ou leitor novo), o arquivo novo em `docs/estrutura.md`, e este AGENTS.md quando a regra vale para o app inteiro (dados: seções 4 e 5; Copilot: 7; interface: 13). O README, se o comportamento para o usuário mudou. Suba a `version` no `package.json` em mudanças relevantes.
6. Commits em português, descritivos.
7. **Toda entrega vai para a `main`**, depois de os testes passarem (pedido do dono). É o que garante que uma sessão nova comece do estado mais recente: sessões diferentes não lembram umas das outras, só enxergam o repositório. **Antes de todo push para a `main`, gere os scripts de cópia** a partir do commit e suba junto: `bash scripts/gerar-scripts-de-copia.sh --commit` (seção 9). O gancho `.githooks/pre-push` barra o push se esquecer, desde que ligado.
8. **Antes de começar qualquer trabalho, ligue o gancho de pre-push** (`git config core.hooksPath .githooks`, seção 9) e **liste as branches remotas** (`git branch -r` depois de `git fetch`) e veja se alguma tem commits que a `main` não tem. Se tiver, pare e pergunte ao dono antes de trabalhar em cima da `main`: já aconteceu de uma sessão refazer, sobre uma versão antiga, coisas que estavam prontas numa branch ainda não unida.

## 13. Interface (design system)

A interface foi refeita na v2 com **Tailwind CSS v4 + componentes no padrão Shadcn (Radix) + motion + lucide**. Pedido do dono: cara de app de desktop profissional, **nada nativo do navegador** e tudo com componente próprio e animação discreta. Siga estas regras em qualquer tela nova.

### Onde fica cada coisa
| Arquivo | O que tem |
|---|---|
| `app/globals.css` | Tailwind, tokens de cor (claro em `:root`, escuro em `.dark`), sombras, barras de rolagem, utilitários `texto-pre` e `sem-selecao`. Também as regras da aparência escolhida (`html[data-fonte]`, `[data-movimento]`, `[data-lateral]`, `[data-fundo]`), a troca de tema em círculo e a entrada em cascata dos blocos. |
| `lib/aparencia.ts` | Aparência do usuário: `ACENTOS`, `CANTOS`, `NEUTROS`, `FUNDOS`, `TEMAS_PRONTOS`, `corDeDestaque`, `tetoDeCroma`, `normalizarAparencia`, `aplicarAparencia`, `SCRIPT_APARENCIA`. Use `useAparencia()` (de `components/Raiz.tsx`) para ler ou mudar. |
| `lib/moldura.ts` | Moldura do usuário: `useMoldura()`, `useRecentes()`, `registrarRecente()`, `abrirPersonalizar(aba)`, `naOrdem`, `alternarNa`. |
| `components/shell/Aparencia.tsx` | Controles prontos: `TemasProntos`, `SeletorTema`, `SeletorAcento`, `CorLivre`, `SeletorCantos`, `OpcoesAparencia`. |
| `components/editor/EditorRico.tsx` | Editor de texto rico. Use para campo de texto longo em que formatação ajuda: `<EditorRico valor={md} aoMudar={setMd} />` (`variante="pagina"` ocupa a altura disponível; `tarefaIds` põe os links e documentos dessas tarefas primeiro no `#`). O valor é Markdown. |
| `components/tarefa/Texto.tsx` | `TextoRico`: mostra Markdown (títulos, listas, tarefas, tabela, código com cores e copiar, destaques, imagens e arquivos anexados) com a classe `prosa`. Props: `ancoras` (títulos com âncora e `[TOC]` vira índice), `cartoes` (link interno sozinho vira cartão) e `aoIrParaTempo` (instantes de vídeo clicáveis). |
| `components/ui/*` | Kit genérico (padrão Shadcn, sem regra de negócio). `button`, `input` (Input, Textarea), `dialog` (Dialog e AlertDialog), `select` (Select e o atalho `Seletor`), `popover` (Popover, `Dica`), `menu` (DropdownMenu e ContextMenu), `controles` (Label, Checkbox (aceita `checked="indeterminate"`, 3.29), Switch, `CampoSwitch`, Slider (o `aria-label` vai para o polegar, que é quem tem `role="slider"`), `Segmentado`), `data` (`Calendario`, `SeletorData`, `SeletorHora`, `somarDias`, `dataPorExtenso`), `command` (Command e `Combobox`; `compacto` é o valor editável numa linha, sem borda e com a setinha, 3.34), `chips` (`CampoChips`, `CampoSugestoes`, `AreaArquivo`), `diversos` (Badge, Card, Separator, Skeleton, Kbd, Collapsible, ScrollArea, Tabs, Progress, Table/THead/TBody/Tr/Th/Td, Toaster). |
| `components/ui/flutuante.tsx` | `Flutuante`: a lista presa a um campo (sugestões, menu do editor), desenhada por cima de tudo (portal), para cima quando embaixo não cabe, com a altura que sobra na janela. `haListaFlutuanteAberta()` é o que a janela e o balão consultam no Esc. A conta da posição é `posicaoDaLista()` (`lib/posicao-da-lista.ts`). |
| `components/comum.tsx` | Peças de domínio: `Pagina`, `Secao`, `Painel`, `Estatistica`, `Vazio`, `Contador`, `StatusBadge`, `SeletorStatus`, `IconeStatus`, `opcoesStatus`, `PrioBadge`, `SeletorPrioridade`, `CatTag`, `PontoCor`, `PrazoTag`, `IconeTipo`, `TipoBadge`, `AvatarPessoa`, `ChipPessoa`, `Etiqueta`, `ItemPasso`, `Campo`, `LinhaCampos`, `ChipsInput`, `Modal`, `Destaque`, `copiarTexto`, `formatarTamanho`. |
| `components/Raiz.tsx` | Provedores de interface: tema (`useTema`), confirmação (`useConfirmar`), dicas, toasts, `MotionConfig`. |
| `components/MenuTarefa.tsx` | `MenuContextoTarefa` (botão direito), `BotaoMenuTarefa` ("...") e `useAcoesTarefa()`. Toda tarefa que aparece na tela deve ter esse menu. |
| `components/categorias/Escolher.tsx` | Escolher categoria criando a que falta: `SeletorCategoria` (campo), `useCriarCategoria()`, `useOpcoesDeCategoria()`. O miolo para balões próprios é `ListaDeCategorias` (`components/tarefas/ComboCategoria.tsx`). |
| `components/tarefas/criar.ts` | `useCriarTarefa()`: tarefa só com o título, para o "Criar" dos seletores de tarefa. |
| `components/Criar.tsx` | `pedirCriar(tipo)` (de `components/criar-evento.ts`), `COISAS_PARA_CRIAR`, `ItensDeCriar`: criar categoria, página, folha, link, pessoa, time e modelo de qualquer tela. |
| `components/tags/useTags.ts` | `useNomesDasTags()`: as sugestões de todo campo de tag (o vocabulário do app inteiro). |
| `components/tags/FiltroDeTags.tsx` | `FiltroDeTags` (o botão "Tags" de uma lista: recebe as tags escolhidas e as opções com contagem; quem guarda a escolha é a tela) e `LinkDaTag` (a tag que leva à aba Tags). As contas estão em `components/tarefas/filtros.ts` (`tagsEmUso`, `temTodasAsTags`, `comTagAlternada`). Lista nova que tenha tags usa estas peças. |
| `components/pessoas/SemCadastro.tsx` | `SemCadastro` (a linha "Sem cadastro: + Fulano", para pôr embaixo de qualquer campo de participantes) e `useCadastrarPessoa()`. |
| `lib/ajuda.ts` | A ajuda de cada tela (`AJUDA`, `ajudaDaRota`), o tipo `Alvo` (um lugar para o holofote) e o glossário. Tela nova no menu: uma entrada aqui. |
| `components/shell/Holofote.tsx` | `mostrarOnde(alvo)` e o holofote. Para "mostrar onde fica" qualquer coisa, use isto em vez de inventar outro destaque. |
| `components/shell/Ajuda.tsx` | O painel de ajuda da tela (tecla ?). |
| `lib/exemplo.ts` | `gerarExemplo(hoje)`: o cenário de exemplo, no formato de um export. |
| `lib/decisoes.ts` | Registro de decisões (3.23): `decisoesDe(tarefas)` e os filtros. Quem precisar listar decisões usa isto, não lê o campo `decisoes` na mão. |
| `lib/tempo-status.ts` | `tempoPorStatus(tarefa, agora)` e `mediaDeEspera(tarefas, agora)` (3.23): tempo em cada status tirado dos marcos, com a marca de estimado. |
| `lib/resumo-periodo.ts` | `resumoDoPeriodo()`, `textoDoResumo()` e `textoDoUmAUm()` (3.23): o período em texto simples, sem IA. |
| `lib/panorama.ts` e `components/tarefa/Panorama.tsx` | Panorama da tarefa (3.26): `promptPanorama`, `lerPanorama`, `estruturaDoPanorama`, `comPassoDoPanorama`; desde a 3.34, `apelidosDosPassos` e `refDosPassos` (os códigos do prompt), `ligarPassos`, `passoDaRef`, `oQueFalta` e `sugestoesNaTela` (o que cada lista da janela mostra), `quantoFalta`; na tela, `CartaoPanorama`, `JanelaPanorama`, `GerarPanorama` e `SeloSaude` (a saúde com ícone próprio). |
| `lib/linha-do-tempo.ts`, `components/tarefa/Timeline.tsx` e `components/tarefa/ExibicaoDaLinha.tsx` | Linha do tempo recolhível (3.31): `estaAberto`, `formaDoRegistro` (`inteiro`, `previa`, `linha`), `escolhasDeTodos`, `indicadoresDoRegistro` (os ícones do que um registro tem dentro), `descricaoDoConteudo`, `trechoDoRegistro`; na tela, `ExibicaoDaLinhaDoTempo` (o botão e o balão da barra). Quem precisar dizer "o que tem neste registro" sem abri-lo usa `indicadoresDoRegistro()`. |
| `lib/svg.ts`, `components/editor/svg.ts` e `components/editor/JanelaSvg.tsx` | Desenho SVG (3.31): `pareceSvg`, `prepararSvg` (confere e ajusta), `nomeDoDesenho`, `promptDesenhoSvg`; no navegador, `desenhoParaEnviar()` (prepara, mede e devolve o `File`); a janela "Desenho SVG" do editor. Para pôr um SVG em outro lugar, passe por `desenhoParaEnviar()`. |
| `components/tarefa/Diagrama.tsx` e `components/mermaid.ts` | Diagrama Mermaid (3.29): `Diagrama` desenha o bloco de código mermaid na leitura (o `TextoRico` já usa); `desenharDiagrama(codigo, tema)` devolve `{ ok, svg, url }` ou `{ ok: false, erro }`, nunca lança. As regras puras em `lib/mermaid.ts`. |
| `components/paginas/BaixarPaginas.tsx` e `components/paginas/baixar.ts` | Baixar páginas (3.29): `pedirBaixarPaginas(ids)` abre a janela de qualquer lugar; `useBaixarPaginas()` baixa na hora (uma página, sem janela). Quem montar outro arquivo para baixar usa `documentoHtml()` de `lib/exportar-paginas.ts`. **PDF é `imprimirHtml(html, nome)`** (3.30.1): a janela de imprimir do navegador, com o nome do arquivo no título; não escreva outro jeito de fazer PDF. |
| `components/prompts/*` e `lib/biblioteca-prompts.ts` | Estúdio de prompts (3.29, 3.30): campos com tipo (`camposDoPrompt`, `inferirVariavel`, `preencherPrompt`, `pedacosDoPrompt`, `TIPOS_DE_CAMPO`), `BLOCOS_DE_PROMPT`, `conferirPrompt`, `promptMelhorar`/`lerMelhoria`, `promptCriar`/`lerPromptCriado`, `arquivoDePrompts`/`lerArquivoDePrompts`, `comTextoNovo` (guarda a versão), `MODELOS_DE_PROMPT`. Na tela: `PainelDeUso` (Usar), `EditorDeTexto` (Escrever), `PainelDeCampos`, `GaleriaDeModelos`, `ImportarPrompts`, e `IconeDoTipo`/`SeloDoTipo`/`TextoComCampos` (`pecas.tsx`) para mostrar um campo ou um texto com campos em outro lugar. Modelo novo de prompt entra em `MODELOS_DE_PROMPT` com as definições dos campos e tem que passar na conferência (o teste confere, e também que o valor inicial está entre as opções). Tipo novo de campo: `TIPOS_DE_VARIAVEL`, `TIPOS_DE_CAMPO`, `IconeDoTipo`, `valorEmTexto`, o controle no `CampoDeValor` e o editor no `ItemDeCampo`. |
| `components/perguntar/*` e `lib/conversa.ts` | Conversa com o Copilot (3.33): `TelaPerguntar` (a tela), `Compositor` (o campo e `OQueVai`), `BarraDoContexto`, `BolhaDaPergunta`/`BolhaDaResposta`/`BolhaPendente`, `ListaDeConversas`, `ComecarConversa`, `LevarParaTarefa` e as peças `SeloDaFonte`, `FonteCitadaChip`, `SeloConfianca`, `AvatarCopilot`, `PontosEsperando`. Na lógica: `montarTurno`, `lerRespostaDaConversa`, `comPergunta`, `comResposta`, `registroDaResposta`, `tarefaSugeridaParaLevar`. Para abrir uma conversa sobre uma tarefa de qualquer lugar: `/perguntar?tarefa=<id>`. |
| `components/paginas/Historico.tsx` | `Comparacao` (exportada na 3.29): a comparação linha a linha de dois textos, com `rotulo`. Use para mostrar "o que muda" antes de trocar um texto. |
| `components/PromptModal.tsx` | Copiar o prompt e colar a resposta. `analisar` (3.26) mostra embaixo do campo o que foi reconhecido e pode impedir de guardar; use em todo prompt cuja resposta volta para o app. |
| `components/tarefa/CopiarPrompt.tsx` | `CopiarPrompt` (o botão de copiar prompt, que divide em partes quando passa do limite do Copilot), `ColarDoCopilot` ("Colar o que copiei"), `LimiteDoCopilot` (o seletor pequeno) e `useLimiteDoCopilot()` (3.28). |
| `lib/proxima-acao.ts` | A conta da Próxima ação (3.21): `proximaAcao(entrada)` devolve `{ agora, depois }`, só com dados e um `Comando`. Quem precisar dizer "o que fazer agora" usa `useProximaAcao()` em vez de fazer outra conta. |
| `components/hoje/ProximaAcao.tsx` | `useProximaAcao()` (junta tarefas, lembretes e rotina de agora), `useExecutarComando()` e o bloco `ProximaAcao`. |
| `components/hoje/ReunioesDeHoje.tsx` | O bloco "Reuniões de hoje" e `useReunioesDeHoje()`. |
| `lib/perfis.ts` | Perfis de uso (3.20), tudo puro: `Arranjo`, `PERFIS_PRONTOS`, `normalizarPerfis`, `mesmoArranjo`, `trocarPerfil`, `redefinirPerfil`, `salvarComoPerfil`, `perfisIniciais`, `textoDoPerfil` e `lerPerfil`. As funções de mudança devolvem `{ estado, aplicar? }`: o estado novo e, quando é o caso, o arranjo a pôr na tela. |
| `components/shell/Perfis.tsx` | A ponte dos perfis com as preferências (`aplicarArranjo`, `trocarDePerfil`, `useIniciarPerfis`, `usePerfis`) e a interface: `SeletorDePerfil`, `AbaPerfis`, `FaixaDoPerfil`, `MiniaturaDoArranjo`. |
| `lib/passos.ts` | Passos sem repetição (3.19): `chaveDeRepeticao`, `passosRepetidos`, `passosParecidos`, `separarPassosNovos` (a prevenção), `comPassoJuntado`, `comRepetidosJuntados`, `comPassoSeparado` e `mensagemDePendencias`. Antes de criar passos numa tarefa a partir de texto de fora (Copilot, folha, reunião), passe por `separarPassosNovos`. Desde a 3.34, mexer num passo no lugar: `comPassoEditado` (texto e responsável do mesmo passo), `comPassoDescartado` e `comPassoRestaurado` (o passo que não vai ser feito fica guardado no registro), `comPassoAvulso` (passo sem registro por trás entra na nota do dia), `textoDePasso` e `nomeDoResponsavel` (os tetos). |
| `components/tarefa/Passos.tsx` | Um passo editável no lugar (3.34), as mesmas peças na lateral da tarefa, em Pendências e na janela do panorama: `usePassoNoLugar()`, `TextoDoPasso`, `ResponsavelDoPasso`, `MenuDoPasso`, `PassoDaTarefa` (a linha inteira), `NovoPasso` (o campo de passo solto), `PassosDescartadosDoRegistro` e `DicaDePasso`. Lugar novo que mostre um passo em aberto usa `PassoDaTarefa` (ou as peças), não um `ItemPasso` solto com botões próprios. |
| `components/tarefa/PassosRepetidos.tsx` | `AvisoDeRepetidos` (o aviso que leva à janela de juntar; ponha onde uma lista de passos em aberto aparecer), `JanelaJuntarPassos` e `PassosJuntadosDoRegistro` (a linha "juntado com..." da linha do tempo). |
| `lib/checklist.ts` | Transformações puras do checklist da tarefa (`comItensNoChecklist`, `comItemAlternado`, `comItemEditado`, `comItemMovido`, `semItemDoChecklist`). Use sempre dentro de `atualizarTarefa(id, fn)`. |
| `components/links/EstadoLink.tsx` | Status de um link: `IconeEstadoLink`, `SeloEstadoLink`, `SeloTrava`, `SeletorEstadoLink` e os itens de menu. Onde um link aparecer com status, use estas peças. |
| `components/links/SeletorDeTarefas.tsx` | `SeletorDeTarefas` (botão compacto que escolhe várias tarefas, gravando a cada marcação) e `opcoesDeTarefa()` (as opções para um `SeletorMultiplo` de formulário). |
| `components/useLembretes.ts` | Lembretes ativos e `adiar()`. |
| `lib/acoes.ts` | Transformações puras de tarefa: `aplicarStatus`, `comFoco`, `comLembrete`, `comPassoAlternado`, `comPrazoDoPasso`, `semRegistro`, `comRegistroRecebido`, `semRegistroMovido`, `comTarefaJuntada`, `comReferencia`, `comFixada`, `comEspera`, `comCobranca`, `comImpedimentoDoLink`, `comSessaoDeFoco`, `tarefaRapida`. Use sempre dentro de `atualizarTarefa(id, fn)`. |
| `lib/lembretes.ts` | Motor de lembretes (`gerarLembretes`, `resumoDoDia`, `sugestoesDeFoco`, `dataRelativa`, `saudacao`, `LIMITES`). Função pura. |
| `lib/preferencias.ts` | `usePref(chave, padrao)` (localStorage com prefixo `nexo:`) e `useRotina()`. |
| `lib/animacoes.ts` | Presets do motion: `suave`, `mola`, `lista`/`itemLista`, `subir`, `brotar`, `itemRemovivel`. |

### Nada nativo do navegador
| Em vez de | Use |
|---|---|
| `<select>` | `Seletor` (lista curta) ou `Combobox` (lista longa, com busca) |
| `<input type="date">` / `type="time"` | `SeletorData` / `SeletorHora` (valor continua string `AAAA-MM-DD` / `HH:MM`, `""` = vazio) |
| hora em que o minuto exato importa (ponto, bloco) | `CampoHora` (`components/jornada/pecas.tsx`): digitável, aceita "815" e "8:15" |
| `<input type="range">` | `SeletorPrioridade` (1 a 10) ou `Slider` |
| `<input type="checkbox">` | `Checkbox`, `CampoSwitch` ou `ItemPasso` |
| `<input type="file">` | `AreaArquivo` |
| `<datalist>` | `CampoSugestoes` ou `CampoChips` |
| `confirm()` / `alert()` | `useConfirmar()` e `toast()` do Provider |
| atributo `title` | `<Dica texto="...">` |
| `<details>` | `Collapsible` |
| `<table>` crua | `Table`, `THead`, `TBody`, `Tr`, `Th`, `Td` |
| `<textarea>` para texto longo com formatação | `EditorRico` (texto curto e simples continua em `Textarea`) |
| alça de redimensionar do `<textarea>` | nada: o `Textarea` do kit cresce sozinho até um teto (3.11) |
| mostrar texto do usuário com `innerHTML` | `TextoRico` (nunca `dangerouslySetInnerHTML`) |
| `<a target="_blank">` em volta de uma imagem | botão com `abrirImagem()` (`components/VisorDeImagem.tsx`): amplia por cima do app |
| link de arquivo que só abre outra aba ou baixa | o mesmo `<a>`, com `onClick={(e) => aoClicarEmArquivo(e, url, nome, titulo)}` (`components/VisorDeArquivo.tsx`): o que dá para ver por dentro abre por cima do app |
| emoji como ícone | ícone do `lucide-react` (tipos de registro: `IconeTipo`; status: `IconeStatus`) |
| menu de contexto do navegador em itens | `ContextMenu` (`MenuContextoTarefa` para tarefas) |

### Layout e densidade (cara de app de desktop)
- A janela não rola. O Shell ocupa `100vh` (barra lateral, barra superior, barra de status) e cada tela usa `<Pagina>`: cabeçalho fixo e corpo com rolagem própria. Para telas com colunas que rolam separadas (quadro, página da tarefa) use `<Pagina semRolagem>` e cuide da rolagem dentro.
- Densidade compacta: controles com 32px de altura (`h-8`), texto de interface `text-[13px]`, texto de leitura `text-sm`, rótulos e metadados `text-xs` (12px). Título de página `text-[22px]` (desde a 3.12; o da tarefa, que é texto do usuário em até duas linhas, `text-lg`), de seção `text-[13px] font-semibold`, título de item numa lista que pede decisão (as tarefas de "Precisa de você") `text-sm font-semibold`.
- **Piso de legibilidade (3.6).** Nenhum texto que se lê tem menos de 12px (`text-xs`). `text-[11px]` só vale para o que não é frase: rótulo em maiúsculas, tecla (`Kbd`), contador dentro de selo, inicial de avatar e eixo de gráfico. Não use 9 nem 10px. Texto informativo não leva opacidade no `text-muted-foreground` (ele já está no limite de 4,5:1 sobre o fundo): `text-muted-foreground/80` fica para o que é decoração (separador "·", ícone); número zero e "vazio" (Sem prazo, Ninguém ainda) usam `text-muted-foreground` cheio desde a 3.10. As cores de estado e de status têm que dar 4,5:1 como texto pequeno nos dois temas, **também sobre o fundo tingido da mesma cor** (ver "Contraste dos selos" abaixo); ao mexer nelas, meça. Alvo de clique com menos de 24px ganha área invisível em volta (o `Checkbox` do kit faz isso com `after:-inset-1`).
- Espaços: 12 a 16px entre blocos irmãos (`gap-3`/`gap-4`), 32px entre seções (`Secao` já dá). Cartões com `rounded-xl border bg-card shadow-xs`.
- **Dois níveis de caixa, não três (3.12).** Borda serve para separar; quando tudo tem borda, ela deixa de separar. Dentro de um `Painel` ou cartão, um item que precisa de destaque usa preenchimento (`rounded-lg bg-muted/60`) ou uma divisória, não outra caixa com `border bg-card`. O mesmo na barra superior: controle em repouso sem moldura.
- **Painel vazio ocupa uma linha (3.12).** `Painel` sem filhos é só o cabeçalho; a ação de começar (um seletor, um "Adicionar") vai em `acoes`. Não gaste um bloco com uma frase explicando que não há nada.
- **Um controle, um lugar (3.12).** Antes de pôr um botão no cabeçalho de uma tela, veja se ele já está na barra lateral ou na barra superior ("Nova tarefa" e a busca estão). O cabeçalho da tela fica para o que é daquela tela (o jeito de ver, o ritual do dia, copiar).
- **O que rola e é cortado por outra coisa esmaece (3.12).** `esmaece-fim-y` e `esmaece-fim-x` (`app/globals.css`) apagam os últimos 2rem de quem rola enquanto ainda há conteúdo para lá, e somem ao chegar no fim. Vão no próprio elemento que tem `overflow-*-auto`. É animação por rolagem (`animation-timeline: scroll()`), sem JavaScript; sem rolagem ou sem suporte, nada muda. Use quando a lista encosta em algo fixo (a navegação da barra lateral, o quadro).
- **Numa tabela, a coluna principal é a última a ser cortada (3.12).** Antes de deixar o título virar reticências, aperte ou esconda as colunas de apoio na largura intermediária (ver `GRADE` e `SO_FOLGADA` em `components/tarefas/ListaTarefas.tsx`). Cabeçalho de coluna não quebra linha (`whitespace-nowrap`).
- **Lista que abre de um campo vai por cima de tudo (3.28.1).** Sugestões de um campo de texto, menu de um editor ou qualquer lista que o app desenha (não o Radix) usa `Flutuante` (`components/ui/flutuante.tsx`), **nunca `absolute` dentro do campo**: dentro de uma janela ou de um painel que rola, a borda corta a lista. Os itens mantêm o foco no campo (`onMouseDown` com `preventDefault()`) e quem fecha a lista no Esc é o campo; a janela e o balão já sabem não fechar junto. Seletor, menu e balão do kit (Radix) já vão por cima e param na borda da tela, rolando por dentro: não ponha `overflow-hidden` nem `max-h` fixo grande no conteúdo deles. Campo com sugestão (`CampoSugestoes`) abre a lista quando a pessoa pede (clique, digitação, seta para baixo), não ao ganhar o foco sozinho (3.32). Lista nova: rode `testes/listas.cjs` (seção 3).
- **Cuidado com a ordem das classes no `cn()`**: o `tailwind-merge` descarta um `leading-*` que venha antes de um `text-*` (tamanho de letra traz altura de linha junto). Escreva o tamanho primeiro e o `leading-*` depois.
- Cores só por token (`bg-card`, `text-muted-foreground`, `border`, `bg-primary`, `text-destructive`, `text-sucesso`, `text-alerta`, `text-info`, `bg-st-andamento/12`...). Nunca hexadecimal em componente. A única cor livre é `categoria.cor`, que é dado do usuário e entra por `style`.
- Tema claro e escuro por classe `.dark` no `<html>` (`useTema()`), com opção "sistema". Toda tela tem que ficar boa nos dois.
- **Os neutros também são do usuário (3.13).** Token de fundo, borda ou texto neutro se escreve `oklch(L calc(C * var(--tinta)) var(--neutro))`, nunca com o matiz 265 fixo. Em componente, continue usando só os tokens. Token novo de cor entra nos dois blocos (`:root, .tema-claro` e `.dark, .tema-escuro`) para as miniaturas dos temas o enxergarem.
- **A cor de destaque é do usuário.** `--primary`, `--primary-solido`, `--ring`, `--accent` e `--sidebar-accent` derivam de `--matiz` e `--croma`. Em componente, use sempre os tokens (`bg-primary`, `text-primary`, `ring-ring`); nunca escreva um matiz fixo (275, "indigo"), senão a peça não acompanha a escolha. O mesmo para os cantos: use `rounded-md/lg/xl`, que derivam de `--radius`.
- **Texto na cor de destaque sobre fundo tingido (3.24).** Selo ou texto pequeno em `bg-primary/NN`, `bg-muted` ou dentro de um balão usa `text-primary-texto`, não `text-primary`: no escuro o `--primary` sobre o tingido fica abaixo de 4,5:1. Sobre o cartão e o fundo da tela, `text-primary` continua certo.
- **Fundo cheio com texto por cima (3.10).** Fundo de destaque com texto claro (botão primário, selo de foco, dia escolhido, caixa marcada) usa `bg-primary-solido` com `text-primary-foreground`, nunca `bg-primary`: no escuro `--primary` é claro o bastante para `text-primary` ler sobre o fundo escuro, e por isso não serve de fundo para texto branco; `--primary-solido` é mais fundo (no claro os dois são iguais). Fundo cheio de cor de estado (`bg-sucesso`, `bg-destructive`, `bg-alerta`: o número do sino, o selo de feito) leva `text-background`, que é claro no tema claro e escuro no escuro; botão `destructive` já faz isso no escuro. Tecla (`Kbd`) dentro de botão cheio: `border-white/25 bg-black/12 text-white`.

### Seletor que escolhe também cria (3.16)
- **Quem está escolhendo não pode ter que sair para cadastrar.** Seletor de categoria usa `SeletorCategoria` (ou `ListaDeCategorias` num balão próprio); seletor de tarefa passa `criar` com `useCriarTarefa()`; seletor de várias coisas (`SeletorMultiplo`) recebe `criar`, que devolve o id criado. O `Combobox` do kit também aceita `criar`.
- O que nasce num seletor nasce **com o mínimo** (o nome) e é gravado na hora; o aviso leva ao resto ("Cor e descrição"). Nome que já existe (sem contar acento e maiúsculas) devolve o que existe, não duplica.
- O placeholder da busca diz que dá para criar ("Buscar ou criar categoria...", "Buscar tarefa ou digitar o nome de uma nova...").
- Num `Command` do cmdk, o item de criar vai num `CommandGroup forceMount` próprio (ou a lista filtra por conta própria, com `shouldFilter={false}`): no mesmo grupo das opções ele some quando nenhuma opção casa.
- **Campo de tag sugere `useNomesDasTags()`**, nunca só as tags da própria coleção.
- **Coisa que se cria tem que estar em `COISAS_PARA_CRIAR`** (`components/Criar.tsx`): é o que a põe no menu Criar e na paleta. Formulário novo que possa abrir por cima de qualquer tela é montado em `CriarAqui`.

### Formulários (3.11)
- **O essencial primeiro.** Formulário que o usuário abre muitas vezes mostra à vista só o que quase sempre se preenche; o resto fica num `Collapsible` ("Mais opções") ou numa seção que recolhe. O botão recolhido diz o que há dentro (lista dos campos, ou um resumo dos valores quando há algum).
- **O que tem valor nunca fica escondido.** Seção com campo preenchido abre sozinha ao editar, ao voltar de um rascunho ou quando o Copilot preenche. Calcule isso do estado do formulário; não guarde "aberto" no rascunho.
- Campo escondido continua contando para `useFecharComCuidado` e para o rascunho: o estado mora no formulário, não dentro do `CollapsibleContent` (que desmonta o conteúdo fechado).
- `Ctrl Enter` salva de qualquer campo (o `onKeyDown` fica no contêiner do formulário). O foco inicial vai para o campo marcado com `data-foco-inicial` (o `Modal` respeita a marca mesmo que não seja o primeiro campo).
- **`Textarea`** (`components/ui/input.tsx`): sem alça nativa. `rows` vira a altura mínima (`--linhas`), o campo cresce com o texto (`field-sizing: content`; sem suporte, mede pelo `scrollHeight`) e para no teto, que por padrão é o menor entre 20rem e 45% da janela, rolando por dentro. `min-h-*` e `max-h-*` na classe trocam o piso e o teto. Comece com poucas linhas (2 ou 3): ele cresce.
- **Prioridade**: `SeletorPrioridade` agrupa 1 a 4, 5 a 7 e 8 a 10 com o nome da faixa embaixo (a do valor atual em negrito, `data-atual`) e expõe `data-nivel` no grupo. O dado continua de 1 a 10.

### O que cada cor quer dizer (3.10)
Cor é sinal, não enfeite. Antes de pintar algo, ache o significado nesta lista; se não estiver nela, fica neutro (`text-foreground`, `text-muted-foreground`).

| Token | Quer dizer | Exemplos | Não use para |
|---|---|---|---|
| `destructive` (vermelho) | **está errado ou é perigoso** | prazo vencido (`PrazoTag` com `CalendarX`), erro, arquivo ilegível, ação de excluir, selo de "tem coisa crítica" (sino, contador do menu), categoria "em risco" no radar | prioridade, tarefa parada há muito tempo, impedimento, linha de "agora" |
| `alerta` (âmbar) | **pede atenção** | prazo em até 3 dias, bloqueadas (número), pede atenção, aguardando há muito, parada, impedimento, lembrete de voltar que chegou, hora extra | contagem neutra, sequência de dias, "em aberto com" |
| `sucesso` (verde) | **deu certo** | concluída(s), em dia, meta batida, saldo positivo de horas | contagem de registros, avanços ou passos que não é "concluído" |
| `primary` (destaque do usuário) | **é seu / está escolhido / é ação** | botão principal, item ativo, foco de hoje, seleção, link, linha de agora na rotina | estado bom ou ruim |
| `info` (azul) | tipo "reunião" e destaque do tipo "nota" | `TipoBadge` | estado |
| `st-*` (status) | **paleta fechada do status da tarefa** | `StatusBadge`, `IconeStatus`, colunas do quadro | outra coisa que não seja status |
| `categoria.cor` | dado do usuário | ponto da categoria (`PontoCor`/`CatTag`) | |

- **Status de link (3.14)** segue a mesma tabela: verde só para o que deu certo (lido, concluído), a cor de destaque para "para ler" (é com você), âmbar só para a trava (`SeloTrava`, impedimento) e o resto neutro. Cada status tem uma silhueta própria, então dá para ler sem a cor.

- **Prioridade não tem cor de alarme.** `PrioBadge` e `SeletorPrioridade` são uma escala neutra por peso, legível sem enxergar cor: contorno (1 a 4), preenchido suave (5 a 7), preenchido forte (8 a 10, `bg-foreground/85 text-background`). O número continua escrito. Uma prioridade 10 em dia não pode gritar como um atraso.
- **Bloqueada e atraso não se confundem pela cor.** O status "Bloqueada" é um selo tingido com o ícone `Ban`; o atraso é texto com o ícone `CalendarX` e "N dias de atraso". O número de bloqueadas (`Estatistica`) é âmbar.
- **Categoria aparece uma vez por cartão**: o ponto com o nome. Nada de borda colorida repetindo a mesma informação (`CardTarefa`, cartão do foco de hoje).
- **Número só tem cor quando a cor diz algo** (`Estatistica`, tipo `TomNumero`): `perigo` para prazo vencido e em risco, `alerta` para pede atenção e bloqueadas, `sucesso` para concluídas e em dia. Contagem neutra (abertas, passos em aberto, registros, avanços, dias ativos, sequência) fica em `text-foreground`; zero fica em `text-muted-foreground`, sem cor. Vale também para números grandes fora da `Estatistica` (marcadores de "Progresso de hoje", painel de Pendências).
- **Contraste dos selos.** Selo e contador tingido (`Badge`, `StatusBadge`, `PrioBadge`, `TipoBadge`, `Etiqueta`, `Contador`, contagem do menu) é texto da cor X sobre `bg-X/10` a `bg-X/18`. Por isso as cores de estado e de status são escuras no claro (L entre 0,47 e 0,5 em OKLCH) e claras no escuro: o texto passa de 4,5:1 sobre o tingido sem precisar de token de texto à parte. `--primary` é 0,48 no claro (passa sobre `bg-primary/15` com qualquer cor de `ACENTOS`) e 0,63 no escuro. Medido com o cenário de demonstração nas telas Hoje, Tarefas (grade, lista e quadro), tarefa, Pendências, Radar e Diário, nos dois temas, com as cores índigo, laranja, vermelho, âmbar, verde, ciano e grafite: nenhum texto abaixo de 4,5:1. Ao criar um selo, use as mesmas proporções (`/10` a `/18`) e meça.
- Números em `tabular-nums`. Textos longos do usuário em `texto-pre` (preserva quebras). Rótulos e botões em `sem-selecao`.

### Animação
- `motion` (`import { motion, AnimatePresence } from "motion/react"`) com os presets de `lib/animacoes.ts`. Listas entram em cascata (`lista` + `itemLista`), itens que somem usam `AnimatePresence` + `layout`, pílulas e seleções deslizam com `layoutId`.
- Rápido e discreto: 150 a 250ms, nada que atrase o uso.
- **O usuário escolhe quanto a interface se mexe** (`aparencia.movimento`): "completo" (respeita o "reduzir movimento" do Windows), "sutil" (só esmaecer: o motion roda com `reducedMotion="always"` e o CSS zera deslocamentos e escalas do tw-animate) e "nenhum" (`MotionGlobalConfig.skipAnimations` e transições de CSS zeradas). Por isso, anime com `motion` ou com as classes do tw-animate (`animate-in`, `fade-in-0`...), que obedecem a essa escolha; não crie `@keyframes` soltos sem olhar `html[data-movimento]`.
- Cada tela entra com `app/template.tsx`; `Secao` e `Painel` dentro de `Pagina` entram em cascata por CSS; o cabeçalho da `Pagina` ganha sombra quando o conteúdo rola por baixo; a troca de tema abre em círculo a partir do clique (View Transitions, só no movimento completo).
- Hover e foco sempre visíveis (anel `ring-ring`). Todo botão só de ícone tem `aria-label` e `Dica`.
- **Nada só no hover (3.7).** Botão que aparece ao passar o mouse (`opacity-0 group-hover/x:opacity-100`) tem que aparecer também pelo teclado: `group-focus-within/x:opacity-100` no grupo ou `focus-visible:opacity-100` no próprio botão. Quando a ação importa (editar, excluir, mover), prefira um "..." sempre visível com o menu, como nos registros da linha do tempo.
- **Valor editável no lugar (3.7)**: uma setinha discreta no fim do valor (`ChevronDown`, `size-3`, `opacity-50`) é a pista estável de que ele abre um seletor, mais fundo no hover, no foco e com o seletor aberto (`data-[state=open]:bg-accent`). Use a mesma cara em qualquer faixa de propriedades (ver `EDITAVEL` em `components/tarefa/Propriedades.tsx`). Numa linha de lista, os valores editáveis são o `SeletorData compacto` e o `Combobox compacto` (3.34), e texto editável é um botão que vira campo (`TextoDoPasso`): Enter guarda, Esc desiste, sair do campo guarda.
- **Uso raro vai para o menu "Mais" (3.9)**: a barra superior guarda só o que se usa todo dia. Controle novo de uso raro entra como item do `MenuMais` (`components/shell/Ferramentas.tsx`), não como botão solto, e respeita `moldura.ferramentasOcultas` se for escondível.
- **Botões que encolhem**: em cabeçalho ou barra que pode ficar estreita, o rótulo some por container query (`hidden @5xl/cabecalho:inline`) e o botão fica quadrado com `aria-label` e `Dica`. Nunca deixe o título da tela ser cortado antes dos botões.

### Datas na tela: uma regra só (3.10)
As funções moram em `lib/tipos.ts` (e `dataRelativa`/`dataLocal` continuam exportadas também por `lib/lembretes.ts`):

| O que | Função | Como sai |
|---|---|---|
| data absoluta | `dataCurta(iso)` | `20/11`; de outro ano, `20/11/25` |
| data relativa | `dataRelativa(iso)` | `hoje`, `amanhã`, `ontem`, `em 2 dias`, `há 4 dias` (sempre por extenso) |
| prazo relativo | `prazoRelativo(iso)` | igual, mas o que passou é `1 dia de atraso`, `3 dias de atraso` |
| as duas juntas | `dataComRelativo(iso, { prazo, ate })` | `20/11 · em 2 dias`; o relativo só entra até `ate` dias (padrão 7) ou quando é atraso |
| data e hora | `formatarDataHora(carimbo)` | `13/11 14:32` |

- `PrazoTag` (cartões, listas, pendências, quadro) usa `dataComRelativo` com `prazo`; o `SeletorData` mostra `dataComRelativo` sempre com o relativo (`ate: Infinity`) e ganhou a prop `prazo` (passe quando o campo é prazo e a coisa está aberta). Não ponha um segundo aviso de "em N dias" ao lado de um `SeletorData`: ele já diz.
- **Nada de abreviação** (`2d`, `em 3d`): nem no quadro, onde o texto inteiro coube. Duração em chip também vai por extenso (`8 dias`).
- **Título de um dia** pode ser por extenso (`quarta-feira, 18 de novembro` na saudação, nos cabeçalhos do Diário, da Rotina e dos Relatórios por dia, e a ficha da Agenda): é título, não data solta. `dataPorExtenso()` (`components/ui/data.tsx`) fica para isso e para `aria-label`.
- **O que sai do app não muda**: espelho em Markdown, prompts do Copilot, textos de "Copiar" (status do radar, ata, pauta, daily, banco de horas, cobrança, lista de pendências da pessoa), folha de impressão e o texto gravado nos marcos continuam com `formatarData()` (data completa, `20/11/26`).

### Texto e testes
- Português do Brasil, tom direto, sem travessão. Erros dizem o que aconteceu e o que fazer.
- **Um nome por conceito (glossário, 3.6).** Em rótulo, título, botão e aviso, use sempre o mesmo nome:

  | Conceito | Nome na interface | Não use |
  |---|---|---|
  | `Categoria` | **categoria** | "assunto" e "frente" como nome (em frase explicativa, "assunto" pode aparecer para dizer o que é uma categoria) |
  | `Passo` | **passo**; os não feitos são **passos em aberto** | "pendente(s)" como substantivo, "próximos passos em aberto" |
  | lista dos passos em aberto | **Pendências** (a tela e o painel da tarefa) | |
  | campo do registro | **Próximos passos** (é o nome do campo e da seção do contrato do Copilot) | |
  | os dados de mentira para conhecer o app | **exemplo** (os **dados de exemplo**); a volta é **Usar meus dados** | "demo", "sandbox", "modo de teste", "dados fictícios" |
  | o destaque que aponta um lugar da tela | **Mostrar onde** (nos primeiros passos) e **Mostrar na tela** (na ajuda); no código é o holofote | "tour", "tutorial", "dica" |
  | a coisa a fazer agora, escolhida pelo app | **Próxima ação**; as seguintes são **Depois disso**; dispensar é **Agora não** | "Agora" (é o rótulo do bloco da rotina em andamento), "sugestão do dia", "tarefa recomendada" |
  | o jeito de arrumar o app para um tipo de dia | **perfil de uso** (ou só **perfil**); o que ele guarda é o **arranjo**; os que vêm com o app são os **perfis prontos** e os do usuário são **seus perfis** | "modo", "workspace", "espaço de trabalho", "layout", "visão" (visão é a grade, a lista e o quadro) |
  | o mesmo passo anotado mais de uma vez | **passos repetidos**; a ação é **Juntar** e a volta é **Separar**; os quase iguais são **Parecem o mesmo passo** | "duplicado", "mesclar", "unir", "deduplicar" |
  | tirar um passo que não vai ser feito | **Descartar** (o passo fica **descartado**, guardado no registro); a volta é **Restaurar** | "excluir", "apagar", "cancelar", "arquivar" |
  | as duas listas de ação do panorama | **O que falta** (o que já existe: passos da tarefa, esperando, ainda não é passo) e **Sugestões do Copilot** (ideias novas); o botão é **Virar passo** | "Pendências" e "Próximos passos sugeridos" como título na tela (continuam no texto copiado e no espelho) |
  | `tarefa.checklist` | **checklist**: a lista de conferência da tarefa, sem responsável nem prazo | "subtarefas", "passos do checklist" |
  | `tarefa.lembrarEm` | **lembrete de voltar** / "Lembrar de voltar em" | "follow-up" |
  | alertas do motor | **lembretes**; a lista na tela Hoje é **Precisa de você** | |
  | timeline | **linha do tempo** | "timeline" |
  | `tarefa.focoEm` | **foco de hoje**; o cronômetro é a **sessão de foco** | |

  No código os nomes antigos continuam (`frente` no radar, `followup` no tipo do lembrete, `secao "assuntos"` na moldura, `data-slot="timeline"`): renomear ali não muda nada para o usuário e mexeria em preferência gravada e em testes. O texto de "Copiar status" do Radar continua dizendo "frentes", porque é prosa para o gestor, não rótulo da interface.
- Os componentes do kit têm `data-slot` (ex.: `data-slot="seletor-data"`, `"seletor-status"`, `"passo"`, `"estatistica"`). O `testes/e2e.cjs` usa esses atributos e textos visíveis; ao criar componente novo que o teste precise achar, ponha um `data-slot`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
