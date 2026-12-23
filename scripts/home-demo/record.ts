/**
 * Graba el recorrido de la portada usando la aplicación de verdad.
 *
 * Abre un estudio desechable, escribe un libro inventado y fotografía cada paso.
 * El puntero no se graba: se anota dónde está y `compose.py` lo dibuja, así el
 * movimiento sale igual de suave en cualquier máquina.
 *
 *   DEMO_BASE_URL=http://127.0.0.1:3100 DEMO_STORAGE=… DEMO_OUT=/tmp/demo \
 *     [DEMO_VIEW=phone] pnpm exec tsx scripts/home-demo/record.ts
 *
 * Solo contra una base de datos de pruebas: lo comprueba antes de empezar.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Locator, type Page } from "@playwright/test";
import { prisma } from "../../packages/database/src/client";
import { assertDisposableDatabase } from "../lib/e2e-database";

const here = import.meta.dirname ?? __dirname;
const out = process.env.DEMO_OUT ?? "/tmp/demo";
/** `phone` graba la versión de teléfono: se lee mejor que un escritorio encogido. */
const phone = process.env.DEMO_VIEW === "phone";
const VIEW = phone ? { width: 420, height: 680 } : { width: 1280, height: 800 };
const story = JSON.parse(readFileSync(path.join(here, "story.json"), "utf8")) as {
  title: string;
  author: string;
  chapters: { title: string; paragraphs: string[] }[];
};

type Step =
  | { kind: "scene"; id: string }
  | { kind: "frame"; file: string; ms: number; cut?: boolean }
  | { kind: "move"; x: number; y: number }
  | { kind: "click" }
  | { kind: "focus"; x: number; y: number; zoom: number };

class Recorder {
  steps: Step[] = [];
  private count = 0;
  constructor(private page: Page) {}

  scene(id: string) {
    this.steps.push({ kind: "scene", id });
  }
  async frame(ms: number, cut = false) {
    const file = `${String(this.count++).padStart(4, "0")}.png`;
    await this.page.screenshot({ path: path.join(out, file), caret: "initial" });
    this.steps.push({ kind: "frame", file, ms, cut });
  }
  /** Acerca la cámara a un punto. En el teléfono no hace falta: ya se lee. */
  focus(x: number, y: number, zoom = 1) {
    if (!phone) this.steps.push({ kind: "focus", x, y, zoom });
  }
  /** Baja o sube hasta que el elemento queda a la vista, solo si no lo estaba. */
  async reveal(target: Locator, at = 0.5, force = false) {
    const box = await target.boundingBox();
    if (!box) return;
    const middle = box.y + Math.min(box.height, VIEW.height) / 2;
    if (!force && middle > 110 && middle < VIEW.height - 90) return;
    await this.scroll(middle - VIEW.height * at, 16);
  }
  /** Elige en un desplegable. La lista del sistema no sale en una captura. */
  async choose(target: Locator, label: string, ms: number) {
    await target.selectOption({ label });
    await this.page.waitForTimeout(600);
    await this.frame(ms);
  }
  tap() {
    this.steps.push({ kind: "click" });
  }
  async point(target: Locator, dx = 0.5, dy = 0.5) {
    const box = await target.boundingBox();
    if (!box) throw new Error("No se ve el elemento al que va el puntero.");
    const x = box.x + box.width * dx,
      y = box.y + box.height * dy;
    this.steps.push({ kind: "move", x, y });
    return { x, y };
  }
  async click(target: Locator, dx = 0.5, dy = 0.5) {
    await this.reveal(target);
    const { x, y } = await this.point(target, dx, dy);
    this.steps.push({ kind: "click" });
    await this.page.mouse.click(x, y);
  }
  async type(text: string, ms = 55) {
    for (const letter of text) {
      await this.page.keyboard.type(letter);
      await this.frame(ms, true);
    }
  }
  /** Desplaza la página en pasos cortos, como una rueda de ratón. */
  async scroll(by: number, steps = 14) {
    for (let i = 1; i <= steps; i += 1) {
      const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
      const delta = by * (ease(i / steps) - ease((i - 1) / steps));
      await this.page.evaluate((y) => window.scrollBy(0, y), Math.round(delta));
      await this.frame(40, true);
    }
  }
}

