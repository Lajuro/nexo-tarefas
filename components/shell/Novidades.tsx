"use client";

// "O que há de novo": uma janela com as novidades da versão. Não abre sozinha por cima do trabalho:
// na primeira vez depois de atualizar, aparece só um aviso discreto com o botão "Ver". Depois disso fica
// em Configurações e na paleta de comandos. O que já foi visto é preferência do navegador.
// A janela separa o que é desta versão (em destaque, em frases curtas) do histórico por versão, que abre ao clicar (3.12).

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast as sonner } from "sonner";
import { Bot, ArrowRight, BookText, DoorOpen, ChartPie, CalendarCheck2, CalendarClock, CalendarRange, Check, ChevronDown, CircleCheckBig, Clapperboard, ClipboardPaste, Compass, Component, DatabaseBackup, Download, Eraser, Eye, FileAudio, FileSearch, FolderTree, FoldVertical, FormInput, Gauge, Gavel, Hash, HeartPulse, History, Inbox, Layers, LayoutDashboard, LifeBuoy, Link2, ListChecks, ListOrdered, type LucideIcon, Merge, MessageCircleQuestion, MessageSquarePlus, MessagesSquare, MoonStar, Navigation, Paintbrush, Palette, PanelTop, PencilLine, PenTool, Presentation, Printer, Radar, Shapes, ShieldCheck, Sparkles, SquarePen, Sunrise, Tags, Target, Telescope, Ticket, Undo2, UsersRound, WandSparkles, Waypoints, Workflow, CornerUpRight } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { Modal } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/diversos";
import { abrirPersonalizar } from "@/lib/moldura";
import { usePref } from "@/lib/preferencias";

/** Sobe quando há novidades que valem o aviso. Não é a versão do pacote: correção pequena não avisa de novo. */
export const VERSAO_NOVIDADES = "4.6";

const EVENTO = "nexo:novidades";
export const abrirNovidades = () => window.dispatchEvent(new Event(EVENTO));

type Novidade = {
  /** Versão em que chegou: a lista fica da mais nova para a mais antiga e a janela agrupa por ela. */
  versao: string; icone: LucideIcon; titulo: string; texto: string; href: string; rotulo: string;
  /** Só para a versão atual: o que mudou em frases curtas, no lugar do parágrafo. */
  pontos?: string[];
  /** Em vez de ir para uma tela, o botão faz isto (abrir o painel Personalizar, por exemplo). */
  acao?: () => void;
};

