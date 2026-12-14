"use client";

import { type KeyboardEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Bookmark, CalendarCheck2, CalendarRange, Compass, CornerDownLeft, Crosshair, Eraser, GitFork, type LucideIcon, Maximize, MessageSquarePlus, MessagesSquare, Monitor, Moon, MoonStar, PanelLeft, PenLine, Plus, Search, SearchX, SlidersHorizontal, Sun, Sunrise, Tags,
} from "lucide-react";
import { pedirMomentoDoDia } from "@/components/assistente/plano";
import { pedirAssistente } from "@/components/assistentes/evento";
import { COISAS_PARA_CRIAR, pedirCriar } from "@/components/Criar";
import { useNexo } from "@/components/Provider";
import { type Tema, useTema } from "@/components/Raiz";
import { AvatarPessoa, IconeStatus, PontoCor, PrioBadge } from "@/components/comum";
import { filtroSemAcento } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/diversos";
import { aberta } from "@/lib/lembretes";
import { montarDiretorio } from "@/lib/pessoas";
import { lerPref } from "@/lib/preferencias";
import { normalizarVisoes } from "@/components/tarefas/filtros";
import { type Categoria, hojeISO, type Tarefa } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { listaDePerfis, normalizarPerfis } from "@/lib/perfis";
import { iconeDoPerfil, trocarDePerfil } from "./Perfis";
import { TODOS_NAV } from "./navegacao";
import { type Direcao, vizinho } from "./paleta/navegacao";
import { cartao, MarcaAtual, Miniatura, Opcao, TituloSecao } from "./paleta/pecas";

// Paleta de comandos (Ctrl+K): ir para qualquer tela, tarefa, categoria ou pessoa e disparar ações sem tirar a mão do teclado.
// Sem texto, é um painel (ações em cartões, tema, telas e as tarefas do momento); com texto, vira resultado de busca.
// A seleção é controlada aqui (não pelo cmdk) porque grade pede setas nos quatro sentidos.

interface Comando {
  id: string;
  nome: string;
  palavras: string;
  icone: LucideIcon;
  tecla?: string[];
  /** Cor do quadradinho do ícone (só tokens). */
  tom?: string;
}

const ACOES: Comando[] = [
  { id: "acao:nova", nome: "Nova tarefa", palavras: "criar adicionar nova tarefa", icone: Plus, tecla: ["N"] },
  { id: "acao:anotar", nome: "Anotar rápido", palavras: "anotar rapido nota folha capturar escrever bloco de notas", icone: PenLine, tecla: ["A"] },
  { id: "acao:dia", nome: "Planejar o dia", palavras: "ritual foco planejar dia manhã", icone: Sunrise, tecla: ["D"] },
  { id: "acao:fechar-dia", nome: "Fechar o dia", palavras: "ritual fechar encerrar dia daily fim do dia amanha", icone: MoonStar, tecla: ["Shift", "D"] },
  { id: "acao:falar", nome: "Falar com alguém", palavras: "falar com conversar lembrar assunto pessoa pauta proxima conversa", icone: MessagesSquare },
  { id: "acao:cheia", nome: "Tela cheia", palavras: "entrar sair tela cheia fullscreen maximizar", icone: Maximize, tecla: ["F11"] },
  { id: "acao:lateral", nome: "Barra lateral", palavras: "recolher abrir barra lateral menu", icone: PanelLeft, tecla: ["Ctrl", "B"] },
  { id: "acao:personalizar", nome: "Personalizar", palavras: "personalizar aparencia cor de destaque cores cantos letra fonte barra lateral superior animacao movimento", icone: SlidersHorizontal },
];

