"use client";

// O passo na tela (3.34): tudo o que dá para fazer com ele sem abrir o registro.
//
// Até a 3.33 um passo só aceitava duas coisas fora do editor de registro: concluir e mudar o prazo. Para
// corrigir o texto, passar para outra pessoa ou tirar um passo que não fazia mais sentido, o jeito era
// concluir e anotar de novo. Aqui estão as peças que todo lugar que mostra um passo usa:
//   usePassoNoLugar: as gravações (texto, responsável, prazo, descartar), pelo Provider;
//   TextoDoPasso: o texto que se edita com um clique, no lugar;
//   ResponsavelDoPasso: o responsável como valor editável (busca no cadastro, "Eu", ou um nome digitado);
//   MenuDoPasso: o "..." sempre visível (editar, ver o registro, descartar);
//   PassoDaTarefa: a linha compacta (lateral da tarefa, linha do tempo, panorama);
//   NovoPasso: anotar um passo direto, sem abrir um registro;
//   PassosDescartadosDoRegistro: na linha do tempo, o que foi descartado, com Restaurar.
// As regras (o que é editar, descartar, restaurar, criar) estão em lib/passos.ts.

import Link from "next/link";
import { type ReactNode, useMemo, useRef, useState } from "react";
import { toast as aviso } from "sonner";
import { ArrowUpRight, ChevronRight, CircleSlash, CornerUpRight, Ellipsis, MessageSquareReply, PencilLine, Plus, Undo2, UserRound } from "lucide-react";
import { useCobrar } from "@/components/Esperando";
import { pedirMoverPasso } from "@/components/MoverEJuntar";
import { useNexo } from "@/components/Provider";
import { TamanhoDoPasso } from "@/components/carga/Tempo";
import { AvatarPessoa, ItemPasso } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { Combobox, type OpcaoCombo } from "@/components/ui/command";
import { SeletorData } from "@/components/ui/data";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/diversos";
import { Input, Textarea } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { Dica } from "@/components/ui/popover";
import { comPassoAlternado, comPrazoDoPasso } from "@/lib/acoes";
import { dataLocal, passoEhMeu } from "@/lib/lembretes";
import {
  MAX_NOME_DO_RESPONSAVEL, MAX_TEXTO_DO_PASSO, comPassoAvulso, comPassoDescartado, comPassoEditado, comPassoRestaurado, passosDescartadosDe,
  separarPassosNovos, textoDePasso,
} from "@/lib/passos";
import { nomesConhecidos } from "@/lib/pessoas";
import { type Passo, type Registro, type Tarefa, dataCurta, diasAte } from "@/lib/tipos";
import { cn } from "@/lib/utils";

const curto = (s: string, max = 70) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

// ---------- as gravações ----------

/** O que dá para fazer com um passo, cada coisa uma gravação comum da tarefa. Descartar avisa com "Desfazer". */
export function usePassoNoLugar(tarefaId: string, registroId: string, passo: Passo) {
  const { atualizarTarefa, atualizarComVolta, estado } = useNexo();
  const [editando, setEditando] = useState(false);
  const { cobrar } = useCobrar();
  return {
    travado: !!estado?.somenteLeitura,
    editando,
    editar: () => setEditando(true),
    cancelar: () => setEditando(false),
    /** Guarda o texto novo, se mudou de verdade (vazio não troca: para tirar o passo existe descartar). */
    guardarTexto: (texto: string) => {
      setEditando(false);
      const novo = textoDePasso(texto);
      if (novo && novo !== passo.texto) void atualizarTarefa(tarefaId, (t) => comPassoEditado(t, registroId, passo.id, { texto: novo }));
    },
    mudarResponsavel: (responsavel: string) => {
      if (responsavel.trim() !== (passo.responsavel ?? "").trim()) void atualizarTarefa(tarefaId, (t) => comPassoEditado(t, registroId, passo.id, { responsavel }));
    },
    mudarTamanho: (tamanhoMin: number | null) => void atualizarTarefa(tarefaId, (t) => comPassoEditado(t, registroId, passo.id, { tamanhoMin })),
    mudarPrazo: (prazo: string | null) => void atualizarTarefa(tarefaId, (t) => comPrazoDoPasso(t, registroId, passo.id, prazo)),
    alternar: (feito: boolean) => void atualizarTarefa(tarefaId, (t) => comPassoAlternado(t, registroId, passo.id, feito)),
    descartar: () =>
      void atualizarComVolta(tarefaId, (t) => comPassoDescartado(t, registroId, passo.id), `Passo descartado: “${curto(passo.texto, 50)}”. Ele fica guardado no registro.`),
    /** Abre a janela de escolher a tarefa para onde o passo vai (3.46). */
    mover: () => pedirMoverPasso(tarefaId, registroId, passo.id),
    /** Copia a mensagem de cobrança (4.2). Só existe em passo aberto que ficou com outra pessoa. */
    cobrar: !passo.feito && !passoEhMeu(passo) ? () => void cobrar(tarefaId, { registroId, passoId: passo.id }) : undefined,
  };
}