async function seed(cover: Buffer): Promise<{ bookId: string; sections: string[] }> {
  const user = await prisma.user.findFirstOrThrow({ include: { memberships: true } });
  const workspaceId = user.memberships[0]!.workspaceId;
  await prisma.user.update({ where: { id: user.id }, data: { name: story.author } });
  await prisma.workspace.update({
    where: { id: workspaceId },
    data: { name: `Estudio de ${story.author}` },
  });
  await prisma.book.deleteMany({ where: { workspaceId } });
  const book = await prisma.book.create({
    data: { workspaceId, createdById: user.id, title: story.title, authorName: story.author },
  });
  const sections: string[] = [];
  for (const [index, chapter] of story.chapters.entries()) {
    const row = await prisma.bookSection.create({
      data: {
        bookId: book.id,
        type: "CHAPTER",
        title: chapter.title,
        sortOrder: index,
        wordCount: chapter.paragraphs.join(" ").split(/\s+/u).length,
        content: {
          type: "doc",
          content: chapter.paragraphs.map((text) => ({
            type: "paragraph",
            content: [{ type: "text", text }],
          })),
        },
      },
    });
    sections.push(row.id);
  }
  await prisma.asset.create({
    data: {
      workspaceId,
      provider: "EMBEDDED_JPEG",
      publicId: `demo-${randomUUID()}`,
      secureUrl: `data:image/jpeg;base64,${cover.toString("base64")}`,
      format: "jpg",
      width: 2000,
      height: 3200,
      bookLinks: { create: { bookId: book.id, kind: "COVER_FRONT" } },
    },
  });
  return { bookId: book.id, sections };
}

/** Fotografías sueltas para las secciones de la portada. */
async function stills(page: Page, bookId: string, sections: string[]) {
  const settle = (ms = 1200) => page.waitForTimeout(ms);
  const shot = (name: string, target?: Locator) =>
    (target ?? page).screenshot({ path: path.join(out, `still-${name}.png`) });

  await page.goto(`/planning?book=${bookId}`);
  await page.getByRole("button", { name: "Crear el plan desde mi manuscrito" }).click();
  await settle(2200);
  await page.goto(`/planning?book=${bookId}`);
  await settle();
  await shot("plan");

  await page.goto(`/characters?book=${bookId}`);
  const cast = page.getByRole("region", { name: "Protagonistas", exact: true });
  await settle();
  await page.evaluate((y) => window.scrollBy(0, y - 90), (await cast.boundingBox())!.y);
  await settle(300);
  await shot("reparto");

  await page.goto(`/books/${bookId}/cubierta`);
  await settle(1800);
  await shot("cubierta", page.locator("main svg[role=img], main figure svg").first());

  await page.goto(`/books/${bookId}/preview`);
  await settle(1500);
  // Las barras fijas taparían la página al fotografiarla.
  await page.evaluate(() => {
    for (const node of document.querySelectorAll<HTMLElement>("body *"))
      if (["fixed", "sticky"].includes(getComputedStyle(node).position))
        node.style.visibility = "hidden";
  });
  await shot("pagina-1", page.getByLabel("Página 5", { exact: true }));
  await shot("pagina-2", page.getByLabel("Página 6", { exact: true }));

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page
      .goto(`/characters?book=${bookId}`)
      .then(() => page.getByRole("button", { name: "Exportar biblia (.md)" }).click()),
  ]);
  await download.saveAs(path.join(out, "biblia.md"));

  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`/books/${bookId}/sections/${sections[0]}`);
  await settle();
  await shot("telefono");
}