// Só aparecem quando se busca (em repouso a paleta mostra o que se usa todo dia): criar qualquer coisa de qualquer tela.
const ACOES_DA_BUSCA: Comando[] = [
  ...COISAS_PARA_CRIAR.map((c) => ({ id: `criar:${c.tipo}`, nome: c.nome, palavras: c.palavras, icone: c.icone })),
  { id: "acao:tags", nome: "Gerenciar tags", palavras: "tags etiquetas renomear juntar tirar gerenciar organizar tag", icone: Tags },
  // os assistentes do Copilot (3.35), o começar o dia (3.36) e os outros dois momentos do dia (3.37)
  { id: "copilot:dia", nome: "Começar o dia com o Copilot", palavras: "comecar dia copilot assistente planejar hoje atualizar tarefas desatualizadas o que mudou plano ia", icone: Compass },
  { id: "copilot:aconteceu", nome: "Aconteceu uma coisa: atualizar e replanejar", palavras: "aconteceu uma coisa novidade mudou imprevisto atualizar replanejar refazer plano resto do dia copilot assistente ia", icone: MessageSquarePlus },
  { id: "copilot:fechar", nome: "Fechar o dia com o Copilot", palavras: "fechar encerrar dia copilot assistente daily amanha fim do dia o que fica ia", icone: MoonStar },
  { id: "copilot:semana", nome: "Planejar a semana com o Copilot", palavras: "planejar semana copilot foco dias plano ia organizar", icone: CalendarRange },
  { id: "copilot:revisao", nome: "Revisar a semana com o Copilot", palavras: "revisar revisao semana copilot o que andou emperrou mudar retrospectiva habito ia", icone: CalendarCheck2 },
  { id: "copilot:limpar", nome: "Limpar pendências com o Copilot", palavras: "limpar pendencias passos repetidos faxina copilot ia juntar reescrever descartar", icone: Eraser },
];

// Só na página de uma tarefa aberta: os assistentes que falam dela.
const ACOES_DA_TAREFA: Comando[] = [
  { id: "copilot:destravar", nome: "Destravar esta tarefa", palavras: "destravar nao sei como seguir travado travei copilot ia caminho etapas ajuda", icone: Compass },
  { id: "copilot:quebrar", nome: "Quebrar esta tarefa em menores", palavras: "quebrar dividir tarefa grande menores subtarefas copilot ia", icone: GitFork },
];

const TEMAS: { tema: Tema; nome: string; icone: LucideIcon; palavras: string }[] = [
  { tema: "sistema", nome: "Sistema", icone: Monitor, palavras: "tema do sistema aparência automático" },
  { tema: "claro", nome: "Claro", icone: Sun, palavras: "tema claro aparência light" },
  { tema: "escuro", nome: "Escuro", icone: Moon, palavras: "tema escuro aparência dark noturno" },
];

