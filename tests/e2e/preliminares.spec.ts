import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("la portada y los créditos se editan en el manuscrito y el logo llega al PDF", async ({
  page,
}) => {
  test.setTimeout(90000);
  const title = "La noche " + randomUUID().slice(0, 8);
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  const url = page.url();
  await page.getByLabel("Título de la sección").fill("El regreso");
  await page.getByLabel("Tipo").selectOption("CHAPTER");
  await page.getByRole("button", { name: "Añadir sección" }).click();
  await expect(page.locator(".ProseMirror")).toBeEditable();
  await page
    .locator('.ProseMirror[contenteditable="true"]')
    .fill("El río crecía en silencio bajo el puente.");
  await page.getByRole("button", { name: "Guardar manuscrito" }).click();
  await expect(page.locator(".manuscript-editor")).toHaveAttribute("data-dirty", "false");
  const nav = page.locator("#studio-manuscript-navigation");
  await nav.getByRole("link", { name: "Portada interior", exact: true }).click();
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue(title);
  await expect(page.getByLabel("Autor o seudónimo")).toHaveValue("Ana Torres");
  await page.getByLabel("Sello editorial").fill("Editora del Sur");
  const logo = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.height = canvas.width = 144;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#075454";
    ctx.fillRect(20, 20, 104, 104);
    return canvas.toDataURL().split(",")[1]!;
  });
  const file = page.getByLabel("Archivo del logotipo");
  await file.setInputFiles({
    name: "roto.png",
    mimeType: "image/png",
    buffer: Buffer.from("invalido"),
  });
  await expect(page.getByText("No se pudo leer el logotipo.")).toBeVisible();
  await file.setInputFiles({
    name: "sello.png",
    mimeType: "image/png",
    buffer: Buffer.from(logo, "base64"),
  });
  await page.getByLabel("Tamaño del logotipo").selectOption("36");
  const save = page.getByRole("button", { name: "Guardar portada interior" });
  await save.click();
  const done = page.getByText("Guardado", { exact: true });
  await expect(done).toBeVisible();
  await nav.getByRole("link", { name: "Página legal", exact: true }).click();
  await expect(nav).toBeVisible();
  await page.getByLabel("Editorial", { exact: true }).fill("Editora del Sur");
  await page.getByLabel("Depósito Legal N°").fill("1234-00001");
  await page.getByRole("button", { name: "Guardar y usar esta página" }).click();
  await expect(done).toBeVisible();
  await nav.getByRole("link", { name: "Portada interior", exact: true }).click();
  await expect(page).toHaveURL(/\/sections\/[^/]+$/u);
  const section = page.url();
  await page.reload();
  await expect(page.getByLabel("Tamaño del logotipo")).toHaveValue("36");
  await expect(page.getByLabel("Sello editorial")).toHaveValue("Editora del Sur");
  await expect(page.locator(".title-logo")).toHaveAttribute("src", /^data:image\/jpeg;base64,/);
  await nav.getByRole("link", { name: "Página legal", exact: true }).click();
  await expect(page).toHaveURL(/\/sections\/[^/]+$/u);
  await expect(page.getByLabel("Depósito Legal N°")).toHaveValue("1234-00001");
  await expect(nav).toBeVisible();
  await page.goto(url + "/layout");
  await page.getByLabel("Estilo editorial").selectOption({ label: "Novela (versión moderna)" });
  await page.getByRole("button", { name: "Guardar y exportar" }).click();
  await page.getByLabel("Formato de salida").selectOption({ label: "PDF digital" });
  await page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "PDF digital", exact: true }) })
    .getByRole("button", { name: "Generar" })
    .click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Descargar", exact: true }).first().click(),
  ]);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  expect(Buffer.concat(chunks).toString("latin1")).toMatch(/\/Subtype\s*\/Image\b/u);
  await page.goto(section);
  await page.setViewportSize({ width: 360, height: 780 });
  await expect(page.locator(".title-logo")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(361);
  await page.getByRole("button", { name: "Quitar logotipo" }).click();
  await save.click();
  await expect(done).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Subir logotipo" })).toBeVisible();
  await expect(page.locator(".title-logo")).toHaveCount(0);
});

test("la primera portada creada desde la ficha precede al capítulo y conserva los cambios al cancelar la salida", async ({
  page,
}) => {
  const title = "Última lluvia " + randomUUID().slice(0, 8);
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Luz Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  const url = page.url();
  await page.getByLabel("Título de la sección").fill("El viaje");
  await page.getByLabel("Tipo").selectOption("CHAPTER");
  await page.getByRole("button", { name: "Añadir sección" }).click();
  await expect(page.locator(".ProseMirror")).toBeEditable();
  await page.goto(url);
  await page.getByLabel("Título de la sección").fill("Portada interior");
  await page.getByLabel("Tipo").selectOption({ label: "Portada interior" });
  await page.getByRole("button", { name: "Añadir sección" }).click();
  const input = page.getByLabel("Título", { exact: true });
  await expect(input).toHaveValue(title);
  await input.fill("Título alternativo");
  await expect(page.locator(".title-paper strong")).toHaveText("Título alternativo");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("link", { name: "Página legal", exact: true }).click();
  await expect(input).toHaveValue("Título alternativo");
  await page.getByRole("button", { name: "Guardar portada interior" }).click();
  await expect(page.getByText("Guardado", { exact: true })).toBeVisible();
  await page.goto(url);
  const sections = page
    .locator('main li a[href*="/sections/"]')
    .filter({ hasText: /Portada interior|El viaje/u });
  await expect(sections.first()).toContainText("Portada interior");
  await expect(sections.nth(1)).toContainText("El viaje");
});