// ---------- o texto, editável no lugar ----------

/**
 * O texto do passo. Um clique (ou Enter, com o foco nele) vira um campo: Enter guarda, Esc desiste, sair do
 * campo guarda. `children` é o que aparece em repouso quando não é o texto puro (a busca com o termo destacado).
 */
export function TextoDoPasso({
  texto, editando, aoEditar, aoGuardar, aoCancelar, podeEditar = true, children, className,
}: {
  texto: string; editando: boolean; aoEditar: () => void; aoGuardar: (texto: string) => void; aoCancelar: () => void;
  podeEditar?: boolean; children?: ReactNode; className?: string;
}) {
  // Enter fecha o campo e o blur vem logo atrás: sem isto, a mesma edição seria guardada duas vezes
  const resolvido = useRef(false);
  if (editando) {
    const fim = (guardar: boolean, valor: string) => {
      if (resolvido.current) return;
      resolvido.current = true;
      if (guardar) aoGuardar(valor);
      else aoCancelar();
    };
    return (
      <Textarea
        autoFocus
        rows={1}
        defaultValue={texto}
        maxLength={MAX_TEXTO_DO_PASSO}
        aria-label="Texto do passo"
        data-slot="campo-do-passo"
        className={cn("-my-[3px] min-h-0 px-1.5 py-[3px] text-[13px] leading-snug", className)}
        onFocus={(e) => { resolvido.current = false; const n = e.currentTarget.value.length; e.currentTarget.setSelectionRange(n, n); }}
        onBlur={(e) => fim(true, e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); fim(true, e.currentTarget.value); }
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fim(false, ""); }
        }}
      />
    );
  }
  if (!podeEditar) return <span className={cn("[overflow-wrap:anywhere]", className)}>{children ?? texto}</span>;
  return (
    <button
      type="button"
      data-slot="texto-do-passo"
      aria-label={`Editar o texto do passo: ${texto}`}
      onClick={aoEditar}
      className={cn(
        "-mx-1 inline rounded-sm px-1 text-left outline-none [overflow-wrap:anywhere] decoration-inherit [text-decoration:inherit] cursor-text transition-colors hover:bg-accent/70 focus-visible:ring-2 focus-visible:ring-ring/50",
        className,
      )}
    >
      {children ?? texto}
    </button>
  );
}

// ---------- o responsável ----------

/**
 * O responsável como valor editável: a lista traz "Eu" e quem o app já conhece (cadastro e registros), e um
 * nome digitado que não está nela entra como foi escrito ("Usar"). Sem ninguém, o passo é do próprio usuário
 * (a regra do app), e o chip convida a atribuir.
 */
