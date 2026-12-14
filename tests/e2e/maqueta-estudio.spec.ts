import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { prisma } from "../../packages/database/src/client";
import { assertDisposableDatabase } from "../../scripts/lib/e2e-database";

test("conserva el borrador, aplica títulos, duplica el perfil y navega en pliegos", async ({
  page,
}) => {
  test.setTimeout(90000);
  assertDisposableDatabase(process.env.DATABASE_URL ?? "");
  const title = `Galería ${randomUUID()}`;
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const bookId = new URL(page.url()).pathname.split("/")[2]!;
  const layout = `/books/${bookId}/layout`;
  const paragraph = {
    type: "paragraph",
    content: [
      {
        type: "text",
        text: "El río bajaba por la montaña y el bosque despertaba con la luz del día. ".repeat(8),
      },
    ],
  };
  await prisma.bookSection.create({
    data: {
      bookId,
      type: "CHAPTER",
      title: "Amanecer",
      content: { type: "doc", content: Array.from({ length: 160 }, () => paragraph) },
    },
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(layout);
  await page.getByText("Comparar plantillas", { exact: true }).click();
  await page.getByRole("button", { name: "Ensayo", exact: true }).click();
  await page.getByLabel("Tamaño de página").selectOption("INCH_5X8");
  await page.getByLabel("Títulos de capítulo").selectOption("modern");
  await expect(page.getByText(/Borrador guardado/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.reload();
  await expect(page.getByLabel("Tamaño de página")).toHaveValue("INCH_5X8");
  await expect(page.getByLabel("Títulos de capítulo")).toHaveValue("modern");
  await expect(page.getByLabel("Estilo editorial").locator("option:checked")).toHaveText("Ensayo");
  await page.getByRole("button", { name: "Guardar y previsualizar" }).click();
  await expect(page.getByRole("heading", { name: "Vista previa paginada" })).toBeVisible({
    timeout: 20000,
  });
  const sheets = page.getByRole("region", { name: "páginas", exact: true }).locator("figure");
  await expect(sheets).toHaveCount(11);
  await page.getByRole("button", { name: "Doble página" }).click();
  await expect(page.getByRole("button", { name: "Doble página" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect
    .poll(() =>
      sheets.evaluateAll((items) => {
        const [one, two, three] = items.slice(0, 3).map((item) => item.getBoundingClientRect());
        return one!.left > two!.left && two!.top === three!.top && two!.right <= three!.left;
      }),
    )
    .toBe(true);
  await page
    .getByRole("link", { name: /Siguientes/ })
    .first()
    .click();
  await expect(sheets.first()).toContainText("Página 12");
  await page.goto(layout);
  await expect(page.getByLabel("Títulos de capítulo")).toHaveValue("modern");
  await expect(page.getByText(/Borrador guardado/)).toHaveCount(0);
  const size = page.getByLabel("Tamaño de página");
  await expect(size).toHaveValue("INCH_5X8");
  const before = await size.inputValue();
  await page.getByLabel(/Crear una copia/).check();
  await page.getByRole("button", { name: "Guardar y exportar" }).click();
  await expect(page.getByLabel("Formato de salida")).toHaveValue("PDF_DIGITAL");
  await page.goto(layout);
  await expect(size).not.toHaveValue(before);
  await page.getByLabel("Títulos de capítulo").selectOption("compact");
  await page.getByRole("button", { name: "Descartar cambios" }).click();
  await expect(page.getByLabel("Títulos de capítulo")).toHaveValue("modern");

  await page.setViewportSize({ width: 1366, height: 768 });
  await size.selectOption("INCH_6X9");
  await page
    .getByRole("navigation", { name: "Etapas del libro" })
    .getByRole("link", { name: /Vista previa/ })
    .click();
  await expect(page).toHaveURL(new RegExp(`/books/${bookId}/preview$`), { timeout: 20000 });
  await expect(page.getByText(/152.4 × 228.6 mm/).first()).toBeVisible({ timeout: 20000 });
  await page.goto(layout);
  await expect(size).toHaveValue("INCH_6X9");
  await expect(page.getByText(/Borrador guardado/)).toHaveCount(0);
});
