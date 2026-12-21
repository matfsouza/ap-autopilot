import { expect, test } from "@playwright/test";
import { loginAs } from "./helpers";

test("display preferences apply at once and survive a reload", async ({ page }) => {
  await page.goto("/login");
  const trigger = page.getByRole("button", { name: "Acessibilidade e aparência" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog", { name: "Acessibilidade e aparência" });
  await expect(panel).toBeVisible();

  await panel.getByRole("radio", { name: "Escuro" }).check();
  await panel.getByRole("radio", { name: "Maior" }).check();
  await panel.getByRole("switch", { name: /Reduzir movimento/ }).check();
  await panel.getByRole("switch", { name: /Mais contraste/ }).check();

  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(html).toHaveAttribute("data-text", "larger");
  await expect(html).toHaveAttribute("data-motion", "reduce");
  await expect(html).toHaveAttribute("data-contrast", "more");
  expect(await html.evaluate((el) => getComputedStyle(el).fontSize)).toBe("20px");

  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();

  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(html).toHaveAttribute("data-text", "larger");

  await trigger.click();
  await panel.getByRole("button", { name: "Restaurar padrão" }).click();
  await expect(html).not.toHaveAttribute("data-text", /.+/);
  await expect(html).not.toHaveAttribute("data-contrast", /.+/);
});

test("the preferences panel closes when clicking outside", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Acessibilidade e aparência" }).click();
  const panel = page.getByRole("dialog", { name: "Acessibilidade e aparência" });
  await expect(panel).toBeVisible();
  await page.mouse.click(5, 700);
  await expect(panel).toBeHidden();
});

test("? lists the keyboard shortcuts and Esc closes the list", async ({ page }) => {
  await loginAs(page, "Bruno");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const dialog = page.getByRole("dialog", { name: "Atalhos de teclado" });
  // The shortcut listener attaches right after the first paint; retry until it's there.
  await expect(async () => {
    if (!(await dialog.isVisible())) await page.keyboard.press("?");
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(dialog.getByText("Abrir a nota selecionada")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Acessibilidade e aparência" }).first().click();
  await page.getByRole("button", { name: /Atalhos de teclado/ }).click();
  await expect(dialog).toBeVisible();
});
