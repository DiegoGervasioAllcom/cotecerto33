import { describe, expect, it } from "vitest";
import {
  filtrarPorFaixaDePreco,
  parseQuiverResultado,
} from "@/components/venda/cotacoes/quiver-resultado";
import {
  filtrarPorSeguradora,
  filtrarSemRetornoPorSeguradora,
  opcoesSeguradora,
} from "@/components/venda/novo-lead/steps/calculo/filtro-seguradora";

const card = (seguradora: string, avista: string, extra = {}) => ({
  seguradora,
  opcoes: [{ avista }],
  ...extra,
});
const resultados = parseQuiverResultado({
  cards: [
    card("tokio marine", "R$ 3.000,00"),
    card("suhai", "R$ 2.000,00"),
    card("suhai", "R$ 6.000,00"),
    card("porto", "R$ 4.500,00", { produtoId: "10210_1" }),
  ],
});

describe("filtro de seguradora do Cálculo", () => {
  it("lista cada marca uma vez, em ordem alfabética, com a marca exibida no card", () => {
    expect(opcoesSeguradora(resultados, resultados)).toEqual([
      { nome: "MSIG", ofertas: 1 },
      { nome: "Suhai", ofertas: 2 },
      { nome: "Tokio", ofertas: 1 },
    ]);
  });

  it("a contagem acompanha os outros filtros, sem tirar quem ficou com zero", () => {
    const naFaixa = filtrarPorFaixaDePreco(resultados, "ate3500");
    expect(opcoesSeguradora(resultados, naFaixa)).toEqual([
      { nome: "MSIG", ofertas: 0 },
      { nome: "Suhai", ofertas: 1 },
      { nome: "Tokio", ofertas: 1 },
    ]);
  });

  it("aceita várias seguradoras e mantém a ordem recebida; vazio = todas", () => {
    expect(
      filtrarPorSeguradora(resultados, ["Suhai", "Tokio"]).map((r) => r.opcoes[0].avista),
    ).toEqual(["R$ 3.000,00", "R$ 2.000,00", "R$ 6.000,00"]);
    expect(filtrarPorSeguradora(resultados, [])).toHaveLength(4);
  });

  it("esconde o sem retorno das seguradoras não escolhidas", () => {
    const itens = [
      { chave: "a", seguradora: "suhai", produto: "Moto" },
      { chave: "b", seguradora: "HDI" },
    ];
    expect(filtrarSemRetornoPorSeguradora(itens, ["Suhai"]).map((i) => i.chave)).toEqual(["a"]);
    expect(filtrarSemRetornoPorSeguradora(itens, [])).toHaveLength(2);
  });
});
