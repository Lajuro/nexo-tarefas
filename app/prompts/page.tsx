"use client";

// Prompts (3.29, estúdio na 3.30): a biblioteca dos prompts do dia a dia. À esquerda a lista (busca, tags, ordem;
// fixados primeiro), no meio o prompt aberto, em Usar (os campos de cada tipo e a prévia) ou Escrever (o texto, os
// campos e a conferência). Novo prompt nasce de um modelo pronto, em branco ou escrito pelo Copilot a partir de
// uma descrição; dá para importar o arquivo que um colega mandou. Os prompts são dado (prompts.json); os
// modelos vêm com o app (lib/biblioteca-prompts.ts) e não são gravados até virar um prompt seu.

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Braces, Download, Ellipsis, Import, Pin, Plus, Sparkles, WandSparkles } from "lucide-react";
import { Modal, Pagina, Vazio } from "@/components/comum";
import { useNexo } from "@/components/Provider";
import { salvarArquivo } from "@/components/paginas/baixar";
import { EditorDePrompt, type ModoDoPrompt } from "@/components/prompts/EditorDePrompt";
import { CriarComCopilot, GaleriaDeModelos } from "@/components/prompts/Galeria";
import { ImportarPrompts } from "@/components/prompts/Importar";
import { FiltroDeTags } from "@/components/tags/FiltroDeTags";
import { tagsEmUso } from "@/components/tarefas/filtros";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { Dica } from "@/components/ui/popover";
import { Seletor } from "@/components/ui/select";
import {
  ITENS_DA_CONFERENCIA, type ModeloDePrompt, ORDENS_DOS_PROMPTS, type OrdemDosPrompts, arquivoDePrompts, camposDoPrompt, filtrarPrompts, ordenarPrompts, promptDoModelo,
} from "@/lib/biblioteca-prompts";
import { usePref } from "@/lib/preferencias";
import { type PromptGuardado, agoraISO, hojeISO, novoId, normalizarPromptGuardado } from "@/lib/tipos";
import { cn } from "@/lib/utils";

export default function Prompts() {
  return <Suspense><Conteudo /></Suspense>;
}

const ordemValida = (o: unknown): OrdemDosPrompts => (ORDENS_DOS_PROMPTS.some((x) => x.valor === o) ? (o as OrdemDosPrompts) : "recentes");

