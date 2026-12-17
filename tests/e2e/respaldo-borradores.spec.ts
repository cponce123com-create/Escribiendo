import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("respalda e importa borradores sin reemplazar el original", async ({
  page,
  context,
}, info) => {
  const title = `Respaldo local ${Date.now()}-${info.retry}`;
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Autora de pruebas");
  await page.getByRole("button", { name: "Crear libro", exact: true }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await page.getByLabel("Título de la sección").fill("Capítulo con respaldo");
  await page.getByLabel("Tipo", { exact: true }).selectOption("CHAPTER");
  await page.getByRole("button", { name: "Añadir sección" }).click();
  const editor = page.locator(".ProseMirror");
  await expect(editor).toBeEditable();
  const sectionUrl = page.url();
  const sectionId = new URL(sectionUrl).pathname.split("/").at(-1)!;
  await context.setOffline(true);
  await editor.fill("Un borrador sin conexión con acentos y 📝.");
  await expect(page.locator(".manuscript-editor")).toHaveAttribute("data-dirty", "true");
  await page.getByText("Respaldo de borradores de esta sección").click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Descargar respaldo local" }).click(),
  ]);
  const path = await download.path();
  expect(path).not.toBeNull();
  const bytes = await readFile(path!);
  const backup = JSON.parse(bytes.toString("utf8"));
  expect(backup.coverage).toBe("stored-and-current");
  expect(backup.scope.sectionId).toBe(sectionId);
  expect(
    backup.drafts.some((draft: { content: string }) =>
      draft.content.includes("Un borrador sin conexión"),
    ),
  ).toBe(true);

  const count = () =>
    page.evaluate(async (section) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("escribiendo-borradores", 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        return await new Promise<number>((resolve, reject) => {
          const request = db
            .transaction("borradores", "readonly")
            .objectStore("borradores")
            .getAll();
          request.onsuccess = () =>
            resolve(
              request.result.filter(
                (item: { sectionId: string; deleted?: boolean }) =>
                  item.sectionId === section && !item.deleted,
              ).length,
            );
          request.onerror = () => reject(request.error);
        });
      } finally {
        db.close();
      }
    }, sectionId);
  await expect.poll(count).toBeGreaterThan(0);
  const before = await count();
  await page
    .getByLabel("Importar respaldo local")
    .setInputFiles({ name: "respaldo.json", mimeType: "application/json", buffer: bytes });
  await expect(page.getByText(/Respaldo importado sin reemplazar/)).toBeVisible();
  await expect.poll(count).toBeGreaterThan(before);
  const after = await count();
  const invalid = { ...backup, scope: { ...backup.scope, sectionId: "otra-seccion" } };
  await page.getByLabel("Importar respaldo local").setInputFiles({
    name: "ajeno.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(invalid)),
  });
  await expect(page.getByRole("alert").filter({ hasText: /no corresponde/ })).toBeVisible();
  expect(await count()).toBe(after);
  const damaged = { ...backup, drafts: [{ ...backup.drafts[0], content: "{incompleto" }] };
  await page.getByLabel("Importar respaldo local").setInputFiles({
    name: "danado.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(damaged)),
  });
  await expect(page.getByText(/requieren reparación/)).toBeVisible();
  await expect.poll(count).toBe(after + 1);
  await page.route("**/*", async (route) => {
    if (route.request().method() === "POST") await route.abort();
    else await route.fallback();
  });
  await context.setOffline(false);
  await page.reload();
  const chooser = page.getByRole("region", { name: "Borradores locales disponibles" });
  await expect(chooser).toBeVisible();
  expect(await chooser.locator("textarea").count()).toBeGreaterThan(1);
  const previews = await chooser
    .locator("textarea")
    .evaluateAll((nodes) => nodes.map((node) => (node as HTMLTextAreaElement).value));
  expect(
    previews.filter((value) => value.includes("Un borrador sin conexión")).length,
  ).toBeGreaterThan(1);
});

test("avisa y permite respaldar la pestaña actual si falla IndexedDB", async ({
  page,
  context,
}, info) => {
  const title = `Respaldo parcial ${Date.now()}-${info.retry}`;
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Autora de pruebas");
  await page.getByRole("button", { name: "Crear libro", exact: true }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await page.getByLabel("Título de la sección").fill("Capítulo parcial");
  await page.getByLabel("Tipo", { exact: true }).selectOption("CHAPTER");
  await page.getByRole("button", { name: "Añadir sección" }).click();
  const editor = page.locator(".ProseMirror");
  await expect(editor).toBeEditable();
  await page.evaluate(() => {
    indexedDB.open = () => {
      throw new DOMException("Almacenamiento bloqueado", "InvalidStateError");
    };
  });
  await context.setOffline(true);
  await editor.fill("Texto disponible en esta pestaña.");
  await expect(page.locator(".manuscript-editor")).toHaveAttribute("data-dirty", "true");
  await page.getByText("Respaldo de borradores de esta sección").click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Descargar respaldo local" }).click(),
  ]);
  await expect(
    page.getByText(/Respaldo parcial: no se pudo leer el almacenamiento del navegador/),
  ).toBeVisible();
  const path = await download.path();
  expect(path).not.toBeNull();
  const backup = JSON.parse((await readFile(path!)).toString("utf8"));
  expect(backup.coverage).toBe("current-tab");
  expect(
    backup.drafts.some((draft: { content: string }) =>
      draft.content.includes("Texto disponible en esta pestaña"),
    ),
  ).toBe(true);
});
