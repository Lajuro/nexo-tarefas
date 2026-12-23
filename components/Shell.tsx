"use client";

// Moldura do app: barra lateral, barra superior, área da tela e barra de status.
// A janela nunca rola: cada tela (components/comum.tsx → Pagina) rola por dentro, como app de desktop.

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, FlaskConical, HardDrive, Loader2, Lock, TriangleAlert, X } from "lucide-react";
import { useNexo } from "./Provider";
import { TarefaForm } from "./TarefaForm";
import { ComecarDia } from "./rotina/ComecarDia";
import { useDiaComecado } from "./assistente/useHabito";
import type { ComoAbrir } from "./rotina/abrir";
import { FecharDia } from "./rotina/FecharDia";
import { NumeroAnimado, copiarTexto } from "./comum";
import { BarraSuperior } from "./shell/BarraSuperior";
import { abrirAnotar } from "./shell/Ferramentas";
import { Lateral } from "./shell/Lateral";
import { Paleta } from "./shell/Paleta";
import { abrirPerfis, telaInicial, useIniciarPerfis } from "./shell/Perfis";
import { Personalizar } from "./shell/Personalizar";
import { Carregando, Onboarding, TelaErro } from "./shell/Telas";
import { Ajuda } from "./shell/Ajuda";
import { BoasVindas } from "./shell/BoasVindas";
import { Holofote } from "./shell/Holofote";
import { NAV, ehAcompanhar, nomeDaRota } from "./shell/navegacao";
import { AbasAcompanhar } from "./shell/Acompanhar";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/diversos";
import { Dica } from "@/components/ui/popover";
import { suave } from "@/lib/animacoes";
import { aberta, passosAbertosDe } from "@/lib/lembretes";
import { abrirPersonalizar, registrarRecente, useMoldura } from "@/lib/moldura";
import { useTelaHoje } from "@/lib/tela-hoje";
import { usePref, useRotina } from "@/lib/preferencias";
import { useHoje } from "./useHoje";
import { MoverEJuntar } from "./MoverEJuntar";
import { VisorDeImagem } from "./VisorDeImagem";
import { VisorDeArquivo } from "./VisorDeArquivo";
import { desfazerUltimo } from "./desfazer";
import { Novidades } from "./shell/Novidades";
import { Esperando } from "./Esperando";
import { JanelaAssunto, pedirAssunto } from "./Assuntos";
import { AvisosDoSistema } from "./AvisosDoSistema";
import { Assistentes } from "./assistentes/Assistentes";
import { CriarAqui } from "./Criar";
import { Impressao } from "./Impressao";
import { ModeloForm } from "./Modelos";
import { Celebracao } from "./jogo/Celebracao";
import { AvisosDaJornada } from "./jornada/Ferramenta";
import { Confete } from "./jogo/pecas";
import { cn } from "@/lib/utils";
import versao from "@/package.json";

/** Abre o formulário de nova tarefa de qualquer lugar. */
export function abrirNovaTarefa(categoriaId?: string | null, modeloId?: string | null) {
  window.dispatchEvent(new CustomEvent("nexo:nova-tarefa", { detail: { categoriaId, modeloId } }));
}

/** As duas janelas do dia, de qualquer lugar: começar (ou rever o plano) e fechar, com ou sem o Copilot (4.5). */
export { abrirComecarDia, abrirFecharDia } from "./rotina/abrir";

/** Abre a paleta de comandos (Ctrl+K) de qualquer lugar. */
export function abrirPaleta() {
  window.dispatchEvent(new CustomEvent("nexo:paleta"));
}

/**
 * Há janela, menu ou lista aberta? O que está saindo (animação de fechar, data-state="closed") não conta.
 * O painel de ajuda e o balão do holofote também não: eles existem para a pessoa ler e usar a tela ao mesmo
 * tempo, então os atalhos continuam valendo com eles abertos.
 */
const temAlgoAberto = () =>
  !!document.querySelector(
    ['[role="dialog"]', '[role="alertdialog"]', '[role="menu"]', '[role="listbox"]', '[data-slot="popover"]']
      .map((s) => `${s}:not([data-state="closed"]):not([data-slot="ajuda"]):not([data-slot="holofote-balao"])`)
      .join(","),
  );