function Conteudo() {
  const { dados, salvarPrompts, estado } = useNexo();
  const router = useRouter();
  const parametros = useSearchParams();
  const pedido = parametros.get("p");
  const modoPedido = parametros.get("modo");
  const [sel, setSel] = useState<string | null>(null);
  const [modoDe, setModoDe] = useState<Record<string, ModoDoPrompt>>({});
  const [busca, setBusca] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [ordemBruta, setOrdem] = usePref<OrdemDosPrompts>("promptsOrdem", "recentes");
  const ordem = ordemValida(ordemBruta);
  const [galeria, setGaleria] = useState(false);
  const [comCopilot, setComCopilot] = useState(false);
  const [importar, setImportar] = useState(false);
  const [abrindo, setAbrindo] = useState<string | null>(null);
  const lista = useRef<HTMLDivElement>(null);

  const prompts = useMemo(() => dados?.prompts?.items ?? [], [dados?.prompts?.items]);
  const visiveis = useMemo(() => filtrarPrompts(ordenarPrompts(prompts, ordem), busca, tags), [prompts, ordem, busca, tags]);
  const opcoesDeTag = useMemo(() => tagsEmUso(prompts), [prompts]);
  const ilegivel = (dados?.prompts?.rev ?? 0) < 0;
  const bloqueado = !!estado?.somenteLeitura || ilegivel;

  // /prompts?p=<id> abre um prompt (com &modo=escrever, já no Escrever); ?p=novo (menu Criar, paleta) abre os modelos
  useEffect(() => {
    if (!pedido || !dados) return;
    if (pedido === "novo") setGaleria(true);
    else if (prompts.some((p) => p.id === pedido)) {
      setSel(pedido);
      if (modoPedido === "usar" || modoPedido === "escrever") setModoDe((m) => ({ ...m, [pedido]: modoPedido }));
    }
    router.replace("/prompts");
  }, [pedido, modoPedido, dados, prompts, router]);

  // sem escolha, abre o primeiro da lista sem filtro (buscar não troca o prompt aberto)
  const atual = prompts.find((p) => p.id === sel) ?? (sel ? null : ordenarPrompts(prompts, ordem)[0] ?? null);

  const abrir = (id: string, modo?: ModoDoPrompt) => {
    if (modo) setModoDe((m) => ({ ...m, [id]: modo }));
    setSel(id);
  };

  // O prompt novo abre na hora, antes de a gravação voltar: senão o editor do prompt anterior continuaria na tela
  // por um instante, e o que fosse digitado nele iria para o prompt errado. Até chegar, o meio mostra "Abrindo".
  const abrirNovo = async (novo: PromptGuardado, modo?: ModoDoPrompt) => {
    const antes = sel;
    setBusca("");
    setTags([]);
    abrir(novo.id, modo);
    setAbrindo(novo.id);
    const ok = await salvarPrompts((items) => [novo, ...items]);
    setAbrindo(null);
    if (!ok) setSel(antes);
  };

  const criar = (m: ModeloDePrompt | null) => {
    setGaleria(false);
    void abrirNovo(promptDoModelo(m), m ? "usar" : "escrever");
  };

  const baixarTodos = () => {
    salvarArquivo(new Blob([arquivoDePrompts(prompts)], { type: "application/json" }), `nexo-prompts-${hojeISO()}.json`);
  };

  // setas para cima e para baixo andam pela lista
  const andar = (d: 1 | -1) => {
    if (!visiveis.length) return;
    const i = visiveis.findIndex((p) => p.id === atual?.id);
    const prox = visiveis[i < 0 ? 0 : (i + d + visiveis.length) % visiveis.length];
    setSel(prox.id);
    requestAnimationFrame(() => lista.current?.querySelector<HTMLElement>(`[data-id="${prox.id}"]`)?.focus());
  };

  if (!dados) return <Pagina titulo="Prompts"><span /></Pagina>;

  const menuDaBiblioteca = (
    <DropdownMenu>
      <Dica texto="Importar e compartilhar">
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label="Importar e compartilhar prompts" data-slot="menu-da-biblioteca"><Ellipsis /></Button>
        </DropdownMenuTrigger>
      </Dica>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem onSelect={() => setComCopilot(true)} disabled={bloqueado}><Sparkles /> Criar com o Copilot</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setImportar(true)} disabled={bloqueado} data-slot="importar-prompts"><Import /> Importar prompts</DropdownMenuItem>
        <DropdownMenuItem onSelect={baixarTodos} disabled={!prompts.length}><Download /> Baixar todos para compartilhar</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <Pagina
      semRolagem
      titulo="Prompts"
      descricao="Seu estúdio de prompts para o Copilot: modelos prontos, campos para o que muda a cada uso e uma conferência das boas práticas."
      acoes={<>
        {menuDaBiblioteca}
        <Button data-slot="novo-prompt" onClick={() => setGaleria(true)} disabled={bloqueado}><Plus /> Novo prompt</Button>
      </>}
    >
      {!prompts.length && !abrindo ? (
        <div className="h-full overflow-y-auto p-6" data-slot="estudio-vazio">
          <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-5">
            <div className="flex items-start gap-3">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:size-5"><WandSparkles /></span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold">Seu estúdio de prompts começa aqui</h2>
                <p className="mt-1 max-w-[80ch] text-[13px] leading-relaxed text-muted-foreground">
                  Guarde aqui os prompts que você usa sempre: resumir um e-mail, preparar uma reunião, revisar um código. O que muda a cada uso vira um
                  campo, entre chaves duplas, como <strong className="text-foreground">{"{{nome do squad}}"}</strong>, e cada campo tem um tipo: texto,
                  texto longo, escolha, data, sim ou não, uma tarefa do Nexo. Na hora de usar, você preenche um formulário e copia. Escolha um modelo
                  para começar:
                </p>
              </div>
            </div>
            <GaleriaDeModelos aoEscolher={criar} aoCriarComCopilot={bloqueado ? undefined : () => setComCopilot(true)} comBranco />
            <AnatomiaDoPrompt />
            <div>
              <Button variant="ghost" onClick={() => setImportar(true)} disabled={bloqueado}><Import /> Importar prompts de um arquivo</Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex h-full min-h-0 w-full">
          <aside data-slot="lista-prompts" className="flex w-[290px] shrink-0 flex-col border-r">
            <div className="flex flex-col gap-2 px-3 pt-4 pb-2">
              <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nos prompts..." aria-label="Buscar nos prompts" className="h-8"
                onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); andar(1); } }} />
              <div className="flex items-center gap-1.5">
                <FiltroDeTags valor={tags} aoMudar={setTags} opcoes={opcoesDeTag} />
                <Seletor valor={ordem} aoMudar={(v) => setOrdem(ordemValida(v))} opcoes={ORDENS_DOS_PROMPTS} size="sm" aria-label="Ordem da lista" className="ml-auto w-auto" />
              </div>
            </div>
            <div ref={lista} className="esmaece-fim-y min-h-0 flex-1 overflow-y-auto px-2 pb-3"
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") { e.preventDefault(); andar(1); }
                else if (e.key === "ArrowUp") { e.preventDefault(); andar(-1); }
              }}>
              {!visiveis.length && <p className="px-2.5 py-3 text-xs text-muted-foreground">Nenhum prompt com {busca.trim() ? "essas palavras" : "essas tags"}.</p>}
              {visiveis.map((p, i) => (
                <ItemDaLista key={p.id} p={p} ativo={p.id === atual?.id} aoAbrir={() => setSel(p.id)}
                  rotulo={i === 0 && p.fixado ? "Fixados" : !p.fixado && visiveis[i - 1]?.fixado ? "Os outros" : null} />
              ))}
            </div>
            <p className="border-t px-3 py-2 text-xs text-muted-foreground tabular-nums">
              {prompts.length === 1 ? "1 prompt" : `${prompts.length} prompts`}
              {visiveis.length !== prompts.length && ` · ${visiveis.length} na lista`}
            </p>
          </aside>
          <section className="min-w-0 flex-1">
            {atual ? (
              <EditorDePrompt key={atual.id} prompt={atual} modoInicial={modoDe[atual.id]} aoCriar={abrirNovo}
                aoAbrir={(id, modo) => { setBusca(""); setTags([]); abrir(id, modo); }} aoExcluir={() => setSel(null)} />
            ) : abrindo && abrindo === sel ? (
              <p data-slot="abrindo-prompt" className="p-6 text-xs text-muted-foreground">Abrindo o prompt novo...</p>
            ) : (
              <div className="p-6"><Vazio desenho="prompts" titulo="Escolha um prompt na lista" icone={<WandSparkles />} /></div>
            )}
          </section>
        </div>
      )}

      <Modal titulo="Novo prompt" descricao="Comece por um modelo, em branco ou pedindo ao Copilot. O modelo vira um prompt seu: dá para mudar à vontade." aberto={galeria} fechar={() => setGaleria(false)} largo="xl">
        <div className="max-h-[70vh] overflow-y-auto pr-1">
          <GaleriaDeModelos aoEscolher={criar} aoCriarComCopilot={() => { setGaleria(false); setComCopilot(true); }} comBranco />
        </div>
      </Modal>

      <CriarComCopilot aberto={comCopilot} fechar={() => setComCopilot(false)}
        aoCriar={async (r) => {
          const agora = agoraISO();
          const novo = normalizarPromptGuardado({ id: novoId("pr"), titulo: r.titulo, quando: r.quando, texto: r.texto, variaveis: r.variaveis, criadoEm: agora, atualizadoEm: agora });
          const antes = sel;
          abrir(novo.id, "escrever");
          setAbrindo(novo.id);
          const ok = await salvarPrompts((items) => [novo, ...items]);
          setAbrindo(null);
          if (!ok) setSel(antes);
          return ok;
        }} />

      <ImportarPrompts aberto={importar} fechar={() => setImportar(false)} existentes={prompts}
        aoImportar={async (novos) => {
          const ok = await salvarPrompts((items) => [...novos, ...items]);
          if (ok && novos[0]) setSel(novos[0].id);
          return ok;
        }} />
    </Pagina>
  );
}

