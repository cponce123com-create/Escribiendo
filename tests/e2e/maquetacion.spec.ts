import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { prisma } from "../../packages/database/src/client";
import { auditar, resume } from "./support/axe";

/**
 * Maquetación: plantillas con geometría predeterminada, perfiles avanzados,
 * vista previa paginada y diagnóstico de composición.
 *
 * El archivo es autocontenido: crea su propio libro y su propia sección, de
 * modo que pueda ejecutarse en solitario. Se llama «maquetacion» y no
 * «layout» porque los archivos se ejecutan por orden alfabético y el de la
 * biblioteca necesita empezar con la biblioteca vacía.
 */
test.describe.configure({ mode: "serial" });

const BOOK_TITLE = `Manual de maquetación ${randomUUID()}`;
const PROFILE_TITLE = `A5 de trabajo ${randomUUID()}`;
const RENAMED_PROFILE_TITLE = `A5 revisado ${randomUUID()}`;
const SECTION_TITLE = "Capítulo de prueba";

/** Abre la maquetación del libro creado por la primera prueba. */
async function openLayout(page: Page): Promise<void> {
  await page.goto("/books");
  await page.getByRole("link", { name: BOOK_TITLE }).click();
  await page
    .getByRole("navigation", { name: "Etapas del libro" })
    .getByRole("link", { name: "Maquetación" })
    .click();
  await expect(page.getByRole("heading", { name: "Maquetación" })).toBeVisible();
}

/** Abre el bloque de perfiles si está cerrado. */
async function openAdvancedProfiles(page: Page): Promise<void> {
  const details = page
    .locator("details")
    .filter({ has: page.getByRole("heading", { name: "Perfiles de página" }) });

  if ((await details.getAttribute("open")) === null) {
    await details.locator("> summary").click();
  }

  await expect(page.getByRole("link", { name: "Nuevo perfil" })).toBeVisible();
}

