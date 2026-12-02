// PDF das páginas baixadas (3.29), só no servidor. Quem faz o PDF é o Edge ou o Chrome que já estão no
// computador, sem janela ("headless", modo sem tela, que existe nos dois), imprimindo o HTML que
// lib/exportar-paginas.ts montou. Sem dependência nova: imprimir é o que o navegador sabe fazer melhor
// (quebra de página, letras, tabelas) e o Edge vem com o Windows.
//
// Regras:
// - o HTML e o PDF ficam numa pasta temporária do sistema, criada para cada PDF e apagada no fim. Nada é gravado
//   na pasta de dados;
// - o navegador é chamado com a lista de argumentos (execFile, sem shell): nada do texto das páginas vira comando;
// - o perfil do navegador também é temporário (não usa o do usuário, não abre extensões, não sincroniza) e o HTML
//   leva uma política de conteúdo que não deixa rodar script nem buscar nada fora do próprio arquivo;
// - no máximo 3 navegadores ao mesmo tempo, cada um com 60 s de prazo.
// Sem Edge e sem Chrome, a tela oferece imprimir pelo próprio navegador ("Salvar como PDF") ou baixar em HTML.

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** Os lugares onde costumam estar o Edge e o Chrome, em ordem de preferência. `NEXO_NAVEGADOR` passa na frente. */
export function candidatosANavegador(env: NodeJS.ProcessEnv = process.env, plataforma: NodeJS.Platform = process.platform): string[] {
  const lista: string[] = [];
  if (env.NEXO_NAVEGADOR) lista.push(env.NEXO_NAVEGADOR);
  if (plataforma === "win32") {
    const bases = [env["ProgramFiles(x86)"], env.ProgramFiles, env.LOCALAPPDATA].filter((b): b is string => !!b);
    for (const b of bases) lista.push(path.win32.join(b, "Microsoft", "Edge", "Application", "msedge.exe"));
    for (const b of bases) lista.push(path.win32.join(b, "Google", "Chrome", "Application", "chrome.exe"));
  } else if (plataforma === "darwin") {
    lista.push(
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
    );
  } else {
    lista.push(
      "/usr/bin/microsoft-edge",
      "/usr/bin/microsoft-edge-stable",
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/snap/bin/chromium",
      "/opt/pw-browsers/chromium",
    );
  }
  return lista;
}

let achado: string | null | undefined;

/** O navegador que vai fazer o PDF, ou null se não há nenhum. Procura uma vez por processo. */
export function acharNavegador(): string | null {
  if (achado !== undefined) return achado;
  achado = candidatosANavegador().find((c) => {
    try {
      return existsSync(c);
    } catch {
      return false;
    }
  }) ?? null;
  return achado;
}

const MAX_AO_MESMO_TEMPO = 3;
const PRAZO_MS = 60_000;
let rodando = 0;
const esperando: (() => void)[] = [];

async function comVaga<T>(fn: () => Promise<T>): Promise<T> {
  if (rodando >= MAX_AO_MESMO_TEMPO) await new Promise<void>((ok) => esperando.push(ok));
  rodando++;
  try {
    return await fn();
  } finally {
    rodando--;
    esperando.shift()?.();
  }
}

/** Os argumentos do navegador. Exportado para o teste conferir que nada do conteúdo entra aqui. */
export function argumentosDoNavegador(entrada: string, saida: string, perfil: string, plataforma: NodeJS.Platform = process.platform): string[] {
  const args = [
    "--headless",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-sync",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-default-apps",
    "--mute-audio",
    "--no-pdf-header-footer",
    "--print-to-pdf-no-header",
    `--user-data-dir=${perfil}`,
    `--print-to-pdf=${saida}`,
  ];
  // como administrador no Linux (um servidor de testes), o Chrome se recusa a abrir com a proteção ligada
  if (plataforma === "linux" && typeof process.getuid === "function" && process.getuid() === 0) args.push("--no-sandbox");
  args.push(pathToFileURL(entrada).href);
  return args;
}

/** Imprime o HTML em PDF. Lança erro com uma mensagem para a tela se não há navegador ou se ele falhou. */
export function htmlParaPdf(html: string): Promise<Buffer> {
  const navegador = acharNavegador();
  if (!navegador) return Promise.reject(new Error("Não achei o Edge nem o Chrome neste computador para fazer o PDF."));
  return comVaga(async () => {
    const pasta = await fs.mkdtemp(path.join(os.tmpdir(), "nexo-pdf-"));
    try {
      const entrada = path.join(pasta, "pagina.html");
      const saida = path.join(pasta, "pagina.pdf");
      await fs.writeFile(entrada, html, "utf8");
      await new Promise<void>((ok, falha) => {
        execFile(
          navegador,
          argumentosDoNavegador(entrada, saida, path.join(pasta, "perfil")),
          { timeout: PRAZO_MS, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
          (erro) => {
            // o Chrome às vezes sai com código diferente de zero mesmo tendo gravado o PDF: quem decide é o arquivo
            if (erro && !existsSync(saida)) falha(erro);
            else ok();
          },
        );
      });
      const pdf = await fs.readFile(saida).catch(() => null);
      if (!pdf || pdf.length < 5 || pdf.subarray(0, 5).toString("latin1") !== "%PDF-") {
        throw new Error("O navegador não conseguiu fazer o PDF. Tente baixar em HTML.");
      }
      return pdf;
    } finally {
      await fs.rm(pasta, { recursive: true, force: true }).catch(() => {});
    }
  });
}
