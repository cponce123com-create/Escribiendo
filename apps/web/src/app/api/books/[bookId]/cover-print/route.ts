import { NextResponse } from "next/server";
import { z } from "zod";
import { buildPdf } from "@escribiendo/export-engine";
import { getSession } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/auth/audit";
import { getBookCover } from "@/lib/books/covers";
import { canPerform } from "@/lib/books/permissions";
import { getBookHeading } from "@/lib/books/queries";
import { isbn13Digits } from "@/lib/covers/ean13";
import { composePrintCover, CoverTextOverflowError } from "@/lib/covers/print-cover";
import { computePrintCoverLayout, findPaperStock } from "@/lib/covers/print-layout";
import { loadBookMatter } from "@/lib/editorial/book-matter";
import { toSafeErrorMessage } from "@/lib/errors";
import { loadPdfFonts } from "@/lib/export/fonts";
import { fileNameFor } from "@/lib/export/generate";
import { loadCoverAsset } from "@/lib/export/images";
import { liberarHuecoDeExportacion, reservarHuecoDeExportacion } from "@/lib/export/slot";
import { getBookEdition } from "@/lib/layout/profiles";
import { loadPreviewSections } from "@/lib/layout/preview";
import { logger } from "@/lib/logger";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { assertRequestOrigin } from "@/lib/security/request-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  pageCount: z.number().int().min(24, "Un libro encolado necesita al menos 24 páginas.").max(2_000),
  paper: z.string().refine((id) => findPaperStock(id) !== undefined, "Elige un papel de la lista."),
  /** Grosor que dio la imprenta; si falta, se calcula con el papel. */
  spineMm: z.number().min(1).max(120).nullable(),
  background: z.string().regex(/^#[0-9a-f]{6}$/iu, "El color no es válido."),
  backText: z.string().max(4_000, "El texto de la contraportada es demasiado largo."),
  reserveBarcode: z.boolean(),
});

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
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));

  if (!bookId.success) return failure("El libro no es válido.", 400);
  if (!parsed.success)
    return failure(parsed.error.issues[0]?.message ?? "Revisa los datos de la cubierta.", 400);

  const [book, edition, cover] = await Promise.all([
    getBookHeading(session, bookId.data),
    getBookEdition(session, bookId.data),
    getBookCover(session, bookId.data),
  ]);

  if (!book) return failure("El libro no existe.", 404);
  if (!edition?.profile) return failure("Elige primero un estilo y un tamaño en Maquetación.", 409);
  if (!cover) return failure("Añade primero la portada del libro.", 409);

  const reserva = reservarHuecoDeExportacion();

  if (reserva === null)
    return failure("Ya hay una exportación en marcha. Espera a que termine.", 429);

  try {
    const sections = await loadPreviewSections(session, book.id);
    const [matter, fonts, asset] = await Promise.all([
      loadBookMatter(session, book.id, sections),
      loadPdfFonts(edition.template?.config.serifFace === "garamond"),
      loadCoverAsset(cover.url),
    ]);

    if (!asset) return failure("No se pudo recuperar la portada. Inténtalo de nuevo.", 503);

    const options = parsed.data;
    const { pageWidthMm, pageHeightMm } = edition.profile;
    const layout = computePrintCoverLayout({
      trimWidthMm: pageWidthMm,
      trimHeightMm: pageHeightMm,
      pageCount: options.pageCount,
      paperCaliperMm: findPaperStock(options.paper)!.caliperMm,
      bleedMm: 0,
      safetyMm: 0,
      dpi: 300,
      withBleed: false,
    });
    const isbn = isbn13Digits(matter?.legal?.isbn);
    const title = matter?.legal?.title ?? book.title;
    const author = matter?.legal?.author ?? "";
    const page = composePrintCover({
      trimWidthMm: pageWidthMm,
      trimHeightMm: pageHeightMm,
      spineWidthMm: options.spineMm ?? layout.spineWidthMm,
      title,
      author,
      publisher: matter?.legal?.publisherName ?? "",
      backText: options.backText,
      background: options.background,
      isbn,
      reserveBarcode: options.reserveBarcode,
      front: {
        data: asset.data,
        widthPx: asset.width,
        heightPx: asset.height,
        crop: cover.crop,
      },
      ...(fonts ? { measure: fonts.measure } : {}),
    });
    const pdf = buildPdf({
      title: `${title} · Cubierta`,
      author,
      subject: "Cubierta para imprenta",
      createdAt: new Date(),
      language: "es",
      pages: [page],
      ...(fonts ? { fonts: fonts.programs } : {}),
    });

    await writeAuditLog({
      action: "EXPORT_REQUESTED",
      entityType: "Book",
      entityId: book.id,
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
    if (error instanceof CoverTextOverflowError) return failure(error.message, 422);

    logger.error("export.print_cover_error", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });

    return failure(toSafeErrorMessage(error, "No se ha podido generar la cubierta."), 500);
  } finally {
    liberarHuecoDeExportacion(reserva);
  }
}
