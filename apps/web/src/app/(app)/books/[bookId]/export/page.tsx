import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExportPanel } from "@/components/export/export-panel";
import { BookFlowNav } from "@/components/books/book-flow-nav";
import { requireSession, type SessionContext } from "@/lib/auth/session";
import { canPerform } from "@/lib/books/permissions";
import { getBook, getBookHeading } from "@/lib/books/queries";
import { getBookEdition } from "@/lib/layout/profiles";
import { PrintCoverForm } from "@/components/export/print-cover-form";
import { getBookCover } from "@/lib/books/covers";
import { isbn13Digits } from "@/lib/covers/ean13";
import { loadBookMatter } from "@/lib/editorial/book-matter";
import { lastPrintPageCount, listExportJobs } from "@/lib/export/jobs";
import { formatDateTime } from "@/lib/ui/format";

export const metadata: Metadata = {
  title: "Exportación",
};

interface BookExportPageProps {
  params: Promise<{ bookId: string }>;
}

const FORMAT_LABELS: Record<string, string> = {
  PDF_DIGITAL: "PDF digital",
  PDF_PRINT: "PDF de imprenta",
  EPUB3: "EPUB 3",
  DOCX: "DOCX",
  MARKDOWN: "Markdown",
  HTML: "HTML",
  TXT: "Texto plano",
};

const STATUS_LABELS: Record<string, string> = {
  PENDING: "Pendiente",
  PROCESSING: "En proceso",
  COMPLETED: "Completado",
  FAILED: "Fallido",
  CANCELLED: "Cancelado",
};

/** Sinopsis e ISBN con los que se rellena la contraportada. */
async function loadPrintCoverDetails(
  session: SessionContext,
  bookId: string,
): Promise<{ synopsis: string; hasIsbn: boolean }> {
  const [book, matter] = await Promise.all([
    getBook(session, bookId),
    loadBookMatter(session, bookId, []),
  ]);

  return {
    synopsis: book?.description ?? "",
    hasIsbn: isbn13Digits(matter?.legal?.isbn) !== null,
  };
}

export default async function BookExportPage({ params }: BookExportPageProps) {
  const session = await requireSession();
  const { bookId } = await params;

  const book = await getBookHeading(session, bookId);

  if (!book) {
    notFound();
  }

  const [edition, jobs, cover, printPages] = await Promise.all([
    getBookEdition(session, book.id),
    listExportJobs(session, book.id),
    getBookCover(session, book.id),
    lastPrintPageCount(session, book.id),
  ]);

  const canExport = canPerform(session.workspace.role, "export:create");
  const details =
    canExport && edition?.profile ? await loadPrintCoverDetails(session, book.id) : null;

  return (
    <div className="export-workspace mx-auto max-w-6xl space-y-8">
      <header className="space-y-3">
        <p className="eyebrow">
          <Link className="underline" href={`/books/${book.id}`}>
            {book.title}
          </Link>
        </p>
        <h1 className="font-serif text-[clamp(1.8rem,3.5vw,2.6rem)] leading-[1.05] text-ink">
          Exportación
        </h1>

        <Link
          className="btn btn-secondary"
          href={`/books/${book.id}/${edition?.profile ? "preview" : "layout"}`}
        >
          {edition?.profile ? "← Revisar vista previa" : "Configurar maquetación"}
        </Link>
        {edition?.profile ? (
          <p className="text-xs text-ink-muted">
            {edition.template
              ? `Plantilla aplicada: «${edition.template.name}»`
              : `Maqueta aplicada: «${edition.profile.name}»`}{" "}
            ({edition.profile.pageWidthMm} × {edition.profile.pageHeightMm} mm).
          </p>
        ) : (
          <p className="text-xs text-ink-muted">
            Este libro no tiene plantilla de maquetación: los PDF no se pueden componer todavía.
          </p>
        )}
      </header>

      <BookFlowNav bookId={book.id} current="export" />

      <section className="panel p-6" aria-label="generar archivo">
        <p className="meta-label">Generar</p>
        <h2 className="mt-1.5 font-serif text-2xl text-ink">Qué quieres exportar</h2>

        <div className="mt-5">
          {canExport ? (
            <ExportPanel bookId={book.id} hasLayout={Boolean(edition?.profile)} />
          ) : (
            <p className="text-sm leading-relaxed text-ink-muted">
              No tienes permisos para exportar en este espacio de trabajo.
            </p>
          )}
        </div>
      </section>

      {edition?.profile && details ? (
        <section className="panel p-6" aria-label="cubierta completa">
          <p className="meta-label">Imprenta</p>
          <h2 className="mt-1.5 font-serif text-2xl text-ink">Cubierta completa</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            Contraportada, lomo y portada en una sola hoja, con sangrado.
          </p>
          <details className="mt-4">
            <summary className="btn btn-secondary cursor-pointer">Preparar la cubierta</summary>
            <div className="mt-5">
              <PrintCoverForm
                key={printPages ?? 0}
                bookId={book.id}
                coverUrl={cover?.url ?? null}
                pageCount={printPages}
                backText={details.synopsis}
                trimWidthMm={edition.profile.pageWidthMm}
                trimHeightMm={edition.profile.pageHeightMm}
                hasIsbn={details.hasIsbn}
              />
            </div>
          </details>
        </section>
      ) : null}

      <section className="panel p-6" aria-label="exportaciones anteriores">
        <p className="meta-label">Historial</p>
        <h2 className="mt-1.5 font-serif text-2xl text-ink">Exportaciones recientes</h2>

        {jobs.length === 0 ? (
          <p className="mt-4 text-sm leading-relaxed text-ink-muted">
            Todavía no se ha exportado nada desde este libro.
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {jobs.map((job) => (
              <li key={job.id} className="border-b border-line pb-2 text-sm last:border-b-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium text-ink">
                    {FORMAT_LABELS[job.format] ?? job.format}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {STATUS_LABELS[job.status] ?? job.status} · {formatDateTime(job.createdAt)}
                  </span>
                </div>
                {job.metadata ? (
                  <p className="text-xs text-ink-muted">
                    {job.metadata.pageCount ? `${job.metadata.pageCount} páginas · ` : ""}
                    {job.metadata.bytes.toLocaleString("es-ES")} bytes ·{" "}
                    <span className="font-mono">{job.metadata.sha256.slice(0, 12)}…</span>
                  </p>
                ) : null}
                {job.errorMessage ? (
                  <p className="text-xs text-danger">{job.errorMessage}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
