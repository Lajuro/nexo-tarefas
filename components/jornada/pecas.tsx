"use client";

// Peças comuns da jornada (rotina do dia e ponto): o relógio que anda sozinho, o acesso aos dados,
// as ações do ponto e o campo de hora digitável.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Coffee, ListTodo, type LucideIcon, Minus, Plus, Wrench } from "lucide-react";
import { oferecerDesfazer } from "@/components/desfazer";
import { useNexo } from "@/components/Provider";
import { Input } from "@/components/ui/input";
import {
  type Jornada, comConfig, comDia, comDiaReaberto, comEntrada, comPausaEncerrada, comPausaIniciada, comSaida, contarPonto, diaDe, duracao, emHora, lerHora, lerJornada,
} from "@/lib/jornada";
import { comDiasDeAntes, comPausaPlanejada, comVariosDias, lerDuracao } from "@/lib/lancamentos";
import type { ConfigDaJornada, DiaDaJornada, TipoDeBloco } from "@/lib/tipos";
import { cn } from "@/lib/utils";

export const minutoDeAgora = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

/** A hora de agora, "HH:MM". */
export const horaDeAgora = () => emHora(minutoDeAgora());

/**
 * O minuto do dia (0 a 1439), que anda sozinho. Confere a cada 15 segundos e quando a janela volta a
 * ter foco: o relógio de uma janela em segundo plano pode atrasar.
 */
export function useMinuto(): number {
  const [min, setMin] = useState(minutoDeAgora);
  useEffect(() => {
    const conferir = () => setMin(minutoDeAgora());
    const id = setInterval(conferir, 15_000);
    document.addEventListener("visibilitychange", conferir);
    window.addEventListener("focus", conferir);
    conferir();
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", conferir);
      window.removeEventListener("focus", conferir);
    };
  }, []);
  return min;
}

/** A jornada lida dos dados e as duas gravações: de um dia e da configuração. */
export function useJornada() {
  const { dados, salvarJornada, toast } = useNexo();
  const jornada: Jornada = useMemo(() => lerJornada(dados?.jornada), [dados?.jornada]);
  /** Muda um dia. A função recebe o dia e a configuração mais recentes. */
  const salvarDia = useCallback(
    (data: string, fn: (dia: DiaDaJornada, config: ConfigDaJornada) => DiaDaJornada) =>
      salvarJornada((items) => {
        const config = lerJornada({ rev: 0, items }).config;
        return comDia(items, data, (dia) => fn(dia, config));
      }),
    [salvarJornada],
  );
  const salvarConfig = useCallback((fn: (c: ConfigDaJornada) => ConfigDaJornada) => salvarJornada((items) => comConfig(items, fn)), [salvarJornada]);
  /** Muda vários dias numa gravação só e oferece desfazer. O desfazer devolve só esses dias, e recusa se um deles mudou depois. */
  const salvarDias = useCallback(
    async (datas: readonly string[], fn: (dia: DiaDaJornada, config: ConfigDaJornada) => DiaDaJornada, texto: string, opcoes?: { outra?: { label: string; onClick: () => void } }) => {
      const antes = new Map<string, DiaDaJornada | undefined>();
      const gravados = new Map<string, string>();
      const ok = await salvarJornada((items) => {
        const { config, dias } = lerJornada({ rev: 0, items });
        antes.clear();
        gravados.clear();
        for (const d of datas) antes.set(d, dias.get(d));
        const novos = comVariosDias(items, datas, (dia) => fn(dia, config));
        for (const x of novos) if (antes.has(x.id)) gravados.set(x.id, x.atualizadoEm);
        return novos;
      });
      if (!ok) return false;
      oferecerDesfazer(texto, async () => {
        let mexeram = false;
        const voltou = await salvarJornada((items) => {
          mexeram = items.some((x) => gravados.has(x.id) && gravados.get(x.id) !== x.atualizadoEm);
          return mexeram ? items : comDiasDeAntes(items, antes);
        });
        if (mexeram) toast(datas.length > 1 ? "Um desses dias mudou depois, então não desfiz." : "O dia mudou depois, então não desfiz.", "erro");
        return voltou && !mexeram;
      }, opcoes);
      return true;
    },
    [salvarJornada, toast],
  );
  return { jornada, salvarDia, salvarDias, salvarConfig, pronta: !!dados, ilegivel: (dados?.jornada?.rev ?? 0) < 0 };
}

