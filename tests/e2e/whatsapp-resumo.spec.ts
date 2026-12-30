// Resumo da cotação: WhatsApp (Apresentação/Questionário) com prévia da mensagem.
import { expect, test } from "@playwright/test";
import { loginAs } from "./helpers";
import { criarVendedorComLead, limparVendedorComLead } from "./provision";
import type { VendedorComLead } from "./provision";

test.describe("WhatsApp no resumo da cotação", () => {
  let v: VendedorComLead;

  test.beforeAll(async () => {
    v = await criarVendedorComLead({
      statusPipeline: "qualificado",
      dados: {
        loja: "Loja Movida E2E",
        vendedor_nome: "Carlos Movida",
        placa: "ABC1D23",
        email: "lead@teste.local",
      },
    });
  });

  test.afterAll(() => limparVendedorComLead(v));

  test("abre a prévia com os dados do lead e envia o texto editado", async ({ page }) => {
    await page.context().route("https://api.whatsapp.com/**", (r) => r.fulfill({ body: "ok" }));
    await loginAs(page, v.email, v.senha);
    await page.goto("/venda/pipeline");
    await page.getByRole("button", { name: "Tabela" }).click();
    await page.locator("tbody tr", { hasText: v.leadNome }).first().click({ timeout: 15_000 });
    await expect(page.getByRole("heading", { name: "Dados do Segurado" })).toBeVisible();

    await expect(page.locator(".page-head")).not.toContainText("WhatsApp");

    const resumo = page.locator(".resumo");
    const previa = page.getByLabel("Prévia da mensagem");

    await resumo.getByRole("button", { name: "Questionário" }).click();
    await expect(previa).toHaveValue(new RegExp(`Nome completo: ${v.leadNome}\\nCPF:\\n`));
    await expect(previa).toHaveValue(/Placa do Veiculo: ABC1D23\nE-mail: lead@teste\.local\n/);
    await page.getByRole("button", { name: "Cancelar" }).click();

    await resumo.getByRole("button", { name: "Apresentação" }).click();
    await expect(previa).toHaveValue(/na loja Loja Movida E2E !! Pelo Vendedor Carlos Movida/);
    await page.screenshot({ path: test.info().outputPath("previa.png") });
    await previa.fill("Texto ajustado ⭐");
    const popup = page.waitForEvent("popup");
    await page.getByRole("button", { name: "Abrir no WhatsApp" }).click();
    const url = new URL((await popup).url());
    expect(url.searchParams.get("phone")).toBe("5511999990000");
    expect(url.searchParams.get("text")).toBe("Texto ajustado ⭐");
    await expect(previa).toHaveCount(0);
    await resumo.screenshot({ path: test.info().outputPath("resumo.png") });
  });
});
