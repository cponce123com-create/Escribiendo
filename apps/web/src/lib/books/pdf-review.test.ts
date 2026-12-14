import { afterEach, expect, it, vi } from "vitest";
import { buildPdf, type PdfDocument } from "@escribiendo/export-engine";
import { parseBookImport } from "./importer";
import { raster } from "./pdf-review";
import * as pdfCover from "./pdf-cover";
vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());
const bytes = (pages: PdfDocument["pages"]) => {
  const output = buildPdf({ title: "Escaneo", author: "", createdAt: new Date(0), pages });
  return output instanceof Uint8Array ? output : output.bytes;
};
it("solo corta el blanco del rótulo, sin recortar trazos", () => {
  const data = new Uint8ClampedArray(4 * 100 * 70).fill(255);
  expect(pdfCover.titleBounds(data, 100, 70)).toBeNull();
  data[4 * 100 * 30] = 0;
  data[4 * 100 * 42 + 2] = 0;
  const crop = pdfCover.titleBounds(data, 100, 70);
  expect(crop?.top).toBeLessThan(30);
  expect(crop!.top + crop!.height).toBeGreaterThan(42);
  data[0] = 0;
  expect(pdfCover.titleBounds(data, 100, 70)).toBeNull();
});
it("procesa un escaneo sin conexión con el modelo español solo al marcar OCR", async () => {
  vi.stubEnv("PDF_OCR_LANGUAGE", "spa");
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const page = { widthMm: 148, heightMm: 210, runs: [] };
  const source = getDocument({
    data: new Uint8Array(
      bytes([
        {
          ...page,
          runs: [
            { text: "Capítulo 1", font: "bold", sizePt: 20, xMm: 14, baselineMm: 30 },
            {
              text: "Una niña volvió a casa.",
              font: "regular",
              sizePt: 18,
              xMm: 14,
              baselineMm: 50,
            },
            {
              text: "La canción de la mañana.",
              font: "regular",
              sizePt: 18,
              xMm: 14,
              baselineMm: 70,
            },
          ],
        },
      ]),
    ),
    useSystemFonts: true,
  });
  let jpeg;
  try {
    jpeg = await raster(await source.promise, 1, 1800);
  } finally {
    await source.destroy();
  }
  const scan = bytes([
    { ...page, images: [{ xMm: 0, topMm: 0, widthMm: 148, heightMm: 210, data: jpeg }] },
  ]);
  await expect(parseBookImport("pagina.pdf", scan)).rejects.toThrow("Activa el OCR");
  const result = await parseBookImport("pagina.pdf", scan, { ocr: true });
  expect(result.sections.flatMap((s) => s.paragraphs).join(" ")).toContain("niña");
  expect(result.warnings?.[0]).toContain("OCR");
}, 25000);
it("no inicia el reconocimiento de más de 12 páginas", async () => {
  vi.stubEnv("PDF_OCR_LANGUAGE", "spa");
  using graphics = vi.spyOn(pdfCover, "readInteriorGraphics");
  const input = bytes(
    Array.from({ length: 13 }, () => ({ widthMm: 148, heightMm: 210, runs: [] })),
  );
  await expect(parseBookImport("largo.pdf", input, { ocr: true })).rejects.toThrow("12 páginas");
  expect(graphics).not.toHaveBeenCalled();
});
it("busca ilustraciones en la página previa al primer texto sin confundirla con la cubierta", async () => {
  vi.stubEnv("PDF_OCR_LANGUAGE", "spa");
  using graphics = vi.spyOn(pdfCover, "readInteriorGraphics");
  const page = { widthMm: 148, heightMm: 210, runs: [] };
  const input = bytes([
    page,
    page,
    {
      ...page,
      runs: [
        { text: "El camino empieza aquí.", font: "regular", sizePt: 12, xMm: 14, baselineMm: 50 },
      ],
    },
  ]);
  const result = await parseBookImport("mixto.pdf", input, { ocr: true });
  expect(graphics.mock.calls.map((args) => args[1])).toEqual([2, 3]);
  expect(result.sections.flatMap((s) => s.paragraphs)).toContain("El camino empieza aquí.");
});
