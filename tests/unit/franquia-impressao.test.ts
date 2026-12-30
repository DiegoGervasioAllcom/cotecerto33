import { describe, expect, test } from "vitest";
import { ofertaDoResultado } from "@/components/venda/cotacoes/doc-dados";
import { parseQuiverResultado } from "@/components/venda/cotacoes/quiver-resultado";
import {
  escolhaEfetiva,
  faixaPadrao,
  faixasEscolhidas,
  faixasImprimiveis,
  precoAvista,
  precoFaixa,
  rotuloFaixa,
  textoParcela,
} from "@/lib/franquia-impressao";
import { buildCotacaoDoc, type DocConfigImpressao, type DocDados } from "@/lib/print";

// Formato do robô para a Suhai: `avista` vazio, à vista só na lista de parcelas.
const VAZIA = { tipo: "principal" };
const NORMAL = {
  tipo: "normal 100%",
  franquia: "Franquia: R$ 6.560,00",
  parcelasOpcoes: ["à vista R$ 4.528,54", "2x sem juros de R$ 2.264,27", "12x de R$ 463,97"],
};
const REDUZIDA = {
  tipo: "reduzida 50%",
  franquia: "Franquia: R$ 3.280,00",
  parcelasOpcoes: ["à vista R$ 4.871,10", "2x sem juros de R$ 2.435,55", "12x de R$ 499,06"],
};
const SUHAI = [VAZIA, NORMAL, REDUZIDA];

describe("preços da faixa", () => {
  test("à vista: usa `avista`; sem valor nele, procura na lista de parcelas", () => {
    expect(precoAvista({ avista: "à vista R$ 1.896,08" })).toBe("R$ 1.896,08");
    expect(precoAvista(NORMAL)).toBe("R$ 4.528,54");
    expect(precoAvista({ avista: "à vista --", parcelasOpcoes: ["à vista R$ 10,00"] })).toBe(
      "R$ 10,00",
    );
    expect(precoAvista(VAZIA)).toBeNull();
  });

  test("à vista nunca pega o valor da parcela nem um aviso com percentual", () => {
    expect(precoAvista({ parcelasOpcoes: ["12x de R$ 420,00 ou à vista R$ 5.000,00"] })).toBe(
      "R$ 5.000,00",
    );
    expect(precoAvista({ parcelasOpcoes: ["12x de R$ 420,00 à vista"] })).toBeNull();
    for (const t of ["R$ 5.000,00 à vista ou 12x de R$ 420,00", "à vista -- 12x de R$ 420,00"])
      expect(precoAvista({ parcelasOpcoes: [t] })).toBeNull();
    expect(precoAvista({ parcelasOpcoes: ["à vista R$ 5.000,00 12x de R$ 420,00"] })).toBe(
      "R$ 5.000,00",
    );
    const aviso = "Débito em Conta possui 5% de desconto no pagamento à vista";
    expect(precoAvista({ avista: aviso })).toBeNull();
    expect(precoAvista({ avista: aviso, parcelasOpcoes: ["à vista R$ 5.361,43"] })).toBe(
      "R$ 5.361,43",
    );
  });

  test("parcela: não confunde 2x com 12x nem pega o valor à vista do mesmo texto", () => {
    expect(textoParcela({ parcelasOpcoes: ["12x de R$ 463,97"] }, 2)).toBeNull();
    expect(textoParcela({ parcelasOpcoes: ["em 12x de R$ 463,20"] }, 12)).toBe("12x de R$ 463,20");
    expect(
      textoParcela({ parcelasOpcoes: ["à vista R$ 5.000,00 12x sem juros de R$ 420,00"] }, 12),
    ).toBe("12x sem juros de R$ 420,00");
  });

  test("só parcelado: identifica pela maior parcela, sem chamar de à vista", () => {
    const op = { parcelasOpcoes: ["em 12x de R$ 463,20"] };
    expect(precoAvista(op)).toBeNull();
    expect(precoFaixa(op)).toBe("12x R$ 463,20");
  });
});