const NOVIDADES: Novidade[] = [
  { versao: "4.6", icone: Target, titulo: "O que ficou para trás entra no seu dia", texto: "No Começar o dia, cada atrasado agora tem Fazer hoje. Ele entra no plano, e você vê o dia se montar já na primeira etapa.", href: "/", rotulo: "Ver a tela Hoje",
    pontos: [
      "Fazer hoje passa a data para hoje e põe a tarefa nos focos. Vale para prazo, passo e lembrete de voltar.",
      "Uma linha embaixo mostra o que já está no plano de hoje e se ainda cabe.",
      "Clicou sem querer? Clique em No plano de hoje e a data de antes volta.",
      "Dá para trazer de uma vez os que faltam, com um Desfazer só. O passo de outra pessoa continua em Cobrar.",
      "Se hoje não der, nada se perde: na manhã seguinte ele aparece de novo.",
    ] },
  { versao: "4.5", icone: DoorOpen, titulo: "Uma porta só, e os atrasados aos poucos", texto: "Começar e fechar o dia agora têm uma janela cada, com ou sem o Copilot. E o que ficou para trás vem cinco por dia, com jeito de decidir vários de uma vez.", href: "/pendencias", rotulo: "Abrir Pendências",
    pontos: [
      "Planejar o dia virou Começar o dia (tecla D). Na mesma janela você escolhe os focos ou leva ao Copilot. Fechar o dia (Shift D) funciona igual, e o Nexo lembra o jeito que você usou.",
      "Começou sem o Copilot? O plano também fica guardado, e aparece no Assistente e na manhã seguinte.",
      "Os atrasados vêm cinco por dia, os que mais importam primeiro. O resto espera a vez, sem contar contra você.",
      "Decida os cinco de uma vez: remarcar para uma data, espalhar pelos próximos dias de trabalho, tirar a data, concluir ou descartar. Um Desfazer volta tudo.",
      "Em Pendências, Selecionar faz o mesmo com quantos passos você quiser. A lista mostra o começo de cada grupo, e o que venceu há mais de 30 dias ficou num grupo à parte.",
    ] },
  { versao: "4.4", icone: ListOrdered, titulo: "Hoje virou uma lista só", texto: "A tela Hoje deixou de repetir a mesma tarefa em vários blocos. Agora ela é uma sequência: o que fazer agora, o que vem depois e o que dá para fazer se sobrar tempo.", href: "/", rotulo: "Ver a tela Hoje",
    pontos: [
      "Agora traz uma coisa a fazer, com o motivo e os passos da tarefa para marcar sem sair da tela.",
      "Depois junta focos, reuniões e blocos da rotina na ordem da hora. O foco sem horário mostra onde caberia, com um ~ na frente: um clique reserva.",
      "Se sobrar tempo guarda o que pede atenção e não está no seu dia. O botão do alvo traz a tarefa para hoje.",
      "Aguardando, bloqueadas, os próximos 7 dias e o que já foi feito ficaram numa linha no fim da tela. Um clique abre.",
      "Cada tarefa aparece uma vez, e o que você escolheu vem antes do que pede atenção.",
    ] },
  { versao: "4.3", icone: Gauge, titulo: "O dia que cabe", texto: "O Nexo agora diz se o que você escolheu para hoje cabe no que resta do expediente, antes de o dia estourar. E a meta do dia passou a ser o combinado, não o movimento.", href: "/", rotulo: "Ver a tela Hoje",
    pontos: [
      "Cada passo seu pode ter um tamanho: 15 min, 30 min, 1h, 2h, 4h ou outro. É opcional, e basta um chute honesto.",
      "A barra do dia mostra os compromissos, os focos e o que sobra. Não cabe? Ela diz qual tarefa deixar para depois resolve.",
      "Planejar o dia responde a cada tarefa que você marca, com o tempo de cada uma ali mesmo.",
      "Reservar horários põe os focos nos horários vagos da Rotina de uma vez, com Desfazer.",
      "Com foco escolhido, a meta do dia é cada foco andar. Cinco passos soltos não batem mais a meta sozinhos.",
    ] },
  { versao: "4.2", icone: CircleCheckBig, titulo: "O dia que se corrige", texto: "Quando um bloco da rotina termina, o Nexo pergunta como foi e arruma o resto do dia. E a Próxima ação passou a trazer só o que depende de você.", href: "/", rotulo: "Ver a tela Hoje",
    pontos: [
      "No fim de cada bloco, um clique resolve: Fiz, Continuar ou Não deu. A pergunta aparece no aviso, na tela Hoje, na Rotina e no balão da barra.",
      "Não deu? O bloco vai sozinho para o próximo horário livre, hoje ou no próximo dia de trabalho. O que estava planejado continua à vista, e dá para desfazer.",
      "Continuar estica o bloco em 30 minutos ou, se já houver outro colado, marca o resto para depois.",
      "O que está na mão de outra pessoa virou Cobrar: a mensagem sai pronta, e Já cobrei anota na linha do tempo e tira a cobrança da frente por uns dias.",
      "Fechar o dia começa com o planejado e o feito, e resolve ali os blocos que ficaram sem resposta.",
    ] },
  { versao: "4.1", icone: CalendarClock, titulo: "A Rotina, replanejada", texto: "A tela Rotina foi refeita: a semana no topo com o que falta lançar, a hora de sair calculada antes mesmo de você registrar a entrada, uma visão da semana inteira e o banco de horas em calendário.", href: "/rotina", rotulo: "Abrir a Rotina",
    pontos: [
      "Digite a hora de entrada e veja a que horas você sai. Ou digite a hora em que quer sair e veja quando entrar. Nada é registrado até você clicar em Entrei.",
      "Os dias que ficaram sem lançar aparecem na semana, no menu e na tela Hoje. Lançar todos abre a lista e preenche com o seu horário de costume.",
      "Se o plano do dia passa da jornada, o painel diz a que horas você sairia cumprindo tudo, e também a hora que zera o saldo da semana.",
      "Feriados nacionais já contam como folga. Férias e outros feriados você marca por período, em Folga ou férias.",
      "O banco de horas virou um calendário, com o saldo de cada semana, e dá para baixar o mês para o Excel.",
    ] },
  { versao: "4.0", icone: Sunrise, titulo: "O Nexo de cara nova", texto: "O app inteiro foi redesenhado: letras novas, cores novas, a tela como uma folha pousada na mesa e, no topo da tela Hoje, o horizonte do seu dia. Tudo continua onde estava.", href: "/", rotulo: "Ver a tela Hoje",
    pontos: [
      "Na tela Hoje, o céu acompanha a hora: amanhece, entardece e fica de noite com você. A sua rotina corre pelo fio embaixo dele, com um ponto marcando agora.",
      "A barra lateral e o rodapé viraram uma superfície só, e as linhas que cortavam a tela saíram.",
      "Títulos e números ganharam uma letra própria, mais larga, e o texto ficou mais confortável de ler.",
      "Há doze temas prontos em Configurações > Aparência. Preferia como era? O tema Clássico traz o visual de antes com um clique.",
      "O que você já tinha escolhido (cor, cantos, letra) foi mantido. O horizonte se desliga em Personalizar > Hoje.",
    ] },
  { versao: "3.46", icone: CornerUpRight, titulo: "Pontas soltas amarradas", texto: "Quatro pedidos antigos de uma vez: mover um passo para outra tarefa, transformar uma etapa do checklist em passo, levar um bloco cumprido da Rotina para a linha do tempo da tarefa, e avisos mais calmos no Assistente e no Radar.", href: "/pendencias", rotulo: "Abrir Pendências",
    pontos: [
      "Passo anotado na tarefa errada? No menu \"...\" do passo, Mover para outra tarefa. Ele chega com o responsável e o prazo, e a tarefa de origem guarda para onde foi.",
      "Etapa do checklist que passou a depender de alguém: no menu dela, Virar passo. Ela sai do checklist e vai para Pendências, para ganhar responsável e prazo.",
      "Na Rotina, ao marcar um bloco de tarefa como cumprido, o aviso oferece Virar registro: o que foi feito naquele horário entra na linha do tempo da tarefa, com a duração e a observação do bloco.",
      "No Assistente e no Radar, só o motivo mais grave de cada item tem cor. Os outros viram texto calmo, como já era em Precisa de você.",
      "O agente de IA também sabe mover um passo e transformar etapa em passo.",
    ] },
  { versao: "3.45", icone: Inbox, titulo: "Você no comando do agente", texto: "O agente de IA agora tem uma caixa onde deixa o que não soube encaixar, para você resolver com um clique, e um segundo modo em que ele só propõe: prepara cada mudança e nada é gravado até você aprovar. A tela Hoje ganhou um bloco com o que espera você e o que o agente fez no dia.", href: "/configuracoes?aba=agente", rotulo: "Abrir Configurações > Agente",
    pontos: [
      "Quando não sabe onde encaixar uma coisa, o agente pergunta em vez de chutar. A pergunta aparece na tela Hoje, com botões de resposta; um clique resolve, e dá para escrever outra resposta ou dispensar.",
      "Em Configurações > Agente, escolha \"O agente só propõe\": ele prepara as mudanças e você aprova ou recusa, uma a uma ou todas de uma vez. Antes de aprovar, dá para ver o que vai ser gravado.",
      "O que você aprova entra pela gravação de sempre e fica em O que o agente fez, com Desfazer. O que você recusa não grava nada, e o agente fica sabendo.",
      "A tela Hoje mostra, numa linha, quantas mudanças o agente fez hoje. Abrindo, cada uma tem o seu Desfazer.",
      "Só você aprova, recusa e troca o modo, e só pela tela do Nexo: o agente não tem como fazer isso por você.",
    ] },
  { versao: "3.44", icone: Bot, titulo: "O agente toca o dia com você", texto: "O agente de IA agora começa e fecha o dia: guarda o plano de hoje que vocês combinaram, o fechamento com a daily e a revisão da semana. Também registra o ponto, reserva horário na rotina e cadastra pessoas e times. Para isso, o plano do dia, o fechamento e a revisão passaram a morar na pasta de dados, e valem em qualquer PC.", href: "/assistente", rotulo: "Abrir o Assistente",
    pontos: [
      "Peça ao agente: \"vamos planejar o dia\", \"fecha o dia\", \"entrei às 8h10\", \"reserva das 14h às 15h para a tarefa tal\", \"a Marina é tech lead do squad de Pagamentos\".",
      "O plano de hoje, o dia fechado e a revisão da semana agora ficam na pasta de dados (assistente.json): aparecem no outro PC e entram no backup e no export. O que estava guardado neste navegador continua valendo.",
      "Quando foi o agente que guardou, a tela Assistente diz: \"Dia começado às 9:02, por Devin\".",
      "O plano e o fechamento do agente não mudam status, prazo nem prioridade de tarefa, e ele não fecha o dia sozinho: é quando você disser.",
      "Como tudo o que o agente faz, cada um desses passos fica em O que o agente fez, com Desfazer.",
    ] },
  { versao: "3.43", icone: Bot, titulo: "Um agente de IA pode usar o Nexo por você", texto: "O Nexo ganhou a porta do agente: com ela ligada, um agente de IA que roda nesta máquina (Devin, Claude Code, Codex) lê as suas tarefas e mexe nelas enquanto você conversa com ele. Registra o que aconteceu, cria tarefa, anota e conclui passos, escreve páginas e o panorama. Tudo o que ele muda fica anotado e dá para desfazer.", href: "/configuracoes?aba=agente", rotulo: "Abrir Configurações > Agente",
    pontos: [
      "A porta nasce desligada e só você liga, em Configurações > Agente. Lá está o texto pronto para colar na conversa com o agente.",
      "O agente não apaga nada: não mexe em backup, lixeira, importação nem na pasta de dados.",
      "Cada mudança aparece em O que o agente fez, com Desfazer. Com o Nexo aberto, você vê a mudança chegar em segundos, com um aviso.",
      "O registro que o agente escreve aparece na linha do tempo como escrito por ele.",
      "O que o agente lê sai do Nexo e vai para o serviço de IA dele: ligue só se isso é permitido para os seus dados de trabalho.",
    ] },
  { versao: "3.42", icone: CircleCheckBig, titulo: "Concluir um passo agora dá para ver", texto: "Ao marcar um passo, o visto aparece no clique, com uma onda em volta, o texto é riscado e a linha fica um instante na tela antes de sair da lista. Os números dão um pequeno salto quando mudam, e anéis, barras e desenhos chegam à tela em vez de aparecer prontos.", href: "/pendencias", rotulo: "Abrir as pendências",
    pontos: [
      "O passo concluído fica um instante marcado e riscado antes de sair. Antes a linha sumia junto com o clique, na tarefa, no foco de hoje e no plano do dia.",
      "O visto aparece na hora, sem esperar a pasta de dados responder. A gravação continua acontecendo no clique.",
      "Os números que mudam por causa do que você fez (pendências, feitos hoje, abertas) dão um pequeno salto.",
      "Anéis, traços e barras enchem ao entrar na tela, e os desenhos das telas vazias chegam em partes. Tudo acontece uma vez e obedece a Aparência > Movimento.",
    ] },
  { versao: "3.41", icone: Shapes, titulo: "Títulos com mais presença e telas vazias com desenho", texto: "O título de cada tela e de cada seção ficou maior, os números do topo das telas cresceram, e a tela sem nada para mostrar ganhou um desenho próprio no lugar do ícone cinza.", href: "/tarefas", rotulo: "Ver as tarefas",
    pontos: [
      "Três tamanhos de título, bem separados: o da tela, o da seção e o do painel. Fica mais fácil achar onde um bloco começa.",
      "Os números do topo (abertas, com prazo vencido, em risco) ficaram maiores e com os algarismos mais juntos.",
      "Doze desenhos para as telas vazias: nenhuma tarefa, nada em aberto, busca sem resultado, nenhuma página, e por aí vai. Eles usam a sua cor de destaque e acompanham o tema.",
      "Na barra lateral, o nome do app e a tela em que você está ficaram mais marcados. Nada mudou de lugar.",
    ] },
  { versao: "3.40", icone: ChartPie, titulo: "Números que se veem: a meta em arcos, o em dia em traços e o hábito num mapa", texto: "O que era número solto ganhou desenho. A meta do dia é um anel com um arco por avanço, a semana aparece em sete anéis, o em dia tem um traço por tarefa, o painel Hábito virou um mapa das últimas dez semanas e cada categoria do Radar mostra as tarefas abertas na cor do status.", href: "/", rotulo: "Ver a tela Hoje",
    pontos: [
      "Progresso de hoje: um arco por avanço da meta, e os últimos sete dias em anéis (verde no dia em que a meta foi batida).",
      "Em dia e passos nos focos: um traço por tarefa ou passo, os feitos cheios. O checklist da tarefa também.",
      "Hábito: dez semanas num mapa. A metade de cima do dia é começou, a de baixo é fechou, o quadrado cheio é o dia inteiro.",
      "Radar: em cada categoria, um traço por tarefa aberta, na cor do status. Os números continuam escritos em todo lugar.",
    ] },
  { versao: "3.39", icone: Layers, titulo: "Visual com mais profundidade e avisos mais calmos", texto: "A tela ficou um tom mais funda e os cartões passaram a flutuar sobre ela, com sombra suave, nos dois temas. Na tela Hoje, a Próxima ação ganhou destaque na sua cor, e em Precisa de você só o motivo mais forte de cada tarefa é um selo colorido.", href: "/", rotulo: "Ver a tela Hoje",
    pontos: [
      "No tema escuro, o cartão agora se separa do fundo: são três níveis de superfície em vez de dois.",
      "O bloco mais importante da tela tem a superfície tingida da sua cor de destaque: a Próxima ação, em Hoje, e o Panorama, na tarefa.",
      "Em Precisa de você, os outros motivos viram texto com um ponto da cor da gravidade. Nenhum motivo saiu da lista.",
      "Nada mudou de lugar, e a sua cor, os tons neutros e os temas prontos continuam valendo.",
    ] },
  { versao: "3.38", icone: CalendarCheck2, titulo: "Hábito: os dias começados e fechados, e quantas tarefas estão em dia", texto: "O Assistente agora mostra se o ritmo está se mantendo. Cada dia começado e cada dia fechado fica marcado, com ou sem o Copilot, e o painel Hábito mostra os últimos dias, a sequência e quantas tarefas abertas estão em dia.", href: "/assistente", rotulo: "Abrir o Assistente",
    pontos: [
      "Em dia é a tarefa que o Assistente não tem por que perguntar. Contar a novidade ou marcar Nada mudou põe a tarefa em dia na hora.",
      "A sequência conta só os dias de trabalho da sua rotina: fim de semana e folga não quebram.",
      "As marcas ficam na pasta de dados, então valem em qualquer computador. Três conquistas novas acompanham o hábito.",
      "Começar o dia pelo Planejar o dia e fechar pelo Fechar o dia (Shift D) também contam.",
    ] },
  { versao: "3.38", icone: Telescope, titulo: "Revisar a semana com o Copilot: o que andou, o que emperrou e o que mudar", texto: "A Revisão semanal passa tarefa por tarefa. Revisar a semana olha de cima: o prompt leva o que aconteceu nos últimos sete dias e os dias que você começou e fechou, e a resposta volta em três partes, para conferir antes de guardar.", href: "/revisao", rotulo: "Abrir a Revisão",
    pontos: [
      "Para cada tarefa que emperrou, o Copilot sugere uma ação pequena. Ela só vira passo se você marcar.",
      "A revisão pode ser guardada como página, dentro de Revisões da semana, com link para cada tarefa.",
      "O que você combinou mudar volta no prompt da revisão seguinte: o Copilot diz se saiu do papel.",
      "Nenhum status, prazo ou prioridade muda. Fica no painel Hábito, na tela Revisão e na paleta.",
    ] },
  { versao: "3.37", icone: MessageSquarePlus, titulo: "Aconteceu uma coisa? O resto do dia é refeito", texto: "O plano de hoje agora acompanha o dia. No Assistente, escreva a novidade no campo do plano (ou em Contar novidade, na tarefa) e leve ao Copilot: a tarefa ganha o registro e o plano volta refeito só com o que falta do dia.", href: "/assistente", rotulo: "Abrir o Assistente",
    pontos: [
      "O prompt leva o plano como está, o que já foi feito hoje e a hora de agora: o Copilot não replaneja o que passou.",
      "Na prévia, o que sai do plano aparece com o motivo e pode ficar: é só desmarcar. As tarefas já feitas continuam no plano.",
      "Pela paleta: Aconteceu uma coisa. O que você escreve fica guardado até virar registro.",
    ] },
  { versao: "3.37", icone: MoonStar, titulo: "Fechar o dia com o Copilot: o amanhã e a daily prontos", texto: "No fim do dia, Fechar o dia (no Assistente) pergunta primeiro pelo que era foco e ficou sem registro. A resposta atualiza as tarefas, escolhe o que fica para o próximo dia de trabalho, com o motivo, e escreve a daily. Na manhã seguinte, o Assistente já abre com o que você deixou.", href: "/assistente", rotulo: "Abrir o Assistente",
    pontos: [
      "O que fica para amanhã vira o foco do próximo dia de trabalho (pula fim de semana e folga).",
      "A daily fica à mão no dia fechado e na manhã seguinte, com um botão de copiar.",
      "De manhã, Começar com este plano usa o que você deixou, sem passar pelo Copilot. Quem conta novidade recebe um plano novo que parte dele.",
      "O ritual Fechar o dia sem IA (Shift D) continua igual, e leva ao do Copilot por um link.",
    ] },
  { versao: "3.36", icone: Sunrise, titulo: "Assistente: comece o dia com um prompt só", texto: "A tela Assistente (no menu, logo abaixo de Hoje) guia o começo do dia com o Copilot. Ela lista as tarefas que parecem desatualizadas, você escreve uma frase em cada uma que andou e leva um prompt só. A resposta volta como atualizações das tarefas e o plano de hoje, para conferir antes de valer.", href: "/assistente", rotulo: "Abrir o Assistente",
    pontos: [
      "O que mudou: uma frase por tarefa. O que você escreve fica guardado até virar registro, mesmo se fechar a tela.",
      "Conferir e aplicar: cada atualização vira um registro de hoje na tarefa, com o seu texto guardado junto. Concluir passo e mudar status, só o que você marcar.",
      "Plano de hoje: as tarefas na ordem, com o que fazer em cada uma, os passos para marcar ali mesmo e o horário sugerido, que vira bloco da rotina com um clique.",
      "Atalho G B. Em Personalizar, o Assistente pode ser a tela em que o app abre.",
    ] },
  { versao: "3.36", icone: Eye, titulo: "Nada mudou: a tarefa foi conferida hoje", texto: "Tarefa parada nem sempre está esquecida: às vezes você olhou e não havia o que fazer. No Assistente e no menu de qualquer tarefa, Nada mudou marca que ela foi conferida hoje. Não cria registro: os avisos de tarefa parada, bloqueada sem novidade e sem retorno voltam a contar a partir de hoje.", href: "/assistente", rotulo: "Abrir o Assistente",
    pontos: [
      "Um clique, com Desfazer. A linha do tempo fica só com o que aconteceu de verdade.",
      "Prazo vencido e passo atrasado continuam avisando: conferir não muda prazo.",
    ] },
  { versao: "3.35", icone: Compass, titulo: "Não sabe como seguir? O Copilot devolve um caminho", texto: "No menu Copilot da tarefa, Não sei como seguir pergunta onde você travou e o que já tentou, e a resposta volta como um caminho em etapas pequenas. As etapas entram no checklist da tarefa (o seu como fazer), o que depende de alguém vira passo e as perguntas vão para Para falar com a pessoa.", href: "/tarefas", rotulo: "Abrir uma tarefa",
    pontos: [
      "Menu Copilot da tarefa > Não sei como seguir. Os atalhos preenchem o motivo com um clique.",
      "Etapas para você entram no checklist: é o como fazer, só seu. A primeira é a menor, para começar hoje.",
      "O que depende de alguém vira passo, com responsável e prazo. O que já existe aparece avisado e não entra de novo.",
      "O caminho inteiro fica num registro da linha do tempo. O que você escreveu não se perde se fechar no meio.",
    ] },
  { versao: "3.35", icone: Eraser, titulo: "Limpar as pendências com o Copilot", texto: "Em Pendências (todas as tarefas) ou no painel Pendências de uma tarefa, o Copilot olha os passos em aberto e propõe juntar os repetidos, reescrever os confusos, concluir o que o histórico diz que já foi feito e descartar o que não vale mais. Você marca proposta por proposta, e tudo tem Desfazer.", href: "/pendencias", rotulo: "Abrir Pendências",
    pontos: [
      "Juntar e Reescrever já vêm marcados; Concluir e Descartar você marca à mão.",
      "O texto novo de um passo se ajusta na própria prévia, antes de aplicar.",
      "Nada é apagado: o que sai fica guardado no registro, como em Juntar e Descartar.",
    ] },
  { versao: "3.35", icone: CalendarRange, titulo: "Planejar a semana e quebrar uma tarefa grande", texto: "Na tela Hoje, Planejar a semana manda ao Copilot as tarefas abertas e a sua rotina, e a resposta distribui o foco pelos dias (dá para trocar o dia de cada tarefa antes de aplicar). No menu Copilot da tarefa, Quebrar em tarefas menores cria as partes já ligadas na ordem certa.", href: "/", rotulo: "Abrir Hoje",
    pontos: [
      "Planejar a semana: em Próximos 7 dias. Cada tarefa vira foco no dia dela, e Ver o plano mostra o que fazer e por quê.",
      "No dia, a tarefa aparece no Foco de hoje com a linha do plano.",
      "Quebrar em tarefas menores: cada parte nasce com checklist, as dependências ligam a ordem e os passos mudam para a parte certa.",
      "Na linha do tempo da original fica o registro da quebra e, em cada passo que mudou, o link para a tarefa nova.",
      "Na paleta (Ctrl K): planejar a semana, limpar pendências, destravar e quebrar.",
    ] },
  { versao: "3.34", icone: PencilLine, titulo: "Passos que você edita onde estão", texto: "Em Pendências e na página da tarefa, clique no texto de um passo para corrigir, troque o responsável na própria linha e, no menu do passo, descarte o que não vai ser feito (fica guardado no registro, com Restaurar). Dá para anotar um passo novo sem abrir um registro.", href: "/pendencias", rotulo: "Abrir Pendências",
    pontos: [
      "Clique no texto do passo para editar: Enter guarda, Esc desiste.",
      "O responsável e o prazo mudam na própria linha. Dá para digitar um nome novo.",
      "Descartar tira o passo das pendências sem marcar como feito. Ele fica guardado no registro, com Restaurar.",
      "Novo passo e Enter, na tarefa ou em Pendências: anota um passo sem abrir um registro.",
    ] },
  { versao: "3.34", icone: ListChecks, titulo: "Panorama que não repete passo", texto: "O panorama passou a reconhecer os passos que já estão na tarefa, mesmo quando o Copilot escreve com outras palavras. A lista O que falta mostra os passos de verdade (que você conclui e edita ali), o que está esperando alguém e o que ainda não é passo. Sugestões do Copilot são só ideias novas.", href: "/tarefas", rotulo: "Abrir uma tarefa",
    pontos: [
      "O que falta: os passos da tarefa, o que espera retorno e o que ainda não é passo. Só este último oferece Virar passo.",
      "Sugestões do Copilot: ideias novas, além do que já está em aberto.",
      "Para valer, gere o panorama de novo: o prompt novo manda um código para cada passo.",
    ] },
  { versao: "3.33", icone: MessagesSquare, titulo: "Converse com o Copilot sobre as suas tarefas", texto: "O Perguntar virou uma conversa. Escolha as tarefas, pergunte, cole o prompt no Copilot e traga a resposta de volta com Ctrl V. Ela chega com as fontes ligadas, a confiança e as perguntas seguintes, e vai para a linha do tempo da tarefa depois de você conferir.", href: "/perguntar", rotulo: "Abrir Perguntar",
    pontos: [
      "Enter manda: o prompt já vai para a área de transferência. Da segunda pergunta em diante, só vai o que é novo.",
      "A resposta volta em JSON: Ctrl V em qualquer lugar da tela, ou Colar o que copiei.",
      "Levar para a tarefa mostra antes o título, as decisões e os passos, e os passos que já existem vêm desmarcados.",
      "As conversas ficam guardadas, com fixar, renomear e busca. No menu da tarefa: Conversar sobre esta tarefa.",
    ] },
  { versao: "3.32", icone: UsersRound, titulo: "Esperar mais de uma pessoa na mesma tarefa", texto: "Em Esperando quem?, cada pessoa é uma linha com o que você espera dela, e Mais alguém acrescenta outra. Cada uma tem a sua contagem de dias e os seus botões: Copiar cobrança, Cobrei hoje e Recebi.", href: "/tarefas", rotulo: "Abrir Tarefas",
    pontos: [
      "Mais alguém na janela, ou Esperar mais alguém... no menu da tarefa.",
      "Recebi anota \"Retorno de Fulano\" na linha do tempo e diz quem ainda falta, com Desfazer.",
      "Em Hoje, a tarefa aparece uma vez, com uma linha por pessoa; a página da pessoa mostra só o que se espera dela.",
      "A tarefa que esperava uma pessoa continua igual, e uma versão antiga do Nexo mostra a primeira da lista sem apagar as outras.",
    ] },
  { versao: "3.31", icone: FoldVertical, titulo: "Linha do tempo que recolhe, com ícones do que cada registro tem", texto: "Na barra da linha do tempo, o botão de linhas escolhe como ver os registros: completos, em prévia (cada um até uma altura, com Mostrar tudo) ou compactos (uma linha por registro). Recolhido, o registro mostra em ícones o que tem dentro: imagens, arquivos, diagramas, passos feitos.", href: "/tarefas", rotulo: "Abrir Tarefas",
    pontos: [
      "Três jeitos: completos, prévia (altura baixa, média ou alta) e compactos. Vale para todas as tarefas.",
      "Ícones do que tem dentro: imagens, desenhos, arquivos, diagramas, tabelas, links, impedimento, decisão e passos feitos (1/3).",
      "Clique numa linha para abrir; Abrir todos e Recolher todos ficam no mesmo botão. O mais recente fica aberto.",
      "O Ctrl F do navegador acha o texto até no que está recolhido, e o registro abre sozinho.",
    ] },
  { versao: "3.31", icone: PenTool, titulo: "Desenhos SVG nos registros", texto: "Cole ou arraste um arquivo .svg, ou cole o código do desenho, que vira imagem na hora (Deixar como código desfaz). Digite /desenho no editor para ver como fica antes, ou para pedir o desenho ao Copilot.", href: "/tarefas", rotulo: "Abrir Tarefas",
    pontos: [
      "Colar o código <svg> nas anotações vira desenho; o aviso deixa voltar a código.",
      "A janela Desenho SVG (/desenho) mostra a prévia em fundo claro, escuro ou xadrez e conserta o que impede o desenho de aparecer.",
      "Peça ao Copilot: descreva o desenho, copie o pedido e traga o código com Colar o que copiei.",
      "Clicar amplia, como as outras imagens. O desenho nunca roda nada dentro do Nexo.",
    ] },
  { versao: "3.30.1", icone: Printer, titulo: "Baixar em PDF funciona em qualquer computador", texto: "O PDF das páginas agora sai pela janela de imprimir do seu próprio navegador: em Destino, escolha Salvar como PDF. Antes o Nexo abria o Edge escondido para fazer o PDF, e em computador de empresa isso podia ser barrado (o Edge fechava sem gravar e aparecia um erro).", href: "/paginas", rotulo: "Abrir Páginas",
    pontos: [
      "O nome do arquivo já vem com o nome da página, e cada folha leva o número da página no rodapé.",
      "Sem a data e o endereço que o navegador costuma pôr nos cantos da folha.",
      "Um PDF por página: a janela de imprimir abre uma vez para cada página, a cada clique em Salvar o próximo.",
      "Nada de programa por fora: é a função de imprimir comum do navegador, a mesma de sempre.",
    ] },
  { versao: "3.30", icone: FormInput, titulo: "Prompts virou um estúdio: campos de cada tipo, editor com destaque e o Copilot criando prompts", texto: "Cada parte que muda num prompt agora é um campo de verdade: texto longo para colar o material, escolha com as opções em botões, várias opções, data, número, sim ou não, e até uma tarefa ou uma página do Nexo, que entram inteiras no prompt. Usar mostra o formulário e como o prompt vai ficar; Escrever mostra o texto com os campos destacados.", href: "/prompts", rotulo: "Abrir Prompts",
    pontos: [
      "No Escrever, digite {{ e escolha um campo da lista. Inserir campo cria um com tipo e opções; Inserir bloco traz seções prontas (papel, contexto, formato, regras, material...).",
      "Escreva {{tom: direto | cordial | formal}} e o campo já vira uma escolha com essas opções. O painel Campos muda tipo, nome, opções, valor inicial e se é obrigatório.",
      "Campo de tarefa: escolha a tarefa e o cabeçalho, os passos em aberto e os últimos registros entram no prompt. O modelo \"Status de uma tarefa para a liderança\" usa isso.",
      "20 modelos, com prévia antes de usar. Ou peça ao Copilot: diga o que o prompt deve fazer e ele escreve, já com os campos.",
      "Melhorar com o Copilot pergunta o que melhorar (mais curto, mais claro, mais campos...). Baixe um prompt para mandar a um colega e importe os que receber: importar só soma.",
      "Os valores que você preencheu ficam lá quando você volta ao prompt (por 14 dias). Ctrl Enter copia.",
    ] },
  { versao: "3.29", icone: Download, titulo: "Baixar páginas em PDF ou HTML, uma ou uma pasta inteira", texto: "O botão Baixar, no topo da Documentação, baixa a página aberta com as de dentro, ou as que você marcar na árvore, num arquivo só ou um por página dentro de um .zip, com as pastas como na árvore.", href: "/paginas", rotulo: "Abrir a Documentação",
    pontos: [
      "Marcar uma página marca as de dentro, como uma pasta. A caixa fica pela metade quando só parte está marcada.",
      "Num arquivo só, cada página começa numa folha nova e a capa traz o índice. Os links entre as páginas que foram juntas continuam funcionando.",
      "Imagens e diagramas vão dentro do arquivo: ele abre em qualquer lugar, sem o Nexo.",
      "O PDF é feito pelo Edge do seu computador. Para uma página só, também dá pelo \"...\" da página > Baixar.",
    ] },
  { versao: "3.29", icone: Workflow, titulo: "Diagramas a partir do código (Mermaid)", texto: "Um bloco de código com a linguagem mermaid vira desenho: fluxograma, sequência, cronograma, estados, mapa mental. No editor, a prévia aparece embaixo do código enquanto você escreve.", href: "/paginas", rotulo: "Abrir a Documentação",
    pontos: [
      "No menu \"/\" do editor há modelos prontos (Diagrama: Fluxograma, Sequência, Cronograma, Estados, Mapa mental).",
      "O Copilot sabe escrever Mermaid: peça \"um fluxograma em Mermaid de...\" e cole o código num bloco. A biblioteca de prompts tem um modelo para isso.",
      "Na leitura: ver o código, copiar e ampliar. Com erro no código, o app mostra o código e diz em que linha está o problema.",
    ] },
  { versao: "3.29", icone: WandSparkles, titulo: "Biblioteca de prompts, com modelos e Melhorar com o Copilot", texto: "Prompts guarda os prompts que você usa sempre. Comece por um dos 14 modelos, preencha as partes que mudam e copie. A conferência ao lado mostra o que falta para uma resposta melhor e o porquê.", href: "/prompts", rotulo: "Abrir Prompts",
    pontos: [
      "O que muda a cada uso vai entre chaves duplas, como {{nome do squad}}: o app pede o valor antes de copiar. {{hoje}} se preenche sozinha.",
      "Conferência: papel, contexto, tarefa, formato, limites, o que fazer na dúvida, material separado e exemplo. O que falta tem um botão para acrescentar um trecho pronto.",
      "Melhorar com o Copilot: você vê o que mudou, linha a linha, antes de trocar. O texto de antes fica em Versões anteriores.",
      "A busca geral também acha os prompts.",
    ] },
  { versao: "3.28.1", icone: ListChecks, titulo: "Listas de escolher sempre inteiras, também dentro das janelas", texto: "As sugestões de um campo (tags, participantes, área) e o menu \"/\" do editor ficavam presos dentro da janela do formulário e eram cortados pela borda dela. Agora abrem por cima de tudo, para cima quando embaixo não cabe. Menus compridos, como o \"...\" da tarefa, rolam em vez de sair da tela, e o Esc com sugestões abertas fecha só a lista.", href: "/tarefas", rotulo: "Abrir Tarefas",
    pontos: [
      "Sugestões de tag, de participante e de campo com sugestão (área, quem ficou de responder) abrem por cima da janela, sem ficar atrás do rodapé dela. Perto do pé da tela, abrem para cima.",
      "O menu \"/\" do editor (e o @, o # e o [[) também: na página e nos formulários, ele não passa mais por baixo da barra de status nem da borda da janela.",
      "Menu comprido, como o \"...\" de uma tarefa no meio da tela, para na borda e rola. Antes os primeiros itens ficavam fora da tela, sem como chegar neles.",
      "Esc com as sugestões abertas fecha só a lista. Antes fechava a janela inteira (no registro, o que estava escrito ficava no rascunho, mas o formulário sumia).",
      "Dentro das janelas, as listas rolam com a roda do mouse.",
    ] },
  { versao: "3.28", icone: ClipboardPaste, titulo: "O Copilot sem cortar o fim, e menos coisa repetida na tela", texto: "Prompt maior do que o seu Copilot aceita vai em partes numeradas, e só a última pede a resposta. Todo lugar de colar a resposta tem o botão \"Colar o que copiei\". A tela Hoje deixou de repetir o que já está nela, e Configurações ficou em três abas.", href: "/configuracoes?aba=trabalho", rotulo: "Ver o limite do Copilot",
    pontos: [
      "O Copilot do navegador corta o fim de uma mensagem longa sem avisar. Em Configurações > Trabalho você diz quanto o seu aceita (o padrão é 10.000 caracteres) e o prompt que passa disso vai em partes, cada uma com o aviso de qual é.",
      "\"Colar o que copiei\" ao lado de cada campo de resposta: traz o que você copiou no Copilot sem precisar clicar no campo. Se o que está copiado ainda é o prompt, ele avisa em vez de colar.",
      "Transcrições de reunião e de vídeo são divididas no tamanho que o seu Copilot aceita, não mais num tamanho fixo.",
      "Tela Hoje: a pausa em andamento aparece numa faixa própria, e a Próxima ação não repete o que já está em \"Precisa de você\". Copiar daily e Fechar o dia voltaram a ter nome.",
      "Configurações em três abas: Dados, Trabalho e Aparência.",
    ] },
  { versao: "3.27", icone: DatabaseBackup, titulo: "Seus dados mais protegidos", texto: "Duas abas gravando ao mesmo tempo não perdem mais uma das mudanças; uma mudança feita em outro lugar não faz mais você refazer o clique; voltar à janela do Nexo traz o que mudou no outro PC; e dá para guardar uma cópia extra dos dados fora do OneDrive.", href: "/configuracoes", rotulo: "Abrir Configurações",
    pontos: [
      "Corrigido: duas gravações da mesma tarefa ao mesmo tempo (o Nexo aberto em duas janelas, por exemplo) podiam passar as duas, e uma sumia sem aviso. Agora uma entra e a outra é avisada.",
      "Se a tarefa ou a lista mudou em outro lugar, a sua mudança é aplicada de novo sobre a versão mais nova, e um aviso diz isso. Antes ela era descartada e você tinha que refazer.",
      "Voltar à janela do Nexo confere se a pasta mudou (outro PC, pelo OneDrive, ou outra aba) e, se mudou, traz o que é novo sem você apertar F5.",
      "Cópia extra fora do OneDrive, em Configurações > Proteção dos dados: escolha uma pasta deste PC e o Nexo copia para lá, todo dia, a foto dos dados e os anexos novos (vídeos ficam de fora), guardando os últimos 30 dias.",
    ] },
  { versao: "3.26", icone: HeartPulse, titulo: "O panorama da tarefa, de verdade", texto: "O panorama da IA saiu do fim da lateral e ganhou forma: no topo da tarefa aparecem a saúde, a situação e quantas pendências e riscos ele tem; aberto, mostra cada parte no seu lugar, com a mensagem para o gestor pronta para copiar. O Copilot passa a responder num bloco de código que o Nexo entende, uma sugestão vira passo com um clique e gerar de novo guarda o anterior.", href: "/tarefas", rotulo: "Abrir Tarefas",
    pontos: [
      "No topo da lateral da tarefa: a saúde (Em dia, Pede atenção, Em risco), a situação e quantas pendências, riscos e sugestões o panorama tem. Clicar num número abre o panorama naquela parte.",
      "O Copilot responde num bloco de código: use o botão de copiar dele. Enquanto você cola, o Nexo mostra o que reconheceu, e resposta cortada não é guardada.",
      "Aberto, o panorama mostra a situação, o que mudou, os marcos (que levam à linha do tempo), os riscos com a gravidade, as perguntas em aberto, as pendências, as sugestões e a mensagem de status com Copiar.",
      "Virar passo: uma pendência ou sugestão vira passo da tarefa com um clique, com Desfazer. O que já é passo aparece como Já é passo.",
      "Gerar de novo guarda o anterior (os últimos 10), e os panoramas que você já tinha aparecem separados em partes.",
    ] },
  { versao: "3.25", icone: Hash, titulo: "# cita um link ou documento da tarefa nas anotações", texto: "Nas anotações de um registro, digite # e escolha: os links, documentos, páginas e folhas da tarefa aparecem primeiro, e o resto do banco de links embaixo. O que entra no texto é o link de verdade, que abre com um clique na linha do tempo. E um endereço digitado depois do # pode ser guardado no banco, já nesta tarefa, e citado de uma vez.", href: "/tarefas", rotulo: "Abrir Tarefas",
    pontos: [
      "Digite # nas anotações (do registro, do modo reunião, de uma folha ou de uma página) e algumas letras do nome: a busca vale para cada palavra, em qualquer ordem, e também acha pelo endereço, pelas tags e pelo status do link.",
      "Os da tarefa vêm primeiro, marcados \"Desta tarefa\". Numa página ou numa folha, vêm primeiro os das tarefas a que ela serve.",
      "Link novo sem sair do registro: digite # e o endereço, desça com a seta até \"Guardar\" e confirme. O formulário abre por cima, já com a tarefa, e ao salvar o link entra no texto.",
      "Escrever \"chamado #4521\" e apertar Enter continua quebrando a linha, e \"# \" no começo da linha continua virando título.",
      "Corrigido: o @ também cita os documentos (arquivos) do banco de links. Desde a 3.14 eles não apareciam na lista.",
    ] },
  { versao: "3.24.2", icone: FolderTree, titulo: "Páginas na ordem que você quer, e vídeo grande enviado inteiro", texto: "Reorganizar a árvore de páginas ficou fácil: ao arrastar, uma linha mostra se a página vai antes, depois ou para dentro da outra, e o menu da página ganhou Mover (para cima, para baixo, para dentro, para fora, para dentro de qualquer página e em ordem alfabética), com atalhos e Desfazer. E o envio de vídeo acima de 10 MB, que chegava cortado e não tocava, foi corrigido.", href: "/paginas", rotulo: "Abrir Páginas",
    pontos: [
      "Arrastar na árvore: no terço de cima de uma página, a arrastada vai antes dela; no meio, para dentro; no terço de baixo, depois. A linha azul e o texto embaixo do item dizem onde ela vai cair, e parar em cima de uma página fechada a abre.",
      "Mover, no menu da página (botão direito ou \"...\"): para cima, para baixo, para dentro da de cima, para fora da mãe, \"para dentro de outra página...\" (uma lista com busca, para levar longe sem arrastar) e levar para a raiz.",
      "Ordem alfabética de uma vez: \"Ordenar as de dentro de A a Z\" e \"Ordenar as irmãs de A a Z\". Números contam como números: \"2. Instalar\" vem antes de \"10. Testar\".",
      "Pelo teclado, com o foco numa página da árvore: Alt+↑ e Alt+↓ sobem e descem, Alt+Shift+→ põe para dentro da de cima e Alt+Shift+← tira de dentro. Ctrl Z desfaz.",
      "Vídeo enviado (\"Enviar o arquivo\") acima de 10 MB era gravado só com o começo e não tocava. Agora chega inteiro. Se um vídeo enviado antes não toca, use \"Escolher o arquivo de novo\" na própria mensagem do player: a transcrição, os capítulos e as anotações ficam.",
      "Anexar arquivo e importar um export acima de 10 MB também falhavam pelo mesmo motivo, e foram corrigidos junto.",
    ] },
  { versao: "3.23", icone: Gavel, titulo: "Acompanhar de verdade: decisões num lugar só, tempo em cada status e o resumo pronto, sem IA", texto: "A tela Decisões, em Acompanhar, junta o que foi decidido em todas as tarefas, com quando e com quem, e leva ao registro de cada uma. A tarefa mostra há quanto tempo está no status de agora e quanto ficou em cada um; o Radar e os Relatórios mostram quanto as tarefas esperam por terceiros. E Relatórios ganhou \"Copiar resumo\" e \"Preparar o 1:1\": texto simples, montado só com os seus registros, sem passar pelo Copilot.", href: "/decisoes", rotulo: "Abrir Decisões",
    pontos: [
      "Decisões: uma aba nova em Acompanhar (G depois I). Tudo o que está no campo Decisões dos registros, por mês, com busca, categoria, quem estava e período. O nome da tarefa leva ao registro, e Copiar gera o texto para uma ata.",
      "Na tarefa: o botão do martelo, na barra da linha do tempo, mostra só os registros com decisão. Na categoria: o painel \"Decisões da categoria\".",
      "Tempo em cada status: no resumo da tarefa, \"Em andamento há 8 dias\" e uma barra com quanto ela ficou a fazer, em andamento, aguardando e bloqueada. Quando falta histórico, o app diz que a conta é estimada.",
      "Espera média: o Radar mostra, por categoria, quanto cada tarefa esperou por terceiros e ficou bloqueada (só com três tarefas de histórico completo). Relatórios mostra o mesmo para o período.",
      "Copiar resumo, em Relatórios: o período em texto simples (concluído, o que andou, o que travou, decisões, seus próximos passos), pronto para um e-mail de status.",
      "Preparar o 1:1: o mesmo material arrumado para a conversa (o que andou, o que travou, o que precisa de decisão, o que vem agora), com prévia antes de copiar.",
    ] },
  { versao: "3.22", icone: LifeBuoy, titulo: "O Nexo se ensina: ajuda em cada tela, mostrar onde e um exemplo para conhecer", texto: "A tecla ? agora abre a ajuda da tela em que você está: para que ela serve, como usar em poucos passos, os atalhos e botões que acendem cada lugar na própria tela. Quem está chegando ganha uma tela de boas-vindas e uma lista de primeiros passos. E dá para conhecer o app cheio com dados de exemplo, que ficam numa pasta separada e nunca se misturam com os seus.", href: "/configuracoes", rotulo: "Abrir a ajuda desta tela",
    acao: () => setTimeout(() => window.dispatchEvent(new Event("nexo:ajuda")), 200),
    pontos: [
      "Ajuda desta tela: aperte ? em qualquer tela (ou o menu Mais). Um painel ao lado explica a tela, sem travar o app: a mesma tecla fecha.",
      "Mostrar na tela: os botões da ajuda acendem o lugar de cada coisa, com uma explicação curta. Você continua usando o app por baixo.",
      "Dados de exemplo: em Configurações, \"Conhecer com um exemplo\" abre oito tarefas de mentira, com reuniões, prazos e rotina. Elas ficam numa pasta separada. Uma faixa avisa que é o exemplo, e \"Usar meus dados\" volta com um clique.",
      "Para quem está chegando: depois de escolher a pasta, o Nexo pergunta como você trabalha (o perfil), como você aparece nos passos e se quer começar com os seus dados ou com o exemplo.",
      "Primeiros passos: seis coisas na tela Hoje (criar uma tarefa, registrar uma conversa, concluir um passo, escolher o foco, planejar o dia, criar uma categoria), cada uma com \"Mostrar onde\". Só aparece para quem passou pelas boas-vindas.",
      "A lista de atalhos ficou dentro da ajuda e ganhou os que faltavam (Ctrl Z, F11, P). Com a ajuda aberta, os atalhos continuam valendo.",
    ] },
  { versao: "3.21", icone: Navigation, titulo: "Próxima ação e reuniões do dia", texto: "A tela Hoje agora começa com a Próxima ação: uma coisa a fazer, o motivo em uma linha e um botão. O Nexo olha a rotina, os prazos e o seu foco e escolhe por uma ordem fixa, que começa pela reunião que está acontecendo. E um bloco da rotina pode ser marcado como reunião, com participantes e a tarefa a que ela serve: a tela Hoje mostra as reuniões do dia com a pauta pronta e o botão de começar.", href: "/", rotulo: "Ver a tela Hoje",
    pontos: [
      "Próxima ação: no topo da tela Hoje. Um título, o porquê e um botão (abrir a tarefa, concluir o passo, entrar no modo reunião, planejar ou fechar o dia). Logo abaixo, as três seguintes.",
      "A ordem: reunião acontecendo, reunião em até 15 minutos, o bloco de agora na rotina, o que está com prazo estourado, o próximo passo do seu foco, escolher um foco, cobrar retorno e, com as horas cumpridas, fechar o dia.",
      "\"Agora não\" dispensa aquela sugestão por hoje. O Nexo nunca faz nada sozinho: toda mudança é um clique seu e tem Desfazer.",
      "Reunião na rotina: ao criar ou editar um bloco, ligue \"É uma reunião\" e ponha os participantes e a tarefa. No dia padrão, é a reunião que se repete toda semana.",
      "Reuniões de hoje: na coluna da direita da tela Hoje, com o horário, quem participa, a Pauta (com Copiar) e Começar, que abre o modo reunião já com os participantes.",
      "Quinze minutos antes de uma reunião o Nexo avisa. E a tarefa que tem reunião marcada nos próximos sete dias não é cobrada por estar parada.",
    ] },
  { versao: "3.20", icone: LayoutDashboard, titulo: "Perfis de uso: o app arrumado para o dia que você tem", texto: "O Nexo agora tem perfis de uso, como os espaços de trabalho de um editor de imagem. Cada perfil arruma o menu, as barras, a tela Hoje e a tela em que o app abre para um jeito de trabalhar: Completo, Foco, Reuniões, Gestão e Estudo. Suas tarefas são as mesmas em todos. Cada perfil lembra como você o deixou, dá para voltar ao original e para salvar os seus.", href: "/", rotulo: "Abrir os perfis",
    acao: () => abrirPersonalizar("perfis"),
    pontos: [
      "Trocar de perfil: o botão com o nome do perfil na barra superior, a tecla P (no menu, 1 a 9 escolhe) ou a paleta (Ctrl K e \"perfil foco\").",
      "Foco esconde o que distrai e recolhe a barra lateral. Reuniões põe rotina, pendências por pessoa e notas na frente. Gestão abre no Radar, com o quadro de tarefas. Estudo abre em Páginas.",
      "Cada perfil lembra como você o deixou. Mexeu no Foco, trocou e voltou: está como ficou. \"Redefinir este perfil\" volta ao original, com Desfazer.",
      "Seus perfis: arrume o app do seu jeito e use \"Salvar o arranjo de agora como perfil\". Dá para renomear, duplicar e excluir. Se você já tinha personalizado as barras, nada mudou: o seu arranjo virou o perfil \"Meu arranjo\".",
      "Em Personalizar, a aba Perfis mostra uma miniatura de cada um e a tela em que ele abre. \"Copiar código deste perfil\" leva um perfil para um colega: colar acrescenta à lista, sem trocar nada.",
      "O painel Personalizar passou a ter duas voltas separadas: \"Redefinir este perfil\" (menu, barras e tela Hoje) e \"Voltar a aparência ao padrão\" (cores, cantos e letra). O seu nome na saudação não é mais apagado por nenhuma delas.",
    ] },
  { versao: "3.19", icone: Merge, titulo: "Passos sem repetição e cobrança por pessoa", texto: "O mesmo passo não aparece mais duas vezes na mesma tarefa. Ao preencher um registro com a resposta do Copilot, ao organizar uma folha do bloco de notas e ao encerrar o modo reunião, o passo que já está em aberto na tarefa não é criado de novo: a tela avisa e deixa incluir mesmo assim. Os repetidos que já existem aparecem com um aviso e o botão Juntar, e nada se perde: a cópia fica guardada no registro e dá para separar. Em Pendências, por pessoa, cada grupo tem a mensagem de cobrança pronta para copiar.", href: "/pendencias", rotulo: "Abrir as Pendências",
    pontos: [
      "Aviso de repetidos: no painel Pendências da tarefa e na tela de Pendências aparece \"N passos repetidos\". \"Ver e juntar\" mostra os pares antes de mexer em qualquer coisa.",
      "Juntar não apaga: fica o passo do registro mais antigo (a idade continua certa), com o responsável e o prazo mais cedo dos dois. A cópia fica guardada no registro de onde veio, e a linha do tempo mostra \"juntado com...\" com o botão Separar. Tem Desfazer.",
      "Parecem o mesmo passo: um texto contido em outro (\"Enviar o relatório\" e \"Enviar o relatório ao Bruno\") nunca junta sozinho. Você escolhe Juntar ou \"São diferentes\", e a escolha fica lembrada.",
      "Daqui para a frente: a resposta do Copilot no registro, as propostas do bloco de notas e o modo reunião não criam de novo um passo que já está em aberto na tarefa. A tela diz quantos ficaram de fora e deixa criar mesmo assim.",
      "Cobrança por pessoa: em Pendências, agrupado por pessoa, cada grupo tem \"Copiar mensagem\" com tudo o que está com ela, e \"Copiar todas\" junta uma mensagem por pessoa. \"Marina\" e \"Marina Souza\" viram um grupo só quando o cadastro diz que são a mesma pessoa.",
    ] },
  { versao: "3.18", icone: SquarePen, titulo: "A tarefa nasce pronta: do modelo com checklist ou de um e-mail", texto: "O modelo de tarefa agora guarda também um checklist, e a tarefa criada por ele já nasce com a lista do que precisa para ficar pronta. E a nova tarefa pode partir de um e-mail colado: o assunto vira o título e o e-mail entra como o primeiro registro da linha do tempo, na data em que foi enviado.", href: "/configuracoes?aba=trabalho", rotulo: "Ver os modelos",
    pontos: [
      "Modelo com checklist: ao editar um modelo, o campo \"Checklist de sempre\" recebe um item por linha. Salvar uma tarefa como modelo leva o checklist dela.",
      "Na nova tarefa, o checklist do modelo aparece para você desmarcar o que não vale desta vez, como já era com os passos.",
      "Tarefa a partir de um e-mail: em Nova tarefa, ao lado do título, \"A partir de um e-mail\". Cole o e-mail com o cabeçalho do Outlook. O assunto vira o título, se ele estiver vazio.",
      "O e-mail vira o primeiro registro da tarefa, com a data e a hora em que foi enviado e as pessoas como participantes. Assim a linha do tempo começa por onde a demanda chegou.",
    ] },
  { versao: "3.17", icone: ListChecks, titulo: "Checklist na tarefa, e-mail colado, filtro por tag e importação", texto: "A tarefa ganhou um checklist próprio, com o progresso no cartão. No registro, o botão Colar e-mail lê o cabeçalho do Outlook e preenche título, data e participantes. Quem ainda não está no cadastro de pessoas entra com um clique, direto do campo de participantes. As listas de tarefas e de páginas filtram por tag. E um arquivo exportado pode voltar para o app, em Configurações, sem apagar nada do que já está aqui.", href: "/tarefas", rotulo: "Abrir as tarefas",
    pontos: [
      "Checklist da tarefa: na página da tarefa, abaixo de Pendências. Enter adiciona, e colar uma lista de várias linhas cria um item por linha. O cartão da tarefa mostra quantos já foram feitos.",
      "Colar e-mail: no registro, ao lado de \"Anotações brutas\". Copie o e-mail no Outlook com o cabeçalho (De, Enviada em, Para, Assunto). O assunto vira título, a data vira a data do registro, as pessoas viram participantes e o texto vai para as anotações.",
      "Participante sem cadastro: embaixo do campo aparece \"Sem cadastro\" com os nomes. Um clique põe a pessoa no cadastro, sem sair do registro. Vale também no modo reunião.",
      "Filtro por tag: o botão Tags nas listas de tarefas e de páginas. Escolha uma ou mais; a lista mostra só o que tem todas. Na aba Tags, \"Ver na lista\" abre a lista já filtrada.",
      "Importar um export: em Configurações, \"Importar um export...\" mostra o que entra e o que está diferente antes de gravar. Nada daqui é apagado, e antes de gravar o app guarda uma foto do estado de agora.",
    ] },
  { versao: "3.16", icone: Tags, titulo: "Criar sem sair de onde está, e um lugar para as tags", texto: "Onde se escolhe uma categoria agora dá para criar a que falta, digitando o nome ali mesmo (na tarefa, no link, na página, no modelo, na pessoa, no time e nas ações em lote). O mesmo vale para a tarefa nos seletores de tarefa. A setinha ao lado de Nova tarefa e a paleta criam categoria, página, folha, link, pessoa, time e modelo de qualquer tela. As tags ganharam uma tela (aba Tags, em Categorias) para ver todas, renomear, juntar as repetidas e tirar as que não servem mais, e todo campo de tag passou a sugerir as tags do app inteiro.", href: "/categorias?aba=tags", rotulo: "Abrir as tags",
    pontos: [
      "Categoria que ainda não existe: digite o nome onde você escolhe a categoria e clique em Criar. Vale na tarefa, no link, na página, no modelo, na pessoa, no time e nas ações em lote.",
      "Tarefa que ainda não existe: o mesmo nos seletores de tarefa (mover um registro, \"Depende de\", o link, a página, a folha, \"falar com\" e o bloco da rotina).",
      "A setinha ao lado de \"Nova tarefa\" cria categoria, página, folha, link, pessoa, time ou modelo por cima da tela em que você está. Na paleta (Ctrl K), é só digitar \"nova categoria\", \"novo link\"...",
      "Tags têm lugar: em Categorias, a aba Tags mostra todas, com o que usa cada uma. Dá para renomear, juntar duas e tirar de tudo, sempre com Desfazer.",
      "Tags escritas de dois jeitos (\"pipeline\" e \"pipelines\") aparecem como parecidas, com Juntar a um clique.",
      "Na lista de tarefas, a barra de seleção ganhou Tags, e o botão direito de uma tarefa ganhou Categoria.",
    ] },
  { versao: "3.15", icone: FileSearch, titulo: "Ver os arquivos por dentro do app", texto: "Clicar num arquivo anexado abre o conteúdo por cima da tela, sem baixar e sem sair de onde você está: PDF, planilha do Excel (com as abas), CSV, documento do Word e apresentação do PowerPoint (o texto), Markdown, arquivos de texto e de código, a lista de um ZIP, áudio e vídeo. Imagens já abriam assim. Esc fecha e você volta para o mesmo lugar.", href: "/links", rotulo: "Abrir Links e docs",
    pontos: [
      "Clique num arquivo (no texto, em Links e documentos da tarefa, na tela de Links): ele abre por cima do app. Esc fecha e você volta para onde estava.",
      "Planilha do Excel e CSV: grade com as abas, filtro das linhas, a célula inteira ao clicar e Copiar para colar no Excel. Datas e números saem como se lê em português.",
      "PDF: o leitor do próprio navegador, embutido, com zoom, busca e impressão.",
      "Word e PowerPoint: o texto do documento e de cada slide, para ler e copiar. A formatação e as imagens ficam para quando você baixar.",
      "Markdown formatado, texto, log e código com número de linha e cores, a lista do que tem num ZIP, áudio e vídeo no player do app.",
      "Formatos antigos (.xls, .doc, .ppt) continuam baixando: salve como .xlsx, .docx ou .pptx para ver aqui.",
    ] },
  { versao: "3.14", icone: Ticket, titulo: "Links que servem a várias tarefas, com status", texto: "Um link ou documento pode servir a várias tarefas ao mesmo tempo. Cada um pode ter um status (para ler, lido, chamado aberto, em andamento, aguardando retorno, concluído), com ícone próprio e filtro na tela de Links. Um chamado pode ser marcado como trava da tarefa: aparece no cabeçalho dela e, quando fecha, o app avisa que destravou. Páginas e folhas do bloco de notas também se ligam a tarefas.", href: "/links", rotulo: "Abrir Links e docs",
    pontos: [
      "O mesmo link serve a várias tarefas: em \"Adicionar\", na tarefa, escolha algo que já está no banco, ou marque as tarefas ao editar o link.",
      "Status em cada link: para ler, lido, aberto, em andamento, aguardando retorno, concluído ou cancelado. Clique no ícone para mudar; a tela de Links filtra por status.",
      "\"Está travando esta tarefa\": o chamado aparece no cabeçalho da tarefa e vira um impedimento na linha do tempo. Quando você marca como concluído, o app avisa que ela destravou.",
      "Chamado em aberto há 5 dias sem mudar de status entra em \"Precisa de você\".",
      "Páginas e folhas do bloco de notas também se ligam a tarefas e aparecem em Links e documentos de cada uma. Dá para criar uma já ligada, pelo mesmo \"Adicionar\".",
    ] },
  { versao: "3.14", icone: SquarePen, titulo: "Editor mais completo", texto: "No editor de páginas, folhas e registros, o @ agora também cita links do banco, folhas do bloco de notas e categorias. Ctrl + clique num link abre o destino. Arquivos (PDF, planilha) podem ser arrastados ou colados no texto. Na barra, desfazer, refazer e anexar; no menu /, data de hoje e hora de agora. A folha conta as palavras e pode virar página. Clicar numa imagem do texto amplia por cima do app, sem trocar de tela.", href: "/notas", rotulo: "Abrir as Notas",
    pontos: [
      "@ também cita links e documentos do banco (entra o endereço de verdade), folhas do bloco de notas e categorias.",
      "Ctrl + clique num link do texto abre o destino. O balão do link ganhou o botão Abrir.",
      "Arraste ou cole um PDF, uma planilha ou outro arquivo no texto: ele é guardado e entra como link.",
      "Na barra: desfazer, refazer e anexar arquivo (aparecem quando há largura). No menu /: data de hoje, hora de agora e citar.",
      "A folha mostra quantas palavras tem e ganhou \"Virar página\": o texto vira página de conhecimento e a folha fica arquivada.",
      "Clicar numa imagem do texto amplia por cima do app, sem sair da tela: setas passam para a próxima, + e - dão zoom e Esc volta para onde você estava.",
    ] },
  { versao: "3.13", icone: Paintbrush, titulo: "O Nexo com a sua cara", texto: "Temas prontos que trocam tudo com um clique, cor de destaque livre (qualquer matiz), tons neutros frios, cinza, quentes ou puxados para a sua cor, escuro profundo e fundo em grade. A tela Hoje pode ter o seu nome na saudação, só os blocos que você usa e na ordem que preferir. E um código leva a personalização inteira para outro computador.", href: "/", rotulo: "Abrir o Personalizar", acao: () => abrirPersonalizar("aparencia"),
    pontos: [
      "Temas prontos: Oceano, Floresta, Pôr do sol, Papel, Ameixa, Meia-noite e outros. Um clique troca cor, tons, cantos, letra, barra lateral e fundo.",
      "Sua cor: a última bolinha da cor de destaque abre o matiz e a intensidade. Qualquer cor serve, o texto continua legível.",
      "Tons neutros (frios, cinza, quentes ou da sua cor), escuro profundo para ambiente escuro e um fundo novo, em grade.",
      "Tela Hoje sob medida: seu nome na saudação, o que aparece e em que ordem. Abra pelo botão ao lado de Planejar o dia.",
      "Levar para outro computador: copie o código em Personalizar e cole no outro navegador.",
    ] },
  { versao: "3.12", icone: Eye, titulo: "Hoje mais fácil de bater o olho", texto: "Em \"Precisa de você\", os motivos de cada tarefa viraram selos numa linha (passe o mouse para ver a explicação) e embaixo fica só o que dá para resolver ali: o passo com o botão Concluir. O nome de cada tela ficou maior, a barra superior perdeu as molduras, a busca fica num lugar só, a lista de tarefas mostra o título inteiro, o quadro cabe na tela e \"O que há de novo\" separa esta versão do histórico.", href: "/", rotulo: "Abrir a tela Hoje",
    pontos: [
      "Em \"Precisa de você\", os motivos de cada tarefa viraram selos numa linha. Passe o mouse num selo para ver a explicação.",
      "Embaixo dos selos fica só o que dá para resolver ali: o passo, com o botão Concluir.",
      "O nome de cada tela ficou maior. A barra superior perdeu as molduras, e a busca aparece num lugar só: na barra lateral ou, com ela recolhida, na barra superior.",
      "Em Tarefas, Grade, Lista e Quadro subiram para o cabeçalho, a lista mostra o título inteiro e o quadro cabe na tela.",
      "Na tarefa, \"Depende de\" vazio é uma linha só. No Radar, o gráfico de movimento ganhou linha de base.",
      "Esta janela também mudou: o que é desta versão vem primeiro e o resto virou um histórico que abre ao clicar.",
    ] },
  { versao: "3.11", icone: PencilLine, titulo: "Formulários com o essencial primeiro", texto: "No registro, o Copilot fica no topo da coluna da direita e resumo, decisões, passos e impedimentos aparecem quando têm conteúdo (ou em \"Preencher à mão\"). Em Nova tarefa, status, lembrete de voltar, tags e descrição estão em \"Mais opções\", que lembra se você prefere aberto. A prioridade mostra as faixas baixa, média e alta.", href: "/tarefas", rotulo: "Ir para Tarefas" },
  { versao: "3.10", icone: Palette, titulo: "Cores com significado e datas de um jeito só", texto: "Vermelho é só o que está errado, âmbar é o que pede atenção e verde é o que deu certo. A prioridade virou uma escala neutra, com o número escrito. As datas aparecem sempre do mesmo jeito: 20/11 e, quando ajuda, \"em 2 dias\" ou \"3 dias de atraso\".", href: "/tarefas", rotulo: "Ir para Tarefas" },
  { versao: "3.9", icone: Telescope, titulo: "Menu mais curto: Acompanhar", texto: "Radar, Diário, Revisão semanal, Relatórios e Conquistas viraram um item só no menu, \"Acompanhar\", e trocam por abas no topo. Os atalhos G F, G D, G S, G R e G Q continuam. Prefere separadas? Personalizar > Lateral. Tema, tela cheia e atalhos estão no botão \"...\" da barra superior.", href: "/radar", rotulo: "Abrir Acompanhar" },
  { versao: "3.8", icone: MoonStar, titulo: "Fechar o dia e daily pronta", texto: "Ao encerrar o dia (ou Shift D): o que saiu, o que fica para amanhã, os impedimentos e a daily pronta para copiar. De manhã, \"Copiar daily\" na tela Hoje.", href: "/", rotulo: "Ir para Hoje" },
  { versao: "3.8", icone: Undo2, titulo: "Desfazer em todo lugar", texto: "Mudou o status, moveu, excluiu? O aviso traz \"Desfazer\", e Ctrl Z faz o mesmo fora dos campos de texto.", href: "/tarefas", rotulo: "Ir para Tarefas" },
  { versao: "3.8", icone: ListChecks, titulo: "Várias tarefas de uma vez", texto: "Selecione com Ctrl + clique ou X e mude status, prioridade, categoria, prazo ou foco de todas juntas. Visões salvas guardam seus filtros, e J/K andam pela lista.", href: "/tarefas", rotulo: "Ir para Tarefas" },
  { versao: "3.8", icone: FileAudio, titulo: "Transcrição do Teams na reunião", texto: "Cole a transcrição no modo reunião: o Copilot organiza e decisões, passos e impedimentos já entram na captura. O texto original fica anexado.", href: "/tarefas", rotulo: "Abrir uma tarefa" },
  { versao: "3.8", icone: Link2, titulo: "Dependências, repetição e falar com", texto: "Ligue uma tarefa a outra e saiba quando ela destravou. Modelos que se repetem lembram de criar a tarefa. E anote o que levar para a próxima conversa com cada pessoa.", href: "/pessoas", rotulo: "Abrir Pessoas" },
  { versao: "3.8", icone: Printer, titulo: "Imprimir, comparar e avisar", texto: "Tarefa e categoria em PDF para o gestor, comparação entre versões de uma página, busca dentro das transcrições e avisos do Windows (ligue em Configurações).", href: "/configuracoes?aba=trabalho", rotulo: "Abrir Configurações" },
  { versao: "3.7", icone: PanelTop, titulo: "Página da tarefa mais enxuta", texto: "A linha do tempo começa logo abaixo das propriedades. Panorama e Preparar próxima reunião estão no botão Copilot do cabeçalho. Categoria e tags agora mudam ali mesmo, e cada registro tem o botão \"...\" com todas as ações, também pelo teclado.", href: "/tarefas", rotulo: "Ir para Tarefas" },
  { versao: "3.6", icone: Sparkles, titulo: "Hoje mais direto e letras maiores", texto: "A tela Hoje abre com o que precisa de você, uma linha por tarefa com os motivos dentro, e o sino conta tarefas, não avisos. As letras miúdas cresceram, os prazos ficaram mais legíveis e cada coisa passou a ter um nome só: categoria, passo, lembrete de voltar.", href: "/", rotulo: "Abrir a tela Hoje" },
  { versao: "3.5", icone: CalendarClock, titulo: "Rotina: o dia em blocos e a hora de sair", texto: "Reserve horários para tarefas, chamados e pausas, e o app avisa o que é para fazer agora. Registre a entrada e ele diz a que horas você sai, com banco de horas da semana e do mês.", href: "/rotina", rotulo: "Abrir a Rotina" },
  { versao: "3.4", icone: Waypoints, titulo: "Mapa e histórico", texto: "O mapa mostra quais páginas se citam e quais ficaram soltas. E cada página guarda como estava antes de cada edição, para você poder voltar.", href: "/paginas", rotulo: "Ver o mapa" },
  { versao: "3.3", icone: Clapperboard, titulo: "Páginas de vídeo", texto: "A gravação com player próprio, a transcrição acompanhando o que é dito, capítulos e anotações com o instante. Clique numa fala e o vídeo vai até ela.", href: "/paginas", rotulo: "Criar uma página de vídeo" },
  { versao: "3.2", icone: Component, titulo: "Componentes no texto", texto: "Destaques coloridos, blocos que abrem e fecham, código com cores e botão copiar, índice automático, arquivos anexados e cartões vivos de tarefa.", href: "/paginas", rotulo: "Digite / numa página" },
  { versao: "3.1", icone: BookText, titulo: "Documentação de verdade", texto: "Páginas dentro de páginas, numa árvore que você arrasta. Abas, modo leitura com sumário, modelos (processo, guia, runbook) e [[ para ligar uma página à outra.", href: "/paginas", rotulo: "Abrir Páginas" },
  { versao: "3.0", icone: ShieldCheck, titulo: "Restaurar backup e saúde dos dados", texto: "Volte os dados a qualquer backup pelo app, com prévia do que muda e volta garantida. E um botão que confere se está tudo inteiro na pasta.", href: "/configuracoes", rotulo: "Abrir Configurações" },
  { versao: "2.14", icone: Radar, titulo: "Radar", texto: "A saúde de cada categoria (em risco, parado, pede atenção, em dia), os prazos das próximas semanas e um status em texto para o gestor.", href: "/radar", rotulo: "Abrir o radar" },
  { versao: "2.13", icone: MessageCircleQuestion, titulo: "Perguntar ao Nexo", texto: "Escreva uma pergunta: o app acha os trechos do seu histórico que têm a ver e monta o prompt para o Copilot responder citando as fontes.", href: "/perguntar", rotulo: "Perguntar" },
  { versao: "2.12", icone: Presentation, titulo: "Modo reunião", texto: "Pauta montada sozinha, anotações, decisões e próximos passos numa tela, e a ata pronta para copiar. Fica no cabeçalho de cada tarefa.", href: "/tarefas", rotulo: "Ir para Tarefas" },
];