async function main() {
  assertDisposableDatabase(process.env.DATABASE_URL ?? "");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  const browser = await chromium.launch({
    executablePath: process.env.DEMO_CHROME,
    args: ["--no-sandbox", "--force-color-profile=srgb", "--lang=es"],
    env: { ...(process.env as Record<string, string>), LANGUAGE: "es", LANG: "es_ES.UTF-8" },
  });
  const art = await browser.newPage({
    viewport: { width: 1600, height: 2560 },
    deviceScaleFactor: 1.25,
  });
  await art.goto(pathToFileURL(path.join(here, "cover.html")).href);
  const { bookId, sections } = await seed(await art.screenshot({ type: "jpeg", quality: 86 }));

  const context = await browser.newContext({
    baseURL: process.env.DEMO_BASE_URL ?? "http://127.0.0.1:3100",
    storageState: process.env.DEMO_STORAGE,
    viewport: VIEW,
    deviceScaleFactor: 2,
    hasTouch: phone,
    locale: "es-PE",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const rec = new Recorder(page);
  const settle = (ms = 700) => page.waitForTimeout(ms);
  const button = (name: string | RegExp) => page.getByRole("button", { name }).first();
  const open = async (url: string) => {
    await page.goto(url);
    await settle(1100);
  };

  // Con la barra recogida, las herramientas ocupan toda la pantalla.
  if (!phone) {
    await open("/dashboard");
    await page.locator("header button").first().click();
    await settle();
  }

  // 1 · Escribir
  await open(`/books/${bookId}/sections/${sections[0]}`);
  rec.scene("escribir");
  rec.focus(760, 420, 1);
  await rec.frame(900);
  const last = page.locator(".ProseMirror p").last();
  await last.scrollIntoViewIfNeeded();
  await settle(300);
  await rec.frame(250);
  const end = await last.boundingBox();
  rec.focus(760, Math.min(620, end!.y), 1.18);
  await rec.click(last, 0.7, 0.75);
  await page.keyboard.press("End");
  await rec.frame(250);
  await rec.type(" Faltaba Julián. Siempre faltaba alguien en aquella mesa.", 48);
  await rec.frame(300);
  await rec.click(page.getByRole("button", { name: "Guardar manuscrito", exact: true }));
  await page.locator('.manuscript-editor[data-dirty="false"]').waitFor();
  await settle(500);
  rec.focus(760, 640, 1.18);
  await rec.frame(1300);

  // 2 · Buscar y reemplazar en todo el libro
  await open(`/books/${bookId}/search-replace`);
  rec.scene("reemplazar");
  rec.focus(690, 330, 1);
  await rec.frame(700);
  rec.focus(690, 360, 1.12);
  await rec.click(page.getByLabel("Buscar", { exact: true }), 0.3);
  await rec.type("Clara", 95);
  await rec.click(page.getByLabel("Reemplazar por"), 0.3);
  await rec.type("Lucía", 95);
  await rec.click(page.locator("form").getByRole("button", { name: "Buscar", exact: true }));
  await page.getByText(/coincidencias en \d+ secciones/u).waitFor();
  await settle(300);
  rec.focus(690, 560, 1.05);
  await rec.frame(1500);
  const confirm = page.getByLabel("Entiendo que el cambio afecta a todo el libro.");
  await rec.reveal(confirm, 0.7, true);
  await rec.click(confirm);
  await rec.frame(350);
  await rec.click(button(/^Reemplazar \d+ coincidencias$/u));
  await page.getByText(/^Se reemplazaron/u).waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(300);
  rec.focus(560, 420, 1.15);
  await rec.frame(1700);
  await open(`/books/${bookId}/sections/${sections[0]}`);
  rec.focus(760, 420, 1.12);
  await rec.frame(1900);

  // 3 · Corregir
  await open(`/books/${bookId}/sections/${sections[1]}`);
  rec.scene("corregir");
  rec.focus(780, 380, 1);
  await rec.frame(700);
  if (phone) {
    await rec.click(page.getByText("Mostrar formato", { exact: true }));
    await settle(300);
    await rec.frame(400);
  }
  await rec.click(page.locator("button", { hasText: /^Revisar$/u }).first());
  await page.getByText(/propuestas por revisar/u).waitFor();
  await settle(300);
  rec.focus(790, 460, 1.12);
  await rec.frame(1700);
  await rec.click(
    page.locator(".local-proofreader__item").first().getByText("Aplicar", { exact: true }),
  );
  await settle(300);
  await rec.frame(900);
  await rec.click(
    page.locator(".local-proofreader__item").first().getByText("Aplicar", { exact: true }),
  );
  await settle(300);
  await rec.frame(1500);
  await page.getByRole("button", { name: "Guardar manuscrito", exact: true }).click();
  await page.locator('.manuscript-editor[data-dirty="false"]').waitFor();

  // 4 · Personajes
  await open(`/characters?book=${bookId}`);
  rec.scene("personajes");
  rec.focus(690, 420, 1);
  await rec.frame(600);
  await rec.click(button("Volver a analizar el libro"));
  await page.getByText(/Libro releído/u).waitFor();
  await settle(500);
  await rec.frame(500);
  await rec.reveal(button("Seleccionar todas"), 0.25, true);
  await rec.frame(900);
  await rec.click(button("Seleccionar todas"));
  await settle(150);
  await rec.frame(350);
  await rec.click(button(/^Añadir \d+$/u));
  await page.getByText(/personajes añadidos/u).waitFor();
  await settle(900);
  await rec.frame(700);
  const review = page.getByRole("region", { name: "Repasar el reparto" });
  await rec.click(review.getByRole("button", { name: "Repasar", exact: true }));
  await review
    .getByText(/Papeles propuestos|Vínculos leídos/u)
    .first()
    .waitFor();
  await settle(300);
  await rec.scroll((await review.boundingBox())!.y - 90, 16);
  rec.focus(690, 430, 1.05);
  await rec.frame(2400);

  // 5 · Maquetar
  await open(`/books/${bookId}/layout`);
  await page.evaluate((y) => window.scrollTo(0, y), phone ? 200 : 300);
  await settle(700);
  rec.scene("maquetar");
  rec.focus(690, 430, 1);
  await rec.frame(900);
  const style = page.getByLabel("Estilo editorial");
  await rec.reveal(style);
  await rec.point(style);
  rec.tap();
  for (const name of ["Novela romántica", "Novela de lujo", "Novela"])
    await rec.choose(style, name, phone ? 500 : 850);
  const size = page.getByLabel("Tamaño de página");
  await rec.point(size);
  rec.tap();
  await rec.choose(size, "Digest · 5,5 × 8,5″", 700);
  const spread = async () => {
    await rec.click(button("Pliego"));
    await settle(700);
    await rec.frame(phone ? 2200 : 1200);
  };
  if (!phone) await spread();
  await rec.click(button("Aplicar plantilla"));
  await page.getByText("Plantilla aplicada al libro.").waitFor();
  await settle(400);
  await rec.frame(1000);
  if (phone) {
    await rec.reveal(button("Pliego"), 0.2, true);
    await rec.frame(1100);
    await spread();
  }

  // 6 · Vista previa
  await open(`/books/${bookId}/preview`);
  await settle(1800);
  rec.scene("vista-previa");
  rec.focus(720, 420, 1);
  await rec.frame(700);
  if (!phone) {
    await rec.click(button("Doble página"));
    await settle(1000);
    await rec.frame(800);
  }
  // Se detiene donde el pliego se ve entero, no a media página.
  for (const [index, hold] of [
    [2, 900],
    [5, 1700],
  ] as const) {
    const leaf = page.locator('[aria-label^="Página "]').nth(index);
    const box = await leaf.boundingBox();
    if (box) await rec.scroll(box.y - (phone ? 60 : 118), 24);
    await rec.frame(hold);
  }

  // 7 · Cubierta
  await open(`/books/${bookId}/cubierta`);
  await page.getByLabel("Frase de entrada").fill("El río vuelve siempre.");
  await page
    .getByLabel("Sinopsis")
    .fill(
      "Doce años después de marcharse, Lucía regresa al pueblo donde el agua borró una casa y guardó un secreto. En el bolsillo lleva una carta sin fecha.\n\nUna novela sobre lo que el río se lleva y lo que siempre devuelve.",
    );
  await page.getByText("ISBN y datos editoriales", { exact: true }).click();
  await page.getByText("Lomo y colores", { exact: true }).click();
  await page.getByText("Papel e imprenta", { exact: true }).click();
  await page.getByText("Contraportada", { exact: true }).first().click();
  const isbn = page.getByLabel("ISBN", { exact: true });
  if (phone) await page.evaluate(() => window.scrollTo(0, 270));
  else {
    await isbn.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 260));
  }
  await settle(1200);
  rec.scene("cubierta");
  rec.focus(560, 420, 1);
  await rec.frame(1000);
  await rec.click(isbn, 0.4);
  // Número de muestra de la norma ISBN; no corresponde a un libro real.
  await rec.type("978-3-16-148410-0", 45);
  await settle(700);
  await rec.frame(700);
  const colour = page.getByLabel("Color de fondo");
  await rec.reveal(colour, 0.55);
  await rec.point(colour);
  rec.tap();
  await colour.fill("#0f4144");
  await settle(600);
  await rec.frame(phone ? 500 : 1100);
  const pages = page.getByLabel("Páginas del interior");
  await rec.click(pages, 0.3);
  await pages.fill("240");
  await pages.blur();
  await settle(900);
  rec.focus(470, 400, 1.2);
  if (phone) {
    await rec.frame(400);
    const top = await page.evaluate(() => window.scrollY);
    await rec.scroll(270 - top, 26);
  }
  await rec.frame(2600);

  // 8 · Exportar
  await open(`/books/${bookId}/export`);
  await page.evaluate(() => window.scrollTo(0, 150));
  if (phone) await page.getByLabel("Formato de salida").scrollIntoViewIfNeeded();
  await settle(400);
  rec.scene("exportar");
  rec.focus(820, 420, 1);
  await rec.frame(800);
  const format = page.getByLabel("Formato de salida");
  await rec.reveal(format);
  await rec.point(format);
  rec.tap();
  for (const label of ["EPUB 3", "DOCX", "PDF de imprenta"]) {
    const option = (await format.locator("option").allTextContents()).find((t) =>
      t.startsWith(label),
    );
    if (!option) continue;
    await format.selectOption({ label: option });
    await settle(250);
    await rec.frame(650);
  }
  await rec.click(button(/^Generar/u));
  await page.getByText("Archivo listo").waitFor({ timeout: 60_000 });
  await settle(700);
  await rec.frame(500);
  const download = page
    .getByRole("link", { name: /^Descargar/u })
    .or(button(/^Descargar/u))
    .first();
  await rec.reveal(download, 0.6, true);
  await rec.point(download);
  rec.focus(860, 460, 1.12);
  await rec.frame(2600);

  if (!phone) await stills(page, bookId, sections);

  writeFileSync(path.join(out, "steps.json"), JSON.stringify(rec.steps));
  await browser.close();
  await prisma.$disconnect();
  process.stdout.write(`${rec.steps.length} pasos en ${out}\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${String(error)}\n`);
  process.exit(1);
});
