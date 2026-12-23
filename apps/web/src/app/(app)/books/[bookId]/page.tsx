import { preliminaryKeys, partLabels } from "@/lib/editorial/simple-parts";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NewSectionForm } from "@/components/books/new-section-form";
import { SectionTree } from "@/components/books/section-tree";
import { BookStatusControl } from "@/components/books/book-status-control";
import { BookFlowNav } from "@/components/books/book-flow-nav";
import { requireSession } from "@/lib/auth/session";
import { isAdvancedMode } from "@/lib/studio-mode/cookie";
import { canPerform } from "@/lib/books/permissions";
import { isManuscriptLocked } from "@/lib/books/writable-book";
import { ApprovedNotice } from "@/components/books/approved-notice";
import { getBook, getLastEditedSectionId, getSectionTree } from "@/lib/books/queries";
import { computeWritingProgress } from "@/lib/books/progress";
import { flattenSectionTree } from "@/lib/books/section-tree";
import { coverObjectPosition } from "@/lib/books/covers";
import { coverThumbnailUrl } from "@/lib/covers/cloudinary-url";
import {
  BOOK_STATUS_LABELS,
  SECTION_TYPE_LABELS,
  formatDate,
  formatNumber,
  formatPercent,
} from "@/lib/ui/format";

export const metadata: Metadata = {
  title: "Ficha del libro",
};

interface BookPageProps {
  params: Promise<{ bookId: string }>;
}

