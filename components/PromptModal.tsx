"use client";

import { type ReactNode, useEffect, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Modal } from "./comum";
import { useFecharComCuidado } from "./Raiz";
import { BlocoCopilot, PassoCopilot } from "./tarefa/Copilot";
import { ColarDoCopilot, CopiarPrompt } from "./tarefa/CopiarPrompt";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/diversos";

/**
 * Fluxo genérico do Copilot: 1) copiar o prompt pronto, 2) colar a resposta de volta
 * (o passo 2 só aparece quando a tela guarda a resposta, via `aoSalvarResposta`).
 * `analisar` (3.26) mostra embaixo do campo o que foi reconhecido na resposta e pode impedir de guardar
 * (uma resposta cortada, por exemplo). `antes` (3.30) vai acima dos passos: o que a pessoa escolhe para montar o
 * prompt (o foco de uma melhoria, a descrição de um prompt a criar).
 */
export function PromptModal({
  aberto, fechar, titulo, prompt, explicacao, aoSalvarResposta, rotuloSalvar = "Salvar resposta", analisar,
  placeholder = "Cole a resposta inteira aqui...", className, antes,
}: {
  aberto: boolean; fechar: () => void; titulo: string; prompt: string; explicacao?: ReactNode;
  aoSalvarResposta?: (texto: string) => Promise<unknown> | void; rotuloSalvar?: string;
  analisar?: (resposta: string) => { podeSalvar: boolean; conteudo: ReactNode };
  placeholder?: string; className?: string; antes?: ReactNode;
}) {
  const [resposta, setResposta] = useState("");
  const [verPrompt, setVerPrompt] = useState(false);
  const [jaCopiou, setJaCopiou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const analise = useMemo(() => (analisar && resposta.trim() ? analisar(resposta) : null), [analisar, resposta]);
  const podeSalvar = !!resposta.trim() && (analise ? analise.podeSalvar : true);

  useEffect(() => {
    if (aberto) {
      setResposta("");
      setVerPrompt(false);
      setJaCopiou(false);
      setSalvando(false);
    }
  }, [aberto]);

  const salvar = async () => {
    if (!aoSalvarResposta || !podeSalvar || salvando) return;
    setSalvando(true);
    const r = await aoSalvarResposta(resposta.trim());
    setSalvando(false);
    // Se a gravação falhou (o Provider devolve null e já avisa), a janela fica aberta para não perder o texto colado.
    if (r === null || r === false) return;
    fechar();
  };

  // Resposta colada e ainda não guardada: pergunta antes de fechar.
  const tentarFechar = useFecharComCuidado(aberto && !!aoSalvarResposta && !!resposta.trim(), fechar);

  return (
    <Modal
      titulo={titulo}
      descricao={explicacao}
      aberto={aberto}
      fechar={tentarFechar}
      className={className ?? "max-w-[720px]"}
      rodape={
        <>
          <Button variant="outline" onClick={tentarFechar}>Fechar</Button>
          {aoSalvarResposta && (
            <Button disabled={!podeSalvar || salvando} onClick={salvar} data-slot="salvar-resposta">
              {salvando ? "Salvando..." : rotuloSalvar}
            </Button>
          )}
        </>
      }
    >
      {antes}
      <BlocoCopilot titulo="Copilot" descricao="O Nexo monta o prompt com o contexto. Você só copia e cola.">
        <PassoCopilot n={1} titulo="Copie o prompt e cole no Copilot" feito={jaCopiou}>
          <Collapsible open={verPrompt} onOpenChange={setVerPrompt}>
            <CopiarPrompt prompt={prompt} aoCopiar={(i, n) => i === n - 1 && setJaCopiou(true)} aoFalhar={() => setVerPrompt(true)}
              extra={
                <CollapsibleTrigger asChild>
                  <Button variant="ghost" className="group/ver">
                    <ChevronRight className="transition-transform duration-200 group-data-[state=open]/ver:rotate-90" />
                    {verPrompt ? "Esconder prompt" : "Ver prompt"}
                  </Button>
                </CollapsibleTrigger>
              } />
            <CollapsibleContent>
              <pre data-slot="previa-prompt" tabIndex={0}
                className="mt-2.5 max-h-64 overflow-auto rounded-lg border bg-card p-3 font-mono text-[11.5px] leading-relaxed text-muted-foreground outline-none texto-pre focus-visible:ring-[3px] focus-visible:ring-ring/25 dark:bg-input/20">
                {prompt}
              </pre>
            </CollapsibleContent>
          </Collapsible>
        </PassoCopilot>

        {aoSalvarResposta ? (
          <PassoCopilot n={2} titulo="Cole aqui a resposta do Copilot" feito={!!resposta.trim()} ultimo
            acao={<ColarDoCopilot prompt={prompt} aoColar={setResposta} />}>
            <Textarea
              rows={9}
              value={resposta}
              onChange={(e) => setResposta(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  salvar();
                }
              }}
              placeholder={placeholder}
              aria-label="Resposta do Copilot"
              // com a prévia embaixo, o campo fica mais baixo para ela aparecer sem rolar (3.26)
              className={analisar ? "max-h-[26vh] min-h-32" : "max-h-[44vh] min-h-40"}
            />
            {analise && <div data-slot="analise-resposta" className="mt-2.5">{analise.conteudo}</div>}
          </PassoCopilot>
        ) : (
          <PassoCopilot n={2} titulo="Use a resposta direto no Copilot" ultimo>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Essa resposta não precisa voltar para o Nexo. Se quiser guardar algum trecho, cole nas anotações de um registro da tarefa.
            </p>
          </PassoCopilot>
        )}
      </BlocoCopilot>
    </Modal>
  );
}