function ItemDaLista({ p, ativo, aoAbrir, rotulo }: { p: PromptGuardado; ativo: boolean; aoAbrir: () => void; rotulo: string | null }) {
  const n = useMemo(() => camposDoPrompt(p.texto, p.variaveis ?? []).campos.length, [p.texto, p.variaveis]);
  return (
    <>
      {rotulo && <p className="px-2.5 pt-2 pb-1 text-xs font-medium text-muted-foreground sem-selecao">{rotulo}</p>}
      <button type="button" data-slot="item-prompt" data-id={p.id} data-ativo={ativo || undefined} onClick={aoAbrir} tabIndex={ativo ? 0 : -1}
        className={cn(
          "mb-1 block w-full rounded-lg px-2.5 py-2 text-left transition-colors outline-none hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/35",
          ativo && "bg-accent",
        )}>
        <span className="flex items-center gap-1.5">
          {p.fixado && <Pin className="size-3 shrink-0 text-muted-foreground" aria-label="Preso no topo" />}
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{p.titulo}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="min-w-0 flex-1 truncate">{p.quando || "Sem descrição"}</span>
          {n > 0 && (
            <Dica texto={n === 1 ? "1 campo para preencher" : `${n} campos para preencher`}>
              <span className="inline-flex shrink-0 items-center gap-0.5 tabular-nums"><Braces className="size-3" aria-hidden />{n}</span>
            </Dica>
          )}
          {(p.usos ?? 0) > 0 && <span className="shrink-0 tabular-nums">{p.usos}×</span>}
        </span>
      </button>
    </>
  );
}

/** As partes de um bom prompt, para quem está começando (as mesmas que a conferência procura). */
function AnatomiaDoPrompt() {
  return (
    <div data-slot="anatomia-do-prompt" className="w-full rounded-xl bg-muted/60 px-4 py-3 text-left">
      <p className="text-[13px] font-medium">O que faz um prompt dar uma boa resposta</p>
      <ul className="mt-1.5 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
        {ITENS_DA_CONFERENCIA.map((i) => (
          <li key={i.id} className="text-xs leading-snug text-muted-foreground"><span className="font-medium text-foreground">{i.titulo}.</span> {i.porque}</li>
        ))}
      </ul>
    </div>
  );
}
