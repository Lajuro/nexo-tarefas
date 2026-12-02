"use client";

// Janela "Desenho SVG" (3.31): colar ou escrever o código de um desenho (de um programa de diagramas, de um ícone
// ou do Copilot), ver como fica e pôr no texto. Abre pelo menu "/" do editor. Colar o código direto no texto
// (Ctrl V) também vira desenho, sem esta janela: ela é para conferir, ajustar ou pedir ao Copilot.
//
// O código é entrada não confiável: a prévia é uma <img> (blob:), e o desenho entra no texto como imagem, nunca
// como marcação (lib/svg.ts explica).

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Grid2x2, Moon, PenTool, Sparkles, Sun, WandSparkles } from "lucide-react";
import { Campo, Modal } from "@/components/comum";
import { useFecharComCuidado } from "@/components/Raiz";
import { ColarDoCopilot, CopiarPrompt } from "@/components/tarefa/CopiarPrompt";
import { Button } from "@/components/ui/button";
import { Segmentado } from "@/components/ui/controles";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/diversos";
import { Input, Textarea } from "@/components/ui/input";
import { prepararSvg, promptDesenhoSvg } from "@/lib/svg";
import { cn } from "@/lib/utils";
import { ERRO_DE_DESENHO, medirDesenho } from "./svg";

type Fundo = "xadrez" | "claro" | "escuro";

const EXEMPLO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 120">
  <rect x="10" y="30" width="90" height="60" rx="8" fill="#e0e7ff" stroke="#4338ca"/>
  <text x="55" y="65" text-anchor="middle" font-family="Segoe UI, Arial" font-size="14">Pedido</text>
  ...
