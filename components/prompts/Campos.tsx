"use client";

// Os campos de um prompt (3.30), na lateral de Escrever: o tipo de cada {{variável}} e como ela é pedida no
// formulário de Usar (nome, explicação, opções, valor inicial, o texto do sim e do não, obrigatório). Campo sem
// definição guardada mostra o tipo adivinhado pelo nome; a primeira mudança guarda a definição. Mudar o nome no
// texto troca todas as vezes que ele aparece.

import { type ReactNode, useEffect, useMemo, useState } from "react";
import { ChevronRight, CircleAlert, Plus, RotateCcw, Trash2, WandSparkles } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { Button } from "@/components/ui/button";
import { CampoChips } from "@/components/ui/chips";
import { Checkbox, CampoSwitch, Label, Segmentado } from "@/components/ui/controles";
import { SeletorData } from "@/components/ui/data";
import { Input, Textarea } from "@/components/ui/input";
import { Seletor } from "@/components/ui/select";
import {
  type CampoDoPrompt, TIPOS_DE_CAMPO, VARIAVEIS_AUTOMATICAS, camposDoPrompt, comDefinicao, comTipo, conferirVariaveis, definicoesRenomeadas, extrairOpcoesDoTexto,
  listaDoValor, nomeDeVariavel, opcoesNoNome, renomearVariavel, rotuloDoCampo, semDefinicao,
} from "@/lib/biblioteca-prompts";
import { type DefinicaoDeVariavel, TIPOS_DE_VARIAVEL, type TipoDeVariavel, chaveDaVariavel, hojeISO } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import { IconeDoTipo, SeloDoTipo } from "./pecas";

const OPCOES_DE_TIPO = TIPOS_DE_VARIAVEL.map((t) => ({
  valor: t,
  rotulo: <span className="inline-flex items-center gap-2"><IconeDoTipo tipo={t} className="text-muted-foreground" />{TIPOS_DE_CAMPO[t].nome}</span>,
}));

