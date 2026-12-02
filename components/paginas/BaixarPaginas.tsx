"use client";

// Baixar páginas em PDF ou HTML (3.29): uma página, ou várias escolhidas na árvore (marcar uma página marca as de
// dentro, como uma pasta), num arquivo só ou um arquivo por página dentro de um .zip.
//
// O navegador desenha os diagramas (o Mermaid precisa de uma tela) e manda só os ids, as opções e os desenhos;
// o servidor lê as páginas e monta o HTML (lib/exportar-paginas.ts). O PDF (3.30.1) sai desse HTML pela janela de
// imprimir do próprio navegador ("Salvar como PDF"), sem programa nenhum por fora. Um PDF por página vira uma fila:
// a janela de imprimir abre uma vez para cada página, a cada clique (o navegador só abre a janela com um clique).
//
// Aberta por pedirBaixarPaginas(ids) (components/paginas/baixar.ts) de qualquer menu de página; baixar uma página
// só não abre a janela (useBaixarPaginas).

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, CornerDownRight, Download, FileCode2, FileText, Loader2, Printer } from "lucide-react";
import { Modal } from "@/components/comum";
import { useNexo } from "@/components/Provider";
import { Button } from "@/components/ui/button";
import { CampoSwitch, Checkbox, Segmentado } from "@/components/ui/controles";
import { Input } from "@/components/ui/input";
import { type FormatoDeExportacao, nomeDeArquivo, nomeDoZip, paginasParaBaixar, tituloDoConjunto } from "@/lib/exportar-paginas";
import { diagramasDoMarkdown } from "@/lib/mermaid";
import { descendentes, emOrdemDeLeitura, montarArvore, nomeDaPagina } from "@/lib/paginas";
import { cn } from "@/lib/utils";
import { baixarPaginas } from "./baixar";
import { IconePagina } from "./pecas";

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function JanelaBaixarPaginas() {
  const { dados, toast } = useNexo();
  const [aberta, setAberta] = useState(false);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [pedidas, setPedidas] = useState<string[]>([]);
  const [formato, setFormato] = useState<FormatoDeExportacao>("pdf");
  const [juntar, setJuntar] = useState(true);
  const [indice, setIndice] = useState(true);
  const [detalhes, setDetalhes] = useState(true);
  const [filtro, setFiltro] = useState("");
  const [baixando, setBaixando] = useState(false);
  // um PDF por página: as páginas da fila, na ordem, e as que já tiveram a janela de imprimir aberta
  const [fila, setFila] = useState<string[] | null>(null);
  const [feitos, setFeitos] = useState<Set<string>>(new Set());

  useEffect(() => {
    const abrir = (e: Event) => {
      const ids = ((e as CustomEvent<string[]>).detail || []).filter((x) => typeof x === "string");
      setPedidas(ids);
      setMarcadas(new Set(ids));
      setFiltro("");
      setFila(null);
      setFeitos(new Set());
      setAberta(true);
    };
    window.addEventListener("nexo:baixar-paginas", abrir);
    return () => window.removeEventListener("nexo:baixar-paginas", abrir);
  }, []);

  const todas = useMemo(() => dados?.paginas?.items ?? [], [dados?.paginas?.items]);
  // as arquivadas só aparecem se vieram no pedido (o menu de uma arquivada)
  const visiveis = useMemo(() => todas.filter((p) => !p.arquivadaEm || pedidas.includes(p.id)), [todas, pedidas]);
  const nos = useMemo(() => emOrdemDeLeitura(montarArvore(visiveis)), [visiveis]);
  const dentroDe = useMemo(() => new Map(nos.map((n) => [n.pagina.id, [...descendentes(visiveis, n.pagina.id)]])), [nos, visiveis]);

  const mostrados = useMemo(() => {
    const f = semAcento(filtro.trim());
    if (!f) return nos;
    // quem casa, e as mães de quem casa (para saber onde fica)
    const ficam = new Set<string>();
    for (const n of nos) {
      if (!semAcento(nomeDaPagina(n.pagina)).includes(f)) continue;
      ficam.add(n.pagina.id);
      for (const [id, dentro] of dentroDe) if (dentro.includes(n.pagina.id)) ficam.add(id);
    }
    return nos.filter((n) => ficam.has(n.pagina.id));
  }, [nos, filtro, dentroDe]);

  const ids = useMemo(() => nos.map((n) => n.pagina.id).filter((id) => marcadas.has(id)), [nos, marcadas]);
  const lista = useMemo(() => paginasParaBaixar(visiveis, ids), [visiveis, ids]);
  const diagramas = useMemo(() => new Set(lista.flatMap((x) => diagramasDoMarkdown(x.pagina.texto))).size, [lista]);

  const estadoDe = (id: string): boolean | "indeterminate" => {
    const grupo = [id, ...(dentroDe.get(id) ?? [])];
    const n = grupo.filter((x) => marcadas.has(x)).length;
    return n === 0 ? false : n === grupo.length ? true : "indeterminate";
  };
  const alternar = (id: string) => {
    const grupo = [id, ...(dentroDe.get(id) ?? [])];
    const marcar = estadoDe(id) !== true;
    setMarcadas((m) => {
      const novo = new Set(m);
      for (const x of grupo) {
        if (marcar) novo.add(x);
        else novo.delete(x);
      }
      return novo;
    });
  };

  const umSo = juntar || ids.length <= 1;
  const pdf = formato === "pdf";
  const resultado = !ids.length
    ? "Marque as páginas que quer baixar."
    : umSo
      ? `Vai sair um arquivo: ${nomeDeArquivo(ids.length === 1 ? nomeDaPagina(lista[0]?.pagina ?? { titulo: "" }) : tituloDoConjunto(lista))}.${formato}`
      : pdf
        ? `Vão sair ${ids.length} PDFs, um por página: a janela de imprimir abre uma vez para cada uma.`
        : `Vai sair ${nomeDoZip(lista)}, com ${ids.length} arquivos .${formato} em pastas, como na árvore.`;
  const nomeDe = (id: string) => { const p = visiveis.find((x) => x.id === id); return p ? nomeDaPagina(p) : "Página"; };
  const proximo = fila?.find((id) => !feitos.has(id)) ?? null;

  const fechar = () => {
    if (!baixando) setAberta(false);
  };
  const baixar = async () => {
    if (!ids.length || baixando) return;
    if (pdf && !umSo) {
      setFila(ids);
      setFeitos(new Set());
      return;
    }
    setBaixando(true);
    try {
      const r = await baixarPaginas({ ids, formato, juntar, indice, detalhes }, visiveis);
      if (r.como === "baixou") toast(`Baixado: ${r.nome}`, "ok");
      setAberta(false);
    } catch (e) {
      toast((e as Error).message, "erro");
    } finally {
      setBaixando(false);
    }
  };
  /** Um PDF da fila: a janela de imprimir com essa página só. */
  const salvarDaFila = async (id: string) => {
    if (baixando) return;
    setBaixando(true);
    try {
      await baixarPaginas({ ids: [id], formato: "pdf", juntar: true, indice: false, detalhes }, visiveis);
      setFeitos((f) => new Set(f).add(id));
    } catch (e) {
      toast((e as Error).message, "erro");
    } finally {
      setBaixando(false);
    }
  };

  return (
    <Modal
      titulo="Baixar páginas"
      descricao="Marque uma página para levar junto as de dentro dela, como numa pasta."
      aberto={aberta}
      fechar={fechar}
      largo
      rodape={
        fila ? (
          <>
            <span data-slot="baixar-resumo" className="mr-auto min-w-0 truncate text-xs text-muted-foreground">
              {feitos.size === fila.length ? `Pronto: ${fila.length} PDFs.` : `${feitos.size} de ${fila.length} feitos`}
            </span>
            <Button variant="ghost" onClick={() => setFila(null)} disabled={baixando}><ArrowLeft /> Voltar</Button>
            {proximo ? (
              <Button data-slot="salvar-proximo-pdf" onClick={() => void salvarDaFila(proximo)} disabled={baixando}>
                {baixando ? <Loader2 className="animate-spin" /> : <Printer />}
                {baixando ? "Preparando..." : `Salvar o PDF ${fila.indexOf(proximo) + 1} de ${fila.length}`}
              </Button>
            ) : (
              <Button data-slot="concluir-fila" onClick={() => setAberta(false)}><Check /> Concluir</Button>
            )}
          </>
        ) : (
          <>
            <span data-slot="baixar-resumo" className="mr-auto min-w-0 truncate text-xs text-muted-foreground">{resultado}</span>
            <Button variant="ghost" onClick={fechar} disabled={baixando}>Cancelar</Button>
            <Button data-slot="baixar-paginas" onClick={() => void baixar()} disabled={!ids.length || baixando}>
              {baixando ? <Loader2 className="animate-spin" /> : pdf ? <Printer /> : <Download />}
              {baixando ? "Preparando..." : !pdf ? "Baixar" : umSo ? "Salvar em PDF" : `Salvar os ${ids.length} PDFs`}
            </Button>
          </>
        )
      }
    >
      {fila ? (
        <div data-slot="fila-de-pdfs" className="flex flex-col gap-3">
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs leading-snug text-muted-foreground">
            A janela de imprimir abre uma vez para cada página. Em Destino, escolha <strong>Salvar como PDF</strong>: o nome do arquivo já vem com o nome da página.
          </p>
          <ol className="esmaece-fim-y max-h-[min(50vh,400px)] overflow-y-auto rounded-lg border p-1">
            {fila.map((id, i) => {
              const feito = feitos.has(id);
              return (
                <li key={id} data-pagina={id} data-feito={feito || undefined} className={cn("flex items-center gap-2 rounded-md py-1.5 pl-2 pr-1 text-[13px]", id === proximo && "bg-accent/60")}>
                  <span className="w-6 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{i + 1}.</span>
                  <span className="min-w-0 flex-1 truncate">{nomeDe(id)}</span>
                  {feito && <span className="flex items-center gap-1 text-xs text-muted-foreground"><Check className="size-3.5" aria-hidden /> Feito</span>}
                  <Button size="sm" variant="ghost" data-acao="salvar-pdf" onClick={() => void salvarDaFila(id)} disabled={baixando} aria-label={`${feito ? "Salvar de novo" : "Salvar"} o PDF de ${nomeDe(id)}`}>
                    {feito ? "De novo" : "Salvar"}
                  </Button>
                </li>
              );
            })}
          </ol>
        </div>
      ) : (
      <div data-slot="janela-baixar" className="grid gap-4 md:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="min-w-0">
          <div className="mb-2 flex items-center gap-2">
            <Input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar pelo nome..." aria-label="Filtrar as páginas pelo nome" className="h-8" />
            <Button size="sm" variant="outline" onClick={() => setMarcadas(new Set(nos.map((n) => n.pagina.id)))}>Todas</Button>
            <Button size="sm" variant="outline" onClick={() => setMarcadas(new Set())} disabled={!marcadas.size}>Nenhuma</Button>
          </div>
          <div data-slot="baixar-arvore" className="esmaece-fim-y max-h-[min(50vh,400px)] overflow-y-auto rounded-lg border p-1">
            {!mostrados.length && <p className="px-3 py-6 text-center text-[13px] text-muted-foreground">{nos.length ? "Nenhuma página com esse nome." : "Ainda não há páginas."}</p>}
            {mostrados.map((n) => {
              const dentro = dentroDe.get(n.pagina.id)?.length ?? 0;
              return (
                <label
                  key={n.pagina.id}
                  data-pagina={n.pagina.id}
                  className="flex cursor-pointer items-center gap-2 rounded-md py-1.5 pr-2 text-[13px] hover:bg-accent/60"
                  style={{ paddingLeft: 8 + n.nivel * 18 }}
                >
                  <Checkbox checked={estadoDe(n.pagina.id)} onCheckedChange={() => alternar(n.pagina.id)} aria-label={dentro ? `${nomeDaPagina(n.pagina)} e as ${dentro} de dentro` : nomeDaPagina(n.pagina)} />
                  {n.nivel > 0 && <CornerDownRight className="size-3 shrink-0 text-muted-foreground/80" aria-hidden />}
                  <IconePagina pagina={n.pagina} temFilhas={n.filhos.length > 0} className="size-4 shrink-0 text-muted-foreground" />
                  <span className={cn("min-w-0 flex-1 truncate", n.pagina.arquivadaEm && "text-muted-foreground")}>{nomeDaPagina(n.pagina)}</span>
                  {n.pagina.arquivadaEm && <span className="text-xs text-muted-foreground">arquivada</span>}
                  {dentro > 0 && <span className="text-xs tabular-nums text-muted-foreground">{dentro} dentro</span>}
                </label>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {ids.length === 0 ? "Nenhuma marcada" : ids.length === 1 ? "1 página marcada" : `${ids.length} páginas marcadas`}
            {diagramas > 0 && ` · ${diagramas === 1 ? "1 diagrama" : `${diagramas} diagramas`}`}
          </p>
        </div>

        <div className="flex flex-col gap-4">
          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Formato</span>
            <Segmentado<FormatoDeExportacao> aria-label="Formato" valor={formato} aoMudar={setFormato}
              opcoes={[{ valor: "pdf", rotulo: "PDF", icone: <FileText /> }, { valor: "html", rotulo: "HTML", icone: <FileCode2 /> }]} />
            <p className="text-xs leading-snug text-muted-foreground">
              {formato === "pdf"
                ? "Para ler, imprimir e mandar por e-mail."
                : "Abre em qualquer navegador, sem o Nexo, com as imagens e os diagramas dentro do arquivo."}
            </p>
          </div>
          {ids.length > 1 && (
            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Como</span>
              <Segmentado<"junto" | "separado"> aria-label="Juntar ou separar" valor={juntar ? "junto" : "separado"} aoMudar={(v) => setJuntar(v === "junto")}
                opcoes={[{ valor: "junto", rotulo: "Um arquivo" }, { valor: "separado", rotulo: "Um por página" }]} />
            </div>
          )}
          <div className="grid gap-2">
            {ids.length > 1 && juntar && <CampoSwitch marcado={indice} aoMudar={setIndice}>Capa com o índice</CampoSwitch>}
            <CampoSwitch marcado={detalhes} aoMudar={setDetalhes}>Categoria, tags e data</CampoSwitch>
          </div>
          {pdf && (
            <p data-slot="dica-do-pdf" className="rounded-lg bg-muted/60 px-3 py-2 text-xs leading-snug text-muted-foreground">
              O PDF sai pela janela de imprimir do navegador: em Destino, escolha <strong>Salvar como PDF</strong>. Da próxima vez ele já vem escolhido.
            </p>
          )}
        </div>
      </div>
      )}
    </Modal>
  );
}
