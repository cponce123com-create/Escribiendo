import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { auditar, resume } from "./support/axe";
import { AUTOSAVE_MIN_INTERVAL_MS } from "../../apps/web/src/lib/editor/autosave";

/**
 * Resiliencia del manuscrito.
 *
 * Comprueba que el texto no se pierde: sin conexión, con el servidor
 * caído, al recargar, al cerrar y volver a abrir, con dos pestañas a la vez
 * o escribiendo mientras hay una petición en curso.
 */
test.describe.configure({ mode: "serial" });

const BOOK_TITLE = `Manuscrito resiliente ${randomUUID()}`;
const SECTION_TITLE = "Capítulo de pruebas";

/** Espera a que el editor esté listo. */
async function abrirSeccion(page: Page, titulo: string, waitForEditable = true): Promise<void> {
  await page.goto("/books");
  await page.getByRole("link", { name: BOOK_TITLE }).click();
  const escapedTitle = titulo.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  await page
    .getByRole("link", { name: new RegExp(` · ${escapedTitle} \\d[\\d.,]*$`, "u") })
    .click();
  if (waitForEditable) {
    await expect(page.locator('.ProseMirror[contenteditable="true"]')).toBeEditable();
  } else {
    await expect(page.locator(".ProseMirror")).toBeVisible();
  }
}

/** Texto que hay ahora mismo en el editor. */
async function textoDelEditor(page: Page): Promise<string> {
  return (await page.locator(".ProseMirror").innerText()).trim();
}