test.describe("Maquetación", () => {
  test("se crea un libro y una sección para maquetar", async ({ page }) => {
    await page.goto("/books/new");

    await page.getByLabel("Título", { exact: true }).fill(BOOK_TITLE);
    await page.getByLabel("Autoría").fill("Ana Torres");
    await page.getByRole("button", { name: "Crear libro" }).click();

    await expect(page.getByRole("heading", { name: BOOK_TITLE })).toBeVisible();

    await page.getByLabel("Título de la sección").fill(SECTION_TITLE);
    await page.getByLabel("Tipo").selectOption("CHAPTER");
    await page.getByRole("button", { name: "Añadir sección" }).click();

    await expect(page.getByRole("heading", { name: SECTION_TITLE })).toBeVisible();
  });

  test("el tamaño se adapta al estilo y permite cambiarlo en móvil", async ({ page }) => {
    await openLayout(page);

    await expect(page.getByRole("heading", { name: "Elige una plantilla" })).toBeVisible();
    await page.setViewportSize({ width: 360, height: 780 });
    const style = page.getByLabel("Estilo editorial");
    await expect(style.locator("option:checked")).toHaveText("Novela");
    await style.selectOption({ label: "Novela (versión moderna)" });
    const size = page.getByLabel("Tamaño de página");
    await size.selectOption("POCKET");
    await expect(page.getByText("107.95 × 174.5 mm", { exact: true })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Aplica los cambios" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    await expect(page.getByRole("button", { name: "Aplicar plantilla" })).toBeVisible();

    // La geometría no se pide en el flujo principal.
    await expect(page.getByLabel("Perfil de página")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Aplicar maqueta" })).toHaveCount(0);

    // Los perfiles siguen disponibles, pero como ajuste avanzado cerrado.
    await expect(page.getByText("Ajustes avanzados", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Nuevo perfil" })).not.toBeVisible();
  });

  test("un perfil de página se crea con su geometría en los ajustes avanzados", async ({
    page,
  }) => {
    await openLayout(page);
    await openAdvancedProfiles(page);

    await page.getByRole("link", { name: "Nuevo perfil" }).click();

    await expect(page.getByRole("heading", { name: "Nuevo perfil de página" })).toBeVisible();

    await page.getByLabel("Nombre del perfil").fill(PROFILE_TITLE);
    await page.getByLabel("Formato").selectOption("A5");
    await page.getByLabel("Margen superior").fill("20");
    await page.getByLabel("Margen inferior").fill("20");
    await page.getByLabel("Margen interior").fill("18");
    await page.getByLabel("Margen exterior").fill("14");
    await page.getByLabel("Distancia del encabezado").fill("10");
    await page.getByLabel("Distancia del pie").fill("10");
    await page.getByRole("button", { name: "Crear perfil" }).click();

    await expect(page.getByText("Perfil de página guardado.")).toBeVisible();

    await openAdvancedProfiles(page);
    await expect(page.getByRole("heading", { name: PROFILE_TITLE })).toBeVisible();
  });

  test("una geometría imposible se rechaza con un motivo claro", async ({ page }) => {
    await openLayout(page);
    await openAdvancedProfiles(page);

    await page.getByRole("link", { name: "Nuevo perfil" }).click();

    await page.getByLabel("Nombre del perfil").fill("Perfil imposible");
    await page.getByLabel("Ancho de página").fill("148");
    await page.getByLabel("Alto de página").fill("210");
    // Los márgenes laterales se comen toda la caja de texto.
    await page.getByLabel("Margen superior").fill("20");
    await page.getByLabel("Margen inferior").fill("20");
    await page.getByLabel("Margen interior").fill("100");
    await page.getByLabel("Margen exterior").fill("100");
    await page.getByRole("button", { name: "Crear perfil" }).click();

    await expect(
      page.getByRole("alert").filter({ hasText: "consumen todo el ancho" }),
    ).toBeVisible();
  });

  test("el perfil creado se puede editar", async ({ page }) => {
    await openLayout(page);
    await openAdvancedProfiles(page);

    // La lista puede contener más de un perfil: se busca el propio.
    await page
      .getByRole("listitem")
      .filter({ hasText: PROFILE_TITLE })
      .getByRole("link", { name: "Editar" })
      .click();

    await expect(page.getByRole("heading", { name: PROFILE_TITLE })).toBeVisible();

    await page.getByLabel("Nombre del perfil").fill(RENAMED_PROFILE_TITLE);
    await page.getByRole("button", { name: "Guardar cambios" }).click();

    await expect(page.getByText("Perfil de página actualizado.")).toBeVisible();
  });

  test("se aplica la plantilla al libro", async ({ page }) => {
    await openLayout(page);

    await page.getByLabel("Estilo editorial").selectOption({ label: "Novela" });
    await page.getByRole("button", { name: "Aplicar plantilla" }).click();

    await expect(page.getByText("Plantilla aplicada al libro.")).toBeVisible();
    await expect(page.getByText(/La edición actual usa la plantilla «Novela»/)).toBeVisible();
  });

  test("la vista previa paginada compone las páginas del manuscrito", async ({ page }) => {
    // Se escribe algo en la sección para que haya páginas que componer.
    await page.goto("/books");
    await page.getByRole("link", { name: BOOK_TITLE }).click();
    await page.getByRole("link", { name: SECTION_TITLE }).click();

    const editor = page.locator(".ProseMirror");
    await editor.click();
    await page.keyboard.type(
      "El velo de la tarde caía sobre la plaza mientras el reloj de la iglesia marcaba las siete y media de la tarde.",
    );
    await page.getByRole("button", { name: "Guardar manuscrito" }).click();
    await expect(page.getByText("Guardado en el servidor.")).toBeVisible();

    await openLayout(page);
    await page.getByRole("link", { name: "Ver la vista previa paginada" }).click();

    await expect(page.getByRole("heading", { name: "Vista previa paginada" })).toBeVisible();
    await expect(page.getByText("página", { exact: false }).first()).toBeVisible();
    await expect(page.getByText(/con la plantilla «Novela»/)).toBeVisible();
    await expect(page.getByRole("heading", { name: /composición/i })).toBeVisible();
    // Las fuentes están en el repositorio: la vista previa debe usar las
    // métricas reales, no el modelo aproximado de anchos medios.
    await expect(page.getByText(/métricas reales de la fuente/)).toBeVisible();
    await page.setViewportSize({ width: 360, height: 780 });
    await page.getByRole("button", { name: "Ver al 100 %" }).click();
    await page.getByRole("button", { name: "Ajustar al ancho" }).click();
    await expect
      .poll(() =>
        page
          .getByRole("region", { name: "páginas", exact: true })
          .evaluate((el) => el.scrollWidth - el.clientWidth),
      )
      .toBeLessThanOrEqual(1);
    await page.getByRole("link", { name: "Siguiente: exportar" }).click();
    await expect(page.getByRole("heading", { name: "Exportación" })).toBeVisible();
    await page.getByRole("link", { name: "Revisar vista previa" }).click();
    await expect(page.getByRole("heading", { name: "Vista previa paginada" })).toBeVisible();
  });

  test("la vista previa no esconde el final del capítulo anterior", async ({ page }) => {
    // Un capítulo que llena varias páginas: al abrir el capítulo siguiente
    // hay que cerrar la página en curso **con su contenido**. Antes esa
    // página se marcaba en blanco y la vista previa ocultaba el texto, aunque
    // el PDF lo dibujara.
    await page.goto("/books");
    await page.getByRole("link", { name: BOOK_TITLE }).click();
    await page.getByRole("link", { name: SECTION_TITLE }).click();

    const editor = page.locator(".ProseMirror");
    await editor.click();
    await page.keyboard.insertText(
      `${"El velo de la tarde caía sobre la plaza mientras el reloj marcaba las siete. ".repeat(120)}FINALDELCAPITULO`,
    );
    await page.getByRole("button", { name: "Guardar manuscrito" }).click();
    await expect(page.getByText("Guardado en el servidor.")).toBeVisible();

    // Un segundo capítulo, que obliga a cerrar la página en curso.
    await page.goto("/books");
    await page.getByRole("link", { name: BOOK_TITLE }).click();
    await page.getByLabel("Título de la sección").fill("Segundo capítulo");
    await page.getByLabel("Tipo").selectOption("CHAPTER");
    await page.getByRole("button", { name: "Añadir sección" }).click();
    await expect(page.getByRole("heading", { name: "Segundo capítulo" })).toBeVisible();

    await openLayout(page);
    await page.getByRole("link", { name: "Ver la vista previa paginada" }).click();

    await expect(page.getByRole("heading", { name: "Vista previa paginada" })).toBeVisible();
    // El final del primer capítulo se ve: es el texto de la página que se
    // cierra al abrir el capítulo siguiente.
    await expect(page.getByText("FINALDELCAPITULO").first()).toBeVisible();
  });

  test("la vista previa muestra el folio y el encabezado de página", async ({ page }) => {
    await openLayout(page);
    await page.getByRole("link", { name: "Ver la vista previa paginada" }).click();

    await expect(page.getByRole("heading", { name: "Vista previa paginada" })).toBeVisible();
    await expect(page.getByText(/folio 1/)).toBeVisible();
    await expect(
      page.getByRole("region", { name: "páginas", exact: true }).getByText(SECTION_TITLE).first(),
    ).toBeVisible();
  });

  test("la vista previa no tiene infracciones de accesibilidad graves", async ({ page }) => {
    await openLayout(page);
    await page.getByRole("link", { name: "Ver la vista previa paginada" }).click();

    await expect(page.getByRole("heading", { name: "Vista previa paginada" })).toBeVisible();

    const resultado = await auditar(page);

    expect(resume(resultado.graves, "vista previa")).toEqual([]);
  });

  test("la página se dibuja a escala real y respeta los márgenes", async ({ page }) => {
    await openLayout(page);
    await page.getByRole("link", { name: "Ver la vista previa paginada" }).click();

    await expect(page.getByRole("heading", { name: "Vista previa paginada" })).toBeVisible();

    // La navegación interna y una carga directa pasan por renderizados distintos.
    const sheet = page.locator('[aria-label="Página 1"]');
    await expect(sheet).toBeVisible();
    const initialSize = await sheet.boundingBox();
    await page.reload();
    await expect(sheet).toBeVisible();
    const reloadedSize = await sheet.boundingBox();
    expect(reloadedSize?.width).toBeCloseTo(initialSize!.width, 0);
    expect(reloadedSize?.height).toBeCloseTo(initialSize!.height, 0);

    const medida = await page.evaluate(() => {
      const hoja = document.querySelector<HTMLElement>('[aria-label="Página 1"]');

      if (!hoja) {
        return null;
      }

      const cajaHoja = hoja.getBoundingClientRect();
      const texto = hoja.querySelector<HTMLElement>("[data-page-text]");
      const cajaTexto = texto?.getBoundingClientRect();
      const encabezado = Array.from(
        document.querySelectorAll<HTMLElement>("[data-page-running-head]"),
      ).find((elemento) => elemento.textContent?.includes("Capítulo de prueba"));
      const cajaEncabezado = encabezado?.getBoundingClientRect();
      const hojaEncabezado = encabezado?.closest<HTMLElement>('[aria-label^="Página "]');
      const cajaHojaEncabezado = hojaEncabezado?.getBoundingClientRect();
      // Los preliminares automáticos preceden al capítulo: Página 1 es
      // la página legal. Localizamos la apertura por su título compuesto.
      const tituloCapitulo = Array.from(
        document.querySelectorAll<HTMLElement>(
          '[data-block-kind="title"], [data-block-kind="chapterTitle"]',
        ),
      ).find((elemento) => elemento.textContent?.trim() === "Capítulo de prueba");
      const apertura = tituloCapitulo?.closest<HTMLElement>('[aria-label^="Página "]');
      const encabezadoEnApertura = apertura?.querySelector("[data-page-running-head]");

      return {
        ancho: cajaHoja.width,
        alto: cajaHoja.height,
        texto: cajaTexto
          ? {
              arriba: cajaTexto.top - cajaHoja.top,
              ancho: cajaTexto.width,
            }
          : null,
        encabezado:
          cajaEncabezado && cajaHojaEncabezado
            ? {
                arriba:
                  cajaEncabezado.top - cajaHojaEncabezado.top - (hojaEncabezado?.clientTop ?? 0),
              }
            : null,
        aperturaEncontrada: Boolean(apertura),
        encabezadoEnApertura: Boolean(encabezadoEnApertura),
      };
    });

    expect(medida).not.toBeNull();

    // Un milímetro del perfil es un milímetro en pantalla (96 dpi), con un
    // píxel de tolerancia por el borde de la hoja.
    const pxPorMm = 96 / 25.4;
    const tolerancia = 1.5;

    expect(Math.abs((medida?.ancho ?? 0) - 148 * pxPorMm)).toBeLessThanOrEqual(tolerancia);
    expect(Math.abs((medida?.alto ?? 0) - 210 * pxPorMm)).toBeLessThanOrEqual(tolerancia);

    expect(medida?.texto).not.toBeNull();
    // Margen superior de 20 mm y ancho del área de texto: 148 − 18 − 14.
    expect(Math.abs((medida?.texto?.arriba ?? 0) - 20 * pxPorMm)).toBeLessThanOrEqual(tolerancia);
    expect(Math.abs((medida?.texto?.ancho ?? 0) - (148 - 18 - 14) * pxPorMm)).toBeLessThanOrEqual(
      tolerancia,
    );

    // El encabezado de página está a 10 mm del borde superior en las páginas
    // de continuación. La página que abre capítulo no lo repite.
    expect(medida?.encabezado).not.toBeNull();
    expect(Math.abs((medida?.encabezado?.arriba ?? 0) - 10 * pxPorMm)).toBeLessThanOrEqual(
      tolerancia,
    );
    expect(medida?.aperturaEncontrada).toBe(true);
    expect(medida?.encabezadoEnApertura).toBe(false);
  });

  test("el título editorial se renombra y muestra tipo y número", async ({ page }) => {
    await page.goto("/books");
    await page.getByRole("link", { name: BOOK_TITLE }).click();
    await page.getByRole("link", { name: SECTION_TITLE }).click();

    await page.getByRole("tab", { name: "Detalles", exact: true }).click();
    await page.getByLabel("Título en el libro").fill("El despertar");
    const reopen = page.getByRole("button", { name: "Mostrar panel editorial", exact: true });
    if (await reopen.isVisible()) await reopen.click();
    await page.getByRole("tab", { name: "Detalles", exact: true }).click();
    await page.getByLabel("Tipo de sección", { exact: true }).check();
    await page.getByLabel("Número", { exact: true }).check();
    await page.getByRole("button", { name: "Guardar título" }).click();

    await expect(page.getByText(/Titulo actualizado/)).toBeVisible();

    await openLayout(page);
    await page.getByRole("link", { name: "Ver la vista previa paginada" }).click();

    await expect(page.getByRole("heading", { name: "Vista previa paginada" })).toBeVisible();
    await expect(page.getByText("Capítulo 1 — El despertar").first()).toBeVisible();
  });

  test("ocultar el título no rompe el índice ni el encabezado", async ({ page }) => {
    await page.goto("/books");
    await page.getByRole("link", { name: BOOK_TITLE }).click();
    await page.getByRole("link", { name: "El despertar" }).click();

    await page.getByRole("tab", { name: "Detalles", exact: true }).click();
    await page.getByLabel("Título", { exact: true }).uncheck();
    await page.getByRole("button", { name: "Guardar título" }).click();
    await expect(page.getByText(/Titulo actualizado/)).toBeVisible();

    await openLayout(page);
    await page.getByRole("link", { name: "Ver la vista previa paginada" }).click();

    const paginas = page.getByRole("region", { name: "páginas" });
    const titles = paginas.locator('[data-block-kind="title"], [data-block-kind="chapterTitle"]');
    await expect(titles.filter({ hasText: "El despertar" })).toHaveCount(0);
    await expect(titles.filter({ hasText: "Segundo capítulo" })).toHaveCount(1);
    await expect(page.getByRole("region", { name: "índice" })).toContainText("El despertar");
  });
  test("el manuscrito abre las galerías legales y del índice desde Preliminares", async ({
    page,
  }) => {
    await page.goto("/books");
    await page.getByRole("link", { name: BOOK_TITLE }).click();
    await expect(page.getByRole("heading", { name: BOOK_TITLE, exact: true })).toBeVisible();
    await page
      .getByRole("navigation", { name: "Acciones del libro" })
      .getByRole("link", { name: "Continuar escribiendo", exact: true })
      .click();
    await expect(page.locator(".ProseMirror")).toBeVisible();
    await page.getByRole("link", { name: "Página legal", exact: true }).click();
    await page.getByRole("link", { name: "Opciones avanzadas" }).click();
    await expect(page).toHaveURL(/\/edicion#legal-title$/u);
    await expect(page.getByRole("heading", { name: "Página legal", exact: true })).toBeVisible();
    await expect(page.locator(".ProseMirror")).toHaveCount(0);
    await page.getByRole("link", { name: "Volver al manuscrito", exact: true }).click();
    await expect(page.locator(".ProseMirror")).toBeVisible();
    await page.getByRole("link", { name: "Índice", exact: true }).click();
    await page.getByRole("link", { name: "Opciones avanzadas" }).click();
    await expect(page).toHaveURL(/\/edicion#toc-title$/u);
    await expect(
      page.getByRole("heading", { name: "Índice automático", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("group", { name: "Diseño de índice", exact: true }).getByRole("radio"),
    ).toHaveCount(6);
  });

  test("dos libros con el mismo estilo conservan tamaños independientes", async ({ page }) => {
    const second = `Bolsillo ${randomUUID()}`;
    await page.goto("/books/new");
    await page.getByLabel("Título", { exact: true }).fill(second);
    await page.getByLabel("Autoría").fill("Ana Torres");
    await page.getByRole("button", { name: "Crear libro" }).click();
    await expect(page.getByRole("heading", { name: second })).toBeVisible();
    await page
      .getByRole("navigation", { name: "Etapas del libro" })
      .getByRole("link", { name: "Maquetación" })
      .click();
    await page.getByLabel("Estilo editorial").selectOption({ label: "Novela" });
    await page.getByLabel("Tamaño de página").selectOption("POCKET");
    await page.getByRole("button", { name: "Aplicar plantilla" }).click();
    await expect(page.getByText("Plantilla aplicada al libro.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Tamaño de página")).toHaveValue("POCKET");
    await expect(page.getByText(/con página 107\.95 × 174\.5 mm/)).toBeVisible();
    await openLayout(page);
    await expect(page.getByText(/con página 148 × 210 mm/)).toBeVisible();
    const profile = page
      .getByLabel("Tamaño de página")
      .locator("option")
      .filter({ hasText: RENAMED_PROFILE_TITLE });
    const value = await profile.getAttribute("value");
    if (!value) throw new Error("Falta el perfil del estudio");
    await page.getByLabel("Tamaño de página").selectOption(value);
    await page.getByRole("button", { name: "Aplicar plantilla" }).click();
    await expect(page.getByText("Plantilla aplicada al libro.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Tamaño de página")).toHaveValue(value);
  });

  test("los tamaños de otros libros solo aparecen si se piden", async ({ page }) => {
    const { id: workspaceId } = await prisma.workspace.findFirstOrThrow({ select: { id: true } });
    const profile = await prisma.layoutProfile.findFirstOrThrow({ where: { workspaceId } });
    const { id: _id, typographyConfig, advancedConfig: _config, ...data } = profile;
    const other = await prisma.layoutProfile.create({
      data: {
        ...data,
        typographyConfig: typographyConfig ?? {},
        isDefault: false,
        name: "Maqueta · Otro libro · e8b7b7b5",
      },
    });

    try {
      await openLayout(page);
      const option = page.getByLabel("Tamaño de página").locator(`option[value="${other.id}"]`);
      await expect(option).toHaveCount(0);
      await page.getByRole("button", { name: /Incluir los tamaños de otros libros/ }).click();
      await expect(option).toHaveText(/^Otro libro · /);
    } finally {
      await prisma.layoutProfile.delete({ where: { id: other.id } });
    }
  });

  test("Novela moderna conserva el trazo negro al recargar la vista previa", async ({ page }) => {
    await openLayout(page);
    await page.getByLabel("Estilo editorial").selectOption({ label: "Novela (versión moderna)" });
    await page.getByLabel("Tamaño de página").selectOption("template");
    await page.getByRole("button", { name: "Guardar y previsualizar" }).click();
    await expect(page.getByRole("heading", { name: "Vista previa paginada" })).toBeVisible();
    // También debe funcionar al abrir la URL directamente con la CSP de producción.
    await page.reload();
    const body = page.locator('[data-block-kind="body"]').first();
    await expect(body).toHaveCSS("color", "rgb(0, 0, 0)");
    await expect(body).toHaveCSS("font-family", /Cormorant Garamond/);
    const stroke = await body.evaluate((element) => {
      const style = getComputedStyle(element);
      return parseFloat(style.webkitTextStrokeWidth) / parseFloat(style.fontSize);
    });
    expect(stroke).toBeCloseTo(0.008, 3);
  });
});
