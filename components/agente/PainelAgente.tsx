"use client";

// Configurações > Agente (3.43): o lado do dono da porta do agente. O interruptor (deste PC), o que dizer ao
// agente para ele começar, e "O que o agente fez", com Desfazer em cada ação. A regra toda está em lib/agente.ts
// e lib/agente-servidor.ts; esta tela só fala com /api/agente/atividade.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Bot, Check, Copy, History, LoaderCircle, PlugZap, Undo2 } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { Painel, copiarTexto } from "@/components/comum";
import { Button } from "@/components/ui/button";
import { CampoSwitch, Segmentado } from "@/components/ui/controles";
import { PainelDaCaixa } from "./CaixaDoAgente";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/diversos";
import { dataRelativa, formatarDataHora } from "@/lib/tipos";

interface Acao { id: string; em: string; agente: string; ferramenta: string; resumo: string; alvo: { tarefaId?: string; rota?: string } | null; desfeita_em: string | null; desfeita_por: string | null; aprovada_pelo_dono?: boolean }
type Modo = "direto" | "propor";
interface Estado { ligado: boolean; desde: string | null; porVariavel: boolean; modo: Modo; pastaDoApp: string; acoes: Acao[] }

async function pedir<T>(url: string, corpo?: unknown): Promise<T> {
  const r = await fetch(url, corpo === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.erro) throw new Error(j.erro || `Erro ${r.status}`);
  return j as T;
}

/** O que colar na conversa com o agente para ele saber onde está o Nexo e como usá-lo. */
export function instrucoesParaOAgente(pasta: string): string {
  return [
    "Você vai me ajudar a tocar o meu trabalho pelo Nexo, o meu organizador de tarefas, que está aberto nesta máquina.",
    `A pasta do Nexo é: ${pasta}`,
    "1. Leia o guia docs/agente.md, nessa pasta: ele explica como o Nexo pensa e o que você pode e não pode fazer.",
    "2. Para ler e mudar o Nexo, rode nessa pasta: node scripts/nexo.mjs <ferramenta> --parametro valor",
    "   (sem argumentos, ele mostra a ajuda com todas as ferramentas). A resposta é sempre JSON.",
    "3. Comece por: node scripts/nexo.mjs resumo",
    "4. Assine o que fizer: defina a variável NEXO_AGENTE com o seu nome.",
    "Quando eu contar que algo aconteceu, registre na tarefa certa. Na dúvida sobre qual tarefa, me pergunte. Depois de mudar algo, me diga o que mudou.",
  ].join("\n");
}

const configDoMcp = (pasta: string) =>
  JSON.stringify({ mcpServers: { nexo: { command: "node", args: [`${pasta.replace(/\\/g, "/")}/scripts/nexo.mjs`, "mcp"], env: { NEXO_AGENTE: "Devin" } } } }, null, 2);

function Copiavel({ texto, rotulo }: { texto: string; rotulo: string }) {
  const { toast } = useNexo();
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="rounded-lg bg-muted/60 p-2.5">
      <pre className="texto-pre max-h-56 overflow-auto font-mono text-xs leading-relaxed">{texto}</pre>
      <div className="mt-2 flex justify-end">
        <Button size="sm" variant="outline" data-slot="copiar-para-o-agente" onClick={async () => {
          if (await copiarTexto(texto)) { setCopiado(true); setTimeout(() => setCopiado(false), 1800); } else toast("Não consegui copiar. Selecione o texto e copie à mão.", "erro");
        }}>
          {copiado ? <Check /> : <Copy />} {copiado ? "Copiado" : rotulo}
        </Button>
      </div>
    </div>
  );
}

