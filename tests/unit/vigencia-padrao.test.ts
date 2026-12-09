import { afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { tipoCalculoPadrao, vigenciaPadrao } from "@/components/venda/novo-lead/vigenciaPadrao";
import { aplicarPendentes, todasPendentes } from "@/components/venda/novo-lead/escolhas";
import { camposFaltantesCalculo } from "@/components/venda/novo-lead/calculoGate";

beforeAll(() => {
  process.env.TZ = "America/Sao_Paulo";
});
afterEach(() => vi.useRealTimers());

describe("padrão Anual para lead que caiu / lead manual", () => {
  test("sem nada salvo nasce Anual com vigência de hoje + 1 ano - 1 dia", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 24, 22, 30, 0));
    expect(tipoCalculoPadrao({}, "")).toBe("Anual");
    expect(vigenciaPadrao({}, "")).toEqual({ vigIni: "2026-11-24", vigFim: "2027-11-23" });
  });
  test("valor já salvo não é sobrescrito", () => {
    expect(tipoCalculoPadrao({ tipo_calculo: "Bianual" }, "Anual")).toBe("Bianual");
    expect(
      vigenciaPadrao({ tipo_calculo: "Bianual", vig_ini: "2026-01-01", vig_fim: "2027-12-31" }),
    ).toEqual({ vigIni: "2026-01-01", vigFim: "2027-12-31" });
  });
  test("rascunho antigo com dados:tipoCalculo pendente não bloqueia o Calcular", () => {
    const e = aplicarPendentes(["dados:tipoCalculo"]);
    expect(e.dadosEscolhidos).not.toHaveProperty("tipoCalculo");
    expect(todasPendentes()).not.toContain("dados:tipoCalculo");
    expect(
      camposFaltantesCalculo({ seguradorasSel: [], dadosEscolhidos: e.dadosEscolhidos }),
    ).not.toContain("Tipo de cálculo");
  });
});
