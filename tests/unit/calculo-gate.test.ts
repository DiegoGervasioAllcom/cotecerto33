import { describe, it, expect } from "vitest";
import { camposFaltantesCalculo } from "@/components/venda/novo-lead/calculoGate";

describe("camposFaltantesCalculo", () => {
  it("lista rótulos legíveis dos obrigatórios vazios", () => {
    const r = camposFaltantesCalculo({ seguradorasSel: ["a"] });
    expect(r).toContain("CPF");
    expect(r).toContain("Placa");
    expect(r).not.toContain("Seguradoras selecionadas");
  });
  it("exige seguradora selecionada", () => {
    expect(camposFaltantesCalculo({ seguradorasSel: [] })).toContain("Seguradoras selecionadas");
  });
  it("CEP de pernoite parcial conta como faltante", () => {
    const r = camposFaltantesCalculo({ seguradorasSel: ["a"], cepPernoite: "123" });
    expect(r).toContain("CEP de pernoite");
  });
  it("odômetro e data só exigidos em zero km", () => {
    expect(camposFaltantesCalculo({ seguradorasSel: ["a"] })).not.toContain("Odômetro (km)");
    expect(camposFaltantesCalculo({ seguradorasSel: ["a"], zeroKm: true })).toContain(
      "Odômetro (km)",
    );
  });
});
