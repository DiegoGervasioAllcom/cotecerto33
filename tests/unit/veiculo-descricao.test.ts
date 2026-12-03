import { describe, it, expect } from "vitest";
import { descricaoVeiculo } from "../../src/lib/veiculo-descricao";

const marcas = [{ codigo: "23", nome: "GM - Chevrolet" }];
const modelos = [{ codigo: 6175, nome: "COBALT LTZ 1.8 8V Econo.Flex 4p Mec." }];

describe("descricaoVeiculo", () => {
  it("usa os nomes do catálogo", () => {
    expect(
      descricaoVeiculo({ marca: "23", modelo: "6175", anoModelo: "2015" }, marcas, modelos),
    ).toBe("GM - Chevrolet COBALT LTZ 1.8 8V Econo.Flex 4p Mec. 2015");
  });
  it("omite marca/modelo não encontrados, sem mostrar código", () => {
    expect(descricaoVeiculo({ marca: "99", modelo: "1", anoModelo: "2015" }, marcas, modelos)).toBe(
      "",
    );
  });
  it("sem ano", () => {
    expect(descricaoVeiculo({ marca: "23", modelo: "6175", anoModelo: "" }, marcas, modelos)).toBe(
      "GM - Chevrolet COBALT LTZ 1.8 8V Econo.Flex 4p Mec.",
    );
  });
});
