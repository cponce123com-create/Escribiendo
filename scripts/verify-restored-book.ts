import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { prisma } from "../packages/database/src/client";

if (new URL(process.env.DATABASE_URL ?? "").pathname !== "/escribiendo_restore_test") {
  throw new Error("La prueba requiere la base restaurada escribiendo_restore_test.");
}
const browser = await chromium.launch();
try {
  const book = await prisma.book.findFirstOrThrow({
    where: { title: "Libro compartido" },
    include: { sections: { orderBy: { title: "asc" } } },
  });
  assert.equal(book.sections.length, 5);
  const page = await browser.newPage({
    baseURL: "http://127.0.0.1:3110",
    storageState: path.join(tmpdir(), "escribiendo-e2e-storage.json"),
  });
  await page.goto(`/books/${book.id}/sections/${book.sections[0]!.id}`);
  await page
    .locator('.manuscript-editor[aria-busy="false"] .ProseMirror[contenteditable="true"]')
    .waitFor();
  assert.equal((await page.locator(".ProseMirror").innerText()).trim(), "Tres palabras guardadas");
  await page.goto(`/books/${book.id}/export`);
  await page.getByLabel("Formato de salida").selectOption({ label: "Texto plano" });
  await page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "Texto plano", exact: true }) })
    .getByRole("button", { name: "Generar" })
    .click();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Descargar", exact: true }).click();
  const file = await (await download).path();
  assert.ok(file);
  assert.equal((await readFile(file, "utf8")).split("Tres palabras guardadas").length - 1, 5);
  console.log("La aplicación abrió el manuscrito restaurado y exportó los cinco capítulos.");
} finally {
  await browser.close();
  await prisma.$disconnect();
}
