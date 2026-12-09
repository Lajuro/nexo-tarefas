"use client";

// Quebrar uma tarefa grande em tarefas menores, com o Copilot (3.35). O prompt leva a tarefa com os passos em
// aberto (com código); a resposta propõe de 2 a 8 tarefas menores, a ordem entre elas (dependências), que passos
// vão para cada uma e um "como fazer" de cada (o checklist). Na prévia dá para tirar uma parte e escolher se os
// passos mudam de tarefa e se a original passa a esperar as menores. As tarefas novas são criadas uma a uma; a
// original só muda depois de todas existirem.

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CornerDownRight, GitFork, ListChecks, Sparkles } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { PrazoTag, PrioBadge } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { CampoSwitch } from "@/components/ui/controles";
import { plural } from "@/lib/assistente";
import { passosAbertos } from "@/lib/tipos";
import { type ParteProposta, MIN_PARTES, lerQuebra, promptQuebrar, quebraDaTarefa } from "@/lib/quebrar";
import { GrupoDaPrevia, ItemDaPrevia, JanelaDoAssistente, useMarcadas } from "./Janela";

export function JanelaQuebrar({ aberto, fechar, tarefaId }: { aberto: boolean; fechar: () => void; tarefaId: string }) {
  const { dados, dadosAtuais, criarTarefa, atualizarTarefa, toast } = useNexo();
  const tarefa = dados?.tarefas.find((t) => t.id === tarefaId);
  // o prompt é montado ao abrir: os códigos dos passos valem enquanto os passos não mudam (a `ref` confere)
  const [prompt, setPrompt] = useState("");
  const [resposta, setResposta] = useState("");
  const [originalEspera, setOriginalEspera] = useState(true);
  const [moverPassos, setMoverPassos] = useState(true);
  const [aplicando, setAplicando] = useState(false);
  const marc = useMarcadas();

  useEffect(() => {
    if (!aberto) return;
    const d = dadosAtuais();
    const t = d?.tarefas.find((x) => x.id === tarefaId);
    setPrompt(d && t ? promptQuebrar(t, d.categorias.items.find((c) => c.id === t.categoriaId), { tarefas: d.tarefas, links: d.links.items }) : "");
    setResposta("");
    setOriginalEspera(true);
    setMoverPassos(true);
    marc.definir([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, tarefaId]);

  const leitura = useMemo(() => (tarefa && resposta.trim() ? lerQuebra(resposta, tarefa, prompt) : null), [tarefa, resposta, prompt]);
  function mudarResposta(texto: string) {
    setResposta(texto);
    const t = dadosAtuais()?.tarefas.find((x) => x.id === tarefaId);
    const l = t && texto.trim() ? lerQuebra(texto, t, prompt) : null;
    marc.definir(l?.ok ? l.partes.map((p) => p.chave) : []);
  }

  if (!tarefa) return null;
  const partes = leitura?.ok ? leitura.partes : [];
  const escolhidas = partes.filter((p) => marc.tem(p.chave));
  const numero = new Map(partes.map((p, i) => [p.chave, i + 1]));
  const passosQueMudam = escolhidas.reduce((n, p) => n + p.passos.length, 0);
  const abertos = passosAbertos(tarefa).length;
  const pode = escolhidas.length >= MIN_PARTES;

  async function aplicar() {
    if (!leitura?.ok || !pode || aplicando) return;
    const original = dadosAtuais()?.tarefas.find((x) => x.id === tarefaId);
    if (!original) return;
    setAplicando(true);
    const r = quebraDaTarefa(original, leitura, { partes: escolhidas.map((p) => p.chave), originalEspera, moverPassos });
    let criadas = 0;
    for (const nova of r.novas) {
      if (!(await criarTarefa(nova))) break;
      criadas++;
    }
    if (criadas < r.novas.length) {
      setAplicando(false);
      toast(
        criadas
          ? `Só ${plural(criadas, "tarefa foi criada", "tarefas foram criadas")} antes de uma gravação falhar. A tarefa original não mudou; exclua ${criadas === 1 ? "a que foi criada" : "as que foram criadas"} e tente de novo.`
          : "Não consegui criar as tarefas. Nada mudou.",
        "erro",
      );
      return;
    }
    const salva = await atualizarTarefa(original.id, r.naOriginal);
    setAplicando(false);
    if (!salva) {
      toast("As tarefas menores foram criadas, mas a original não pôde ser gravada: os passos continuam nela. Confira as duas pontas.", "erro");
      return;
    }
    toast(`${plural(r.novas.length, "tarefa criada", "tarefas criadas")}${r.movidos ? `, ${plural(r.movidos, "passo mudou de tarefa", "passos mudaram de tarefa")}` : ""}. Os links estão no registro novo da linha do tempo.`, "ok");
    fechar();
  }

  return (
    <JanelaDoAssistente
      aberto={aberto} fechar={fechar} slot="quebrar-tarefa"
      titulo="Quebrar em tarefas menores"
      descricao={<>Para quando <b className="font-medium text-foreground">{tarefa.titulo}</b> ficou grande demais para andar. O Copilot propõe pedaços que dão para terminar, na ordem certa.</>}
      prompt={prompt}
      sobreOPrompt={`Leva a tarefa inteira${abertos ? ` e ${plural(abertos, "passo em aberto", "passos em aberto")}` : ""}`}
      resposta={resposta} aoMudarResposta={mudarResposta}
      tituloDaPrevia="As tarefas que o Copilot propõe"
      vazio={<>Cole a resposta ao lado. Cada tarefa proposta aparece aqui com a ordem, os passos que iriam para ela e um "como fazer". Nada é criado antes de você conferir.</>}
      erro={leitura && !leitura.ok ? leitura.erro : undefined}
      avisos={leitura?.avisos}
      rodape={
        <Button data-slot="aplicar-quebra" disabled={!pode || aplicando} onClick={aplicar}>
          <GitFork /> {pode ? `Criar ${escolhidas.length} tarefas` : "Criar tarefas"}
        </Button>
      }
    >
      {leitura?.ok && (
        <>
          {leitura.porQue && <p data-slot="logica-da-quebra" className="rounded-xl bg-primary/8 px-3.5 py-3 text-[13px] leading-relaxed texto-pre">{leitura.porQue}</p>}
          <GrupoDaPrevia slot="partes-da-quebra" titulo="Tarefas menores" icone={<GitFork />} total={partes.length} marcadas={escolhidas.length}
            aoMarcarTodas={(v) => marc.varias(partes.map((p) => p.chave), v)}
            explicacao="Nascem em A fazer, na mesma categoria e com as mesmas tags da original.">
            {partes.map((p) => (
              <Parte key={p.chave} p={p} n={numero.get(p.chave)!} marcado={marc.tem(p.chave)} aoMarcar={(v) => marc.alternar(p.chave, v)}
                dependeDe={p.dependeDe.filter((k) => marc.tem(k)).map((k) => ({ n: numero.get(k)!, titulo: partes.find((x) => x.chave === k)?.titulo ?? "" }))}
                moverPassos={moverPassos} />
            ))}
          </GrupoDaPrevia>
          {!pode && <p role="status" className="text-xs text-alerta">Quebrar pede pelo menos {MIN_PARTES} tarefas marcadas.</p>}

          <section data-slot="opcoes-da-quebra" className="flex flex-col gap-2.5 rounded-lg bg-muted/60 px-3 py-3">
            <h4 className="text-[13px] font-semibold tracking-tight sem-selecao">Na tarefa original</h4>
            <CampoSwitch marcado={originalEspera} aoMudar={setOriginalEspera}>
              <span className="text-foreground">Ela passa a esperar as menores.</span> Fica marcada como dependente delas, e destrava quando todas terminarem.
            </CampoSwitch>
            {partes.some((p) => p.passos.length > 0) && (
              <CampoSwitch marcado={moverPassos} aoMudar={setMoverPassos}>
                <span className="text-foreground">Os passos mudam de tarefa.</span>{" "}
                {moverPassos
                  ? passosQueMudam ? `${plural(passosQueMudam, "passo sai", "passos saem")} daqui e ${passosQueMudam === 1 ? "vai" : "vão"} para a tarefa menor. Na linha do tempo fica anotado para onde foi.` : "Nenhuma das tarefas marcadas leva passo."
                  : "Todos os passos em aberto continuam na original."}
              </CampoSwitch>
            )}
            {leitura.ficaNaOriginal && (
              <p data-slot="fica-na-original" className="flex gap-1.5 text-xs leading-snug text-muted-foreground">
                <Sparkles className="mt-px size-3 shrink-0 text-primary/70" aria-hidden /> <span><span className="font-medium text-foreground">O que continua nela: </span>{leitura.ficaNaOriginal}</span>
              </p>
            )}
          </section>
        </>
      )}
    </JanelaDoAssistente>
  );
}

function Parte({
  p, n, marcado, aoMarcar, dependeDe, moverPassos,
}: {
  p: ParteProposta; n: number; marcado: boolean; aoMarcar: (v: boolean) => void; dependeDe: { n: number; titulo: string }[]; moverPassos: boolean;
}) {
  return (
    <ItemDaPrevia slot="parte" marcado={marcado} aoMarcar={aoMarcar} rotulo={`Criar a tarefa: ${p.titulo}`}>
      <div className="flex items-start gap-2">
        <span className="mt-px inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums sem-selecao">{n}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] leading-snug font-semibold">{p.titulo}</p>
          {p.descricao && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground texto-pre">{p.descricao}</p>}
        </div>
        <PrioBadge p={p.prioridade} className="shrink-0" />
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 pl-7 text-xs text-muted-foreground">
        {p.prazo && <PrazoTag prazo={p.prazo} />}
        {!!dependeDe.length && (
          <span data-slot="depende-de" className="inline-flex items-center gap-1">
            <CornerDownRight className="size-3" aria-hidden /> Depois de {dependeDe.map((d) => d.n).join(" e ")}
            <span className="sr-only">: {dependeDe.map((d) => d.titulo).join(", ")}</span>
          </span>
        )}
      </div>
      {!!p.passos.length && (
        <div data-slot="passos-da-parte" className="mt-2 pl-7">
          <p className="mb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase sem-selecao">{moverPassos ? "Passos que vêm da original" : "Passos ligados (ficam na original)"}</p>
          <ul className="flex flex-col gap-0.5">
            {p.passos.map((x) => (
              <li key={x.passoId} className="flex gap-1.5 text-xs leading-snug"><ArrowRight className="mt-0.5 size-3 shrink-0 text-muted-foreground" aria-hidden /> {x.texto}</li>
            ))}
          </ul>
        </div>
      )}
      {!!p.comoFazer.length && (
        <div data-slot="como-fazer" className="mt-2 pl-7">
          <p className="mb-1 flex items-center gap-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase sem-selecao"><ListChecks className="size-3" aria-hidden /> Como fazer (vira o checklist)</p>
          <ol className="flex list-decimal flex-col gap-0.5 pl-4 text-xs leading-snug marker:text-muted-foreground">
            {p.comoFazer.map((x, i) => <li key={i}>{x}</li>)}
          </ol>
        </div>
      )}
    </ItemDaPrevia>
  );
}
