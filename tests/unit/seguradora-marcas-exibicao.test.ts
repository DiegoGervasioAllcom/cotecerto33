import { describe, expect, it } from "vitest";
import { logoSeguradora, marcaExibicaoCard } from "@/lib/seguradora-marcas";

describe("marcaExibicaoCard", () => {
  it("usa a marca enviada pelo robô em cards do grupo Porto", () => {
    expect(marcaExibicaoCard({ seguradora: "Porto", marca: "msig" })).toBe("MSIG");
    expect(marcaExibicaoCard({ seguradora: "Porto", marca: "itau" })).toBe("Itaú");
  });

  it("cai no prefixo do produtoId quando não há marca (cotações já salvas)", () => {
    expect(marcaExibicaoCard({ seguradora: "Porto", produtoId: "10210_1" })).toBe("MSIG");
    expect(marcaExibicaoCard({ seguradora: "porto", produtoId: "10226_2" })).toBe("Itaú");
  });

  it("mantém a Porto nos demais produtos", () => {
    expect(marcaExibicaoCard({ seguradora: "Porto", produtoId: "10220_1" })).toBe("Porto");
    expect(marcaExibicaoCard({ seguradora: "Porto" })).toBe("Porto");
  });

  it("não troca a marca de outra seguradora", () => {
    expect(marcaExibicaoCard({ seguradora: "Azul", produtoId: "10210_1", marca: "msig" })).toBe(
      "Azul",
    );
  });

  it("MSIG tem logo próprio", () => {
    expect(logoSeguradora("MSIG")).toBe("/seguradoras/msig.png");
  });
});

describe("ofertaDoResultado (impressão)", () => {
  it("mantém seguradora porto e põe a marca MSIG só para exibição", async () => {
    const { ofertaDoResultado } = await import("@/components/venda/cotacoes/doc-dados");
    const oferta = ofertaDoResultado({
      cardId: "c1",
      seguradora: "Porto",
      produtoId: "10210_1",
      nome: "",
      opcoes: [],
    } as unknown as Parameters<typeof ofertaDoResultado>[0]);
    expect(oferta.seguradora).toBe("Porto");
    expect(oferta.marca).toBe("MSIG");
  });
});
