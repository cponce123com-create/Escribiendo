import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("del título a la primera frase sin formularios intermedios", async ({ page }) => {
  const title = "Directo " + randomUUID();
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear y empezar a escribir" }).click();

  const editor = page.locator(".ProseMirror");
  await expect(page).toHaveURL(/\/sections\//u);
  await expect(page.getByRole("heading", { name: "Capítulo 1" })).toBeVisible();
  await expect(editor).toHaveAttribute("contenteditable", "true");

  await editor.click();
  await page.keyboard.type("- Hola --dijo ella--. Y entonces...");
  await expect(editor).toHaveText("—Hola —dijo ella—. Y entonces…");
  await expect(editor.locator("ul")).toHaveCount(0);

  // Deshacer devuelve lo tecleado a quien no quería el signo.
  await page.keyboard.press("Backspace");
  await expect(editor).toHaveText("—Hola —dijo ella—. Y entonces...");
  await page.getByRole("button", { name: "Guardar manuscrito" }).click();
  await expect(page.getByText("Guardado en el servidor.")).toBeVisible();

  await page
    .getByRole("navigation", { name: "Pasar de sección" })
    .getByRole("button", { name: "Nuevo capítulo" })
    .click();
  await expect(page.getByRole("heading", { name: "Capítulo 2" })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Pasar de sección" })
    .getByRole("link", { name: "← Capítulo 1" })
    .click();
  await expect(editor).toContainText("—Hola");

  // «Continuar escribiendo» vuelve al último capítulo guardado.
  const bookUrl = page.url().split("/sections/")[0]!;
  const firstChapter = page.url();
  await page.goto(bookUrl);
  await expect(page.getByRole("link", { name: "Continuar escribiendo" })).toHaveAttribute(
    "href",
    new URL(firstChapter).pathname,
  );
});
