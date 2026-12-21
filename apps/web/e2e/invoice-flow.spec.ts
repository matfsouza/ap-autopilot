import { expect, test } from "@playwright/test";
import { loginAs, logout } from "./helpers";

test("an uploaded boleto with a third-party beneficiary gets blocked", async ({ page }) => {
  await loginAs(page, "Ana");
  await page.getByRole("link", { name: /Notas/ }).first().click();

  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "boleto-golpe-dezembro.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.7 demo"),
    });
  await page.getByRole("link", { name: "Acompanhar" }).click();
  await expect(page).toHaveURL(/\/notas\/nf_/);

  const decision = page.getByRole("region", { name: "Decisão" });
  await expect(decision).toBeVisible();
  // The simulator moves an invoice one step every few seconds.
  await expect(decision.getByText(/Beneficiário do boleto/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1 }).locator("..")).toContainText("Bloqueada");
  await expect(page.getByRole("button", { name: "Aprovar" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Rejeitar" })).toBeDisabled();
});

test("a manager approves an invoice within their limit", async ({ page }) => {
  await loginAs(page, "Bruno");
  await page
    .getByRole("link", { name: /Aprovações/ })
    .first()
    .click();

  const approvable = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: "Aprovar", disabled: false }) })
    .first();
  const href = await approvable.getByRole("link").first().getAttribute("href");
  // Pin the card by its invoice link; once approved it no longer matches the filter above.
  const card = page.getByRole("listitem").filter({ has: page.locator(`a[href="${href}"]`) });
  await card.getByRole("button", { name: "Aprovar" }).click();
  await expect(card.getByRole("status")).toHaveText(/Aprovada/);

  await card.getByRole("link").first().click();
  await expect(page.getByText(/Aprovada por Bruno Tavares/).first()).toBeVisible();

  await logout(page);
});

test("an analyst cannot approve", async ({ page }) => {
  await loginAs(page, "Ana");
  await page
    .getByRole("link", { name: /Aprovações/ })
    .first()
    .click();
  await expect(page.getByText("Aprovar fica com gestão e diretoria.")).toBeVisible();
});

test("the audit chain catches a tampered event", async ({ page }) => {
  await loginAs(page, "Carla");
  await page.getByRole("link", { name: "Auditoria" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Auditoria" })).toBeVisible();
  await page.waitForLoadState("networkidle").catch(() => undefined);

  const seal = page.getByRole("status").filter({ hasText: "Trilha" });
  await page.getByRole("button", { name: "Verificar trilha" }).click();
  await expect(seal).toContainText("Trilha íntegra");

  await page.getByRole("button", { name: "Adulterar um evento" }).click();
  await page.getByRole("button", { name: "Verificar trilha" }).click();
  await expect(seal).toContainText(/adulterada no evento #\d+/);

  await page.getByRole("button", { name: "Desfazer" }).click();
  await page.getByRole("button", { name: "Verificar trilha" }).click();
  await expect(seal).toContainText("Trilha íntegra");
});

test("a director sends a refused payment again", async ({ page }) => {
  await loginAs(page, "Carla");
  await page.getByRole("link", { name: /Notas/ }).first().click();
  await page.getByRole("button", { name: "Pagamento falhou", exact: true }).click();
  await page.locator("tbody tr[data-index]").first().click();

  const payment = page.getByRole("region", { name: "Pagamento" });
  await expect(payment).toContainText("Recusado");
  await expect(payment).toContainText("Conta de destino encerrada");
  await expect(page.getByRole("region", { name: "Decisão" })).toContainText(
    "O banco recusou o pagamento",
  );

  await payment.getByRole("button", { name: "Mandar pagamento de novo" }).click();
  await expect(payment).toContainText("Agendado");
  await expect(payment).toContainText("2ª");
  await expect(page.getByRole("heading", { level: 1 }).locator("..")).toContainText("Agendada");
});
