import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { assertDisposableDatabase } from "../../scripts/lib/e2e-database";
import { prisma } from "../../packages/database/src/client";

async function createBook(page: Page) {
  const title = "El regreso " + randomUUID().slice(0, 8);
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  return page.url();
}
async function chapter(page: Page, name: string) {
  await page.getByLabel("Título de la sección").fill(name);
  await page.getByLabel("Tipo", { exact: true }).selectOption("CHAPTER");
  await page.getByRole("button", { name: "Añadir sección" }).click();
  await expect(page.locator(".ProseMirror")).toBeEditable();
}

test("recupera preliminares tras Atrás, Adelante y recarga sin resucitar descartes", async ({
  page,
}) => {
  test.setTimeout(60000);
  await createBook(page);
  await chapter(page, "El primer viaje");
  const nav = page.locator("#studio-manuscript-navigation");
  const open = (name: string) => nav.getByRole("link", { name, exact: true }).click();
  await open("Portada interior");
  const field = page.getByLabel("Sello editorial");
  await field.fill("Sello Uno");
  await page.getByRole("button", { name: "Guardar portada interior" }).click();
  await expect(page.getByText("Guardado", { exact: true })).toBeVisible();
  await open("Página legal");
  const publisher = page.getByLabel("Editorial", { exact: true });
  await expect(publisher).toBeVisible();
  const originalPublisher = await publisher.inputValue();
  expect(originalPublisher).not.toBe("Editora del Sur");
  await open("Portada interior");
  await expect(field).toHaveValue("Sello Uno");
  await field.fill("Sello Dos");
  const logo = await page.evaluate(
    () => document.createElement("canvas").toDataURL().split(",")[1]!,
  );
  await page.getByLabel("Archivo del logotipo").setInputFiles({
    name: "sello.png",
    mimeType: "image/png",
    buffer: Buffer.from(logo, "base64"),
  });
  await page.getByLabel("Tamaño del logotipo").selectOption("36");
  await page.goBack();
  await publisher.fill("Editora del Sur");
  await page.goForward();
  await expect(field).toHaveValue("Sello Dos");
  await expect(page.getByLabel("Tamaño del logotipo")).toHaveValue("36");
  await page.getByRole("button", { name: "Guardar portada interior" }).click();
  await expect(page.getByText("Guardado", { exact: true })).toBeVisible();
  await page.reload();
  await expect(field).toHaveValue("Sello Dos");
  await expect(page.locator(".title-logo")).toBeVisible();
  await expect(page.getByText(/Borrador recuperado/)).toHaveCount(0);
  await open("Página legal");
  await expect(publisher).toHaveValue("Editora del Sur");
  page.once("dialog", (dialog) => dialog.accept());
  await open("Dedicatoria");
  const dedication = page.getByLabel("Tu dedicatoria");
  await dedication.fill("Para mi familia");
  const include = page.getByLabel("Incluir en la exportación");
  await include.uncheck();
  page.once("dialog", (dialog) => dialog.accept());
  await page.reload();
  await expect(dedication).toHaveValue("Para mi familia");
  await expect(include).not.toBeChecked();
  await page.goBack();
  await expect(publisher).toHaveValue(originalPublisher);
  await open("Dedicatoria");
  await expect(dedication).toHaveValue("Para mi familia");
});

