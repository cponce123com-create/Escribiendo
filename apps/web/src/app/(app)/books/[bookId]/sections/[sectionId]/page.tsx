import {
  editorialMatterKind,
  sectionNavigationHref,
  partForSection,
  editorialGalleryHref,
} from "@/lib/editorial/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { simpleParagraphs } from "@/lib/editorial/simple-parts";
import { PartWorkspace } from "../../partes/workspace";
import { notFound } from "next/navigation";
import { NextChapterButton } from "@/components/books/next-chapter-button";
import { InlineSectionTitle } from "@/components/books/inline-section-title";
import { RevisionList } from "@/components/books/revision-list";
import { SectionEditor } from "@/components/books/section-editor";
import { SectionOptionsForm } from "@/components/books/section-options-form";
import { SectionTitleForm } from "@/components/books/section-title-form";
import { SearchFragmentOnLoad } from "@/components/books/search-fragment-on-load";
import { requireSession } from "@/lib/auth/session";
import { ApprovedNotice } from "@/components/books/approved-notice";
import { canPerform } from "@/lib/books/permissions";
import { isManuscriptLocked } from "@/lib/books/writable-book";
import { getSection, getSectionTree, listRevisions } from "@/lib/books/queries";
import { listBookAssets } from "@/lib/books/assets";
import { parseTiptapDocument, type TiptapDocument } from "@escribiendo/book-schema";
import { SECTION_TYPE_LABELS, formatDateTime } from "@/lib/ui/format";
import { AssignSelect } from "@/components/team/assign-select";
import { listAssignableMembers } from "@/lib/team/members";
import { ManuscriptWorkspace } from "@/components/books/manuscript-workspace";

import { StudioInspector } from "@/components/books/studio-inspector";
import { StudioIcon } from "@/components/books/studio-icon";
import { ReaderLink } from "@/components/books/reader-link";
import { listBookNotes } from "@/lib/writing/notes";
import { sectionGroup } from "@/lib/books/studio";
import { flattenSectionTree } from "@/lib/books/section-tree";

export const metadata: Metadata = {
  title: "Manuscrito",
};

interface SectionPageProps {
  params: Promise<{ bookId: string; sectionId: string }>;
  searchParams: Promise<{
    find?: string;
    editLegacy?: string;
    findingStart?: string;
    findingEnd?: string;
    findingVersion?: string;
  }>;
}

/** Texto guardado, o `null` si está dañado y no se puede leer. */
function readContent(value: unknown): TiptapDocument | null {
  try {
    return parseTiptapDocument(value);
  } catch {
    return null;
  }
}

function parseFindingRange(
  startValue?: string,
  endValue?: string,
  versionValue?: string,
): { start: number; end: number; version: number } | null {
  if (!startValue || !endValue || !versionValue) return null;

  const start = Number(startValue);
  const end = Number(endValue);
  const version = Number(versionValue);

  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    !Number.isSafeInteger(version) ||
    start < 1 ||
    end <= start ||
    version < 1
  ) {
    return null;
  }

  return { start, end, version };
}

