import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

for (const scenario of [
  {
    path: "/worlds",
    newLabel: "Añadir un lugar o una regla del mundo",
    name: "Nombre",
    text: "Notas",
    create: "Crear entrada",
    edit: "Abrir entrada y editar",
    save: "Guardar entrada",
    remove: "Eliminar entrada",
    success: "Mundo actualizado.",
  },
  {
    path: "/characters",
    newLabel: "Añadir un personaje",
    name: "Nombre",
    text: "Notas",
    create: "Crear personaje",
    edit: "Abrir ficha y editar",
    save: "Guardar ficha",
    remove: "Eliminar personaje",
    success: "Personaje actualizado.",
  },
  {
    path: "/planning?view=ideas",
    newLabel: "Añadir una idea al plan",
    name: "Título de la idea",
    text: "Resumen",
    create: "Añadir idea",
    edit: "Editar idea",
    save: "Guardar cambios",
    remove: "Eliminar idea",
    success: "Idea actualizada.",
  },
] as const) {
  test(`dos pestañas no sobrescriben ${scenario.path}`, async ({ page, context }) => {
    const title = `Concurrencia ${randomUUID()}`;
    await page.goto(scenario.path);
    const createPanel = page
      .locator("section")
      .filter({ has: page.getByText(scenario.newLabel, { exact: true }) });
    const details = createPanel.locator("details");
    if (!(await details.evaluate((node: HTMLDetailsElement) => node.open))) {
      await createPanel.getByText(scenario.newLabel, { exact: true }).click();
    }
    await createPanel.getByLabel(scenario.name, { exact: true }).fill(title);
    await createPanel.getByRole("button", { name: scenario.create, exact: true }).click();
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    const second = await context.newPage();
    await second.goto(scenario.path);
    const firstCard = page
      .locator("article")
      .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
    const secondCard = second
      .locator("article")
      .filter({ has: second.getByRole("heading", { name: title, exact: true }) });
    await firstCard.getByText(scenario.edit, { exact: true }).click();
    await secondCard.getByText(scenario.edit, { exact: true }).click();
    await firstCard
      .getByLabel(scenario.text, { exact: true })
      .fill("Cambios de la primera pestaña");
    await secondCard
      .getByLabel(scenario.text, { exact: true })
      .fill("Cambios pendientes de la segunda");
    await firstCard.getByRole("button", { name: scenario.save, exact: true }).click();
    await expect(page.getByText(scenario.success, { exact: true })).toBeVisible();
    const version = firstCard.locator('input[name="version"]').first();
    await expect(version).toHaveValue("2");
    await secondCard.getByRole("button", { name: scenario.save, exact: true }).click();
    await expect(second.getByText(/cambió en otra sesión/u)).toBeVisible();
    await expect(secondCard.getByLabel(scenario.text, { exact: true })).toHaveValue(
      "Cambios pendientes de la segunda",
    );
    if (scenario.path.startsWith("/planning")) {
      const statusForm = secondCard.locator("form").first();
      await statusForm.locator('select[name="status"]').selectOption("PLANNED");
      await statusForm.getByRole("button", { name: "Mover", exact: true }).click();
      await expect(second.getByText(/Recarga antes de cambiar su estado/u)).toBeVisible();
      await expect(secondCard.getByLabel(scenario.text, { exact: true })).toHaveValue(
        "Cambios pendientes de la segunda",
      );
    }
    await secondCard.getByRole("button", { name: scenario.remove, exact: true }).click();
    await secondCard.getByRole("button", { name: "Sí, eliminar", exact: true }).click();
    await expect(second.getByText(/Recarga antes de eliminar/u)).toBeVisible();
    await expect(secondCard.getByLabel(scenario.text, { exact: true })).toHaveValue(
      "Cambios pendientes de la segunda",
    );
    await firstCard
      .getByLabel(scenario.text, { exact: true })
      .fill("Segundo guardado de la primera pestaña");
    await firstCard.getByRole("button", { name: scenario.save, exact: true }).click();
    await expect(version).toHaveValue("3");
    await page.reload();
    const saved = page
      .locator("article")
      .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
    await saved.getByText(scenario.edit, { exact: true }).click();
    await expect(saved.getByLabel(scenario.text, { exact: true })).toHaveValue(
      "Segundo guardado de la primera pestaña",
    );
    await second.close();
  });
}
