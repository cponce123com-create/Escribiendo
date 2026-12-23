import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
async function book(page: Page) {
  const title = "Ensayo de lectura " + randomUUID().slice(0, 8);
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  const url = page.url();
  await page.getByLabel("Título de la sección").fill("La partida");
  await page.getByLabel("Tipo").selectOption("CHAPTER");
  await page.getByRole("button", { name: "Añadir sección" }).click();
  await expect(page.locator(".ProseMirror")).toBeEditable();
  // El editor se bloquea un instante mientras comprueba si hay un borrador que recuperar.
  await expect(async () => {
    await page
      .locator(".ProseMirror")
      .fill("Andrés Salazar llegó. Andrés Salazar miró el cielo.", { timeout: 1_000 });
  }).toPass();
  await page.getByRole("button", { name: "Guardar manuscrito" }).click();
  await expect(page.locator(".manuscript-editor")).toHaveAttribute("data-dirty", "false");
  return url;
}
const opts = (p: Page) => p.getByLabel("Tamaño de página");
test("muestra el libro y prioriza los ajustes en pantallas estrechas", async ({ page }) => {
  test.setTimeout(120000);
  const url = await book(page);
  const heights: [number, number][] = [
    [1366, 768],
    [1024, 768],
    [390, 844],
    [320, 640],
  ];
  for (const [width, height] of heights) {
    await page.setViewportSize({ width, height });
    await page.goto(url + "/layout");
    await opts(page).selectOption("POCKET");
    await page.getByLabel("Estilo editorial").selectOption({ label: "Novela (versión moderna)" });
    await page.evaluate(async () => {
      window.scrollTo(0, 0);
      await document.fonts.ready;
    });
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(0)))),
    );
    const loc = await page.evaluate(() =>
      ['[name="templateId"]', ".edition-sample", '[name="next"][value="preview"]'].map((sel) =>
        Math.round(document.querySelector(sel)!.getBoundingClientRect().top),
      ),
    );
    await page.getByRole("button", { name: "Guardar y previsualizar" }).click();
    await expect(page.locator("figure").first()).toBeVisible();
    await page.reload();
    await expect(page.locator("figure").first()).toBeVisible();
    await page.evaluate(async () => {
      window.scrollTo(0, 0);
      await document.fonts.ready;
    });
    const h = await page
      .locator("figure")
      .first()
      .evaluate((e) => [
        Math.round(e.getBoundingClientRect().top),
        Math.round(e.getBoundingClientRect().height),
        Math.round(
          ((innerHeight - e.getBoundingClientRect().top) / e.getBoundingClientRect().height) * 100,
        ),
      ]);
    expect(h[0]).toBeLessThan(height);
    if (width >= 1024) expect(h[2]).toBeGreaterThanOrEqual(50);
    else {
      expect(loc[0]).toBeLessThan(loc[1]!);
      expect(loc[0]).toBeLessThan(height);
      expect(h[2]).toBeGreaterThanOrEqual(15);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    console.log("FOLD", width, height, loc, h);
  }
});
