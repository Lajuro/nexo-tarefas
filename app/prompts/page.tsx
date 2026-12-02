"use client";

// Prompts (3.29): a biblioteca dos prompts do dia a dia. A lista à esquerda (fixados primeiro, depois os usados
// por último), o prompt aberto no meio e, ao lado, Usar (variáveis e copiar) e Conferência (boas práticas).
// Novo prompt nasce em branco ou de um modelo pronto (lib/biblioteca-prompts.ts). Os prompts são dado
// (prompts.json); os modelos vêm com o app e não são gravados até virar um prompt seu.

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { FilePlus2, Pin, Plus, WandSparkles } from "lucide-react";
import { Modal, Pagina, Vazio } from "@/components/comum";
import { useNexo } from "@/components/Provider";
import { EditorDePrompt } from "@/components/prompts/EditorDePrompt";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ITENS_DA_CONFERENCIA, MODELOS_DE_PROMPT, type ModeloDePrompt, filtrarPrompts, ordenarPrompts, promptDoModelo } from "@/lib/biblioteca-prompts";
import type { PromptGuardado } from "@/lib/tipos";
import { cn } from "@/lib/utils";

export default function Prompts() {
  return <Suspense><Conteudo /></Suspense>;
}

function Conteudo() {
  const { dados, salvarPrompts, estado } = useNexo();
  const router = useRouter();
  const pedido = useSearchParams().get("p");
  const [sel, setSel] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [galeria, setGaleria] = useState(false);
  const [abrindo, setAbrindo] = useState<string | null>(null);

  const prompts = useMemo(() => dados?.prompts?.items ?? [], [dados?.prompts?.items]);
  const lista = useMemo(() => filtrarPrompts(ordenarPrompts(prompts), busca), [prompts, busca]);
  const ilegivel = (dados?.prompts?.rev ?? 0) < 0;

  // /prompts?p=<id> abre um prompt; ?p=novo (menu Criar, paleta) abre os modelos
  useEffect(() => {
    if (!pedido || !dados) return;
    if (pedido === "novo") setGaleria(true);
    else if (prompts.some((p) => p.id === pedido)) setSel(pedido);
    router.replace("/prompts");
  }, [pedido, dados, prompts, router]);

  // sem escolha, abre o primeiro da lista sem filtro (buscar não troca o prompt aberto)
  const atual = prompts.find((p) => p.id === sel) ?? (sel ? null : ordenarPrompts(prompts)[0] ?? null);

  // O prompt novo abre na hora, antes de a gravação voltar: senão o editor do prompt anterior continuaria na tela
  // por um instante, e o que fosse digitado nele iria para o prompt errado. Até chegar, o meio mostra "Abrindo".
  const abrirNovo = async (novo: PromptGuardado) => {
    const antes = sel;
    setBusca("");
    setSel(novo.id);
    setAbrindo(novo.id);
    const ok = await salvarPrompts((items) => [novo, ...items]);
    setAbrindo(null);
    if (!ok) setSel(antes);
  };

  const criar = (m: ModeloDePrompt | null) => {
    setGaleria(false);
    void abrirNovo(promptDoModelo(m));
  };

  if (!dados) return <Pagina titulo="Prompts"><span /></Pagina>;

  return (
    <Pagina
      semRolagem
      titulo="Prompts"
      descricao="Os prompts do dia a dia, prontos para o Copilot. Comece por um modelo e melhore com o tempo."
      acoes={<Button data-slot="novo-prompt" onClick={() => setGaleria(true)} disabled={!!estado?.somenteLeitura || ilegivel}><Plus /> Novo prompt</Button>}
    >
      {!prompts.length && !abrindo ? (
        <div className="h-full overflow-y-auto p-6">
          <Vazio titulo="Sua biblioteca de prompts começa aqui" icone={<WandSparkles />}>
            <p className="max-w-[62ch]">
              Guarde aqui os prompts que você usa sempre: resumir um e-mail, preparar uma reunião, revisar um código. Partes que mudam a cada uso vão entre
              chaves duplas, como <strong>{"{{nome do squad}}"}</strong>, e o app pede o valor antes de copiar.
            </p>
            <AnatomiaDoPrompt />
            <GaleriaDeModelos aoEscolher={criar} className="mt-4 max-w-[860px]" />
          </Vazio>
        </div>
      ) : (
        <div className="flex h-full min-h-0 w-full">
          <aside data-slot="lista-prompts" className="flex w-[290px] shrink-0 flex-col border-r">
            <div className="px-3 pt-4 pb-2">
              <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nos prompts..." aria-label="Buscar nos prompts" className="h-8" />
            </div>
            <div className="esmaece-fim-y min-h-0 flex-1 overflow-y-auto px-2 pb-3">
              {!lista.length && <p className="px-2.5 py-3 text-xs text-muted-foreground">Nenhum prompt com essas palavras.</p>}
              {lista.map((p) => (
                <button key={p.id} type="button" data-slot="item-prompt" data-ativo={p.id === atual?.id || undefined} onClick={() => setSel(p.id)}
                  className={cn(
                    "mb-1 block w-full rounded-lg px-2.5 py-2 text-left transition-colors outline-none hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/35",
                    p.id === atual?.id && "bg-accent",
                  )}>
                  <span className="flex items-center gap-1.5">
                    {p.fixado && <Pin className="size-3 shrink-0 text-muted-foreground" aria-label="Preso no topo" />}
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{p.titulo}</span>
                  </span>
                  {(p.quando || (p.usos ?? 0) > 0) && (
                    <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="min-w-0 flex-1 truncate">{p.quando}</span>
                      {(p.usos ?? 0) > 0 && <span className="shrink-0 tabular-nums">{p.usos}×</span>}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </aside>
          <section className="min-w-0 flex-1">
            {atual ? (
              <EditorDePrompt key={atual.id} prompt={atual} aoCriar={abrirNovo} aoAbrir={(id) => { setBusca(""); setSel(id); }} aoExcluir={() => setSel(null)} />
            ) : abrindo && abrindo === sel ? (
              <p data-slot="abrindo-prompt" className="p-6 text-xs text-muted-foreground">Abrindo o prompt novo...</p>
            ) : (
              <div className="p-6"><Vazio titulo="Escolha um prompt na lista" icone={<WandSparkles />} /></div>
            )}
          </section>
        </div>
      )}

      <Modal titulo="Novo prompt" descricao="Comece em branco ou por um modelo. O modelo vira um prompt seu: dá para mudar à vontade." aberto={galeria} fechar={() => setGaleria(false)} largo="xl">
        <div className="max-h-[68vh] overflow-y-auto pr-1">
          <GaleriaDeModelos aoEscolher={criar} comBranco />
        </div>
      </Modal>
    </Pagina>
  );
}

/** Os modelos por grupo; `comBranco` põe "Em branco" primeiro. */
function GaleriaDeModelos({ aoEscolher, comBranco, className }: { aoEscolher: (m: ModeloDePrompt | null) => void; comBranco?: boolean; className?: string }) {
  const grupos = useMemo(() => {
    const g = new Map<string, ModeloDePrompt[]>();
    for (const m of MODELOS_DE_PROMPT) g.set(m.grupo, [...(g.get(m.grupo) ?? []), m]);
    return [...g.entries()];
  }, []);
  const cartao = "flex items-start gap-2.5 rounded-xl border bg-card px-3 py-2.5 text-left shadow-xs transition-[border-color,box-shadow] outline-none hover:border-ring/40 hover:shadow-sm focus-visible:ring-[3px] focus-visible:ring-ring/35";
  return (
    <div data-slot="galeria-de-prompts" className={cn("flex w-full flex-col gap-4 text-left", className)}>
      {comBranco && (
        <button type="button" data-modelo="branco" onClick={() => aoEscolher(null)} className={cn(cartao, "sm:max-w-sm")}>
          <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"><FilePlus2 className="size-4" /></span>
          <span className="min-w-0">
            <span className="block text-[13px] font-medium text-foreground">Em branco</span>
            <span className="block text-xs leading-snug text-muted-foreground">Escreva do seu jeito. A conferência ao lado ajuda.</span>
          </span>
        </button>
      )}
      {grupos.map(([grupo, modelos]) => (
        <div key={grupo}>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground sem-selecao">{grupo}</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {modelos.map((m) => (
              <button key={m.id} type="button" data-modelo={m.id} onClick={() => aoEscolher(m)} className={cartao}>
                <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"><WandSparkles className="size-4" /></span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium text-foreground">{m.nome}</span>
                  <span className="block text-xs leading-snug text-muted-foreground">{m.quando}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** As partes de um bom prompt, para quem está começando (as mesmas que a conferência procura). */
function AnatomiaDoPrompt() {
  return (
    <div data-slot="anatomia-do-prompt" className="mt-3 w-full max-w-[860px] rounded-xl bg-muted/60 px-4 py-3 text-left">
      <p className="text-[13px] font-medium">O que faz um prompt dar uma boa resposta</p>
      <ul className="mt-1.5 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
        {ITENS_DA_CONFERENCIA.map((i) => (
          <li key={i.id} className="text-xs leading-snug text-muted-foreground"><span className="font-medium text-foreground">{i.titulo}.</span> {i.porque}</li>
        ))}
      </ul>
    </div>
  );
}
