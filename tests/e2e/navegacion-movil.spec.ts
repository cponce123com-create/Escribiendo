import { expect, test } from "@playwright/test";
import { auditar, resume } from "./support/axe";

test("la navegación móvil conserva el foco y permite llegar a todas las herramientas", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/dashboard");
  const trigger = page.getByRole("button", { name: "Abrir navegación" });
  const dialog = page.getByRole("dialog", { name: "Navegación" });
  await expect(trigger).toBeVisible();
  expect(await page.locator(".app-topbar").evaluate((el) => el.clientHeight)).toBeLessThan(90);
  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Panel" })).toHaveAttribute("aria-current", "page");
  // «Equipo» depende de cuántas personas haya creado el resto de la suite.
  await expect(dialog.getByRole("link").filter({ hasNotText: "Equipo" })).toHaveCount(8);
  expect(resume((await auditar(page)).graves, "menú móvil")).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await dialog.getByRole("link", { name: "Personajes" }).click();
  await expect(page).toHaveURL(/\/characters$/);
  await expect(dialog).toBeHidden();
  await trigger.click();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeHidden();
  await expect(page.getByRole("link", { name: "Personajes", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("la ficha lleva a la primera sección y conserva las cinco etapas sin desbordar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/books/new");
  const title = "Mi primera página " + Date.now();
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Autor de prueba");
  await page.getByRole("button", { name: "Crear libro", exact: true }).click();
  await page.getByRole("link", { name: "Crear primera sección" }).click();
  await expect(page.getByRole("heading", { name: "Nueva sección" })).toBeInViewport();
  const steps = page.getByRole("navigation", { name: "Etapas del libro" });
  await expect(steps.getByRole("link")).toHaveCount(5);
  for (const width of [320, 375, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await steps.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await steps.getByRole("link", { name: /Maquetación/ }).click();
  await expect(steps.getByRole("link", { name: /Maquetación/ })).toHaveAttribute(
    "aria-current",
    "step",
  );
});
