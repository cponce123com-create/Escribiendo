import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { canPerform } from "@/lib/books/permissions";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/db";
import { abrirArchivoTemporal } from "@/lib/export/file-cache";
import { datedFileName, type DownloadProblem } from "@/lib/export/download-links";
import { generateFile } from "@/lib/export/generate";
import { resolveExportJobInput } from "@/lib/export/reproduce";
import { verifyDownload } from "@/lib/export/signature";
import { liberarHuecoDeExportacion, reservarHuecoDeExportacion } from "@/lib/export/slot";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { isAppError, toSafeErrorMessage } from "@/lib/errors";
import { createHash } from "node:crypto";

/**
 * Descarga de un archivo de exportación.
 *
 * El archivo **no se guarda**: se genera aquí, a partir de las versiones del
 * manuscrito que guardó el trabajo. Los recursos externos y la versión del
 * generador pueden cambiar: esto no equivale a un archivo histórico inmutable.
 *
 * La descarga exige sesión y una firma de corta duración: la dirección
 * caduca y no sirve para siempre.
 */

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ jobId: string }>;
}

/**
 * Limpia el nombre de descarga.
 *
 * El nombre se guarda en la base de datos, pero un valor manipulado no debe
 * poder romper la cabecera ni cambiar el tipo de archivo que recibe el
 * navegador. Se eliminan controles, comillas y separadores de ruta.
 */