describe("qual franquia sai", () => {
  test("padrão é a normal, em `tipo` ou em `franquia`, mesmo fora da 1ª posição", () => {
    expect(faixaPadrao(SUHAI)).toBe(1);
    expect(faixaPadrao([REDUZIDA, NORMAL])).toBe(1);
    expect(
      faixaPadrao([
        REDUZIDA,
        { tipo: "Compreensiva", franquia: "Normal · R$ 1,00", avista: "1,00" },
      ]),
    ).toBe(1);
  });

  test("sem normal com preço: a primeira com preço", () => {
    const r25 = { ...REDUZIDA, tipo: "reduzida 25%" };
    expect(faixaPadrao([VAZIA, r25, REDUZIDA])).toBe(1);
    expect(faixaPadrao([{ tipo: "normal 100%" }, REDUZIDA])).toBe(1);
  });

  test("faixa sem preço não é oferecida; se nenhuma tem preço, mantém todas", () => {
    expect(faixasImprimiveis(SUHAI)).toEqual([1, 2]);
    expect(faixasImprimiveis([VAZIA, VAZIA])).toEqual([0, 1]);
    expect(faixasEscolhidas([], undefined)).toEqual([]);
  });

  test("escolha inexistente ou sem preço cai na padrão", () => {
    expect(escolhaEfetiva(SUHAI, 2)).toBe(2);
    expect(escolhaEfetiva(SUHAI, "todas")).toBe("todas");
    expect(escolhaEfetiva(SUHAI, 0)).toBe(1);
    expect(escolhaEfetiva(SUHAI, 9)).toBe(1);
  });

  test("rótulo legível, sem o marcador interno 'principal'", () => {
    expect(rotuloFaixa(NORMAL, 1)).toBe("Normal 100% · R$ 6.560,00");
    expect(rotuloFaixa(VAZIA, 0)).toBe("Opção 1");
  });
});

describe("documento com a franquia escolhida", () => {
  const DADOS: DocDados = {
    cotacaoNumero: "#1",
    segurado: { nome: "Maria" },
    seguro: {},
    veiculo: {},
    seguradoras: [
      { id: "suhai", seguradora: "Suhai", opcoes: SUHAI },
      {
        id: "porto",
        seguradora: "Porto",
        opcoes: [{ tipo: "normal 100%", franquia: "R$ 9.999,00", avista: "R$ 7.777,00" }],
      },
    ],
  };
  const doc = (extra: Partial<DocConfigImpressao> = {}) =>
    buildCotacaoDoc(DADOS, {
      modelo: "supper",
      tipo: "resumida",
      seguradorasSelecionadas: ["suhai"],
      parcelas: [1, 2, 12],
      economia: false,
      colunado: false,
      ...extra,
    });

  test("sem escolha sai só a normal, com o preço à vista", () => {
    const html = doc();
    expect(html).toContain("R$ 4.528,54");
    expect(html).toContain("R$ 2.264,27 *");
    expect(html).not.toContain("4.871,10");
    expect(html).not.toContain("3.280,00");
    expect(html).toContain(">Franquia<");
    expect(html).not.toContain("opção");
  });

  test("escolhendo a reduzida, a normal não sai", () => {
    const html = doc({ franquiaPorSeguradora: { suhai: 2 } });
    expect(html).toContain("R$ 4.871,10");
    expect(html).not.toContain("4.528,54");
    expect(html).not.toContain("6.560,00");
  });

  test("'todas' traz as duas com preço e deixa a vazia de fora", () => {
    const html = doc({ franquiaPorSeguradora: { suhai: "todas" } });
    expect(html).toContain("4.528,54");
    expect(html).toContain("4.871,10");
    expect(html).toContain("2ª opção de franquia");
    expect(html).not.toContain("3ª opção");
    expect(html).not.toContain("principal");
  });

  test("a escolha é por proposta: uma não altera a outra", () => {
    const html = doc({
      seguradorasSelecionadas: ["suhai", "porto"],
      franquiaPorSeguradora: { suhai: 2 },
    });
    expect(html).toContain("R$ 4.871,10");
    expect(html).toContain("R$ 7.777,00");
    expect(html).not.toContain("4.528,54");
  });
});

test("ofertaDoResultado: preço da normal e parcela única do campo `parcelas`", () => {
  const [suhai, soParcelado] = parseQuiverResultado({
    cards: [
      { seguradora: "Suhai", opcoes: SUHAI },
      { seguradora: "Suhai", opcoes: [{ tipo: "Roubo", parcelas: "em 12x de R$ 463,20" }] },
    ],
  }).map(ofertaDoResultado);
  expect(suhai.precoLabel).toBe("R$ 4.528,54");
  // Não é à vista: fora do resumo de WhatsApp, mas o documento mostra a parcela.
  expect(soParcelado.precoLabel).toBeNull();
  expect(textoParcela(soParcelado.opcoes[0], 12)).toBe("12x de R$ 463,20");
});
