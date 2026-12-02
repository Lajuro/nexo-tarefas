"use client";

// A galeria de prompts novos (3.30): os modelos por grupo à esquerda e, ao lado, a prévia do escolhido (para que
// serve, os campos com o tipo de cada um e o texto com os campos destacados), com "Usar este modelo". Também
// "Em branco" e "Criar com o Copilot" (descrever o que o prompt deve fazer; o Copilot escreve; a resposta passa
// por uma prévia antes de virar um prompt seu).

import { useMemo, useState } from "react";
import { FilePlus2, Sparkles, WandSparkles } from "lucide-react";
import { PromptModal } from "@/components/PromptModal";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/controles";
import { Input, Textarea } from "@/components/ui/input";
import {
  MODELOS_DE_PROMPT, type ModeloDePrompt, camposDoPrompt, lerPromptCriado, pedacosDoPrompt, promptCriar,
} from "@/lib/biblioteca-prompts";
import { hojeISO } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { SeloDoTipo, TextoComCampos } from "./pecas";

export function GaleriaDeModelos({ aoEscolher, aoCriarComCopilot, comBranco, className }: {
  aoEscolher: (m: ModeloDePrompt | null) => void; aoCriarComCopilot?: () => void; comBranco?: boolean; className?: string;
}) {
  const grupos = useMemo(() => {
    const g = new Map<string, ModeloDePrompt[]>();
    for (const m of MODELOS_DE_PROMPT) g.set(m.grupo, [...(g.get(m.grupo) ?? []), m]);
    return [...g.entries()];
  }, []);
  const [sel, setSel] = useState<string>(MODELOS_DE_PROMPT[0].id);
  const modelo = MODELOS_DE_PROMPT.find((m) => m.id === sel) ?? MODELOS_DE_PROMPT[0];

  return (
    <div data-slot="galeria-de-prompts" className={cn("grid w-full gap-4 text-left md:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]", className)}>
      <div className="flex min-h-0 flex-col gap-3">
        {(comBranco || aoCriarComCopilot) && (
          <div className="flex flex-col gap-1.5">
            {comBranco && (
              <button type="button" data-modelo="branco" onClick={() => aoEscolher(null)} className={cartao(false)}>
                <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"><FilePlus2 className="size-4" /></span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium">Em branco</span>
                  <span className="block text-xs leading-snug text-muted-foreground">Escreva do seu jeito. A conferência ajuda.</span>
                </span>
              </button>
            )}
            {aoCriarComCopilot && (
              <button type="button" data-slot="criar-com-copilot" onClick={aoCriarComCopilot} className={cartao(false)}>
                <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"><Sparkles className="size-4" /></span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium">Criar com o Copilot</span>
                  <span className="block text-xs leading-snug text-muted-foreground">Diga o que o prompt deve fazer; o Copilot escreve, já com os campos.</span>
                </span>
              </button>
            )}
          </div>
        )}
        <div role="listbox" aria-label="Modelos" className="flex flex-col gap-3"
          onKeyDown={(e) => {
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            e.preventDefault();
            const i = MODELOS_DE_PROMPT.findIndex((m) => m.id === sel);
            const prox = MODELOS_DE_PROMPT[(i + (e.key === "ArrowDown" ? 1 : MODELOS_DE_PROMPT.length - 1)) % MODELOS_DE_PROMPT.length];
            setSel(prox.id);
            (e.currentTarget.querySelector(`[data-modelo="${prox.id}"]`) as HTMLElement | null)?.focus();
          }}>
          {grupos.map(([grupo, modelos]) => (
            <div key={grupo}>
              <p className="mb-1 px-1 text-xs font-medium text-muted-foreground sem-selecao">{grupo}</p>
              <div className="flex flex-col gap-0.5">
                {modelos.map((m) => (
                  <button key={m.id} type="button" role="option" aria-selected={m.id === sel} data-modelo={m.id}
                    onClick={() => setSel(m.id)} onDoubleClick={() => aoEscolher(m)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); aoEscolher(m); } }}
                    className={cn(
                      "rounded-lg px-2.5 py-1.5 text-left text-[13px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35",
                      m.id === sel ? "bg-accent font-medium" : "hover:bg-accent/60",
                    )}>
                    {m.nome}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <PreviaDoModelo modelo={modelo} aoUsar={() => aoEscolher(modelo)} />
    </div>
  );
}

const cartao = (ativo: boolean) =>
  cn(
    "flex items-start gap-2.5 rounded-xl border bg-card px-3 py-2.5 text-left shadow-xs transition-[border-color,box-shadow] outline-none hover:border-ring/40 hover:shadow-sm focus-visible:ring-[3px] focus-visible:ring-ring/35 dark:bg-input/20",
    ativo && "border-ring/50",
  );

function PreviaDoModelo({ modelo, aoUsar }: { modelo: ModeloDePrompt; aoUsar: () => void }) {
  const { campos } = useMemo(() => camposDoPrompt(modelo.texto, modelo.variaveis ?? []), [modelo]);
  const pedacos = useMemo(() => pedacosDoPrompt(modelo.texto, {}, { hoje: hojeISO() }, modelo.variaveis ?? []), [modelo]);
  return (
    <div data-slot="previa-do-modelo" data-modelo={modelo.id} className="flex min-h-0 min-w-0 flex-col rounded-xl border bg-card shadow-xs dark:bg-input/20">
      <div className="flex items-start gap-3 border-b px-4 py-3">
        <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"><WandSparkles className="size-4" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{modelo.nome}</p>
          <p className="text-xs leading-snug text-muted-foreground">{modelo.quando}</p>
        </div>
        <Button onClick={aoUsar} data-slot="usar-modelo">Usar este modelo</Button>
      </div>
      {campos.length > 0 && (
        <div className="border-b px-4 py-2.5">
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">O que ele pede</p>
          <ul className="flex flex-wrap gap-1.5">
            {campos.map((c) => (
              <li key={c.chave} className="inline-flex items-center gap-1.5 rounded-lg bg-muted/60 py-0.5 pr-1 pl-2 text-xs">
                <span className="font-medium text-foreground">{c.rotulo}</span>
                <SeloDoTipo tipo={c.def.tipo} className="bg-card px-1 py-0 dark:bg-input/30" />
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="max-h-[48vh] min-h-0 overflow-y-auto px-4 py-3">
        <TextoComCampos pedacos={pedacos} className="text-muted-foreground" />
      </div>
    </div>
  );
}

/** Descrever o que o prompt deve fazer, e o Copilot escreve. A resposta passa por uma prévia. */
export function CriarComCopilot({ aberto, fechar, aoCriar }: {
  aberto: boolean; fechar: () => void;
  aoCriar: (p: { titulo: string; quando: string; texto: string; variaveis: ReturnType<typeof lerPromptCriado>["variaveis"] }) => Promise<boolean>;
}) {
  const [oQue, setOQue] = useState("");
  const [paraQuem, setParaQuem] = useState("");
  const [formato, setFormato] = useState("");
  const [muda, setMuda] = useState("");
  const prompt = oQue.trim() ? promptCriar({ oQue, paraQuem, formato, muda }) : "";
  return (
    <PromptModal
      aberto={aberto}
      fechar={fechar}
      titulo="Criar um prompt com o Copilot"
      explicacao="Diga o que o prompt deve fazer. O Nexo monta o pedido; o Copilot escreve o prompt com as boas práticas e com campos para o que muda a cada uso. Você confere antes de guardar."
      antes={
        <div className="mb-3 grid gap-3" data-slot="pedido-de-prompt">
          <div className="grid gap-1.5">
            <Label htmlFor="criar-o-que">O que o prompt deve fazer</Label>
            <Textarea id="criar-o-que" rows={3} value={oQue} onChange={(e) => setOQue(e.target.value)} placeholder="Ex.: transformar as anotações de uma daily em um resumo para mandar no chat do time" />
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="criar-para-quem">Para quem é a resposta</Label>
              <Input id="criar-para-quem" value={paraQuem} onChange={(e) => setParaQuem(e.target.value)} placeholder="Opcional" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="criar-formato">Formato da resposta</Label>
              <Input id="criar-formato" value={formato} onChange={(e) => setFormato(e.target.value)} placeholder="Opcional. Ex.: tópicos" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="criar-muda">O que muda a cada uso</Label>
              <Input id="criar-muda" value={muda} onChange={(e) => setMuda(e.target.value)} placeholder="Opcional. Ex.: o squad, o tom" />
            </div>
          </div>
          {!oQue.trim() && <p className="text-xs text-muted-foreground">Escreva o que o prompt deve fazer para o pedido ficar pronto.</p>}
        </div>
      }
      prompt={prompt}
      rotuloSalvar="Guardar o prompt"
      placeholder="Cole a resposta do Copilot (inteira, com o nome, para que serve e o prompt)..."
      analisar={(resposta) => {
        const r = lerPromptCriado(resposta);
        if (!r.texto) return { podeSalvar: false, conteudo: <p role="alert" className="text-xs text-destructive">Não achei o prompt na resposta. Cole a resposta inteira do Copilot.</p> };
        const { campos } = camposDoPrompt(r.texto, r.variaveis);
        return {
          podeSalvar: true,
          conteudo: (
            <div data-slot="previa-prompt-criado" className="flex flex-col gap-2 rounded-lg bg-muted/60 px-3 py-2.5">
              <p className="text-[13px] font-medium">{r.titulo || "Prompt sem nome"}</p>
              {r.quando && <p className="-mt-1.5 text-xs text-muted-foreground">{r.quando}</p>}
              {campos.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {campos.map((c) => (
                    <li key={c.chave} className="inline-flex items-center gap-1.5 rounded-lg bg-card py-0.5 pr-1 pl-2 text-xs dark:bg-input/30">
                      {c.rotulo}<SeloDoTipo tipo={c.def.tipo} className="px-1 py-0" />
                    </li>
                  ))}
                </ul>
              )}
              <pre className="max-h-40 overflow-y-auto font-mono text-[11.5px] leading-relaxed text-muted-foreground texto-pre">{r.texto}</pre>
              {r.perguntas.length > 0 && (
                <div>
                  <p className="text-xs font-medium">O Copilot perguntou</p>
                  <ul className="list-disc pl-5 text-xs leading-relaxed text-muted-foreground">{r.perguntas.map((x, i) => <li key={i}>{x}</li>)}</ul>
                </div>
              )}
            </div>
          ),
        };
      }}
      aoSalvarResposta={async (resposta) => {
        const r = lerPromptCriado(resposta);
        if (!r.texto) return false;
        const ok = await aoCriar({ titulo: r.titulo, quando: r.quando, texto: r.texto, variaveis: r.variaveis });
        if (ok) { setOQue(""); setParaQuem(""); setFormato(""); setMuda(""); }
        return ok;
      }}
      className="max-w-[860px]"
    />
  );
}
