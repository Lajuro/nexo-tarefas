"use client";

// Perguntar (3.33): uma conversa com o Copilot do navegador, sem API. Cada pergunta vira um prompt com as fontes
// (as tarefas escolhidas e o que está ligado a elas, e o que a busca acha no resto do Nexo), o Copilot responde num
// bloco JSON, a resposta volta colada (Ctrl V em qualquer lugar da tela) e aparece com as citações ligadas, a
// confiança e o que ele sugere para a tarefa, que vai para a linha do tempo depois de uma prévia.
//
// As conversas são dado (conversas.json, pelo Provider). O que ainda não virou dado fica no navegador
// (nexo:conversa-rascunhos): o texto do campo, a resposta colada que ainda não foi lida e o contexto da conversa
// que ainda não começou. As contas estão em lib/conversa.ts.

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Copy, Ellipsis, MessagesSquare, Pencil, Pin, PinOff, SquarePen, Trash2, TriangleAlert } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { useConfirmar } from "@/components/Raiz";
import { Modal, Pagina, copiarTexto } from "@/components/comum";
import { Input } from "@/components/ui/input";
import { useLimiteDoCopilot } from "@/components/tarefa/CopiarPrompt";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { Dica, Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { partesDoPrompt } from "@/lib/copilot";
import {
  type LeituraDaResposta, RASCUNHOS_VAZIOS, type RascunhosDaConversa, citaveisDaConversa, comMensagem, comPergunta, comResposta, comTextoDoRascunho, conversaDaConsulta,
  conversaNova, lerRespostaDaConversa, normalizarRascunhosDaConversa, perguntaDa, perguntaPendente, semPerguntaPendente, tarefasDaConversa, textoDaConversa,
} from "@/lib/conversa";
import { normalizarConsulta, paginaDaResposta } from "@/lib/perguntar";
import { lerPref, removerPref, usePref } from "@/lib/preferencias";
import {
  type Conversa, ID_VALIDO, MAX_BRUTA_DA_CONVERSA, MAX_PERGUNTA_DA_CONVERSA, type MensagemDaConversa, type TamanhoDoContexto, agoraISO, dataCurta, normalizarConversa, normalizarPagina, novoId,
} from "@/lib/tipos";
import { ComecarConversa } from "./Comecar";
import { Compositor, type Envio } from "./Compositor";
import { BarraDoContexto, type MudancaDoContexto } from "./Contexto";
import { LevarParaTarefa } from "./LevarParaTarefa";
import { type AcoesDaLista, ListaDeConversas } from "./ListaDeConversas";
import { BolhaDaPergunta, BolhaDaResposta, BolhaPendente, InicioDaConversa } from "./Mensagens";

export function TelaPerguntar() {
  const { dados, estado, salvarConversas, salvarPaginas, toast } = useNexo();
  const confirmar = useConfirmar();
  const router = useRouter();
  const params = useSearchParams();
  const idUrl = params.get("c");
  const tarefaUrl = params.get("tarefa");
  const qUrl = params.get("q");
  const ilegivel = (dados?.conversas?.rev ?? 0) < 0;
  const bloqueado = !!estado?.somenteLeitura || ilegivel;

  // ---------- o rascunho (no navegador) ----------
  const [rascBruto, setRascBruto] = usePref<unknown>("conversa-rascunhos", RASCUNHOS_VAZIOS);
  const rasc = useMemo(() => normalizarRascunhosDaConversa(rascBruto), [rascBruto]);
  const mudarRasc = useCallback(
    (fn: (r: RascunhosDaConversa) => RascunhosDaConversa) => setRascBruto((a: unknown) => fn(normalizarRascunhosDaConversa(a))),
    [setRascBruto],
  );

  // ---------- a conversa aberta ----------
  const conversas = useMemo(() => dados?.conversas?.items ?? [], [dados]);
  const salva = idUrl ? conversas.find((x) => x.id === idUrl) ?? null : null;
  const [idNova, setIdNova] = useState(() => novoId("cv"));
  const nova = useMemo(() => ({ ...conversaNova(rasc.nova), id: idNova }), [rasc.nova, idNova]);
  const c: Conversa = salva ?? nova;
  const chaveTexto = salva ? salva.id : "nova";
  const texto = rasc.textos[chaveTexto] ?? "";
  const chaveResposta = `resposta:${c.id}`;
  const rascunhoResposta = rasc.textos[chaveResposta] ?? "";

  const tarefas = useMemo(() => dados?.tarefas ?? [], [dados]);
  const categorias = useMemo(() => dados?.categorias.items ?? [], [dados]);
  const daConversa = useMemo(() => (dados ? tarefasDaConversa(c, dados) : []), [dados, c]);
  const citaveis = useMemo(() => (dados ? citaveisDaConversa(c, dados) : []), [dados, c]);
  const porChave = useMemo(() => new Map(citaveis.map((f) => [f.chave, f])), [citaveis]);
  const pendente = perguntaPendente(c);
  const [limite] = useLimiteDoCopilot();
  const emPartes = useMemo(() => (pendente?.prompt ? partesDoPrompt(pendente.prompt, limite).length > 1 : false), [pendente?.prompt, limite]);

  const [copiados, setCopiados] = useState<Set<string>>(() => new Set());
  const [leitura, setLeitura] = useState<{ l: LeituraDaResposta; bruto: string } | null>(null);
  const [revelar, setRevelar] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [levando, setLevando] = useState<MensagemDaConversa | null>(null);
  const [renomeando, setRenomeando] = useState<Conversa | null>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const rolagem = useRef<HTMLDivElement>(null);

  useEffect(() => { setLeitura(null); setLevando(null); }, [c.id]);
  useEffect(() => {
    if (!revelar) return;
    const t = setTimeout(() => setRevelar(null), 1800);
    return () => clearTimeout(t);
  }, [revelar]);

  // conversa que não existe (excluída em outra aba, link velho): volta para uma nova
  useEffect(() => {
    if (dados && idUrl && !salva) router.replace("/perguntar");
  }, [dados, idUrl, salva, router]);

  // /perguntar?tarefa=<id> (da página da tarefa) e /perguntar?q=... (da busca): começa uma conversa nova assim
  useEffect(() => {
    if (!tarefaUrl && !qUrl) return;
    mudarRasc((r) => {
      let x = r;
      if (tarefaUrl && ID_VALIDO.test(tarefaUrl)) x = { ...x, nova: { ...x.nova, tarefaIds: [tarefaUrl], noNexo: false, categoriaId: null } };
      if (qUrl) x = comTextoDoRascunho(x, "nova", qUrl.slice(0, MAX_PERGUNTA_DA_CONVERSA));
      return x;
    });
    setIdNova(novoId("cv"));
    router.replace("/perguntar");
  }, [tarefaUrl, qUrl, mudarRasc, router]);

  // o Perguntar de antes da 3.33 (nexo:pergunta): a pergunta com a resposta colada vira uma conversa; a pergunta
  // sem resposta vai para o campo. Só então a chave antiga sai do navegador.
  const migrou = useRef(false);
  useEffect(() => {
    if (!dados || bloqueado || migrou.current) return;
    migrou.current = true;
    const bruta = lerPref<unknown>("pergunta", null);
    if (!bruta) return;
    const q = normalizarConsulta(bruta);
    const antiga = conversaDaConsulta(q);
    if (antiga) {
      void salvarConversas((items) => [antiga, ...items]).then((ok) => {
        if (ok) { removerPref("pergunta"); toast("A sua última pergunta virou uma conversa, na lista ao lado.", "info"); }
      });
    } else {
      if (q.pergunta.trim()) mudarRasc((r) => (r.textos.nova ? r : comTextoDoRascunho(r, "nova", q.pergunta)));
      removerPref("pergunta");
    }
  }, [dados, bloqueado, salvarConversas, mudarRasc, toast]);

  // a conversa rola para o fim quando chega mensagem nova ou ao trocar de conversa
  const quantas = c.mensagens.length;
  const ultimaConversa = useRef(c.id);
  useEffect(() => {
    const el = rolagem.current;
    if (!el) return;
    const trocou = ultimaConversa.current !== c.id;
    ultimaConversa.current = c.id;
    requestAnimationFrame(() => el.scrollTo({ top: quantas ? el.scrollHeight : 0, behavior: trocou || !quantas ? "auto" : "smooth" }));
  }, [c.id, quantas]);
  // a resposta que acabou de chegar aparece do começo (ela se revela de cima para baixo)
  useEffect(() => {
    const el = rolagem.current;
    if (!revelar || !el) return;
    requestAnimationFrame(() => {
      const alvo = el.querySelector<HTMLElement>(`[data-slot=mensagem][data-id="${revelar}"]`);
      if (alvo) el.scrollTo({ top: el.scrollTop + alvo.getBoundingClientRect().top - el.getBoundingClientRect().top - 72, behavior: "smooth" });
    });
  }, [revelar]);

  const mudarTexto = (t: string) => mudarRasc((r) => comTextoDoRascunho(r, chaveTexto, t));
  const focarCampo = () => requestAnimationFrame(() => { const el = campo.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } });

  // ---------- perguntar ----------
  const enviar = async ({ texto: pergunta, turno, recomecar }: Envio) => {
    if (!dados || bloqueado || ocupado) return;
    const partes = partesDoPrompt(turno.prompt, limite);
    const copiou = partes.length === 1 && (await copiarTexto(turno.prompt));
    const eraNova = !salva;
    const base = c;
    const feito: { c: Conversa | null } = { c: null };
    setOcupado(true);
    const ok = await salvarConversas((items) => {
      const atual = items.find((x) => x.id === base.id) ?? (eraNova ? base : null);
      if (!atual || perguntaPendente(atual)) return items;
      const depois = comPergunta(atual, pergunta, turno, { recomecou: recomecar && atual.mensagens.length > 0 });
      feito.c = depois;
      return items.some((x) => x.id === base.id) ? items.map((x) => (x.id === base.id ? depois : x)) : [depois, ...items];
    });
    setOcupado(false);
    if (!ok || !feito.c) return;
    const msg = feito.c.mensagens.at(-1)!;
    mudarRasc((r) => {
      const x = comTextoDoRascunho(r, eraNova ? "nova" : base.id, "");
      return eraNova ? { ...x, nova: { ...RASCUNHOS_VAZIOS.nova, tamanho: x.nova.tamanho } } : x;
    });
    if (copiou) {
      setCopiados((s) => new Set(s).add(msg.id));
      toast("Prompt copiado. Cole no Copilot e traga a resposta de volta.");
    } else if (partes.length > 1) toast(`O prompt passa do que o seu Copilot aceita: vai em ${partes.length} partes.`, "info");
    if (eraNova) {
      setIdNova(novoId("cv"));
      router.replace(`/perguntar?c=${base.id}`);
    }
  };

  // ---------- a resposta colada ----------
  const gravarResposta = async (l: LeituraDaResposta, bruto: string) => {
    setOcupado(true);
    const feito: { id: string } = { id: "" };
    const ok = await salvarConversas((items) =>
      items.map((x) => {
        if (x.id !== c.id || !perguntaPendente(x)) return x;
        const r = comResposta(x, l, bruto);
        feito.id = r.id;
        return r.conversa;
      }),
    );
    setOcupado(false);
    if (!ok) return;
    setLeitura(null);
    mudarRasc((r) => comTextoDoRascunho(r, chaveResposta, ""));
    if (!feito.id) return toast("Esta pergunta já tinha resposta (talvez colada em outra aba).", "info");
    setRevelar(feito.id);
    for (const a of l.avisos.filter((x) => !x.startsWith("O Copilot respondeu em texto"))) toast(a, "info");
  };

  const receber = async (bruto: string) => {
    if (bloqueado || ocupado || !pendente) return;
    const t = bruto.slice(0, MAX_BRUTA_DA_CONVERSA + 1);
    mudarRasc((r) => comTextoDoRascunho(r, chaveResposta, t.slice(0, MAX_BRUTA_DA_CONVERSA)));
    const l = lerRespostaDaConversa(t, pendente.prompt);
    if (!l.ok || l.formato === "livre") return setLeitura({ l, bruto: t });
    await gravarResposta(l, t);
  };
  const receberRef = useRef(receber);
  receberRef.current = receber;

  // Ctrl V em qualquer lugar da tela (fora de um campo) cola a resposta da pergunta que espera
  useEffect(() => {
    if (!pendente || bloqueado) return;
    const aoColar = (e: ClipboardEvent) => {
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest?.("input, textarea, [contenteditable=true], [role=dialog]")) return;
      const t = e.clipboardData?.getData("text") ?? "";
      if (!t.trim()) return;
      e.preventDefault();
      void receberRef.current(t);
    };
    document.addEventListener("paste", aoColar);
    return () => document.removeEventListener("paste", aoColar);
  }, [pendente, bloqueado]);

  const desistir = async () => {
    if (!salva || ocupado) return;
    const feito: { texto: string; vazia: boolean } = { texto: "", vazia: false };
    setOcupado(true);
    const ok = await salvarConversas((items) =>
      items.flatMap((x) => {
        if (x.id !== salva.id) return [x];
        const r = semPerguntaPendente(x);
        feito.texto = r.texto;
        feito.vazia = !r.conversa.mensagens.length;
        return feito.vazia ? [] : [r.conversa];
      }),
    );
    setOcupado(false);
    if (!ok) return;
    setLeitura(null);
    if (feito.vazia) {
      // era a primeira pergunta: a conversa nem chegou a começar, então volta a ser a conversa nova, com o texto
      mudarRasc((r) => ({ ...comTextoDoRascunho(comTextoDoRascunho(r, chaveResposta, ""), "nova", feito.texto), nova: { tarefaIds: salva.tarefaIds, noNexo: salva.noNexo, categoriaId: salva.categoriaId, tamanho: salva.tamanho } }));
      router.replace("/perguntar");
    } else mudarRasc((r) => comTextoDoRascunho(comTextoDoRascunho(r, chaveResposta, ""), salva.id, feito.texto));
    focarCampo();
  };

  // ---------- o contexto e a lista ----------
  const mudarConversa = (fn: (x: Conversa) => Conversa) => {
    if (!salva) return;
    void salvarConversas((items) => items.map((x) => (x.id === salva.id ? normalizarConversa(fn(x)) : x)));
  };
  const mudarContexto = (m: MudancaDoContexto) => {
    if (!salva) return mudarRasc((r) => ({ ...r, nova: { ...r.nova, ...m } }));
    mudarConversa((x) => ({ ...x, ...m }));
  };
  const mudarTamanho = (tamanho: TamanhoDoContexto) => mudarContexto({ tamanho } as MudancaDoContexto);

  const abrir = (id: string) => router.push(`/perguntar?c=${id}`);
  const novaConversa = () => {
    if (salva) router.push("/perguntar");
    focarCampo();
  };
  const excluir = async (x: Conversa) => {
    const ok = await confirmar({
      titulo: `Excluir a conversa “${x.titulo}”?`,
      descricao: "Ela vai para a lixeira da pasta de dados. O que já foi guardado nas tarefas e nas páginas continua lá.",
      confirmar: "Excluir", perigo: true,
    });
    if (!ok || !(await salvarConversas((items) => items.filter((y) => y.id !== x.id)))) return;
    mudarRasc((r) => comTextoDoRascunho(comTextoDoRascunho(r, x.id, ""), `resposta:${x.id}`, ""));
    if (x.id === idUrl) router.replace("/perguntar");
    toast("Conversa excluída. Ela está na lixeira da pasta de dados.");
  };
  const acoesDaLista: AcoesDaLista = {
    aoAbrir: abrir,
    aoNova: novaConversa,
    aoFixar: (x) => void salvarConversas((items) => items.map((y) => (y.id === x.id ? normalizarConversa({ ...y, fixada: !y.fixada }) : y))),
    aoRenomear: (x, titulo) => void salvarConversas((items) => items.map((y) => (y.id === x.id ? normalizarConversa({ ...y, titulo }) : y))),
    aoExcluir: (x) => void excluir(x),
  };

  // ---------- o que se faz com uma resposta ----------
  const guardarPagina = async (m: MensagemDaConversa) => {
    if (!salva) return;
    const p = perguntaDa(salva, m.id);
    const { titulo, texto: corpo } = paginaDaResposta(p?.texto ?? salva.titulo, m.texto, citaveis);
    const id = novoId("pg");
    const agora = agoraISO();
    const categoriaId = salva.categoriaId ?? daConversa[0]?.categoriaId ?? null;
    const ok = await salvarPaginas((items) => [normalizarPagina({ id, titulo, texto: corpo, categoriaId, tarefaIds: salva.tarefaIds, criadaEm: agora, atualizadaEm: agora }), ...items]);
    if (!ok) return;
    await salvarConversas((items) => items.map((x) => (x.id === salva.id ? comMensagem(x, m.id, (mm) => ({ ...mm, paginaId: id })) : x)));
    toast(daConversa.length ? "Guardada como página, ligada às tarefas da conversa." : "Guardada como página de conhecimento.");
  };
  const seguinte = (t: string) => {
    mudarTexto(t);
    focarCampo();
  };

  const copiarConversa = async () => {
    if (await copiarTexto(textoDaConversa(c, citaveis))) toast("Conversa copiada, com as fontes citadas.");
  };

  // ---------- a tela ----------
  const nPerguntas = c.mensagens.filter((m) => m.papel === "eu").length;
  const titulo = salva ? salva.titulo || "Conversa" : "Perguntar ao Copilot";
  const descricao = salva
    ? `${nPerguntas} ${nPerguntas === 1 ? "pergunta" : "perguntas"} · começou em ${dataCurta(salva.criadaEm)}`
    : "Pergunte sobre as suas tarefas: a resposta volta com as fontes citadas e pode ir para a linha do tempo.";

  return (
    <Pagina
      semRolagem
      titulo={titulo}
      descricao={descricao}
      acoes={
        <>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="@4xl/cabecalho:hidden" aria-label="Conversas"><MessagesSquare /> Conversas</Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="flex h-[min(32rem,70vh)] w-72 flex-col p-0">
              <ListaDeConversas conversas={conversas} ativaId={salva?.id ?? null} acoes={acoesDaLista} somenteLeitura={bloqueado} className="h-full" />
            </PopoverContent>
          </Popover>
          {salva && (
            <>
              <Dica texto="Começar outra conversa">
                <Button variant="outline" size="sm" onClick={novaConversa} data-slot="nova-conversa-topo"><SquarePen /> <span className="hidden @3xl/cabecalho:inline">Nova conversa</span></Button>
              </Dica>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label="Mais opções da conversa"><Ellipsis /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem onSelect={copiarConversa} disabled={!quantas}><Copy /> Copiar a conversa</DropdownMenuItem>
                  <DropdownMenuItem disabled={bloqueado} onSelect={() => acoesDaLista.aoFixar(salva)}>{salva.fixada ? <><PinOff /> Desafixar</> : <><Pin /> Fixar no topo</>}</DropdownMenuItem>
                  <DropdownMenuItem disabled={bloqueado} onSelect={() => setRenomeando(salva)}><Pencil /> Renomear</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem perigo disabled={bloqueado} onSelect={() => void excluir(salva)}><Trash2 /> Excluir a conversa</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
        </>
      }
      barra={dados && <BarraDoContexto c={c} tarefas={tarefas} categorias={categorias} aoMudar={mudarContexto} desabilitado={bloqueado} />}
    >
      <div data-slot="perguntar" className="@container/perguntar flex h-full min-h-0">
        <aside className="hidden w-64 shrink-0 flex-col border-r bg-sidebar/40 @4xl/perguntar:flex">
          <ListaDeConversas conversas={conversas} ativaId={salva?.id ?? null} acoes={acoesDaLista} somenteLeitura={bloqueado} className="h-full" />
        </aside>
        <div className="@container/conversa flex min-w-0 flex-1 flex-col">
          <div ref={rolagem} data-slot="conversa" data-id={c.id} className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto flex w-full max-w-[820px] flex-col gap-5 px-6 pt-5 pb-6">
              {ilegivel && (
                <p role="alert" className="flex gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs leading-snug text-destructive">
                  <TriangleAlert className="mt-px size-3.5 shrink-0" />
                  O arquivo conversas.json da pasta de dados não pôde ser lido. Nada foi apagado; veja em Configurações, Verificar os dados, antes de conversar.
                </p>
              )}
              {quantas === 0 ? (
                dados && (
                  <ComecarConversa c={c} tarefas={tarefas} categorias={categorias}
                    aoAlternarTarefa={(id) => mudarContexto({ tarefaIds: c.tarefaIds.includes(id) ? c.tarefaIds.filter((x) => x !== id) : [...c.tarefaIds, id] })}
                    aoSugestao={seguinte} />
                )
              ) : (
                <>
                  <InicioDaConversa c={c} tarefas={daConversa} />
                  <AnimatePresence initial={false}>
                    {c.mensagens.map((m) =>
                      m.papel === "eu" ? (
                        <BolhaDaPergunta key={m.id} m={m} fontes={(m.fontes ?? []).map((f) => porChave.get(f.chave)).filter((f) => !!f)} />
                      ) : (
                        <BolhaDaResposta key={m.id} m={m} conversa={c} pergunta={perguntaDa(c, m.id)} citaveis={citaveis} tarefas={tarefas}
                          revelar={revelar === m.id} aoLevar={setLevando} aoGuardarPagina={(x) => void guardarPagina(x)} aoSeguinte={seguinte} somenteLeitura={bloqueado} />
                      ),
                    )}
                    {pendente?.prompt && (
                      <BolhaPendente key={`esperando-${pendente.id}`} m={pendente} prompt={pendente.prompt} emPartes={emPartes} copiado={copiados.has(pendente.id)}
                        rascunho={rascunhoResposta} leitura={leitura?.l ?? null} ocupado={ocupado}
                        aoMudarRascunho={(t) => mudarRasc((r) => comTextoDoRascunho(r, chaveResposta, t))}
                        aoReceber={(t) => void receber(t)}
                        aoUsarLivre={() => leitura && void gravarResposta(leitura.l, leitura.bruto)}
                        aoDesistir={() => void desistir()}
                        aoCopiou={() => setCopiados((s) => new Set(s).add(pendente.id))} />
                    )}
                  </AnimatePresence>
                </>
              )}
            </div>
          </div>
          <motion.div layout className="shrink-0 px-6 pt-1 pb-4">
            <div className="mx-auto w-full max-w-[820px]">
              <Compositor ref={campo} conversa={c} texto={texto} aoMudarTexto={mudarTexto} aoEnviar={(e) => void enviar(e)} aoMudarTamanho={mudarTamanho}
                esperando={!!pendente} desabilitado={bloqueado || !dados} ocupado={ocupado} />
              <p className="mt-1.5 text-center text-xs text-muted-foreground sem-selecao">
                Nada sai do seu computador a não ser o que você mesmo colar no Copilot.
              </p>
            </div>
          </motion.div>
        </div>
      </div>
      {renomeando && <JanelaRenomear c={renomeando} fechar={() => setRenomeando(null)} aoSalvar={(t) => acoesDaLista.aoRenomear(renomeando, t)} />}
      {levando && salva && (
        <LevarParaTarefa key={levando.id} aberto fechar={() => setLevando(null)} conversa={salva} resposta={levando} pergunta={perguntaDa(salva, levando.id)} citaveis={citaveis} />
      )}
    </Pagina>
  );
}

/** Renomear pelo menu do topo: uma janela pequena com o nome. */
function JanelaRenomear({ c, fechar, aoSalvar }: { c: Conversa; fechar: () => void; aoSalvar: (titulo: string) => void }) {
  const [nome, setNome] = useState(c.titulo);
  const salvar = () => {
    const t = nome.replace(/\s+/g, " ").trim();
    if (t && t !== c.titulo) aoSalvar(t);
    fechar();
  };
  return (
    <Modal aberto fechar={fechar} titulo="Renomear a conversa"
      rodape={<><Button variant="ghost" onClick={fechar}>Cancelar</Button><Button onClick={salvar} disabled={!nome.trim()}>Salvar</Button></>}>
      <Input autoFocus value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} aria-label="Nome da conversa"
        onKeyDown={(e) => { if (e.key === "Enter") salvar(); }} />
    </Modal>
  );
}
