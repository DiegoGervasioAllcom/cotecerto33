import { test, expect, type Page } from "@playwright/test";
import { loginAs } from "./helpers";
import {
  criarCotacaoComStatusExtra,
  criarCotacaoQuiverFixture,
  criarTentativaTransmissaoEnviada,
  definirSeguradorasSelE2E,
  limparCotacaoComStatusExtra,
  limparCotacaoQuiverFixture,
  marcarCalculoVistoE2E,
  QUIVER_WEBHOOK_HEADERS,
  type CotacaoQuiverFixture,
  type CotacaoStatusExtra,
} from "./provision";

/**
 * E2E do modal "Imprimir cotação" (Frente 3 V12 · 7a — `ImprimirCotacaoModal`,
 * `src/lib/print.ts::buildCotacaoDoc`). Reusa o mesmo fixture/webhook do
 * Passo 6 (`quiver-webhook.spec.ts`) só para ter uma cotação `calculada` com
 * duas seguradoras — o alvo aqui é o modal em si (porta → config/expressa →
 * preview), não o cálculo.
 */
test.describe("Imprimir cotação — modal comum aos 3 pontos de entrada", () => {
  let fixture: CotacaoQuiverFixture;

  test.beforeEach(async ({ page }) => {
    test.setTimeout(45_000);
    fixture = await criarCotacaoQuiverFixture();
    const res = await page.request.post("/api/webhooks/quiver", {
      headers: QUIVER_WEBHOOK_HEADERS,
      data: {
        cotacaoId: fixture.cotacaoId,
        temPremios: true,
        cards: [
          {
            index: 10,
            seguradora: "Seguradora Alfa",
            produto: "Auto Completo",
            nome: "Plano Premium",
            opcoes: [
              {
                tipo: "Compreensiva",
                franquia: "Reduzida · R$ 2.450,00",
                avista: "R$ 2.345,67",
                parcelas: "10x de R$ 251,90",
              },
            ],
            coberturasBasicas: { Casco: "100% FIPE" },
          },
          {
            index: 20,
            seguradora: "Seguradora Beta",
            produto: "Auto Essencial",
            nome: "Plano Econômico",
            opcoes: [
              {
                tipo: "Compreensiva",
                franquia: "Normal · R$ 3.100,00",
                avista: "R$ 1.987,65",
                parcelas: "12x de R$ 195,48",
              },
            ],
            coberturasBasicas: { Casco: "90% FIPE" },
          },
        ],
      },
    });
    expect(res.ok()).toBeTruthy();
    // O aviso lateral "COTAÇÃO FINALIZADA" (`cotacao-finalizada-aviso.tsx`)
    // não é o alvo deste spec e fica atrás do modal — marca vista de
    // antemão pra ele nunca aparecer e interceptar cliques.
    await marcarCalculoVistoE2E(fixture.cotacaoId);

    await loginAs(page, fixture.email, fixture.senha);
    await expect(page).not.toHaveURL(/\/auth/, { timeout: 15_000 });
  });

  test.afterEach(async () => {
    if (fixture) await limparCotacaoQuiverFixture(fixture);
  });

  test("Passo Cálculo: botão de imprimir tem o data-tour e abre o mesmo modal", async ({
    page,
  }) => {
    await page.goto(`/venda/novo-lead?id=${fixture.cotacaoId}&step=5`);
    await expect(page.getByText(/compare, personalize e escolha a seguradora/i)).toBeVisible({
      timeout: 10_000,
    });

    const botaoImprimir = page.locator('[data-tour="calc-imprimir"]');
    await expect(botaoImprimir).toBeVisible();
    await expect(botaoImprimir).toHaveText(/Imprimir/);

    await botaoImprimir.click();
    await expect(page.getByRole("heading", { name: "Imprimir cotação" })).toBeVisible();
    await expect(page.getByText("Configurar impressão", { exact: true })).toBeVisible();
    await expect(page.getByText("Impressão expressa", { exact: true })).toBeVisible();
    // Comparativo inteiro (2 ofertas): o texto de proposta única não aparece.
    await expect(page.getByText(/com esta proposta e a versão resumida/)).toHaveCount(0);
  });

  test("sem seguradora selecionada, o zod bloqueia a confirmação (mensagem de erro, sem preview)", async ({
    page,
  }) => {
    await page.goto(`/venda/cotacoes/${fixture.cotacaoId}`);
    await page.getByRole("button", { name: "Imprimir comparativo" }).click();
    await page.getByText("Configurar impressão", { exact: true }).click();
    await expect(page.getByRole("heading", { name: "Configurar impressão" })).toBeVisible();

    // As duas seguradoras vêm pré-selecionadas (configPadrao) — "Nenhuma"
    // esvazia a seleção.
    await expect(page.getByText("2 de 2", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Nenhuma" }).click();
    await expect(page.getByText("0 de 2", { exact: false })).toBeVisible();
    await expect(page.getByText("Escolha ao menos uma seguradora")).toBeVisible();

    const confirmar = page.getByRole("button", { name: "Confirmar" });
    await expect(confirmar).toBeDisabled();
    // Nenhum request de impressão deve sair — não há popup nem preview.
    await expect(page.getByRole("heading", { name: "Impressão da cotação" })).not.toBeVisible();
  });

  test("modelo Marca da seguradora com as 2 seguradoras: sai um documento com a 1ª e aviso das demais no mesmo PDF", async ({
    page,
  }) => {
    await page.goto(`/venda/cotacoes/${fixture.cotacaoId}`);
    await page.getByRole("button", { name: "Imprimir comparativo" }).click();
    await page.getByText("Configurar impressão", { exact: true }).click();
    await expect(page.getByRole("heading", { name: "Configurar impressão" })).toBeVisible();

    // Modelo "Marca da seguradora" — mantém as 2 seguradoras marcadas
    // (comportamento real do componente hoje: `buildCotacaoDoc` não separa
    // em N documentos, gera 1 documento com a marca da 1ª seguradora
    // selecionada e um aviso de que as demais seguem no mesmo PDF).
    await page.getByText("Marca da seguradora", { exact: true }).click();
    await page.getByRole("button", { name: "Confirmar" }).click();

    await expect(page.getByRole("heading", { name: "Impressão da cotação" })).toBeVisible();
    const doc = page.locator(".pv-doc");
    // `ordenarResultados` põe a mais barata primeiro (Beta, R$ 1.987,65 <
    // Alfa, R$ 2.345,67) — o modelo "cia" usa a 1ª seguradora selecionada
    // nessa ordem, não a ordem de clique no card.
    await expect(doc.locator(".doc-logo-cia span").first()).toHaveText("Seguradora Beta");
    await expect(doc.getByText(/um documento por cia/i)).toBeVisible();
    await expect(doc.getByText(/os outros 1 seguem no mesmo PDF/i)).toBeVisible();
    await expect(doc).toContainText("Seguradora Alfa");
  });

  test("envio (e-mail/SMS/WhatsApp/gerar link) e Imprimir comissão ficam desabilitados e não disparam request", async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (!url.includes("/venda/") && !url.startsWith("http://localhost")) return;
      if (req.method() !== "GET") requests.push(`${req.method()} ${url}`);
    });

    await page.goto(`/venda/cotacoes/${fixture.cotacaoId}`);
    await page.getByRole("button", { name: "Imprimir comparativo" }).click();
    await page.getByText("Configurar impressão", { exact: true }).click();

    // O texto do <label> concatena o rótulo com o <small> do aviso
    // ("Imprimir comissãoDisponível em breve") — não dá pra casar exato.
    const imprimirComissao = page.getByText(/^Imprimir comissão/);
    await expect(imprimirComissao).toBeVisible();
    await expect(imprimirComissao).toHaveAttribute("aria-disabled", "true");

    await page.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.getByRole("heading", { name: "Impressão da cotação" })).toBeVisible();

    // Cada botão de envio tem um <small> de subtítulo dentro do nome
    // acessível ("E-mail com o PDF anexado") — casa só o começo do rótulo.
    for (const nome of [/^E-mail/, /^SMS/, /^WhatsApp/]) {
      const botao = page.getByRole("button", { name: nome });
      await expect(botao).toBeDisabled();
    }
    const gerarLink = page.getByRole("button", { name: /^Gerar link/ });
    await expect(gerarLink).toBeDisabled();

    // Só "Baixar PDF" está habilitado nesta fatia.
    await expect(page.getByRole("button", { name: "Baixar PDF" })).toBeEnabled();

    // Nenhuma requisição de rede (POST/PUT/DELETE) foi disparada pelos
    // controles desabilitados — nem envio, nem impressão de comissão.
    expect(requests).toEqual([]);
  });

  // V12.3.10 (correção) — 4º ponto de entrada: `/venda/em-finalizacao`
  // (`docDadosDaTransmissao`, doc-dados.ts). Diferente do Cálculo/comparativo
  // (que têm `quiver_resultado_raw`), essa lista só guarda a seguradora e o
  // prêmio da própria tentativa de transmissão — fixture própria (mesma
  // empresa/usuário do fixture da suíte), sem `cotacao_veiculo`.
  test("Em finalização: botão da impressora abre o mesmo modal com a cotação da linha", async ({
    page,
  }) => {
    const extra: CotacaoStatusExtra = await criarCotacaoComStatusExtra(
      fixture.empresaId,
      fixture.userId,
      "aceita",
      undefined,
      "Segurado Em Finalização Print",
    );
    await criarTentativaTransmissaoEnviada({
      cotacaoId: extra.cotacaoId,
      seguradora: "Seguradora do exemplo",
      formaPagamento: "Boleto Bancário",
      premio: 3510,
    });

    try {
      await page.goto("/venda/em-finalizacao");
      const linha = page
        .locator('[data-tour="em-finalizacao-lista"] tbody tr')
        .filter({ hasText: "Segurado Em Finalização Print" });
      await expect(linha).toBeVisible();

      await linha.getByRole("button", { name: "Imprimir ou enviar a cotação aprovada" }).click();
      await expect(page.getByRole("heading", { name: "Imprimir cotação" })).toBeVisible();
      await page.getByText("Impressão expressa", { exact: true }).click();
      await expect(page.getByRole("heading", { name: "Impressão da cotação" })).toBeVisible();
      // Escopado ao preview do documento (`.modal-print`) — a linha da
      // lista, atrás do modal, também tem o mesmo texto (minúsculo).
      const preview = page.locator(".modal-print");
      await expect(
        preview.getByText("SEGURADO EM FINALIZAÇÃO PRINT", { exact: true }),
      ).toBeVisible();
      await expect(preview.locator("strong", { hasText: "Seguradora do exemplo" })).toBeVisible();
    } finally {
      await limparCotacaoComStatusExtra(extra);
    }
  });
});