export function Novidades() {
  const { dados } = useNexo();
  const [aberto, setAberto] = useState(false);
  const [vistas, setVistas] = usePref<string>("novidadesVistas", "");
  // do histórico, um item aberto por vez
  const [lendo, setLendo] = useState<string | null>(null);
  // o histórico cresce a cada versão: as mais antigas ficam atrás de "mostrar"
  const [tudo, setTudo] = useState(false);

  useEffect(() => {
    const abrir = () => setAberto(true);
    window.addEventListener(EVENTO, abrir);
    return () => window.removeEventListener(EVENTO, abrir);
  }, []);

  // Primeira abertura depois de atualizar: um aviso só, que não interrompe. Quem está começando agora
  // (pasta sem tarefas) não tem "novidade" para ver: marca como visto em silêncio.
  const temDados = dados ? dados.tarefas.length > 0 : null;
  const avisado = useRef(false);
  useEffect(() => {
    if (temDados === null || vistas === VERSAO_NOVIDADES || avisado.current) return;
    avisado.current = true;
    // o aviso é agendado antes de marcar como visto e não é cancelado quando a preferência muda
    if (temDados)
      setTimeout(() => {
        sonner(`O Nexo chegou à versão ${VERSAO_NOVIDADES}`, {
          description: "Mover um passo para outra tarefa, etapa do checklist que vira passo e bloco cumprido da Rotina que vira registro.",
          duration: 15000,
          action: { label: "Ver novidades", onClick: abrirNovidades },
        });
      }, 1500);
    setVistas(VERSAO_NOVIDADES);
  }, [temDados, vistas, setVistas]);

  const atuais = NOVIDADES.filter((n) => n.versao === VERSAO_NOVIDADES);
  const anteriores = porVersao(NOVIDADES.filter((n) => n.versao !== VERSAO_NOVIDADES));
  const mostradas = tudo ? anteriores : anteriores.slice(0, RECENTES);
  const guardadas = anteriores.length - mostradas.length;
  const ir = () => setAberto(false);

  return (
    <Modal
      titulo={`O que há de novo no Nexo ${VERSAO_NOVIDADES}`}
      descricao="Seus dados continuam como estavam: nada do que já estava guardado mudou."
      aberto={aberto}
      fechar={() => setAberto(false)}
      className="max-w-[680px]"
      rodape={<Button onClick={() => setAberto(false)}>Fechar</Button>}
    >
      <div data-slot="novidades" className="flex flex-col gap-6">
        <section aria-labelledby="novidades-atuais">
          <h3 id="novidades-atuais" className={ROTULO}>Nesta versão</h3>
          <div className="mt-2 flex flex-col gap-3">
            {atuais.map((n) => (
              <article key={n.titulo} data-slot="novidade-atual" className="rounded-xl border border-primary/25 bg-primary/6 p-4">
                <div className="flex items-center gap-3">
                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-solido text-primary-foreground"><n.icone className="size-[18px]" /></span>
                  <p className="min-w-0 text-[15px] leading-snug titulo">{n.titulo}</p>
                </div>
                {n.pontos?.length ? (
                  <ul className="mt-3 flex flex-col gap-2">
                    {n.pontos.map((p) => (
                      <li key={p} className="flex gap-2.5 text-[13px] leading-snug">
                        <Check aria-hidden className="mt-0.5 size-3.5 shrink-0 text-primary" strokeWidth={2.5} />
                        <span className="min-w-0">{p}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-[13px] leading-relaxed">{n.texto}</p>
                )}
                {n.acao ? (
                  <Button variant="outline" size="sm" className="mt-3.5" data-acao="novidade-acao" onClick={() => { ir(); n.acao?.(); }}>{n.rotulo} <ArrowRight /></Button>
                ) : (
                  <Button asChild variant="outline" size="sm" className="mt-3.5">
                    <Link href={n.href} onClick={ir}>{n.rotulo} <ArrowRight /></Link>
                  </Button>
                )}
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="novidades-anteriores">
          <div className="flex items-baseline justify-between gap-3">
            <h3 id="novidades-anteriores" className={ROTULO}>Das versões anteriores</h3>
            <span className="text-xs text-muted-foreground">Clique num item para ler</span>
          </div>
          <ol className="mt-2">
            {mostradas.map((g) => (
              <li key={g.versao} data-slot="versao-anterior" className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-2">
                <span className="pt-2.5 text-right text-xs font-semibold text-muted-foreground tabular-nums">{g.versao}</span>
                <ul className="relative border-l py-0.5 pl-2 before:absolute before:top-[15px] before:-left-[3.5px] before:size-1.5 before:rounded-full before:bg-muted-foreground/60">
                  {g.itens.map((n) => (
                    <li key={n.titulo}>
                      <Collapsible open={lendo === n.titulo} onOpenChange={(a) => setLendo(a ? n.titulo : null)}>
                        <CollapsibleTrigger asChild>
                          <button
                            type="button"
                            data-slot="novidade-anterior"
                            className="group/nov flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] font-medium transition-colors outline-none sem-selecao hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/35 data-[state=open]:text-primary"
                          >
                            <n.icone className="size-4 shrink-0 text-muted-foreground transition-colors group-data-[state=open]/nov:text-primary" />
                            <span className="min-w-0 flex-1">{n.titulo}</span>
                            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]/nov:rotate-180" />
                          </button>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <div className="pt-0.5 pr-2 pb-2.5 pl-[34px]">
                            <p className="text-[13px] leading-relaxed text-muted-foreground">{n.texto}</p>
                            {n.acao ? (
                              <Button variant="link" size="sm" className="mt-1 h-auto p-0 text-xs" onClick={() => { ir(); n.acao?.(); }}>{n.rotulo}</Button>
                            ) : (
                              <Button asChild variant="link" size="sm" className="mt-1 h-auto p-0 text-xs">
                                <Link href={n.href} onClick={ir}>{n.rotulo}</Link>
                              </Button>
                            )}
                          </div>
                        </CollapsibleContent>
                      </Collapsible>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          {guardadas > 0 && (
            <Button variant="ghost" size="sm" data-slot="novidades-antigas" className="mt-1 ml-[2.75rem] text-muted-foreground" onClick={() => setTudo(true)}>
              <History /> Mostrar as {guardadas} versões mais antigas
            </Button>
          )}
        </section>

        <p className="flex items-start gap-2 border-t pt-3 text-xs leading-relaxed text-muted-foreground">
          <Sparkles className="mt-0.5 size-3.5 shrink-0" />
          Antes disso, desde a 2.8: o editor de texto completo, as conquistas, o Diário, &quot;esperando quem&quot; com mensagem de cobrança, modelos de tarefa e a sessão de foco. A lista de atalhos abre com a tecla ?.
        </p>
      </div>
    </Modal>
  );
}

/** Quantas versões anteriores aparecem de cara no histórico. */
const RECENTES = 5;

const ROTULO = "text-[11px] font-semibold tracking-wide text-muted-foreground uppercase";

/** Agrupa mantendo a ordem da lista (da versão mais nova para a mais antiga). */
function porVersao(itens: Novidade[]) {
  const grupos: { versao: string; itens: Novidade[] }[] = [];
  for (const n of itens) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo?.versao === n.versao) ultimo.itens.push(n);
    else grupos.push({ versao: n.versao, itens: [n] });
  }
  return grupos;
}
