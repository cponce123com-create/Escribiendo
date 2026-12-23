import { expect, test, type Page } from "@playwright/test";

/** Crea un libro con un capítulo y devuelve su identificador. */
async function createBook(page: Page, title: string, text: string): Promise<string> {
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Autora de pruebas");
  await page.getByRole("button", { name: "Crear libro", exact: true }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  const bookId = new URL(page.url()).pathname.split("/")[2]!;
  await page.getByLabel("Título de la sección").fill("Uno");
  await page.getByLabel("Tipo", { exact: true }).selectOption("CHAPTER");
  await page.getByRole("button", { name: "Añadir sección" }).click();
  const editor = page.locator('.ProseMirror[contenteditable="true"]');
  await expect(editor).toBeEditable();
  await editor.fill(text);
  await page.getByRole("button", { name: "Guardar manuscrito", exact: true }).click();
  await expect(page.locator(".manuscript-editor")).toHaveAttribute("data-dirty", "false");
  return bookId;
}

test("cada libro muestra solo su reparto y lo eliminado no vuelve", async ({ page }, info) => {
  test.setTimeout(120_000);
  const mark = `${Date.now()}-${info.retry}`;
  const first = await createBook(
    page,
    `Novela del valle ${mark}`,
    "Lucía Arnao llegó. —Hola —dijo Lucía. Killari abrió la puerta. Killari miró a Lucía. La voz de Killari temblaba. Killari sonrió. —Pasa —susurró Killari.",
  );
  const second = await createBook(
    page,
    `Otra historia ${mark}`,
    "Clara Benites llegó. —Sí —dijo Clara. Clara salió.",
  );
  const card = (name: string) => page.getByRole("heading", { name, exact: true, level: 2 });
  const panel = page.getByRole("region", { name: "Sugerencias de personajes" });
  const analyze = async () => {
    await panel.getByRole("button", { name: "Volver a analizar el libro", exact: true }).click();
    await expect(panel.getByText(/Libro releído/)).toBeVisible();
  };

  // Sin decir el libro, se abre el último en el que se trabajó.
  await page.goto("/characters");
  await expect(page.getByLabel("Libro", { exact: true }).first()).toHaveValue(second);
  await analyze();
  await panel.getByRole("button", { name: "Aceptar como ficha nueva", exact: true }).click();
  await expect(card("Clara Benites")).toBeVisible();
  await expect(page.getByText("También: Clara", { exact: true })).toBeVisible();

  // Elegir otro libro cambia el reparto al momento, sin pulsar Filtrar.
  await page.getByLabel("Libro", { exact: true }).first().selectOption(first);
  await expect(page).toHaveURL(new RegExp(`book=${first}`));
  await expect(card("Clara Benites")).toHaveCount(0);
  await analyze();
  await panel.getByRole("button", { name: "Seleccionar todas", exact: true }).click();
  await page.screenshot({ path: info.outputPath("sugerencias.png"), fullPage: true });
  await panel.getByRole("button", { name: "Añadir 2", exact: true }).click();
  await expect(card("Killari")).toBeVisible();
  await expect(card("Lucía Arnao")).toBeVisible();

  // Lo eliminado desaparece y el análisis no lo vuelve a proponer.
  const killari = page.locator("article").filter({ has: card("Killari") });
  await killari.getByText("Abrir ficha y editar", { exact: true }).click();
  await killari.getByRole("button", { name: /Eliminar/ }).click();
  await killari.getByRole("button", { name: /Sí, eliminar/ }).click();
  await expect(card("Killari")).toHaveCount(0);
  await analyze();
  await expect(panel.getByRole("heading", { name: "Killari", exact: true })).toHaveCount(0);

  // Salvo que el autor se arrepienta.
  await page.getByText(/Recuperar un personaje eliminado/).click();
  await page.getByRole("button", { name: "Recuperar Killari", exact: true }).click();
  await expect(card("Killari")).toBeVisible();

  // Todo el estudio es una elección explícita.
  await page.getByLabel("Libro", { exact: true }).first().selectOption("all");
  await expect(card("Clara Benites").first()).toBeVisible();
  await expect(card("Killari").first()).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/characters?book=${first}`);
  await expect(card("Killari")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("movil.png"), fullPage: true });
});
