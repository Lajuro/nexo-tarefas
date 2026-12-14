"use client";

// A janela comum dos assistentes do Copilot (3.35): limpar pendências, destravar, planejar a semana e quebrar
// uma tarefa. À esquerda, os passos (o que o usuário conta, copiar o prompt, colar a resposta); à direita, a
// prévia do que o Copilot propôs, item por item. Nada é gravado antes do botão do rodapé.
// Aqui é só a moldura e as peças da prévia; cada assistente cuida do próprio prompt, leitura e gravação.

import { type ReactNode, useEffect, useState } from "react";
import { ChevronRight, Sparkles, TriangleAlert } from "lucide-react";
import { oferecerDesfazer } from "@/components/desfazer";
import { useNexo } from "@/components/Provider";
import { useFecharComCuidado } from "@/components/Raiz";
import { Modal } from "@/components/comum";
import { BlocoCopilot, PassoCopilot } from "@/components/tarefa/Copilot";
import { ColarDoCopilot, CopiarPrompt } from "@/components/tarefa/CopiarPrompt";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controles";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/diversos";
import { Textarea } from "@/components/ui/input";
import type { Tarefa } from "@/lib/tipos";
import { cn } from "@/lib/utils";

export interface PassoAntes { titulo: ReactNode; feito?: boolean; conteudo: ReactNode }

/**
 * Os passos do Copilot: o que o usuário conta antes (se houver), copiar o prompt e colar a resposta.
 * É o lado esquerdo da janela dos assistentes; a tela Assistente (3.36) usa a mesma peça fora de uma janela.
 */
export function PassosDoCopilot({
  antes = [], prompt, sobreOPrompt, promptPronto = true, tituloDoCopiar = "Copiar o prompt e colar no Copilot", resposta, aoMudarResposta, erro, depoisDeColar, className,
}: {
  antes?: PassoAntes[];
  prompt: string;
  /** Uma linha ao lado do botão de copiar: o que o prompt leva. */
  sobreOPrompt?: ReactNode;
  /** false enquanto falta algo para o prompt fazer sentido (o botão de copiar fica desligado). */
  promptPronto?: boolean;
  tituloDoCopiar?: ReactNode;
  resposta: string; aoMudarResposta: (texto: string) => void;
  /** A resposta foi colada e não deu para ler. */
  erro?: string;
  /** A frase embaixo do campo de colar (onde a prévia aparece). */
  depoisDeColar?: ReactNode;
  className?: string;
}) {
  const [verPrompt, setVerPrompt] = useState(false);
  const [jaCopiou, setJaCopiou] = useState(false);
  const n = antes.length;
  const temResposta = !!resposta.trim();
  return (
    <BlocoCopilot titulo="Copilot" descricao="Sem API: o Nexo monta o prompt, você cola no Copilot do navegador e traz a resposta." className={className}>
      {antes.map((p, i) => (
        <PassoCopilot key={i} n={i + 1} titulo={p.titulo} feito={p.feito}>{p.conteudo}</PassoCopilot>
      ))}
      <PassoCopilot n={n + 1} titulo={tituloDoCopiar} feito={jaCopiou}>
        {promptPronto ? (
          <Collapsible open={verPrompt} onOpenChange={setVerPrompt}>
            <CopiarPrompt prompt={prompt} slot="copiar-prompt-do-assistente" mostrarTamanho={false} aoCopiar={(i, total) => i === total - 1 && setJaCopiou(true)}
              aoFalhar={() => setVerPrompt(true)} className="gap-x-2 gap-y-1.5"
              extra={
                <CollapsibleTrigger asChild>
                  <Button variant="ghost" className="group/ver">
                    <ChevronRight className="transition-transform duration-200 group-data-[state=open]/ver:rotate-90" />
                    {verPrompt ? "Esconder" : "Ver"}
                  </Button>
                </CollapsibleTrigger>
              } />
            <p className="mt-1.5 text-xs leading-snug text-muted-foreground tabular-nums">
              {sobreOPrompt}{sobreOPrompt ? " · " : ""}{prompt.length.toLocaleString("pt-BR")} caracteres
            </p>
            <CollapsibleContent>
              <pre data-slot="previa-prompt" tabIndex={0}
                className="mt-2 max-h-56 overflow-auto rounded-lg border bg-card p-3 font-mono text-[11.5px] leading-relaxed text-muted-foreground outline-none texto-pre focus-visible:ring-[3px] focus-visible:ring-ring/25 dark:bg-input/20">
                {prompt}
              </pre>
            </CollapsibleContent>
          </Collapsible>
        ) : (
          <p className="text-xs leading-snug text-muted-foreground">{sobreOPrompt}</p>
        )}
      </PassoCopilot>
      <PassoCopilot n={n + 2} titulo="Colar a resposta do Copilot" feito={temResposta && !erro} ultimo
        acao={<ColarDoCopilot prompt={prompt} aoColar={aoMudarResposta} />}>
        <Textarea rows={5} value={resposta} placeholder="Cole aqui o bloco de código que o Copilot devolveu..."
          aria-label="Resposta do Copilot" data-slot="resposta-do-assistente" className="max-h-40 min-h-20 font-mono text-xs"
          onChange={(e) => aoMudarResposta(e.target.value)} />
        <p className="mt-1.5 text-xs leading-snug text-muted-foreground">{depoisDeColar ?? "A prévia aparece ao lado assim que a resposta é colada."}</p>
      </PassoCopilot>
    </BlocoCopilot>
  );
}

