import { describe, expect, it } from "vitest";
import {
  filtrarPorSecao,
  formasPagamentoResultado,
  gruposOpcoesResultado,
  ordenarResultados,
  parseQuiverResultado,
  parseQuiverSemRetorno,
  semRetornoPorFaixa,
  seguradorasSemRetorno,
  temMensagensRetorno,
  premioNumerico,
  secoesDisponiveis,
  tituloResultado,
  vincularPremiosQuiver,
} from "@/components/venda/cotacoes/quiver-resultado";

const payloadCompletoAnonimizado = {
  temPremios: true,
  cards: [
    {
      index: 12,
      seguradora: "Seguradora Alfa",
      produto: "Auto Completo",
      nome: "Plano Premium",
      opcoes: [
        {
          tipo: "Compreensiva",
          franquia: "Reduzida · R$ 2.450,00",
          avista: "R$ 2.345,67",
          parcelas: "10x de R$ 251,90",
          desconto: "5% no débito",
        },
        {
          tipo: "Roubo e furto",
          franquia: "Sem franquia",
          avista: "R$ 1.234,50",
          parcelas: "6x de R$ 220,10",
        },
      ],
      formaPagamento: "Boleto",
      formasPagamento: {
        selecionada: "Cartão de crédito",
        opcoes: ["Cartão de crédito", "Débito em conta"],
      },
      premiosPorFormaPagamento: [
        {
          formaPagamento: "PIX",
          opcoes: [
            {
              tipo: "Compreensiva PIX",
              franquia: "Reduzida PIX · R$ 2.300,00",
              avista: "R$ 2.300,00",
              parcelas: "1x",
              desconto: "7% no PIX",
            },
          ],
        },
      ],
      coberturasBasicas: {
        Casco: "100% FIPE",
        "Danos materiais": "R$ 150.000,00",
      },
      coberturasAdicionais: { Vidros: "Completo", Reserva: "15 dias" },
    },
    {
      seguradora: "Seguradora Alfa",
      produto: "Auto Essencial",
      nome: "Plano Econômico",
      opcoes: [
        {
          tipo: "Compreensiva",
          franquia: "Normal · R$ 3.100,00",
          avista: "1.987,65",
          parcelas: "8x de R$ 260,00",
        },
      ],
      formasPagamento: { selecionada: "Boleto", opcoes: ["Boleto"] },
      coberturasBasicas: { Casco: "90% FIPE", "Danos materiais": "R$ 100.000,00" },
      coberturasAdicionais: { Vidros: "Básico" },
    },
    {
      seguradora: "Seguradora Beta",
      produto: "Auto Flex",
      nome: "Plano Flexível",
      opcoes: [
        {
          tipo: "Compreensiva",
          franquia: "Majorada · R$ 4.000,00",
          avista: "R$ 3.010,05",
          parcelas: "12x de R$ 275,40",
        },
      ],
      formaPagamento: "Cartão",
      coberturasBasicas: { Casco: "110% FIPE", "Danos corporais": "R$ 200.000,00" },
      coberturasAdicionais: { CarroReserva: "7 dias" },
    },
  ],
};

