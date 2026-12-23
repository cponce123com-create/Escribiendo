import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { prisma } from "../../packages/database/src/client";

/** Libro con dos capítulos escritos y, en el segundo, imágenes que no se pueden componer. */
async function createBook(page: Page): Promise<string> {
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(`Imágenes ${randomUUID().slice(0, 8)}`);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  await page.waitForURL(/\/books\/[0-9a-f-]{36}/u);
  const bookId = /books\/([0-9a-f-]{36})/u.exec(page.url())![1]!;
  const paragraph = {
    type: "paragraph",
    content: [{ type: "text", text: "Caía la tarde sobre el valle." }],
  };

  await prisma.bookSection.createMany({
    data: [
      {
        bookId,
        type: "CHAPTER",
        title: "La partida",
        sortOrder: 10,
        wordCount: 6,
        content: { type: "doc", content: [paragraph] },
      },
      {
        bookId,
        type: "CHAPTER",
        title: "El regreso",
        sortOrder: 11,
        wordCount: 6,
        content: {
          type: "doc",
          content: [
            { type: "image", attrs: { src: "data:image/png;base64,iVBORw0KGgo=", alt: "Mapa" } },
            paragraph,
          ],
        },
      },
    ],
  });
  return bookId;
}

test("la exportación señala qué imagen falta y el editor ofrece subirla", async ({ page }) => {
  const bookId = await createBook(page);

  await page.goto(`/books/${bookId}/export`);
  await expect(page.getByText("Una imagen no saldrá en el libro")).toBeVisible();
  await page.locator("main details").getByRole("link", { name: "El regreso" }).click();
  await expect(page.getByRole("button", { name: "Subirlas a la biblioteca" })).toBeVisible();
});

test("la exportación avisa de los cambios que solo están en este equipo", async ({ page }) => {
  const bookId = await createBook(page);
  const section = await prisma.bookSection.findFirstOrThrow({
    where: { bookId, title: "La partida" },
  });

  await page.goto(`/books/${bookId}/sections/${section.id}`);
  const editor = page.locator(
    '.manuscript-editor[aria-busy="false"] .ProseMirror[contenteditable="true"]',
  );
  await expect(editor).toBeVisible();
  // Otro equipo guardó antes: el servidor rechaza este texto, que queda solo
  // en el navegador, también si el editor intenta enviarlo al salir.
  await prisma.bookSection.update({
    where: { id: section.id },
    data: { version: { increment: 5 } },
  });
  await editor.click();
  await page.keyboard.type("Texto que no llegó al servidor. ");
  await expect(editor).toContainText("Texto que no llegó al servidor.");
  await page.waitForTimeout(1_500);
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`/books/${bookId}/export`);

  await expect(
    page.getByText("Un capítulo tiene cambios sin guardar en el servidor"),
  ).toBeVisible();
});

test("el plan se crea desde el manuscrito y el avance se marca en grupo", async ({ page }) => {
  const bookId = await createBook(page);

  await page.goto(`/planning?book=${bookId}`);
  await page.getByRole("button", { name: "Crear el plan desde mi manuscrito" }).click();
  await expect(page.getByText("2 secciones vinculadas al plan.")).toBeVisible();
  await page.getByRole("button", { name: "Avance", exact: true }).click();
  await page.getByLabel("Marcar todos los capítulos visibles").check();
  await page.getByRole("button", { name: "Aplicar", exact: true }).click();
  await expect(page.getByText("2 / 2 capítulos terminados")).toBeVisible();

  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("una ilustración que se queda sola va centrada y sin folio", async ({ page }) => {
  const bookId = await createBook(page);
  await prisma.bookSection.update({
    where: {
      id: (await prisma.bookSection.findFirstOrThrow({ where: { bookId, title: "El regreso" } }))
        .id,
    },
    data: {
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Fin del camino." }] },
          {
            type: "image",
            attrs: { alt: "Cierre", widthPx: 1600, heightPx: 900, placement: "page" },
          },
        ],
      },
    },
  });
  await page.goto(`/books/${bookId}/layout`);
  await page.getByRole("button", { name: "Aplicar plantilla" }).click();
  await expect(page.getByText("Plantilla aplicada al libro.")).toBeVisible();
  await page.goto(`/books/${bookId}/preview`);

  const sheet = page.locator('figure[id^="hoja-"]').filter({
    has: page.locator('[data-block-kind="image"]'),
  });
  await expect(sheet).toHaveCount(1);
  await expect(sheet.locator("[data-block-kind]")).toHaveCount(1);
});
