import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("guarda el estilo, muestra las guías y amplía con la rueda", async ({ page }) => {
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
  await button("Equilibrada").click();
  await expect(page.locator("[name=control][value=editorial]")).toBeChecked();
  await page.getByText("Estricto", { exact: false }).first().click();
  await page.locator("[name=reading]").selectOption("relaxed");
  await page.locator("[name=chapterStyle]").selectOption("literary");
  await page.locator("[name=sceneMark]").selectOption("— * —");
  await page.locator("[name=balance]").check();
  await button("Comparar").click();
  await page.getByLabel("Comparar con").selectOption("margin:compact");
  await button("Guardar y previsualizar").click();
  await button("Guías").click();
  const sheet = page
    .locator("figure[id^=hoja-]")
    .filter({ has: page.locator("[data-proof-guide]") })
    .first();
  await expect(sheet.locator("[data-proof-guide]").first()).toBeVisible();
  await sheet.dispatchEvent("wheel", { ctrlKey: true, deltaY: -100, clientY: 400 });
  await expect(button("Ajustar al ancho")).toBeVisible();
  await page.goto(url);
  await expect(page.locator("[name=control][value=strict]")).toBeChecked();
  await expect(page.locator("[name=reading]")).toHaveValue("relaxed");
  await expect(page.locator("[name=chapterStyle]")).toHaveValue("literary");
  await expect(page.locator("[name=sceneMark]")).toHaveValue("— * —");
  await expect(page.locator("[name=balance]")).toBeChecked();
  await page.getByLabel("Estilo editorial").selectOption({ label: "Novela" });
  await button("Estimar páginas").click();
  await expect(page.getByText(/≈ [0-9]+ páginas/)).toBeVisible({ timeout: 20000 });
});
