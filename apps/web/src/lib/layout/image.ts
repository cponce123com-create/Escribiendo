import type { TiptapNode } from "@escribiendo/book-schema";
import {
  normalizeImageAlignment,
  normalizeImagePlacement,
  normalizeImageWidthPercent,
  type EditorialImage,
} from "@escribiendo/editorial-engine";

/**
 * Lectura de una imagen de Tiptap.
 *
 * Se comparte entre la vista previa y la exportación para que ambas rutas
 * interpreten los mismos atributos. La URL se limita a HTTP(S): una imagen no
 * puede introducir `javascript:` ni un `data:` gigantesco en el manuscrito.
 */

function textAttribute(node: TiptapNode, name: string): string {
  const value = node.attrs?.[name];

  return typeof value === "string" ? value.trim() : "";
}

function positiveInteger(value: unknown): number | undefined {
  const parsed = typeof value === "number" ? value : Number(value);

  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : undefined;
}

export function safeImageSource(value: unknown): string | undefined {
  if (typeof value !== "string" || value.trim().length === 0) {
    return undefined;
  }

  try {
    const url = new URL(value);

    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function isImportedJpeg(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 196631 &&
    /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/u.test(value)
  );
}

/** Motivo por el que una imagen del manuscrito no se puede mostrar ni exportar. */
export type ImageSourceProblem = "vacia" | "incrustada" | "externa";

/**
 * Comprueba el origen de una imagen del manuscrito.
 *
 * Solo se componen las imágenes de la biblioteca (Cloudinary) y los JPEG
 * pequeños que incrusta el importador. Una imagen pegada desde otra web o como
 * `data:` se ve en el editor, pero no llega ni a la vista previa ni al archivo.
 */
export function imageSourceProblem(value: unknown): ImageSourceProblem | null {
  if (typeof value !== "string" || value.trim().length === 0) return "vacia";
  if (isImportedJpeg(value)) return null;
  if (/^data:/iu.test(value)) return "incrustada";
  return /^https:\/\/res\.cloudinary\.com\//iu.test(value) ? null : "externa";
}

/** Convierte los atributos del nodo `image` en el modelo editorial común. */
export function editorialImageFromNode(node: TiptapNode): EditorialImage {
  const src = isImportedJpeg(node.attrs?.src) ? node.attrs.src : safeImageSource(node.attrs?.src);
  const alt = textAttribute(node, "alt");
  const caption = textAttribute(node, "caption");
  const widthPx = positiveInteger(node.attrs?.widthPx);
  const heightPx = positiveInteger(node.attrs?.heightPx);
  const placement = normalizeImagePlacement(node.attrs?.placement);

  return {
    ...(src ? { src } : {}),
    ...(alt ? { alt } : {}),
    ...(caption ? { caption } : {}),
    ...(widthPx ? { widthPx } : {}),
    ...(heightPx ? { heightPx } : {}),
    widthPercent: normalizeImageWidthPercent(node.attrs?.widthPercent),
    alignment: normalizeImageAlignment(node.attrs?.alignment),
    ...(placement === "auto" ? {} : { placement }),
  };
}
