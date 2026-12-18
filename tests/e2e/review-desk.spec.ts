import { login } from "./support/session";
import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
async function book(page: Page) {
  const title = "Ensayo de lectura " + randomUUID().slice(0, 8);
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await page.getByLabel("Título de la sección").fill("La partida");
  await page.getByLabel("Tipo").selectOption("CHAPTER");
  await page.getByRole("button", { name: "Añadir sección" }).click();
  await expect(page.locator(".ProseMirror")).toBeEditable();
}
test("revisión de cambios, comentarios y banco privado", async ({ page: p }) => {
  await p.addInitScript(() => {
    const voices = ["Uno", "Dos"].map((name) => ({
      name,
      lang: "es-PE",
      localService: true,
      voiceURI: name,
    }));
    const fake = Object.assign(new EventTarget(), {
      getVoices: () => voices,
      cancel: () => {},
      speak: (u: { voice: { name: string } }) => {
        document.documentElement.dataset.narrator = u.voice.name;
      },
    });
    Object.defineProperty(window, "speechSynthesis", { value: fake, configurable: true });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {},
      configurable: true,
    });
  });
  await p.goto("/books/new");
  const email = p.getByLabel("Correo electrónico");
  await expect(email.or(p.getByLabel("Título", { exact: true })).first()).toBeVisible();
  if (await email.isVisible()) await login(p);
  await book(p);
  const ed = p.locator(".ProseMirror").first();
  const btn = (name: string) => p.getByRole("button", { name, exact: true });
  await ed.click();
  p.setDefaultTimeout(8500);
  const open = () => btn("Asistente de escritura").click();
  const close = () => btn("Cerrar asistente").click();
  await p.keyboard.type("La casa azul.");
  await open();
  await btn("Cambios").click();
  await btn("Aceptar cambio").click();
  await close();
  await ed.press("Control+End");
  await p.keyboard.type(" Cambio extra.");
  await open();
  await btn("Cambios").click();
  await btn("Guardar texto anterior en mis descartes").click();
  await expect(p.getByText("Nota guardada.", { exact: true })).toBeVisible();
  await btn("Rechazar cambio").click();
  await close();
  await expect(ed).toHaveText("La casa azul.");
  await ed.press("Control+a");
  await open();
  await btn("Comentarios").click();
  await p.getByLabel("Comentario editorial").fill("Comprobar el color");
  await btn("Publicar comentario").click();
  await expect(btn("Ir a la cita")).toBeVisible({ timeout: 9000 });
  await btn("Resolver").click();
  await expect(btn("Resolver")).toHaveCount(0);
  await btn("Banco").click();
  await p.getByLabel("Texto privado").fill("Idea secreta de prueba");
  await btn("Guardar en mis notas").click();
  await p.getByLabel("Buscar en el banco").fill("Idea secreta de prueba");
  await btn("Fijar al lado").first().click();
  await expect(p.getByLabel("Consulta paralela")).toContainText("Idea secreta de prueba");
  await btn("Cerrar consulta").click();
  await expect(ed).toHaveText("La casa azul.");
  await ed.press("Control+Home");
  await open();
  await btn("Banco").click();
  await btn("Escuchar texto").click();
  await expect(p.getByLabel("Consulta paralela")).toContainText("La casa azul.");
  await p.getByRole("combobox", { name: "Narración", exact: true }).selectOption("Dos");
  await btn("Reproducir").click();
  await expect(p.locator("html")).toHaveAttribute("data-narrator", "Dos");
  await btn("Detener").click();
  await btn("Cerrar consulta").click();
});
