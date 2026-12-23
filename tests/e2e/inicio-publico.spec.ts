import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { auditar, resume } from "./support/axe";

test.use({ storageState: { cookies: [], origins: [] } });

test("la portada enseña las herramientas y separa el acceso del registro", async ({ page }) => {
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

  // Cambiar el nombre se prueba en la propia portada, sin cuenta.
  const rename = page.getByLabel("Reemplazar por");
  await expect(async () => {
    await rename.fill("Marina");
    await expect(page.locator("mark")).toHaveText(["Marina", "Marina", "Marina", "Marina"], {
      timeout: 1000,
    });
  }).toPass();

  expect(resume((await auditar(page)).graves, "/")).toEqual([]);
  // Todas las capturas existen y se cargan.
  for (const image of await page.locator("main img").all()) {
    await image.scrollIntoViewIfNeeded();
    await expect
      .poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth))
      .toBeGreaterThan(0);
  }
  await page.setViewportSize({ width: 360, height: 780 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("el recorrido respeta a quien pide menos movimiento y se maneja por escenas", async ({
  page,
}) => {
  // El Chromium de las pruebas puede no traer H.264: se comprueba qué se pide, no que se vea.
  const requested: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes(".mp4")) requested.push(new URL(request.url()).pathname);
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const tour = page.getByRole("figure", { name: "Recorrido por Escribiendo" });
  await expect(tour.getByRole("img")).toBeInViewport();
  const scene = tour.getByRole("button", { name: "Escribir", exact: true });
  await expect(scene).toHaveAttribute("aria-pressed", "true");
  expect(requested).toEqual([]);

  const cover = tour.getByRole("button", { name: "Cubierta", exact: true });
  await cover.click();
  await expect(cover).toHaveAttribute("aria-pressed", "true");
  await expect(tour).toContainText("Contraportada, lomo y portada en una hoja");
  await expect.poll(() => requested[0]).toBe("/videos/recorrido.mp4");
});

test("la guía para publicar se lee sin cuenta", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Leer la guía" }).click();
  await expect(page).toHaveURL("/guia/publicar");
  await expect(
    page.getByRole("heading", { name: "Cómo publicar tu libro y obtener el ISBN" }),
  ).toBeVisible();
  // Cada entrada del índice lleva a una sección que existe.
  const targets = await page
    .getByRole("navigation", { name: "Contenido de la guía" })
    .getByRole("link")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")!));
  expect(targets.length).toBeGreaterThan(8);
  for (const target of targets) await expect(page.locator(target)).toHaveCount(1);
  expect(resume((await auditar(page)).graves, "/guia/publicar")).toEqual([]);
  await page.setViewportSize({ width: 360, height: 780 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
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
