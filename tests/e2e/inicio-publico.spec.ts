import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { auditar, resume } from "./support/axe";

test.use({ storageState: { cookies: [], origins: [] } });

test("la portada muestra capturas ampliables y separa el acceso del registro", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Del primer borrador/ })).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Acceder", exact: true })).toHaveAttribute(
    "href",
    "/login",
  );
  await expect(page.getByRole("link", { name: "Registrarse", exact: true })).toHaveAttribute(
    "href",
    "/registro",
  );
  for (const action of [
    page.getByRole("link", { name: "Registrarse", exact: true }),
    page.getByRole("link", { name: "Crear mi estudio" }).first(),
  ]) {
    await expect(action).toHaveCSS("background-color", "rgb(7, 107, 99)");
  }
  expect(resume((await auditar(page)).graves, "/")).toEqual([]);
  await page.setViewportSize({ width: 360, height: 780 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (const name of ["Escritura", "Maquetación", "Vista previa", "Exportación"]) {
    const button = page.getByRole("button", { name, exact: true });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: `Ampliar captura de ${name}` }).click();
    const dialog = page.getByRole("dialog", { name });
    await expect(dialog).toBeVisible();
    await dialog.locator("img").evaluate((img: HTMLImageElement) => img.decode());
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
  }
});

test("el registro abre un estudio vacío y no da acceso al libro de otro autor", async ({
  page,
  context,
}) => {
  async function register(name: string) {
    await page.goto("/");
    await page.getByRole("link", { name: "Registrarse", exact: true }).click();
    await page.getByLabel("Nombre", { exact: true }).fill(name);
    await page.getByLabel("Correo electrónico").fill(`registro-${randomUUID()}@example.test`);
    const password = randomUUID();
    await page.getByLabel("Contraseña", { exact: true }).fill(password);
    await page.getByLabel("Repite la contraseña").fill(password);
    await Promise.all([
      page.waitForURL("**/dashboard"),
      page.getByRole("button", { name: "Crear mi estudio" }).click(),
    ]);
    await page.goto("/");
    await expect(page).toHaveURL("/dashboard");
    await page.goto("/books");
    await expect(page.getByText("La biblioteca está vacía.")).toBeVisible();
  }

  await register("Autora de prueba");
  await page.goto("/books/new");
  const title = `Borrador privado ${randomUUID()}`;
  await page.getByLabel("Título", { exact: true }).fill(title);
  await Promise.all([
    page.waitForURL(/\/books\/[0-9a-f-]{36}$/u),
    page.getByRole("button", { name: "Crear libro" }).click(),
  ]);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const bookUrl = page.url();
  await context.clearCookies();
  await register("Otro autor");
  await page.goto(bookUrl);
  await expect(page.getByRole("heading", { name: "Esta página no existe." })).toBeVisible();
  await expect(page.getByText(title)).toHaveCount(0);
});