</svg>`;

const FUNDO: Record<Fundo, string> = {
  xadrez: "fundo-xadrez",
  claro: "bg-white",
  escuro: "bg-neutral-900",
};

export function JanelaSvg({ aberto, fechar, aoInserir }: {
  aberto: boolean; fechar: () => void;
  /** Põe o desenho no texto. Devolve false se não deu (o aviso já foi mostrado). */
  aoInserir: (codigo: string, descricao: string) => Promise<boolean>;
}) {
  const [codigo, setCodigo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [descricaoMexida, setDescricaoMexida] = useState(false);
  const [pedido, setPedido] = useState("");
  const [pedirAberto, setPedirAberto] = useState(false);
  const [fundo, setFundo] = useState<Fundo>("xadrez");
  const [inserindo, setInserindo] = useState(false);
  const [previa, setPrevia] = useState<{ url: string; largura: number; altura: number } | { erro: string } | null>(null);
  const campo = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!aberto) return;
    setCodigo(""); setDescricao(""); setDescricaoMexida(false); setPedido(""); setPedirAberto(false); setPrevia(null); setInserindo(false);
  }, [aberto]);

  const preparo = useMemo(() => (codigo.trim() ? prepararSvg(codigo) : null), [codigo]);

  // a prévia sai um instante depois de parar de digitar, para não montar uma imagem a cada tecla
  useEffect(() => {
    if (!preparo?.ok) { setPrevia(null); return; }
    let vale = true;
    let url = "";
    const relogio = setTimeout(async () => {
      const m = await medirDesenho(preparo.texto);
      if (!vale) { if (m) URL.revokeObjectURL(m.url); return; }
      if (m) url = m.url;
      setPrevia(m ?? { erro: ERRO_DE_DESENHO });
    }, 220);
    return () => { vale = false; clearTimeout(relogio); if (url) URL.revokeObjectURL(url); };
  }, [preparo]);

  // o título do desenho (<title>) vira a descrição, até o usuário escrever a dele
  useEffect(() => {
    if (!descricaoMexida && preparo?.ok) setDescricao(preparo.titulo);
  }, [preparo, descricaoMexida]);

  const imagem = previa && "url" in previa ? previa : null;
  const erroDaPrevia = previa && "erro" in previa ? previa.erro : "";
  const pronto = !!preparo?.ok && !!imagem;
  const fecharComCuidado = useFecharComCuidado(!!codigo.trim() && !inserindo, fechar);

  const inserir = async () => {
    if (!pronto || inserindo) return;
    setInserindo(true);
    const ok = await aoInserir(codigo, descricao.trim());
    setInserindo(false);
    if (ok) fechar();
  };

  const prompt = promptDesenhoSvg(pedido);

  return (
    <Modal titulo="Desenho SVG" aberto={aberto} fechar={fecharComCuidado} largo
      descricao="Cole o código de um desenho (de um programa de diagramas, de um ícone ou do Copilot) e veja como fica antes de pôr no texto."
      rodape={<>
        <Button variant="ghost" onClick={fecharComCuidado}>Cancelar</Button>
        <Button onClick={() => void inserir()} disabled={!pronto || inserindo} data-slot="inserir-svg">
          <PenTool /> {inserindo ? "Pondo no texto..." : "Pôr no texto"}
        </Button>
      </>}>
      <div className="grid gap-4 md:grid-cols-2" data-slot="janela-svg"
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void inserir(); } }}>
        <div className="flex min-w-0 flex-col gap-2">
          <Campo rotulo="Código do desenho" lado={<ColarDoCopilot prompt={prompt} aoColar={(t) => { setCodigo(t); campo.current?.focus(); }} />}>
            <Textarea ref={campo} data-foco-inicial data-slot="codigo-svg" value={codigo} onChange={(e) => setCodigo(e.target.value)}
              spellCheck={false} rows={12} placeholder={EXEMPLO} aria-label="Código do desenho SVG"
              className="min-h-64 max-h-[46vh] font-mono text-xs leading-relaxed" />
          </Campo>
          <Collapsible open={pedirAberto} onOpenChange={setPedirAberto} className="rounded-lg bg-muted/60 px-3 py-2">
            <CollapsibleTrigger asChild>
              <button type="button" data-slot="pedir-svg"
                className="group/pedir flex w-full items-center gap-1.5 rounded-md text-left text-[13px] font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35">
                <ChevronRight className="size-3.5 text-muted-foreground transition-transform duration-200 group-data-[state=open]/pedir:rotate-90" />
                <Sparkles className="size-3.5 text-primary" /> Não tem o código? Peça ao Copilot
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="flex flex-col gap-2 pt-2">
                <Input value={pedido} onChange={(e) => setPedido(e.target.value)} aria-label="O que desenhar"
                  placeholder="Ex.: o fluxo de aprovação de uma exceção, com 4 etapas e quem aprova cada uma" className="h-8 text-xs" />
                <div className="flex flex-wrap items-center gap-2">
                  <CopiarPrompt prompt={prompt} rotulo="Copiar o pedido" variante="outline" slot="copiar-pedido-svg" mostrarTamanho={false} />
                  <span className="text-xs text-muted-foreground">Cole no Copilot, copie o código que ele responder e use “Colar o que copiei”.</span>
                </div>
              </div>
            </CollapsibleContent>
          </Collapsible>
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-medium sem-selecao">Como fica</span>
            <Segmentado tamanho="sm" aria-label="Fundo da prévia" valor={fundo} aoMudar={setFundo}
              opcoes={[
                { valor: "xadrez", rotulo: <Grid2x2 />, dica: "Fundo xadrez (mostra o que é transparente)" },
                { valor: "claro", rotulo: <Sun />, dica: "Fundo claro" },
                { valor: "escuro", rotulo: <Moon />, dica: "Fundo escuro" },
              ]} />
          </div>
          <div data-slot="previa-svg" data-estado={!preparo ? "vazio" : pronto ? "ok" : "erro"}
            className={cn("flex min-h-64 flex-1 items-center justify-center overflow-hidden rounded-lg border p-4", FUNDO[fundo])}>
            {pronto && imagem ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imagem.url} alt={descricao || "Prévia do desenho"} className="max-h-[40vh] max-w-full" />
            ) : !preparo ? (
              <p className="max-w-60 text-center text-xs leading-relaxed text-muted-foreground">
                A prévia aparece aqui. O desenho vai para a pasta de dados como um arquivo <code className="font-mono">.svg</code> e entra no texto como imagem.
              </p>
            ) : null}
          </div>
          {preparo && !preparo.ok && <p role="alert" data-slot="erro-svg" className="text-xs leading-relaxed text-destructive">{preparo.erro}</p>}
          {preparo?.ok && erroDaPrevia && <p role="alert" data-slot="erro-svg" className="text-xs leading-relaxed text-destructive">{erroDaPrevia}</p>}
          {pronto && imagem && (
            <p className="text-xs text-muted-foreground tabular-nums" data-slot="tamanho-svg">{imagem.largura} × {imagem.altura} px</p>
          )}
          {preparo?.ok && preparo.ajustes.length > 0 && (
            <ul data-slot="ajustes-svg" className="flex flex-col gap-1 text-xs leading-relaxed text-muted-foreground">
              {preparo.ajustes.map((a) => (
                <li key={a} className="flex gap-1.5"><WandSparkles className="mt-0.5 size-3.5 shrink-0 text-primary" /> {a}</li>
              ))}
            </ul>
          )}
          <Campo rotulo="Descrição" dica="O que o desenho mostra. Leitores de tela leem isto, e o visor mostra.">
            <Input value={descricao} onChange={(e) => { setDescricao(e.target.value); setDescricaoMexida(true); }} maxLength={200}
              placeholder="Ex.: fluxo de aprovação" className="h-8" data-slot="descricao-svg" />
          </Campo>
        </div>
      </div>
    </Modal>
  );
}
