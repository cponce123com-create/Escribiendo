import "server-only";
import {
  prepareImageAsset,
  type ExportImageAsset,
  type ExportImageMap,
  type ImageBox,
  type ImageTarget,
} from "@escribiendo/export-engine";
import { withCloudinaryTransformation } from "@/lib/covers/cloudinary-url";
import { getCloudinaryConfig } from "@/lib/env";
import { logger } from "@/lib/logger";

/**
 * Resolución de imágenes para un archivo de exportación.
 *
 * Solo se descargan URLs de la cuenta de Cloudinary configurada. Un manuscrito
 * podría contener una URL arbitraria; descargarla desde el servidor sería una
 * puerta abierta a SSRF. Las imágenes no permitidas se omiten y el exportador
 * deja un marcador visible, nunca las elimina en silencio.
 */

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_IMAGES = 80;
const FETCH_TIMEOUT_MS = 15_000;
/** De dos en dos: cada imagen abierta ocupa decenas de MB en una instancia de 512. */
const CONCURRENCY = 2;
/** Un corte de red puntual no puede dejar el libro sin una ilustración. */
const FETCH_ATTEMPTS = 3;
const RETRY_DELAY_MS = 400;

export type ImageFailure = "origen" | "descarga" | "formato";

export function isAllowedImageSource(src: string): boolean {
  try {
    const url = new URL(src);

    if (url.protocol !== "https:") {
      return false;
    }

    const config = getCloudinaryConfig();

    if (!config) {
      return false;
    }

    return (
      url.origin === "https://res.cloudinary.com" &&
      !url.username &&
      !url.password &&
      url.pathname.startsWith(`/${config.cloudName}/image/upload/`)
    );
  } catch {
    return false;
  }
}

export async function fetchImageBytes(src: string): Promise<Uint8Array | null> {
  if (!isAllowedImageSource(src)) {
    return null;
  }

  for (let attempt = 1; ; attempt += 1) {
    const result = await fetchImageOnce(src);

    if (result !== "reintentar") return result;
    if (attempt >= FETCH_ATTEMPTS) return null;

    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS * attempt));
  }
}

/** Una petición. Solo los fallos pasajeros (red, 429 y 5xx) piden repetirla. */
async function fetchImageOnce(src: string): Promise<Uint8Array | null | "reintentar"> {
  const controller = new AbortController();
  try {
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(FETCH_TIMEOUT_MS)]);
    let url = src;
    let response: Response;
    for (let redirects = 0; ; redirects += 1) {
      response = await fetch(url, {
        signal,
        redirect: "manual",
        headers: { "User-Agent": "ESCRIBIENDO/1.0" },
      });
      if (response.ok) break;
      await response.body?.cancel();
      if (response.status === 429 || response.status >= 500) return "reintentar";
      const location = response.headers.get("location");
      if (![301, 302, 303, 307, 308].includes(response.status) || !location || redirects >= 3) {
        return null;
      }
      url = new URL(location, url).href;
      if (!isAllowedImageSource(url)) return null;
    }

    const declaredSize = Number(response.headers.get("content-length") ?? "0");

    if (Number.isFinite(declaredSize) && declaredSize > MAX_IMAGE_BYTES) {
      controller.abort();
      await response.body?.cancel().catch(() => undefined);
      return null;
    }

    if (!response.body) return null;
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_IMAGE_BYTES) {
          controller.abort();
          await reader.cancel().catch(() => undefined);
          return null;
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    if (!total) return null;
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return bytes;
  } catch (error) {
    controller.abort();
    logger.warn("export.image_fetch_failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });

    return "reintentar";
  }
}

/** Lado máximo que necesita una hoja a 300 ppp; el resto solo ocupa memoria. */
const EXPORT_SIDE_PX = 2_400;

/**
 * Dirección reducida de una imagen grande.
 *
 * Cloudinary la entrega ya a tamaño de imprenta. Solo se pide para originales
 * sin transformaciones previas; si la cuenta no la admite, se usa el original.
 */
function reducedSource(src: string): string | null {
  return /\/image\/upload\/v\d+\//u.test(src)
    ? withCloudinaryTransformation(src, `c_limit,w_${EXPORT_SIDE_PX},h_${EXPORT_SIDE_PX},q_92`)
    : null;
}

export interface LoadedExportImages {
  assets: Map<string, ExportImageAsset>;
  /** URLs que no se han podido resolver. */
  omitted: string[];
  /** Motivo de cada URL omitida. */
  failures: Map<string, ImageFailure>;
}

export async function loadExportImages(input: {
  sources: readonly string[];
  target: ImageTarget;
  provided?: ExportImageMap;
  /** Imágenes que superan el tamaño de imprenta y conviene pedir reducidas. */
  large?: ReadonlySet<string>;
  /** Tamaño máximo en píxeles de las imágenes del interior. */
  box?: ImageBox;
  /** La portada, que puede ampliarse al recortarla, conserva toda su resolución. */
  fullSize?: string;
}): Promise<LoadedExportImages> {
  const assets = new Map<string, ExportImageAsset>(input.provided ?? []);
  const omitted: string[] = [];
  const failures = new Map<string, ImageFailure>();
  const omit = (src: string, reason: ImageFailure): void => {
    omitted.push(src);
    failures.set(src, reason);
  };
  const allPending = [...new Set(input.sources)].filter(
    (src) => src.length > 0 && !assets.has(src),
  );
  const pending = allPending.slice(0, MAX_IMAGES);

  if (pending.length === 0) {
    return { assets, omitted, failures };
  }

  let cursor = 0;

  const worker = async (): Promise<void> => {
    while (cursor < pending.length) {
      const index = cursor;
      cursor += 1;
      const src = pending[index];

      if (!src) {
        continue;
      }

      if (!isAllowedImageSource(src)) {
        omit(src, "origen");
        continue;
      }

      const reduced = input.large?.has(src) ? reducedSource(src) : null;
      const bytes =
        (reduced ? await fetchImageBytes(reduced) : null) ?? (await fetchImageBytes(src));

      if (!bytes) {
        omit(src, "descarga");
        continue;
      }

      const prepared = await prepareImageAsset(
        bytes,
        input.target,
        src === input.fullSize ? undefined : input.box,
      );

      if (!prepared) {
        omit(src, "formato");
        continue;
      }

      assets.set(src, prepared);
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, pending.length) }, () => worker()));

  // Las URLs que superan el límite tampoco se resuelven.
  for (const src of allPending.slice(MAX_IMAGES)) omit(src, "descarga");

  return { assets, omitted, failures };
}

const EMBEDDED_JPEG_PREFIX = "data:image/jpeg;base64,";

/** Prepara la portada, venga de Cloudinary o incrustada por una importación. */
export async function loadCoverAsset(src: string): Promise<ExportImageAsset | null> {
  const bytes = src.startsWith(EMBEDDED_JPEG_PREFIX)
    ? new Uint8Array(Buffer.from(src.slice(EMBEDDED_JPEG_PREFIX.length), "base64"))
    : await fetchImageBytes(src);

  return bytes ? prepareImageAsset(bytes, "pdf") : null;
}
