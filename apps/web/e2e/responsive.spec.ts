import { expect, test, type Page } from "@playwright/test";
import { loginAs } from "./helpers";

// Sizes picked to cross every layout change, not to match specific devices.
const SIZES = [
  [320, 568],
  [390, 844],
  [600, 960],
  [740, 360],
  [768, 1024],
  [932, 430],
  [1024, 768],
  [1180, 820],
  [1440, 900],
  [2560, 1440],
] as const;

const SCREENS = [
  ["notas", "Notas"],
  ["aprovacoes", "Aprovações"],
  ["conciliacao", "Conciliação"],
  ["auditoria", "Auditoria"],
] as const;

/** Anything wider than the screen: the page itself, or a box no ancestor clips. */
async function expectFits(page: Page, screen: string) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const width = document.documentElement.clientWidth;
          const clipped = (element: Element) => {
            for (let node = element.parentElement; node; node = node.parentElement)
              if (node !== document.body && getComputedStyle(node).overflowX !== "visible")
                return true;
            return false;
          };
          const wide = [...document.querySelectorAll("body *")].filter((element) => {
            const box = element.getBoundingClientRect();
            return (
              box.width > 1 &&
              box.height > 1 &&
              (box.right > width + 1 || box.left < -1) &&
              !element.closest("svg, .sr-only") &&
              !clipped(element)
            );
          });
          const names = wide
            .slice(0, 3)
            .map((element) => `${element.tagName}.${element.className}`);
          const page = document.documentElement.scrollWidth;
          return page > width ? [`page is ${page}px in ${width}px`, ...names] : names;
        }),
      { message: `${screen} fits the screen` },
    )
    .toEqual([]);
}

/** A fixed column or tile that is too narrow spills over its neighbour instead of growing. */
async function expectNoSpill(page: Page) {
  const boxes = page.locator(
    "tbody tr[data-index] td, section[aria-labelledby=inbox-summary-title] li > *",
  );
  const spilled = await boxes.evaluateAll((elements) =>
    elements.flatMap((box) => {
      const padding = Number(getComputedStyle(box).paddingRight.replace("px", ""));
      const limit = box.getBoundingClientRect().right - padding + 1;
      const texts = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      const found: string[] = [];
      while (texts.nextNode()) {
        const node = texts.currentNode;
        const range = document.createRange();
        range.selectNodeContents(node);
        const skip = node.parentElement?.closest(".sr-only");
        const text = range.getBoundingClientRect();
        if (!skip && text.width > 0 && text.right > limit) found.push(node.nodeValue ?? "");
      }
      return found;
    }),
  );
  expect(spilled).toEqual([]);
}

async function open(page: Page, path: string) {
  await page.locator(`a[href="/${path}"]:visible`).first().click();
}