/**
 * Várias propostas da MESMA seguradora: o que as distingue é o nome do
 * produto. A última tem produto igual à marca e nenhuma opção de preço.
 */
const PROPOSTAS_HDI = [
  { produto: "HDI Auto Perfil", nome: "HDI AUTO PERFIL", avista: "R$ 2.100,00" },
  { produto: "HDI Auto", nome: "Fit", avista: "R$ 2.200,00" },
  { produto: "HDI Auto Básico", nome: "", avista: "R$ 2.300,00" },
  { produto: "HDI", nome: "", avista: null },
];
const [PERFIL, FIT, BASICO] = ["HDI Auto Perfil", "HDI Auto · Fit", "HDI Auto Básico"];

test.describe("Imprimir cotação — identificar o produto e imprimir uma proposta só", () => {
  let fixture: CotacaoQuiverFixture;

  test.beforeEach(async ({ page }) => {
    test.setTimeout(45_000);
    fixture = await criarCotacaoQuiverFixture();
    await definirSeguradorasSelE2E(fixture.cotacaoId, ["HDI"]);
    const res = await page.request.post("/api/webhooks/quiver", {
      headers: QUIVER_WEBHOOK_HEADERS,
      data: {
        cotacaoId: fixture.cotacaoId,
        temPremios: true,
        cards: PROPOSTAS_HDI.map((p, index) => ({
          index,
          seguradora: "HDI",
          produto: p.produto,
          nome: p.nome,
          opcoes: p.avista
            ? [{ tipo: "Compreensiva", franquia: "Normal · R$ 3.000,00", avista: p.avista }]
            : [],
          coberturasBasicas: { Casco: "100% FIPE" },
        })),
      },
    });
    expect(res.ok()).toBeTruthy();
    await marcarCalculoVistoE2E(fixture.cotacaoId);
    await loginAs(page, fixture.email, fixture.senha);
    await expect(page).not.toHaveURL(/\/auth/, { timeout: 15_000 });
  });

  test.afterEach(async () => {
    if (fixture) await limparCotacaoQuiverFixture(fixture);
  });

  async function abrirCalculo(page: Page) {
    await page.goto(`/venda/novo-lead?id=${fixture.cotacaoId}&step=5`);
    await expect(page.getByText(/compare, personalize e escolha a seguradora/i)).toBeVisible({
      timeout: 10_000,
    });
  }

  /** O modal aberto pelo botão da proposta só conhece aquela proposta. */
  async function conferirSoEstaProposta(page: Page, plano: string, preco: string) {
    await expect(page.getByRole("heading", { name: "Imprimir cotação" })).toBeVisible();
    await expect(page.getByText("Sai na hora com esta proposta e a versão resumida")).toBeVisible();
    await page.getByText("Configurar impressão", { exact: true }).click();
    await expect(page.getByText("1 de 1", { exact: false })).toBeVisible();
    const card = page.locator(".pr-card");
    await expect(card).toHaveCount(1);
    await expect(card.locator(".pr-plano")).toHaveText(plano);
    await expect(card.locator(".pr-preco")).toHaveCount(0); // o produto já identifica

    await page.getByRole("button", { name: "Confirmar" }).click();
    const doc = page.locator(".pv-doc");
    await expect(doc).toContainText(plano);
    await expect(doc).toContainText(preco);
    for (const outro of [PERFIL, FIT, BASICO].filter((n) => n !== plano)) {
      await expect(doc).not.toContainText(outro);
    }
  }

  test("três produtos da mesma seguradora aparecem com nomes distintos abaixo da marca", async ({
    page,
  }) => {
    await page.goto(`/venda/cotacoes/${fixture.cotacaoId}`);
    await page.getByRole("button", { name: "Imprimir comparativo" }).click();
    await page.getByText("Configurar impressão", { exact: true }).click();

    const cards = page.locator(".pr-card");
    await expect(cards).toHaveCount(4);
    await expect(cards.locator(".pr-nome")).toHaveText(["HDI", "HDI", "HDI", "HDI"]);
    // Só 3: o produto igual à marca não repete "HDI" embaixo de "HDI".
    await expect(cards.locator(".pr-plano")).toHaveText([PERFIL, FIT, BASICO]);
    await expect(cards.nth(3).locator(".pr-plano")).toHaveCount(0);
    // O valor só aparece no card que não tem nome de produto.
    await expect(cards.locator(".pr-preco")).toHaveCount(1);
    await expect(cards.nth(3).locator(".pr-preco")).toBeVisible();
    // O produto vem depois (abaixo) do nome da marca.
    await expect(cards.first().locator(".pr-nome ~ .pr-plano")).toHaveText(PERFIL);
  });

  test("lista: o botão da proposta abre o modal só com a coluna clicada", async ({ page }) => {
    await abrirCalculo(page);
    // Colunas por menor preço: Perfil, Fit, Básico — clica a do meio.
    await page.locator(".seg-acoes").nth(1).getByTitle("Imprimir só esta proposta").click();
    await conferirSoEstaProposta(page, FIT, "R$ 2.200,00");
  });

  test("cartões: o botão da proposta abre o modal só com o cartão clicado", async ({ page }) => {
    await abrirCalculo(page);
    await page.getByTitle("Ver em cartões").click();
    await page
      .locator(".calc-card")
      .filter({ hasText: "R$ 2.300,00" })
      .getByTitle("Imprimir só esta proposta")
      .click();
    await conferirSoEstaProposta(page, BASICO, "R$ 2.300,00");
  });

  test("expressa com proposta única; depois, o Imprimir geral volta a oferecer todas", async ({
    page,
  }) => {
    await abrirCalculo(page);
    await page.locator(".seg-acoes").nth(1).getByTitle("Imprimir só esta proposta").click();
    await page.getByText("Impressão expressa", { exact: true }).click();
    const doc = page.locator(".pv-doc");
    await expect(doc).toContainText(FIT);
    await expect(doc).not.toContainText(PERFIL);

    await abrirCalculo(page);
    await page.locator(".seg-acoes").nth(1).getByTitle("Imprimir só esta proposta").click();
    await page.locator(".modal-h .x").click();
    await expect(page.getByRole("heading", { name: "Imprimir cotação" })).toBeHidden();
    await page.locator('[data-tour="calc-imprimir"]').click();
    await page.getByText("Configurar impressão", { exact: true }).click();
    await expect(page.getByText("3 de 4", { exact: false })).toBeVisible();
    await expect(page.locator(".pr-card")).toHaveCount(4);
  });

  test("NEGATIVO: proposta sem preço não pode ser impressa (lista e cartões)", async ({ page }) => {
    await abrirCalculo(page);
    for (const visao of ["Ver em lista comparativa", "Ver em cartões"]) {
      await page.getByTitle(visao).click();
      // Sem preço vai para o fim da ordenação: é a 4ª proposta.
      const acoes = page.locator(".seg-acoes");
      await expect(acoes).toHaveCount(4);
      await expect(acoes.nth(3).getByTitle("Sem preço para imprimir")).toBeDisabled();
      await expect(acoes.nth(3).getByTitle("Imprimir só esta proposta")).toHaveCount(0);
      await expect(acoes.first().getByTitle("Imprimir só esta proposta")).toBeEnabled();
    }
  });
});

