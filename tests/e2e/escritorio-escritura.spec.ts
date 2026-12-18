import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
async function book(page: Page) {
  const title = "Ensayo de lectura " + randomUUID().slice(0, 8);
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await page.getByLabel("Título de la sección").fill("La partida");
  await page.getByLabel("Tipo").selectOption("CHAPTER");
  await page.getByRole("button", { name: "Añadir sección" }).click();
  await expect(page.locator(".ProseMirror")).toBeEditable();
}
test("escritorio y recuperación", async ({ page: p, context }) => {
  test.setTimeout(90000);
  await p.setViewportSize({ width: 1600, height: 900 });
  await book(p);
  const edit = p.locator(".ProseMirror").first();
  await p.getByRole("tab", { name: "Notas" }).click();
  await expect(p.locator(".studio-inspector")).toHaveAttribute("data-collapsed", "false");
  await p.getByLabel("Ocultar panel editorial").click();
  await p.locator(".desk-menu > summary").click();
  await p.getByLabel("Papel").selectOption("Marfil");
  await p.getByLabel("Letra").selectOption("Garamond");
  await p.getByLabel("Resaltar párrafo").check();
  await p.getByLabel("Máquina de escribir").check();
  await p.locator(".desk-menu > summary").click();
  await p.reload();
  await expect(edit).toBeEditable();
  await expect(p.locator(".manuscript-editor")).toHaveAttribute("data-paper", "Marfil");
  try {
    await context.setOffline(true);
    await edit.fill("Una mañana despertó bajo el cielo de Lima. La ciudad se abría ante sus ojos.");
    await expect(p.locator(".manuscript-editor")).toHaveAttribute("data-dirty", "true");
  } finally {
    await context.setOffline(false);
  }
  await expect(p.locator(".manuscript-editor")).toHaveAttribute("data-dirty", "false", {
    timeout: 18000,
  });
  await p.reload();
  await expect(edit).toContainText("La ciudad se abría");
  for (const width of [1600, 1280, 1024, 768, 390, 320]) {
    await p.setViewportSize({ width, height: 850 });
    await p.evaluate(() => document.fonts.ready);
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});
