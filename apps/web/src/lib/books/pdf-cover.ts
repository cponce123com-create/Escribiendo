import type { PDFDocumentProxy, OPS } from "pdfjs-dist";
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

/** Extrae las imágenes independientes en el orden de lectura. No convierte
 * páginas completas en ilustraciones ni vuelve a descargar recursos. */
export async function readInteriorGraphics(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  ops: typeof OPS,
  budget: { bytes: number; count: number },
  textBaselines: number[] = [],
) {
  const page = await pdf.getPage(pageNumber);
  const graphics: {
    y: number;
    src: string;
    widthPx: number;
    heightPx: number;
    widthPercent: number;
  }[] = [];
  if (page.rotate || !budget.count || budget.bytes < 1024) return graphics;
  const view = page.getViewport({ scale: 1 });
  const list = await page.getOperatorList();
  let m = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];
  const factory = pdf.canvasFactory as {
    create: (
      w: number,
      h: number,
    ) => { canvas: HTMLCanvasElement & { toBuffer: (format: string, quality: number) => Buffer } };
    destroy: (s: object) => void;
  };
  let attempts = 0;
  for (const [i, op] of list.fnArray.entries()) {
    if (!budget.count || attempts >= 12) break;
    if (op === ops.save) stack.push(m);
    if (op === ops.restore) m = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    if (op === ops.transform) {
      const [a, b, c, d, x, y] = list.argsArray[i];
      const [A, B, C, D, X, Y] = m as [number, number, number, number, number, number];
      m = [
        A * a + C * b,
        B * a + D * b,
        A * c + C * d,
        B * c + D * d,
        A * x + C * y + X,
        B * x + D * y + Y,
      ];
    }
    if (op !== ops.paintImageXObject) continue;
    const [w, b, c, h, x, y] = m as [number, number, number, number, number, number];
    if (b || c || !(w >= 20 && h >= 20 && w <= view.width && h < view.height * 0.94)) continue;
    const scale = Math.min(2.5, 1100 / Math.max(w, h), list.argsArray[i][1] / w);
    const widthPx = Math.round(w * scale),
      heightPx = Math.round(h * scale);
    if (!(widthPx >= 24 && heightPx >= 24)) continue;
    const viewport = page.getViewport({ scale });
    const [left, top] = viewport.convertToViewportPoint(x, y + h);
    if (
      left === undefined ||
      top === undefined ||
      left < 0 ||
      top < 0 ||
      left + widthPx > viewport.width + 1 ||
      top + heightPx > viewport.height + 1
    )
      continue;
    attempts++;
    let surface = factory.create(widthPx, heightPx);
    let savedHeight = heightPx;
    try {
      await page.render({
        canvas: surface.canvas,
        viewport,
        transform: [1, 0, 0, 1, -left, -top],
        // El rectángulo puede contener texto superpuesto. Solo pintar este XObject.
        operationsFilter: (j: number) =>
          j === i ||
          [ops.save, ops.restore, ops.transform, ops.dependency].some(
            (op) => op === list.fnArray[j],
          ),
      }).promise;
      // En algunas portadillas la firma está sobre el margen blanco de
      // la imagen. Evitar que ese margen vuelva a desplazarla al componer.
      if (
        w > view.width * 0.65 &&
        textBaselines.length <= 5 &&
        textBaselines.some((base) => base > y && base < y + h / 2)
      ) {
        const context = surface.canvas.getContext("2d");
        if (context) {
          const pixels = context.getImageData(0, 0, widthPx, heightPx);
          const crop = titleBounds(pixels.data, widthPx, heightPx);
          if (crop) {
            const trimmed = factory.create(widthPx, crop.height);
            const ctx = trimmed.canvas.getContext("2d");
            if (ctx) {
              ctx.putImageData(pixels, 0, -crop.top);
              factory.destroy(surface);
              surface = trimmed;
              savedHeight = crop.height;
            } else factory.destroy(trimmed);
          }
        }
      }
      for (const quality of [92, 75, 55]) {
        const data = surface.canvas.toBuffer("image/jpeg", quality);
        if (data.length > Math.min(144 * 1024, budget.bytes)) continue;
        budget.bytes -= data.length;
        budget.count--;
        graphics.push({
          y: y + h / 2,
          src: "data:image/jpeg;base64," + data.toString("base64"),
          widthPx,
          heightPx: savedHeight,
          widthPercent: Math.min(100, Math.round((132 * w) / view.width)),
        });
        break;
      }
    } finally {
      factory.destroy(surface);
    }
  }
  return graphics.sort((a, b) => b.y - a.y);
}

/** Recortar exclusivamente bandas blancas en un rótulo horizontal.
 * Mantener aire a ambos lados de la tinta y el ancho original. */
export function titleBounds(data: Uint8ClampedArray, width: number, height: number) {
  let first = height,
    last = -1;
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const p = (row * width + col) * 4;
      if (data[p + 3]! > 0 && Math.min(data[p]!, data[p + 1]!, data[p + 2]!) < 254) {
        first = Math.min(first, row);
        last = row;
        break;
      }
    }
  }
  if (last < first || last - first > height * 0.5) return null;
  const top = Math.max(0, first - Math.round(width * 0.175));
  const bottom = Math.min(height, last + 1 + Math.round(width * 0.08));
  return bottom - top < height ? { top, height: bottom - top } : null;
}
