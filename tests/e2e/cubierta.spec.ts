import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { prisma } from "../../packages/database/src/client";
import { assertDisposableDatabase } from "../../scripts/lib/e2e-database";
import { auditar } from "./support/axe";

/**
 * Cubierta de imprenta: los datos se guardan, la lista dice qué falta y el PDF
 * sale con las medidas que enseña la pantalla.
 */
async function seed(page: Page): Promise<string> {
  assertDisposableDatabase(process.env.DATABASE_URL ?? "");
  const title = `Cubierta ${randomUUID().slice(0, 8)}`;
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const bookId = new URL(page.url()).pathname.split("/")[2]!;
  const text = "El río bajaba crecido y nadie quiso cruzarlo aquella tarde. ".repeat(9);
  const content = {
    type: "doc",
    content: Array.from({ length: 24 }, () => ({
      type: "paragraph",
      content: [{ type: "text", text }],
    })),
  };
  for (let chapter = 0; chapter < 24; chapter += 1)
    await prisma.bookSection.create({
      data: {
        bookId,
        type: "CHAPTER",
        title: `Capítulo ${chapter + 1}`,
        content,
        wordCount: 2160,
        sortOrder: chapter,
      },
    });
  await page.goto(`/books/${bookId}/layout`);
  await page.getByLabel("Estilo editorial").selectOption({ label: "Manual" });
  await page.getByLabel("Tamaño de página").selectOption("INCH_5X8");
  await page.getByRole("button", { name: "Aplicar plantilla" }).click();
  await expect(page.getByText("Plantilla aplicada al libro.")).toBeVisible();
  return bookId;
}

/** Imagen con degradado, para que se note si se deforma o se recorta mal. */
async function jpeg(page: Page, width: number, height: number, color: string): Promise<string> {
  return page.evaluate(
    ([w, h, fill]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext("2d")!;
      const gradient = context.createLinearGradient(0, 0, w, h);
      gradient.addColorStop(0, fill);
      gradient.addColorStop(1, "#111111");
      context.fillStyle = gradient;
      context.fillRect(0, 0, w, h);
      context.fillStyle = "#ffffff";
      context.beginPath();
      context.arc(w / 2, h / 2, Math.min(w, h) / 4, 0, Math.PI * 2);
      context.fill();
      return canvas.toDataURL("image/jpeg", 0.8);
    },
    [width, height, color] as const,
  );
}

async function addCover(page: Page, bookId: string): Promise<void> {
  const { workspaceId } = await prisma.book.findUniqueOrThrow({
    where: { id: bookId },
    select: { workspaceId: true },
  });
  await prisma.asset.create({
    data: {
      workspaceId,
      provider: "EMBEDDED_JPEG",
      publicId: `e2e-cubierta-${randomUUID()}`,
      secureUrl: await jpeg(page, 1600, 2560, "#1f5f4a"),
      format: "jpg",
      width: 1600,
      height: 2560,
      bookLinks: { create: { bookId, kind: "COVER_FRONT" } },
    },
  });
}

