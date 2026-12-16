import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("compara márgenes, invalida el cálculo y recupera la composición al volver", async ({
  page,
}) => {
  const title = "El estuario " + randomUUID().slice(0, 8);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await button("Crear libro").click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  const url = page.url() + "/layout";
  await page.goto(url);
  await page.getByLabel("Estilo editorial").selectOption({ label: "Novela (versión moderna)" });
  await button("Compacta").click();
  await button("Estimar páginas").click();
  const count = page.getByText(/≈ [0-9]+ páginas/);
  await expect(count).toBeVisible({ timeout: 20000 });
  await button("Equilibrada").click();
  await expect(count).toHaveCount(0);
  await page.getByLabel("Tamaño de página").selectOption("A5");
  await expect(button("Equilibrada")).toHaveAttribute("aria-pressed", "true");
  await button("Guardar y exportar").click();
  await expect(page).toHaveURL(/\/export$/);
  await page.goto(url);
  await expect(button("Equilibrada")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Tamaño de página")).toHaveValue("A5");
  await page.setViewportSize({ width: 360, height: 780 });
  await expect(button("Amplia")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(361);
});
