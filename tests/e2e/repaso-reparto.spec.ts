import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("el repaso ordena los papeles, une repetidos y enriquece la biblia", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  const title = `Reparto ${Date.now()}-${info.retry}`;
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Autora de pruebas");
  await page.getByRole("button", { name: "Crear libro", exact: true }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  const bookId = new URL(page.url()).pathname.split("/")[2]!;
  await page.getByLabel("Título de la sección").fill("La llegada");
  await page.getByLabel("Tipo", { exact: true }).selectOption("CHAPTER");
  await page.getByRole("button", { name: "Añadir sección" }).click();
  const editor = page.locator('.ProseMirror[contenteditable="true"]');
  await expect(editor).toBeEditable();
  await editor.fill(
    "Sebastián llegó. Sebastián miró el río. Sebastián calló. Sebastián rio. Sebastián habló. Sebastián salió. Sebastián volvió. Sebastián comió. Sebastián durmió. Sebastián soñó. —Ven, Sebas —dijo Mariana. Valentina era la hija de Mariana.",
  );
  await page.getByRole("button", { name: "Guardar manuscrito", exact: true }).click();
  await expect(page.locator(".manuscript-editor")).toHaveAttribute("data-dirty", "false");

  await page.goto(`/characters?book=${bookId}`);
  for (const name of ["Sebastián", "Sebas", "Mariana", "Valentina"]) {
    const form = page.locator("details").filter({ has: page.locator("#new-character-field-name") });
    if (!(await form.evaluate((node: HTMLDetailsElement) => node.open)))
      await page.getByText("Añadir un personaje", { exact: true }).click();
    await page.locator("#new-character-field-name").fill(name);
    await page.locator("#new-character-field-role").selectOption("OTHER");
    await page.getByRole("button", { name: "Crear personaje", exact: true }).click();
    await expect(page.getByRole("heading", { name, exact: true, level: 2 })).toBeVisible();
  }

  const panel = page.getByRole("region", { name: "Repasar el reparto" });
  await panel.getByRole("button", { name: "Repasar", exact: true }).click();
  await expect(panel.getByText("Papeles propuestos", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("repaso.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("repaso-movil.png"), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 720 });

  await panel.getByRole("button", { name: "Unir Sebas con Sebastián", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sebas", exact: true, level: 2 })).toHaveCount(0);
  await expect(page.getByText("También: Sebas", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: /^Aplicar 3 papeles$/ }).click();
  const leads = page.getByRole("region", { name: "Protagonistas", exact: true });
  await expect(leads.getByRole("heading", { name: "Sebastián", exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Añadir 1 vínculo", exact: true }).click();
  await expect(panel.getByText("El reparto está al día.")).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Exportar biblia (.md)", exact: true }).click(),
  ]);
  const bible = await readFile((await download.path())!, "utf8");
  expect(bible).toContain("### Protagonistas");
  expect(bible).toContain("- También: Sebas");
  expect(bible).toContain("Valentina es hija de Mariana");
  expect(bible).toContain("  - Aparecen: Sebastián");
  expect(bible).not.toContain("podrían ser la misma persona");
});