describe("resultado detalhado da Quiver", () => {
  it("preserva produtos da mesma seguradora, opções, franquias, coberturas e pagamentos", () => {
    const resultados = parseQuiverResultado(payloadCompletoAnonimizado);

    expect(resultados).toHaveLength(3);
    expect(resultados.map((item) => item.index)).toEqual([12, 1, 2]);
    expect(resultados.map((item) => item.cardId)).toEqual([
      "quiver-card-0",
      "quiver-card-1",
      "quiver-card-2",
    ]);
    expect(resultados.filter((item) => item.seguradora === "Seguradora Alfa")).toHaveLength(2);
    expect(resultados[0]).toMatchObject({
      produto: "Auto Completo",
      nome: "Plano Premium",
      opcoes: [
        {
          franquia: "Reduzida · R$ 2.450,00",
          avista: "R$ 2.345,67",
          parcelas: "10x de R$ 251,90",
          desconto: "5% no débito",
        },
        { franquia: "Sem franquia", avista: "R$ 1.234,50" },
      ],
      coberturasBasicas: { Casco: "100% FIPE", "Danos materiais": "R$ 150.000,00" },
      coberturasAdicionais: { Vidros: "Completo", Reserva: "15 dias" },
    });
    expect(formasPagamentoResultado(resultados[0])).toEqual([
      "Cartão de crédito",
      "Débito em conta",
      "Boleto",
      "PIX",
    ]);
    expect(tituloResultado(resultados[0])).toBe("Auto Completo · Plano Premium");
    expect(gruposOpcoesResultado(resultados[0])[0]).toEqual({
      id: "forma-0",
      formaPagamento: "PIX",
      opcoes: [
        {
          id: "forma-0-opcao-0",
          tipo: "Compreensiva PIX",
          franquia: "Reduzida PIX · R$ 2.300,00",
          avista: "R$ 2.300,00",
          parcelas: "1x",
          desconto: "7% no PIX",
        },
      ],
    });
  });

  it("descarta somente cards inválidos e aplica os defaults seguros do schema Zod", () => {
    expect(
      parseQuiverResultado({
        cards: [
          null,
          { seguradora: "" },
          { seguradora: "Seguradora Válida" },
          { seguradora: "Seguradora Inválida", opcoes: "não é lista" },
        ],
      }),
    ).toEqual([
      {
        cardId: "quiver-card-2",
        index: 2,
        seguradora: "Seguradora Válida",
        nome: "",
        opcoes: [],
      },
    ]);
    expect(parseQuiverResultado(null)).toEqual([]);
    expect(parseQuiverResultado({ cards: "não é lista" })).toEqual([]);
  });

  it.each([
    ["R$ 1.234,56", 1234.56],
    ["1.234,56", 1234.56],
    ["R$ 999,90 à vista", 999.9],
  ])("converte moeda brasileira %s sem inventar valor", (avista, esperado) => {
    expect(premioNumerico({ avista })).toBe(esperado);
  });

  it("usa infinito como fallback quando o prêmio está ausente ou malformado", () => {
    expect(premioNumerico()).toBe(Infinity);
    expect(premioNumerico({ avista: "Sob consulta" })).toBe(Infinity);
  });

  it("ordena pelo primeiro prêmio sem alterar a lista nem os cards originais", () => {
    const resultados = parseQuiverResultado(payloadCompletoAnonimizado);
    const ordemOriginal = resultados.map((item) => item.index);
    const ordenados = ordenarResultados(resultados);

    expect(ordenados.map((item) => item.index)).toEqual([1, 12, 2]);
    expect(resultados.map((item) => item.index)).toEqual(ordemOriginal);
    expect(ordenados).not.toBe(resultados);
    expect(ordenados[1]).toBe(resultados[0]);
  });

  it("gera identidade única por posição mesmo quando índices externos estão duplicados", () => {
    const resultados = parseQuiverResultado({
      cards: [
        { index: 7, seguradora: "Seguradora Alfa" },
        { index: 7, seguradora: "Seguradora Alfa" },
      ],
    });

    expect(resultados.map(({ index }) => index)).toEqual([7, 7]);
    expect(resultados.map(({ cardId }) => cardId)).toEqual(["quiver-card-0", "quiver-card-1"]);
    expect(new Set(resultados.map(({ cardId }) => cardId)).size).toBe(2);
  });

  it("mantém somente combinações reais de forma, parcelas e valores sem inventar cálculo", () => {
    const [resultado] = parseQuiverResultado(payloadCompletoAnonimizado);

    expect(gruposOpcoesResultado(resultado)).toEqual([
      {
        id: "forma-0",
        formaPagamento: "PIX",
        opcoes: [
          {
            id: "forma-0-opcao-0",
            tipo: "Compreensiva PIX",
            franquia: "Reduzida PIX · R$ 2.300,00",
            avista: "R$ 2.300,00",
            parcelas: "1x",
            desconto: "7% no PIX",
          },
        ],
      },
    ]);
    expect(JSON.stringify(gruposOpcoesResultado(resultado))).not.toContain("valorParcela");
    expect(JSON.stringify(gruposOpcoesResultado(resultado))).not.toContain("calculo");
    expect(JSON.stringify(gruposOpcoesResultado(resultado))).not.toContain("12x");
  });

  it("expande uma faixa em uma opção por variante de parcelamento retornada pelo Quiver", () => {
    const [resultado] = parseQuiverResultado({
      cards: [
        {
          seguradora: "Seguradora Alfa",
          premiosPorFormaPagamento: [
            {
              formaPagamento: "Cartão de crédito",
              opcoes: [
                {
                  tipo: "normal 100%",
                  franquia: "Franquia: R$ 6.116,96",
                  avista: "à vista R$ 11.376,52",
                  parcelas: "12x sem juros de R$ 948,04",
                  parcelasOpcoes: [
                    "à vista R$ 11.376,52",
                    "10x sem juros de R$ 1.137,65",
                    "11x sem juros de R$ 1.034,23",
                    "12x sem juros de R$ 948,04",
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    const [grupo] = gruposOpcoesResultado(resultado);
    expect(grupo.opcoes.map((o) => o.parcelas)).toEqual([
      "à vista R$ 11.376,52",
      "10x sem juros de R$ 1.137,65",
      "11x sem juros de R$ 1.034,23",
      "12x sem juros de R$ 948,04",
    ]);
    expect(grupo.opcoes.every((o) => o.avista === "à vista R$ 11.376,52")).toBe(true);
    expect(new Set(grupo.opcoes.map((o) => o.id)).size).toBe(4);
  });

  it("expande variantes no formato 'à vista R$ X Nx sem juros...' (produção: card HDI só exibia 12x)", () => {
    const [resultado] = parseQuiverResultado({
      cards: [
        {
          seguradora: "hdi seguros",
          premiosPorFormaPagamento: [
            {
              formaPagamento: "Cartão de Crédito",
              opcoes: [
                {
                  tipo: "normal 100%",
                  franquia: "Franquia: R$ 10.206,55",
                  avista: "à vista R$ 4.756,99",
                  parcelas: "12x sem juros de R$ 396,41",
                  parcelasOpcoes: [
                    "à vista R$ 4.756,99 12x sem juros de R$ 396,41",
                    "à vista R$ 4.756,99 6x sem juros de R$ 792,83",
                    "à vista R$ 4.756,99",
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    const [grupo] = gruposOpcoesResultado(resultado);
    expect(grupo.opcoes.map((o) => o.parcelas)).toEqual([
      "à vista R$ 4.756,99 12x sem juros de R$ 396,41",
      "à vista R$ 4.756,99 6x sem juros de R$ 792,83",
      "à vista R$ 4.756,99",
    ]);
  });

  it("inclui 'à vista' como opção selecionável (transmissão suporta essa forma de pagamento)", () => {
    const [resultado] = parseQuiverResultado({
      cards: [
        {
          seguradora: "suhai",
          premiosPorFormaPagamento: [
            {
              formaPagamento: "Cartão de Crédito",
              opcoes: [
                {
                  tipo: "normal 100%",
                  franquia: "Franquia: R$ 6.370,00",
                  parcelas: "12x R$ 528,65",
                  parcelasOpcoes: [
                    "À vista R$ 4.919,83",
                    "2x R$ 2.459,91 *",
                    "3x R$ 1.639,94 *",
                    "12x R$ 528,65",
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    const [grupo] = gruposOpcoesResultado(resultado);
    expect(grupo.opcoes.map((o) => o.parcelas)).toEqual([
      "À vista R$ 4.919,83",
      "2x R$ 2.459,91 *",
      "3x R$ 1.639,94 *",
      "12x R$ 528,65",
    ]);
  });

  it("mantém ids únicos quando duas faixas do mesmo grupo expandem em várias parcelas", () => {
    const [resultado] = parseQuiverResultado({
      cards: [
        {
          seguradora: "Seguradora Alfa",
          premiosPorFormaPagamento: [
            {
              formaPagamento: "Cartão de crédito",
              opcoes: [
                {
                  tipo: "normal 100%",
                  avista: "R$ 1.000,00",
                  parcelas: "10x de R$ 100,00",
                  parcelasOpcoes: ["9x de R$ 111,11", "10x de R$ 100,00"],
                },
                {
                  tipo: "reduzida 50%",
                  avista: "R$ 500,00",
                  parcelas: "5x de R$ 100,00",
                  parcelasOpcoes: ["4x de R$ 125,00", "5x de R$ 100,00"],
                },
              ],
            },
          ],
        },
      ],
    });

    const [grupo] = gruposOpcoesResultado(resultado);
    expect(grupo.opcoes.map((o) => `${o.tipo}|${o.parcelas}`)).toEqual([
      "normal 100%|9x de R$ 111,11",
      "normal 100%|10x de R$ 100,00",
      "reduzida 50%|4x de R$ 125,00",
      "reduzida 50%|5x de R$ 100,00",
    ]);
    const ids = grupo.opcoes.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("preserva opção real à vista com parcelas vazio sem fabricar rótulo", () => {
    const [resultado] = parseQuiverResultado({
      cards: [
        {
          seguradora: "Seguradora Alfa",
          premiosPorFormaPagamento: [
            {
              formaPagamento: "Cartão de crédito",
              opcoes: [
                {
                  tipo: "À vista no cartão",
                  avista: "R$ 2.111,11",
                  parcelas: "",
                },
              ],
            },
          ],
        },
      ],
    });

    expect(gruposOpcoesResultado(resultado)[0].opcoes[0]).toEqual({
      id: "forma-0-opcao-0",
      tipo: "À vista no cartão",
      avista: "R$ 2.111,11",
      parcelas: "",
    });
    expect(JSON.stringify(gruposOpcoesResultado(resultado))).not.toContain('"parcelas":"À vista"');
  });

  it("preserva formas e opções duplicadas por índice usando identidades posicionais", () => {
    const [resultado] = parseQuiverResultado({
      cards: [
        {
          index: 7,
          seguradora: "Seguradora Alfa",
          premiosPorFormaPagamento: [
            {
              formaPagamento: "Cartão",
              opcoes: [
                { tipo: "Plano", parcelas: "6x de R$ 210,00" },
                { tipo: "Plano", parcelas: "6x de R$ 210,00" },
              ],
            },
            {
              formaPagamento: "Cartão",
              opcoes: [{ tipo: "Plano", parcelas: "6x de R$ 210,00" }],
            },
          ],
        },
      ],
    });
    const grupos = gruposOpcoesResultado(resultado);

    expect(grupos.map(({ id }) => id)).toEqual(["forma-0", "forma-1"]);
    expect(grupos.flatMap(({ opcoes }) => opcoes.map(({ id }) => id))).toEqual([
      "forma-0-opcao-0",
      "forma-0-opcao-1",
      "forma-1-opcao-0",
    ]);
  });

  it("aceita fallback legado apenas quando existe uma única forma inequívoca", () => {
    const [resultado] = parseQuiverResultado({
      cards: [
        {
          seguradora: "Seguradora Legada",
          formaPagamento: "Boleto",
          opcoes: [{ tipo: "Compreensiva", parcelas: "7x de R$ 199,90" }],
        },
      ],
    });

    expect(gruposOpcoesResultado(resultado)).toEqual([
      {
        id: "forma-legada-0",
        formaPagamento: "Boleto",
        opcoes: [
          {
            id: "forma-legada-0-opcao-0",
            tipo: "Compreensiva",
            parcelas: "7x de R$ 199,90",
          },
        ],
      },
    ]);
  });

  it("NEGATIVO: bloqueia fallback legado quando várias formas disputam as mesmas opções", () => {
    const [resultado] = parseQuiverResultado({
      cards: [
        {
          seguradora: "Seguradora Ambígua",
          formaPagamento: "Boleto",
          formasPagamento: { selecionada: "Cartão", opcoes: ["Cartão", "PIX"] },
          opcoes: [{ tipo: "Compreensiva", parcelas: "10x de R$ 250,00" }],
        },
      ],
    });

    expect(gruposOpcoesResultado(resultado)).toEqual([]);
  });

  it("faz pareamento global 1:1 sem reutilizar uma linha financeira entre vários cards", () => {
    const resultados = parseQuiverResultado({
      cards: [
        {
          seguradora: "Seguradora Alfa",
          opcoes: [{ tipo: "Compreensiva", avista: "R$ 1.500,00" }],
        },
        {
          seguradora: "Seguradora Alfa",
          opcoes: [{ tipo: "Compreensiva", avista: "R$ 1.500,00" }],
        },
      ],
    });
    const premios = [
      {
        id: "premio-unico",
        seguradora: "Seguradora Alfa",
        cobertura: "Compreensiva",
        premio: 1500,
      },
    ];

    expect(vincularPremiosQuiver(resultados, premios).size).toBe(0);
  });

  it("pareia duas linhas distintas uma única vez quando todos os discriminadores coincidem", () => {
    const resultados = parseQuiverResultado({
      cards: [
        {
          seguradora: "Seguradora Alfa",
          produto: "Auto Completo",
          opcoes: [{ tipo: "Compreensiva", avista: "R$ 1.500,00" }],
        },
        {
          seguradora: "Seguradora Alfa",
          produto: "Auto Essencial",
          opcoes: [{ tipo: "Roubo e furto", avista: "R$ 900,00" }],
        },
      ],
    });
    const premios = [
      { id: "p1", seguradora: "Seguradora Alfa", cobertura: "Compreensiva", premio: 1500 },
      { id: "p2", seguradora: "Seguradora Alfa", cobertura: "Roubo e furto", premio: 900 },
    ];
    const vinculados = vincularPremiosQuiver(resultados, premios);

    expect(vinculados.get("quiver-card-0")?.id).toBe("p1");
    expect(vinculados.get("quiver-card-1")?.id).toBe("p2");
    expect(new Set([...vinculados.values()].map(({ id }) => id)).size).toBe(2);
    expect(resultados.map(({ produto }) => produto)).toEqual(["Auto Completo", "Auto Essencial"]);
  });

  it.each([
    ["valor contraditório", { cobertura: "Compreensiva", premio: 1499 }],
    ["cobertura divergente", { cobertura: "Roubo e furto", premio: 1500 }],
  ])("não vincula quando há %s", (_caso, contraditorio) => {
    const [resultado] = parseQuiverResultado({
      cards: [
        {
          seguradora: "Seguradora Alfa",
          opcoes: [{ tipo: "Compreensiva", avista: "R$ 1.500,00" }],
        },
      ],
    });
    const premio = { id: "p1", seguradora: "Seguradora Alfa", ...contraditorio };

    expect(vincularPremiosQuiver([resultado], [premio]).size).toBe(0);
  });
});

describe("secao (V12.4.4 / V12.3.12)", () => {
  const card = (extra: Record<string, unknown>) => ({ seguradora: "Alfa", opcoes: [], ...extra });

  it("aceita secao literal, ausente e ignora inválida sem derrubar o card", () => {
    const r = parseQuiverResultado({
      cards: [
        card({ secao: "  Ofertas adicionais " }),
        card({}),
        card({ secao: 42 }),
        card({ secao: "" }),
        card({ secao: "x".repeat(151) }),
      ],
    });
    expect(r).toHaveLength(5);
    expect(r.map((c) => c.secao)).toEqual([
      "Ofertas adicionais",
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("opções na ordem de aparição, sem repetir; vazio sem secao", () => {
    const rs = parseQuiverResultado({
      cards: [card({ secao: "B" }), card({}), card({ secao: "A" }), card({ secao: "B" })],
    });
    expect(secoesDisponiveis(rs)).toEqual(["B", "A"]);
    expect(secoesDisponiveis(parseQuiverResultado({ cards: [card({})] }))).toEqual([]);
    expect(filtrarPorSecao(rs, "B")).toHaveLength(2);
    expect(filtrarPorSecao(rs, "")).toHaveLength(4);
  });
});

describe("semRetorno e mensagensRetorno (V12.4.2/V12.4.5)", () => {
  const card = (extra: object = {}) => ({
    seguradora: "Alfa",
    produto: "Auto",
    opcoes: [],
    ...extra,
  });

  it("payload antigo: sem semRetorno e sem mensagens", () => {
    const [r] = parseQuiverResultado({ cards: [card()] });
    expect(r.mensagensRetorno).toBeUndefined();
    expect(temMensagensRetorno(r)).toBe(false);
    expect(parseQuiverSemRetorno({ cards: [] })).toEqual([]);
    expect(parseQuiverSemRetorno(null)).toEqual([]);
  });

  it("mensagensRetorno válido é mantido", () => {
    const [r] = parseQuiverResultado({
      cards: [card({ mensagensRetorno: [{ faixa: "Normal", mensagens: [" a ", "b"] }] })],
    });
    expect(r.mensagensRetorno).toEqual([{ faixa: "Normal", mensagens: ["a", "b"] }]);
    expect(temMensagensRetorno(r)).toBe(true);
  });

  it("mensagensRetorno inválido é descartado sem derrubar o card", () => {
    const [a] = parseQuiverResultado({ cards: [card({ mensagensRetorno: "x" })] });
    expect(a.seguradora).toBe("Alfa");
    expect(a.mensagensRetorno).toBeUndefined();
    const [b] = parseQuiverResultado({
      cards: [
        card({
          mensagensRetorno: [
            { mensagens: [1, "", "ok"] },
            { faixa: "Vazia", mensagens: [] },
            42,
            { faixa: "Longa", mensagens: ["x".repeat(400)] },
          ],
        }),
      ],
    });
    expect(b.mensagensRetorno?.[0]).toEqual({ faixa: undefined, mensagens: ["ok"] });
    expect(b.mensagensRetorno).toHaveLength(2);
    expect(b.mensagensRetorno?.[1].mensagens[0]).toHaveLength(300);
  });

  it("limita a 20 mensagens por faixa", () => {
    const [r] = parseQuiverResultado({
      cards: [
        card({ mensagensRetorno: [{ mensagens: Array.from({ length: 30 }, (_, i) => `m${i}`) }] }),
      ],
    });
    expect(r.mensagensRetorno?.[0].mensagens).toHaveLength(20);
  });

  it("semRetorno descarta entradas inválidas e limita o motivo", () => {
    const itens = parseQuiverSemRetorno({
      semRetorno: [
        { seguradora: "Beta", motivo: "Sem retorno da cotação" },
        { seguradora: "Beta" },
        { seguradora: "Gama", motivo: "x".repeat(301) },
        "lixo",
        { seguradora: 5, motivo: "m" },
      ],
    });
    expect(itens).toEqual([
      { seguradora: "Beta", motivo: "Sem retorno da cotação" },
      { seguradora: undefined, motivo: "m" },
    ]);
    expect(parseQuiverSemRetorno({ semRetorno: "x" })).toEqual([]);
  });

  it("seguradorasSemRetorno: entrada sem card vira coluna com motivo; com card não", () => {
    const resultados = parseQuiverResultado({ cards: [card()] });
    const semRetorno = parseQuiverSemRetorno({
      semRetorno: [
        { seguradora: "Beta", motivo: "Recusou o perfil" },
        { seguradora: "Alfa", motivo: "Sem retorno da cotação" },
        { seguradora: "Alfa", faixa: "Reduzida", motivo: "Franquia indisponível" },
      ],
    });
    expect(seguradorasSemRetorno(semRetorno, resultados, ["Alfa", "beta", "Delta"])).toEqual([
      { chave: "beta|", seguradora: "Beta", produto: undefined, motivo: "Recusou o perfil" },
      { chave: "sel|delta", seguradora: "Delta" },
    ]);
    expect(seguradorasSemRetorno([], resultados)).toEqual([]);
  });

  it("seguradorasSemRetorno: seleção por nome de exibição casa com card canônico", () => {
    const cards = (...nomes: string[]) =>
      parseQuiverResultado({ cards: nomes.map((seguradora) => card({ seguradora })) });
    expect(seguradorasSemRetorno([], cards("hdi seguros"), ["HDI"])).toEqual([]);
    expect(
      seguradorasSemRetorno([], cards("porto", "azul", "bradesco"), [
        "Porto Seguro",
        "Azul Seguros",
        "Bradesco Auto",
      ]),
    ).toEqual([]);
    expect(seguradorasSemRetorno([], [], ["HDI"])).toEqual([
      { chave: "sel|hdi", seguradora: "HDI" },
    ]);
    expect(seguradorasSemRetorno([], cards("porto"), ["Xyz"])).toEqual([
      { chave: "sel|xyz", seguradora: "Xyz" },
    ]);
    const semRetorno = parseQuiverSemRetorno({
      semRetorno: [
        { seguradora: "hdi seguros", produtoId: "10051", faixa: "Reduzida", motivo: "m" },
        { seguradora: "hdi seguros", produtoId: "10052", faixa: "Normal", motivo: "n" },
      ],
    });
    expect(seguradorasSemRetorno(semRetorno, cards("hdi seguros"), ["HDI"])).toEqual([]);
  });

  it("semRetornoPorFaixa casa por seguradora e produto", () => {
    const [r] = parseQuiverResultado({ cards: [card({ produtoId: "1_2" })] });
    const semRetorno = parseQuiverSemRetorno({
      semRetorno: [
        { seguradora: "alfa", faixa: "Reduzida", motivo: "m1" },
        { seguradora: "Alfa", produtoId: "9_9", faixa: "Normal", motivo: "m2" },
        { seguradora: "Beta", faixa: "Normal", motivo: "m3" },
      ],
    });
    expect(semRetornoPorFaixa(semRetorno, r)).toEqual([{ faixa: "Reduzida", motivo: "m1" }]);
  });
});

describe("agruparParcelamento", () => {
  it("rotula À vista / N parcelas e agrupa por faixa em ordem crescente", async () => {
    const { agruparParcelamento, rotuloParcelamento, parcelaSemJuros } =
      await import("@/components/venda/cotacoes/quiver-resultado");
    expect(rotuloParcelamento({ parcelas: "à vista R$ 10", avista: "" }).rotulo).toBe("À vista");
    expect(rotuloParcelamento({ parcelas: "3x sem juros de R$ 5" }).rotulo).toBe("3 parcelas");
    expect(parcelaSemJuros({ parcelas: "3x sem juros de R$ 5" })).toBe(true);
    const blocos = agruparParcelamento([
      [
        { tipo: "normal 100%", parcelas: "12x de R$ 1" },
        { tipo: "normal 100%", parcelas: "à vista R$ 9" },
        { tipo: "reduzida 50%", parcelas: "2x de R$ 4" },
      ],
      [{ tipo: "Normal 100%", parcelas: "12x de R$ 2" }],
    ]);
    expect(blocos.map((b) => b.faixa)).toEqual(["normal 100%", "reduzida 50%"]);
    expect(blocos[0].linhas.map((l) => l.rotulo)).toEqual(["À vista", "12 parcelas"]);
    expect(blocos[0].linhas[1].opcoes[1]?.parcelas).toBe("12x de R$ 2");
    expect(blocos[0].linhas[0].opcoes[1]).toBeUndefined();
    expect(blocos[1].linhas[0].opcoes[1]).toBeUndefined();
  });

  it("lê o número do orçamento na cia por faixa e ignora valor inválido", () => {
    const [card] = parseQuiverResultado({
      cards: [
        {
          seguradora: "Porto",
          opcoes: [
            { franquia: "normal 100%", numeroOrcamentoCia: " 12345678 " },
            { franquia: "reduzida 50%", numeroOrcamentoCia: "abc" },
            { franquia: "sem número" },
          ],
        },
      ],
    });
    expect(card.opcoes.map((o) => o.numeroOrcamentoCia)).toEqual([
      "12345678",
      undefined,
      undefined,
    ]);
  });
});

describe("gruposOpcoesResultado — Bradesco só precifica a forma selecionada", () => {
  const semPreco = (franquia: string, tipo: string) => ({
    tipo,
    franquia,
    parcelasOpcoes: ["À vista --"],
  });
  const resultado = parseQuiverResultado({
    cards: [
      {
        seguradora: "bradesco",
        produtoId: "10030_1",
        formaPagamento: "Débito em Conta",
        formasPagamento: {
          opcoes: ["Boleto Bancário", "Débito em Conta", "Cartão de Crédito"],
          selecionada: "Débito em Conta",
        },
        premiosPorFormaPagamento: [
          {
            formaPagamento: "Boleto Bancário",
            opcoes: [semPreco("Franquia: R$ 6.377,63", "normal 100%")],
          },
          {
            formaPagamento: "Débito em Conta",
            opcoes: [
              {
                tipo: "normal 100%",
                avista: "à vista R$ 3.581,47",
                franquia: "Franquia: R$ 6.377,63",
                parcelas: "6x sem juros de R$ 596,91",
                parcelasOpcoes: ["À vista R$ 3.581,47", "2x R$ 1.790,73 *", "6x R$ 596,91 *"],
              },
            ],
          },
          {
            formaPagamento: "Cartão de Crédito",
            opcoes: [semPreco("Franquia: R$ 6.377,63", "normal 100%")],
          },
        ],
      },
    ],
  })[0];

  it("não oferece formas sem preço", () => {
    expect(gruposOpcoesResultado(resultado).map((g) => g.formaPagamento)).toEqual([
      "Débito em Conta",
    ]);
  });
});

describe("gruposOpcoesResultado — formas sem preço (casos de borda)", () => {
  const card = (grupos: Array<{ f: string; preco: boolean }>) =>
    parseQuiverResultado({
      cards: [
        {
          seguradora: "x",
          premiosPorFormaPagamento: grupos.map((g) => ({
            formaPagamento: g.f,
            opcoes: [
              g.preco ? { tipo: "normal", avista: "à vista R$ 100,00" } : { tipo: "normal" },
            ],
          })),
        },
      ],
    })[0];

  it("mantém todas quando nenhuma tem preço", () => {
    const r = card([
      { f: "A", preco: false },
      { f: "B", preco: false },
    ]);
    expect(gruposOpcoesResultado(r).map((g) => g.formaPagamento)).toEqual(["A", "B"]);
  });

  it("mantém todas quando todas têm preço", () => {
    const r = card([
      { f: "A", preco: true },
      { f: "B", preco: true },
    ]);
    expect(gruposOpcoesResultado(r).map((g) => g.id)).toEqual(["forma-0", "forma-1"]);
  });

  it("ids não deslocam ao omitir uma forma", () => {
    const r = card([
      { f: "A", preco: false },
      { f: "B", preco: true },
    ]);
    expect(gruposOpcoesResultado(r).map((g) => g.id)).toEqual(["forma-1"]);
  });
});
