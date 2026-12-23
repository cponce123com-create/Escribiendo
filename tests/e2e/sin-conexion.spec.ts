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
  const editor = page.locator(
    '.manuscript-editor[aria-busy="false"] .ProseMirror[contenteditable="true"]',
  );
  await expect(editor).toBeEditable();
  return editor;
}
test("la copia local exige la clave, persiste y se recupera en el editor", async ({
  page,
  context,
}) => {
  const edit = await book(page);
  await edit.fill("El camino a la laguna.");
  await page.getByRole("button", { name: "Guardar manuscrito" }).click();
  await expect(page.locator(".manuscript-editor")).toHaveAttribute("data-dirty", "false");
  await page.locator(".desk-menu summary").first().click();
  await page.getByText("Sin conexión", { exact: true }).click();
  const key = randomUUID();
  await page.getByPlaceholder("Mínimo 10 caracteres").fill(key);
  await page.getByRole("button", { name: "Preparar sección" }).click();
  await expect(page.getByText(/Copia lista/)).toBeVisible({ timeout: 20000 });
  const tab = await context.newPage();
  const open = async (value: string) => {
    await tab.getByPlaceholder("Clave local").fill(value);
    await tab.getByRole("button", { name: "Abrir copia" }).click();
  };
  try {
    await context.setOffline(true);
    await tab.goto("/sin-conexion");
    await open("incorrecta");
    await expect(tab.getByText(/Clave incorrecta/)).toBeVisible();
    await open(key);
    const text = tab.locator('.ProseMirror[contenteditable="true"]');
    await expect(text).toHaveText("El camino a la laguna.");
    await text.fill("El camino a la laguna. La tarde caía.");
    await expect(tab.getByText("Guardado en este equipo", { exact: true })).toBeVisible();
    await tab.reload();
    await open(key);
    await expect(text).toContainText("La tarde caía.");
  } finally {
    await context.setOffline(false);
  }
  tab.once("dialog", (d) => d.accept());
  await tab.getByRole("button", { name: "Llevar al editor" }).click();
  await expect(tab.locator(".studio-editor-body .ProseMirror")).toContainText("La tarde caía.");
  await tab.close();
});