/** As ações do ponto de um dia, com o aviso do que mudou. Sem hora informada, vale a hora de agora. */
export function usePonto(data: string) {
  const { toast } = useNexo();
  const { jornada, salvarDia } = useJornada();
  const entrar = useCallback(
    async (hora = horaDeAgora(), pausaMin?: number) => {
      let previsao = "";
      const ok = await salvarDia(data, (dia, config) => {
        const novo = comEntrada(pausaMin == null ? dia : comPausaPlanejada(dia, pausaMin), hora, config);
        const conta = contarPonto(config, novo, data, null);
        previsao = conta.saidaPrevista != null ? `Com ${duracao(conta.esperado)} de trabalho e ${duracao(conta.pausaNaPrevisao)} de pausa, você sai às ${emHora(conta.saidaPrevista)}.` : "Hoje não é dia de expediente: o que você trabalhar conta como hora extra.";
        return novo;
      });
      if (ok) toast(`Entrada às ${hora}. ${previsao}`);
    },
    [data, salvarDia, toast],
  );
  const pausar = useCallback(
    async (hora = horaDeAgora()) => {
      if (await salvarDia(data, (dia) => comPausaIniciada(dia, hora))) toast(`Pausa às ${hora}.`);
    },
    [data, salvarDia, toast],
  );
  const voltar = useCallback(
    async (hora = horaDeAgora()) => {
      if (await salvarDia(data, (dia) => comPausaEncerrada(dia, hora))) toast(`De volta às ${hora}.`);
    },
    [data, salvarDia, toast],
  );
  const sair = useCallback(
    async (hora = horaDeAgora()) => {
      const entrada = diaDe(jornada, data).ponto.entrada;
      if (entrada && hora <= entrada) {
        toast("A saída tem que ser depois da entrada. Ajuste os horários do dia.", "erro");
        return false;
      }
      const ok = await salvarDia(data, (dia) => comSaida(dia, hora));
      if (ok) toast(`Dia encerrado às ${hora}.`);
      return ok;
    },
    [data, jornada, salvarDia, toast],
  );
  const reabrir = useCallback(() => salvarDia(data, (dia) => comDiaReaberto(dia)), [data, salvarDia]);
  return { entrar, pausar, voltar, sair, reabrir };
}

export const VISUAL_DO_BLOCO: Record<TipoDeBloco, { nome: string; icone: LucideIcon; caixa: string; texto: string; ponto: string; trilho: string }> = {
  tarefa: { nome: "Tarefa", icone: ListTodo, caixa: "border-primary/25 bg-card bg-[linear-gradient(color-mix(in_oklab,var(--primary)_10%,transparent)_0_100%)] hover:border-primary/50", texto: "text-primary-texto", ponto: "bg-primary", trilho: "before:bg-primary" },
  atividade: { nome: "Atividade", icone: Wrench, caixa: "border-info/25 bg-card bg-[linear-gradient(color-mix(in_oklab,var(--info)_10%,transparent)_0_100%)] hover:border-info/50", texto: "text-info", ponto: "bg-info", trilho: "before:bg-info" },
  pausa: { nome: "Pausa", icone: Coffee, caixa: "border-border bg-muted hover:border-foreground/25", texto: "text-muted-foreground", ponto: "bg-muted-foreground/60", trilho: "before:bg-muted-foreground/50" },
};

/** O bloco que não deu (4.2): neutro e tracejado, sem esmaecer, porque para onde ele foi é para ler. */
export const CAIXA_DO_NAO_DEU = "border-dashed border-foreground/25 bg-muted/50 bg-none text-muted-foreground hover:border-foreground/40 before:bg-muted-foreground/40";

/**
 * Campo de hora digitável: aceita "8", "815", "8:15" e "08h15", e devolve "HH:MM" (ou "" vazio).
 * Avisa a mudança ao sair do campo ou no Enter; enquanto se digita, só quando o texto já é uma hora completa.
 */