test("los cinco preliminares aparecen al crear y se guardan en orden aunque se completen al revés", async ({
  page,
}) => {
  test.setTimeout(90000);
  const title = "La ciudad y el mar " + randomUUID().slice(0, 8);
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  const parts = [
    "Portada interior",
    "Página legal",
    "Portadilla editorial",
    "Dedicatoria",
    "Prólogo",
  ];
  const first = page.getByRole("navigation", { name: "Preliminares" });
  await expect(first.getByRole("link")).toHaveText(parts);
  await first.getByText("Portadilla editorial").click();
  const nav = page.locator("#studio-manuscript-navigation");
  await expect(page.getByLabel("Autor o seudónimo")).toHaveCount(0);
  await page.getByLabel("Editorial · Ciudad y año").fill("Sur · Lima 2026");
  await page.getByText("Tipografía del título").click();
  await page.getByLabel("Tamaño del título").selectOption("28");
  await page.getByLabel("Estilo del título").selectOption("bold");
  await page.getByRole("button", { name: "Guardar portadilla" }).click();
  await expect(page.getByText("Guardado", { exact: true })).toBeVisible();
  await nav.getByText("Página legal", { exact: true }).click();
  for (const [name, v] of [
    ["Edición", "2.ª edición"],
    ["Mes", "febrero"],
    ["Año", "2026"],
  ] as const)
    await page.getByRole("combobox", { name, exact: true }).selectOption(v);
  await page.getByRole("button", { name: "Guardar y usar esta página" }).click();
  await expect(page.getByText("Guardado", { exact: true })).toBeVisible();
  await nav.getByRole("link", { name: "Portadilla editorial", exact: true }).click();
  await page.getByText("Tipografía del título").click();
  await expect(page.getByLabel("Tamaño del título")).toHaveValue("28");
  await expect(page.locator(".title-paper small")).toHaveText("Sur · Lima 2026");
  await nav.getByText("Página legal", { exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Año", exact: true })).toHaveValue("2026");
  await expect(page.getByRole("combobox", { name: "Mes", exact: true })).toHaveValue("febrero");
  await expect(page.getByRole("combobox", { name: "Edición", exact: true })).toHaveValue(
    "2.ª edición",
  );
  await expect(nav.locator(".studio-section-group").first()).toContainText(
    /Portada interior.*Página legal.*Portadilla editorial.*Dedicatoria.*Prólogo/su,
  );
});

test("preliminares con vista en vivo, ampliación y categorías de color", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const title = "El cielo del valle " + randomUUID().slice(0, 6);
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  await page.getByRole("navigation", { name: "Preliminares" }).getByText("Página legal").click();
  const nav = page.locator("#studio-manuscript-navigation");
  const proof = page.locator(".matter-sticky .matter-paper");
  await page.getByLabel("Editorial", { exact: true }).fill("Ediciones del Valle");
  await page.getByLabel("Depósito Legal N°").fill("2026-00258");
  await page.getByRole("combobox", { name: "Año", exact: true }).selectOption("2026");
  await expect(proof).toContainText("Ediciones del Valle");
  await expect(proof).toContainText("2026-00258");
  const colors = await nav
    .locator(".section-mark")
    .evaluateAll((list) => list.map((el) => getComputedStyle(el).backgroundColor));
  expect(new Set(colors).size).toBeGreaterThanOrEqual(4);
  await page.screenshot({ path: info.outputPath("legal.png") });
  await page.getByRole("button", { name: "Ampliar", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText(title);
  await expect(page.getByRole("button", { name: "Cerrar diálogo" })).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Guardar y usar esta página" }).click();
  await expect(page.getByText("Guardado", { exact: true })).toBeVisible();
  await nav.getByRole("link", { name: "Dedicatoria", exact: true }).click();
  await page.getByLabel("Tu dedicatoria").fill("Para mi familia,\npor creer en mí.");
  await expect(proof).toContainText("por creer en mí.");
  await page.getByLabel("Incluir en la exportación").uncheck();
  await expect(page.locator(".matter-sample")).toContainText("Fuera de la exportación");
  await page.evaluate(() => (document.documentElement.dataset.theme = "dark"));
  await page.screenshot({ path: info.outputPath("dedicatoria.png") });
  await page.setViewportSize({ width: 360, height: 780 });
  await expect(proof).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(361);
  await page.screenshot({ path: info.outputPath("movil.png"), fullPage: true });
});
