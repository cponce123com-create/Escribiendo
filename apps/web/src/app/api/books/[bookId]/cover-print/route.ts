import { NextResponse } from "next/server";
import { z } from "zod";
import { buildPdf, type ExportImageAsset } from "@escribiendo/export-engine";
import { getSession } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/auth/audit";
import { canPerform } from "@/lib/books/permissions";
import type { CoverPicture } from "@/lib/covers/print-cover";
import { composeFromSource, loadPrintCoverSource } from "@/lib/covers/print-cover-data";
import { printCoverSettingsSchema } from "@/lib/covers/print-cover-settings";
import { toSafeErrorMessage } from "@/lib/errors";
import { loadPdfFonts } from "@/lib/export/fonts";
import { fileNameFor } from "@/lib/export/generate";
import { loadCoverAsset } from "@/lib/export/images";
import { liberarHuecoDeExportacion, reservarHuecoDeExportacion } from "@/lib/export/slot";
import { logger } from "@/lib/logger";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { assertRequestOrigin } from "@/lib/security/request-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function failure(message: string, status: number): NextResponse {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

/** Genera la cubierta completa (contraportada, lomo y portada) en un PDF. */
export async function POST(
  request: Request,
  context: { params: Promise<{ bookId: string }> },
): Promise<NextResponse> {
  try {
    assertRequestOrigin(request);
  } catch {
    return failure("Origen no autorizado.", 403);
  }

  const session = await getSession();

  if (!session) return failure("No hay sesión.", 401);
  if (!canPerform(session.workspace.role, "export:create"))
    return failure("No tienes permisos para exportar en este espacio de trabajo.", 403);

  const rateLimit = consumeRateLimit({
    scope: "export-create",
    identifier: session.user.id,
    limit: 30,
    windowMs: 60 * 60 * 1_000,
  });

  if (!rateLimit.allowed)
    return failure("Demasiadas exportaciones en la última hora. Espera un poco.", 429);

  const bookId = z
    .string()
    .uuid()
    .safeParse((await context.params).bookId);
  const parsed = printCoverSettingsSchema.safeParse(await request.json().catch(() => null));

  if (!bookId.success) return failure("El libro no es válido.", 400);
  if (!parsed.success)
    return failure(parsed.error.issues[0]?.message ?? "Revisa los datos de la cubierta.", 400);

  const source = await loadPrintCoverSource(session, bookId.data);

  if (source === "SIN_LIBRO") return failure("El libro no existe.", 404);
  if (source === "SIN_MAQUETA")
    return failure("Elige primero un estilo y un tamaño en Maquetación.", 409);
  if (!source.cover) return failure("Añade primero la portada del libro.", 409);

  const reserva = reservarHuecoDeExportacion();

  if (reserva === null)
    return failure("Ya hay una exportación en marcha. Espera a que termine.", 429);

  try {
    const settings = parsed.data;
    const [fonts, front, logo, photo] = await Promise.all([
      loadPdfFonts(source.garamond),
      loadCoverAsset(source.cover.url),
      source.logo ? loadCoverAsset(source.logo.url) : null,
      source.photo ? loadCoverAsset(source.photo.url) : null,
    ]);

    if (!front) return failure("No se pudo recuperar la portada. Inténtalo de nuevo.", 503);

    const picture = (asset: ExportImageAsset): CoverPicture => ({
      data: asset.data,
      widthPx: asset.width,
      heightPx: asset.height,
    });
    const { page, problems } = composeFromSource(
      source,
      settings,
      {
        front: picture(front),
        logo: logo ? picture(logo) : null,
        photo: photo ? picture(photo) : null,
      },
      fonts,
    );
    const blocking = problems.find((problem) => problem.blocking);

    if (blocking) return failure(blocking.message, 422);

    const title = source.bookTitle;
    const pdf = buildPdf({
      title: `${title} · Cubierta`,
      author: settings.spineAuthor,
      subject: "Cubierta para imprenta",
      createdAt: new Date(),
      language: "es",
      pages: [page],
      ...(fonts ? { fonts: fonts.programs } : {}),
    });

    await writeAuditLog({
      action: "EXPORT_REQUESTED",
      entityType: "Book",
      entityId: source.bookId,
      workspaceId: session.workspace.id,
      actorId: session.user.id,
      metadata: { format: "PRINT_COVER" },
    });

    return new NextResponse(pdf.bytes as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(pdf.bytes.length),
        "Content-Disposition": `attachment; filename="cubierta-${fileNameFor(title, "PDF_PRINT")}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    logger.error("export.print_cover_error", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });

    return failure(toSafeErrorMessage(error, "No se ha podido generar la cubierta."), 500);
  } finally {
    liberarHuecoDeExportacion(reserva);
  }
}