export function ResponsavelDoPasso({
  valor, aoMudar, disabled, className, rotuloVazio = "Atribuir",
}: {
  valor: string; aoMudar: (responsavel: string) => void; disabled?: boolean; className?: string;
  /** O que aparece sem ninguém escolhido (a barra de vários passos diz "Passar para"). */
  rotuloVazio?: string;
}) {
  const { dados } = useNexo();
  const atual = valor.trim();
  const opcoes = useMemo<OpcaoCombo[]>(() => {
    const nomes = dados ? nomesConhecidos(dados) : [];
    const vistos = new Set<string>();
    const lista: OpcaoCombo[] = [];
    for (const nome of [atual, "Eu", ...nomes]) {
      const chave = nome.trim().toLowerCase();
      if (!chave || vistos.has(chave)) continue;
      vistos.add(chave);
      const meu = passoEhMeu({ responsavel: nome } as Passo);
      lista.push({
        valor: nome,
        rotulo: nome,
        render: (
          <>
            {meu
              ? <span aria-hidden className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary-texto"><UserRound className="size-2.5" /></span>
              : <AvatarPessoa nome={nome} tamanho="sm" className="size-4 text-[8px]" />}
            <span className="truncate">{nome}</span>
          </>
        ),
      });
    }
    return lista;
  }, [dados, atual]);
  return (
    <Combobox
      compacto
      data-slot="responsavel-do-passo"
      valor={atual}
      aoMudar={aoMudar}
      opcoes={opcoes}
      disabled={disabled}
      placeholder={rotuloVazio}
      buscaPlaceholder="Buscar ou digitar um nome..."
      vazio="Ninguém com esse nome. Digite para usar um nome novo."
      rotuloLimpar="Sem responsável (fica comigo)"
      rotuloCriar="Usar"
      criar={(nome) => aoMudar(nome.slice(0, MAX_NOME_DO_RESPONSAVEL))}
      aria-label={atual ? `Responsável pelo passo: ${atual}. Clique para mudar.` : "Atribuir o passo a alguém"}
      className={cn("shrink-0", className)}
    />
  );
}

// ---------- o menu ----------

