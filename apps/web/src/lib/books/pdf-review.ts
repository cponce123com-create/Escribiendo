import "server-only";
import { execFile } from "node:child_process";
import path from "node:path";
import type { PDFDocumentProxy } from "pdfjs-dist";

export function pdfOcrLanguage() {
  const lang = process.env.PDF_OCR_LANGUAGE;
  return lang === "spa" || lang === "eng" ? lang : null;
}

async function renderPage<T>(
  pdf: PDFDocumentProxy,
  number: number,
  edge: number,
  read: (
    canvas: HTMLCanvasElement & { toBuffer: (type: string, quality: number) => Buffer },
    w: number,
    h: number,
  ) => T,
) {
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
    return read(surface.canvas, w, h);
  } finally {
    factory.destroy(surface);
    page.cleanup();
  }
}

export function raster(pdf: PDFDocumentProxy, number: number, edge: number) {
  return renderPage(pdf, number, edge, (canvas) =>
    canvas.toBuffer("image/jpeg", edge > 1000 ? 90 : 74),
  );
}

// Una página a la vez para limitar el pico de memoria del proceso web.
let recognizing = false;
export async function recognizePage(pdf: PDFDocumentProxy, number: number) {
  const lang = pdfOcrLanguage();
  if (!lang) throw new Error("OCR inactivo");
  if (recognizing) throw new Error("OCR_BUSY");
  recognizing = true;
  try {
    const spanish = lang === "spa";
    const { data, width, height } = await renderPage(
      pdf,
      number,
      spanish ? 1600 : 1800,
      (canvas, width, height) => {
        const data = spanish
          ? Buffer.from(canvas.getContext("2d")!.getImageData(0, 0, width, height).data.buffer)
          : canvas.toBuffer("image/jpeg", 90);
        return { data, width, height };
      },
    );
    const web =
      path.basename(process.cwd()) === "web"
        ? process.cwd()
        : path.join(process.cwd(), "apps", "web");
    const script = path.join(web, "scripts", "ocr-es.mjs");
    return await new Promise<string>((resolve, reject) => {
      const child = execFile(
        spanish ? process.execPath : "tesseract",
        spanish
          ? [
              "--max-old-space-size=64",
              "--max-semi-space-size=1",
              "--v8-pool-size=1",
              script,
              String(width),
              String(height),
            ]
          : ["stdin", "stdout", "-l", lang],
        {
          timeout: 12000,
          killSignal: "SIGKILL",
          maxBuffer: 256 * 1024,
          env: {
            NODE_ENV: process.env.NODE_ENV,
            PATH: process.env.PATH,
            OMP_THREAD_LIMIT: "1",
            UV_THREADPOOL_SIZE: "1",
            MALLOC_ARENA_MAX: "2",
          },
        },
        (error, text) => (error ? reject(error) : resolve(text.trim())),
      );
      child.stdin?.on("error", () => child.kill("SIGKILL"));
      child.stdin?.end(data);
    });
  } finally {
    recognizing = false;
  }
}