export function PainelAgente() {
  const { toast, recarregar } = useNexo();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [mudando, setMudando] = useState(false);
  const [desfazendo, setDesfazendo] = useState<string | null>(null);

  const carregar = useCallback(() => pedir<Estado>("/api/agente/atividade").then(setEstado).catch(() => {}), []);
  useEffect(() => {
    void carregar();
    // a lista acompanha o agente: o Provider avisa quando ele mexeu
    const aoMexer = () => void carregar();
    window.addEventListener("nexo:agente-mexeu", aoMexer);
    return () => window.removeEventListener("nexo:agente-mexeu", aoMexer);
  }, [carregar]);

  const ligar = async (v: boolean) => {
    setMudando(true);
    try {
      await pedir("/api/agente/atividade", { acao: v ? "ligar" : "desligar" });
      await carregar();
      window.dispatchEvent(new CustomEvent("nexo:agente-porta"));
      toast(v ? "Porta do agente ligada. Agora diga ao agente como usar (o texto está logo abaixo)." : "Porta do agente desligada. Nenhum agente lê nem muda o Nexo por ela.", "info");
    } catch (e) {
      toast((e as Error).message, "erro");
    }
    setMudando(false);
  };

  const mudarModo = async (modo: Modo) => {
    if (modo === estado?.modo) return;
    setMudando(true);
    try {
      await pedir("/api/agente/atividade", { acao: "modo", modo });
      await carregar();
      window.dispatchEvent(new CustomEvent("nexo:caixa-mudou"));
      toast(modo === "propor" ? "Agora o agente só propõe: nada é gravado sem você aprovar." : "Agora o agente grava direto. Tudo continua em \"O que o agente fez\", com Desfazer.", "info");
    } catch (e) {
      toast((e as Error).message, "erro");
    }
    setMudando(false);
  };

  const desfazer = async (a: Acao) => {
    setDesfazendo(a.id);
    try {
      await pedir("/api/agente/atividade", { acao: "desfazer", id: a.id });
      await Promise.all([recarregar(), carregar()]);
      toast("Desfeito. Ficou como estava antes do agente.");
    } catch (e) {
      toast((e as Error).message, "erro");
    }
    setDesfazendo(null);
  };

  if (!estado) return null;
  const acoes = estado.acoes;
  return (
    <div data-slot="painel-agente" data-ligado={estado.ligado ? "sim" : "nao"} className="grid items-start gap-4 lg:grid-cols-2">
      <PainelDaCaixa />
      <Painel titulo="Porta do agente" icone={<PlugZap />}>
        <p className="text-[13px] leading-snug text-muted-foreground">
          Com a porta ligada, um agente de IA que roda nesta máquina (Devin, Claude Code, Codex) consegue ler as suas tarefas e mexer nelas por você:
          registrar o que aconteceu, criar tarefa, anotar e concluir passos, escrever páginas, começar e fechar o dia, bater o ponto. Você conversa com ele, e ele ajusta o Nexo.
        </p>
        <CampoSwitch className="mt-3" marcado={estado.ligado} aoMudar={(v) => !mudando && !estado.porVariavel && void ligar(v)}>
          <span className="text-[13px] font-medium">Deixar um agente de IA usar o Nexo</span>
        </CampoSwitch>
        {estado.porVariavel && <p className="mt-2 text-xs text-muted-foreground">Ligada pela variável NEXO_AGENTE_LIGADO do servidor. Para desligar, tire a variável e reinicie o Nexo.</p>}
        <div data-slot="modo-do-agente" data-modo={estado.modo} className="mt-4 flex flex-col gap-1.5">
          <p className="text-[13px] font-medium">Quando o agente quer mudar algo</p>
          <Segmentado<Modo>
            aria-label="Quando o agente quer mudar algo"
            valor={estado.modo}
            aoMudar={(m) => !mudando && void mudarModo(m)}
            className="self-start"
            opcoes={[{ valor: "direto", rotulo: "O agente grava direto" }, { valor: "propor", rotulo: "O agente só propõe" }]}
          />
          <p className="text-xs leading-relaxed text-muted-foreground">
            {estado.modo === "propor"
              ? "O agente prepara cada mudança e nada é gravado até você aprovar, em \"Esperando você\" (aqui e na tela Hoje). Ler ele lê normalmente."
              : "O agente grava na hora. Tudo fica ao lado, em \"O que o agente fez\", e dá para desfazer."}
          </p>
        </div>
        <ul className="mt-3 flex list-disc flex-col gap-1 pl-4 text-xs leading-relaxed text-muted-foreground">
          <li>O agente não apaga nada: não mexe em backup, lixeira, importação nem na pasta de dados.</li>
          <li>Tudo o que ele muda aparece ao lado, em &quot;O que o agente fez&quot;, e dá para desfazer.</li>
          <li>O que o agente lê sai do Nexo e vai para o serviço de IA dele. Ligue só se isso é permitido para os seus dados de trabalho.</li>
          <li>Vale só neste PC, e só para programas desta máquina: o Nexo continua fechado para a rede.</li>
        </ul>
        {estado.ligado && (
          <div data-slot="como-ligar-o-agente" className="mt-4 flex flex-col gap-2">
            <p className="text-[13px] font-medium">Cole isto na conversa com o agente</p>
            <Copiavel texto={instrucoesParaOAgente(estado.pastaDoApp)} rotulo="Copiar" />
            <Collapsible>
              <CollapsibleTrigger className="text-xs text-muted-foreground underline-offset-2 hover:underline">O agente usa MCP? Veja a configuração</CollapsibleTrigger>
              <CollapsibleContent>
                <p className="mb-2 mt-2 text-xs leading-relaxed text-muted-foreground">
                  O mesmo comando fala MCP (stdio): as ferramentas aparecem para o agente sem ele precisar do terminal. Troque o nome em NEXO_AGENTE se quiser.
                </p>
                <Copiavel texto={configDoMcp(estado.pastaDoApp)} rotulo="Copiar a configuração" />
              </CollapsibleContent>
            </Collapsible>
          </div>
        )}
      </Painel>

      <Painel titulo="O que o agente fez" icone={<History />} contagem={acoes.length || undefined} corpoClassName="p-0">
        {acoes.length > 0 && (
          <ul data-slot="atividade-do-agente" className="max-h-[32rem] divide-y overflow-y-auto">
            {acoes.map((a) => {
              const destino = a.alvo?.tarefaId ? `/tarefas/${a.alvo.tarefaId}` : a.alvo?.rota ?? null;
              const dia = a.em.slice(0, 10);
              return (
                <li key={a.id} data-slot="acao-do-agente" data-desfeita={a.desfeita_em ? "sim" : undefined} className="flex items-start gap-2.5 px-3.5 py-2.5">
                  <Bot className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className={a.desfeita_em ? "text-[13px] leading-snug text-muted-foreground line-through" : "text-[13px] leading-snug"}>
                      {destino && !a.desfeita_em ? <Link href={destino} className="underline-offset-2 hover:underline">{a.resumo}</Link> : a.resumo}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {a.agente} · {dataRelativa(dia) || dia}, {formatarDataHora(a.em).split(" ")[1] ?? ""}
                      {a.aprovada_pelo_dono && " · você aprovou"}
                      {a.desfeita_em && ` · desfeita por ${a.desfeita_por === "Você" ? "você" : a.desfeita_por ?? "você"}`}
                    </p>
                  </div>
                  {!a.desfeita_em && (
                    <Button size="sm" variant="ghost" data-slot="desfazer-acao-do-agente" disabled={!!desfazendo} onClick={() => void desfazer(a)}>
                      {desfazendo === a.id ? <LoaderCircle className="animate-spin" /> : <Undo2 />} Desfazer
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Painel>
    </div>
  );
}
