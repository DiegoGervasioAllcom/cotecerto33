import { describe, expect, it } from "vitest";
import { escolherGrupoPadrao } from "./forma-pagamento-padrao";

const g = (formaPagamento: string) => ({ formaPagamento });
const todas = [
  g("Débito em Conta"),
  g("Boleto"),
  g("Cartão de Crédito (Demais Bandeiras)"),
  g("Cartão Porto Bank (Terceiros)"),
  g("Cartão Porto Bank"),
];

describe("escolherGrupoPadrao", () => {
  it("Porto prefere Cartão Porto Bank, não o Terceiros", () => {
    expect(escolherGrupoPadrao("porto", todas)?.formaPagamento).toBe("Cartão Porto Bank");
    expect(escolherGrupoPadrao("itau", todas)?.formaPagamento).toBe("Cartão Porto Bank");
  });
  it("Porto sem Porto Bank cai no Cartão de Crédito", () => {
    expect(escolherGrupoPadrao("azul", [g("Boleto"), g("Cartão de Crédito")])?.formaPagamento).toBe(
      "Cartão de Crédito",
    );
  });
  it("Porto só com Terceiros prefere Cartão de Crédito", () => {
    expect(
      escolherGrupoPadrao("porto", [g("Cartão Porto Bank (Terceiros)"), g("Cartão de Crédito")])
        ?.formaPagamento,
    ).toBe("Cartão de Crédito");
  });
  it("demais seguradoras usam Cartão de Crédito", () => {
    expect(escolherGrupoPadrao("allianz", todas)?.formaPagamento).toBe(
      "Cartão de Crédito (Demais Bandeiras)",
    );
  });
  it("sem cartão cai na primeira forma; lista vazia = undefined", () => {
    expect(escolherGrupoPadrao("bradesco", [g("Boleto"), g("Débito")])?.formaPagamento).toBe(
      "Boleto",
    );
    expect(escolherGrupoPadrao("porto", [])).toBeUndefined();
  });
});
