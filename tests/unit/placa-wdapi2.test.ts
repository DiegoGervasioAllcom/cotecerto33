import { describe, expect, it } from "vitest";
import { parseWdapi2Json } from "@/lib/placa-decodificador";

// Corpo no formato real devolvido pela wdapi2 em produção (09/12/2026), com placa fictícia: campos em
// minúsculas, sem versão FIPE e com o chassi só em parte.
const corpoMinusculas = {
  ano: "2025",
  anoModelo: "2026",
  chassi: "40619",
  cor: "PRATA",
  extra: {},
  fipe: { dados: [] },
  listamodelo: ["TERA", "COMFORT", "TSI"],
  marca: "VW",
  marcamodelo: "VW/TERA COMFORT TSI",
  modelo: "TERA COMFORT TSI",
  municipio: "Curitiba",
  origem: "NACIONAL",
  placa: "AAA0A00",
  uf: "PR",
};

describe("parseWdapi2Json", () => {
  it("aceita marca e modelo em minúsculas em vez de descartar o veículo", () => {
    const r = parseWdapi2Json(corpoMinusculas);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.dados.marca).toBe("VW");
    expect(r.dados.modelo).toBe("TERA COMFORT TSI");
    expect(r.dados.anoModelo).toBe("2026");
    expect(r.dados.anoFabricacao).toBe("2025");
    expect(r.dados.fipe).toEqual([]);
  });

  it("ignora chassi incompleto (5 caracteres) mas mantém o de 17", () => {
    const parcial = parseWdapi2Json(corpoMinusculas);
    expect(parcial.ok && parcial.dados.chassi).toBe("");
    const completo = parseWdapi2Json({ ...corpoMinusculas, chassi: "9BGJC69Z0FB105973" });
    expect(completo.ok && completo.dados.chassi).toBe("9BGJC69Z0FB105973");
  });

  it("continua aceitando o formato antigo em MAIÚSCULAS", () => {
    const r = parseWdapi2Json({
      MARCA: "CHEVROLET",
      MODELO: "COBALT",
      VERSAO: "LTZ 1.8",
      ano: "2014",
      anoModelo: "2015",
      chassi: "9BGJC69Z0FB105973",
      fipe: {
        dados: [
          {
            codigo_fipe: "004420-2",
            combustivel: "Flex",
            texto_marca: "GM - Chevrolet",
            texto_modelo: "COBALT LTZ 1.8 8V Econo.Flex 4p Mec.",
            texto_valor: "R$ 43.399,00",
          },
        ],
      },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.dados.marca).toBe("CHEVROLET");
    expect(r.dados.versao).toBe("LTZ 1.8");
    expect(r.dados.fipe[0].valor).toBe(43399);
  });

  it("sem marca (em qualquer caixa) ou com erro não identifica o veículo", () => {
    expect(parseWdapi2Json({ placa: "AAA0A00" }).ok).toBe(false);
    expect(parseWdapi2Json({ erro: "Placa inválida", marca: "VW" }).ok).toBe(false);
    expect(parseWdapi2Json(null).ok).toBe(false);
  });
});
