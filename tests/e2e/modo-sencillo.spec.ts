import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { prisma } from "../../packages/database/src/client";

async function createBook(page: Page) {
  const title = `Sencillo ${randomUUID().slice(0, 8)}`;
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  await page.waitForURL(/\/books\/[0-9a-f-]{36}/u);
  const bookId = /books\/([0-9a-f-]{36})/u.exec(page.url())![1]!;
  const section = await prisma.bookSection.create({
    data: {
      bookId,
      type: "CHAPTER",
      title: "La señal del río",
      sortOrder: 10,
      wordCount: 6,
      content: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Caía la tarde." }] }],
      },
    },
  });
  await prisma.bookSection.create({
    data: { bookId, type: "CHAPTER", title: "Pendiente", sortOrder: 11, content: {} },
  });
  return { bookId, sectionId: section.id };
}

test("por defecto solo se ve lo esencial y el modo avanzado devuelve el resto", async ({
  page,
}) => {
  const { bookId } = await createBook(page);
  const tools = page.getByRole("navigation", { name: "Herramientas de historia" }).first();

  await page.goto(`/books/${bookId}/laboratorio`);
  await expect(page.getByRole("heading", { name: "Revisar mi libro" })).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Pasos de la revisión" }).getByRole("heading"),
  ).toHaveText(["Ortografía", "Repeticiones", "Inconsistencias"]);
  await expect(tools.getByRole("link")).toHaveText(["Planificación", "Personajes"]);

  await page.getByRole("link", { name: "Buscar repeticiones" }).click();
  await expect(page.locator("#repeticiones")).toBeVisible();
  await expect(page.locator("#legibilidad")).toHaveCount(0);

  await page.goto("/account");
  await page.getByRole("button", { name: "Activar modo avanzado" }).click();
  await expect(page.getByRole("heading", { name: "Modo avanzado: activado" })).toBeVisible();
  await expect(tools.getByRole("link")).toHaveCount(4);
  await page.goto(`/books/${bookId}/laboratorio`);
  await expect(page.getByRole("heading", { name: "Laboratorio Editorial" })).toBeVisible();

  await page.goto("/account");
  await page.getByRole("button", { name: "Desactivar modo avanzado" }).click();
  await expect(tools.getByRole("link")).toHaveCount(2);
});

test("el navegador corrige la ortografía del manuscrito", async ({ page }) => {
  const { bookId, sectionId } = await createBook(page);
  await page.goto(`/books/${bookId}/sections/${sectionId}`);
  const editor = page.locator('.ProseMirror[contenteditable="true"]');
  await expect(editor).toBeVisible();
  expect(await editor.evaluate((element) => (element as HTMLElement).spellcheck)).toBe(true);
  expect(
    await editor.evaluate((element) => element.closest("[lang]")?.getAttribute("lang")),
  ).toMatch(/^es/u);
});

test("la revisión final señala el capítulo vacío y la copia trae el libro entero", async ({
  page,
}) => {
  const { bookId } = await createBook(page);
  await page.goto(`/books/${bookId}/export`);
  const review = page.getByRole("region", { name: "Revisión final" });
  await expect(review.getByText("Una sección está vacía")).toBeVisible();
  await expect(review.getByRole("link", { name: "Pendiente" })).toBeVisible();
  await expect(review.getByText("Falta elegir la maqueta")).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Descargar copia completa" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^copia-sencillo-.*\.zip$/u);

  const zip = readFileSync(await download.path());
  const files = new Map<string, string>();
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50;) {
    const size = zip.readUInt32LE(at + 18);
    const nameEnd = at + 30 + zip.readUInt16LE(at + 26);
    const data = zip.subarray(nameEnd, nameEnd + size);
    files.set(
      zip.toString("utf8", at + 30, nameEnd),
      (zip.readUInt16LE(at + 8) === 8 ? inflateRawSync(data) : data).toString("utf8"),
    );
    at = nameEnd + size;
  }
  expect(files.get("manuscrito.md")).toContain("Caía la tarde.");
  const chapter = [...files].find(([name]) => name.endsWith("-la-senal-del-rio.json"));
  expect(JSON.parse(chapter![1])).toMatchObject({ type: "doc" });
  expect(files.has("datos/libro.json")).toBe(true);
});

test("la copia de un libro exige sesión", async ({ page, browser, baseURL }) => {
  const { bookId } = await createBook(page);
  const anonymous = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const response = await anonymous.request.get(`${baseURL}/api/books/${bookId}/backup`, {
      maxRedirects: 0,
    });
    expect(response.headers()["content-type"] ?? "").not.toContain("zip");
    expect(response.status()).not.toBe(200);
  } finally {
    await anonymous.close();
  }
});
