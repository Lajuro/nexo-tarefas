"use client";

// Limpar pendências com o Copilot (3.35). O prompt leva os passos em aberto (de uma tarefa, de algumas ou de
// todas) com um código cada; a resposta propõe juntar os repetidos, reescrever os confusos, descartar os que
// não fazem mais sentido e concluir os que o histórico diz que já foram feitos. Aqui é a prévia: cada proposta
// com a caixa de marcar e o motivo. Só o que ficar marcado é aplicado, numa gravação por tarefa, com desfazer.

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CircleCheck, CircleSlash, Merge, PencilLine, Sparkles } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { plural } from "@/lib/assistente";
import {
  type AcaoDaLimpeza, GRUPOS_DA_LIMPEZA, type PassoParaLimpar, type PromptDaLimpeza, type TipoDeAcao,
  comLimpeza, lerLimpeza, marcadaDeInicio, promptLimpeza, resumoDaLimpeza,
} from "@/lib/limpeza";
import { dataCurta } from "@/lib/tipos";
import { GrupoDaPrevia, ItemDaPrevia, JanelaDoAssistente, MotivoDoCopilot, useAplicarEmTarefas, useMarcadas } from "./Janela";

const ICONE: Record<TipoDeAcao, React.ReactNode> = {
  juntar: <Merge />,
  reescrever: <PencilLine />,
  feito: <CircleCheck />,
  descartar: <CircleSlash />,
};

/** O que cada tipo de proposta faz, para o rótulo da caixa de marcar. */
const VERBO: Record<TipoDeAcao, string> = { juntar: "Juntar", reescrever: "Reescrever", feito: "Concluir", descartar: "Descartar" };

