import { expect, test } from "@playwright/test";
import { auditar, resume } from "./support/axe";

/**
 * Accesibilidad de las páginas que existen sin un libro.
 *
 * El editor y la vista previa se auditan en `manuscrito.spec.ts`, que ya crea
 * un libro: aquí no se crea ninguno para no depender del orden de las
 * pruebas.
 */

test.describe("Accesibilidad del acceso público", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("audita el formulario de acceso sin una sesión previa", async ({ page }) => {
    await page.goto("/login", { waitUntil: "networkidle" });
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
    const resultado = await auditar(page);
    expect(resume(resultado.graves, "/login")).toEqual([]);
  });
});

test.describe("Accesibilidad", () => {
  test("no hay infracciones graves en las páginas principales", async ({ page }) => {
    const rutas = ["/dashboard", "/books", "/books/new", "/notes", "/stats", "/team", "/account"];

    const graves: string[] = [];
    const avisos: string[] = [];

    for (const ruta of rutas) {
      // La página tiene que estar quieta: si navega mientras axe corre, el
      // contexto de ejecución desaparece.
      await page.goto(ruta, { waitUntil: "networkidle" });
      await expect(page).toHaveURL(ruta);
      const resultado = await auditar(page);

      graves.push(...resume(resultado.graves, ruta));
      avisos.push(...resume(resultado.avisos, ruta));
    }

    if (avisos.length > 0) {
      test.info().annotations.push({
        type: "note",
        description: `Avisos de accesibilidad: ${avisos.join(" | ")}`,
      });

      process.stdout.write(`[accesibilidad] avisos: ${avisos.join(" | ")}\n`);
    }

    expect(graves).toEqual([]);
  });
});