test("la cubierta guarda sus datos, dice qué falta y se descarga a medida", async ({ page }) => {
  test.setTimeout(150_000);
  const bookId = await seed(page);
  const list = page.getByRole("region", { name: "Datos de la cubierta" });
  const drawing = page.getByRole("img", { name: /Muestra de la cubierta/ });
  const button = page.getByRole("button", { name: "Descargar cubierta en PDF" });
  const saved = page.getByText("Cambios guardados.");

  // Sin portada no hay archivo posible, y la pantalla lo dice.
  await page.goto(`/books/${bookId}/export`);
  await page.getByRole("link", { name: "Preparar la cubierta" }).click();
  await expect(page.getByRole("heading", { name: "Cubierta de imprenta" })).toBeVisible();
  await expect(button).toBeDisabled();
  await expect(list).toContainText("Sin la imagen de portada");
  await addCover(page, bookId);
  await page.reload();
  await expect(button).toBeEnabled();
  await expect(list).toContainText("Quedan 2 puntos por revisar");

  // Cada pendiente lleva a su campo, aunque esté plegado.
  await page.getByLabel("Sinopsis").fill("Una mujer vuelve a la selva que la vio nacer.");
  await expect(list).toContainText("Queda 1 punto por revisar");
  await list.getByRole("button", { name: "Revisar ISBN" }).click();
  const isbn = page.getByRole("textbox", { name: "ISBN", exact: true });
  await expect(isbn).toBeFocused();
  await isbn.fill("978-84-376-0494-8");
  await expect(list).toContainText("dígito de control incorrecto");
  await isbn.fill("978-84-376-0494-7");
  await expect(list).toContainText("Datos completos");
  await expect(drawing).toContainText("ISBN 978-84-376-0494-7");

  await page.getByText("Autor y solapas", { exact: true }).click();
  await page.getByLabel("Biografía del autor").fill("Ana Torres nació en Tarma.");
  await page.getByLabel("Solapas", { exact: true }).selectOption({ label: "De 80 mm" });
  const photo = (await jpeg(page, 600, 800, "#8a4b2a")).split(",")[1]!;
  await page.getByLabel("Foto del autor").setInputFiles({
    name: "foto.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(photo, "base64"),
  });
  await expect(page.getByRole("button", { name: "Quitar foto" })).toBeVisible();
  await expect(drawing.locator("image")).toHaveCount(2);
  await expect(drawing).toContainText("Ana Torres nació en Tarma.");
  await expect(saved).toBeVisible();

  // Todo sigue ahí al volver, y el ISBN es también el de la página legal.
  await page.reload();
  await expect(page.getByLabel("Sinopsis")).toHaveValue(/Una mujer vuelve/);
  await expect(drawing.locator("image")).toHaveCount(2);
  await expect(drawing).toContainText("Ana Torres nació en Tarma.");
  const edition = await prisma.bookEdition.findFirstOrThrow({ where: { bookId } });
  expect(edition.settings).toMatchObject({ legalPageFields: { isbn: "978-84-376-0494-7" } });

  expect((await auditar(page)).graves).toEqual([]);

  // Un texto que no cabe bloquea la descarga en lugar de salir cortado.
  await page.getByLabel("Sinopsis").fill("Demasiadas palabras. ".repeat(180));
  await expect(button).toBeDisabled();
  await expect(list).toContainText("no cabe");
  await page.getByLabel("Sinopsis").fill("Una mujer vuelve a la selva.");
  await expect(button).toBeEnabled();

  const [file] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const pdf = readFileSync(await file.path(), "latin1");
  const box = /\/MediaBox \[[\d.]+ [\d.]+ ([\d.]+) ([\d.]+)\]/u.exec(pdf)!;
  const size = await drawing.evaluate((element) => {
    const { width, height } = (element as SVGSVGElement).viewBox.baseVal;
    return { width, height };
  });
  const mm = (points: string) => (Number(points) * 25.4) / 72;
  expect(mm(box[1]!)).toBeCloseTo(size.width, 1);
  expect(mm(box[2]!)).toBeCloseTo(size.height, 1);

  // Las páginas contadas aquí son las del PDF de imprenta, no una estimación.
  const counted = Number(
    /Vacío usa las (\d+)/u.exec(
      (await page.locator("#cubierta-pages-ayuda").textContent()) ?? "",
    )![1],
  );

  // Quitar la foto la borra también de la base de datos.
  await page.getByText("Autor y solapas", { exact: true }).click();
  await page.getByRole("button", { name: "Quitar foto" }).click();
  await expect(drawing.locator("image")).toHaveCount(1);
  expect(
    await prisma.asset.count({ where: { publicId: { startsWith: `print-cover/${bookId}/` } } }),
  ).toBe(0);

  await page.goto(`/books/${bookId}/export`);
  await page.getByLabel("Formato de salida").selectOption({ label: "PDF de imprenta" });
  await page.getByRole("button", { name: /^Generar/ }).click();
  await expect
    .poll(
      async () =>
        (await prisma.exportJob.findFirst({ where: { bookId, status: "COMPLETED" } }))?.options,
      { timeout: 60_000 },
    )
    .toBeTruthy();
  await page.reload();
  await expect(page.getByText(`${counted} páginas ·`)).toBeVisible();
});