async function visitEveryScreen(page: Page) {
  await page.goto("/login");
  await expectFits(page, "login");
  await loginAs(page, "Carla");
  await expect(page.getByText("Últimos 7 dias", { exact: true })).toBeVisible();
  await expectFits(page, "overview");
  for (const [path, heading] of SCREENS) {
    await open(page, path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    if (path === "notas") {
      const row = page.locator("tbody tr[data-index]").first();
      await expect(row).toBeVisible();
      await expectFits(page, path);
      await expectNoSpill(page);
      await row.click();
      await expect(page.getByRole("heading", { name: "Decisão" })).toBeVisible();
      await expectFits(page, "invoice");
    }
    await expectFits(page, path);
  }
  await page.getByRole("button", { name: "Acessibilidade e aparência" }).click();
  const panel = page.getByRole("dialog", { name: "Acessibilidade e aparência" });
  await panel.getByRole("button", { name: "Restaurar padrão" }).scrollIntoViewIfNeeded();
  await expect(panel.getByRole("button", { name: "Restaurar padrão" })).toBeInViewport();
  await expectFits(page, "preferences");
}

for (const [width, height] of SIZES) {
  test(`every screen fits ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await visitEveryScreen(page);
  });
}

for (const [width, height] of [
  [320, 568],
  [820, 1180],
] as const) {
  test(`every screen fits ${width}x${height} with the largest text`, async ({ page }) => {
    await page.addInitScript(() =>
      localStorage.setItem("ap-prefs", JSON.stringify({ textSize: "larger" })),
    );
    await page.setViewportSize({ width, height });
    await visitEveryScreen(page);
    await expect(page.locator("html")).toHaveAttribute("data-text", "larger");
  });
}

for (const [width, height] of [
  [320, 640],
  [820, 1180],
] as const) {
  test(`an uploaded NF-e and every kind of invoice fit ${width}x${height}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height });
    await loginAs(page, "Carla");
    await open(page, "notas");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Baixar XML de exemplo" }).click();
    const file = await download;
    const path = testInfo.outputPath(file.suggestedFilename());
    await file.saveAs(path);
    await page.locator('input[type="file"]').first().setInputFiles(path);
    const follow = page.getByRole("link", { name: "Acompanhar" });
    await expect(follow).toBeVisible();
    await expectFits(page, "upload row");
    await follow.click();
    await expect(page.getByRole("heading", { name: "Pagamento" })).toBeVisible({ timeout: 30_000 });
    await expectFits(page, "uploaded invoice");

    for (const status of ["Em revisão", "Bloqueadas", "Pagamento falhou", "Pagas", "Conciliadas"]) {
      await open(page, "notas");
      await page.getByRole("button", { name: status, exact: true }).click();
      await page.locator("tbody tr[data-index]").first().click();
      await expect(page.getByRole("region", { name: "Campos extraídos" })).toContainText("%");
      await expectFits(page, status);
    }

    await open(page, "aprovacoes");
    await page.getByRole("button", { name: "Rejeitar" }).first().click();
    await expect(page.getByLabel("Motivo da rejeição")).toBeVisible();
    await expectFits(page, "rejection form");
    await page.locator('main a[href*="/notas/"]').first().click();
    const decision = page.getByRole("region", { name: "Decisão" });
    await decision.getByRole("button", { name: "Aprovar", exact: true }).click();
    await expect(page.getByRole("button", { name: /Aprovar R\$/ })).toBeVisible();
    await expectFits(page, "approval form");
  });
}

test("the loading placeholder fits a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await loginAs(page, "Carla");
  await expect(page.getByText("Últimos 7 dias", { exact: true })).toBeVisible();
  await page.route("**/assets/inbox-page-*.js", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await open(page, "notas");
  if (await page.locator(".skeleton").first().isVisible()) await expectFits(page, "placeholder");
  await expect(page.getByRole("heading", { level: 1, name: "Notas" })).toBeVisible();
});

test("the invoice list keeps every fact when columns fold, and survives a rotation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginAs(page, "Bruno");
  await open(page, "notas");
  const table = page.getByRole("table");
  await expect(table.getByRole("columnheader")).toHaveCount(7);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(table.getByRole("columnheader")).toHaveCount(2);
  const row = page.locator("tbody tr[data-index]").first();
  await row.scrollIntoViewIfNeeded();
  await expect(row).toContainText(/NF .+vence/);
  await expect(row.locator(".status-pill:visible")).toHaveCount(1);

  await page.setViewportSize({ width: 844, height: 390 });
  await page.mouse.wheel(0, 2000);
  await expect(
    page.locator("tbody tr[data-index]").filter({ visible: true }).first(),
  ).toBeVisible();
  await expectFits(page, "rotated list");
});

test("signing out leaves no error behind", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().includes("401")) errors.push(message.text());
  });
  await loginAs(page, "Ana");
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/login/);
  await loginAs(page, "Carla");
  await open(page, "aprovacoes");
  await page.getByRole("button", { name: "Aprovar", exact: true }).first().click();
  await expect(page.getByRole("status").filter({ hasText: "Aprovada" })).toBeVisible();
  expect(errors).toEqual([]);
});
