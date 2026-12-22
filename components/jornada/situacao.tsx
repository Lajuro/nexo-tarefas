"use client";

// A cara de cada situação de um dia (4.1): a mesma na faixa da semana, no calendário do mês e na lista de dias para
// lançar. Quem decide a situação é situacaoDoDia() (lib/lancamentos.ts); aqui só o nome, o ícone e a cor.
// Âmbar é o que pede um lançamento; o resto é neutro, porque um dia comum não precisa chamar atenção.

import { CircleAlert, CircleCheck, CircleDashed, type LucideIcon, Palmtree, PartyPopper, Timer } from "lucide-react";
import type { SituacaoDoDia } from "@/lib/lancamentos";

export const VISUAL_DA_SITUACAO: Record<SituacaoDoDia, { nome: string; icone: LucideIcon | null; cor: string }> = {
  lancado: { nome: "Lançado", icone: CircleCheck, cor: "text-sucesso" },
  andamento: { nome: "Em andamento", icone: Timer, cor: "text-primary-texto" },
  "sem-saida": { nome: "Falta a saída", icone: CircleAlert, cor: "text-alerta" },
  faltando: { nome: "Não lançado", icone: CircleDashed, cor: "text-alerta" },
  hoje: { nome: "Sem entrada", icone: null, cor: "text-muted-foreground" },
  folga: { nome: "Folga", icone: Palmtree, cor: "text-muted-foreground" },
  feriado: { nome: "Feriado", icone: PartyPopper, cor: "text-muted-foreground" },
  livre: { nome: "Livre", icone: null, cor: "text-muted-foreground" },
  futuro: { nome: "", icone: null, cor: "text-muted-foreground" },
  antes: { nome: "", icone: null, cor: "text-muted-foreground" },
};

export const pedeLancamento = (s: SituacaoDoDia) => s === "faltando" || s === "sem-saida";

export const corDoSaldo = (min: number | null) => (min == null || min === 0 ? "text-muted-foreground" : min > 0 ? "text-sucesso" : "text-destructive");

export const diaCurto = (data: string) => `${data.slice(8)}/${data.slice(5, 7)}`;