export function JanelaLimpar({ aberto, fechar, tarefaIds }: { aberto: boolean; fechar: () => void; tarefaIds?: readonly string[] }) {
  const { dados, dadosAtuais, toast } = useNexo();
  const aplicarEmTarefas = useAplicarEmTarefas();
  // a foto dos passos é tirada ao abrir: os códigos do prompt valem enquanto a janela está aberta
  const [base, setBase] = useState<PromptDaLimpeza | null>(null);
  const [resposta, setResposta] = useState("");
  const [textos, setTextos] = useState<Record<string, string>>({});
  const [aplicando, setAplicando] = useState(false);
  const marc = useMarcadas();
  const ids = tarefaIds?.join(",") ?? "";

  useEffect(() => {
    if (!aberto) return;
    const d = dadosAtuais();
    const quais = ids ? new Set(ids.split(",")) : null;
    const tarefas = (d?.tarefas ?? []).filter((t) => !quais || quais.has(t.id));
    setBase(promptLimpeza(tarefas, d?.categorias.items ?? []));
    setResposta("");
    setTextos({});
    marc.definir([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, ids]);

  const tarefasDeAgora = dados?.tarefas;
  const leitura = useMemo(
    () => (base && resposta.trim() ? lerLimpeza(resposta, base.faxina, tarefasDeAgora ?? [], base.prompt) : null),
    [base, resposta, tarefasDeAgora],
  );

  function mudarResposta(texto: string) {
    setResposta(texto);
    const l = base && texto.trim() ? lerLimpeza(texto, base.faxina, dadosAtuais()?.tarefas ?? [], base.prompt) : null;
    marc.definir(l?.ok ? l.acoes.filter(marcadaDeInicio).map((a) => a.chave) : []);
    setTextos({});
  }

  const acoes = leitura?.ok ? leitura.acoes : [];
  const escolhidas = acoes.filter((a) => marc.tem(a.chave));
  const passos = base?.faxina.passos.length ?? 0;
  const variasTarefas = (base?.faxina.tarefas.length ?? 0) > 1;

  async function aplicar() {
    if (!escolhidas.length || aplicando) return;
    setAplicando(true);
    const porTarefa = new Map<string, AcaoDaLimpeza[]>();
    for (const a of escolhidas) porTarefa.set(a.passo.tarefa.id, [...(porTarefa.get(a.passo.tarefa.id) ?? []), a]);
    const r = await aplicarEmTarefas(
      [...porTarefa].map(([id, lista]) => ({ id, fn: (t) => comLimpeza(t, lista, textos) })),
      `Pendências limpas: ${resumoDaLimpeza(escolhidas)}.`,
    );
    setAplicando(false);
    if (r.falhas) toast(r.falhas === 1 ? "Uma tarefa não pôde ser gravada. As propostas dela continuam aqui." : `${r.falhas} tarefas não puderam ser gravadas.`, "erro");
    else if (!r.feitas) toast("Nada mudou: os passos já estavam assim.", "info");
    if (!r.falhas) fechar();
  }

  return (
    <JanelaDoAssistente
      aberto={aberto} fechar={fechar} slot="limpar-pendencias"
      titulo="Limpar pendências com o Copilot"
      descricao={passos
        ? `${plural(passos, "passo em aberto", "passos em aberto")}${variasTarefas ? ` em ${base!.faxina.tarefas.length} tarefas` : base?.faxina.tarefas[0] ? ` de "${base.faxina.tarefas[0].tarefa.titulo}"` : ""}. O Copilot procura repetição, texto confuso e o que já foi feito.`
        : "O Copilot procura repetição, texto confuso e o que já foi feito."}
      prompt={base?.prompt ?? ""} promptPronto={passos > 0}
      sobreOPrompt={passos ? `Leva os ${passos === 1 ? "1 passo" : `${passos} passos`} e o histórico de cada tarefa` : "Não há passos em aberto para limpar aqui."}
      resposta={resposta} aoMudarResposta={mudarResposta}
      tituloDaPrevia="O que o Copilot propõe"
      vazio={passos
        ? <>Cole a resposta ao lado. Cada proposta aparece aqui com o motivo, e você marca só as que quer. <b className="font-medium text-foreground">Juntar</b> e <b className="font-medium text-foreground">reescrever</b> já vêm marcadas; <b className="font-medium text-foreground">concluir</b> e <b className="font-medium text-foreground">descartar</b>, não.</>
        : "Não há passos em aberto para limpar aqui."}
      erro={leitura && !leitura.ok ? leitura.erro : undefined}
      avisos={leitura?.avisos}
      rodape={
        <Button data-slot="aplicar-limpeza" disabled={!escolhidas.length || aplicando} onClick={aplicar}>
          <Sparkles /> {escolhidas.length ? `Aplicar ${plural(escolhidas.length, "mudança", "mudanças")}` : "Aplicar"}
        </Button>
      }
    >
      {leitura?.ok && !acoes.length && (
        <p data-slot="limpeza-em-ordem" className="flex items-start gap-2 rounded-xl border border-sucesso/35 bg-sucesso/8 px-3.5 py-3 text-[13px] leading-snug">
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-sucesso" /> O Copilot não achou nada para mudar: as pendências estão em ordem.
        </p>
      )}
      {GRUPOS_DA_LIMPEZA.map((g) => {
        const doGrupo = acoes.filter((a) => a.tipo === g.tipo);
        if (!doGrupo.length) return null;
        return (
          <GrupoDaPrevia key={g.tipo} slot="grupo-da-limpeza" titulo={g.titulo} icone={ICONE[g.tipo]} explicacao={g.explicacao}
            total={doGrupo.length} marcadas={doGrupo.filter((a) => marc.tem(a.chave)).length}
            aoMarcarTodas={(ligado) => marc.varias(doGrupo.map((a) => a.chave), ligado)}>
            {doGrupo.map((a) => (
              <ItemDaPrevia key={a.chave} data-tipo={a.tipo} marcado={marc.tem(a.chave)} aoMarcar={(v) => marc.alternar(a.chave, v)}
                rotulo={`${VERBO[a.tipo]}: ${a.passo.passo.texto}`}>
                {variasTarefas && <p className="mb-1 truncate text-xs text-muted-foreground">{a.passo.tarefa.titulo}</p>}
                {a.tipo === "juntar" && (
                  <>
                    <LinhaDoPasso p={a.passo} rotulo="Fica" />
                    <ul className="mt-1.5 flex flex-col gap-1 border-l-2 border-border pl-2.5">
                      {a.saem.map((s) => <li key={s.codigo}><LinhaDoPasso p={s} rotulo="Sai" riscado /></li>)}
                    </ul>
                  </>
                )}
                {a.tipo === "reescrever" && (
                  <>
                    <p className="text-xs leading-snug text-muted-foreground line-through decoration-muted-foreground/50">{a.passo.passo.texto}</p>
                    <div className="mt-1.5 flex items-start gap-1.5">
                      <ArrowRight className="mt-2 size-3.5 shrink-0 text-primary" aria-hidden />
                      <Textarea rows={1} value={textos[a.chave] ?? a.texto} aria-label="Texto novo do passo" data-slot="texto-novo-do-passo"
                        className="min-h-8 text-[13px]" onChange={(e) => setTextos((x) => ({ ...x, [a.chave]: e.target.value.replace(/\n/g, " ") }))} />
                    </div>
                  </>
                )}
                {(a.tipo === "feito" || a.tipo === "descartar") && <LinhaDoPasso p={a.passo} />}
                <MotivoDoCopilot>{a.motivo}</MotivoDoCopilot>
              </ItemDaPrevia>
            ))}
          </GrupoDaPrevia>
        );
      })}
      {leitura?.ok && leitura.observacoes && (
        <GrupoDaPrevia titulo="Observações do Copilot" slot="observacoes-da-limpeza">
          <p className="rounded-lg bg-muted/60 px-3 py-2.5 text-[13px] leading-relaxed texto-pre">{leitura.observacoes}</p>
        </GrupoDaPrevia>
      )}
    </JanelaDoAssistente>
  );
}

/** Um passo na prévia: o texto e, embaixo, de quem é e para quando. */
function LinhaDoPasso({ p, rotulo, riscado }: { p: PassoParaLimpar; rotulo?: string; riscado?: boolean }) {
  const meta = [p.passo.responsavel, p.passo.prazo ? `até ${dataCurta(p.passo.prazo)}` : "", p.registro.titulo].filter(Boolean).join(" · ");
  return (
    <div className="min-w-0">
      <p className={riscado ? "text-[13px] leading-snug text-muted-foreground line-through decoration-muted-foreground/50" : "text-[13px] leading-snug font-medium"}>
        {rotulo && <span className="mr-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase no-underline">{rotulo}</span>}
        {p.passo.texto}
      </p>
      {meta && <p className="mt-0.5 truncate text-xs text-muted-foreground">{meta}</p>}
    </div>
  );
}
