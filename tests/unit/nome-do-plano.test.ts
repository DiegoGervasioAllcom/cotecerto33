import { describe, expect, test } from "vitest";
import { nomeDoPlano, ofertaDoResultado } from "@/components/venda/cotacoes/doc-dados";
import { parseQuiverResultado } from "@/components/venda/cotacoes/quiver-resultado";

describe("nomeDoPlano — nome do produto mostrado na impressão", () => {
  test("só o produto: usa o produto", () => {
    expect(nomeDoPlano({ produto: "Auto Perfil", nome: "" })).toBe("Auto Perfil");
  });

  test("só o nome: usa o nome", () => {
    expect(nomeDoPlano({ produto: undefined, nome: "Plano Fit" })).toBe("Plano Fit");
    expect(nomeDoPlano({ produto: "", nome: "Plano Fit" })).toBe("Plano Fit");
  });

  test("iguais ignorando caixa e espaços viram um só", () => {
    expect(nomeDoPlano({ produto: "HDI Auto", nome: "  hdi auto " })).toBe("HDI Auto");
  });

  test("diferentes: junta com ' · ', sem espaços sobrando", () => {
    expect(nomeDoPlano({ produto: "  HDI Auto ", nome: " Fit  " })).toBe("HDI Auto · Fit");
  });

  test("vazios ou só espaços: null (nada de separador solto)", () => {
    expect(nomeDoPlano({ produto: undefined, nome: "" })).toBeNull();
    expect(nomeDoPlano({ produto: "   ", nome: "  " })).toBeNull();
    expect(nomeDoPlano({ produto: "   ", nome: "Fit" })).toBe("Fit");
    expect(nomeDoPlano({ produto: "Auto", nome: "   " })).toBe("Auto");
  });

  test("ofertaDoResultado preenche planoNome com a mesma regra", () => {
    const [iguais, diferentes, semNome] = parseQuiverResultado({
      cards: [
        { seguradora: "HDI", produto: "HDI Auto", nome: "HDI AUTO" },
        { seguradora: "HDI", produto: "HDI Auto", nome: "Fit" },
        { seguradora: "HDI" },
      ],
    });
    expect(ofertaDoResultado(iguais).planoNome).toBe("HDI Auto");
    expect(ofertaDoResultado(diferentes).planoNome).toBe("HDI Auto · Fit");
    expect(ofertaDoResultado(semNome).planoNome).toBeNull();
  });
});
