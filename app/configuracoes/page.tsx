"use client";

// Configurações em abas (três na 3.28, porque eram 16 painéis numa página só; a do agente é da 3.43):
//   /configuracoes               Dados: pasta, proteção (backups, export, cópia extra), saúde e lixeira
//   /configuracoes?aba=trabalho  como o Nexo te ajuda: modelos, rotina, avisos, seus nomes e o Copilot
//   /configuracoes?aba=aparencia aparência, conquistas e atalhos
//   /configuracoes?aba=agente    a porta do agente: ligar, como dizer ao agente, e o que ele fez

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Bot, Briefcase, Database, Palette } from "lucide-react";
import { useNexo } from "@/components/Provider";
import { Pagina } from "@/components/comum";
import { Segmentado } from "@/components/ui/controles";
import { PainelModelos } from "@/components/Modelos";
import { abrirNovaTarefa } from "@/components/Shell";
import { ItemLixeira, PainelLixeira, PainelPasta, PainelProtecao, PainelSaude } from "@/components/configuracoes/dados";
import { PainelAparencia, PainelAtalhos, PainelCopilot, PainelJogo, PainelQuemSouEu, PainelRotina, PainelSobre } from "@/components/configuracoes/preferencias";
import { PainelNotificacoes } from "@/components/configuracoes/Notificacoes";
import { PainelAgente } from "@/components/agente/PainelAgente";

async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: "no-store", ...init });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.erro) throw new Error(j.erro || `Erro ${r.status}`);
  return j as T;
}

const ABAS = ["dados", "trabalho", "aparencia", "agente"] as const;
type Aba = (typeof ABAS)[number];
const DESCRICAO: Record<Aba, string> = {
  dados: "Onde seus dados moram, como eles são protegidos e como voltar atrás.",
  trabalho: "Como o Nexo te ajuda no dia: modelos de tarefa, rotina e lembretes, avisos, seus nomes e o Copilot.",
  aparencia: "Como o Nexo se parece, as conquistas e os atalhos de teclado.",
  agente: "Deixar um agente de IA usar o Nexo por você, e ver (e desfazer) o que ele fez.",
};

export default function Configuracoes() {
  return <Suspense><Conteudo /></Suspense>;
}

function Conteudo() {
  const { dados, toast, recarregar } = useNexo();
  const router = useRouter();
  const params = useSearchParams();
  const pedida = params.get("aba");
  const aba: Aba = (ABAS as readonly string[]).includes(pedida ?? "") ? (pedida as Aba) : "dados";
  const [backups, setBackups] = useState<string[] | null>(null);
  const [lixeira, setLixeira] = useState<ItemLixeira[] | null>(null);
  const [fazendoBackup, setFazendoBackup] = useState(false);
  const [restaurando, setRestaurando] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const [b, l] = await Promise.all([
      pedir<{ backups?: string[] }>("/api/backup").catch(() => ({ backups: [] })),
      pedir<{ itens?: ItemLixeira[] }>("/api/lixeira").catch(() => ({ itens: [] })),
    ]);
    setBackups(b.backups || []);
    setLixeira(l.itens || []);
  }, []);

  // A lixeira muda quando uma tarefa é excluída em qualquer lugar: relê junto com os dados.
  const totalTarefas = dados?.tarefas.length ?? 0;
  useEffect(() => {
    carregar();
  }, [carregar, totalTarefas]);

  const fazerBackup = async () => {
    setFazendoBackup(true);
    try {
      await pedir("/api/backup", { method: "POST" });
      toast("Backup manual criado.");
      await carregar();
    } catch (e) {
      toast((e as Error).message, "erro");
    }
    setFazendoBackup(false);
  };

  const restaurar = async (i: ItemLixeira) => {
    setRestaurando(i.arquivo);
    try {
      await pedir("/api/lixeira", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ arquivo: i.arquivo }),
      });
      toast("Tarefa restaurada.");
      await recarregar();
      await carregar();
    } catch (e) {
      toast((e as Error).message, "erro");
    }
    setRestaurando(null);
  };

  if (!dados) return null;

  const abas = (
    <Segmentado
      aria-label="Parte das configurações"
      valor={aba}
      aoMudar={(v) => router.replace(v === "dados" ? "/configuracoes" : `/configuracoes?aba=${v}`, { scroll: false })}
      opcoes={[
        { valor: "dados", icone: <Database />, rotulo: "Dados" },
        { valor: "trabalho", icone: <Briefcase />, rotulo: "Trabalho" },
        { valor: "aparencia", icone: <Palette />, rotulo: "Aparência" },
        { valor: "agente", icone: <Bot />, rotulo: "Agente" },
      ]}
    />
  );

  return (
    <Pagina titulo="Configurações" descricao={DESCRICAO[aba]} acoes={abas}>
      <div data-slot="aba-configuracoes" data-aba={aba}>
        {aba === "dados" && (
          <>
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-4">
                <PainelPasta />
                <PainelSaude />
              </div>
              <div className="flex min-w-0 flex-col gap-4">
                <PainelProtecao backups={backups} aoFazerBackup={fazerBackup} fazendo={fazendoBackup} aoRestaurar={carregar} />
              </div>
            </div>
            <PainelLixeira className="mt-4" itens={lixeira} aoRestaurar={restaurar} restaurando={restaurando} />
          </>
        )}
        {aba === "trabalho" && (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-4">
              <PainelModelos usar={(id) => abrirNovaTarefa(null, id)} />
              <PainelQuemSouEu />
              <PainelCopilot />
            </div>
            <div className="flex min-w-0 flex-col gap-4">
              <PainelRotina />
              <PainelNotificacoes />
            </div>
          </div>
        )}
        {aba === "aparencia" && (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-4">
              <PainelAparencia />
              <PainelJogo />
            </div>
            <div className="flex min-w-0 flex-col gap-4">
              <PainelAtalhos />
            </div>
          </div>
        )}
        {aba === "agente" && <PainelAgente />}
        <div className="mt-4">
          <PainelSobre />
        </div>
      </div>
    </Pagina>
  );
}
