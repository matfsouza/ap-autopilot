import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { loginAs } from "./helpers";

// axe reads colours as rendered, so text caught mid fade-in (the login showcase
// rises from opacity 0) fails contrast on a slow runner. Let finite animations end.
async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (let round = 0; round < 5; round++) {
      const running = document
        .getAnimations()
        .filter(
          (animation) =>
            animation.playState === "running" &&
            animation.effect?.getComputedTiming().endTime !== Infinity,
        );
      if (running.length === 0) return;
      await Promise.all(running.map((animation) => animation.finished.catch(() => undefined)));
    }
  });
}

async function audit(page: Page) {
  await settle(page);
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
  await page.getByRole("button", { name: "Bloqueadas", exact: true }).click();
  await page.locator("tbody tr[data-index]").first().click();
  await expect(page.getByRole("heading", { name: "Decisão" })).toBeVisible();
  await audit(page);
});

for (const scheme of ["light", "dark"] as const) {
  test(`uploaded NF-e (${scheme}) has no serious accessibility violations`, async ({
    page,
  }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await loginAs(page, "Ana");
    await page.getByRole("link", { name: /Notas/ }).first().click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Baixar XML de exemplo" }).click();
    const file = await download;
    const path = testInfo.outputPath(file.suggestedFilename());
    await file.saveAs(path);
    await page.locator('input[type="file"]').first().setInputFiles(path);
    await page.getByRole("link", { name: "Acompanhar" }).click();
    await expect(page.getByRole("region", { name: "Checagens" })).toContainText(
      "Não conferida na demo",
      { timeout: 30_000 },
    );
    await audit(page);
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`failed payment (${scheme}) has no serious accessibility violations`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await loginAs(page, "Bruno");
    await page.getByRole("link", { name: /Notas/ }).first().click();
    await page.getByRole("button", { name: "Pagamento falhou", exact: true }).click();
    await page.locator("tbody tr[data-index]").first().click();
    await expect(page.getByRole("heading", { name: "Pagamento" })).toBeVisible();
    await audit(page);
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`preferences panel (${scheme}) has no serious accessibility violations`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto("/login");
    await page.getByRole("button", { name: "Acessibilidade e aparência" }).click();
    await expect(page.getByRole("dialog", { name: "Acessibilidade e aparência" })).toBeVisible();
    await audit(page);
  });

  test(`shortcuts dialog with more contrast (${scheme}) has no serious accessibility violations`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.addInitScript(() =>
      localStorage.setItem(
        "ap-prefs",
        JSON.stringify({ moreContrast: true, underlineLinks: true }),
      ),
    );
    await loginAs(page, "Bruno");
    await page.getByRole("button", { name: "Acessibilidade e aparência" }).first().click();
    await page.getByRole("button", { name: /Atalhos de teclado/ }).click();
    await expect(page.getByRole("dialog", { name: "Atalhos de teclado" })).toBeVisible();
    await audit(page);
  });
}
