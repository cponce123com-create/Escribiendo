import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

/** Crea un libro con su primer capítulo abierto y devuelve la dirección del libro. */
async function newBook(page: Page, title: string): Promise<string> {
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear y empezar a escribir" }).click();
  await expect(page.locator(".ProseMirror")).toHaveAttribute("contenteditable", "true");
  return page.url().split("/sections/")[0]!;
}

async function save(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Guardar manuscrito" }).click();
  await expect(page.getByText("Guardado en el servidor.")).toBeVisible();
}

test("borrar una palabra en negrita en todo el libro no vacía el capítulo", async ({ page }) => {
  const book = await newBook(page, "Reemplazo " + randomUUID());
  const chapter = page.url();
  const editor = page.locator(".ProseMirror");

  await editor.click();
  await page.keyboard.type("Era un pueblo (");
  await page.keyboard.press("Control+b");
  await page.keyboard.type("muy");
  await page.keyboard.press("Control+b");
  await page.keyboard.type(") triste.");
  await save(page);

  // La búsqueda lee la frase entera, aunque una palabra lleve formato.
  await page.goto(`${book}/search-replace`);
  await page.getByLabel("Buscar", { exact: true }).fill("pueblo (muy) triste");
  await page.locator("main").getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(page.getByRole("heading", { name: /1 coincidencias/u })).toBeVisible();

  await page.getByLabel("Buscar", { exact: true }).fill("muy");
  await page.locator("main").getByRole("button", { name: "Buscar", exact: true }).click();
  await page.getByLabel("Entiendo que el cambio afecta a todo el libro.").check();
  await page.getByRole("button", { name: /^Reemplazar 1/u }).click();
  await expect(page.getByText(/Se reemplazaron 1 coincidencias/u)).toBeVisible();

  await page.goto(chapter);
  await expect(editor).toHaveText("Era un pueblo () triste.");
});

test("un capítulo y un libro eliminados se recuperan con su texto", async ({ page }) => {
  const title = "Papelera " + randomUUID();
  const book = await newBook(page, title);
  const chapter = page.url();
  await page.locator(".ProseMirror").click();
  await page.keyboard.type("Texto que no se puede perder.");
  await save(page);

  await page.getByRole("button", { name: "Opciones de Capítulo 1" }).click();
  await page
    .getByRole("group", { name: "Opciones de Capítulo 1" })
    .getByRole("button", { name: /Eliminar/u })
    .click();
  await page.getByRole("dialog").getByRole("button", { name: "Eliminar capítulo" }).click();
  await expect(page).not.toHaveURL(chapter);
  expect(
    page.url().startsWith(book + "/sections/") || page.url().startsWith(book + "/partes"),
  ).toBe(true);
  await page.goto(book);

  await page.getByRole("link", { name: "Papelera del libro" }).click();
  await page.getByRole("button", { name: "Recuperar" }).click();
  await expect(page.getByText("«Capítulo 1» ha vuelto al libro.")).toBeVisible();
  await page.goto(chapter);
  await expect(page.locator(".ProseMirror")).toHaveText("Texto que no se puede perder.");

  await page.goto(`/books?q=${encodeURIComponent(title)}`);
  await page.getByRole("button", { name: "Eliminar borrador" }).click();
  await page.getByRole("button", { name: "Sí, eliminar borrador" }).click();
  await expect(page.getByRole("heading", { name: title })).toHaveCount(0);

  await page.goto("/books/papelera");
  await page
    .getByRole("listitem")
    .filter({ hasText: title })
    .getByRole("button", { name: "Recuperar" })
    .click();
  await expect(page.getByText(/Libro recuperado/u)).toBeVisible();
  await page.goto(chapter);
  await expect(page.locator(".ProseMirror")).toHaveText("Texto que no se puede perder.");
});

test("una nota se edita y no pisa lo que cambió en otra pestaña", async ({ page, context }) => {
  const book = await newBook(page, "Notas " + randomUUID());
  await page.goto(`${book}/notes`);
  await page.getByLabel("Título de la nota").fill("Final");
  await page.getByLabel("Contenido").fill("Original");
  await page.getByRole("button", { name: "Guardar nota" }).click();
  await expect(page.getByText("Nota guardada.")).toBeVisible();

  const other = await context.newPage();
  await other.goto(`${book}/notes`);
  for (const tab of [page, other]) {
    await tab.bringToFront();
    const edit = tab.getByRole("button", { name: "Editar", exact: true });
    // Hasta que la página está hidratada, la pulsación no hace nada.
    await expect(async () => {
      if (await edit.isVisible()) await edit.click({ timeout: 1_000 });
      await expect(tab.getByLabel("Texto", { exact: true })).toBeVisible({ timeout: 1_000 });
    }).toPass();
  }

  await page.bringToFront();
  await page.getByLabel("Texto", { exact: true }).fill("De la primera pestaña");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("De la primera pestaña")).toBeVisible();

  await other.bringToFront();
  await other.getByLabel("Texto", { exact: true }).fill("De la segunda pestaña");
  await other.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(other.getByText(/cambió en otra pestaña/u)).toBeVisible();
  await expect(other.getByLabel("Texto", { exact: true })).toHaveValue("De la segunda pestaña");

  await other.reload();
  await expect(other.getByText("De la primera pestaña")).toBeVisible();
});

test("un objetivo de un solo día muestra el día elegido", async ({ page }) => {
  await page.goto("/stats");
  await page.getByLabel("Desde").fill("2027-03-16");
  await page.getByLabel("Hasta").fill("2027-03-16");
  await page.getByLabel("Palabras objetivo").fill("321");
  await page.getByRole("button", { name: "Guardar objetivo" }).click();
  await expect(page.getByText("Objetivo guardado.")).toBeVisible();
  await expect(page.getByText("16 de marzo de 2027 → 16 de marzo de 2027")).toBeVisible();
});
