import { expect, test } from "@playwright/test";

test("La búsqueda móvil admite teclado, cierre y envío sin desbordar", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("/dashboard");
  const header = page.locator(".app-topbar");
  await expect(header.getByLabel("Notificaciones")).toHaveCount(0);
  const trigger = header.getByRole("button", { name: "Buscar en la biblioteca" });
  await expect(trigger).toBeVisible();
  await expect.poll(() => header.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await trigger.click();
  const dialog = header.getByRole("dialog", { name: "Buscar en la biblioteca" });
  await expect(dialog.getByRole("searchbox")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Control+k");
  await dialog.getByRole("searchbox").fill("manuscrito");
  await dialog.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(page).toHaveURL(/\/books\?q=manuscrito$/);
});

test("Limpiar la búsqueda de ideas conserva la vista", async ({ page }) => {
  await page.goto("/planning?view=ideas&q=prueba");
  await expect(page.locator("#plan-q")).toHaveValue("prueba");
  await page.locator(".plan-book-picker").getByRole("link", { name: "Limpiar" }).click();
  await expect(page).toHaveURL(/\/planning\?view=ideas$/);
  await expect(page.locator("#plan-q")).toHaveValue("");
});