/** O "..." do passo, sempre visível (nada só no hover, 3.7). `aoVer` leva ao registro (ou à tarefa) de onde o passo veio. */
export function MenuDoPasso({
  texto, aoEditar, aoDescartar, aoMover, aoCobrar, aoVer, rotuloVer = "Ver o registro na linha do tempo", disabled, className,
}: {
  texto: string; aoEditar: () => void; aoDescartar: () => void; aoMover?: () => void; aoCobrar?: () => void; aoVer?: () => void; rotuloVer?: string; disabled?: boolean; className?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" disabled={disabled} aria-label={`Ações do passo: ${texto}`} data-slot="menu-do-passo"
          className={cn("size-6 shrink-0 text-muted-foreground opacity-60 hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100", className)}>
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {/* o menu devolve o foco ao botão ao fechar: o campo só abre depois disso, senão perde o foco e fecha */}
        <DropdownMenuItem data-slot="editar-passo" onSelect={() => setTimeout(aoEditar, 80)}><PencilLine /> Editar o texto</DropdownMenuItem>
        {aoVer && <DropdownMenuItem onSelect={aoVer}><ArrowUpRight /> {rotuloVer}</DropdownMenuItem>}
        {aoCobrar && <DropdownMenuItem data-slot="cobrar-passo" onSelect={aoCobrar}><MessageSquareReply /> Cobrar: copiar a mensagem</DropdownMenuItem>}
        {/* a janela abre depois de o menu fechar e devolver o foco */}
        {aoMover && <DropdownMenuItem data-slot="mover-passo" onSelect={() => setTimeout(aoMover, 80)}><CornerUpRight /> Mover para outra tarefa</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem data-slot="descartar-passo" onSelect={aoDescartar}>
          <CircleSlash /> Descartar: não vai ser feito
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ---------- a linha compacta ----------

/**
 * Um passo da tarefa: marcável, com o texto, o responsável e o prazo editáveis no lugar, e o menu.
 * Usado no card do registro (linha do tempo), nas pendências da lateral e no panorama.
 * Passo já feito só reabre: para mexer nele, reabra antes.
 */
export function PassoDaTarefa({
  tarefaId, registro, passo, extra, aoVer, className,
}: {
  tarefaId: string; registro: Registro; passo: Passo;
  /** Algo a mais na linha de detalhes (ex.: "desde 09/11" na lista de pendências). */
  extra?: ReactNode;
  /** Leva ao registro do passo na linha do tempo (entra no menu). */
  aoVer?: () => void;
  className?: string;
}) {
  const p = usePassoNoLugar(tarefaId, registro.id, passo);
  const aberto = !passo.feito;
  const d = aberto ? diasAte(passo.prazo) : null;
  const tomPrazo = d === null ? "" : d < 0 ? "text-destructive hover:text-destructive" : d <= 1 ? "text-alerta hover:text-alerta" : "text-foreground/80";

  return (
    <div data-slot="passo-da-tarefa" data-passo={passo.id} className={cn("flex items-start gap-1", className)}>
      <ItemPasso
        className="min-w-0 flex-1"
        texto={
          <TextoDoPasso texto={passo.texto} editando={p.editando} aoEditar={p.editar} aoGuardar={p.guardarTexto} aoCancelar={p.cancelar} podeEditar={aberto && !p.travado} />
        }
        feito={passo.feito}
        desabilitado={p.travado}
        aoAlternar={p.alternar}
        meta={
          <>
            {aberto
              ? <ResponsavelDoPasso valor={passo.responsavel ?? ""} aoMudar={p.mudarResponsavel} disabled={p.travado} className="-mx-1.5 h-5" />
              : passo.responsavel && (
                <span data-slot="passo-responsavel" className="inline-flex items-center gap-1">
                  <UserRound className="size-3 opacity-70" />
                  {passo.responsavel}
                </span>
              )}
            {extra}
            {aberto && passo.cobradoEm && <span data-slot="cobrado-em">cobrado em {dataCurta(passo.cobradoEm)}</span>}
            {(aberto || passo.prazo) && (
              <SeletorData prazo={aberto}
                compacto
                valor={passo.prazo ?? ""}
                aoMudar={(v) => p.mudarPrazo(v || null)}
                disabled={p.travado}
                placeholder="Sem prazo"
                aria-label={passo.prazo ? `Prazo do passo: ${dataCurta(passo.prazo)}. Clique para mudar.` : "Definir prazo do passo"}
                className={cn("-mx-1 h-5 gap-1 px-1 text-xs [&_svg]:size-3", passo.prazo ? tomPrazo : "text-muted-foreground")}
              />
            )}
            {/* o tamanho é do trabalho de quem usa o app: passo que ficou com outra pessoa não entra na conta do dia (4.3) */}
            {aberto && (passoEhMeu(passo) || !!passo.tamanhoMin) && (
              <TamanhoDoPasso valor={passo.tamanhoMin} aoMudar={p.mudarTamanho} disabled={p.travado} className="-mx-1 h-5 px-1 [&_svg:first-child]:size-3" />
            )}
            {passo.feito && passo.feitoEm && <span>feito em {dataCurta(passo.feitoEm)}</span>}
          </>
        }
      />
      {aberto && <MenuDoPasso texto={passo.texto} aoEditar={p.editar} aoDescartar={p.descartar} aoMover={p.mover} aoCobrar={p.cobrar} aoVer={aoVer} disabled={p.travado} className="mt-0.5" />}
    </div>
  );
}

// ---------- anotar um passo direto ----------

/**
 * O campo de anotar um passo sem abrir um registro: Enter cria. O passo entra numa nota do dia na linha do
 * tempo (comPassoAvulso). Se o mesmo passo já está em aberto na tarefa, não cria de novo: avisa e deixa
 * criar mesmo assim (a prevenção da 3.19).
 */
export function NovoPasso({
  tarefa, aoFechar, autoFocus, className,
}: {
  tarefa: Tarefa;
  /** Esc com o campo vazio, ou sair dele vazio (para quem mostra o campo só quando pedem). */
  aoFechar?: () => void;
  autoFocus?: boolean;
  className?: string;
}) {
  const { dados, atualizarTarefa, estado } = useNexo();
  const [texto, setTexto] = useState("");
  const travado = !!estado?.somenteLeitura;

  const criar = async (bruto: string, mesmoRepetido = false) => {
    const novo = textoDePasso(bruto);
    if (!novo) return;
    if (!mesmoRepetido && !separarPassosNovos(tarefa, [{ texto: novo }], dados?.pessoas?.items ?? []).entram.length) {
      aviso.info("Esse passo já está em aberto nesta tarefa", {
        description: "Não foi criado de novo.",
        duration: 7000,
        action: { label: "Criar mesmo assim", onClick: () => void criar(novo, true) },
      });
      return;
    }
    setTexto("");
    // se não gravou, o texto volta para o campo: nada digitado se perde
    if (!(await atualizarTarefa(tarefa.id, (t) => comPassoAvulso(t, { texto: novo })))) setTexto(novo);
  };

  return (
    <div data-slot="novo-passo" className={cn("flex items-center gap-2", className)}>
      <Plus className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <Input
        value={texto}
        autoFocus={autoFocus}
        disabled={travado}
        maxLength={MAX_TEXTO_DO_PASSO}
        data-slot="campo-novo-passo"
        aria-label={`Novo passo em ${tarefa.titulo}`}
        placeholder="Novo passo e Enter"
        className="h-7 min-w-0 flex-1 px-1.5"
        onChange={(e) => setTexto(e.target.value)}
        onBlur={() => { if (!texto.trim()) aoFechar?.(); }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) { e.preventDefault(); void criar(texto); }
          if (e.key === "Escape") {
            if (texto) { e.preventDefault(); e.stopPropagation(); setTexto(""); }
            else if (aoFechar) { e.preventDefault(); e.stopPropagation(); aoFechar(); }
          }
        }}
      />
    </div>
  );
}

// ---------- na linha do tempo: o que foi descartado ----------

/** Os passos deste registro que foram descartados, com Restaurar. Recolhido: não é pendência, é histórico. */
export function PassosDescartadosDoRegistro({ tarefa, registro }: { tarefa: Tarefa; registro: Registro }) {
  const { atualizarComVolta, estado, dados } = useNexo();
  const [aberto, setAberto] = useState(false);
  const descartados = passosDescartadosDe(registro);
  if (!descartados.length) return null;
  // 3.35: o passo que mudou de tarefa (ao quebrar uma tarefa grande) fica guardado aqui com o endereço novo
  const destino = (p: (typeof descartados)[number]) => (p.movidoPara ? dados?.tarefas.find((t) => t.id === p.movidoPara!.tarefaId) : undefined);
  const movidos = descartados.filter((p) => p.movidoPara).length;
  const soDescartados = descartados.length - movidos;
  const rotulo = [
    soDescartados ? (soDescartados === 1 ? "1 passo descartado" : `${soDescartados} passos descartados`) : "",
    movidos ? (movidos === 1 ? "1 passo foi para outra tarefa" : `${movidos} passos foram para outra tarefa`) : "",
  ].filter(Boolean).join(" · ");
  return (
    <Collapsible open={aberto} onOpenChange={setAberto} data-slot="registro-descartados" className="mt-2.5 px-4">
      <CollapsibleTrigger asChild>
        <button type="button"
          className="group/descartados -ml-1.5 inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-muted-foreground outline-none sem-selecao hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/35">
          <ChevronRight className="size-3.5 transition-transform duration-200 group-data-[state=open]/descartados:rotate-90" />
          {rotulo}
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mt-1.5 flex flex-col gap-1.5">
          {descartados.map((p) => {
            const para = destino(p);
            return (
              <li key={p.id} data-slot={p.movidoPara ? "passo-movido" : "passo-descartado"} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-dashed px-2.5 py-1.5 text-xs leading-snug">
                <span className="min-w-0 flex-1 basis-56 text-muted-foreground">
                  <span className="text-foreground [overflow-wrap:anywhere]">{p.texto}</span>
                  {p.responsavel ? ` · ${p.responsavel}` : ""}
                  {/* o carimbo é UTC: o dia mostrado é o do relógio do usuário */}
                  {p.movidoPara ? ` · mudou de tarefa em ${dataCurta(dataLocal(p.descartadoEm))}` : ` · descartado em ${dataCurta(dataLocal(p.descartadoEm))}`}
                </span>
                {para ? (
                  // o passo continua vivo na outra tarefa: restaurar aqui criaria o mesmo passo duas vezes
                  <Button asChild variant="ghost" size="sm" data-slot="ir-para-o-passo">
                    <Link href={`/tarefas/${para.id}`}><CornerUpRight /> <span className="max-w-48 truncate">{para.titulo}</span></Link>
                  </Button>
                ) : (
                  <Button variant="ghost" size="sm" data-slot="restaurar-passo" disabled={!!estado?.somenteLeitura}
                    onClick={() => void atualizarComVolta(tarefa.id, (t) => comPassoRestaurado(t, registro.id, p.id), "Passo restaurado: voltou para as pendências.")}>
                    <Undo2 /> Restaurar
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

/** A dica que separa passo de item de checklist, para os dois botões de adicionar da lateral. */
export const O_QUE_E_PASSO = "Passo é um combinado: tem responsável e prazo, e aparece em Pendências e nos lembretes";
export function DicaDePasso({ children }: { children: ReactNode }) {
  return <Dica texto={O_QUE_E_PASSO}>{children}</Dica>;
}
