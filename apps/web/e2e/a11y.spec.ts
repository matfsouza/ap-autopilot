import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { loginAs } from "./helpers";

async function audit(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
  expect(
    serious.map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`,
    ),
  ).toEqual([]);
}

test("login page has no serious accessibility violations", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
  await audit(page);
});

for (const [name, path, heading] of [
  ["overview", "Visão geral", /Bom dia|Boa tarde|Boa noite/],
  ["inbox", "Notas", "Notas"],
  ["approvals", "Aprovações", "Aprovações"],
  ["reconciliation", "Conciliação", "Conciliação"],
  ["audit", "Auditoria", "Auditoria"],
] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`${name} (${scheme}) has no serious accessibility violations`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await loginAs(page, "Bruno");
      await page
        .getByRole("link", { name: new RegExp(path) })
        .first()
        .click();
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
      await page.waitForLoadState("networkidle").catch(() => undefined);
      await audit(page);
    });
  }
}

test("invoice page has no serious accessibility violations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loginAs(page, "Bruno");
  await page.getByRole("link", { name: /Notas/ }).first().click();
  await page.getByRole("button", { name: "Bloqueadas" }).click();
  await page.locator("tbody tr[data-index]").first().click();
  await expect(page.getByRole("heading", { name: "Decisão" })).toBeVisible();
  await audit(page);
});
