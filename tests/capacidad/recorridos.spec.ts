import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

async function cabeEnPantalla(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
}

for (const width of [320, 390, 768, 1366]) {
  test.describe(`pantalla de ${width} px`, () => {
    test.use({ viewport: { width, height: 900 }, hasTouch: width < 768 });
    for (const theme of ["light", "dark"]) {
      test(`crear, retomar, reordenar y exportar en tema ${theme}`, async ({ page }, info) => {
        test.setTimeout(90000);
        await page.addInitScript(
          (value) => localStorage.setItem("escribiendo-theme", value),
          theme,
        );
        const title = `Recorrido ${randomUUID()}`;
        await page.goto("/books/new");
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await cabeEnPantalla(page);
        await page.getByLabel("Título", { exact: true }).fill(title);
        await page.getByLabel("Autoría").fill("Autora de prueba");
        await page.getByRole("button", { name: "Crear libro" }).click();
        await expect(page.getByRole("heading", { name: title })).toBeVisible();
        const bookUrl = page.url();
        for (const name of ["Inicio", "Continuación"]) {
          await page.goto(bookUrl);
          await page.getByLabel("Título de la sección").fill(name);
          await page.getByLabel("Tipo").selectOption("CHAPTER");
          await page.getByRole("button", { name: "Añadir sección" }).click();
          await expect(
            page.locator(
              '.manuscript-editor[aria-busy="false"] .ProseMirror[contenteditable="true"]',
            ),
          ).toBeVisible();
        }
        await page
          .locator('.manuscript-editor[aria-busy="false"] .ProseMirror[contenteditable="true"]')
          .fill("Texto para retomar.");
        await page.getByRole("button", { name: "Guardar manuscrito" }).click();
        await expect(page.locator(".manuscript-editor")).toHaveAttribute("data-dirty", "false");
        await page.reload();
        await expect(
          page.locator(
            '.manuscript-editor[aria-busy="false"] .ProseMirror[contenteditable="true"]',
          ),
        ).toHaveText("Texto para retomar.");
        await cabeEnPantalla(page);
        await page.screenshot({ path: info.outputPath("editor.png") });
        if (width < 768) {
          await page
            .getByRole("navigation", { name: "Paneles del editor" })
            .getByRole("button", { name: "Capítulos", exact: true })
            .tap();
        }
        const nav = page.getByRole("complementary", { name: "Navegación del manuscrito" });
        // En tableta el índice arranca plegado: se despliega para reordenar.
        if (width === 768) await nav.getByTitle("Mostrar capítulos").click();
        await nav.getByLabel("Opciones de Continuación").click();
        await nav.getByRole("button", { name: "Subir Continuación" }).click();
        await expect(nav.locator('a[href*="/sections/"]').first()).toContainText("Continuación");
        await page.goto(bookUrl);
        await page
          .getByRole("navigation", { name: "Etapas del libro" })
          .getByRole("link", { name: "Exportación" })
          .click();
        await cabeEnPantalla(page);
        await page.getByLabel("Formato de salida").selectOption({ label: "Texto plano" });
        const card = page
          .getByRole("listitem")
          .filter({ has: page.getByRole("heading", { name: "Texto plano", exact: true }) });
        const generate = card.getByRole("button", { name: "Generar" });
        await generate.focus();
        await generate.press("Enter");
        await expect(page.getByText("Archivo generado.")).toBeVisible();
        const download = page.waitForEvent("download");
        await page.getByRole("link", { name: "Descargar", exact: true }).click();
        expect((await download).suggestedFilename()).toMatch(/\.txt$/);
      });
    }
  });
}
