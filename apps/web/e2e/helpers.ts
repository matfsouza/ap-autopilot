import { expect, type Page } from "@playwright/test";

export async function loginAs(page: Page, name: "Ana" | "Bruno" | "Carla") {
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
}

export async function logout(page: Page) {
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/login/);
}
