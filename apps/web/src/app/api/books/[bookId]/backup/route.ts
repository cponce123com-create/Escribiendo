import { NextResponse } from "next/server";
import { streamZip } from "@escribiendo/export-engine";
import { getSession } from "@/lib/auth/session";
import { canPerform } from "@/lib/books/permissions";
import { backupEntries, backupSlug, loadBackupBook } from "@/lib/export/backup";
import { logger } from "@/lib/logger";
import { consumeRateLimit } from "@/lib/security/rate-limit";

/** Copia completa de un libro: textos, datos e imágenes en un ZIP. */

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;

export async function GET(
  _request: Request,
  context: { params: Promise<{ bookId: string }> },
): Promise<Response> {
  const session = await getSession();

  if (!session) return NextResponse.json({ error: "No hay sesión." }, { status: 401 });
  if (!canPerform(session.workspace.role, "export:create"))
    return NextResponse.json({ error: "No tienes permisos para exportar." }, { status: 403 });

  const { bookId } = await context.params;
  const book = UUID.test(bookId) ? await loadBackupBook(session, bookId) : null;

  if (!book) return NextResponse.json({ error: "El libro no existe." }, { status: 404 });

  const limit = consumeRateLimit({
    scope: "book-backup",
    identifier: session.user.id,
    limit: 10,
    windowMs: 60 * 60 * 1_000,
  });

  if (!limit.allowed)
    return NextResponse.json(
      { error: "Ya has descargado varias copias. Espera antes de pedir otra." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );

  const date = new Date();
  const chunks = streamZip(backupEntries(session, book, date), date);
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await chunks.next();
        if (done) controller.close();
        else controller.enqueue(value);
      } catch (error) {
        logger.error("book.backup_error", {
          errorName: error instanceof Error ? error.name : "UnknownError",
        });
        // Corta la descarga: un ZIP a medias no debe pasar por una copia buena.
        controller.error(error);
      }
    },
    async cancel() {
      await chunks.return(undefined);
    },
  });
  const name = `copia-${backupSlug(book.title, "libro")}-${date.toISOString().slice(0, 10)}.zip`;

  return new Response(stream, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