export function CampoHora({
  valor, aoMudar, className, placeholder = "00:00", id, disabled, "aria-label": ariaLabel, "aria-invalid": ariaInvalido, autoFocus,
}: {
  valor: string; aoMudar: (v: string) => void; className?: string; placeholder?: string; id?: string; disabled?: boolean; "aria-label"?: string; "aria-invalid"?: boolean; autoFocus?: boolean;
}) {
  const [texto, setTexto] = useState(valor);
  useEffect(() => setTexto(valor), [valor]);
  const confirmar = () => {
    if (!texto.trim()) {
      if (valor) aoMudar("");
      return;
    }
    const h = lerHora(texto);
    if (!h) return setTexto(valor);
    setTexto(h);
    if (h !== valor) aoMudar(h);
  };
  return (
    <Input
      id={id}
      data-slot="campo-hora"
      aria-label={ariaLabel}
      aria-invalid={ariaInvalido || undefined}
      onFocus={(e) => e.currentTarget.select()}
      inputMode="numeric"
      autoComplete="off"
      autoFocus={autoFocus}
      disabled={disabled}
      maxLength={5}
      placeholder={placeholder}
      value={texto}
      onChange={(e) => {
        const t = e.target.value;
        setTexto(t);
        if (/^([01]\d|2[0-3]):[0-5]\d$/.test(t) && t !== valor) aoMudar(t);
      }}
      onBlur={confirmar}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          confirmar();
        }
      }}
      className={cn("w-[4.6rem] text-center tabular-nums", className)}
    />
  );
}

/**
 * Campo de duração (4.1): digitável ("1h", "1h15", "45 min", "90") e com menos e mais de 15 em 15 minutos.
 * `null` é "sem valor", quando `aoLimpar` existe: o campo vazio mostra o `placeholder`.
 */
export function CampoDuracao({
  valor, aoMudar, aoLimpar, "aria-label": ariaLabel, placeholder, className, maximo = 240, disabled,
}: {
  valor: number | null; aoMudar: (min: number) => void; aoLimpar?: () => void; "aria-label": string; placeholder?: string; className?: string; maximo?: number; disabled?: boolean;
}) {
  const escrito = valor == null ? "" : valor === 0 ? "sem pausa" : duracao(valor);
  const [texto, setTexto] = useState(escrito);
  useEffect(() => setTexto(escrito), [escrito]);
  const mudar = (n: number) => aoMudar(Math.min(maximo, Math.max(0, n)));
  const confirmar = () => {
    if (texto === escrito) return;
    if (!texto.trim() && aoLimpar) return aoLimpar();
    const lido = lerDuracao(texto);
    if (lido == null) return setTexto(escrito);
    mudar(lido);
    setTexto(escrito);
  };
  const passo = "inline-flex w-7 shrink-0 items-center justify-center text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:bg-accent focus-visible:text-foreground disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-3";
  return (
    <span data-slot="campo-duracao" className={cn("inline-flex h-8 items-stretch overflow-hidden rounded-md border border-input bg-card shadow-xs transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/35", disabled && "opacity-50", className)}>
      <button type="button" className={passo} aria-label={`${ariaLabel}: menos 15 minutos`} disabled={disabled || !valor} onClick={() => mudar((valor ?? 0) - 15)}><Minus /></button>
      <input
        aria-label={ariaLabel}
        className="w-[4.6rem] min-w-0 flex-1 bg-transparent text-center text-[13px] tabular-nums outline-none placeholder:text-muted-foreground"
        value={texto}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete="off"
        maxLength={9}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={confirmar}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            confirmar();
          } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            mudar((valor ?? 0) + (e.key === "ArrowUp" ? 15 : -15));
          }
        }}
      />
      <button type="button" className={passo} aria-label={`${ariaLabel}: mais 15 minutos`} disabled={disabled || (valor ?? 0) >= maximo} onClick={() => mudar((valor ?? 0) + 15)}><Plus /></button>
    </span>
  );
}
