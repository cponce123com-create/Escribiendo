import { expect, test } from "@playwright/test";
import { auditar, resume } from "./support/axe";

test("escritorio: vistas de biblioteca, preferencias y acceso a las herramientas", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1366, height: 768 });
  const title = "Taller de escritura " + Date.now();
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Autora de pruebas");
  await page.getByRole("button", { name: "Crear libro", exact: true }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const book = new URL(page.url()).pathname;
  await page.goto("/books");
  const group = page.getByRole("group", { name: "Vista de biblioteca" });
  const grid = group.getByRole("button", { name: "Cuadrícula" });
  await grid.click();
  await page.reload();
  await expect(grid).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  expect(resume((await auditar(page)).graves, "cuadrícula")).toEqual([]);
  await group.getByRole("button", { name: "Lista" }).click();
  await expect(grid).toHaveAttribute("aria-pressed", "false");
  await page.goto(book + "/layout");
  const apply = page.getByRole("button", { name: "Aplicar plantilla", exact: true });
  for (const width of [1024, 1280, 1366, 1920]) {
    await page.setViewportSize({ width, height: 768 });
    await expect(apply).toBeInViewport({ ratio: 1 });
    const sheet = page.locator(".edition-sample .edition-sheet");
    await expect(sheet).toBeVisible();
    await expect
      .poll(async () => {
        const rect = await sheet.boundingBox();
        return rect ? rect.height / rect.width : 0;
      })
      .toBeCloseTo(210 / 148, 2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  await page.goto("/stats");
  const size = page.getByLabel(/Tamaño del texto/);
  // El HTML inicial ya muestra el control antes de que React registre los cambios.
  await expect
    .poll(
      async () => {
        await size.fill("21");
        await size.fill("22");
        return page.evaluate(() => localStorage.getItem("escribiendo-writing-preferences"));
      },
      { timeout: 15000 },
    )
    .toContain('"fontSize":22');
  await page.getByLabel(/Interlineado/).fill("2");
  await page.getByRole("checkbox", { name: "Abrir el editor en modo concentración" }).check();
  await expect(page.locator("#navegacion-principal")).toBeVisible();
  await page.goto(book);
  await page.getByLabel("Título de la sección").fill("La primera lluvia");
  await page.getByLabel("Tipo", { exact: true }).selectOption("CHAPTER");
  await page.getByRole("button", { name: "Añadir sección" }).click();
  const editor = page.locator('.ProseMirror[contenteditable="true"]');
  await expect(editor).toHaveCSS("font-size", "22px");
  await expect(editor).toHaveCSS("line-height", "44px");
  await expect(page.getByRole("button", { name: "Salir del modo concentración" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Ampliar editor" })).toBeVisible();
  for (const width of [1024, 1280, 1366, 1920]) {
    await page.setViewportSize({ width, height: 768 });
    await expect(page.getByRole("tab", { name: "Buscar", exact: true })).toBeInViewport();
    await expect(page.getByRole("link", { name: /^Historial y comparador/ })).toBeInViewport();
    // El lector con voz solo existe en Android: en la web no se ofrece.
    await expect(page.getByRole("link", { name: "Abrir lector" })).toHaveCount(0);
    await expect.poll(async () => (await editor.boundingBox())?.y).toBeLessThan(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  for (const width of [1024, 1200, 1280, 1366]) {
    await page.setViewportSize({ width, height: 768 });
    const more = page.locator(".studio-toolbar-more > summary");
    await more.click();
    await page
      .getByRole("button", { name: "Nota al pie", exact: true })
      .click({ trial: true, timeout: 4000 });
    await more.click();
  }
  await editor.fill("Una frase del capítulo.");
  await page.keyboard.press("F8");
  await expect(page.getByRole("button", { name: "Salir del modo concentración" })).toBeVisible();
  await page.keyboard.press("F8");
  await expect(page.getByRole("button", { name: "Ampliar editor" })).toBeVisible();
  await expect(editor).toHaveText("Una frase del capítulo.");
});
