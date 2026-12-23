import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { prisma } from "../../packages/database/src/client";

/**
 * La vista previa tiene que enseñar lo mismo que el PDF: portada entera,
 * imágenes en su sitio y renglones que llegan al margen.
 */
test("portada entera, imágenes colocadas y renglones parejos a cualquier zoom", async ({
  page,
}) => {
  await page.goto("/books/new");
  await page.getByLabel("Título", { exact: true }).fill(`Fiel ${randomUUID().slice(0, 8)}`);
  await page.getByLabel("Autoría").fill("Ana Torres");
  await page.getByRole("button", { name: "Crear libro" }).click();
  await page.waitForURL(/\/books\/[0-9a-f-]{36}/u);
  const bookId = /books\/([0-9a-f-]{36})/u.exec(page.url())![1]!;

  // Más alta que la página: antes se cortaba por arriba y por abajo.
  const secureUrl = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 200;
    canvas.height = 340;
    canvas.getContext("2d")!.fillRect(0, 0, 200, 340);
    return canvas.toDataURL("image/jpeg");
  });
  const { workspaceId } = await prisma.book.findUniqueOrThrow({ where: { id: bookId } });
  await prisma.bookAsset.create({
    data: {
      kind: "COVER_FRONT",
      book: { connect: { id: bookId } },
      asset: {
        create: {
          publicId: `portada-${bookId}`,
          secureUrl,
          format: "jpg",
          workspace: { connect: { id: workspaceId } },
        },
      },
    },
  });
  const image = (alignment: string) => ({
    type: "image",
    attrs: { alt: alignment, widthPx: 600, heightPx: 300, widthPercent: 30, alignment },
  });
  await prisma.bookSection.create({
    data: {
      bookId,
      type: "CHAPTER",
      title: "Uno",
      sortOrder: 10,
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Caía la tarde sobre el valle y nadie encendía la luz. " },
              { type: "text", text: "Lucía contó hasta diez. ".repeat(12) },
            ],
          },
          image("left"),
          image("center"),
          image("right"),
        ],
      },
    },
  });
  await page.goto(`/books/${bookId}/layout`);
  await page.getByRole("button", { name: "Aplicar plantilla" }).click();
  await expect(page.getByText("Plantilla aplicada al libro.")).toBeVisible();
  await page.goto(`/books/${bookId}/preview`);

  const cover = page.getByLabel("Portada", { exact: true });
  const imageCover = cover.locator("img");
  const interior = page.getByRole("group", { name: "Página 2", exact: true });
  await expect(interior).toBeAttached();
  // La hoja tiene el tamaño del interior. La ilustración conserva sus
  // proporciones naturales, queda centrada y cabe entera a cualquier zoom.
  await expect
    .poll(() => imageCover.evaluate((img) => img.clientWidth / img.clientHeight))
    .toBeCloseTo(200 / 340, 2);
  for (let step = 0; step < 4; step += 1) {
    const [sheet, picture, inside] = await Promise.all([
      cover.boundingBox(),
      imageCover.boundingBox(),
      interior.boundingBox(),
    ]);
    expect(sheet!.width).toBeCloseTo(inside!.width, 0);
    expect(sheet!.height).toBeCloseTo(inside!.height, 0);
    expect(picture!.width / picture!.height).toBeCloseTo(200 / 340, 2);
    expect(picture!.width).toBeLessThanOrEqual(sheet!.width + 1);
    expect(picture!.height).toBeCloseTo(sheet!.height, 0);
    expect(picture!.x + picture!.width / 2).toBeCloseTo(sheet!.x + sheet!.width / 2, 0);
    expect(picture!.y + picture!.height / 2).toBeCloseTo(sheet!.y + sheet!.height / 2, 0);

    const layout = await page.evaluate(() => {
      const text = document
        .querySelector('[data-block-kind="image"]')!
        .closest<HTMLElement>("[data-page-text]")!;
      const area = text.getBoundingClientRect();
      return {
        images: Array.from(text.querySelectorAll("[data-block-kind='image'] figure > *")).map(
          (element) => {
            const box = element.getBoundingClientRect();
            return (box.left - area.left) / (area.width - box.width);
          },
        ),
        gaps: Array.from(document.querySelectorAll<HTMLElement>("[data-page-text] div"))
          .filter((line) => line.style.textAlignLast === "justify")
          .map((line) =>
            Math.abs(
              line.firstElementChild!.getBoundingClientRect().right -
                line.getBoundingClientRect().right,
            ),
          ),
      };
    });
    [0, 0.5, 1].forEach((expected, index) => expect(layout.images[index]).toBeCloseTo(expected, 1));
    expect(layout.gaps.length).toBeGreaterThan(2);
    expect(Math.max(...layout.gaps)).toBeLessThan(1);
    await page.getByRole("button", { name: "Reducir zoom" }).click();
  }
});
