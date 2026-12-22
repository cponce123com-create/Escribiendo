import sharp from "sharp";
import type { ExportImageAsset } from "./assets";

/**
 * Normalización de imágenes para exportación.
 *
 * PDF solo entiende de forma directa JPEG, así que toda imagen se convierte a
 * JPEG RGB con fondo blanco. EPUB y DOCX admiten PNG; se conserva la
 * transparencia cuando existe. El tamaño se limita para proteger la memoria de
 * Render Free, sin ampliar las imágenes pequeñas.
 */

export type ImageTarget = "pdf" | "epub" | "docx";

export interface ImageBox {
  width: number;
  height: number;
}

// Sin caché ni hilos de más: con 512 MB, veinticinco ilustraciones bastaban para
// que el servidor se quedara sin memoria a mitad de la exportación.
sharp.cache(false);
sharp.concurrency(1);

const MAX_SIDE_PX = 2_400;
const JPEG_QUALITY = 90;

export async function prepareImageAsset(
  input: Uint8Array,
  target: ImageTarget,
  /** Tamaño máximo en píxeles; no puede superar el límite general. */
  box: ImageBox = { width: MAX_SIDE_PX, height: MAX_SIDE_PX },
): Promise<ExportImageAsset | null> {
  if (input.length === 0) {
    return null;
  }

  // Un archivo con un defecto leve se ve bien en el navegador: antes de darlo
  // por perdido se vuelve a leer sin exigir que sea perfecto.
  return (
    (await convertImage(input, target, box, "error")) ?? convertImage(input, target, box, "none")
  );
}

async function convertImage(
  input: Uint8Array,
  target: ImageTarget,
  box: ImageBox,
  failOn: "error" | "none",
): Promise<ExportImageAsset | null> {
  try {
    const metadata = await sharp(input, { failOn }).metadata();
    const hasAlpha = metadata.hasAlpha === true;
    const pipeline = sharp(input, { failOn })
      .rotate()
      .resize({
        width: Math.min(MAX_SIDE_PX, box.width),
        height: Math.min(MAX_SIDE_PX, box.height),
        fit: "inside",
        withoutEnlargement: true,
      });

    if (target === "pdf" || !hasAlpha) {
      const { data, info } = await pipeline
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: JPEG_QUALITY, chromaSubsampling: "4:4:4" })
        .toBuffer({ resolveWithObject: true });

      return {
        data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
        mimeType: "image/jpeg",
        extension: "jpg",
        width: info.width,
        height: info.height,
      };
    }

    const { data, info } = await pipeline
      .png({ compressionLevel: 9 })
      .toBuffer({ resolveWithObject: true });

    return {
      data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
      mimeType: "image/png",
      extension: "png",
      width: info.width,
      height: info.height,
    };
  } catch {
    return null;
  }
}

/** Sello de portadilla en el mismo formato y presupuesto que los JPEG del importador. */
export async function prepareTitleLogo(input: Uint8Array) {
  if (!input.length || input.length > 4 * 1024 * 1024) return null;
  try {
    const source = sharp(input, { limitInputPixels: 16000000, failOn: "error" });
    const metadata = await source.metadata();
    if (!["png", "jpeg", "webp"].includes(metadata.format ?? "") || (metadata.pages ?? 1) > 1)
      return null;
    for (const side of [900, 600, 400]) {
      const { data, info } = await source
        .clone()
        .rotate()
        .resize({
          width: side,
          height: side,
          fit: "inside",
          withoutEnlargement: true,
        })
        .flatten({ background: "#fff" })
        .jpeg({ quality: 92, chromaSubsampling: "4:4:4" })
        .toBuffer({ resolveWithObject: true });
      if (data.length <= 144 * 1024)
        return {
          src: "data:image/jpeg;base64," + data.toString("base64"),
          widthPx: info.width,
          heightPx: info.height,
        };
    }
  } catch {
    return null;
  }
  return null;
}