const size = (page: Page) => page.getByLabel("Tamaño de página");
async function apply(page: Page) {
  await page.getByRole("button", { name: "Aplicar plantilla" }).click();
  await expect(page.getByText("Plantilla aplicada al libro.")).toBeVisible();
  await expect(page.getByText(/Borrador guardado/)).toHaveCount(0);
}
test("maquetación combina cambios independientes y pide elegir entre dos tamaños", async ({
  page,
  browser,
}) => {
  test.setTimeout(60000);
  const layout = (await createBook(page)) + "/layout";
  await page.goto(layout);
  await size(page).selectOption("A5");
  await apply(page);
  await expect(size(page)).toHaveValue("A5");
  const other = await browser.newPage({ storageState: await page.context().storageState() });
  try {
    await other.goto(layout);
    await expect(size(other)).toHaveValue("A5");
    await size(page).selectOption("POCKET");
    await apply(page);
    await expect(size(page)).toHaveValue("POCKET");
    await other.getByLabel("Adorno de capítulo").selectOption("leaves");
    await apply(other);
    await expect(other.getByLabel("Adorno de capítulo")).toHaveValue("leaves");
    await expect(size(other)).toHaveValue("POCKET");
    await page.reload();
    await expect(size(page)).toHaveValue("POCKET");
    await expect(page.getByLabel("Adorno de capítulo")).toHaveValue("leaves");
    await other.getByLabel("Separador de escenas").selectOption("· · ·");
    await size(page).selectOption("INCH_6X9");
    await apply(page);
    await other.reload();
    await expect(size(other)).toHaveValue("INCH_6X9");
    await expect(other.getByLabel("Separador de escenas")).toHaveValue("· · ·");
    await apply(other);
    await size(page).selectOption("B5");
    await apply(page);
    await size(other).selectOption("A4");
    await other.getByRole("button", { name: "Aplicar plantilla" }).click();
    const conflict = other.getByRole("alert").filter({ hasText: "Otra sesión" });
    await expect(conflict).toContainText("A4");
    await expect(conflict).toContainText("B5");
    await page.reload();
    await expect(size(page)).toHaveValue("B5");
    await conflict.getByRole("button", { name: "Mantener mis cambios" }).click();
    await apply(other);
    await page.reload();
    await expect(size(page)).toHaveValue("A4");
  } finally {
    await other.close();
  }
});

test("el análisis al guardar mantiene el total del libro al editar y deshacer", async ({
  page,
}) => {
  test.setTimeout(60000);
  const url = await createBook(page);
  assertDisposableDatabase(process.env.DATABASE_URL ?? "");
  const bookId = new URL(url).pathname.split("/")[2]!;
  const text = "Andrés Salazar llegó. Andrés Salazar miró el cielo.";
  const more = text + " Andrés Salazar respondió.";
  const save = async (value: string, mentions: number) => {
    const editor = page.locator(".ProseMirror");
    // El editor se bloquea un instante mientras comprueba si hay un borrador que recuperar.
    await expect(async () => {
      await editor.fill(value, { timeout: 1_000 });
    }).toPass();
    const processed = page.waitForResponse((r) => r.url().includes("/api/story-analysis/process"));
    await page.getByRole("button", { name: "Guardar manuscrito", exact: true }).click();
    await expect(page.locator(".manuscript-editor")).toHaveAttribute("data-dirty", "false");
    const response = await processed;
    expect(response.status()).toBe(200);
    const task = await prisma.characterAnalysisTask.findUnique({
      where: { id: response.request().postDataJSON().taskId },
    });
    expect(task).toMatchObject({ bookId, status: "COMPLETED" });
    const suggestion = await prisma.storyCharacterSuggestion.findFirst({
      where: { bookId, suggestedName: "Andrés Salazar" },
    });
    expect(suggestion).toMatchObject({ mentions, stale: false });
  };
  await chapter(page, "El viaje");
  await save(text, 2);
  await page.goto(url);
  await chapter(page, "La vuelta");
  const second = page.url();
  await save(more, 5);
  await page.goto("/characters?book=" + bookId);
  const panel = page.getByRole("region", { name: "Sugerencias de personajes" });
  await panel.getByRole("button", { name: "Volver a analizar el libro", exact: true }).click();
  await expect(panel.getByText(/Libro releído/)).toBeVisible();
  await expect(panel).toContainText("5 menciones");
  await page.goto(second);
  await save(more + " Era lunes. Andrés Salazar gritó.", 6);
  await save(more, 5);
});
