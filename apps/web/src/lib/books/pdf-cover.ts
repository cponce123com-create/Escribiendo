import type { PDFDocumentProxy } from "pdfjs-dist";
export interface ImportedCover {
  url: string;
  width: number;
  height: number;
  bytes: number;
}

// Solo se rasteriza una primera página gráfica tras detectar texto en el
// resto del libro. La imagen nunca se envía a un proveedor externo.
export async function readPdfCover(
  pdf: PDFDocumentProxy,
  imageOp: number,
  transformOp: number,
): Promise<ImportedCover | undefined> {
  const page = await pdf.getPage(1);
  const view = page.getViewport({ scale: 1 });
  if (!(view.width > 0 && view.height > view.width && view.height / view.width < 2.5)) return;
  const ops = await page.getOperatorList();
  const image = ops.fnArray.indexOf(imageOp);
  if (image < 0) return;
  const matrix = ops.fnArray.lastIndexOf(transformOp, image);
  const m = ops.argsArray[matrix];
  if (!m || Math.abs(m[0]) < view.width * 0.85 || Math.abs(m[3]) < view.height * 0.85) return;
  const viewport = page.getViewport({
    scale: Math.min(1600, ops.argsArray[image][2]) / view.height,
  });
  const width = Math.ceil(viewport.width),
    height = Math.ceil(viewport.height);
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 120 || height > 1601)
    return;
  const factory = pdf.canvasFactory as {
    create: (
      w: number,
      h: number,
    ) => { canvas: HTMLCanvasElement & { toBuffer: (format: string, quality: number) => Buffer } };
    destroy: (surface: object) => void;
  };
  const surface = factory.create(width, height);
  try {
    await page.render({ canvas: surface.canvas, viewport }).promise;
    for (const quality of [92, 78, 60]) {
      const data = surface.canvas.toBuffer("image/jpeg", quality);
      if (data.length <= 384 * 1024)
        return {
          url: "data:image/jpeg;base64," + data.toString("base64"),
          width,
          height,
          bytes: data.length,
        };
    }
  } finally {
    factory.destroy(surface);
  }
}