export default async function SectionPage({ params, searchParams }: SectionPageProps) {
  const session = await requireSession();
  const { bookId, sectionId } = await params;
  const { find = "", editLegacy, findingStart, findingEnd, findingVersion } = await searchParams;

  const section = await getSection(session, bookId, sectionId);

  if (!section) {
    notFound();
  }

  const content = readContent(section.content);
  const matterKind = editorialMatterKind(section.type);
  const part = partForSection(section.type);
  const guided =
    part &&
    (part === "title" ||
      part === "half" ||
      part === "toc" ||
      (content !== null && simpleParagraphs(content.content)));
  if (guided && editLegacy !== "1" && !find && !findingStart) {
    return <PartWorkspace session={session} bookId={bookId} part={part} section={section} />;
  }

  const role = session.workspace.role;
  const approved = isManuscriptLocked(section.book.status);
  // Un texto dañado se abriría en blanco: escribir encima lo borraría.
  const canEdit = canPerform(role, "section:update") && !approved && content !== null;
  const [revisions, miembros, imagenes, sectionTree, notes] = await Promise.all([
    listRevisions(session, bookId, sectionId, 3),
    canEdit ? listAssignableMembers(session) : [],
    canEdit ? listBookAssets(session, bookId) : [],
    getSectionTree(session, bookId),
    // Solo las notas de esta sección y las generales del libro: el cuaderno
    // completo se carga en su propia página.
    listBookNotes(session, bookId, section.id),
  ]);

  const canRestore = canPerform(role, "revision:restore") && !approved;
  const canMove = canPerform(role, "section:move") && !approved;
  const canCreate = canPerform(role, "section:create") && !approved;

  const flatSections = flattenSectionTree(sectionTree);
  const chapterNumber =
    flatSections
      .filter((node) => node.type === "CHAPTER")
      .findIndex((node) => node.id === section.id) + 1;
  const position = flatSections.findIndex((node) => node.id === section.id);
  const previousSection = flatSections[position - 1];
  const nextSection = flatSections[position + 1];
  // Al final del último capítulo se ofrece crear el siguiente, aunque detrás
  // haya agradecimientos u otras páginas finales.
  const endsBody =
    sectionGroup(section.type) === "Cuerpo de la obra" &&
    !flatSections.slice(position + 1).some((node) => node.type === "CHAPTER");
  const historyHref = `/books/${bookId}/sections/${section.id}/history`;
  const findingRange = parseFindingRange(findingStart, findingEnd, findingVersion);
  return (
    <ManuscriptWorkspace
      bookId={bookId}
      nodes={sectionTree}
      activeSectionId={section.id}
      canMove={canMove}
      canDelete={canPerform(role, "section:delete") && !approved}
      canCreate={canCreate}
      editor={
        <>
          <SearchFragmentOnLoad query={find} />
          {approved ? (
            <ApprovedNotice bookId={bookId} canReopen={canPerform(role, "book:changeStatus")} />
          ) : null}
          {content === null ? (
            <p className="alert alert-error" role="alert">
              No se pudo leer el contenido. Para conservarlo, la edición está bloqueada. Abre el
              historial y restaura una versión anterior.
            </p>
          ) : null}
          {guided || matterKind ? (
            <p className="alert flex flex-wrap gap-3" role="status">
              {guided && (
                <Link className="underline" href={`/books/${bookId}/sections/${sectionId}`}>
                  Volver a la edición guiada
                </Link>
              )}
              {matterKind && (
                <Link
                  className="underline"
                  href={editorialGalleryHref(bookId, matterKind, section.id)}
                >
                  Abrir plantillas y vista previa
                </Link>
              )}
            </p>
          ) : null}
          <header className="studio-chapter-hero">
            <div className="studio-chapter-eyebrow">
              <span>
                {SECTION_TYPE_LABELS[section.type] ?? section.type}
                {chapterNumber > 0 ? ` ${chapterNumber}` : ""}
              </span>
              <span aria-hidden="true">/</span>
              <Link href={`/books/${bookId}`}>{sectionGroup(section.type)}</Link>
            </div>
            <InlineSectionTitle
              key={section.id}
              sectionId={section.id}
              title={section.title}
              showTitle={section.showTitle}
              showSectionType={section.showSectionType}
              showSectionNumber={section.showSectionNumber}
              canEdit={canEdit}
            />
            <p className="studio-chapter-description">
              {section.book.title}
              {section.assignee ? ` · ${section.assignee.name}` : ""}
            </p>
            <div className="studio-chapter-meta">
              <ReaderLink
                href={`/books/${bookId}/reader?sectionId=${encodeURIComponent(section.id)}`}
              />
              <time dateTime={section.updatedAt.toISOString()}>
                Última edición: {formatDateTime(section.updatedAt)}
              </time>
              <Link
                className="studio-history-link"
                aria-label={`Historial y comparador · Versión ${section.version}`}
                href={historyHref}
              >
                <StudioIcon name="history" />
                Historial · v{section.version}
              </Link>
              <details className="studio-hero-menu">
                <summary aria-label="Más acciones del libro">•••</summary>
                <nav>
                  <Link href={`/books/${bookId}`}>Libro y herramientas</Link>
                  <Link href={`/books/${bookId}/laboratorio`}>Editar y revisar</Link>
                  <Link href={editorialGalleryHref(bookId, "legal")}>Página legal e índice</Link>
                  <Link href={`/books/${bookId}/layout`}>Maquetación</Link>
                  <Link href={`/books/${bookId}/preview`}>Vista previa</Link>
                  <Link href={`/books/${bookId}/export`}>Exportar libro</Link>
                </nav>
              </details>
            </div>
          </header>
          {section.type === "PART" && (
            <section className="panel p-5" aria-label="Estructura de la parte">
              <p className="text-sm">
                Capítulos vinculados ·{" "}
                {
                  flatSections.filter((n) => n.parentId === section.id && n.type === "CHAPTER")
                    .length
                }
              </p>
              {flatSections
                .filter((n) => n.parentId === section.id && n.type === "CHAPTER")
                .map((n) => (
                  <Link
                    key={n.id}
                    className="block py-1 underline"
                    href={sectionNavigationHref(bookId, n)}
                  >
                    {n.title}
                  </Link>
                ))}
              {canMove && (
                <p className="mt-2 text-sm">
                  En el menú de la parte, elige «Editar parte y asignar» para organizar los
                  capítulos.
                </p>
              )}
            </section>
          )}
          {content !== null && (
            <SectionEditor
              key={`${section.id}:${canEdit}`}
              sectionId={section.id}
              isPart={section.type === "PART"}
              sectionTitle={section.title}
              bookId={section.bookId}
              userId={session.user.id}
              content={content}
              version={section.version}
              wordCount={section.wordCount}
              canEdit={canEdit}
              bookAssets={imagenes}
              sections={
                canEdit
                  ? flatSections.map((node) => ({
                      id: node.id,
                      title: node.title,
                    }))
                  : []
              }
              findingRange={findingRange}
            />
          )}
          <nav className="studio-chapter-pager" aria-label="Pasar de sección">
            {previousSection ? (
              <Link href={sectionNavigationHref(bookId, previousSection)}>
                ← {previousSection.title}
              </Link>
            ) : null}
            {endsBody && canCreate ? (
              <NextChapterButton bookId={bookId} className="studio-next-chapter" />
            ) : nextSection ? (
              <Link className="ml-auto" href={sectionNavigationHref(bookId, nextSection)}>
                {nextSection.title} →
              </Link>
            ) : null}
          </nav>
        </>
      }
      details={
        <StudioInspector
          bookId={bookId}
          sectionId={sectionId}
          notes={notes}
          canEdit={canEdit}
          history={
            <RevisionList
              sectionId={section.id}
              revisions={revisions}
              currentVersion={section.version}
              canRestore={canRestore}
            />
          }
          details={
            <div className="space-y-5">
              <SectionOptionsForm
                sectionId={section.id}
                options={{
                  includeInExport: section.includeInExport,
                  showInToc: section.showInToc,
                  pageBreakBefore: section.pageBreakBefore,
                  startOnOddPage: section.startOnOddPage,
                }}
                canEdit={canEdit}
              />
              <SectionTitleForm
                sectionId={section.id}
                title={section.title}
                showTitle={section.showTitle}
                showSectionType={section.showSectionType}
                showSectionNumber={section.showSectionNumber}
                canEdit={canEdit}
              />
              <dl className="studio-detail-list">
                <dt>Libro</dt>
                <dd>{section.book.title}</dd>
                <dt>Tipo de sección</dt>
                <dd>{SECTION_TYPE_LABELS[section.type]}</dd>
                <dt>Exportación</dt>
                <dd>{section.includeInExport ? "Incluida" : "Excluida"}</dd>
              </dl>
              {canEdit ? (
                <AssignSelect
                  kind="section"
                  targetId={section.id}
                  assigneeId={section.assigneeId}
                  members={miembros}
                  label="Responsable"
                />
              ) : null}
              <p className="text-sm text-ink-muted">
                El nombre del capítulo se imprime solo, con el estilo de título de la maqueta: no
                hace falta escribirlo en el texto.
              </p>
              <Link className="btn btn-secondary btn-sm" href={`/books/${bookId}/layout`}>
                Configurar maqueta
              </Link>
            </div>
          }
        />
      }
    />
  );
}
