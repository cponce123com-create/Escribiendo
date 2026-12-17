import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { prisma } from "../../packages/database/src/client";
import { E2E_USER_EMAIL, E2E_INITIAL_PASSWORD } from "../e2e/support/session";

function serverMemoryKb() {
  const rows = execFileSync("ps", ["-eo", "rss=,args="], { encoding: "utf8" });
  // La aplicación arranca con `node server.mjs`, que sirve Next en su proceso.
  const server = rows
    .split("\n")
    .find((row) => /^\s*\d+\s+(?:next-server\b|(?:\S*\/)?node\s+server\.mjs\b)/.test(row));
  if (!server) throw new Error("No se encontró el proceso Next de la prueba");
  return Number(server.trim().split(/\s+/)[0]);
}

// Usar la selección de ProseMirror en cada pestaña y verificar la edición
// antes de medir la latencia del guardado manual.
async function replaceManuscript(page: Page, value: string) {
  const editable = page.locator(
    '.manuscript-editor[aria-busy="false"] .ProseMirror[contenteditable="true"]',
  );
  await editable.click();
  await editable.press("ControlOrMeta+a");
  await page.keyboard.insertText(value);
  await expect(editable).toHaveText(value);
  await expect(page.locator(".manuscript-editor")).toHaveAttribute("data-dirty", "true");
}

test("guardados confirmados con uno, cinco y diez autores", async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(900_000);
  const owner = await prisma.user.findUniqueOrThrow({
    where: { email: E2E_USER_EMAIL },
    include: { ownedWorkspaces: true },
  });
  const workspaceId = owner.ownedWorkspaces[0]!.id;
  const bookData = { workspaceId, createdById: owner.id, authorName: "Prueba de capacidad" };
  const writers: { page: Page; sectionId: string }[] = [];
  try {
    for (let index = 0; index < 10; index++) {
      const email = `autor-${randomUUID()}@ejemplo.local`;
      const user = await prisma.user.create({
        data: {
          email,
          name: `Autor ${index}`,
          passwordHash: owner.passwordHash,
          memberships: { create: { workspaceId, role: "AUTHOR" } },
        },
      });
      const book = await prisma.book.create({
        data: { ...bookData, createdById: user.id, title: `Libro ${index}` },
      });
      const section = await prisma.bookSection.create({
        data: { bookId: book.id, type: "CHAPTER", title: "Capítulo" },
      });
      const context = await browser.newContext({
        baseURL,
        storageState: { cookies: [], origins: [] },
      });
      const editor = await context.newPage();
      await editor.goto("/login");
      await editor.getByLabel("Correo electrónico").fill(email);
      await editor.getByLabel("Contraseña", { exact: true }).fill(E2E_INITIAL_PASSWORD);
      await editor.getByRole("button", { name: "Entrar en el estudio" }).click();
      await editor.waitForURL(/\/dashboard$/);
      await editor.goto(`/books/${book.id}/sections/${section.id}`);
      await expect(
        editor.locator(
          '.manuscript-editor[aria-busy="false"] .ProseMirror[contenteditable="true"]',
        ),
      ).toBeVisible();
      writers.push({ page: editor, sectionId: section.id });
    }
    const text = "El río cruzaba la plaza. ".repeat(20).trim();
    const content = {
      type: "doc",
      content: Array.from({ length: 20 }, () => ({
        type: "paragraph",
        content: [{ type: "text", text }],
      })),
    };
    for (const count of [1, 5, 10]) {
      const book = await prisma.book.create({
        data: {
          ...bookData,
          title: `Exportación con ${count} autores`,
          chapterCount: 100,
          wordCount: 200000,
        },
      });
      await prisma.bookSection.createMany({
        data: Array.from({ length: 100 }, (_, i) => ({
          bookId: book.id,
          title: `Capítulo ${i + 1}`,
          sortOrder: i,
          type: "CHAPTER" as const,
          wordCount: 2000,
          content,
        })),
      });
      await page.goto(`/books/${book.id}/layout`);
      await page.getByLabel("Estilo editorial").selectOption({ label: "Manual" });
      await page.getByRole("button", { name: "Aplicar plantilla" }).click();
      await expect(page.getByText("Plantilla aplicada al libro.")).toBeVisible();
      await page.goto(`/books/${book.id}/export`);
      await page.getByLabel("Formato de salida").selectOption({ label: "PDF digital" });
      for (const withExport of [false, true]) {
        let rss = serverMemoryKb();
        const timer = setInterval(() => {
          rss = Math.max(rss, serverMemoryKb());
        }, 250);
        try {
          const start = performance.now();
          let exportEnd = 0;
          const generate = async () => {
            const button = page
              .getByRole("listitem")
              .filter({ has: page.getByRole("heading", { name: "PDF digital", exact: true }) })
              .getByRole("button", { name: "Generar" });
            await button.click();
            await expect(page.getByText("Archivo generado.")).toBeVisible({ timeout: 120000 });
            exportEnd = performance.now();
          };
          const sample: { start: number; end: number }[] = [];
          const write = async () => {
            for (let round = 0; round < 4; round++) {
              await Promise.all(
                writers.slice(0, count).map(async (writer) => {
                  const value = `Manuscrito ${randomUUID()}`;
                  await replaceManuscript(writer.page, value);
                  const before = performance.now();
                  await writer.page.getByRole("button", { name: "Guardar manuscrito" }).click();
                  await expect(writer.page.locator(".manuscript-editor")).toHaveAttribute(
                    "data-dirty",
                    "false",
                    { timeout: 30000 },
                  );
                  sample.push({ start: before, end: performance.now() });
                  const saved = await prisma.bookSection.findUniqueOrThrow({
                    where: { id: writer.sectionId },
                  });
                  expect(JSON.stringify(saved.content)).toContain(value);
                }),
              );
            }
          };
          await Promise.all([withExport ? generate() : Promise.resolve(), write()]);
          const durations = sample.map((s) => s.end - s.start).sort((a, b) => a - b);
          const result = {
            authors: count,
            withExport,
            saves: durations.length,
            p95Ms: Math.round(durations[Math.ceil(durations.length * 0.95) - 1]!),
            peakNextRssMB: Math.round(rss / 1024),
            exportMs: withExport ? Math.round(exportEnd - start) : null,
            savesStartedDuringExportRequest: sample.filter((s) => s.start < exportEnd).length,
          };
          console.log("CAPACIDAD", JSON.stringify(result));
          await info.attach(`capacidad-${count}-${withExport}.json`, {
            body: JSON.stringify({ result, sample }),
            contentType: "application/json",
          });
        } finally {
          clearInterval(timer);
        }
      }
    }
    const shared = await prisma.book.create({ data: { ...bookData, title: "Libro compartido" } });
    await Promise.all(
      writers.slice(0, 5).map(async ({ page: editor }, index) => {
        const section = await prisma.bookSection.create({
          data: { bookId: shared.id, title: `Capítulo ${index + 1}`, type: "CHAPTER" },
        });
        await editor.goto(`/books/${shared.id}/sections/${section.id}`);
        await replaceManuscript(editor, "Tres palabras guardadas");
        await editor.getByRole("button", { name: "Guardar manuscrito" }).click();
        await expect(editor.locator(".manuscript-editor")).toHaveAttribute("data-dirty", "false");
      }),
    );
    const totals = await prisma.book.findUniqueOrThrow({ where: { id: shared.id } });
    expect(totals.wordCount).toBe(15);
    expect(totals.chapterCount).toBe(5);
  } finally {
    await Promise.all(writers.map((writer) => writer.page.context().close()));
    await prisma.$disconnect();
  }
});
