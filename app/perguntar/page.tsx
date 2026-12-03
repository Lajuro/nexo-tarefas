"use client";

// Perguntar (3.33): a conversa com o Copilot. A tela mora em components/perguntar/TelaPerguntar.tsx e as contas
// em lib/conversa.ts.

import { Suspense } from "react";
import { TelaPerguntar } from "@/components/perguntar/TelaPerguntar";

export default function Perguntar() {
  // useSearchParams exige Suspense no Next 16.
  return <Suspense><TelaPerguntar /></Suspense>;
}
