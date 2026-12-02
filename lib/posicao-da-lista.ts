// Onde uma lista presa a um campo cabe na janela do navegador (components/ui/flutuante.tsx). Conta pura, sem DOM,
// testada em testes/posicao-da-lista.test.mjs.
//
// Regras: abre embaixo do campo; abre em cima só quando embaixo não cabe e em cima há mais espaço; a altura máxima
// é o espaço que sobra até a borda (com 8px de folga), nunca mais que o teto pedido; e, mesmo com o campo colado na
// borda, a lista nunca some (fica com pelo menos 96px, ou a altura dela se for menor, e rola). Na horizontal, começa
// na esquerda do campo e é empurrada para dentro quando passaria da borda.

export const MARGEM_DA_LISTA = 8;

export interface PosicaoDaLista {
  /** Distância do topo da janela até o topo da lista (abrindo para baixo), ou null. */
  topo: number | null;
  /** Distância da base da janela até a base da lista (abrindo para cima), ou null. */
  base: number | null;
  esquerda: number;
  alturaMaxima: number;
  paraCima: boolean;
}

export function posicaoDaLista(
  campo: { top: number; bottom: number; left: number },
  janela: { largura: number; altura: number },
  lista: { altura: number; largura: number; alturaMaxima: number; distancia: number },
): PosicaoDaLista {
  const embaixo = janela.altura - campo.bottom - lista.distancia - MARGEM_DA_LISTA;
  const emCima = campo.top - lista.distancia - MARGEM_DA_LISTA;
  const desejada = Math.min(lista.alturaMaxima, lista.altura);
  const paraCima = embaixo < desejada && emCima > embaixo;
  const espaco = paraCima ? emCima : embaixo;
  const alturaMaxima = Math.max(Math.min(lista.alturaMaxima, espaco), Math.min(desejada, 96));
  const esquerda = Math.max(MARGEM_DA_LISTA, Math.min(campo.left, janela.largura - lista.largura - MARGEM_DA_LISTA));
  return paraCima
    ? { topo: null, base: janela.altura - campo.top + lista.distancia, esquerda, alturaMaxima, paraCima }
    : { topo: campo.bottom + lista.distancia, base: null, esquerda, alturaMaxima, paraCima };
}