export function PainelDeCampos({ texto, definicoes, aoMudar, somenteLeitura, aberto, aoAbrir }: {
  texto: string; definicoes: DefinicaoDeVariavel[]; aoMudar: (texto: string, definicoes: DefinicaoDeVariavel[]) => void; somenteLeitura: boolean;
  /** O campo aberto (a chave), para a tela poder abrir um campo de fora (clicar num campo do texto). */
  aberto: string | null; aoAbrir: (chave: string | null) => void;
}) {
  const { campos, automaticas, sobrando } = useMemo(() => camposDoPrompt(texto, definicoes), [texto, definicoes]);
  const avisos = useMemo(() => conferirVariaveis(texto, definicoes), [texto, definicoes]);
  const comOpcoesNoNome = campos.filter((c) => !c.guardada && opcoesNoNome(c.nome)).length;

  const salvar = (def: DefinicaoDeVariavel) => aoMudar(texto, comDefinicao(definicoes, def));

  return (
    <div data-slot="painel-de-campos" className="flex flex-col gap-3">
      {avisos.map((a) => (
        <p key={a} className="flex gap-1.5 text-xs leading-snug text-alerta"><CircleAlert className="mt-px size-3.5 shrink-0" />{a}</p>
      ))}
      {comOpcoesNoNome > 0 && !somenteLeitura && (
        <div className="flex flex-col gap-1.5 rounded-lg bg-muted/60 px-3 py-2.5">
          <p className="text-xs leading-snug text-muted-foreground">
            {comOpcoesNoNome === 1 ? "Um campo tem" : `${comOpcoesNoNome} campos têm`} as opções escritas no nome, como {"{{tom: direto | formal}}"}. Dá para deixar o texto limpo e guardar as opções no campo.
          </p>
          <Button variant="outline" size="sm" className="self-start" data-slot="organizar-campos" onClick={() => { const r = extrairOpcoesDoTexto(texto, definicoes); aoMudar(r.texto, r.variaveis); }}>
            <WandSparkles /> Organizar os campos
          </Button>
        </div>
      )}
      {!campos.length ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          Sem campos ainda. O que muda a cada uso vira um campo: digite {"{{"} no texto e o nome, ou use Inserir campo. Cada campo pode ser texto, texto longo, escolha, várias opções, número, data, sim ou não, uma tarefa ou uma página do Nexo.
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {campos.map((c) => (
            <ItemDeCampo key={c.chave} campo={c} aberto={aberto === c.chave} aoAlternar={() => aoAbrir(aberto === c.chave ? null : c.chave)} somenteLeitura={somenteLeitura}
              aoSalvar={salvar}
              aoEsquecer={() => aoMudar(texto, semDefinicao(definicoes, c.chave))}
              outros={campos.filter((x) => x.chave !== c.chave).map((x) => x.chave)}
              aoRenomear={(novo) => {
                const nome = nomeDeVariavel(novo);
                aoMudar(renomearVariavel(texto, c.chave, nome), c.guardada ? definicoesRenomeadas(definicoes, c.chave, nome) : definicoes);
                aoAbrir(chaveDaVariavel(nome));
              }} />
          ))}
        </ul>
      )}
      {automaticas.length > 0 && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {automaticas.map((a) => `{{${a.nome}}}`).join(", ")} {automaticas.length === 1 ? "é preenchido" : "são preenchidos"} sozinho{automaticas.length === 1 ? "" : "s"} ({automaticas.map((a) => VARIAVEIS_AUTOMATICAS[a.chave]?.descricao).join(", ")}).
        </p>
      )}
      {sobrando.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-medium text-muted-foreground">Guardados, mas fora do texto</p>
          {sobrando.map((d) => (
            <div key={d.chave} data-slot="campo-sobrando" className="flex items-center gap-1.5 rounded-lg bg-muted/60 px-2.5 py-1.5 text-[13px]">
              <IconeDoTipo tipo={d.tipo} className="text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{d.rotulo || d.chave}</span>
              {!somenteLeitura && (
                <>
                  <Button variant="ghost" size="sm" onClick={() => aoMudar(`${texto.replace(/\s+$/, "")}${texto.trim() ? "\n" : ""}{{${d.chave}}}`, definicoes)}><Plus /> Pôr no fim</Button>
                  <Button variant="ghost" size="icon-sm" aria-label={`Esquecer o campo ${d.rotulo || d.chave}`} onClick={() => aoMudar(texto, semDefinicao(definicoes, d.chave))}><Trash2 /></Button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ItemDeCampo({ campo, aberto, aoAlternar, aoSalvar, aoEsquecer, aoRenomear, outros, somenteLeitura }: {
  campo: CampoDoPrompt; aberto: boolean; aoAlternar: () => void; aoSalvar: (d: DefinicaoDeVariavel) => void; aoEsquecer: () => void;
  aoRenomear: (nome: string) => void; outros: string[]; somenteLeitura: boolean;
}) {
  const { toast } = useNexo();
  const { def } = campo;
  const mudar = (parte: Partial<DefinicaoDeVariavel>) => {
    const novo: DefinicaoDeVariavel = { ...def, ...parte, chave: campo.chave };
    for (const [k, v] of Object.entries(parte)) if (v === undefined || (v === "" && k !== "seSim" && k !== "seNao")) delete novo[k];
    aoSalvar(novo);
  };
  const [nome, setNome] = useState(campo.nome);
  useEffect(() => setNome(campo.nome), [campo.nome]);
  const renomear = () => {
    const limpo = nomeDeVariavel(nome);
    if (!limpo || limpo === campo.nome) { setNome(campo.nome); return; }
    if (outros.includes(chaveDaVariavel(limpo))) {
      toast("Já existe outro campo com esse nome. Escolha um nome diferente.", "erro");
      setNome(campo.nome);
      return;
    }
    aoRenomear(limpo);
  };
  const comOpcoes = def.tipo === "escolha" || def.tipo === "varias";
  const idBase = `def-${campo.chave.replace(/[^a-z0-9]+/g, "-")}`;

  return (
    <li data-slot="item-de-campo" data-campo={campo.chave} data-tipo={def.tipo} data-guardada={campo.guardada || undefined}
      className={cn("rounded-lg border bg-card shadow-xs dark:bg-input/20", aberto && "ring-[3px] ring-ring/15")}>
      <button type="button" onClick={aoAlternar} aria-expanded={aberto}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35">
        <ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform duration-150", aberto && "rotate-90")} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium">{campo.rotulo}{def.obrigatoria && <span className="text-muted-foreground"> *</span>}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {`{{${campo.nome}}}`}{campo.vezes > 1 && ` · ${campo.vezes} vezes`}{!campo.guardada && " · tipo pelo nome"}
          </span>
        </span>
        <SeloDoTipo tipo={def.tipo} />
      </button>
      {aberto && (
        <div className="flex flex-col gap-3 border-t px-3 py-3">
          <Linha rotulo="Tipo" id={`${idBase}-tipo`}>
            <Seletor id={`${idBase}-tipo`} valor={def.tipo} aoMudar={(v) => aoSalvar(comTipo({ ...def, chave: campo.chave }, v as TipoDeVariavel))} opcoes={OPCOES_DE_TIPO} disabled={somenteLeitura} aria-label="Tipo do campo" />
            <p className="text-xs leading-snug text-muted-foreground">{TIPOS_DE_CAMPO[def.tipo].explicacao}</p>
          </Linha>
          <Linha rotulo="Nome no texto" id={`${idBase}-nome`}>
            <Input id={`${idBase}-nome`} value={nome} onChange={(e) => setNome(e.target.value)} onBlur={renomear} disabled={somenteLeitura}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); renomear(); } else if (e.key === "Escape") setNome(campo.nome); }} />
            {campo.vezes > 1 && <p className="text-xs text-muted-foreground">Troca nas {campo.vezes} vezes em que aparece.</p>}
          </Linha>
          <Linha rotulo="Nome no formulário" id={`${idBase}-rotulo`}>
            <Input id={`${idBase}-rotulo`} value={def.rotulo ?? ""} onChange={(e) => mudar({ rotulo: e.target.value })} placeholder={rotuloDoCampo(campo.nome)} disabled={somenteLeitura} />
          </Linha>
          <Linha rotulo="Explicação" id={`${idBase}-ajuda`}>
            <Input id={`${idBase}-ajuda`} value={def.ajuda ?? ""} onChange={(e) => mudar({ ajuda: e.target.value })} placeholder="Uma linha que ajuda a preencher" disabled={somenteLeitura} />
          </Linha>
          {comOpcoes && (
            <Linha rotulo="Opções">
              <CampoChips valor={def.opcoes ?? []} aoMudar={(opcoes) => mudar({ opcoes: opcoes.length ? opcoes : undefined })} placeholder="Digite uma opção e Enter" />
              <CampoSwitch marcado={!!def.outro} aoMudar={(v) => mudar({ outro: v || undefined })}>Aceitar outra resposta, digitada na hora</CampoSwitch>
            </Linha>
          )}
          {def.tipo === "varias" && (
            <Linha rotulo="No texto, entra">
              <Segmentado tamanho="sm" valor={def.juntar === "lista" ? "lista" : "virgula"} aoMudar={(v) => mudar({ juntar: v === "lista" ? "lista" : undefined })} aria-label="Como as opções entram no texto"
                opcoes={[{ valor: "virgula", rotulo: "a, b e c" }, { valor: "lista", rotulo: "Uma por linha" }]} />
            </Linha>
          )}
          {def.tipo === "sim_nao" && (
            <>
              <Linha rotulo="Quando é sim, entra no texto" id={`${idBase}-sim`}>
                <Textarea id={`${idBase}-sim`} rows={2} value={def.seSim ?? "Sim"} onChange={(e) => mudar({ seSim: e.target.value })} placeholder="Nada" className="text-[13px]" disabled={somenteLeitura} />
              </Linha>
              <Linha rotulo="Quando é não, entra no texto" id={`${idBase}-nao`}>
                <Textarea id={`${idBase}-nao`} rows={2} value={def.seNao ?? "Não"} onChange={(e) => mudar({ seNao: e.target.value })} placeholder="Nada (a linha some)" className="text-[13px]" disabled={somenteLeitura} />
              </Linha>
            </>
          )}
          {def.tipo === "tarefa" && (
            <Linha rotulo="Quanto da tarefa entra">
              <Segmentado tamanho="sm" valor={def.detalhe === "completo" ? "completo" : "resumo"} aoMudar={(v) => mudar({ detalhe: v === "completo" ? "completo" : undefined })} aria-label="Quanto da tarefa entra"
                opcoes={[{ valor: "resumo", rotulo: "Resumo" }, { valor: "completo", rotulo: "Linha do tempo inteira" }]} />
            </Linha>
          )}
          {def.tipo !== "tarefa" && def.tipo !== "pagina" && <ValorInicial def={def} aoMudar={(padrao) => mudar({ padrao })} somenteLeitura={somenteLeitura} />}
          <CampoSwitch marcado={!!def.obrigatoria} aoMudar={(v) => mudar({ obrigatoria: v || undefined })}>Obrigatório para copiar</CampoSwitch>
          {campo.guardada && !somenteLeitura && (
            <Button variant="ghost" size="sm" className="self-start" onClick={aoEsquecer} data-slot="esquecer-definicao">
              <RotateCcw /> Voltar ao tipo pelo nome
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

function Linha({ rotulo, id, children }: { rotulo: string; id?: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="text-xs">{rotulo}</Label>
      {children}
    </div>
  );
}

/** O valor com que o campo começa em Usar, no controle do tipo. */
function ValorInicial({ def, aoMudar, somenteLeitura }: { def: DefinicaoDeVariavel; aoMudar: (v: string | undefined) => void; somenteLeitura: boolean }) {
  const p = def.padrao ?? "";
  let controle: ReactNode;
  switch (def.tipo) {
    case "longo":
      controle = <Textarea rows={2} value={p} onChange={(e) => aoMudar(e.target.value)} placeholder="Vazio" className="text-[13px]" disabled={somenteLeitura} aria-label="Valor inicial" />;
      break;
    case "escolha":
      controle = (
        <Seletor valor={def.opcoes?.includes(p) ? p : ""} aoMudar={(v) => aoMudar(v || undefined)} aria-label="Valor inicial"
          opcoes={[{ valor: "", rotulo: "Nenhum" }, ...(def.opcoes ?? []).map((o) => ({ valor: o, rotulo: o }))]} disabled={somenteLeitura} />
      );
      break;
    case "varias": {
      const marcadas = listaDoValor(p);
      controle = (
        <div className="flex flex-col gap-1.5">
          {(def.opcoes ?? []).map((o) => (
            <label key={o} className="flex cursor-pointer items-center gap-2 text-[13px]">
              <Checkbox checked={marcadas.includes(o)} disabled={somenteLeitura}
                onCheckedChange={(v) => { const nova = v ? [...marcadas, o] : marcadas.filter((x) => x !== o); aoMudar(nova.length ? nova.join("\n") : undefined); }} />
              {o}
            </label>
          ))}
          {!def.opcoes?.length && <p className="text-xs text-muted-foreground">Acrescente as opções acima.</p>}
        </div>
      );
      break;
    }
    case "data": {
      const modo = p === "hoje" ? "hoje" : /^\d{4}-\d{2}-\d{2}$/.test(p) ? "data" : "nenhum";
      controle = (
        <div className="flex flex-col gap-1.5">
          <Segmentado tamanho="sm" valor={modo} aria-label="Valor inicial"
            aoMudar={(v) => aoMudar(v === "hoje" ? "hoje" : v === "nenhum" ? undefined : hojeISO())}
            opcoes={[{ valor: "nenhum", rotulo: "Nenhum" }, { valor: "hoje", rotulo: "Hoje" }, { valor: "data", rotulo: "Uma data" }]} />
          {modo === "data" && <SeletorData valor={p} aoMudar={(v) => aoMudar(v || undefined)} aria-label="Data inicial" />}
        </div>
      );
      break;
    }
    case "sim_nao":
      controle = (
        <Segmentado tamanho="sm" valor={p === "sim" ? "sim" : "nao"} aoMudar={(v) => aoMudar(v === "sim" ? "sim" : undefined)} aria-label="Começa com"
          opcoes={[{ valor: "nao", rotulo: "Não" }, { valor: "sim", rotulo: "Sim" }]} />
      );
      break;
    default:
      controle = <Input value={p} onChange={(e) => aoMudar(e.target.value)} placeholder="Vazio" disabled={somenteLeitura} aria-label="Valor inicial" inputMode={def.tipo === "numero" ? "decimal" : undefined} />;
  }
  return <Linha rotulo={def.tipo === "sim_nao" ? "Começa com" : "Valor inicial"}>{controle}</Linha>;
}
