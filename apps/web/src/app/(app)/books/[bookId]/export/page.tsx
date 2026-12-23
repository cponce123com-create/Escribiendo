import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExportPanel } from "@/components/export/export-panel";
import { BookFlowNav } from "@/components/books/book-flow-nav";
import { pageGeometryFromProfile, textBlockSize } from "@escribiendo/editorial-engine";
import { FinalReviewPanel } from "@/components/export/final-review-panel";
import { getBookCover } from "@/lib/books/covers";
import { prisma } from "@/lib/db";
import { legalPageIssues, loadBookMatter } from "@/lib/editorial/book-matter";
import { buildFinalReview } from "@/lib/export/final-review";
import { ImageProblemsNotice } from "@/components/books/image-problems-notice";
import { PendingDraftsNotice } from "@/components/books/pending-drafts-notice";
import { imageProblems } from "@/lib/editorial/image-problems";
import { loadPreviewSections } from "@/lib/layout/preview";
import { requireSession } from "@/lib/auth/session";
import { canPerform } from "@/lib/books/permissions";
import { getBookHeading } from "@/lib/books/queries";
import { getBookEdition } from "@/lib/layout/profiles";
import { DownloadLink } from "@/components/export/download-link";
import { downloadProblemMessage, exportDownloadPath } from "@/lib/export/download-links";
import { listExportJobs } from "@/lib/export/jobs";
import { formatDateTime } from "@/lib/ui/format";

export const metadata: Metadata = {
  title: "Exportación",
};

interface BookExportPageProps {
  params: Promise<{ bookId: string }>;
  searchParams: Promise<{ descarga?: string | string[] }>;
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

export default async function BookExportPage({ params, searchParams }: BookExportPageProps) {
  const session = await requireSession();
  const { bookId } = await params;
  const downloadProblem = downloadProblemMessage((await searchParams).descarga);

  const book = await getBookHeading(session, bookId);

  if (!book) {
    notFound();
  }

  const [edition, jobs, sections, cover, openComments] = await Promise.all([
    getBookEdition(session, book.id),
    listExportJobs(session, book.id),
    loadPreviewSections(session, book.id),
    getBookCover(session, book.id),
    prisma.editorialComment.count({
      where: { bookId: book.id, status: "OPEN", deletedAt: null },
    }),
  ]);
  const problems = imageProblems(sections);
  const review = buildFinalReview({
    bookId: book.id,
    sections,
    textArea: edition?.profile ? textBlockSize(pageGeometryFromProfile(edition.profile)) : null,
    hasCover: cover !== null,
    legalIssues: legalPageIssues(await loadBookMatter(session, book.id, sections)),
    openComments,
  });

  const canExport = canPerform(session.workspace.role, "export:create");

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

      {downloadProblem ? (
        <p className="alert alert-error" role="alert">
          {downloadProblem}
        </p>
      ) : null}

      <BookFlowNav userId={session.user.id} bookId={book.id} current="export" />
      <FinalReviewPanel items={review} problems={problems.length}>
        <PendingDraftsNotice
          userId={session.user.id}
          bookId={book.id}
          sections={sections.map(({ id, title }) => ({ id, title }))}
        />
        <ImageProblemsNotice bookId={book.id} problems={problems} />
      </FinalReviewPanel>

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

      {edition?.profile && canExport ? (
        <section className="panel p-6" aria-label="cubierta completa">
          <p className="meta-label">Imprenta</p>
          <h2 className="mt-1.5 font-serif text-2xl text-ink">Cubierta completa</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            Contraportada, lomo y portada en una sola hoja. Verás qué datos faltan antes de enviarla
            a imprimir.
          </p>
          <Link className="btn btn-secondary mt-4" href={`/books/${book.id}/cubierta`}>
            Preparar la cubierta
          </Link>
        </section>
      ) : null}

      {canExport ? (
        <section className="panel p-6" aria-labelledby="backup-title">
          <p className="meta-label">Seguridad</p>
          <h2 id="backup-title" className="mt-1.5 font-serif text-2xl text-ink">
            Copia completa del libro
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            Un ZIP con todos los capítulos, tus notas, los personajes, el plan y las imágenes
            originales. Guárdalo fuera de tu computadora.
          </p>
          <a className="btn btn-secondary mt-4" href={`/api/books/${book.id}/backup`} download>
            Guardar copia completa
          </a>
        </section>
      ) : null}

      <section className="panel p-6" aria-label="exportaciones anteriores">
        <p className="meta-label">Historial</p>
        <h2 className="mt-1.5 font-serif text-2xl text-ink">Archivos generados</h2>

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
                {canExport && job.downloadable ? (
                  <div className="mt-2">
                    <DownloadLink
                      href={exportDownloadPath(job.id)}
                      className="btn btn-secondary btn-sm min-h-11"
                      label={`Descargar ${FORMAT_LABELS[job.format] ?? job.format} del ${formatDateTime(job.createdAt)}`}
                    />
                  </div>
                ) : job.status === "COMPLETED" ? (
                  <p className="mt-1 text-xs text-ink-muted">
                    Es de una versión anterior: genera uno nuevo para descargarlo.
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
