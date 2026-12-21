import { readFile } from "node:fs/promises";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { loginAs, logout } from "./helpers";
import { textPdf } from "./pdf";

async function downloadSample(page: Page, testInfo: TestInfo, button: string) {
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: button }).click();
  const file = await download;
  const path = testInfo.outputPath(file.suggestedFilename());
  await file.saveAs(path);
  return { path, xml: await readFile(path, "utf8") };
}

async function upload(page: Page, files: string | Parameters<Page["setInputFiles"]>[1]) {
  await page.locator('input[type="file"]').first().setInputFiles(files);
}

const tag = (xml: string, name: string) =>
  new RegExp(`<${name}>([^<]+)</${name}>`).exec(xml)?.[1] ?? "";
const brDate = (iso: string) => iso.split("-").reverse().join("/");

test("an uploaded NF-e XML is read, checked and paid on its due date", async ({
  page,
}, testInfo) => {
  await loginAs(page, "Ana");
  await page.getByRole("link", { name: /Notas/ }).first().click();
  const sample = await downloadSample(page, testInfo, "Baixar XML de exemplo");
  const supplier = tag(sample.xml, "xNome");
  const due = tag(sample.xml, "dVenc");

  await upload(page, sample.path);
  await page.getByRole("link", { name: "Acompanhar" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(supplier);
  await expect(page.getByText("R$ 1.995,90").first()).toBeVisible();
  // The simulator moves the invoice one step every few seconds: read, checked, approved, paid.
  const timeline = page.getByRole("region", { name: "Linha do tempo" });
  await expect(timeline).toContainText(/Campos lidos do XML NFe\d{44}\.xml/, { timeout: 30_000 });
  await expect(timeline).toContainText("Aprovada automaticamente", { timeout: 30_000 });
  await expect(timeline).toContainText(`Pagamento agendado para ${brDate(due)}`, {
    timeout: 30_000,
  });
  await expect(page.getByRole("heading", { level: 1 }).locator("..")).toContainText("Paga", {
    timeout: 30_000,
  });
  await expect(page.getByRole("region", { name: "Checagens" })).toContainText(
    "Não conferida na demo",
  );
});

test("the same XML sent twice is blocked as a duplicate", async ({ page }, testInfo) => {
  await loginAs(page, "Ana");
  await page.getByRole("link", { name: /Notas/ }).first().click();
  const sample = await downloadSample(page, testInfo, "Baixar XML de exemplo");
  await upload(page, sample.path);
  await expect(page.getByRole("link", { name: "Acompanhar" })).toHaveCount(1);
  await upload(page, sample.path);
  // The newest upload is listed first, once its link appears.
  await expect(page.getByRole("link", { name: "Acompanhar" })).toHaveCount(2);
  await page.getByRole("link", { name: "Acompanhar" }).first().click();

  const decision = page.getByRole("region", { name: "Decisão" });
  await expect(decision).toContainText("mesma chave de acesso", { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1 }).locator("..")).toContainText("Bloqueada");
});

test("a new supplier above the manager's limit waits for the director", async ({
  page,
}, testInfo) => {
  await loginAs(page, "Ana");
  await page.getByRole("link", { name: /Notas/ }).first().click();
  const sample = await downloadSample(page, testInfo, "De um fornecedor novo");
  const supplier = tag(sample.xml, "xNome");
  await upload(page, sample.path);
  await page.getByRole("link", { name: "Acompanhar" }).click();
  const decision = page.getByRole("region", { name: "Decisão" });
  await expect(decision).toContainText("fornecedor novo", { timeout: 30_000 });
  const url = page.url();

  // Switching users keeps the demo's data: no reload, just another session.
  await logout(page);
  await page.getByRole("button", { name: /Bruno/ }).click();
  await page.getByRole("link", { name: /Notas/ }).first().click();
  await page.locator("tbody tr").filter({ hasText: supplier }).first().click();
  await expect(page).toHaveURL(url);
  await expect(decision).toContainText("Acima da sua alçada");
  await expect(decision.getByRole("button", { name: "Aprovar" })).toBeDisabled();

  await logout(page);
  await page.getByRole("button", { name: /Carla/ }).click();
  await page.getByRole("link", { name: /Notas/ }).first().click();
  await page.locator("tbody tr").filter({ hasText: supplier }).first().click();
  await decision.getByRole("button", { name: "Aprovar" }).click();
  await decision.getByRole("button", { name: /^Aprovar R\$/ }).click();
  await expect(page.getByText(/Aprovada por Carla Menezes/).first()).toBeVisible();
});

test("a file that is not an NF-e gets a clear message", async ({ page }) => {
  await loginAs(page, "Ana");
  await page.getByRole("link", { name: /Notas/ }).first().click();
  await upload(page, {
    name: "extrato.xml",
    mimeType: "application/xml",
    buffer: Buffer.from("<extrato><saldo>10.00</saldo></extrato>"),
  });
  await expect(page.getByText(/Não achamos o bloco NFe\/infNFe/)).toBeVisible();
});

test("a DANFE PDF with a text layer is read by its chave de acesso", async ({ page }, testInfo) => {
  await loginAs(page, "Ana");
  await page.getByRole("link", { name: /Notas/ }).first().click();
  const sample = await downloadSample(page, testInfo, "Baixar XML de exemplo");
  const chave = /Id="NFe(\d{44})"/.exec(sample.xml)?.[1] ?? "";
  const due = tag(sample.xml, "dVenc");
  await upload(page, {
    name: "danfe.pdf",
    mimeType: "application/pdf",
    buffer: textPdf([
      "DANFE - DOCUMENTO AUXILIAR DA NOTA FISCAL ELETRONICA",
      "CHAVE DE ACESSO",
      chave.replace(/(.{4})(?=.)/g, "$1 "),
      "FATURA / DUPLICATA  Num. 001  Venc. " + brDate(due) + "  Valor 1.995,90",
      "VALOR TOTAL DA NOTA 1.995,90",
    ]),
  });
  await page.getByRole("link", { name: "Acompanhar" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(tag(sample.xml, "xNome"));
  await expect(page.getByText("R$ 1.995,90").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Linha do tempo" })).toContainText(
    "lidos do texto do PDF danfe.pdf",
    { timeout: 30_000 },
  );
});
