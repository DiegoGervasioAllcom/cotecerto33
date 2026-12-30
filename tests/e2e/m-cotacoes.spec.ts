// Mini-app mobile (/m/*): lista de recentes, detalhe, wizard de cotar e banner
// sugerindo a versão mobile nas telas desktop. Viewport de celular (Pixel 7).
import { devices, expect, test } from "@playwright/test";
import { loginAs } from "./helpers";
import {
  criarCotacaoQuiverFixture,
  criarVendedorComLeadEmCotacao,
  limparCotacaoQuiverFixture,
  limparVendedorComLeadEmCotacao,
  marcarCalculoVistoE2E,
  QUIVER_WEBHOOK_HEADERS,
  type VendedorComLeadEmCotacao,
} from "./provision";

test.use({ ...devices["Pixel 7"] });

test.describe.serial("mobile — cotações (/m)", () => {
  let vendedor: VendedorComLeadEmCotacao;

  test.beforeAll(async () => {
    vendedor = await criarVendedorComLeadEmCotacao();
  });

  test.afterAll(async () => {
    if (vendedor) await limparVendedorComLeadEmCotacao(vendedor);
  });

  test("lista de recentes mostra a cotação do vendedor, sem scroll horizontal", async ({
    page,
  }) => {
    await loginAs(page, vendedor.email, vendedor.senha);
    await page.goto("/m/cotacoes");
    await expect(page.getByRole("link", { name: /rascunho/i }).first()).toBeVisible();
    const larguraOk = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(larguraOk).toBe(true);
    await expect(page.getByRole("link", { name: /cotar/i })).toBeVisible();
  });

  test("detalhe da cotação abre e oferece a versão completa", async ({ page }) => {
    await loginAs(page, vendedor.email, vendedor.senha);
    await page.goto(`/m/cotacoes/${vendedor.cotacaoId}`);
    await expect(page.getByRole("link", { name: /versão completa/i })).toBeVisible();
  });

  test("wizard /m/cotar abre no passo Segurado", async ({ page }) => {
    await loginAs(page, vendedor.email, vendedor.senha);
    await page.goto("/m/cotar");
    await expect(page.getByText(/segurado/i).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /continuar/i })).toBeVisible();
  });

  test("login no celular cai direto em /m/cotacoes", async ({ page }) => {
    await loginAs(page, vendedor.email, vendedor.senha);
    await expect(page).toHaveURL(/\/m\/cotacoes/);
  });

  test("versão completa grava preferência; banner volta ao mobile e a remove", async ({ page }) => {
    await loginAs(page, vendedor.email, vendedor.senha);
    await page.goto("/m/menu");
    await page.getByRole("link", { name: /versão completa/i }).click();
    await expect(page).toHaveURL(/\/inicio/);
    await page.reload();
    await expect(page).toHaveURL(/\/inicio/);
    const banner = page.getByRole("button", { name: /usar versão mobile/i });
    await expect(banner).toBeVisible();
    await banner.click();
    await expect(page).toHaveURL(/\/m\/cotacoes/);
    expect(await page.evaluate(() => localStorage.getItem("cc:versao-preferida"))).toBeNull();
  });

  test("banner pode ser dispensado (com preferência completa)", async ({ page }) => {
    await loginAs(page, vendedor.email, vendedor.senha);
    await page.evaluate(() => localStorage.setItem("cc:versao-preferida", "completa"));
    await page.goto("/inicio");
    const banner = page.getByRole("button", { name: /usar versão mobile/i });
    await expect(banner).toBeVisible();
    await page.getByRole("button", { name: /agora não/i }).click();
    await expect(banner).toBeHidden();
  });
});

test.describe("desktop não é redirecionado", () => {
  const { defaultBrowserType: _ignorado, ...desktop } = devices["Desktop Chrome"];
  test.use(desktop);
  test("fica na landing", async ({ page }) => {
    const v = await criarVendedorComLeadEmCotacao();
    try {
      await loginAs(page, v.email, v.senha);
      await page.waitForTimeout(1_000);
      await expect(page).not.toHaveURL(/\/m\//);
    } finally {
      await limparVendedorComLeadEmCotacao(v);
    }
  });
});

test("mobile — preço e parcela da oferta são da mesma franquia (a normal), mesmo vindo depois", async ({
  page,
}) => {
  const fixture = await criarCotacaoQuiverFixture();
  try {
    const res = await page.request.post("/api/webhooks/quiver", {
      headers: QUIVER_WEBHOOK_HEADERS,
      data: {
        cotacaoId: fixture.cotacaoId,
        temPremios: true,
        cards: [
          {
            index: 0,
            seguradora: "Azul",
            opcoes: [
              {
                tipo: "reduzida 75%",
                avista: "à vista R$ 5.714,44",
                parcelasOpcoes: ["10x sem juros de R$ 601,52"],
              },
              {
                tipo: "normal 100%",
                avista: "à vista R$ 5.361,43",
                parcelasOpcoes: ["10x sem juros de R$ 564,36"],
              },
            ],
          },
        ],
      },
    });
    expect(res.ok()).toBeTruthy();
    await marcarCalculoVistoE2E(fixture.cotacaoId);
    await loginAs(page, fixture.email, fixture.senha);
    await page.goto(`/m/cotacoes/${fixture.cotacaoId}`);
    const oferta = page.locator(".m-card").filter({ hasText: "Azul" });
    await expect(oferta).toContainText("R$ 5.361,43", { timeout: 15_000 });
    await expect(oferta).toContainText("564,36");
    await expect(oferta).not.toContainText("601,52");
  } finally {
    await limparCotacaoQuiverFixture(fixture);
  }
});