test.describe("Imprimir cotação — escolher a franquia que sai no documento", () => {
  let fixture: CotacaoQuiverFixture;

  test.beforeEach(async ({ page }) => {
    test.setTimeout(45_000);
    fixture = await criarCotacaoQuiverFixture();
    await definirSeguradorasSelE2E(fixture.cotacaoId, ["Porto", "Suhai"]);
    const res = await page.request.post("/api/webhooks/quiver", {
      headers: QUIVER_WEBHOOK_HEADERS,
      data: {
        cotacaoId: fixture.cotacaoId,
        temPremios: true,
        cards: [
          {
            index: 0,
            seguradora: "Porto",
            opcoes: [{ tipo: "normal 100%", franquia: "R$ 3.000,00", avista: "R$ 2.000,00" }],
          },
          {
            index: 1,
            seguradora: "Suhai",
            produto: "Compreensiva",
            // Como o robô manda: `avista` vazio, à vista só na lista de parcelas.
            opcoes: [
              { tipo: "principal" },
              {
                tipo: "normal 100%",
                franquia: "Franquia: R$ 6.560,00",
                parcelas: "à vista R$ 4.528,54",
                parcelasOpcoes: ["à vista R$ 4.528,54", "2x sem juros de R$ 2.264,27"],
              },
              {
                tipo: "reduzida 50%",
                franquia: "Franquia: R$ 3.280,00",
                parcelas: "à vista R$ 4.871,10",
                parcelasOpcoes: ["à vista R$ 4.871,10", "2x sem juros de R$ 2.435,55"],
              },
            ],
          },
        ],
      },
    });
    expect(res.ok()).toBeTruthy();
    await marcarCalculoVistoE2E(fixture.cotacaoId);
    await loginAs(page, fixture.email, fixture.senha);
    await expect(page).not.toHaveURL(/\/auth/, { timeout: 15_000 });
    await page.goto(`/venda/novo-lead?id=${fixture.cotacaoId}&step=5`);
    // A Suhai fica por último: a ordenação usa a 1ª faixa, que veio sem preço.
    const botoes = page.getByTitle("Imprimir só esta proposta");
    await expect(botoes).toHaveCount(2, { timeout: 15_000 });
    await botoes.last().click();
  });

  test.afterEach(async () => {
    if (fixture) await limparCotacaoQuiverFixture(fixture);
  });

  test("abre na normal; a reduzida e 'Todas' mudam o documento", async ({ page }) => {
    await page.getByText("Configurar impressão", { exact: true }).click();
    const grupo = page.getByRole("group", { name: /^Franquia de Suhai/i });
    const normal = grupo.getByRole("button", { name: "Normal 100% · R$ 6.560,00" });
    const reduzida = grupo.getByRole("button", { name: "Reduzida 50% · R$ 3.280,00" });
    await expect(grupo.getByRole("button")).toHaveCount(3); // sem a faixa vazia
    await expect(normal).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".pr-card .pr-preco")).toHaveCount(0);

    await reduzida.click();
    await expect(normal).toHaveAttribute("aria-pressed", "false");
    await page.getByRole("button", { name: "Confirmar" }).click();
    const doc = page.locator(".pv-doc");
    await expect(doc).toContainText("R$ 4.871,10");
    await expect(doc).not.toContainText("4.528,54");

    await page.locator(".modal-print").getByRole("button", { name: "Voltar" }).click();
    await expect(reduzida).toHaveAttribute("aria-pressed", "true"); // a escolha é mantida
    await grupo.getByRole("button", { name: "Todas" }).click();
    await page.getByRole("button", { name: "Confirmar" }).click();
    await expect(doc).toContainText("R$ 4.871,10");
    await expect(doc).toContainText("R$ 4.528,54");
  });

  test("valor no card só quando não há nome de produto", async ({ page }) => {
    await page.locator(".modal-h .x").click();
    await page.locator('[data-tour="calc-imprimir"]').click();
    await page.getByText("Configurar impressão", { exact: true }).click();
    const cards = page.locator(".pr-card");
    await expect(cards).toHaveCount(2);
    await expect(cards.filter({ hasText: "Porto" }).locator(".pr-preco")).toHaveText("R$ 2.000,00");
    await expect(cards.filter({ hasText: "Compreensiva" }).locator(".pr-preco")).toHaveCount(0);
  });

  test("impressão expressa sai só com a normal", async ({ page }) => {
    await page.getByText("Impressão expressa", { exact: true }).click();
    const doc = page.locator(".pv-doc");
    await expect(doc).toContainText("R$ 4.528,54");
    await expect(doc).not.toContainText("4.871,10");
  });
});
