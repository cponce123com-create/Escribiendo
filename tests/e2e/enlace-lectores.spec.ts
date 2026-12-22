import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { prisma } from "../../packages/database/src/client";

const text = (value: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
});

test("un lector sin cuenta lee solo lo compartido hasta que se anula el enlace", async ({
  page,
  browser,
  baseURL,
}) => {
  const title = `Compartido ${randomUUID().slice(0, 8)}`;
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  await page.waitForURL(/\/books\/[0-9a-f-]{36}/u);
  const bookId = /books\/([0-9a-f-]{36})/u.exec(page.url())![1]!;
  await prisma.bookSection.createMany({
    data: [
      { bookId, type: "CHAPTER", title: "La salida", sortOrder: 10, content: text("Llovía.") },
      { bookId, type: "CHAPTER", title: "El secreto", sortOrder: 11, content: text("Nadie sabe.") },
    ],
  });

  await page.goto(`/books/${bookId}/compartir`);
  await page.getByLabel("Para quién es").fill("Rosa");
  await page.getByLabel("Solo algunos capítulos").check();
  // Tras un error se conserva la elección: no vuelve sola a «libro entero».
  await page.getByRole("button", { name: "Crear enlace" }).click();
  await expect(page.getByText(/Elige al menos un capítulo/u)).toBeVisible();
  await expect(page.getByLabel("Solo algunos capítulos")).toBeChecked();
  await expect(page.getByLabel("Para quién es")).toHaveValue("Rosa");
  await page.getByLabel("La salida").check();
  await page.getByRole("button", { name: "Crear enlace" }).click();
  const url = await page.getByLabel(/Copia el enlace ahora/u).inputValue();
  expect(url).toContain("/lectura/");
  await expect(page.getByRole("checkbox")).toHaveCount(0);

  // La base de datos no guarda el enlace, solo su huella.
  const token = url.split("/").pop()!;
  const saved = await prisma.bookShareLink.findFirstOrThrow({ where: { bookId } });
  expect(JSON.stringify(saved)).not.toContain(token);

  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const reader = await context.newPage();
    await reader.setViewportSize({ width: 390, height: 844 });
    await reader.goto(url);
    await expect(reader.getByRole("heading", { name: title })).toBeVisible();
    await expect(reader.getByText("El secreto")).toHaveCount(0);
    expect(
      (await prisma.bookShareLink.findUniqueOrThrow({ where: { id: saved.id } })).lastReadAt,
    ).toBeNull();
    await reader.getByRole("link", { name: "La salida" }).click();
    await expect(reader.getByText("Llovía.")).toBeVisible();
    await reader.goto(`${url}?capitulo=2`);
    await expect(reader.getByText("Nadie sabe.")).toHaveCount(0);
    await reader.goto(`${baseURL}/books/${bookId}`);
    await expect(reader).toHaveURL(/\/login/u);

    // Si el capítulo compartido desaparece, no se abre el resto del libro.
    await prisma.bookSection.updateMany({
      where: { bookId, title: "La salida" },
      data: { deletedAt: new Date() },
    });
    await reader.goto(url);
    await expect(reader.getByRole("heading", { name: title })).toBeVisible();
    await expect(reader.getByRole("listitem")).toHaveCount(0);

    await page.reload();
    await expect(page.getByText(/Última lectura/u)).toBeVisible();
    await page.getByRole("button", { name: "Anular el enlace de Rosa" }).click();
    await expect(page.getByText(/^Anulado/u)).toBeVisible();
    await reader.goto(url);
    await expect(reader.getByText("Este enlace ya no está disponible")).toBeVisible();
  } finally {
    await context.close();
  }
});

test("un enlace caducado o inventado no abre nada", async ({ page }) => {
  for (const token of ["corto", "A".repeat(43)]) {
    await page.goto(`/lectura/${token}`);
    await expect(page.getByText("Este enlace ya no está disponible")).toBeVisible();
  }
});
