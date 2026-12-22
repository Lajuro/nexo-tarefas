import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import localFont from "next/font/local";
import "./globals.css";
import { Provider } from "@/components/Provider";
import { Raiz } from "@/components/Raiz";
import { SCRIPT_APARENCIA } from "@/lib/aparencia";
import { SCRIPT_TEMA } from "@/lib/tema";
import { Shell } from "@/components/Shell";

// As letras do Nexo (4.0), empacotadas na pasta do app (nada é buscado na internet; licenças OFL ao lado dos arquivos):
// Mona Sans, larga, nos títulos e nos números; Figtree no texto da interface. A Geist continua como opção.
const titulo = localFont({ src: "./fontes/mona-sans.woff2", variable: "--letra-mona", weight: "200 900", declarations: [{ prop: "font-stretch", value: "75% 125%" }], display: "swap" });
const texto = localFont({ src: "./fontes/figtree.woff2", variable: "--letra-figtree", weight: "300 900", display: "swap" });

export const metadata: Metadata = {
  title: "Nexo · cérebro de tarefas",
  description: "Organizador de tarefas offline-first",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${titulo.variable} ${texto.variable} ${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_APARENCIA }} />
      </head>
      <body>
        <Raiz>
          <Provider>
            <Shell>{children}</Shell>
          </Provider>
        </Raiz>
      </body>
    </html>
  );
}
