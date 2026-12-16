import { randomBytes, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { buildZip } from "../../packages/export-engine/src/zip";

const MB = 1024 * 1024;

test("importa un libro de más de 10 MB sin recortarlo", async ({ page }) => {
  const title = `Libro con fotos ${randomUUID()}`;
  const paragraph = (text: string, heading = false) =>
    `<w:p>${heading ? '<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>' : ""}<w:r><w:t>${text}</w:t></w:r></w:p>`;
  const xml = `<w:document xmlns:w="urn:w"><w:body>${paragraph("Capítulo 1", true)}${paragraph("Principio.")}${paragraph("Capítulo 2", true)}${paragraph("El final llegó entero.")}</w:body></w:document>`;
  const data = buildZip(
    [
      // Ruido, como una foto: no se comprime. El texto va al final del archivo.
      ...Array.from({ length: 7 }, (_, index) => ({
        name: `word/media/foto${index}.jpg`,
        data: new Uint8Array(randomBytes(2 * MB)),
      })),
      { name: "word/document.xml", data: new TextEncoder().encode(xml) },
    ],
    new Date("2026-01-01T00:00:00Z"),
  );
  expect(data.length).toBeGreaterThan(13 * MB);

  await page.goto("/books/import");
  await page.getByLabel("Archivo del libro", { exact: true }).setInputFiles({
    name: "fotos.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: Buffer.from(data),
  });
  await page.getByRole("button", { name: "Analizar archivo", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Revisar importación" })).toBeVisible();
  await page.getByLabel("Título del libro", { exact: true }).fill(title);
  await page.getByLabel("Autoría", { exact: true }).fill("Ana Autora");
  await page.getByRole("button", { name: "Confirmar e importar libro" }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await page.getByRole("link", { name: /Capítulo · Capítulo 2/u }).click();
  await expect(page.locator(".ProseMirror")).toContainText("El final llegó entero.");
});

test("sin sesión, un envío grande se rechaza; un formulario normal, no", async ({ playwright }) => {
  const anonymous = await playwright.request.newContext({
    baseURL: test.info().project.use.baseURL!,
    storageState: { cookies: [], origins: [] },
    extraHTTPHeaders: { cookie: "escribiendo_session=inventada" },
  });
  const post = (path: string, bytes: number) =>
    anonymous.post(path, { data: Buffer.alloc(bytes), maxRedirects: 0 }).then(
      (response) => response.status(),
      // El servidor cierra la conexión sin leer el resto.
      () => "cortado",
    );

  expect([401, "cortado"]).toContain(await post("/books/import", 12 * MB));
  expect([401, "cortado"]).toContain(await post("/login", 1 * MB));
  expect([413, "cortado"]).toContain(await post("/login", 12 * MB));
  expect([401, 413]).not.toContain(await post("/login", 2_000));
  await anonymous.dispose();
});

test("con la sesión caducada, un capítulo grande avisa y no se pierde", async ({
  page,
  context,
}) => {
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(`Sesión ${randomUUID()}`);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear y empezar a escribir" }).click();
  const editor = page.locator(".ProseMirror");
  await expect(editor).toHaveAttribute("contenteditable", "true");

  const cookies = await context.cookies();
  await context.clearCookies();
  await editor.fill("palabra ".repeat(20_000));
  await page.getByRole("button", { name: "Guardar manuscrito" }).click();
  await expect(page.getByText(/Tu sesión ha caducado/u).first()).toBeVisible();

  // Al volver a entrar, el mismo texto se guarda.
  await context.addCookies(cookies);
  await page.getByRole("button", { name: "Guardar manuscrito" }).click();
  await expect(page.getByText("Guardado en el servidor.")).toBeVisible();
});
