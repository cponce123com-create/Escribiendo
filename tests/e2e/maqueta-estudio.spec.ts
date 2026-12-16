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
      content: {
        type: "doc",
        content: [
          paragraph,
          { type: "horizontalRule" },
          ...Array.from({ length: 159 }, () => paragraph),
        ],
      },
      wordCount: 19200,
    },
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(layout);
  await page.getByText("Comparar plantillas", { exact: true }).click();
  await page.getByRole("button", { name: "Ensayo", exact: true }).click();
  await page.getByLabel("Tamaño de página").selectOption("INCH_5X8");
  await page.getByLabel("Títulos de capítulo").selectOption("modern");
  await expect(page.locator(".edition-sample")).toContainText("El río bajaba");
  await page.getByLabel("Adorno de capítulo").selectOption("leaves");
  await page.getByLabel("Separador de escenas").selectOption("— · —");
  await expect(page.getByText(/Borrador guardado/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.reload();
  await expect(page.getByLabel("Tamaño de página")).toHaveValue("INCH_5X8");
  await expect(page.getByLabel("Títulos de capítulo")).toHaveValue("modern");
  await expect(page.getByLabel("Separador de escenas")).toHaveValue("— · —");
  await expect(page.getByLabel("Estilo editorial").locator("option:checked")).toHaveText("Ensayo");
  await page.getByRole("button", { name: "Guardar y previsualizar" }).click();
  await expect(page.getByRole("heading", { name: "Vista previa paginada" })).toBeVisible({
    timeout: 20000,
  });
  const sheets = page.getByRole("region", { name: "páginas", exact: true }).locator("figure");
  await expect(sheets).toHaveCount(11);
  await expect(page.locator('[data-ornament="leaves"]')).toHaveCount(1);
  await expect(page.getByText("— · —", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Modo lectura" }).click();
  await page.getByRole("button", { name: "Miniaturas" }).click();
  await expect(
    page.getByRole("navigation", { name: "Miniaturas del grupo" }).getByRole("link"),
  ).toHaveCount(11);
  await page.getByRole("button", { name: "Ampliar zoom" }).click();
  await page.getByRole("button", { name: "Ajustar al ancho" }).click();
  await page.getByRole("button", { name: "Miniaturas" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Modo lectura" })).toBeVisible();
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
  await expect(page.getByLabel("Separador de escenas")).toHaveValue("— · —");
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
  await expect(page.getByLabel("Separador de escenas")).toHaveValue("— · —");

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

test("plantilla favorita, perfil editorial y páginas finales por libro", async ({ page }) => {
  test.setTimeout(75000);
  const title = "Prueba " + randomUUID();
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const url = page.url();
  await page.goto(url + "/partes?tipo=legal");
  await page.getByLabel("Editorial", { exact: true }).fill("El Sauce");
  await page.getByLabel("Depósito Legal N°").fill("0000-00000");
  await page.getByText("Perfil editorial", { exact: true }).click();
  await page.getByRole("button", { name: "Guardar perfil" }).click();
  await expect(page.getByText("Perfil guardado en tu cuenta.")).toBeVisible();
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByText("Perfil editorial", { exact: true }).click();
  await page.getByLabel("Editorial", { exact: true }).fill("");
  await page.getByLabel("Depósito Legal N°").fill("1111-11111");
  await page.getByRole("button", { name: "Aplicar perfil" }).click();
  await expect(page.getByLabel("Editorial", { exact: true })).toHaveValue("El Sauce");
  await expect(page.getByLabel("Depósito Legal N°")).toHaveValue("1111-11111");
  await page.getByRole("button", { name: "Guardar y usar esta página" }).click();
  await expect(page.getByText("Guardado", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Sobre el autor", exact: true }).click();
  await page.getByRole("textbox", { name: "Sobre el autor" }).fill("Nació al pie de una montaña.");
  await page.getByLabel("Incluir en la exportación").uncheck();
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Guardado", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Incluir en la exportación")).not.toBeChecked();
  await expect(page.getByRole("textbox", { name: "Sobre el autor" })).toHaveValue(
    "Nació al pie de una montaña.",
  );
  await page.goto(url + "/layout");
  const style = page.getByLabel("Estilo editorial");
  await style.selectOption({ label: "Fantasía" });
  await page.getByLabel("Tamaño de página").selectOption("A5");
  await page.getByRole("button", { name: "Guardar favorita" }).click();
  await expect(page.getByText("Favorita guardada en tu cuenta.")).toBeVisible();
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await style.selectOption({ label: "Infantil" });
  await page.getByRole("button", { name: "Usar favorita" }).click();
  await expect(style.locator("option:checked")).toHaveText("Fantasía");
  await expect(page.getByLabel("Tamaño de página")).toHaveValue("A5");
  await page.getByRole("button", { name: "Restaurar estilo" }).click();
  await expect(page.getByLabel("Tamaño de página")).toHaveValue("template");
});

test("estudio visual conserva estilos por capítulo y diseños personales", async ({ page }) => {
  test.setTimeout(65000);
  assertDisposableDatabase(process.env.DATABASE_URL ?? "");
  const title = "Estudio " + randomUUID();
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const bookId = new URL(page.url()).pathname.split("/")[2]!;
  await prisma.bookSection.createMany({
    data: ["Norte", "Sur"].map((name, sortOrder) => ({
      bookId,
      sortOrder,
      type: "CHAPTER" as const,
      title: name,
      wordCount: 50,
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: ("Viajamos al " + name + ". ").repeat(50) }],
          },
        ],
      },
    })),
  });
  await page.setViewportSize({ width: 1550, height: 900 });
  await page.goto("/books/" + bookId + "/layout");
  await page.getByRole("button", { name: "Sur", exact: true }).click();
  await expect(page.locator(".edition-sample")).toContainText("Viajamos al Sur");
  const local = page.getByLabel("Título de este capítulo");
  await local.selectOption("compact");
  const balance = page.getByLabel(/Justificación equilibrada/);
  // La justificación equilibrada viene activada: el cambio es quitarla.
  await balance.uncheck();
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(balance).toBeChecked();
  await page.getByRole("button", { name: "Rehacer", exact: true }).click();
  await expect(balance).not.toBeChecked();
  await balance.check();
  await page.getByRole("button", { name: "Comparar", exact: true }).click();
  await page.getByLabel("Comparar con").selectOption({ label: "Fantasía" });
  await expect(page.locator(".edition-sample .edition-sheet")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Usar Fantasía", exact: true })).toBeVisible();
  await expect(page.locator(".edition-sample .edition-sheet").last()).toContainText(
    "Viajamos al Sur",
  );
  await page.getByText(/Mis diseños \(/).click();
  const label = "Prueba " + randomUUID();
  await page.getByLabel("Nombre del diseño").fill(label);
  await page.getByRole("button", { name: "Guardar diseño", exact: true }).click();
  await expect(page.getByText("Diseño guardado en tu cuenta.")).toBeVisible();
  await page.getByRole("button", { name: "Aplicar plantilla", exact: true }).click();
  await expect(page.getByText("Plantilla aplicada al libro.")).toBeVisible();
  await page.reload();
  await expect(balance).toBeChecked();
  await expect(local).toHaveValue("");
  await page.getByRole("button", { name: "Sur", exact: true }).click();
  await expect(local).toHaveValue("compact");
  await page.getByText(/Mis diseños \(/).click();
  await balance.uncheck();
  await page.getByRole("button", { name: label, exact: true }).click();
  await expect(balance).toBeChecked();
  await expect(local).toHaveValue("compact");
  await page.getByRole("button", { name: "Eliminar " + label }).click();
  await expect(page.getByText("Diseño eliminado.")).toBeVisible();
});
