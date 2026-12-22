"use client";

// O céu de agora (4.0): o período do dia, se a letra por cima dele é clara e se o horizonte está à vista.
// A barra superior (components/shell/BarraSuperior.tsx) também usa: na tela Hoje ela fica por cima do céu.

import { usePathname } from "next/navigation";
import { useTema } from "@/components/Raiz";
import { useMinuto } from "@/components/jornada/pecas";
import { ceuPedeLetraClara, periodoDoCeu } from "@/lib/horizonte";
import { useTelaHoje } from "@/lib/tela-hoje";

export function useCeu() {
  const agora = useMinuto();
  const { resolvido } = useTema();
  const { telaHoje } = useTelaHoje();
  const naTelaHoje = usePathname() === "/";
  const periodo = periodoDoCeu(agora);
  const visivel = naTelaHoje && !telaHoje.ocultos.includes("horizonte");
  // No tema escuro as letras já são claras; no claro, o que fica por cima do céu da noite usa as cores do escuro.
  const escopo = visivel && resolvido === "claro" && ceuPedeLetraClara(periodo, false) ? "tema-escuro" : "";
  return { agora, periodo, visivel, escopo };
}
