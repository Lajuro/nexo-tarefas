"use client";

// Importar prompts (3.30): o arquivo de "Baixar para compartilhar" (de um colega, ou de outro computador) ou o
// export completo do Nexo. Importar só soma: nada daqui é trocado nem apagado. O arquivo é entrada de fora:
// lerArquivoDePrompts() pega só os campos conhecidos, normaliza tudo e dá ids novos; nada é gravado antes da
// prévia e do clique em Importar.

import { useEffect, useMemo, useState } from "react";
import { Import } from "lucide-react";
import { Modal } from "@/components/comum";
import { useNexo } from "@/components/Provider";
import { Button } from "@/components/ui/button";
import { AreaArquivo } from "@/components/ui/chips";
import { Checkbox } from "@/components/ui/controles";
import { type LeituraDoArquivoDePrompts, camposDoPrompt, lerArquivoDePrompts } from "@/lib/biblioteca-prompts";
import type { PromptGuardado } from "@/lib/tipos";

const MAX_ARQUIVO = 5 * 1024 * 1024;

export function ImportarPrompts({ aberto, fechar, existentes, aoImportar }: {
  aberto: boolean; fechar: () => void; existentes: PromptGuardado[]; aoImportar: (novos: PromptGuardado[]) => Promise<boolean>;
}) {
  const { toast } = useNexo();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [leitura, setLeitura] = useState<LeituraDoArquivoDePrompts | null>(null);
  const [erro, setErro] = useState("");
  const [fora, setFora] = useState<Set<string>>(new Set());
  const [importando, setImportando] = useState(false);

  useEffect(() => {
    if (!aberto) { setArquivo(null); setLeitura(null); setErro(""); setFora(new Set()); }
  }, [aberto]);

  useEffect(() => {
    let vale = true;
    setLeitura(null);
    setErro("");
    setFora(new Set());
    if (!arquivo) return;
    if (arquivo.size > MAX_ARQUIVO) { setErro("O arquivo é grande demais para um arquivo de prompts (mais de 5 MB)."); return; }
    arquivo.text().then(
      (t) => {
        if (!vale) return;
        try { setLeitura(lerArquivoDePrompts(t, existentes)); } catch (e) { setErro(e instanceof Error ? e.message : "Não consegui ler o arquivo."); }
      },
      () => vale && setErro("Não consegui ler o arquivo."),
    );
    return () => { vale = false; };
    // existentes fica de fora de propósito: a leitura é do momento em que o arquivo foi escolhido
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arquivo]);

  const escolhidos = useMemo(() => (leitura?.novos ?? []).filter((p) => !fora.has(p.id)), [leitura, fora]);

  const importar = async () => {
    if (!escolhidos.length) return;
    setImportando(true);
    const ok = await aoImportar(escolhidos);
    setImportando(false);
    if (ok) {
      toast(escolhidos.length === 1 ? "1 prompt importado." : `${escolhidos.length} prompts importados.`);
      fechar();
    }
  };

  return (
    <Modal titulo="Importar prompts" descricao="Do arquivo de Baixar para compartilhar (de um colega ou de outro computador) ou do Exportar tudo do Nexo. Importar só soma: nada do que está aqui muda." aberto={aberto} fechar={fechar} largo
      rodape={<>
        <Button variant="ghost" onClick={fechar}>Cancelar</Button>
        <Button onClick={() => void importar()} disabled={!escolhidos.length || importando} data-slot="confirmar-importacao">
          <Import /> {importando ? "Importando..." : escolhidos.length === 1 ? "Importar 1 prompt" : `Importar ${escolhidos.length} prompts`}
        </Button>
      </>}>
      <div className="flex flex-col gap-3" data-slot="importar-prompts">
        <AreaArquivo arquivo={arquivo} aoMudar={setArquivo} />
        {erro && <p role="alert" className="text-xs text-destructive">{erro}</p>}
        {leitura && (
          <>
            {!leitura.novos.length ? (
              <p className="text-[13px] text-muted-foreground">Nada novo neste arquivo: {leitura.repetidos.length ? "os prompts dele já estão aqui, iguais." : "não há prompts com texto."}</p>
            ) : (
              <ul className="flex max-h-[44vh] flex-col overflow-y-auto rounded-lg border" data-slot="lista-importacao">
                {leitura.novos.map((p) => {
                  const n = camposDoPrompt(p.texto, p.variaveis ?? []).campos.length;
                  return (
                    <li key={p.id} className="flex items-start gap-2.5 border-b px-3 py-2 last:border-b-0">
                      <Checkbox className="mt-0.5" checked={!fora.has(p.id)} aria-label={`Importar ${p.titulo}`}
                        onCheckedChange={(v) => setFora((f) => { const s = new Set(f); if (v) s.delete(p.id); else s.add(p.id); return s; })} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium">{p.titulo}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {[p.quando, n ? (n === 1 ? "1 campo" : `${n} campos`) : "sem campos", p.tags.length ? p.tags.join(", ") : ""].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {(leitura.repetidos.length > 0 || leitura.ignorados > 0) && (
              <p className="text-xs leading-relaxed text-muted-foreground">
                {leitura.repetidos.length > 0 && `${leitura.repetidos.length === 1 ? "1 já está aqui igual" : `${leitura.repetidos.length} já estão aqui iguais`} e fica de fora (${leitura.repetidos.slice(0, 5).join(", ")}${leitura.repetidos.length > 5 ? "..." : ""}). `}
                {leitura.ignorados > 0 && `${leitura.ignorados === 1 ? "1 item não era" : `${leitura.ignorados} itens não eram`} um prompt e ficou de fora. `}
                Prompt com o mesmo nome de um daqui, mas texto diferente, entra com “(importado)” no nome.
              </p>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
