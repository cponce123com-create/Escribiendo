import "server-only";
import { execFile } from "node:child_process";
import type { PDFDocumentProxy } from "pdfjs-dist";

export async function raster(pdf: PDFDocumentProxy, number: number, edge: number) {
  const page = await pdf.getPage(number);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: edge / Math.max(base.width, base.height) });
  const w = Math.ceil(viewport.width),
    h = Math.ceil(viewport.height);
  if (!(w >= 10 && h >= 10 && w <= 2001 && h <= 2001)) throw new Error("Página fuera de rango");
  const factory = pdf.canvasFactory as {
    create: (
      w: number,
      h: number,
    ) => { canvas: HTMLCanvasElement & { toBuffer: (type: string, quality: number) => Buffer } };
    destroy: (s: object) => void;
  };
  const surface = factory.create(w, h);
  try {
    await page.render({ canvas: surface.canvas, viewport }).promise;
    return surface.canvas.toBuffer("image/jpeg", edge > 1000 ? 90 : 74);
  } finally {
    factory.destroy(surface);
    page.cleanup();
  }
}

export function recognizePage(jpeg: Buffer) {
  const lang = process.env.PDF_OCR_LANGUAGE;
  if (lang !== "spa" && lang !== "eng") throw new Error("OCR inactivo");
  return new Promise<string>((resolve, reject) => {
    const child = execFile(
      "tesseract",
      ["stdin", "stdout", "-l", lang],
      {
        timeout: 12000,
        maxBuffer: 256 * 1024,
        env: { NODE_ENV: process.env.NODE_ENV, PATH: process.env.PATH, OMP_THREAD_LIMIT: "1" },
      },
      (error, text) => (error ? reject(error) : resolve(text.trim())),
    );
    child.stdin?.on("error", reject);
    child.stdin?.end(jpeg);
  });
}