export default async function BookPage({ params }: BookPageProps) {
  const session = await requireSession();
  const { bookId } = await params;

  const book = await getBook(session, bookId);

  if (!book) {
    notFound();
  }

  const advanced = await isAdvancedMode();
  const tree = await getSectionTree(session, book.id);
  const sections = flattenSectionTree(tree);

  // Se retoma donde se dejó: lo último editado del cuerpo o, si aún no hay
  // nada escrito, el primer capítulo. Nunca la portada por ser la primera.
  const continueId =
    (await getLastEditedSectionId(session, book.id)) ??
    sections.find((section) => section.type === "CHAPTER")?.id ??
    sections[0]?.id;

  const chapterCount = sections.filter((section) => section.type === "CHAPTER").length;
  const wordCount = sections.reduce((sum, section) => sum + section.wordCount, 0);

  const canShare = canPerform(session.workspace.role, "export:create");
  const canEdit = canPerform(session.workspace.role, "book:update");
  const approved = isManuscriptLocked(book.status);
  const canCreateSection = canPerform(session.workspace.role, "section:create") && !approved;
  const canDeleteSection = canPerform(session.workspace.role, "section:delete");

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <header className="panel book-detail-header space-y-4 p-5 sm:p-7">
        <p className="eyebrow">
          <Link className="underline" href="/books">
            Biblioteca
          </Link>
        </p>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="book-detail-identity">
            <Link
              href={`/books/${book.id}/edit`}
              className="book-detail-cover"
              aria-label={book.cover ? "Cambiar portada" : "Agregar portada"}
            >
              {book.cover ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={coverThumbnailUrl(book.cover.url)}
                  style={{ objectPosition: coverObjectPosition(book.cover.crop) }}
                  alt={`Portada de ${book.title}`}
                />
              ) : (
                <span>
                  Agregar
                  <br />
                  portada
                </span>
              )}
            </Link>
            <div className="min-w-0">
              <h1 className="font-serif text-[clamp(2rem,4vw,3rem)] leading-[1.03] text-ink">
                {book.title}
              </h1>
              {book.subtitle ? (
                <p className="mt-2 text-base italic text-ink-soft">{book.subtitle}</p>
              ) : null}
              <p className="mt-3 text-sm text-ink-muted">
                {book.penName ? `${book.penName} · ` : ""}
                {book.authorName}
                {book.genre ? ` · ${book.genre}` : ""} · {book.language.toUpperCase()}
              </p>
            </div>
          </div>
          {canEdit ? (
            <div className="flex flex-wrap gap-2">
              <BookStatusControl bookId={book.id} status={book.status} />
              <Link className="btn btn-secondary" href={`/books/${book.id}/edit`}>
                Editar metadatos
              </Link>
            </div>
          ) : null}
        </div>

        {book.description ? (
          <p className="max-w-3xl text-sm leading-relaxed text-ink-soft">{book.description}</p>
        ) : null}

        <nav className="book-detail-actions" aria-label="Acciones del libro">
          <Link
            className="btn btn-primary"
            href={
              continueId
                ? `/books/${book.id}/sections/${continueId}`
                : canCreateSection
                  ? "#new-section-title"
                  : "#structure-title"
            }
          >
            {sections.length
              ? canEdit && !approved
                ? "Continuar escribiendo"
                : "Leer manuscrito"
              : canCreateSection
                ? "Crear primera sección"
                : "Ver secciones"}
          </Link>
          <Link className="btn btn-secondary" href={`/books/${book.id}/laboratorio`}>
            Siguiente: revisar mi libro →
          </Link>
        </nav>
      </header>

      <BookFlowNav bookId={book.id} current="draft" />

      {approved ? (
        <ApprovedNotice bookId={book.id} canReopen={canEdit} className="panel p-5" />
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Resumen del libro">
        <div className="stat-card">
          <p className="meta-label">Palabras</p>
          <p className="mt-4 font-serif text-3xl tabular-nums text-ink">
            {formatNumber(wordCount)}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {book.targetWordCount
              ? `Objetivo: ${formatNumber(book.targetWordCount)}`
              : "Sin objetivo declarado"}
          </p>
        </div>

        <div className="stat-card">
          <p className="meta-label">Capítulos</p>
          <p className="mt-4 font-serif text-3xl tabular-nums text-ink">
            {formatNumber(chapterCount)}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {formatNumber(sections.length)} {sections.length === 1 ? "sección" : "secciones"} en
            total
          </p>
        </div>

        <div className="stat-card">
          <p className="meta-label">Progreso</p>
          <p className="mt-4 font-serif text-3xl tabular-nums text-ink">
            {book.targetWordCount
              ? formatPercent(computeWritingProgress(wordCount, book.targetWordCount))
              : "—"}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {BOOK_STATUS_LABELS[book.status] ?? book.status}
          </p>
        </div>

        <div className="stat-card">
          <p className="meta-label">Última modificación</p>
          <p className="mt-4 font-serif text-xl text-ink">{formatDate(book.updatedAt)}</p>
          <p className="mt-1 text-xs text-ink-muted">Creado por {book.createdBy.name}</p>
        </div>
      </section>

      <section aria-labelledby="book-tools-title">
        <h2 id="book-tools-title" className="mt-1 font-serif text-2xl text-ink">
          Herramientas del libro
        </h2>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {(
            [
              {
                title: "Planear la historia",
                links: [
                  ["Planificación", `/planning?book=${book.id}`],
                  ["Personajes", `/characters?book=${book.id}`],
                  ...(advanced
                    ? ([["Mundos", `/worlds?book=${book.id}`]] as [string, string][])
                    : []),
                  ["Notas", `/books/${book.id}/notes`],
                ],
              },
              {
                title: "Editar y revisar",
                links: [
                  [
                    advanced ? "Laboratorio Editorial" : "Revisar mi libro",
                    `/books/${book.id}/laboratorio`,
                  ],
                  ["Comentarios y revisión", `/books/${book.id}/review`],
                  ...(canShare
                    ? ([["Compartir con lectores", `/books/${book.id}/compartir`]] as [
                        string,
                        string,
                      ][])
                    : []),
                  ["Buscar y reemplazar", `/books/${book.id}/search-replace`],
                  ["Glosario", `/books/${book.id}/glossary`],
                  ["Inconsistencias", `/books/${book.id}/continuity`],
                ],
              },
              {
                title: "Preparar la edición",
                links: [
                  ["Página legal e índice", `/books/${book.id}/edicion`],
                  ["Vista previa paginada", `/books/${book.id}/preview`],
                ],
              },
            ] satisfies { title: string; links: [string, string][] }[]
          ).map((group) => (
            <details key={group.title} className="panel p-4">
              <summary className="cursor-pointer font-medium text-ink">{group.title}</summary>
              <ul className="mt-4 space-y-2 border-t border-line pt-3 text-sm">
                {group.links.map(([label, href]) => (
                  <li key={href}>
                    <Link className="text-accent underline-offset-4 hover:underline" href={href}>
                      {label} →
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      </section>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <section className="panel p-6" aria-labelledby="structure-title">
          {sections.length === 0 && (
            <nav aria-label="Preliminares" className="mb-5 flex flex-wrap gap-2">
              {preliminaryKeys.map((k) => (
                <Link
                  prefetch={false}
                  key={k}
                  className="btn btn-secondary"
                  href={`/books/${book.id}/partes?tipo=${k}`}
                >
                  {partLabels[k]}
                </Link>
              ))}
            </nav>
          )}
          <h2
            id="structure-title"
            tabIndex={-1}
            className="scroll-mt-24 mt-1.5 font-serif text-2xl text-ink"
          >
            Secciones
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            Este orden se usa en la maquetación.
          </p>

          <div className="mt-5">
            <SectionTree bookId={book.id} nodes={tree} />
          </div>
          {canDeleteSection ? (
            <Link
              className="mt-5 inline-block text-sm text-ink-muted underline"
              href={`/books/${book.id}/papelera`}
            >
              Papelera del libro
            </Link>
          ) : null}
        </section>

        {canCreateSection ? (
          <section className="panel p-6" aria-labelledby="new-section-title">
            <h2
              id="new-section-title"
              tabIndex={-1}
              className="scroll-mt-24 mt-1.5 font-serif text-2xl text-ink"
            >
              Nueva sección
            </h2>
            <p className="mt-2 mb-5 text-sm leading-relaxed text-ink-muted">
              Escribe el título para empezar.
            </p>

            <NewSectionForm
              bookId={book.id}
              parents={sections
                .filter((s) => s.type === "PART" && !s.parentId)
                .map((section) => ({ id: section.id, title: section.title }))}
            />
          </section>
        ) : (
          <section className="panel p-6" aria-labelledby="structure-note">
            <h2 id="structure-note" className="mt-1.5 font-serif text-2xl text-ink">
              {sections.length === 0 ? "Sin secciones todavía" : "Estructura en marcha"}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              {sections.length === 0
                ? "Todavía no hay secciones en este libro."
                : `Las secciones se organizan en ${
                    sections
                      .filter((section) => section.type === "CHAPTER" || section.type === "PART")
                      .map((section) => SECTION_TYPE_LABELS[section.type])
                      .join(", ") || "varios niveles"
                  }.`}
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
