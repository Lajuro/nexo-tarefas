"use client";

// Diagrama Mermaid na leitura (3.29): o bloco ```mermaid vira o desenho, com a barra do bloco de código
// (o nome, ver o código, copiar e ampliar). O desenho é uma <img> com o SVG no endereço: nada do SVG entra
// no documento como marcação (ver components/mermaid.ts). Com erro no código, mostra o código e o que falhou.

import { type ReactNode, useEffect, useState } from "react";
import { Check, Code, Copy, Maximize2, Workflow } from "lucide-react";
import { Modal } from "@/components/comum";
import { useTema } from "@/components/Raiz";
import { type DesenhoDoDiagrama, desenharDiagrama } from "@/components/mermaid";

export function Diagrama({ codigo, blocoDoCodigo }: { codigo: string; blocoDoCodigo: ReactNode }) {
  const { resolvido } = useTema();
  const [desenho, setDesenho] = useState<DesenhoDoDiagrama | null>(null);
  const [verCodigo, setVerCodigo] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [ampliado, setAmpliado] = useState(false);

  useEffect(() => {
    let vivo = true;
    desenharDiagrama(codigo, resolvido).then((d) => vivo && setDesenho(d));
    return () => { vivo = false; };
  }, [codigo, resolvido]);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(codigo);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1600);
    } catch {}
  };

  if (desenho && !desenho.ok) {
    return (
      <div data-slot="diagrama" data-erro>
        <p role="alert" data-slot="diagrama-erro"><Workflow aria-hidden /> {desenho.erro}</p>
        {blocoDoCodigo}
      </div>
    );
  }

  return (
    <figure data-slot="diagrama" data-pronto={desenho?.ok || undefined}>
      <div data-slot="codigo-barra">
        <span><Workflow aria-hidden /> Diagrama</span>
        <span data-slot="diagrama-acoes">
          <button type="button" data-slot="copiar-codigo" aria-pressed={verCodigo} onClick={() => setVerCodigo((v) => !v)}>
            <Code aria-hidden /> {verCodigo ? "Esconder o código" : "Ver o código"}
          </button>
          <button type="button" data-slot="copiar-codigo" aria-label="Copiar o código do diagrama" onClick={copiar}>
            {copiado ? <Check aria-hidden /> : <Copy aria-hidden />} {copiado ? "Copiado" : "Copiar"}
          </button>
          {desenho?.ok && (
            <button type="button" data-slot="copiar-codigo" aria-label="Ampliar o diagrama" onClick={() => setAmpliado(true)}>
              <Maximize2 aria-hidden /> Ampliar
            </button>
          )}
        </span>
      </div>
      {verCodigo && blocoDoCodigo}
      <div data-slot="diagrama-desenho">
        {desenho?.ok ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={desenho.url} alt="Diagrama" width={desenho.largura || undefined} height={desenho.altura || undefined} />
        ) : (
          <span data-slot="diagrama-carregando">Desenhando o diagrama...</span>
        )}
      </div>
      {desenho?.ok && (
        <Modal titulo="Diagrama" aberto={ampliado} fechar={() => setAmpliado(false)} largo="xl">
          <div data-slot="diagrama-ampliado" className="max-h-[75vh] overflow-auto rounded-lg border bg-card p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={desenho.url} alt="Diagrama ampliado" className="mx-auto h-auto max-w-none" style={{ width: Math.max(desenho.largura, 900) }} />
          </div>
        </Modal>
      )}
    </figure>
  );
}