/** A prévia do que o Copilot propôs: vazia enquanto não há resposta, o erro quando não deu para ler, ou as propostas. */
export function PreviaDoAssistente({
  titulo, temResposta, vazio, erro, avisos, children, className,
}: {
  titulo?: ReactNode; temResposta: boolean; vazio?: ReactNode; erro?: string; avisos?: readonly string[]; children?: ReactNode; className?: string;
}) {
  return (
    <section data-slot="previa-do-assistente" data-estado={!temResposta ? "vazia" : erro ? "erro" : "ok"} className={cn("min-w-0", className)}>
      {titulo && <h3 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold tracking-tight sem-selecao">{titulo}</h3>}
      {!temResposta && vazio && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-5 py-9 text-center text-[13px] leading-relaxed text-muted-foreground">
          <Sparkles className="size-5 text-primary/60" aria-hidden />
          <div className="max-w-md">{vazio}</div>
        </div>
      )}
      {temResposta && erro && (
        <p data-slot="erro-leitura" role="alert" className="flex items-start gap-2 rounded-xl border border-alerta/40 bg-alerta/8 px-3.5 py-3 text-[13px] leading-snug">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-alerta" /> {erro}
        </p>
      )}
      {temResposta && !erro && (
        <div className="flex flex-col gap-4">
          {children}
          {!!avisos?.length && (
            <ul data-slot="avisos-leitura" className="flex flex-col gap-1 text-xs leading-snug text-muted-foreground">
              {avisos.map((a, i) => <li key={i} className="flex gap-1.5"><TriangleAlert className="mt-px size-3 shrink-0 text-alerta" /> {a}</li>)}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

export function JanelaDoAssistente({
  aberto, fechar, titulo, descricao, slot, antes = [], prompt, sobreOPrompt, promptPronto = true, tituloDoCopiar = "Copiar o prompt e colar no Copilot",
  resposta, aoMudarResposta, tituloDaPrevia, vazio, erro, avisos, children, rodape, sujo = false, semPerguntarAoFechar = false,
}: {
  aberto: boolean; fechar: () => void; titulo: string; descricao?: ReactNode;
  /** `data-slot` do conteúdo, para os testes acharem a janela. */
  slot: string;
  /** O que o usuário conta antes de copiar o prompt (o Destravar pergunta onde travou). */
  antes?: PassoAntes[];
  prompt: string;
  /** Uma linha ao lado do botão de copiar: o que o prompt leva. */
  sobreOPrompt?: ReactNode;
  /** false enquanto falta algo para o prompt fazer sentido (o botão de copiar fica desligado). */
  promptPronto?: boolean;
  tituloDoCopiar?: ReactNode;
  resposta: string; aoMudarResposta: (texto: string) => void;
  tituloDaPrevia: string;
  /** O que a prévia mostra enquanto não há resposta. */
  vazio: ReactNode;
  /** A resposta foi colada e não deu para ler: o que dizer. */
  erro?: string;
  avisos?: readonly string[];
  /** A prévia, quando a leitura deu certo. */
  children?: ReactNode;
  /** Os botões de aplicar (o "Fechar" a janela já tem). */
  rodape?: ReactNode;
  /** Há algo escrito que se perde ao fechar, além da resposta colada. */
  sujo?: boolean;
  /** O que foi escrito já fica guardado no navegador (o Destravar): fechar não precisa perguntar. */
  semPerguntarAoFechar?: boolean;
}) {
  // cada abertura começa do zero: o prompt recolhido e o passo de copiar sem o visto
  const [abertura, setAbertura] = useState(0);
  useEffect(() => {
    if (aberto) setAbertura((n) => n + 1);
  }, [aberto]);
  const tentarFechar = useFecharComCuidado(aberto && !semPerguntarAoFechar && (sujo || !!resposta.trim()), fechar);

  return (
    <Modal
      titulo={titulo}
      descricao={descricao}
      aberto={aberto}
      fechar={tentarFechar}
      largo="xl"
      rodape={
        <>
          <span className="mr-auto hidden text-xs text-muted-foreground @lg:inline sm:inline">Nada muda antes de você aplicar.</span>
          <Button variant="outline" onClick={tentarFechar}>Fechar</Button>
          {rodape}
        </>
      }
    >
      <div data-slot={slot} className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <PassosDoCopilot key={abertura} antes={antes} prompt={prompt} sobreOPrompt={sobreOPrompt} promptPronto={promptPronto} tituloDoCopiar={tituloDoCopiar}
          resposta={resposta} aoMudarResposta={aoMudarResposta} erro={erro} className="self-start" />
        <PreviaDoAssistente titulo={tituloDaPrevia} temResposta={!!resposta.trim()} vazio={vazio} erro={erro} avisos={avisos}>{children}</PreviaDoAssistente>
      </div>
    </Modal>
  );
}

// ---------- peças da prévia ----------

/** Um grupo de propostas do mesmo tipo: título, quantas, o que quer dizer e "marcar todas". */
export function GrupoDaPrevia({
  titulo, icone, total, marcadas, explicacao, aoMarcarTodas, children, slot, className,
}: {
  titulo: ReactNode; icone?: ReactNode; total?: number; marcadas?: number; explicacao?: ReactNode;
  /** Com isto, o grupo ganha o botão de marcar ou desmarcar todas. */
  aoMarcarTodas?: (ligado: boolean) => void;
  children: ReactNode; slot?: string; className?: string;
}) {
  const todas = total !== undefined && marcadas === total;
  return (
    <section data-slot={slot ?? "grupo-da-previa"} className={cn("min-w-0", className)}>
      <header className="mb-1.5 flex min-h-6 items-center gap-1.5 sem-selecao">
        {icone && <span className="text-muted-foreground [&_svg]:size-3.5">{icone}</span>}
        <h4 className="text-[13px] font-semibold tracking-tight">{titulo}</h4>
        {total !== undefined && (
          <span className="text-xs text-muted-foreground tabular-nums">{marcadas !== undefined && aoMarcarTodas ? `${marcadas} de ${total}` : total}</span>
        )}
        {aoMarcarTodas && total !== undefined && total > 1 && (
          <Button variant="ghost" size="sm" className="ml-auto h-6 px-1.5 text-xs text-muted-foreground" onClick={() => aoMarcarTodas(!todas)}>
            {todas ? "Desmarcar todas" : "Marcar todas"}
          </Button>
        )}
      </header>
      {explicacao && <p className="mb-2 text-xs leading-snug text-muted-foreground">{explicacao}</p>}
      <div className="flex flex-col gap-1.5">{children}</div>
    </section>
  );
}

/** Uma proposta com a caixa de marcar. Desmarcada, fica esmaecida: dá para ver o que não vai ser aplicado. */
export function ItemDaPrevia({
  marcado, aoMarcar, rotulo, desligado, slot = "proposta", children, className, ...resto
}: {
  marcado: boolean; aoMarcar: (ligado: boolean) => void;
  /** O que a caixa faz, para quem usa leitor de tela ("Aplicar: juntar ..."). */
  rotulo: string;
  desligado?: boolean; slot?: string; children: ReactNode; className?: string;
} & Record<`data-${string}`, string | undefined>) {
  return (
    <article data-slot={slot} data-marcado={marcado || undefined} {...resto}
      className={cn("flex gap-2.5 rounded-lg border bg-card px-3 py-2.5 transition-opacity", !marcado && "opacity-65", className)}>
      <Checkbox checked={marcado} disabled={desligado} onCheckedChange={(v) => aoMarcar(v === true)} className="mt-0.5" aria-label={rotulo} />
      <div className="min-w-0 flex-1">{children}</div>
    </article>
  );
}

/** O motivo que o Copilot deu, embaixo da proposta. */
export function MotivoDoCopilot({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p data-slot="motivo" className="mt-1.5 flex gap-1.5 text-xs leading-snug text-muted-foreground">
      <Sparkles className="mt-px size-3 shrink-0 text-primary/70" aria-hidden /> <span className="min-w-0">{children}</span>
    </p>
  );
}

/** Um conjunto de chaves marcadas, com as operações que a prévia usa. */
export function useMarcadas(iniciais: readonly string[] = []) {
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(() => new Set(iniciais));
  return {
    marcadas,
    tem: (chave: string) => marcadas.has(chave),
    definir: (chaves: readonly string[]) => setMarcadas(new Set(chaves)),
    alternar: (chave: string, ligado: boolean) =>
      setMarcadas((m) => {
        const n = new Set(m);
        if (ligado) n.add(chave);
        else n.delete(chave);
        return n;
      }),
    varias: (chaves: readonly string[], ligado: boolean) =>
      setMarcadas((m) => {
        const n = new Set(m);
        for (const c of chaves) if (ligado) n.add(c); else n.delete(c);
        return n;
      }),
  };
}

// ---------- gravar em várias tarefas de uma vez, com volta ----------

/**
 * Aplica uma mudança em cada tarefa (gravação comum, pelo Provider) e oferece um "Desfazer" só para o conjunto.
 * O desfazer devolve cada tarefa a como estava, e pula a que mudou de novo depois (para não passar por cima).
 * Tarefa em que a mudança não muda nada não é gravada. Devolve quantas foram gravadas e quantas falharam.
 */
export function useAplicarEmTarefas() {
  const { atualizarTarefa, dadosAtuais, toast } = useNexo();
  return async (mudancas: readonly { id: string; fn: (t: Tarefa) => Tarefa }[], texto: string) => {
    const feitas: { id: string; copia: Tarefa; rev: number }[] = [];
    let falhas = 0;
    for (const m of mudancas) {
      const antes = dadosAtuais()?.tarefas.find((x) => x.id === m.id);
      if (!antes) { falhas++; continue; }
      const copia = structuredClone(antes);
      let mudou = false;
      const depois = await atualizarTarefa(m.id, (t) => {
        const r = m.fn(t);
        mudou = r !== t;
        return r;
      });
      if (!depois) { falhas++; continue; }
      if (mudou) feitas.push({ id: m.id, copia, rev: depois.rev });
    }
    if (feitas.length)
      oferecerDesfazer(texto, async () => {
        let voltaram = 0;
        let mexidas = 0;
        for (const f of feitas) {
          const atual = dadosAtuais()?.tarefas.find((x) => x.id === f.id);
          if (!atual || atual.rev !== f.rev) { mexidas++; continue; }
          // devolve uma foto antiga: não repete em conflito, para não apagar a mudança de outro lugar
          if (await atualizarTarefa(f.id, (x) => ({ ...f.copia, rev: x.rev }), { repetir: false })) voltaram++;
        }
        if (mexidas) toast(mexidas === 1 ? "1 tarefa mudou depois disso e ficou como está. Desfaça nela à mão." : `${mexidas} tarefas mudaram depois disso e ficaram como estão. Desfaça nelas à mão.`, "erro");
        return voltaram > 0;
      });
    return { feitas: feitas.length, falhas };
  };
}