export function Shell({ children }: { children: ReactNode }) {
  const { estado, dados, erro, recarregar, toast } = useNexo();
  const pathname = usePathname();
  const { telaHoje } = useTelaHoje();
  const router = useRouter();
  const [nova, setNova] = useState<{ aberto: boolean; cat?: string | null; modelo?: string | null }>({ aberto: false });
  // as janelas do dia: como foram pedidas, ou null (fechada). `como` fica até a próxima abertura, para a saída não piscar.
  const [ritual, setRitual] = useState<{ aberto: boolean; como?: ComoAbrir }>({ aberto: false });
  const [fechamento, setFechamento] = useState<{ aberto: boolean; como?: ComoAbrir }>({ aberto: false });
  const diaComecado = useDiaComecado();
  const [paleta, setPaleta] = useState(false);
  const [atalhos, setAtalhos] = useState(false);
  const [recolhida, setRecolhida] = usePref("lateralRecolhida", false);
  const [cheia, setCheia] = useState(false);
  const { rotina, carregado: rotinaCarregada } = useRotina();
  const { moldura } = useMoldura();
  const ultimoG = useRef(0);
  // o aviso "o agente fez N mudanças" leva à lista do que ele fez (3.43)
  useEffect(() => {
    const ver = () => router.push("/configuracoes?aba=agente");
    window.addEventListener("nexo:ver-agente", ver);
    return () => window.removeEventListener("nexo:ver-agente", ver);
  }, [router]);
  const ritualOferecido = useRef(""); // dia (AAAA-MM-DD) em que o ritual já foi oferecido
  const hoje = useHoje();

  const telaCheia = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(() => {});
  }, []);

  // Vendo os dados de exemplo (3.22): a marca no <html> desliga os avisos do Windows (lib/notificar.ts).
  const noExemplo = !!estado?.exemplo;
  useEffect(() => {
    document.documentElement.toggleAttribute("data-exemplo", noExemplo);
    return () => document.documentElement.removeAttribute("data-exemplo");
  }, [noExemplo]);

  useEffect(() => {
    const aoMudar = () => setCheia(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", aoMudar);
    return () => document.removeEventListener("fullscreenchange", aoMudar);
  }, []);

  useEffect(() => {
    document.title = `${nomeDaRota(pathname)} · Nexo`;
    // Tarefa aberta entra em "Recentes" na barra lateral.
    const [, raiz, id] = pathname.split("/");
    if (raiz === "tarefas" && id) registrarRecente(id);
  }, [pathname]);

  useEffect(() => {
    const abrirNova = (e: Event) => setNova({ aberto: true, cat: (e as CustomEvent).detail?.categoriaId, modelo: (e as CustomEvent).detail?.modeloId });
    const abrirRitual = (e: Event) => setRitual({ aberto: true, como: (e as CustomEvent<ComoAbrir | null>).detail ?? undefined });
    const abrirFechamento = (e: Event) => setFechamento({ aberto: true, como: (e as CustomEvent<ComoAbrir | null>).detail ?? undefined });
    const abrirPal = () => setPaleta(true);
    // a ajuda desta tela também abre por evento (a janela de novidades usa)
    const abrirAjuda = () => setAtalhos(true);
    const teclas = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "k") {
        e.preventDefault();
        setPaleta((p) => !p);
        return;
      }
      const alvo = e.target as HTMLElement;
      // dentro do editor de texto rico, Ctrl B é negrito
      if ((e.ctrlKey || e.metaKey) && k === "b" && !alvo.isContentEditable) {
        e.preventDefault();
        setRecolhida((r) => !r);
        return;
      }
      const digitando = ["INPUT", "TEXTAREA", "SELECT"].includes(alvo.tagName) || alvo.isContentEditable;
      // Ctrl Z fora de campos de texto: desfaz a última ação (mudar status, mover, excluir...)
      if ((e.ctrlKey || e.metaKey) && k === "z" && !e.shiftKey && !e.altKey && !digitando && !temAlgoAberto()) {
        e.preventDefault();
        if (!desfazerUltimo()) toast("Nada para desfazer.", "info");
        return;
      }
      if (digitando || e.ctrlKey || e.metaKey || e.altKey || temAlgoAberto()) return;

      if (Date.now() - ultimoG.current < 1200) {
        ultimoG.current = 0;
        const destino = NAV.flatMap((g) => g.itens).find((n) => n.tecla === k);
        if (destino) {
          e.preventDefault();
          router.push(destino.href);
          return;
        }
      }
      if (k === "g") ultimoG.current = Date.now();
      else if (e.key === "/") {
        e.preventDefault();
        setPaleta(true);
      } else if (k === "n") {
        e.preventDefault();
        setNova({ aberto: true });
      } else if (k === "d" && e.shiftKey) {
        e.preventDefault();
        setFechamento({ aberto: true });
      } else if (k === "d") {
        e.preventDefault();
        setRitual({ aberto: true });
      } else if (k === "a") {
        e.preventDefault();
        abrirAnotar();
      } else if (k === "p") {
        e.preventDefault();
        abrirPerfis();
      } else if (e.key === "?") {
        e.preventDefault();
        // a mesma tecla abre e fecha a ajuda
        setAtalhos((a) => !a);
      }
    };
    window.addEventListener("nexo:nova-tarefa", abrirNova);
    window.addEventListener("nexo:planejar-dia", abrirRitual);
    window.addEventListener("nexo:fechar-dia", abrirFechamento);
    window.addEventListener("nexo:paleta", abrirPal);
    window.addEventListener("nexo:ajuda", abrirAjuda);
    window.addEventListener("keydown", teclas);
    return () => {
      window.removeEventListener("nexo:nova-tarefa", abrirNova);
      window.removeEventListener("nexo:planejar-dia", abrirRitual);
      window.removeEventListener("nexo:fechar-dia", abrirFechamento);
      window.removeEventListener("nexo:paleta", abrirPal);
      window.removeEventListener("nexo:ajuda", abrirAjuda);
      window.removeEventListener("keydown", teclas);
    };
  }, [router, setRecolhida, toast]);

  // Perfis de uso (3.20): na primeira vez, decide em que perfil a pessoa está (quem já personalizou ganha "Meu arranjo").
  useIniciarPerfis();
  // A tela inicial do perfil vale só ao abrir o app (primeira entrada da sessão, pela raiz). Clicar em Hoje continua indo para Hoje,
  // e quem abriu um endereço direto (uma tarefa, a busca) fica onde pediu.
  const inicioConferido = useRef(false);
  useEffect(() => {
    if (!dados || inicioConferido.current) return;
    inicioConferido.current = true;
    try {
      if (sessionStorage.getItem("nexo:sessao")) return;
      sessionStorage.setItem("nexo:sessao", "1");
    } catch {
      return;
    }
    const destino = telaInicial();
    if (pathname === "/" && destino !== "/") router.replace(destino);
  }, [dados, pathname, router]);

  // Primeira visita do dia: oferece o Começar o dia (uma vez por dia, mesmo com o app aberto direto), se ele ainda não foi começado de outro jeito.
  const temAbertas = !!dados?.tarefas.some(aberta);
  useEffect(() => {
    if (ritualOferecido.current === hoje || !rotinaCarregada || !dados) return;
    // no Assistente (3.36) o ritual não abre sozinho: a tela já é o começar o dia
    if (!rotina.abrirSozinho || rotina.ultimoPlanejamento === hoje || diaComecado || !temAbertas || estado?.somenteLeitura || pathname === "/assistente") {
      ritualOferecido.current = hoje;
      return;
    }
    // Só marca como oferecido quando o tempo passa de fato: se o efeito for desfeito antes
    // (StrictMode ou dados recarregados), a próxima execução agenda de novo.
    const t = setTimeout(() => {
      ritualOferecido.current = hoje;
      if (!temAlgoAberto()) setRitual({ aberto: true });
    }, 900);
    return () => clearTimeout(t);
  }, [hoje, rotinaCarregada, dados, rotina.abrirSozinho, rotina.ultimoPlanejamento, diaComecado, temAbertas, estado?.somenteLeitura, pathname]);

  if (!estado) return erro ? <TelaErro mensagem={erro} pasta={null} tentar={recarregar} /> : <Carregando />;
  if (!estado.configurado) return <Onboarding />;
  if (estado.erro || erro) return <TelaErro mensagem={estado.erro || erro || ""} pasta={estado.dataDir} tentar={recarregar} />;
  if (!dados) return <Carregando texto="Lendo seus dados..." />;

  // Na tela Hoje o céu (4.0) começa atrás da barra superior: a tela sobe até o alto da folha.
  const ceu = pathname === "/" && !telaHoje.ocultos.includes("horizonte");
  return (
    <div data-slot="app" className="flex h-screen w-screen overflow-hidden bg-mesa">
      <Lateral
        recolhida={recolhida}
        alternar={() => setRecolhida((r) => !r)}
        novaTarefa={() => setNova({ aberto: true })}
        abrirPaleta={() => setPaleta(true)}
        planejarDia={() => setRitual({ aberto: true })}
      />

      {/* A folha (4.0): tudo o que é tela mora nela, pousada na mesa. O rodapé fica na mesa, embaixo. */}
      <div className={cn("flex min-w-0 flex-1 flex-col pt-2 pr-2", !moldura.barraStatus && "pb-2")}>
        <div data-slot="folha" className="relative isolate flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
        <Avisos />
        <BarraSuperior
          recolhida={recolhida}
          alternarLateral={() => setRecolhida((r) => !r)}
          abrirPaleta={() => setPaleta(true)}
          abrirAtalhos={() => setAtalhos(true)}
          cheia={cheia}
          telaCheia={telaCheia}
          planejarDia={() => setRitual({ aberto: true })}
        />
        {/* Radar, Diário, Revisão, Relatórios e Conquistas: abas em comum no topo (o menu tem um item só para elas). */}
        {ehAcompanhar(pathname) && <AbasAcompanhar />}
        <main data-slot="conteudo" className={cn("relative min-h-0 flex-1 overflow-hidden", ceu && "-mt-12")}>{children}</main>
        </div>
        <AnimatePresence initial={false}>
          {moldura.barraStatus && (
            <motion.div key="status" initial={{ height: 0, opacity: 0 }} animate={{ height: 28, opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={suave}
              className="shrink-0 overflow-hidden">
              <BarraStatus />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <TarefaForm aberto={nova.aberto} categoriaInicial={nova.cat} modeloInicial={nova.modelo} fechar={() => setNova({ aberto: false })} />
      <ComecarDia aberto={ritual.aberto} como={ritual.como} fechar={() => setRitual((r) => ({ ...r, aberto: false }))} />
      <FecharDia aberto={fechamento.aberto} como={fechamento.como} fechar={() => setFechamento((r) => ({ ...r, aberto: false }))} />
      <MoverEJuntar />
      <VisorDeImagem />
      <VisorDeArquivo />
      <Esperando />
      <JanelaAssunto />
      <CriarAqui />
      <Assistentes />
      <ModeloForm />
      <Celebracao />
      <AvisosDaJornada />
      <AvisosDoSistema />
      <Impressao />
      <Confete />
      <Personalizar />
      {/* a tecla ? abre a ajuda desta tela, com os atalhos dentro (3.22) */}
      <Ajuda aberta={atalhos} fechar={() => setAtalhos(false)} />
      <Holofote />
      <BoasVindas />
      <Novidades />
      <Paleta
        aberta={paleta}
        fechar={() => setPaleta(false)}
        acoes={{
          novaTarefa: () => setNova({ aberto: true }),
          planejarDia: () => setRitual({ aberto: true }),
          fecharDia: () => setFechamento({ aberto: true }),
          falarCom: () => pedirAssunto({}),
          alternarLateral: () => setRecolhida((r) => !r),
          telaCheia,
          anotar: abrirAnotar,
          personalizar: () => abrirPersonalizar("aparencia"),
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------

/** Faixas de aviso: somente leitura (dados de versão mais nova) e arquivos com problema. */
function Avisos() {
  const { estado, dados, sairDoExemplo } = useNexo();
  const [dispensado, setDispensado] = useState("");
  const [saindo, setSaindo] = useState(false);
  const avisos = dados?.avisos ?? [];
  const chave = avisos.join("|");
  return (
    <>
      {estado?.exemplo && (
        // Fixa enquanto durar o exemplo: ninguém pode confundir estes dados com os de verdade.
        <div role="status" data-slot="faixa-do-exemplo" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-info/30 bg-info/10 px-4 py-1.5 text-[13px]">
          <FlaskConical className="size-4 shrink-0 text-info" />
          <span className="min-w-0 flex-1">
            Você está no <strong>exemplo</strong>. Mexa à vontade: nada daqui vai para os seus dados, e o que você criar aqui fica só no exemplo.
          </span>
          <Button size="sm" data-slot="sair-do-exemplo" disabled={saindo}
            onClick={async () => { setSaindo(true); await sairDoExemplo(); setSaindo(false); }}>
            {saindo ? "Voltando..." : "Usar meus dados"}
          </Button>
        </div>
      )}
      {estado?.somenteLeitura && (
        <div role="alert" className="flex shrink-0 items-center gap-2 border-b border-destructive/25 bg-destructive/10 px-4 py-2 text-[13px] text-destructive">
          <Lock className="size-4 shrink-0" />
          <span>
            Estes dados foram gravados por uma versão mais nova do Nexo (formato v{estado.schemaDados}). Estou em <strong>somente leitura</strong> para não
            estragar nada. Atualize o app.
          </span>
        </div>
      )}
      {avisos.length > 0 && dispensado !== chave && (
        <Collapsible className="shrink-0 border-b border-alerta/30 bg-alerta/12 text-[13px]">
          <div className="flex items-center gap-2 px-4 py-1.5">
            <TriangleAlert className="size-4 shrink-0 text-alerta" />
            <span className="flex-1 font-medium">
              {avisos.length === 1 ? "Um arquivo precisa da sua atenção" : `${avisos.length} arquivos precisam da sua atenção`}
            </span>
            <CollapsibleTrigger asChild><Button variant="ghost" size="sm">Ver detalhes</Button></CollapsibleTrigger>
            <Dica texto="Esconder este aviso">
              <Button variant="ghost" size="icon-sm" aria-label="Esconder este aviso" onClick={() => setDispensado(chave)}><X /></Button>
            </Dica>
          </div>
          <CollapsibleContent>
            <ul className="flex list-disc flex-col gap-1 px-10 pb-2.5 text-muted-foreground">
              {avisos.map((a) => <li key={a} className="texto-pre">{a}</li>)}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      )}
    </>
  );
}

/** Rodapé fino, como em app de desktop: onde os dados moram, se já salvou, e os números do momento. */
function BarraStatus() {
  const { estado, dados, gravando, ultimaGravacao, toast } = useNexo();
  const tarefas = dados?.tarefas ?? [];
  const abertas = tarefas.filter(aberta).length;
  const pend = passosAbertosDe(tarefas).length;
  const hora = ultimaGravacao ? new Date(ultimaGravacao).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : null;
  const item = "flex h-full items-center gap-1.5 px-2 transition-colors outline-none hover:text-foreground focus-visible:text-foreground focus-visible:underline";
  return (
    <footer data-slot="barra-status" data-mesa className="flex h-7 shrink-0 items-center px-1 text-xs text-muted-foreground sem-selecao">
      <Dica texto="Seus dados ficam só nesta pasta. Clique para copiar o caminho." side="top" align="start">
        <button type="button" className={cn(item, "min-w-0")}
          onClick={async () => (await copiarTexto(estado?.dataDir ?? "")) && toast("Caminho copiado. Cole no Explorer para abrir.", "info")}>
          <HardDrive className="size-3 shrink-0" />
          <span className="truncate font-mono text-[11px]">{estado?.dataDir}</span>
        </button>
      </Dica>
      <div className="flex-1" />
      <span data-slot="estado-gravacao" data-gravando={gravando > 0 || undefined} className="flex h-full shrink-0 items-center gap-1.5 whitespace-nowrap px-2">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={estado?.somenteLeitura ? "leitura" : gravando > 0 ? "gravando" : "salvo"} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.14 }} className="flex items-center gap-1.5">
            {estado?.somenteLeitura ? (
              <><Lock className="size-3" /> Somente leitura</>
            ) : gravando > 0 ? (
              <><Loader2 className="size-3 animate-spin" /> Salvando...</>
            ) : (
              <><Check className="size-3 text-sucesso" /> {hora ? `Salvo às ${hora}` : "Tudo salvo"}</>
            )}
          </motion.span>
        </AnimatePresence>
      </span>
      <Link href="/tarefas" className={cn(item, "shrink-0 whitespace-nowrap")}><NumeroAnimado valor={abertas} /> {abertas === 1 ? "aberta" : "abertas"}</Link>
      <Link href="/pendencias" className={cn(item, "shrink-0 whitespace-nowrap")}><NumeroAnimado valor={pend} /> {pend === 1 ? "pendência" : "pendências"}</Link>
      <span className="flex h-full items-center px-2 font-mono text-[11px]">v{versao.version}</span>
    </footer>
  );
}
