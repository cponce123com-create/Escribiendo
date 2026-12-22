import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
async function book(page: Page) {
  const title = "Ensayo de lectura " + randomUUID().slice(0, 8);
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await page.getByLabel("Título de la sección").fill("La partida");
  await page.getByLabel("Tipo").selectOption("CHAPTER");
  await page.getByRole("button", { name: "Añadir sección" }).click();
  await expect(page.locator(".ProseMirror")).toBeEditable();
}
test("revisión y guardado de capítulo largo", async ({ page }) => {
  test.setTimeout(130000);
  // Chromium ya carga la sesión guardada por el proyecto de preparación.
  await book(page);
  const ed = page.locator(".ProseMirror").first();
  await expect(ed).toBeEditable();
  await ed.fill(
    "Esa noche volvió a buscar la carta.\nEsa noche volvió a buscar la carta.\n" +
      "El camino cruzaba la laguna detrás de la casa. ".repeat(1500),
  );
  await ed.press("Control+End");
  await page.keyboard.type("Fin.");
  await page.getByRole("button", { name: "Guardar manuscrito" }).click();
  await page.getByRole("button", { name: "Corrector local", exact: true }).click();
  await page.getByRole("button", { name: "Revisar continuidad" }).click();
  await expect(page.getByText(/Referencias temporales en orden/)).toBeVisible({ timeout: 35000 });
  await expect(page.getByText(/Párrafos repetidos ·/)).toBeVisible();
  await page.getByLabel("Palabra del diccionario").fill("Alheliara");
  await page.getByRole("button", { name: "Añadir al diccionario" }).click();
  await page.getByText(/Diccionario de este libro/).click();
  await expect(page.getByLabel("Quitar Alheliara")).toBeVisible();
  await page.reload();
  await expect(ed).toContainText("Fin.");
});
