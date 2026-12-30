// Filtro de seguradora do passo Cálculo: seleção múltipla por marca exibida (a mesma do
// cabeçalho da coluna), combinada com os filtros de seção e de faixa de preço.
import { marcaExibicaoCard, nomeMarca } from "@/lib/seguradora-marcas";
import type {
  ResultadoCalculo,
  SeguradoraSemRetorno,
} from "@/components/venda/cotacoes/quiver-resultado";

export type OpcaoSeguradora = {
  nome: string;
  /** Ofertas da seguradora que passam nos outros filtros (seção e faixa de preço). */
  ofertas: number;
};

const marcaDoCard = (r: ResultadoCalculo) => nomeMarca(marcaExibicaoCard(r));

/**
 * Seguradoras que retornaram, em ordem alfabética. `filtrados` é a lista já recortada pelos
 * outros filtros: define a contagem, sem tirar da lista quem ficou com zero.
 */
export function opcoesSeguradora(
  todos: readonly ResultadoCalculo[],
  filtrados: readonly ResultadoCalculo[],
): OpcaoSeguradora[] {
  const contagem = new Map<string, number>(todos.map((r) => [marcaDoCard(r), 0]));
  for (const r of filtrados) {
    const nome = marcaDoCard(r);
    contagem.set(nome, (contagem.get(nome) ?? 0) + 1);
  }
  return [...contagem]
    .map(([nome, ofertas]) => ({ nome, ofertas }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Seleção vazia = todas. */
export function filtrarPorSeguradora(
  resultados: readonly ResultadoCalculo[],
  selecionadas: readonly string[],
): ResultadoCalculo[] {
  if (selecionadas.length === 0) return [...resultados];
  return resultados.filter((r) => selecionadas.includes(marcaDoCard(r)));
}

/** Com seguradoras escolhidas, os "sem retorno" das demais também saem da tela. */
export function filtrarSemRetornoPorSeguradora(
  itens: readonly SeguradoraSemRetorno[],
  selecionadas: readonly string[],
): SeguradoraSemRetorno[] {
  if (selecionadas.length === 0) return [...itens];
  return itens.filter((item) => selecionadas.includes(nomeMarca(item.seguradora)));
}