test.describe("Resiliencia del manuscrito", () => {
  test("se crea un libro y una sección", async ({ page }) => {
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

  test("espera a leer el borrador antes de permitir escribir", async ({ page }) => {
    await page.addInitScript(() => {
      const abrir = indexedDB.open.bind(indexedDB);
      indexedDB.open = (nombre, version) => {
        const solicitud = abrir(nombre, version);
        if (nombre === "escribiendo-borradores") {
          Object.defineProperty(solicitud, "onsuccess", {
            set(callback: (event: Event) => void) {
              solicitud.addEventListener(
                "success",
                (event) => {
                  window.setTimeout(() => callback.call(solicitud, event), 3000);
                },
                { once: true },
              );
            },
          });
        }
        return solicitud;
      };
    });
    await abrirSeccion(page, SECTION_TITLE, false);
    const editor = page.locator(".ProseMirror");
    await expect(page.getByText("Comprobando el borrador guardado en este equipo…")).toBeVisible();
    await expect(editor).toHaveAttribute("contenteditable", "false");
    await expect(page.getByRole("button", { name: "Guardar manuscrito" })).toBeDisabled();
    await expect(editor).toHaveAttribute("contenteditable", "true", { timeout: 10000 });
    await expect(page.getByText("Comprobando el borrador guardado en este equipo…")).toHaveCount(0);
  });

  test("el panel editorial se retrae, amplía el editor y recuerda su estado", async ({ page }) => {
    await abrirSeccion(page, SECTION_TITLE);

    const panel = page.getByRole("complementary", { name: "Panel editorial" });
    const editor = page.locator(".studio-writing-column");
    await panel.getByRole("tab", { name: "Buscar" }).click();
    await expect(panel).toHaveAttribute("data-collapsed", "false");
    await page.locator(".studio-workspace").evaluate(async (node) => {
      await Promise.all(
        node.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
      );
    });
    const anchoAbierto = (await editor.boundingBox())?.width ?? 0;

    await panel.getByRole("button", { name: "Ocultar panel editorial" }).click();

    await expect(panel).toHaveAttribute("data-collapsed", "true");
    await expect(panel.getByRole("button", { name: "Mostrar panel editorial" })).toBeVisible();
    await expect
      .poll(async () => (await editor.boundingBox())?.width ?? 0)
      .toBeGreaterThan(anchoAbierto);

    await page.reload();
    const panelTrasRecarga = page.getByRole("complementary", { name: "Panel editorial" });
    await expect(panelTrasRecarga).toHaveAttribute("data-collapsed", "true");
    await panelTrasRecarga.getByRole("button", { name: "Mostrar panel editorial" }).click();
    await expect(panelTrasRecarga).toHaveAttribute("data-collapsed", "false");
  });

  test("la barra refleja el formato activo y habilita el historial cuando corresponde", async ({
    page,
  }) => {
    await abrirSeccion(page, SECTION_TITLE);

    const deshacer = page.getByRole("button", { name: "Deshacer", exact: true });
    const rehacer = page.getByRole("button", { name: "Rehacer", exact: true });

    await expect(deshacer).toBeDisabled();
    await expect(rehacer).toBeDisabled();

    const cuerpo = page.locator(".ProseMirror");
    await cuerpo.click();
    await page.keyboard.type("Texto para probar el formato.");
    await page.keyboard.press("Shift+Home");

    const negrita = page.getByRole("button", { name: "Negrita", exact: true });
    await negrita.click();
    await expect(negrita).toHaveAttribute("aria-pressed", "true");
    await expect(deshacer).toBeEnabled();

    await deshacer.click();
    await expect(rehacer).toBeEnabled();
    await expect(negrita).toHaveAttribute("aria-pressed", "false");
  });

  test("navega entre capítulos y conserva el orden al reordenarlos", async ({ page }) => {
    await abrirSeccion(page, SECTION_TITLE);
    const navegacion = page.getByRole("complementary", { name: "Navegación del manuscrito" });

    await expect(
      navegacion.getByRole("link", { name: new RegExp(SECTION_TITLE, "u") }),
    ).toHaveAttribute("aria-current", "page");

    await page.goto("/books");
    await page.getByRole("link", { name: BOOK_TITLE }).click();
    await page.getByLabel("Título de la sección").fill("Segundo capítulo de pruebas");
    await page.getByLabel("Tipo").selectOption("CHAPTER");
    await page.getByRole("button", { name: "Añadir sección" }).click();
    await page.getByRole("link", { name: /Segundo capítulo de pruebas/u }).click();

    const nav = page.getByRole("complementary", { name: "Navegación del manuscrito" });
    await nav.getByLabel("Opciones de Segundo capítulo de pruebas").click();
    await nav.getByRole("button", { name: "Subir Segundo capítulo de pruebas" }).click();
    await expect(nav.locator('a[href*="/sections/"]').first()).toContainText(
      "Segundo capítulo de pruebas",
    );
    await nav.getByRole("link", { name: new RegExp(SECTION_TITLE, "u") }).click();
    await expect(page.locator(".ProseMirror")).toBeVisible();
    await expect(page).toHaveURL(new RegExp("/sections/"));
  });

  test("renombra el capítulo desde la cabecera", async ({ page }) => {
    await abrirSeccion(page, SECTION_TITLE);

    const hero = page.locator(".studio-chapter-hero");
    const campo = page.getByLabel("Título del capítulo");

    await hero.getByRole("button", { name: SECTION_TITLE, exact: true }).click();
    await expect(campo).toBeVisible();
    await campo.fill("Capítulo renombrado");
    await page.getByRole("button", { name: "Guardar título", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Capítulo renombrado" })).toBeVisible();

    await hero.getByRole("button", { name: "Capítulo renombrado", exact: true }).click();
    await campo.fill(SECTION_TITLE);
    await page.getByRole("button", { name: "Guardar título", exact: true }).click();
    await expect(page.getByRole("heading", { name: SECTION_TITLE })).toBeVisible();
  });

  test("pliega y restaura la navegación del manuscrito", async ({ page }) => {
    await abrirSeccion(page, SECTION_TITLE);

    const navegacion = page.getByRole("complementary", { name: "Navegación del manuscrito" });
    const ocultar = navegacion.getByRole("button", { name: "Ocultar navegación del manuscrito" });

    await expect(
      navegacion.getByRole("link", { name: new RegExp(SECTION_TITLE, "u") }),
    ).toBeVisible();
    await ocultar.click();

    await expect(navegacion.getByRole("link")).toHaveCount(0);
    await expect(
      navegacion.getByRole("button", { name: "Mostrar navegación del manuscrito" }),
    ).toHaveAttribute("aria-expanded", "false");

    await navegacion.getByRole("button", { name: "Mostrar navegación del manuscrito" }).click();
    await expect(
      navegacion.getByRole("link", { name: new RegExp(SECTION_TITLE, "u") }),
    ).toBeVisible();
  });

  test("pliega el menú principal y recuerda la preferencia", async ({ page }) => {
    await abrirSeccion(page, SECTION_TITLE);

    const barra = page.getByRole("complementary", { name: "Barra lateral principal" });
    await expect(barra).toBeVisible();
    await page.getByRole("button", { name: "Ocultar menú principal" }).click();
    await expect(barra).toBeHidden();

    await page.reload();
    await expect(page.getByRole("button", { name: "Mostrar menú principal" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await page.getByRole("button", { name: "Mostrar menú principal" }).click();
    await expect(barra).toBeVisible();
  });

  test("el editor ofrece imágenes y la biblioteca del libro", async ({ page }) => {
    await abrirSeccion(page, SECTION_TITLE);

    await page.getByRole("button", { name: "Imagen", exact: true }).click();
    await expect(page.getByRole("button", { name: "Insertar imagen" })).toBeVisible();
    await page.getByRole("button", { name: "Biblioteca (0)" }).click();
    await expect(page.getByText("Todavía no hay imágenes en este libro.")).toBeVisible();
  });

  test("el editor y la ficha del libro no tienen infracciones de accesibilidad graves", async ({
    page,
  }) => {
    await abrirSeccion(page, SECTION_TITLE);

    const editor = await auditar(page);
    const graves = [...resume(editor.graves, "editor")];

    // La ficha del libro, con su resumen y sus acciones.
    await page.goto("/books");
    await page.getByRole("link", { name: BOOK_TITLE }).click();
    await expect(page.getByRole("heading", { name: BOOK_TITLE })).toBeVisible();

    const ficha = await auditar(page);

    graves.push(...resume(ficha.graves, "ficha del libro"));

    expect(graves).toEqual([]);
  });

  test("inserta y conserva una nota al pie", async ({ page }) => {
    await abrirSeccion(page, SECTION_TITLE);

    await page.locator(".ProseMirror").click();
    await page.keyboard.type("Una llamada a nota.");

    // La nota se escribe en un diálogo propio, no en una ventana del navegador.
    await page.locator(".studio-toolbar-more > summary").click();
    await page.getByRole("button", { name: "Nota al pie" }).click();

    const dialogo = page.getByRole("dialog", { name: "Nota al pie" });

    await expect(dialogo).toBeVisible();
    await dialogo.getByLabel("Texto de la nota").fill("Texto comprobado de la nota al pie.");
    await dialogo.getByRole("button", { name: "Insertar nota" }).click();

    await expect(page.getByRole("dialog", { name: "Nota al pie" })).toHaveCount(0);

    const llamada = page.locator("sup.footnote-ref");
    await expect(llamada).toHaveCount(1);
    await expect(llamada).toHaveAttribute("data-number", "1");
    await expect(llamada).toHaveAttribute("title", /Texto comprobado de la nota al pie/u);

    await page.getByRole("button", { name: "Guardar manuscrito" }).click();
    await expect(page.getByText(/Guardado en el servidor/)).toBeVisible();

    await page.reload();
    await expect(page.locator("sup.footnote-ref")).toHaveCount(1);
    await expect(page.locator("sup.footnote-ref")).toHaveAttribute("data-number", "1");
  });

  test("inserta un enlace y rechaza un esquema peligroso", async ({ page }) => {
    await abrirSeccion(page, SECTION_TITLE);

    const editor = page.locator('.ProseMirror[contenteditable="true"]');
    await editor.click();
    await expect(editor).toBeFocused();
    // Escribe al final, lejos de marcas anteriores y del límite de una línea visual.
    await page.keyboard.press("Control+End");
    await page.keyboard.press("Enter");
    const texto = "Texto con enlace";
    await page.keyboard.type(texto);
    await expect(editor).toContainText(texto);
    await page.keyboard.press("Shift+Home");
    await expect
      .poll(() => page.evaluate(() => window.getSelection()?.toString() ?? ""))
      .toBe(texto);

    await page.getByRole("button", { name: "Enlace" }).click();

    const dialogo = page.getByRole("dialog", { name: "Enlace" });

    await expect(dialogo).toBeVisible();

    // Un esquema que ejecuta código no se guarda: el aviso lo explica.
    await dialogo.getByLabel("Dirección del enlace").fill("javascript:alert(1)");
    await expect(dialogo.getByLabel("Dirección del enlace")).toBeFocused();
    await expect(dialogo.getByRole("alert")).toContainText(/no se admite/u);

    await dialogo.getByLabel("Dirección del enlace").fill("https://ejemplo.test/libro");
    await expect(dialogo.getByLabel("Dirección del enlace")).toBeFocused();
    await dialogo.getByRole("button", { name: "Guardar enlace" }).click();

    await expect(page.getByRole("dialog", { name: "Enlace" })).toHaveCount(0);
    await expect(page.locator('a[href="https://ejemplo.test/libro"]')).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Enlace" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Editar solo la primera palabra debe conservar la dirección del resto.
    const link = editor.locator('a[href="https://ejemplo.test/libro"]');
    await link.evaluate((anchor) => {
      const text = anchor.firstChild!;
      window.getSelection()!.setBaseAndExtent(text, 0, text, 5);
      document.querySelector<HTMLButtonElement>('button[aria-label="Enlace"]')!.click();
    });
    await expect(dialogo.getByLabel("Dirección del enlace")).toHaveValue(
      "https://ejemplo.test/libro",
    );
    await dialogo.getByLabel("Dirección del enlace").fill("https://ejemplo.test/fragmento");
    await dialogo.getByRole("button", { name: "Guardar enlace" }).click();
    await expect(editor.locator('a[href="https://ejemplo.test/fragmento"]')).toHaveText("Texto");
    await expect(link).toHaveText("con enlace");
  });

  for (const direction of ["adelante", "atrás"] as const) {
    test(`conserva la selección hacia ${direction} si se retrasa su notificación`, async ({
      page,
    }) => {
      await abrirSeccion(page, SECTION_TITLE);
      const editor = page.locator(".ProseMirror");
      const text = `Selección demorada ${direction} 📝`;
      await editor.click();
      await page.keyboard.insertText(` ${text}`);
      const selected = await editor.evaluate(
        async (element, { text, direction }) => {
          const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
          let textNode: Text | null = null;
          while (walker.nextNode()) {
            const node = walker.currentNode as Text;
            if (node.data.includes(text)) textNode = node;
          }
          if (!textNode) throw new Error("No se encontró el texto");
          const block = (event: Event) => event.stopImmediatePropagation();
          document.addEventListener("selectionchange", block, true);
          try {
            (element as HTMLElement).blur();
            (element as HTMLElement).focus();
            const from = textNode.data.indexOf(text);
            const selection = window.getSelection();
            if (!selection) throw new Error("No hay selección");
            selection.setBaseAndExtent(
              textNode,
              direction === "adelante" ? from : from + text.length,
              textNode,
              direction === "adelante" ? from + text.length : from,
            );
            await new Promise((resolve) => window.setTimeout(resolve, 60));
            return selection.toString();
          } finally {
            document.removeEventListener("selectionchange", block, true);
          }
        },
        { text, direction },
      );
      expect(selected).toBe(text);
      await page.getByRole("button", { name: "Enlace" }).click();
      const dialog = page.getByRole("dialog", { name: "Enlace" });
      await dialog.getByLabel("Dirección del enlace").fill("https://ejemplo.test/demora");
      await dialog.getByRole("button", { name: "Guardar enlace" }).click();
      await expect(editor.locator('a[href="https://ejemplo.test/demora"]').last()).toHaveText(text);
    });
  }

  test("conserva la selección visible al abrir inmediatamente el diálogo de enlace", async ({
    page,
  }) => {
    await abrirSeccion(page, SECTION_TITLE);
    const editor = page.locator(".ProseMirror");
    await editor.click();
    await page.keyboard.type(" Enlace inmediato");

    // Reproduce el clic antes de que el evento selectionchange se procese.
    await editor.evaluate((element) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let match: Text | null = null;
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        if (node.data.includes("Enlace inmediato")) match = node;
      }
      if (!match) throw new Error("No se encontró el texto para seleccionar.");
      const start = match.data.indexOf("Enlace inmediato");
      const range = document.createRange();
      range.setStart(match, start);
      range.setEnd(match, start + "Enlace inmediato".length);
      const selection = window.getSelection();
      if (!selection) throw new Error("No hay selección del navegador.");
      selection.removeAllRanges();
      selection.addRange(range);
      const button = document.querySelector<HTMLButtonElement>('button[aria-label="Enlace"]');
      if (!button) throw new Error("No se encontró el botón de enlace.");
      button.click();
    });

    const dialogo = page.getByRole("dialog", { name: "Enlace" });
    await dialogo.getByLabel("Dirección del enlace").fill("https://ejemplo.test/inmediato");
    await dialogo.getByRole("button", { name: "Guardar enlace" }).click();
    await expect(editor.locator('a[href="https://ejemplo.test/inmediato"]')).toHaveText(
      "Enlace inmediato",
    );
  });

  test("el texto se guarda en el equipo al momento de escribir", async ({ page }) => {
    await abrirSeccion(page, SECTION_TITLE);

    await page.locator(".ProseMirror").click();
    await page.keyboard.type("Primera frase del manuscrito.");

    // El estado muestra que el texto está a salvo en el equipo, no que esté
    // en el servidor.
    await expect(page.getByText(/Guardado en este equipo|Sincronizando/)).toBeVisible();
  });

  test("sin conexión se puede seguir escribiendo y no se pierde el texto", async ({
    page,
    context,
  }) => {
    await abrirSeccion(page, SECTION_TITLE);

    await context.setOffline(true);

    await page.locator(".ProseMirror").click();
    await page.keyboard.type("Frase escrita sin conexión.");

    await expect(page.getByText(/Sin conexión\./)).toBeVisible();
    await expect(page.getByText(/guardado en este equipo/)).toBeVisible();

    await context.setOffline(false);
  });

  test("con el servidor caído, el texto queda a salvo y se recupera al recargar", async ({
    page,
  }) => {
    await abrirSeccion(page, SECTION_TITLE);

    // El servidor no responde: se abortan las peticiones de guardado.
    await page.route("**/books/**/sections/**", async (ruta) => {
      if (ruta.request().method() === "POST") {
        await ruta.abort();
        return;
      }

      await ruta.fallback();
    });

    await page.locator(".ProseMirror").click();
    await page.keyboard.type("Frase que el servidor no va a recibir.");

    await expect(page.getByText(/No se ha podido guardar|Sin conexión\./)).toBeVisible();

    // Al recargar, el borrador del equipo se recupera: el texto sigue ahí.
    await page.unroute("**/books/**/sections/**");
    await page.reload();

    await expect(page.locator(".ProseMirror")).toBeVisible();
    await expect(page.getByText("Frase que el servidor no va a recibir.")).toBeVisible();
  });

  test("escribir mientras se guarda no marca el texto como guardado", async ({ page }) => {
    test.setTimeout(AUTOSAVE_MIN_INTERVAL_MS + 45_000);
    await abrirSeccion(page, SECTION_TITLE);

    let releaseRequest!: () => void;
    let markStarted!: () => void;
    const blocked = new Promise<void>((resolve) => {
      releaseRequest = resolve;
    });
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    await page.route("**/books/**/sections/**", async (route) => {
      if (route.request().method() === "POST") {
        markStarted();
        await blocked;
      }
      await route.fallback();
    });

    const editor = page.locator(".ProseMirror");
    await editor.click();
    await page.keyboard.type("Frase enviada.");
    await page.getByRole("button", { name: "Guardar manuscrito" }).click();
    await started;
    try {
      // El clic en Guardar mueve el foco al botón: se vuelve al manuscrito.
      await editor.click();
      await page.keyboard.press("ControlOrMeta+End");
      await page.keyboard.type(" Y una frase escrita durante el envío.");
      await expect(page.locator(".manuscript-editor")).toHaveAttribute("data-dirty", "true");
      await expect(page.getByText("Guardado en el servidor.")).not.toBeVisible();
    } finally {
      releaseRequest();
    }
    // El envío pendiente respeta los 45 s entre revisiones; no se exige
    // confirmación en los 5 s por defecto ni se fuerza un guardado manual.
    await expect(page.locator(".manuscript-editor")).toHaveAttribute("data-dirty", "false", {
      timeout: AUTOSAVE_MIN_INTERVAL_MS + 15_000,
    });
    await page.reload();
    await expect(editor).toContainText("Frase enviada.");
    await expect(editor).toContainText("Y una frase escrita durante el envío.");
  });

  test("conserva borradores de dos pestañas y rechaza una escritura antigua retrasada", async ({
    context,
  }) => {
    const first = await context.newPage();
    const second = await context.newPage();
    await abrirSeccion(first, SECTION_TITLE);
    await abrirSeccion(second, SECTION_TITLE);
    const sectionUrl = first.url();
    await context.setOffline(true);

    await first.evaluate(() => {
      const state = window as unknown as {
        held: boolean;
        released: boolean;
        done: boolean;
        release?: () => void;
      };
      state.held = false;
      state.released = false;
      state.done = false;
      const open = indexedDB.open.bind(indexedDB);
      let intercepted = false;
      indexedDB.open = (name, version) => {
        const request = open(name, version);
        if (name === "escribiendo-borradores" && !intercepted) {
          intercepted = true;
          Object.defineProperty(request, "onsuccess", {
            set(callback: (event: Event) => void) {
              request.addEventListener(
                "success",
                (event) => {
                  state.held = true;
                  state.release = () => {
                    state.released = true;
                    callback.call(request, event);
                  };
                },
                { once: true },
              );
            },
          });
        }
        return request;
      };
      const get = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (key) {
        if (state.released && this.name === "borradores" && this.transaction.mode === "readwrite") {
          this.transaction.addEventListener(
            "complete",
            () => {
              state.done = true;
            },
            { once: true },
          );
        }
        return get.call(this, key);
      };
    });
    const stored = () =>
      second.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open("escribiendo-borradores", 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        try {
          return await new Promise<Array<{ key: string; content: string }>>((resolve, reject) => {
            const request = db
              .transaction("borradores", "readonly")
              .objectStore("borradores")
              .getAll();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
        } finally {
          db.close();
        }
      });
    try {
      await first.locator(".ProseMirror").fill("Primera versión antigua");
      await expect
        .poll(() => first.evaluate(() => (window as unknown as { held: boolean }).held))
        .toBe(true);
      await first.locator(".ProseMirror").fill("Primera versión nueva");
      await expect
        .poll(async () =>
          (await stored()).some((draft) => draft.content.includes("Primera versión nueva")),
        )
        .toBe(true);
      await second.locator(".ProseMirror").fill("Versión de la segunda pestaña");
      await expect
        .poll(async () =>
          (await stored()).some((draft) => draft.content.includes("Versión de la segunda pestaña")),
        )
        .toBe(true);
      await first.evaluate(() => (window as unknown as { release?: () => void }).release?.());
      await expect
        .poll(() => first.evaluate(() => (window as unknown as { done: boolean }).done))
        .toBe(true);
      const records = await stored();
      const newFirst = records.find((draft) => draft.content.includes("Primera versión nueva"));
      const newSecond = records.find((draft) =>
        draft.content.includes("Versión de la segunda pestaña"),
      );
      expect(newFirst).toBeDefined();
      expect(newSecond).toBeDefined();
      expect(newFirst?.key).not.toBe(newSecond?.key);
      expect(records.some((draft) => draft.content.includes("Primera versión antigua"))).toBe(
        false,
      );

      await context.route("**/*", async (route) => {
        if (route.request().method() === "POST") await route.abort();
        else await route.fallback();
      });
      await context.setOffline(false);
      await first.close();
      await second.close();
      const restored = await context.newPage();
      await restored.goto(sectionUrl);
      const chooser = restored.getByRole("region", { name: "Borradores locales disponibles" });
      await expect(chooser).toBeVisible();
      await expect(chooser).toContainText("Hay varias versiones guardadas");
      await expect(chooser.getByLabel("Versión local 1")).toBeVisible();
      await chooser.getByRole("button", { name: "Continuar con el servidor" }).click();
      await expect(restored.locator(".ProseMirror")).toBeEditable();
      await restored.reload();
      await expect(chooser).toBeVisible();
      const previews = await chooser
        .locator("textarea")
        .evaluateAll((nodes) => nodes.map((node) => (node as HTMLTextAreaElement).value));
      expect(previews).toContain("Primera versión nueva");
      expect(previews).toContain("Versión de la segunda pestaña");
      const index = previews.indexOf("Versión de la segunda pestaña") + 1;
      await chooser.getByRole("button", { name: `Revisar versión local ${index}` }).click();
      const conflict = restored.getByRole("region", { name: "conflicto de versiones" });
      await expect
        .poll(
          async () =>
            (await restored.locator(".ProseMirror").innerText()).includes(
              "Versión de la segunda pestaña",
            ) || (await conflict.isVisible()),
        )
        .toBe(true);
      if (await conflict.isVisible()) {
        await expect(conflict).toContainText("segunda pestaña");
        await conflict.getByRole("button", { name: "Conservar mi versión" }).click();
      }
      await expect(restored.locator(".ProseMirror")).toContainText("Versión de la segunda pestaña");
      await restored.close();
    } finally {
      await context.setOffline(false);
      await context.unroute("**/*");
      if (!first.isClosed()) {
        await first.evaluate(() => (window as unknown as { release?: () => void }).release?.());
        await first.close();
      }
      if (!second.isClosed()) await second.close();
    }
  });

  test("una escritura retrasada no reaparece después de confirmar y limpiar", async ({ page }) => {
    await abrirSeccion(page, SECTION_TITLE);
    await page.evaluate(() => {
      const state = window as unknown as {
        held: boolean;
        released: boolean;
        done: boolean;
        trackCleanup: boolean;
        cleanupDone: boolean;
        release?: () => void;
      };
      state.held = false;
      state.released = false;
      state.done = false;
      state.trackCleanup = false;
      state.cleanupDone = false;
      const open = indexedDB.open.bind(indexedDB);
      let intercepted = false;
      indexedDB.open = (name, version) => {
        const request = open(name, version);
        if (name === "escribiendo-borradores" && !intercepted) {
          intercepted = true;
          Object.defineProperty(request, "onsuccess", {
            set(callback: (event: Event) => void) {
              request.addEventListener(
                "success",
                (event) => {
                  state.held = true;
                  state.release = () => {
                    state.released = true;
                    callback.call(request, event);
                  };
                },
                { once: true },
              );
            },
          });
        }
        return request;
      };
      const get = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (key) {
        if (this.name === "borradores" && this.transaction.mode === "readwrite") {
          if (state.released) {
            this.transaction.addEventListener(
              "complete",
              () => {
                state.done = true;
              },
              { once: true },
            );
          } else if (state.trackCleanup) {
            this.transaction.addEventListener(
              "complete",
              () => {
                state.cleanupDone = true;
              },
              { once: true },
            );
          }
        }
        return get.call(this, key);
      };
    });
    const records = () =>
      page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open("escribiendo-borradores", 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        try {
          return await new Promise<Array<{ key: string; content: string; deleted?: boolean }>>(
            (resolve, reject) => {
              const request = db
                .transaction("borradores", "readonly")
                .objectStore("borradores")
                .getAll();
              request.onsuccess = () => resolve(request.result);
              request.onerror = () => reject(request.error);
            },
          );
        } finally {
          db.close();
        }
      });
    try {
      const editor = page.locator(".ProseMirror");
      await editor.fill("Versión anterior retenida");
      await expect
        .poll(() => page.evaluate(() => (window as unknown as { held: boolean }).held))
        .toBe(true);
      await editor.fill("Versión nueva confirmada");
      await expect
        .poll(async () =>
          (await records()).some((draft) => draft.content.includes("Versión nueva confirmada")),
        )
        .toBe(true);
      const key = (await records()).find((draft) =>
        draft.content.includes("Versión nueva confirmada"),
      )!.key;
      await page.evaluate(() => {
        (window as unknown as { trackCleanup: boolean }).trackCleanup = true;
      });
      await page.getByRole("button", { name: "Guardar manuscrito" }).click();
      await expect(page.getByText("Guardado en el servidor.")).toBeVisible();
      await expect
        .poll(() =>
          page.evaluate(() => (window as unknown as { cleanupDone: boolean }).cleanupDone),
        )
        .toBe(true);
      await page.evaluate(() => (window as unknown as { release?: () => void }).release?.());
      await expect
        .poll(() => page.evaluate(() => (window as unknown as { done: boolean }).done))
        .toBe(true);
      const final = (await records()).find((draft) => draft.key === key);
      expect(final?.content ?? "").not.toContain("Versión anterior retenida");
      await page.reload();
      await expect(editor).toContainText("Versión nueva confirmada");
    } finally {
      await page.evaluate(() => (window as unknown as { release?: () => void }).release?.());
    }
  });

  test("un guardado no borra el borrador más reciente de otra pestaña", async ({ context }) => {
    const primera = await context.newPage();
    const segunda = await context.newPage();
    await abrirSeccion(primera, SECTION_TITLE);
    await abrirSeccion(segunda, SECTION_TITLE);

    let releaseRequest!: () => void;
    let markStarted!: () => void;
    const blocked = new Promise<void>((resolve) => {
      releaseRequest = resolve;
    });
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    await primera.route("**/books/**/sections/**", async (route) => {
      if (route.request().method() === "POST") {
        markStarted();
        await blocked;
      }
      await route.fallback();
    });
    const draftContains = (needle: string) =>
      segunda.evaluate(async (value) => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open("escribiendo-borradores", 1);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        try {
          return await new Promise<boolean>((resolve, reject) => {
            const req = db.transaction("borradores", "readonly").objectStore("borradores").getAll();
            req.onsuccess = () =>
              resolve(
                req.result.some((draft: { content: string }) => draft.content.includes(value)),
              );
            req.onerror = () => reject(req.error);
          });
        } finally {
          db.close();
        }
      }, needle);

    try {
      await primera.locator(".ProseMirror").fill("Primera versión confirmada");
      await expect.poll(() => draftContains("Primera versión confirmada")).toBe(true);
      await primera.evaluate(() => {
        const state = window as unknown as {
          cleanupDone: boolean;
          checkedContent: string;
          didDelete: boolean;
        };
        state.cleanupDone = false;
        state.checkedContent = "";
        state.didDelete = false;
        const get = IDBObjectStore.prototype.get;
        const remove = IDBObjectStore.prototype.delete;
        const watch = (store: IDBObjectStore) => {
          if (store.name === "borradores" && store.transaction.mode === "readwrite") {
            store.transaction.addEventListener(
              "complete",
              () => {
                state.cleanupDone = true;
              },
              { once: true },
            );
          }
        };
        IDBObjectStore.prototype.get = function (key) {
          watch(this);
          const request = get.call(this, key);
          if (this.name === "borradores" && this.transaction.mode === "readwrite") {
            request.addEventListener(
              "success",
              () => {
                state.checkedContent = request.result?.content ?? "";
              },
              { once: true },
            );
          }
          return request;
        };
        IDBObjectStore.prototype.delete = function (key) {
          watch(this);
          if (this.name === "borradores" && this.transaction.mode === "readwrite")
            state.didDelete = true;
          return remove.call(this, key);
        };
      });
      await primera.getByRole("button", { name: "Guardar manuscrito" }).click();
      await started;
      // La otra pestaña guarda su versión en el mismo IndexedDB mientras la
      // primera espera la respuesta; no se envía nada al servidor desde ella.
      await segunda.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open("escribiendo-borradores", 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        try {
          await new Promise<void>((resolve, reject) => {
            const tx = db.transaction("borradores", "readwrite");
            const store = tx.objectStore("borradores");
            const request = store.getAll();
            request.onsuccess = () => {
              const original = request.result.find((draft: { content: string }) =>
                draft.content.includes("Primera versión confirmada"),
              );
              if (!original) {
                tx.abort();
                return;
              }
              store.put({
                ...original,
                localVersion: original.localVersion + 1,
                content: JSON.stringify({
                  type: "doc",
                  content: [
                    {
                      type: "paragraph",
                      content: [{ type: "text", text: "Segunda versión pendiente" }],
                    },
                  ],
                }),
              });
            };
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error ?? new Error("No se encontró el borrador inicial"));
            tx.onerror = () => reject(tx.error);
          });
        } finally {
          db.close();
        }
      });
      await expect.poll(() => draftContains("Segunda versión pendiente")).toBe(true);
      releaseRequest();
      await expect(primera.getByText("Guardado en el servidor.")).toBeVisible();
      await expect
        .poll(() =>
          primera.evaluate(() => (window as unknown as { cleanupDone: boolean }).cleanupDone),
        )
        .toBe(true);
      const cleanup = await primera.evaluate(() => {
        const state = window as unknown as { checkedContent: string; didDelete: boolean };
        return { checkedContent: state.checkedContent, didDelete: state.didDelete };
      });
      expect(cleanup.checkedContent).toContain("Segunda versión pendiente");
      expect(cleanup.didDelete).toBe(false);
      await expect.poll(() => draftContains("Segunda versión pendiente")).toBe(true);
    } finally {
      releaseRequest();
      await primera.close();
      await segunda.close();
    }
  });

  test("dos pestañas sobre la misma sección muestran el conflicto", async ({ context }) => {
    const primera = await context.newPage();
    await abrirSeccion(primera, SECTION_TITLE);

    const segunda = await context.newPage();
    await abrirSeccion(segunda, SECTION_TITLE);

    // La primera pestaña guarda y sube la versión del servidor.
    await primera.locator(".ProseMirror").click();
    await primera.keyboard.type("Texto de la primera pestaña.");
    await primera.getByRole("button", { name: "Guardar manuscrito" }).click();
    await expect(primera.getByText("Guardado en el servidor.")).toBeVisible();

    // La segunda sigue con la versión anterior: al guardar, el servidor
    // detecta el conflicto y devuelve su versión.
    await segunda.locator(".ProseMirror").click();
    await segunda.keyboard.type("Texto de la segunda pestaña.");
    await segunda.getByRole("button", { name: "Guardar manuscrito" }).click();

    await expect(segunda.getByRole("heading", { name: /dos versiones distintas/ })).toBeVisible();
    await expect(segunda.getByRole("button", { name: "Conservar mi versión" })).toBeVisible();
    await expect(segunda.getByRole("button", { name: "Usar la del servidor" })).toBeVisible();

    // Ninguna de las dos versiones se ha perdido.
    await expect(primera.locator(".ProseMirror")).toContainText("Texto de la primera pestaña.");
    await expect(segunda.locator(".ProseMirror")).toContainText("Texto de la segunda pestaña.");
    const comparison = segunda.getByLabel("comparación de las dos versiones", { exact: true });
    await expect(comparison).toContainText("primera");
    await expect(comparison).toContainText("segunda");

    await primera.close();
    await segunda.close();
  });

  test("el conflicto se puede resolver conservando la versión local", async ({ context }) => {
    const primera = await context.newPage();
    await abrirSeccion(primera, SECTION_TITLE);

    const segunda = await context.newPage();
    await abrirSeccion(segunda, SECTION_TITLE);

    await primera.locator(".ProseMirror").click();
    await primera.keyboard.type("Texto de la primera pestaña.");
    await primera.getByRole("button", { name: "Guardar manuscrito" }).click();
    await expect(primera.getByText("Guardado en el servidor.")).toBeVisible();

    await segunda.locator(".ProseMirror").click();
    await segunda.keyboard.type("Texto de la segunda pestaña.");
    await segunda.getByRole("button", { name: "Guardar manuscrito" }).click();

    await expect(segunda.getByRole("heading", { name: /dos versiones distintas/ })).toBeVisible();

    await segunda.getByRole("button", { name: "Conservar mi versión" }).click();

    await expect(segunda.getByText("Guardado en el servidor.")).toBeVisible();

    await primera.close();
    await segunda.close();
  });

  test("el texto guardado en el servidor se conserva tras recargar", async ({ page }) => {
    await abrirSeccion(page, SECTION_TITLE);

    await page.locator(".ProseMirror").click();
    await page.keyboard.type("Frase que llega al servidor.");
    await page.getByRole("button", { name: "Guardar manuscrito" }).click();

    await expect(page.getByText("Guardado en el servidor.")).toBeVisible();

    await page.reload();

    await expect(page.locator(".ProseMirror")).toBeVisible();
    expect((await textoDelEditor(page)).includes("Frase que llega al servidor.")).toBe(true);
  });
});
