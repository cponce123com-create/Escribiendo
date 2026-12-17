import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { prisma } from "../../packages/database/src/client";
import { assertDisposableDatabase } from "../../scripts/lib/e2e-database";

/**
 * Barrido de geometría.
 *
 * Los fallos de maqueta (texto a una letra por línea, páginas más anchas que el
 * móvil, barras llenas al recargar) no rompen ninguna acción y por eso se
 * escapaban. Aquí se miden sobre la página ya pintada, con un libro en partes.
 */
async function seed(page: Page): Promise<string> {
  assertDisposableDatabase(process.env.DATABASE_URL ?? "");
  const title = `Geometría ${randomUUID().slice(0, 8)}`;
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const bookId = new URL(page.url()).pathname.split("/")[2]!;
  const content = {
    type: "doc",
    content: Array.from({ length: 6 }, () => ({
      type: "paragraph",
      content: [{ type: "text", text: "El río bajaba crecido y nadie quiso cruzarlo. ".repeat(9) }],
    })),
  };
  for (let part = 0; part < 2; part += 1) {
    const { id: parentId } = await prisma.bookSection.create({
      data: {
        bookId,
        type: "PART",
        title: `PARTE ${part + 1}: La ausencia que ocupa todas las habitaciones de la casa`,
        content: { type: "doc", content: [{ type: "paragraph" }] },
        sortOrder: part,
      },
    });
    for (let chapter = 0; chapter < 2; chapter += 1) {
      const number = part * 2 + chapter + 1;
      await prisma.bookSection.create({
        data: {
          bookId,
          parentId,
          type: "CHAPTER",
          title: `Capítulo ${number}: LOS RECUERDOS TAMBIÉN INTERRUMPEN`,
          content,
          wordCount: 486,
          sortOrder: chapter,
        },
      });
    }
  }
  return bookId;
}

/** Texto en columnas de una letra y páginas más anchas que la pantalla. */
async function geometry(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth + 1)
      problems.push(`página de ${document.documentElement.scrollWidth}px en ${innerWidth}px`);
    for (const element of document.querySelectorAll<HTMLElement>("main *")) {
      if (element.closest("svg,[aria-hidden=true],.sr-only,details:not([open]) > :not(summary)"))
        continue;
      const text = [...element.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent?.trim() ?? "")
        .join(" ");
      const { width, height } = element.getBoundingClientRect();
      if (text.length > 14 && width > 1 && width < 40 && height > width * 2.5)
        problems.push(`«${text.slice(0, 30)}» en ${Math.round(width)}×${Math.round(height)}px`);
    }
    return problems;
  });
}

test("ninguna pantalla del libro aplasta el texto ni desborda el ancho", async ({ page }) => {
  test.setTimeout(150_000);
  const bookId = await seed(page);
  const book = `/books/${bookId}`;
  const routes = [
    book,
    `${book}/layout`,
    `${book}/edicion`,
    `${book}/export`,
    `${book}/cubierta`,
    `${book}/continuity`,
    `${book}/laboratorio`,
    `/characters?book=${bookId}`,
    `/planning?book=${bookId}`,
    "/books",
    "/dashboard",
  ];
  for (const route of routes) {
    await page.goto(route);
    for (const width of [1600, 1280, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() =>
        document.querySelectorAll("main details").forEach((item) => item.setAttribute("open", "")),
      );
      await expect
        .poll(() => geometry(page), { message: `${route} a ${width}px`, timeout: 4000 })
        .toEqual([]);
    }
  }
});

test("los capítulos se enumeran en orden de lectura dentro de sus partes", async ({ page }) => {
  const bookId = await seed(page);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(`/books/${bookId}/layout`);
  const chapters = page.getByRole("group", { name: "Capítulos de muestra" }).getByRole("button");
  await expect(chapters).toHaveText([/^Capítulo 1/, /^Capítulo 2/, /^Capítulo 3/, /^Capítulo 4/]);
  await expect(chapters.first()).toHaveAttribute("aria-pressed", "true");
  await page.goto(`/books/${bookId}/continuity`);
  await expect(page.getByText(/^1\. Capítulo/)).toBeVisible();
  await expect(page.getByText("0 / 4", { exact: true })).toBeVisible();
});

test("al recargar se conservan las medidas que envía el servidor", async ({ page }) => {
  const bookId = await seed(page);
  for (const route of [
    `/books/${bookId}`,
    `/books/${bookId}/edicion`,
    `/books/${bookId}/analysis`,
    `/planning?book=${bookId}`,
    "/stats",
  ]) {
    await page.goto(route);
    await page.waitForLoadState("load");
    const dropped = await page.evaluate(
      () =>
        [...document.querySelectorAll<HTMLElement>("body [style]")].filter(
          (element) => element.getAttribute("style")?.trim() && element.style.length === 0,
        ).length,
    );
    expect(dropped, route).toBe(0);
  }
});
