import { expect, test } from "@playwright/test";
import { loginAs } from "./helpers";

test("the summary filters the list and the tip stays dismissed", async ({ page }) => {
  await loginAs(page, "Bruno");
  await page.getByRole("link", { name: /Notas/ }).first().click();

  const tip = page.getByRole("complementary", { name: "Dica" });
  await expect(tip).toBeVisible();
  await tip.getByRole("button", { name: "Entendi" }).click();
  await expect(tip).toBeHidden();

  const summary = page.getByRole("region", { name: "Resumo" });
  await summary.getByRole("button", { name: /Bloqueadas/ }).click();
  await expect(page).toHaveURL(/status=blocked/);
  await expect(page.getByRole("button", { name: "Bloqueadas", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("tbody tr[data-index]").first()).toContainText("Bloqueada");

  await summary.getByRole("button", { name: /Bloqueadas/ }).click();
  await expect(page).not.toHaveURL(/status=/);

  await page.reload();
  await loginAs(page, "Bruno");
  await page.getByRole("link", { name: /Notas/ }).first().click();
  await expect(page.getByRole("region", { name: "Resumo" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Dica" })).toBeHidden();
});
