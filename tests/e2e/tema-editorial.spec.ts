import { expect, test } from "@playwright/test";
import { auditar, resume } from "./support/axe";

test("tema compartido, búsqueda real, menú retráctil y guía", async ({ page }, info) => {
  await page.setViewportSize({ width: 1672, height: 941 });
  await page.goto("/dashboard");
  await expect(page.locator(".dashboard-hero h1")).toHaveText(
    /Continúa tu obra|Tu historia empieza aquí/u,
  );
  // The shortcut is advertised only after its listener is active.
  const search = page.getByRole("searchbox", { name: "Buscar en la biblioteca" });
  await expect(search).toHaveAttribute("aria-keyshortcuts", "Control+k Meta+k");
  await page.keyboard.press("ControlOrMeta+k");
  await expect(search).toBeFocused();
  await search.fill("consulta-e2e-sin-resultados");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/books\?q=consulta-e2e-sin-resultados/);
  await page.getByRole("button", { name: "Ocultar menú principal" }).click();
  await page.reload();
  await expect(page.locator("#navegacion-principal")).toBeHidden();
  await page.getByRole("button", { name: "Mostrar menú principal" }).click();
  await page.getByRole("link", { name: "Guía y recursos" }).click();
  await expect(page.getByRole("heading", { name: "Todo empieza con una página." })).toBeVisible();
  for (const route of ["/dashboard", "/books", "/notes", "/stats", "/team", "/account", "/guide"]) {
    await page.goto(route);
    await expect(page.locator(".frontend-studio")).toBeVisible();
    expect(resume((await auditar(page)).graves, route)).toEqual([]);
  }
  await page.goto("/dashboard");
  await page.screenshot({ path: info.outputPath("panel-escritorio.png"), fullPage: true });
  await page.evaluate(async () => {
    document.documentElement.setAttribute("data-theme", "dark");
    // El cambio de tema dispara transiciones de color: auditar antes de que
    // terminen mide colores intermedios y produce falsos positivos.
    await Promise.all(
      document.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
    );
  });
  expect(resume((await auditar(page)).graves, "panel oscuro")).toEqual([]);
  await page.screenshot({ path: info.outputPath("panel-oscuro.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileOverflow = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    elements: Array.from(document.body.querySelectorAll<HTMLElement>("*"))
      .filter((element) => element.scrollWidth > element.clientWidth + 1)
      .map((element) => ({
        tag: element.tagName,
        className: typeof element.className === "string" ? element.className.slice(0, 100) : "",
        width: element.clientWidth,
        scrollWidth: element.scrollWidth,
      }))
      .sort((a, b) => b.scrollWidth - b.width - (a.scrollWidth - a.width))
      .slice(0, 12),
  }));
  expect(mobileOverflow.document, JSON.stringify(mobileOverflow)).toBeLessThanOrEqual(
    mobileOverflow.viewport,
  );
  await expect(page.locator(".dashboard-hero h1")).toHaveText(
    /Continúa tu obra|Tu historia empieza aquí/u,
  );
  await page.screenshot({ path: info.outputPath("panel-movil.png"), fullPage: true });
});

test("la guía conserva los siete destinos al alternar entre tarjetas y lista", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/guide");
  await expect(page.getByRole("link", { name: "Guía y recursos" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  const guide = page.getByRole("article");
  const links = guide.getByRole("link");
  const grid = guide.getByRole("radio", { name: "Vista de tarjetas" });
  const list = guide.getByRole("radio", { name: "Vista de lista" });
  const destinations = [
    "/books",
    "/books",
    "/notes",
    "/stats",
    "/books",
    "/team",
    "/guia/publicar",
  ];
  const checkLinks = async () => {
    await expect(links).toHaveCount(destinations.length);
    expect(
      await links.evaluateAll((items) => items.map((link) => link.getAttribute("href"))),
    ).toEqual(destinations);
  };
  const sameRow = () =>
    links.evaluateAll(
      ([first, second]) =>
        first && second && first.getBoundingClientRect().top === second.getBoundingClientRect().top,
    );
  await expect(grid).toBeChecked();
  await checkLinks();
  expect(await sameRow()).toBe(true);
  await page.screenshot({ path: info.outputPath("guia-tarjetas.png"), fullPage: true });

  await grid.focus();
  await page.keyboard.press("ArrowRight");
  await expect(list).toBeChecked();
  expect(await sameRow()).toBe(false);
  await page.keyboard.press("Tab");
  await expect(links.first()).toBeFocused();

  await page.setViewportSize({ width: 320, height: 740 });
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await checkLinks();
  await expect(guide.getByRole("link", { name: /Leer la guía/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(resume((await auditar(page)).graves, "guía en lista oscura")).toEqual([]);
  await page.screenshot({ path: info.outputPath("guia-lista-movil.png"), fullPage: true });
  await guide.getByTitle("Vista de tarjetas").click();
  await expect(grid).toBeChecked();
  await expect(guide.getByText(/Revisa la maqueta/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