const LIMITE_INICIAL = 6;
const LIMITE_BUSCA = 8;
const limpar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function Paleta({
  aberta: abertaPaleta, fechar, acoes,
}: {
  aberta: boolean;
  fechar: () => void;
  acoes: { novaTarefa: () => void; planejarDia: () => void; fecharDia: () => void; falarCom: () => void; alternarLateral: () => void; telaCheia: () => void; anotar: () => void; personalizar: () => void };
}) {
  const { dados } = useNexo();
  const { tema, definirTema } = useTema();
  const router = useRouter();
  const caminho = usePathname();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const listaRef = useRef<HTMLDivElement>(null);
  const colunaAlvo = useRef<number | null>(null);
  const base = useId().replace(/:/g, "");

  useEffect(() => {
    if (abertaPaleta) {
      setQ("");
      setSel(null);
      colunaAlvo.current = null;
    }
  }, [abertaPaleta]);

  const cats = useMemo(() => dados?.categorias.items ?? [], [dados?.categorias.items]);
  const catDe = (t: Tarefa) => cats.find((c) => c.id === t.categoriaId);
  const diretorio = useMemo(() => (dados ? montarDiretorio(dados) : []), [dados]);
  const times = useMemo(() => (dados?.times?.items ?? []).filter((t) => !t.arquivado), [dados?.times?.items]);

  const termo = q.trim();
  const buscando = termo.length > 0;
  const hoje = hojeISO();

  // ---------- o que aparece ----------
  const tarefas = useMemo(() => {
    const todas = dados?.tarefas ?? [];
    const prio = (a: Tarefa, b: Tarefa) => Number(aberta(b)) - Number(aberta(a)) || b.prioridade - a.prioridade;
    if (!buscando) {
      const focos = todas.filter((t) => aberta(t) && t.focoEm === hoje).sort(prio);
      const resto = todas.filter((t) => aberta(t) && t.focoEm !== hoje).sort(prio);
      return [...focos, ...resto].slice(0, LIMITE_INICIAL);
    }
    const alvo = limpar(termo);
    return todas
      .filter((t) => filtroSemAcento(`${t.titulo} ${t.id}`, termo, [cats.find((c) => c.id === t.categoriaId)?.nome ?? "", ...t.tags]))
      // título que contém o termo inteiro vem antes de quem só casa por categoria ou etiqueta
      .map((t) => ({ t, peso: limpar(t.titulo).includes(alvo) ? 2 : 1 }))
      .sort((a, b) => b.peso - a.peso || prio(a.t, b.t))
      .map((x) => x.t);
  }, [dados?.tarefas, buscando, termo, hoje, cats]);
  const tarefasVisiveis = buscando ? tarefas.slice(0, LIMITE_BUSCA) : tarefas;

  // a tarefa aberta na tela, se houver: os assistentes que falam de uma tarefa só aparecem nela
  const idNaRota = /^\/tarefas\/([^/]+)/.exec(caminho ?? "")?.[1];
  const tarefaDaTela = idNaRota ? (dados?.tarefas ?? []).find((t) => t.id === decodeURIComponent(idNaRota) && aberta(t)) : undefined;

  const telas = TODOS_NAV.map((n) => ({ id: `tela:${n.href}`, nav: n }));
  const casa = (texto: string) => filtroSemAcento(texto, termo) > 0;
  // Perfis de uso (3.20): "perfil foco", "modo reunião"... trocam o arranjo sem abrir menu nenhum.
  const perfisVis: Comando[] = buscando
    ? listaDePerfis(normalizarPerfis(lerPref<unknown>("perfis", null)))
        .map((p) => ({ id: `perfil:${p.id}`, nome: `Perfil: ${p.nome}`, palavras: `perfil de uso modo arranjo espaco de trabalho trocar ${p.descricao}`, icone: iconeDoPerfil(p) }))
        .filter((a) => casa(`${a.nome} ${a.palavras}`))
    : [];
  const acoesVis = buscando ? [...[...ACOES, ...ACOES_DA_BUSCA, ...(tarefaDaTela ? ACOES_DA_TAREFA : [])].filter((a) => casa(`${a.nome} ${a.palavras}`)), ...perfisVis] : ACOES;
  const temasVis = buscando ? TEMAS.filter((t) => casa(t.palavras)) : TEMAS;
  const telasVis = buscando ? telas.filter((t) => casa(`ir para ${t.nav.nome}`)) : telas;
  const catsVis = buscando ? cats.filter((c) => casa(`categoria ${c.nome}`)) : [];
  const visoesVis = buscando ? normalizarVisoes(lerPref("visoesTarefas", [])).filter((v) => casa(`visao filtro tarefas ${v.nome}`)).slice(0, 8) : [];
  const paginasVis = buscando ? (dados?.paginas?.items ?? []).filter((p) => !p.arquivadaEm && casa(`pagina ${p.titulo}`)).slice(0, 8) : [];
  // prompts da biblioteca (3.30): "prompt ata" abre o prompt pronto para usar
  const promptsVis = buscando ? (dados?.prompts?.items ?? []).filter((p) => casa(`prompt ${p.titulo} ${p.quando} ${p.tags.join(" ")}`)).slice(0, 8) : [];
  const pessoasVis = buscando
    ? diretorio
        .filter((e) => !e.pessoa?.arquivada)
        .filter((e) => {
          const p = e.pessoa;
          return casa(`pessoa ${e.nome} ${p ? `${p.apelidos.join(" ")} ${p.cargo} ${p.area} ${p.ajudaCom}` : ""}`);
        })
        .sort((a, b) => Number(b.cadastrada) - Number(a.cadastrada))
        .slice(0, 12)
    : [];
  const timesVis = buscando ? times.filter((t) => casa(`time ${t.nome} ${t.descricao}`)).slice(0, 8) : [];

  // ---------- ordem de leitura (a mesma do DOM) e o que cada item faz ----------
  const ir = (href: string) => {
    fechar();
    router.push(href);
  };
  const fazer = (fn: () => void) => {
    fechar();
    // espera a janela fechar para o foco não brigar com a próxima janela
    setTimeout(fn, 120);
  };
  const execAcao: Record<string, () => void> = {
    "acao:nova": () => fazer(acoes.novaTarefa),
    "acao:dia": () => fazer(acoes.planejarDia),
    "acao:fechar-dia": () => fazer(acoes.fecharDia),
    "acao:falar": () => fazer(acoes.falarCom),
    "acao:cheia": () => fazer(acoes.telaCheia),
    "acao:lateral": () => fazer(acoes.alternarLateral),
    "acao:anotar": () => fazer(acoes.anotar),
    "acao:personalizar": () => fazer(acoes.personalizar),
    "acao:tags": () => ir("/categorias?aba=tags"),
    "copilot:dia": () => ir("/assistente"),
    // o pedido espera a tela abrir (ou é ouvido na hora, se ela já está aberta)
    "copilot:aconteceu": () => { pedirMomentoDoDia({ momento: "durante" }); ir("/assistente"); },
    "copilot:fechar": () => { pedirMomentoDoDia({ momento: "fim" }); ir("/assistente"); },
    "copilot:semana": () => fazer(() => pedirAssistente({ tipo: "semana" })),
    "copilot:revisao": () => fazer(() => pedirAssistente({ tipo: "revisao" })),
    "copilot:limpar": () => fazer(() => pedirAssistente({ tipo: "limpar" })),
    "copilot:destravar": () => fazer(() => tarefaDaTela && pedirAssistente({ tipo: "destravar", tarefaId: tarefaDaTela.id })),
    "copilot:quebrar": () => fazer(() => tarefaDaTela && pedirAssistente({ tipo: "quebrar", tarefaId: tarefaDaTela.id })),
    ...Object.fromEntries(perfisVis.map((p) => [p.id, () => fazer(() => void trocarDePerfil(p.id.slice("perfil:".length)))])),
    ...Object.fromEntries(COISAS_PARA_CRIAR.map((c) => [`criar:${c.tipo}`, () => fazer(() => pedirCriar(c.tipo))])),
  };

  const ordem: string[] = [];
  const executores = new Map<string, () => void>();
  const pos = (id: string, fn: () => void) => {
    ordem.push(id);
    executores.set(id, fn);
  };
  const regTarefas = () => tarefasVisiveis.forEach((t) => pos(`tarefa:${t.id}`, () => ir(`/tarefas/${t.id}`)));
  const regAcoes = () => acoesVis.forEach((a) => pos(a.id, execAcao[a.id]));
  const regTemas = () => temasVis.forEach((t) => pos(`tema:${t.tema}`, () => definirTema(t.tema)));
  const regTelas = () => telasVis.forEach((t) => pos(t.id, () => ir(t.nav.href)));
  if (!buscando) {
    regAcoes();
    regTemas();
    regTelas();
    regTarefas();
  } else {
    regTarefas();
    regAcoes();
    regTemas();
    regTelas();
    // na ordem dos blocos na tela (Visões, Páginas, Prompts, Categorias, Pessoas)
    visoesVis.forEach((v) => pos(`visao:${v.id}`, () => ir(`/tarefas?v=${encodeURIComponent(v.id)}`)));
    paginasVis.forEach((p) => pos(`pagina:${p.id}`, () => ir(`/paginas?p=${p.id}`)));
    promptsVis.forEach((p) => pos(`prompt:${p.id}`, () => ir(`/prompts?p=${p.id}&modo=usar`)));
    catsVis.forEach((c) => pos(`cat:${c.id}`, () => ir(`/categorias/${c.id}`)));
    timesVis.forEach((t) => pos(`time:${t.id}`, () => ir(`/pessoas?time=${encodeURIComponent(t.id)}`)));
    pessoasVis.forEach((p, i) => pos(`pessoa:${i}`, () => ir(`/pessoas?p=${encodeURIComponent(p.nome)}`)));
    pos("busca", () => ir(`/busca?q=${encodeURIComponent(termo)}`));
  }

  const atual = sel && executores.has(sel) ? sel : ordem[0] ?? null;
  const domId = (id: string) => `${base}-op-${ordem.indexOf(id)}`;
  const escolher = (id: string) => executores.get(id)?.();
  const apontar = (id: string) => {
    colunaAlvo.current = null;
    setSel(id);
  };
  const props = (id: string) => ({ id, domId: domId(id), selecionada: atual === id, aoApontar: apontar, aoEscolher: escolher });

  // o item selecionado sempre visível
  useEffect(() => {
    const lista = listaRef.current;
    if (!lista || !atual) return;
    if (atual === ordem[0]) {
      lista.scrollTop = 0;
      return;
    }
    lista.querySelector<HTMLElement>(`[data-paleta-item="${CSS.escape(atual)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [atual]);

  const mover = (dir: Direcao) => {
    const lista = listaRef.current;
    if (!lista || !atual) return;
    const els = [...lista.querySelectorAll<HTMLElement>("[data-paleta-item]")];
    const i = els.findIndex((e) => e.dataset.paletaItem === atual);
    if (i < 0) return;
    const vertical = dir === "cima" || dir === "baixo";
    if (vertical && colunaAlvo.current === null) {
      const r = els[i].getBoundingClientRect();
      // lista de largura cheia não define coluna; grade sim
      colunaAlvo.current = r.width < lista.clientWidth * 0.7 ? r.left + r.width / 2 : null;
    }
    if (!vertical) colunaAlvo.current = null;
    let j = vizinho(els, i, dir, colunaAlvo.current);
    if (j === null && vertical) {
      // passou do fim (ou do começo): dá a volta e esquece a coluna
      j = dir === "baixo" ? 0 : els.length - 1;
      colunaAlvo.current = null;
    }
    if (j === null || j === i) return;
    setSel(els[j].dataset.paletaItem ?? null);
  };

  const teclas = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    const emGrade = !!atual && !atual.startsWith("tarefa:") && atual !== "busca";
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        mover("baixo");
        break;
      case "ArrowUp":
        e.preventDefault();
        mover("cima");
        break;
      case "ArrowLeft":
      case "ArrowRight":
        // em lista, esquerda e direita continuam movendo o cursor do texto
        if (!emGrade || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
        e.preventDefault();
        mover(e.key === "ArrowLeft" ? "esquerda" : "direita");
        break;
      case "Enter":
        if (!atual) return;
        e.preventDefault();
        escolher(atual);
        break;
    }
  };

  const vazio = buscando && ordem.length === 1;
  const nomeTema = TEMAS.find((t) => t.tema === tema)?.nome ?? "Sistema";

  return (
    <Dialog open={abertaPaleta} onOpenChange={(a) => !a && fechar()}>
      <DialogContent
        semFechar
        data-slot="paleta"
        className="top-[10%] max-w-[760px] translate-y-0 p-0 data-[state=closed]:slide-out-to-top-[8%] data-[state=open]:slide-in-from-top-[8%] sm:top-[12%]"
      >
        <DialogTitle className="sr-only">Paleta de comandos</DialogTitle>
        <DialogDescription className="sr-only">Busque telas, tarefas, categorias, pessoas e ações. Use as setas para navegar e Enter para abrir.</DialogDescription>

        <div className="flex items-center gap-2.5 border-b px-4">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            data-slot="command-input"
            role="combobox"
            aria-expanded
            aria-controls={`${base}-lista`}
            aria-activedescendant={atual ? domId(atual) : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              // ao digitar, a seleção volta para o melhor resultado
              setSel(null);
              colunaAlvo.current = null;
            }}
            onKeyDown={teclas}
            placeholder="Buscar tarefa, pessoa, tela ou ação..."
            className="h-13 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          {buscando && (
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums sem-selecao">
              {ordem.length - 1} {ordem.length - 1 === 1 ? "resultado" : "resultados"}
            </span>
          )}
        </div>

        <div
          ref={listaRef}
          id={`${base}-lista`}
          role="listbox"
          aria-label="Resultados"
          data-slot="paleta-lista"
          className="h-[min(68vh,640px)] overflow-y-auto overscroll-contain px-3 pt-3 pb-2"
        >
          {!buscando ? (
            <div className="flex flex-col gap-4">
              <Bloco titulo="Ações">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {ACOES.map((a) => <CartaoAcao key={a.id} cmd={a} {...props(a.id)} />)}
                </div>
              </Bloco>

              <Bloco titulo="Tema" extra={<span>Atual: {nomeTema}</span>}>
                <div className="grid grid-cols-3 gap-2">
                  {TEMAS.map((t) => (
                    <Opcao key={t.tema} {...props(`tema:${t.tema}`)} rotulo={`Tema ${t.nome}`} className={cn(cartao, "p-1.5")}>
                      <div className="flex w-full flex-col gap-1.5">
                        <div className="h-12 overflow-hidden rounded-md border sm:h-14"><Miniatura modo={t.tema} /></div>
                        <div className="flex items-center gap-1.5 px-1 pb-0.5 text-[13px]">
                          <t.icone className="size-3.5 text-muted-foreground" />
                          <span className={cn(tema === t.tema && "font-medium")}>{t.nome}</span>
                          <MarcaAtual ativa={tema === t.tema} />
                        </div>
                      </div>
                    </Opcao>
                  ))}
                </div>
              </Bloco>

              <Bloco titulo="Ir para">
                <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                  {telas.map((t) => <AzulejoTela key={t.id} nome={t.nav.nome} icone={t.nav.icone} tecla={t.nav.tecla} {...props(t.id)} />)}
                </div>
              </Bloco>

              {tarefas.length > 0 && (
                <Bloco titulo="Tarefas" extra={<span>Foco de hoje e abertas por prioridade</span>}>
                  <div className="flex flex-col gap-0.5">
                    {tarefas.map((t) => <LinhaTarefa key={t.id} t={t} cat={catDe(t)} foco={t.focoEm === hoje} {...props(`tarefa:${t.id}`)} />)}
                  </div>
                </Bloco>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {vazio && (
                <div className="flex flex-col items-center gap-1.5 py-8 text-center sem-selecao">
                  <SearchX className="size-6 text-muted-foreground/80" />
                  <p className="text-[13px] font-medium">Nada com esse nome</p>
                  <p className="text-xs text-muted-foreground">Nenhuma tela, tarefa, categoria ou pessoa. Dá para procurar dentro dos registros.</p>
                </div>
              )}

              {tarefasVisiveis.length > 0 && (
                <Bloco titulo="Tarefas" extra={tarefas.length > LIMITE_BUSCA ? <span>{LIMITE_BUSCA} de {tarefas.length}</span> : undefined}>
                  <div className="flex flex-col gap-0.5">
                    {tarefasVisiveis.map((t) => <LinhaTarefa key={t.id} t={t} cat={catDe(t)} foco={aberta(t) && t.focoEm === hoje} {...props(`tarefa:${t.id}`)} />)}
                  </div>
                </Bloco>
              )}

              {acoesVis.length + temasVis.length + telasVis.length > 0 && (
                <Bloco titulo="Ações e telas">
                  <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                    {acoesVis.map((a) => <AzulejoTela key={a.id} nome={a.nome} icone={a.icone} teclas={a.tecla} tom={a.tom} {...props(a.id)} />)}
                    {temasVis.map((t) => (
                      <AzulejoTela key={t.tema} nome={`Tema ${t.nome.toLowerCase()}`} icone={t.icone} ativo={tema === t.tema} {...props(`tema:${t.tema}`)} />
                    ))}
                    {telasVis.map((t) => <AzulejoTela key={t.id} nome={t.nav.nome} icone={t.nav.icone} tecla={t.nav.tecla} {...props(t.id)} />)}
                  </div>
                </Bloco>
              )}

              {visoesVis.length > 0 && (
                <Bloco titulo="Visões salvas de tarefas">
                  <div className="flex flex-wrap gap-1.5">
                    {visoesVis.map((v) => (
                      <Opcao key={v.id} {...props(`visao:${v.id}`)} className="h-8 rounded-full border bg-card px-3 text-[13px] transition-colors aria-selected:border-primary/40">
                        <Bookmark className="mr-1.5 size-3.5 text-muted-foreground" />
                        <span className="max-w-56 truncate">{v.nome}</span>
                      </Opcao>
                    ))}
                  </div>
                </Bloco>
              )}

              {paginasVis.length > 0 && (
                <Bloco titulo="Páginas">
                  <div className="flex flex-wrap gap-1.5">
                    {paginasVis.map((p) => (
                      <Opcao key={p.id} {...props(`pagina:${p.id}`)} className="h-8 rounded-full border bg-card px-3 text-[13px] transition-colors aria-selected:border-primary/40">
                        <span className="max-w-64 truncate">{p.titulo || "Página sem título"}</span>
                      </Opcao>
                    ))}
                  </div>
                </Bloco>
              )}

              {promptsVis.length > 0 && (
                <Bloco titulo="Prompts">
                  <div className="flex flex-wrap gap-1.5">
                    {promptsVis.map((p) => (
                      <Opcao key={p.id} {...props(`prompt:${p.id}`)} className="h-8 rounded-full border bg-card px-3 text-[13px] transition-colors aria-selected:border-primary/40">
                        <span className="max-w-64 truncate">{p.titulo || "Prompt sem nome"}</span>
                      </Opcao>
                    ))}
                  </div>
                </Bloco>
              )}

              {catsVis.length > 0 && (
                <Bloco titulo="Categorias">
                  <div className="flex flex-wrap gap-1.5">
                    {catsVis.map((c) => (
                      <Opcao key={c.id} {...props(`cat:${c.id}`)} className="h-8 rounded-full border bg-card px-3 text-[13px] transition-colors aria-selected:border-primary/40">
                        <PontoCor cor={c.cor} className="mr-2" />
                        <span className="max-w-56 truncate">{c.nome}</span>
                      </Opcao>
                    ))}
                  </div>
                </Bloco>
              )}

              {(pessoasVis.length > 0 || timesVis.length > 0) && (
                <Bloco titulo="Pessoas">
                  <div className="flex flex-wrap gap-1.5">
                    {timesVis.map((t) => (
                      <Opcao key={t.id} {...props(`time:${t.id}`)} className="h-8 rounded-full border bg-card px-3 text-[13px] transition-colors aria-selected:border-primary/40">
                        <PontoCor cor={t.cor} className="mr-2" />
                        <span className="max-w-48 truncate">{t.nome}</span>
                        <span className="ml-2 text-xs text-muted-foreground">time</span>
                      </Opcao>
                    ))}
                    {pessoasVis.map((e, i) => {
                      const detalhe = [e.pessoa?.cargo, e.pessoa?.area].filter(Boolean).join(" · ");
                      return (
                        <Opcao key={e.chave} {...props(`pessoa:${i}`)} className="h-8 rounded-full border bg-card pr-3 pl-1.5 text-[13px] transition-colors aria-selected:border-primary/40">
                          <AvatarPessoa nome={e.nome} tamanho="sm" className="mr-2" />
                          <span className="max-w-48 truncate">{e.nome}</span>
                          {detalhe && <span className="ml-2 max-w-44 truncate text-xs text-muted-foreground">{detalhe}</span>}
                        </Opcao>
                      );
                    })}
                  </div>
                </Bloco>
              )}

              <Bloco titulo="Busca completa">
                <Opcao {...props("busca")} className="h-10 rounded-lg px-2.5 text-[13px]">
                  <span className="mr-2.5 inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                    <Search className="size-3.5" />
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    Buscar <strong className="font-semibold">“{termo}”</strong> em registros, anotações e links
                  </span>
                  <CornerDownLeft className="ml-2 size-3.5 shrink-0 text-muted-foreground" />
                </Opcao>
              </Bloco>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 border-t bg-muted/40 px-4 py-1.5 text-xs text-muted-foreground sem-selecao">
          <span className="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd><Kbd>←</Kbd><Kbd>→</Kbd> navegar</span>
          <span className="flex items-center gap-1"><Kbd>Enter</Kbd> abrir</span>
          <span className="flex items-center gap-1"><Kbd>Esc</Kbd> fechar</span>
          <span className="ml-auto hidden items-center gap-1 sm:flex"><Kbd>Ctrl</Kbd><Kbd>K</Kbd> abre de qualquer tela</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- blocos e itens ----------

function Bloco({ titulo, extra, children }: { titulo: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section role="group" aria-label={titulo}>
      <TituloSecao extra={extra}>{titulo}</TituloSecao>
      {children}
    </section>
  );
}

type PropsItem = Omit<Parameters<typeof Opcao>[0], "children" | "className" | "rotulo">;

function Teclas({ teclas }: { teclas: string[] }) {
  return <span className="flex shrink-0 gap-0.5">{teclas.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>;
}

function CartaoAcao({ cmd, ...p }: PropsItem & { cmd: Comando }) {
  return (
    <Opcao {...p} className={cn(cartao, "h-[76px] p-2.5")}>
      <div className="flex h-full w-full flex-col justify-between">
        <div className="flex items-start justify-between gap-2">
          <span className={cn("inline-flex size-8 items-center justify-center rounded-lg", cmd.tom ?? "bg-foreground/7 text-foreground")}>
            <cmd.icone className="size-4" />
          </span>
          {cmd.tecla && <Teclas teclas={cmd.tecla} />}
        </div>
        <span className="truncate text-[13px] font-medium">{cmd.nome}</span>
      </div>
    </Opcao>
  );
}

function AzulejoTela({
  nome, icone: Icone, tecla, teclas, tom, ativo, ...p
}: PropsItem & { nome: string; icone: LucideIcon; tecla?: string; teclas?: string[]; tom?: string; ativo?: boolean }) {
  return (
    <Opcao {...p} className="h-9 rounded-lg border border-transparent px-2 text-[13px] transition-colors hover:border-border">
      <span className={cn("mr-2 inline-flex size-6 shrink-0 items-center justify-center rounded-md", tom ?? "bg-muted text-muted-foreground")}>
        <Icone className="size-3.5" />
      </span>
      <span className="min-w-0 flex-1 truncate">{nome}</span>
      {ativo !== undefined ? <MarcaAtual ativa={ativo} /> : tecla ? <Teclas teclas={["G", tecla.toUpperCase()]} /> : teclas ? <Teclas teclas={teclas} /> : null}
    </Opcao>
  );
}

function LinhaTarefa({ t, cat, foco, ...p }: PropsItem & { t: Tarefa; cat?: Categoria; foco: boolean }) {
  return (
    <Opcao {...p} className={cn("h-9 rounded-lg px-2.5 text-[13px]", !aberta(t) && "text-muted-foreground")}>
      <IconeStatus status={t.status} className="mr-2.5" />
      <span className="min-w-0 flex-1 truncate">{t.titulo}</span>
      {foco && (
        <span className="mr-2 ml-2 inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary-texto">
          <Crosshair className="size-3" /> Foco
        </span>
      )}
      {cat && (
        <span className="mr-3 ml-2 hidden max-w-44 shrink-0 items-center gap-1.5 text-xs text-muted-foreground sm:flex">
          <PontoCor cor={cat.cor} />
          <span className="truncate">{cat.nome}</span>
        </span>
      )}
      <PrioBadge p={t.prioridade} semDica className="size-5 text-xs" />
    </Opcao>
  );
}