function safeFileName(value: string, fallback: string): string {
  const base = value.split(/[\\/]/u).pop() ?? fallback;
  const cleaned = base.replace(/[\u0000-\u001f\u007f"]/gu, "").trim();

  return cleaned.length > 0 ? cleaned : fallback;
}

function contentDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\u0020-\u007e]/gu, "_").replace(/["\\]/gu, "_");
  const encoded = encodeURIComponent(fileName).replace(
    /['()*]/gu,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );

  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/** Huella guardada con el trabajo; los antiguos no la tienen. */
function readSha256(metadata: unknown): string | null {
  const value =
    metadata && typeof metadata === "object" && !Array.isArray(metadata) && "sha256" in metadata
      ? metadata.sha256
      : null;

  return typeof value === "string" && /^[a-f0-9]{64}$/u.test(value) ? value : null;
}

/**
 * Fallo de una descarga.
 *
 * Al pulsar un enlace, el navegador mostraría el JSON en bruto: en ese caso se
 * vuelve a la página de exportación, que explica qué pasó.
 */
function failure(
  request: Request,
  bookId: string,
  problem: DownloadProblem,
  error: string,
  status: number,
  headers: Record<string, string> = {},
): NextResponse {
  if (request.headers.get("sec-fetch-mode") === "navigate")
    return new NextResponse(null, {
      status: 303,
      headers: {
        Location: `/books/${bookId}/export?descarga=${problem}`,
        "Cache-Control": "no-store",
      },
    });

  return NextResponse.json(
    { error },
    { status, headers: { "Cache-Control": "no-store", ...headers } },
  );
}

function fileResponse(
  body: BodyInit,
  bytes: number,
  mimeType: string,
  fileName: string,
): NextResponse {
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": mimeType,
      "Content-Length": String(bytes),
      "Content-Disposition": contentDisposition(fileName),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Download-Options": "noopen",
    },
  });
}

export async function GET(request: Request, context: RouteContext): Promise<NextResponse> {
  const session = await getSession();

  if (!session) {
    return NextResponse.json({ error: "No hay sesión." }, { status: 401 });
  }

  if (!canPerform(session.workspace.role, "export:create")) {
    return NextResponse.json(
      { error: "No tienes permisos para descargar exportaciones." },
      { status: 403 },
    );
  }

  const { jobId } = await context.params;
  const job = await prisma.exportJob.findFirst({
    where: {
      id: jobId,
      book: { workspaceId: session.workspace.id, deletedAt: null },
    },
    select: {
      id: true,
      bookId: true,
      format: true,
      status: true,
      sectionVersions: true,
      createdAt: true,
      options: true,
      resultMetadata: true,
    },
  });

  if (!job) {
    return NextResponse.json({ error: "El trabajo no existe." }, { status: 404 });
  }

  // Cada descarga vuelve a generar el archivo; se acota la frecuencia para que
  // no se convierta en una vía de agotamiento de CPU/memoria.
  const rateLimit = consumeRateLimit({
    scope: "export-download",
    identifier: session.user.id,
    limit: 60,
    windowMs: 60 * 60 * 1_000,
  });

  if (!rateLimit.allowed) {
    return failure(
      request,
      job.bookId,
      "limite",
      "Demasiadas descargas. Espera antes de volver a intentarlo.",
      429,
      { "Retry-After": String(rateLimit.retryAfterSeconds) },
    );
  }

  const url = new URL(request.url);
  const signature = url.searchParams.get("signature") ?? "";
  const expires = Number(url.searchParams.get("expires") ?? "0");

  if (!verifyDownload(signature, { jobId, userId: session.user.id, expiresAt: expires })) {
    return failure(
      request,
      job.bookId,
      "caducada",
      "La descarga ha caducado o la dirección no es válida.",
      403,
    );
  }

  // Solo se descarga un trabajo terminado. Un trabajo fallido o a medias
  // regeneraría el archivo con el contenido actual, que no es lo que se le
  // pidió a la persona.
  if (job.status !== "COMPLETED") {
    return failure(
      request,
      job.bookId,
      "error",
      "Este trabajo de exportación no está terminado.",
      409,
    );
  }

  // Lo normal es descargar justo después de generar: se entrega ese mismo
  // archivo, sin volver a componer el libro ni a bajar sus imágenes.
  const stored = await abrirArchivoTemporal(job.id, readSha256(job.resultMetadata));
  const storedOptions = (job.options ?? {}) as { fileName?: string; mimeType?: string };

  if (stored && storedOptions.fileName && storedOptions.mimeType) {
    return fileResponse(
      stored.stream,
      stored.bytes,
      storedOptions.mimeType,
      datedFileName(safeFileName(storedOptions.fileName, "libro"), job.createdAt),
    );
  }

  // La descarga vuelve a generar el archivo: también necesita el hueco, para
  // que dos descargas de libros grandes no se queden sin memoria a la vez.
  const reserva = reservarHuecoDeExportacion();
  if (reserva === null) {
    return failure(
      request,
      job.bookId,
      "ocupada",
      "Ya hay una exportación en marcha. Espera a que termine.",
      429,
    );
  }

  try {
    // La misma resolución que usa la generación: el archivo descargado es el
    // que se generó, con su portada y su maqueta, no una versión nueva.
    const input = await resolveExportJobInput(session, job);
    const file = await generateFile(input);

    const expected = readSha256(job.resultMetadata);
    const actual = createHash("sha256").update(file.bytes).digest("hex");
    if (!expected) {
      return failure(
        request,
        job.bookId,
        "antigua",
        "Esta exportación antigua no tiene una huella verificable. Genera una copia nueva desde Exportación.",
        409,
      );
    }
    if (actual !== expected) {
      return failure(
        request,
        job.bookId,
        "antigua",
        "El archivo ya no coincide con la edición original. Genera una copia nueva desde Exportación.",
        409,
      );
    }

    const options = (job.options ?? {}) as { fileName?: string };
    const fileName = datedFileName(
      safeFileName(options.fileName ?? file.fileName, file.fileName),
      job.createdAt,
    );

    return fileResponse(
      file.bytes as unknown as BodyInit,
      file.bytes.length,
      file.mimeType,
      fileName,
    );
  } catch (error) {
    logger.error("export.download_error", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });

    return failure(
      request,
      job.bookId,
      "error",
      toSafeErrorMessage(error, "No se ha podido generar el archivo de exportación."),
      isAppError(error) ? error.status : 500,
    );
  } finally {
    liberarHuecoDeExportacion(reserva);
  }
}
