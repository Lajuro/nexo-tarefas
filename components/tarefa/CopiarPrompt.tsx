"use client";

// Copiar um prompt para o Copilot respeitando quanto o Copilot do usuário aceita por mensagem (3.28), e colar a
// resposta de volta sem clicar no campo. Todo prompt do app que vai para o Copilot usa estas peças.

import { type ReactNode, useEffect, useMemo, useState } from "react";
import { ClipboardPaste, TriangleAlert } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { copiarTexto } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { Seletor } from "@/components/ui/select";
import { LIMITE_PADRAO, LIMITES_DO_COPILOT, type LimiteDoCopilot, nomeDoLimite, normalizarLimite, partesDoPrompt } from "@/lib/copilot";
import { usePref } from "@/lib/preferencias";
import { cn } from "@/lib/utils";
import { IconeCopiar, useCopiado } from "./Copilot";

/** Quanto o Copilot deste usuário aceita por mensagem (preferência do navegador; 0 = sem limite). */
export function useLimiteDoCopilot() {
  const [bruto, mudar] = usePref<number>("limiteCopilot", LIMITE_PADRAO);
  return [normalizarLimite(bruto), (l: LimiteDoCopilot) => mudar(l)] as const;
}

const OPCOES = LIMITES_DO_COPILOT.map((l) => ({ valor: String(l), rotulo: nomeDoLimite(l) }));

/** O seletor do teto, pequeno, para ficar junto do aviso de que o prompt vai em partes. */
export function LimiteDoCopilot({ className }: { className?: string }) {
  const [limite, mudar] = useLimiteDoCopilot();
  return (
    <span data-slot="limite-copilot" className={cn("inline-flex items-center gap-1.5 text-xs text-muted-foreground", className)}>
      O seu Copilot aceita
      <Seletor size="sm" aria-label="Quanto o seu Copilot aceita por mensagem" valor={String(limite)}
        aoMudar={(v) => mudar(normalizarLimite(Number(v)))} opcoes={OPCOES} className="h-7 w-auto gap-1 px-2 text-xs" />
    </span>
  );
}

/**
 * O botão de copiar o prompt. Se o prompt cabe no que o Copilot aceita, é um botão só (como sempre foi); se não
 * cabe, vira uma parte por botão, com o aviso de como colar e o seletor do limite. `aoCopiar` é chamado a cada
 * cópia, com a parte; `aoFalhar`, quando o navegador não deixou copiar. `extra` fica ao lado dos botões.
 */
export function CopiarPrompt({
  prompt, aoCopiar, aoFalhar, rotulo = "Copiar prompt", slot, mostrarTamanho = true, avisar = true, extra, variante = "default", className,
}: {
  prompt: string; aoCopiar?: (parte: number, total: number) => void; aoFalhar?: () => void; rotulo?: string; slot?: string;
  mostrarTamanho?: boolean; avisar?: boolean; extra?: ReactNode; variante?: "default" | "outline"; className?: string;
}) {
  const { toast } = useNexo();
  const [limite] = useLimiteDoCopilot();
  const partes = useMemo(() => partesDoPrompt(prompt, limite), [prompt, limite]);
  const [copiadas, setCopiadas] = useState<number[]>([]);
  const [copiado, marcarCopiado] = useCopiado();
  useEffect(() => setCopiadas([]), [prompt, limite]);

  const copiar = async (i: number) => {
    if (!(await copiarTexto(partes[i]))) {
      toast("Não consegui copiar automaticamente. Abra o prompt e copie à mão.", "erro");
      aoFalhar?.();
      return;
    }
    setCopiadas((c) => (c.includes(i) ? c : [...c, i]));
    if (partes.length === 1) {
      marcarCopiado();
      if (avisar) toast("Prompt copiado. Agora cole no Copilot.");
    } else
      toast(i === partes.length - 1 ? `Parte ${i + 1} de ${partes.length} copiada: é a última. Depois dela, o Copilot responde.` : `Parte ${i + 1} de ${partes.length} copiada. Cole no Copilot e espere ele dizer que recebeu.`, "info");
    aoCopiar?.(i, partes.length);
  };

  const tamanho = mostrarTamanho && (
    <span data-slot="tamanho-prompt" className="ml-auto font-mono text-xs text-muted-foreground tabular-nums">{prompt.length.toLocaleString("pt-BR")} caracteres</span>
  );

  if (partes.length === 1)
    return (
      <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2", className)}>
        <Button data-slot={slot} variant={variante} onClick={() => copiar(0)}><IconeCopiar copiado={copiado} /> {rotulo}</Button>
        {extra}
        {tamanho}
      </div>
    );
  return (
    <div data-slot="prompt-em-partes" data-partes={partes.length} className={cn("flex flex-col gap-2", className)}>
      <p className="flex gap-1.5 text-xs leading-snug text-alerta">
        <TriangleAlert className="mt-px size-3.5 shrink-0" />
        <span>
          Este prompt passa do que o seu Copilot aceita numa mensagem: vai em {partes.length} partes. Cole uma de cada vez, na ordem, e espere o
          Copilot dizer que recebeu antes da próxima. Só a última pede a resposta.
        </span>
      </p>
      <LimiteDoCopilot />
      <div className="flex flex-wrap items-center gap-2">
        {partes.map((_, i) => (
          <Button key={i} data-slot={i === 0 ? slot : undefined} data-parte={i + 1} data-copiada={copiadas.includes(i) || undefined}
            variant={i === copiadas.length && !copiadas.includes(i) ? "default" : "outline"} onClick={() => copiar(i)}>
            <IconeCopiar copiado={copiadas.includes(i)} /> {i === 0 ? `${rotulo}: parte 1` : `Parte ${i + 1}`}
          </Button>
        ))}
        {extra}
        {tamanho}
      </div>
    </div>
  );
}

/** A área de transferência ainda tem o prompt (ou uma parte dele), não a resposta do Copilot. */
export function aindaEhOPrompt(colado: string, prompt?: string) {
  const t = colado.trim();
  if (/^(Vou mandar um pedido em \d+ partes|Parte \d+ de \d+)/.test(t)) return true;
  return !!prompt && t.length > 0 && prompt.trim().startsWith(t.slice(0, 200));
}

/**
 * "Colar o que copiei": traz a resposta da área de transferência para o campo, sem precisar clicar nele.
 * Com `prompt`, recusa colar o próprio prompt (o usuário copiou e voltou antes de copiar a resposta).
 */
export function ColarDoCopilot({ aoColar, prompt, className }: { aoColar: (texto: string) => void; prompt?: string; className?: string }) {
  const { toast } = useNexo();
  return (
    <Button variant="ghost" size="sm" data-slot="colar-do-copilot" className={cn("h-6 px-2 text-xs", className)}
      onClick={async () => {
        try {
          const lido = await navigator.clipboard.readText();
          if (aindaEhOPrompt(lido, prompt)) toast("O que está copiado ainda é o prompt. No Copilot, copie a resposta dele (o botão de copiar embaixo da resposta) e tente de novo.", "info");
          else if (lido.trim()) aoColar(lido);
          else toast("A área de transferência está vazia. Copie a resposta no Copilot (o botão de copiar dele) e tente de novo.", "info");
        } catch {
          toast("O navegador não deixou ler a área de transferência. Clique no campo e cole com Ctrl V.", "info");
        }
      }}>
      <ClipboardPaste /> Colar o que copiei
    </Button>
  );
}
