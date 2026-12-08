import { describe, expect, it, vi } from "vitest";
import {
  buscarMarcas,
  buscarModelos,
  FipeIndisponivelError,
  mapearMarcas,
  mapearModelos,
} from "@/lib/fipe-brasilapi";
import {
  comMarcaManual,
  comModeloManual,
  veiculoManualDaPlaca,
} from "@/components/venda/novo-lead/veiculoManual";
import {
  manterMarcaManual,
  manterModeloManual,
  mesclarCatalogo,
} from "@/components/venda/novo-lead/veiculoManual";
import { camposFaltantesCalculo } from "@/components/venda/novo-lead/calculoGate";
import { descricaoVeiculo } from "@/lib/veiculo-descricao";
import { veiculoSchema } from "@/lib/schemas/cotacaoVeiculo.schema";

const resp = (status: number, body: unknown) =>
  ({ ok: status < 400, status, json: async () => body }) as Response;
const rapido = { esperaMs: 1 };

describe("fipe-brasilapi", () => {
  it("mapeia marcas e modelos para o contrato atual", () => {
    expect(mapearMarcas([{ nome: "VW - VolksWagen", valor: "59" }])).toEqual([
      { codigo: "59", nome: "VW - VolksWagen" },
    ]);
    expect(mapearModelos([{ modelo: "COBALT LTZ", valor: "6175" }])).toEqual([
      { codigo: 6175, nome: "COBALT LTZ" },
    ]);
  });

  it.each([{ error: "x" }, "<html>", null, [{ foo: 1 }]])("não vira lista: %j", (corpo) => {
    expect(() => mapearMarcas(corpo)).toThrow(FipeIndisponivelError);
  });

  it("500 e depois 200 na 2ª tentativa", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(resp(500, { message: "erro" }))
      .mockResolvedValueOnce(resp(200, [{ nome: "GM - Chevrolet", valor: "23" }]));
    const r = await buscarMarcas("carros", { fetchImpl: f as typeof fetch, ...rapido });
    expect(r).toEqual([{ codigo: "23", nome: "GM - Chevrolet" }]);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("corpo de erro com 200 falha; timeout aborta e esgota as 3 tentativas", async () => {
    const f = vi.fn().mockResolvedValue(resp(200, { error: "x" }));
    await expect(
      buscarModelos("carros", "23", { fetchImpl: f as typeof fetch, ...rapido }),
    ).rejects.toThrow(FipeIndisponivelError);
    const lento = vi.fn(
      (_u: string, i?: RequestInit) =>
        new Promise<Response>((_, rej) =>
          i?.signal?.addEventListener("abort", () => rej(new Error("abort"))),
        ),
    );
    await expect(
      buscarMarcas("motos", {
        fetchImpl: lento as unknown as typeof fetch,
        timeoutMs: 5,
        ...rapido,
      }),
    ).rejects.toThrow(FipeIndisponivelError);
    expect(lento).toHaveBeenCalledTimes(3);
  });
});

describe("modo manual", () => {
  it("placa com marca fora da lista preenche manual", () => {
    expect(veiculoManualDaPlaca("VW - VolksWagen", "GOL")).toEqual({
      marca: "manual",
      modelo: "0",
      marcaNome: "VW - VolksWagen",
      modeloNome: "GOL",
    });
  });

  it("descrição, gate e schema aceitam o veículo manual", () => {
    const marcas = comMarcaManual([], "VW - VolksWagen");
    const modelos = comModeloManual([], "GOL 1.0");
    expect(
      descricaoVeiculo({ marca: "manual", modelo: "0", anoModelo: "2020" }, marcas, modelos),
    ).toBe("VW - VolksWagen GOL 1.0 2020");
    expect(camposFaltantesCalculo({ seguradorasSel: [] })).not.toContain("Marca");
    expect(
      veiculoSchema.safeParse({
        anoFab: "2020",
        marcaCodigo: "manual",
        modeloCodigo: "0",
        marcaNome: marcas[0].nome,
        modeloNome: modelos[0].nome,
      }).success,
    ).toBe(true);
  });
});

describe("catálogo vazio e preservação", () => {
  it("lista vazia de marcas ou modelos lança FipeIndisponivelError", () => {
    expect(() => mapearMarcas([])).toThrow(FipeIndisponivelError);
    expect(() => mapearModelos([])).toThrow(FipeIndisponivelError);
  });

  it("preserva a marca/modelo restaurados do rascunho quando o catálogo cai", () => {
    const marcas = [
      { codigo: "59", nome: "VW - VolksWagen" },
      { codigo: "23", nome: "GM" },
    ];
    expect(manterMarcaManual(marcas, "59")).toEqual([marcas[0]]);
    expect(manterMarcaManual(marcas, "")).toEqual([]);
    const modelos = [{ codigo: 6175, nome: "COBALT" }];
    expect(manterModeloManual(modelos, "6175")).toEqual(modelos);
    expect(manterModeloManual(modelos, "1")).toEqual([]);
  });

  it("mesclar não duplica a entrada que a lista já traz", () => {
    const l = [{ codigo: "59", nome: "VW" }];
    expect(
      mesclarCatalogo(l, [
        { codigo: "59", nome: "VW" },
        { codigo: "manual", nome: "X" },
      ]),
    ).toHaveLength(2);
  });
});
