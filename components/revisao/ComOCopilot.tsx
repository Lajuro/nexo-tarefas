"use client";

// A outra metade da Revisão (3.38): a semana vista de cima, com o Copilot. Mostra a última revisão guardada
// neste navegador (o que andou, o que emperrou e o que mudar) e o botão de fazer a próxima. A janela é a de
// components/assistentes/Revisao.tsx; aqui é só leitura.

import Link from "next/link";
import { ClipboardCopy, FileText, Lightbulb, Sparkles, TrendingUp, TriangleAlert } from "lucide-react";
import { useRevisaoDaSemana } from "@/components/assistente/useHabito";
import { pedirAssistente } from "@/components/assistentes/evento";
import { useNexo } from "@/components/Provider";
import { Secao, copiarTexto } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/popover";
import { textoDaRevisao, tituloDaRevisao } from "@/lib/revisao-semana";
import { dataCurta, dataRelativa } from "@/lib/tipos";

function Coluna({ titulo, icone, children, vazio }: { titulo: string; icone: React.ReactNode; children: React.ReactNode[]; vazio: string }) {
  return (
    <div className="min-w-0">
      <h4 className="flex items-center gap-1.5 text-[13px] font-semibold tracking-tight sem-selecao">
        <span className="text-muted-foreground [&_svg]:size-3.5">{icone}</span> {titulo}
        {children.length > 0 && <span className="text-xs font-normal text-muted-foreground tabular-nums">{children.length}</span>}
      </h4>
      {children.length ? <ul className="mt-2 flex flex-col gap-2.5">{children}</ul> : <p className="mt-2 text-xs text-muted-foreground">{vazio}</p>}
    </div>
  );
}

export function RevisaoComOCopilot() {
  const { dados, toast } = useNexo();
  const { revisao: r, haDias, guardar } = useRevisaoDaSemana();
  const tarefas = dados?.tarefas ?? [];
  const pagina = r?.paginaId ? dados?.paginas?.items.find((p) => p.id === r.paginaId && !p.arquivadaEm) : undefined;
  const tarefa = (id: string) => {
    const t = tarefas.find((x) => x.id === id);
    return t
      ? <Link href={`/tarefas/${t.id}`} className="font-medium underline-offset-4 outline-none hover:underline focus-visible:underline">{t.titulo}</Link>
      : <span className="text-muted-foreground">Tarefa que não existe mais</span>;
  };
  const copiar = async () => {
    if (!r) return;
    if (await copiarTexto(`${tituloDaRevisao(r)}\n\n${textoDaRevisao(r, tarefas)}`)) toast("Revisão copiada.");
    else toast("Não consegui copiar automaticamente.", "erro");
  };

  return (
    <Secao titulo="A semana com o Copilot" icone={<Sparkles />}
      acoes={
        <>
          {r && (
            <Dica texto="Copia a revisão em texto simples">
              <Button variant="ghost" size="sm" aria-label="Copiar a revisão" data-acao="copiar-revisao" onClick={copiar}><ClipboardCopy /> Copiar</Button>
            </Dica>
          )}
          {pagina && <Button asChild variant="ghost" size="sm"><Link href={`/paginas?p=${pagina.id}`} data-acao="abrir-pagina-da-revisao"><FileText /> Abrir a página</Link></Button>}
          <Button variant="outline" size="sm" data-acao="revisar-a-semana" onClick={() => pedirAssistente({ tipo: "revisao" })}>
            <Sparkles /> {r ? "Revisar de novo" : "Revisar a semana"}
          </Button>
        </>
      }>
      {!r ? (
        <p data-slot="revisao-guardada" data-vazia className="rounded-xl border border-dashed px-4 py-4 text-[13px] leading-relaxed text-muted-foreground">
          A passada tarefa por tarefa, acima, cuida de cada tarefa. Aqui a semana é vista de cima: o Copilot recebe o que aconteceu nos últimos sete dias e
          devolve <b className="font-medium text-foreground">o que andou, o que emperrou e o que vale mudar</b>. Nada muda nas tarefas sem você marcar.
        </p>
      ) : (
        <div data-slot="revisao-guardada" className="rounded-xl border bg-card shadow-xs">
          <div className="border-b px-4 py-3">
            <p className="text-xs text-muted-foreground">
              De {dataCurta(r.de)} a {dataCurta(r.ate)} · feita {dataRelativa(r.ate)}
              {haDias !== null && haDias >= 7 && <span className="text-alerta"> · já passou de uma semana</span>}
            </p>
            {r.resumo && <p className="mt-1.5 text-[13px] leading-relaxed texto-pre">{r.resumo}</p>}
          </div>
          <div className="grid gap-x-6 gap-y-5 px-4 py-4 md:grid-cols-3">
            <Coluna titulo="O que andou" icone={<TrendingUp />} vazio="Nada apontado.">
              {r.andou.map((a, i) => <li key={i} className="text-[13px] leading-snug">{tarefa(a.tarefaId)}<span className="mt-0.5 block text-muted-foreground">{a.oQue}</span></li>)}
            </Coluna>
            <Coluna titulo="O que emperrou" icone={<TriangleAlert />} vazio="Nada apontado.">
              {r.emperrou.map((e, i) => (
                <li key={i} className="text-[13px] leading-snug">
                  {tarefa(e.tarefaId)}
                  {e.porQue && <span className="mt-0.5 block text-muted-foreground">{e.porQue}</span>}
                  {e.sugestao && <span className="mt-1 block rounded-md bg-muted/60 px-2 py-1.5 text-xs leading-snug"><span className="text-muted-foreground">Para destravar: </span>{e.sugestao}</span>}
                </li>
              ))}
            </Coluna>
            <Coluna titulo="O que mudar" icone={<Lightbulb />} vazio="Nada apontado.">
              {r.mudar.map((m, i) => <li key={i} className="text-[13px] leading-snug"><span className="font-medium">{m.oQue}</span>{m.porQue && <span className="mt-0.5 block text-muted-foreground">{m.porQue}</span>}</li>)}
            </Coluna>
          </div>
          <div className="flex items-start gap-3 border-t px-4 py-2.5">
            <p className="min-w-0 flex-1 text-xs leading-snug text-muted-foreground texto-pre">
              {r.sobreOCombinado ? <><b className="font-medium text-foreground">Sobre o que você tinha combinado: </b>{r.sobreOCombinado}</> : "Guardada neste navegador por três semanas. O que está em “O que mudar” volta no prompt da próxima revisão."}
            </p>
            <Button variant="ghost" size="sm" className="shrink-0 text-muted-foreground" data-acao="esquecer-revisao"
              onClick={() => { guardar(null); toast(pagina ? "Revisão esquecida neste navegador. A página continua em Páginas." : "Revisão esquecida.", "info"); }}>
              Esquecer
            </Button>
          </div>
        </div>
      )}
    </Secao>
  );
}
