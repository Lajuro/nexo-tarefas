"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { Hourglass } from "lucide-react";
import { MenuContextoTarefa } from "@/components/MenuTarefa";
import { TamanhoDoPasso } from "@/components/carga/Tempo";
import { Destaque, IconeTipo, ItemPasso, PontoCor } from "@/components/comum";
import { MenuDoPasso, ResponsavelDoPasso, TextoDoPasso, usePassoNoLugar } from "@/components/tarefa/Passos";
import { SeletorData } from "@/components/ui/data";
import { Dica } from "@/components/ui/popover";
import { itemRemovivel } from "@/lib/animacoes";
import { LIMITES, dataRelativa, passoEhMeu } from "@/lib/lembretes";
import { Categoria, diasAte, dataCurta, tipoInfo } from "@/lib/tipos";
import { cn } from "@/lib/utils";
import type { Agrupamento, Pendencia } from "./agrupar";

/**
 * Uma pendência na lista. À esquerda, o que é: a caixa para concluir, o texto (um clique edita) e de onde veio.
 * À direita, com quem está e para quando, os dois editáveis no lugar, e o menu (3.34).
 * `concluido` fica true por um instante depois do clique, para o visto aparecer antes de a linha sair.
 */
export function LinhaPendencia({
  p, cat, modo, termo, concluido, aoConcluir, aoMudarPrazo,
}: {
  p: Pendencia;
  cat?: Categoria;
  modo: Agrupamento;
  termo: string;
  concluido: boolean;
  aoConcluir: (p: Pendencia) => void;
  aoMudarPrazo: (p: Pendencia, prazo: string | null) => void;
}) {
  const { tarefa, registro, passo } = p;
  const router = useRouter();
  const acoes = usePassoNoLugar(tarefa.id, registro.id, passo);
  const d = passo.prazo ? diasAte(passo.prazo) : null;
  const tomPrazo =
    d === null ? "text-muted-foreground"
    : d < 0 ? "text-destructive hover:text-destructive"
    : d === 0 ? "text-alerta hover:text-alerta"
    : "text-foreground/80";
  const origem = `${tipoInfo(registro.tipo).nome} de ${dataCurta(registro.data)}`;
  const parado = concluido || acoes.travado;

  return (
    <motion.li {...itemRemovivel} data-slot="pendencia" data-passo={passo.id} data-antigo={p.antigo || undefined} className="overflow-hidden">
      <div className="group/linha flex flex-wrap items-start gap-x-2 gap-y-0.5 rounded-lg px-2.5 py-1.5 transition-colors duration-150 hover:bg-accent/50 has-[[data-state=open]]:bg-accent/50 has-[[data-slot=campo-do-passo]]:bg-accent/50">
        <ItemPasso
          className="min-w-[min(100%,18rem)] flex-1 py-0.5"
          texto={
            <TextoDoPasso texto={passo.texto} editando={acoes.editando} aoEditar={acoes.editar} aoGuardar={acoes.guardarTexto} aoCancelar={acoes.cancelar} podeEditar={!parado}>
              <Destaque texto={passo.texto} termo={termo} />
            </TextoDoPasso>
          }
          feito={concluido}
          desabilitado={acoes.travado}
          aoAlternar={(feito) => feito && aoConcluir(p)}
          meta={
            <>
              {modo !== "tarefa" && (
                <MenuContextoTarefa tarefa={tarefa}>
                  <Link
                    href={`/tarefas/${tarefa.id}`}
                    data-slot="tarefa-da-pendencia"
                    className="inline-flex max-w-full items-center gap-1.5 rounded-sm font-medium text-foreground/75 outline-none transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    <PontoCor cor={cat?.cor} className="size-1.5" />
                    <span className="truncate">{tarefa.titulo}</span>
                  </Link>
                </MenuContextoTarefa>
              )}
              <span className="inline-flex min-w-0 items-center gap-1">
                <IconeTipo tipo={registro.tipo} className="size-3 opacity-80" />
                <span className="truncate">
                  {origem}
                  {modo === "tarefa" && registro.titulo ? `: ${registro.titulo}` : ""}
                </span>
              </span>
              {!concluido && passo.cobradoEm && <span data-slot="cobrado-em">cobrado {dataRelativa(passo.cobradoEm)}</span>}
              {p.antigo ? (
                <Dica texto={`Em aberto há mais de ${LIMITES.passoAntigo} dias. Conclua, passe para alguém ou descarte (no menu do passo).`}>
                  <span data-slot="passo-antigo" className="inline-flex items-center gap-1 rounded-sm bg-alerta/12 px-1 font-medium text-alerta">
                    <Hourglass className="size-2.5" />
                    aberto {dataRelativa(registro.data)}
                  </span>
                </Dica>
              ) : (
                <span>aberto {dataRelativa(registro.data)}</span>
              )}
            </>
          }
        />
        {/* com quem e para quando: os dois valores que se mexem sem abrir nada */}
        <div className="ml-[26px] flex shrink-0 items-center gap-0.5 @lg:ml-auto">
          {/* largura fixa quando há espaço: os responsáveis e os prazos formam colunas, e a lista se lê de cima a baixo */}
          <ResponsavelDoPasso valor={passo.responsavel ?? ""} aoMudar={acoes.mudarResponsavel} disabled={parado} className="max-w-40 @2xl:w-32" />
          {/* o tamanho (4.3) só faz sentido no que é do próprio usuário; a coluna fica, para as outras não saírem do lugar */}
          <span className="flex shrink-0 @2xl:w-[5.75rem]">
            {(passoEhMeu(passo) || !!passo.tamanhoMin) && <TamanhoDoPasso valor={passo.tamanhoMin} aoMudar={acoes.mudarTamanho} disabled={parado} />}
          </span>
          <SeletorData prazo={!concluido}
            compacto
            valor={passo.prazo ?? ""}
            aoMudar={(v) => aoMudarPrazo(p, v || null)}
            placeholder="Sem prazo"
            disabled={parado}
            aria-label={passo.prazo ? `Prazo do passo: ${dataCurta(passo.prazo)}. Clique para mudar.` : "Definir prazo do passo"}
            className={cn(
              "shrink-0 px-1.5 tabular-nums transition-[opacity,background-color,color] duration-150 @2xl:w-[10.5rem] @2xl:text-left",
              tomPrazo,
              !passo.prazo && "text-muted-foreground",
            )}
          />
          <MenuDoPasso
            texto={passo.texto}
            aoEditar={acoes.editar}
            aoDescartar={acoes.descartar}
            aoMover={acoes.mover}
            aoCobrar={acoes.cobrar}
            aoVer={() => router.push(`/tarefas/${tarefa.id}?r=${registro.id}`)}
            disabled={parado}
            className="size-7"
          />
        </div>
      </div>
    </motion.li>
  );
}
