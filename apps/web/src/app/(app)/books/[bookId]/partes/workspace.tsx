import Link from "next/link";
import { notFound } from "next/navigation";
import { parseTiptapDocument } from "@escribiendo/book-schema";
import type { SessionContext } from "@/lib/auth/session";
import { getBook, getSection, getSectionTree, type SectionDetail } from "@/lib/books/queries";
import { flattenSectionTree } from "@/lib/books/section-tree";
import { canPerform } from "@/lib/books/permissions";
import {
  sectionNavigationHref,
  editorialGalleryHref,
  manuscriptLabel,
} from "@/lib/editorial/navigation";
import { sectionGroup } from "@/lib/books/studio";
import { type Part, partTypes, partLabels, simpleParagraphs } from "@/lib/editorial/simple-parts";
import { loadBookMatter } from "@/lib/editorial/book-matter";
import { ManuscriptWorkspace } from "@/components/books/manuscript-workspace";
import { TitleEditor } from "./title-editor";
import { PartEditor } from "./editor";

/** El acceso directo y las secciones guardadas comparten el mismo espacio de escritura. */
export async function PartWorkspace({
  session,
  bookId,
  part,
  id,
  section: loaded,
}: {
  session: SessionContext;
  bookId: string;
  part: Part;
  id?: string;
  section?: SectionDetail;
}) {
  const [tree, matter] = await Promise.all([
    getSectionTree(session, bookId),
    part === "toc" || part === "legal" ? loadBookMatter(session, bookId, []) : null,
  ]);
  const rows = flattenSectionTree(tree);
  const selected = loaded ?? rows.find((r) => r.type === partTypes[part] && (!id || r.id === id));
  const section = loaded ?? (selected ? await getSection(session, bookId, selected.id) : null);
  if ((id || selected) && !section) notFound();
  const book = section?.book ?? (await getBook(session, bookId));
  if (!book) notFound();
  const nodes = section ? parseTiptapDocument(section.content).content : [];
  const lines = nodes.map((n) => n.content?.map((t) => t.text).join("") ?? "");
  const role = session.workspace.role;
  const editable =
    canPerform(role, section ? "section:update" : "section:create") &&
    (part !== "legal" || canPerform(role, "layout:manage"));
  const root = "/books/" + bookId;
  const advanced =
    part === "dedication"
      ? root + "/edicion#dedication-title"
      : part === "legal" || part === "toc"
        ? editorialGalleryHref(bookId, part, section?.id)
        : null;
  const label = part === "title" && section ? manuscriptLabel(section, rows) : partLabels[part];
  const complete = section ? sectionNavigationHref(bookId, section) + "?editLegacy=1" : null;
  return (
    <ManuscriptWorkspace
      bookId={bookId}
      nodes={tree}
      activeSectionId={section?.id ?? partTypes[part]}
      canMove={canPerform(role, "section:move")}
      canDelete={canPerform(role, "section:delete")}
      canCreate={canPerform(role, "section:create")}
      details={null}
      editor={
        <div className="part-workbench">
          <header className="part-heading">
            <div>
              <Link className="meta-label" href={root}>
                {sectionGroup(partTypes[part])} · {book.title}
              </Link>
              <h1>{label}</h1>
            </div>
            <div className="part-links">
              {section && (
                <Link href={root + "/sections/" + section.id + "/history"}>Historial</Link>
              )}
              <Link href={root + "/layout"}>Maquetación</Link>
              <Link className="btn btn-secondary" href={root + "/preview"}>
                Vista previa
              </Link>
            </div>
          </header>
          {part === "toc" ? (
            <div className="part-sheet">
              {matter?.tocMode === "DISABLED" ? (
                <p>Índice desactivado</p>
              ) : matter?.tocMode === "MANUAL" ? (
                <div className="whitespace-pre-wrap">{lines.join("\n")}</div>
              ) : (
                <>
                  <p>Los números de página se calculan al maquetar.</p>
                  <ul className="divide-y divide-current/10">
                    {rows
                      .filter(
                        (r) =>
                          r.showInToc &&
                          r.includeInExport &&
                          r.type !== "TABLE_OF_CONTENTS" &&
                          r.type !== "COPYRIGHT",
                      )
                      .map((r) => (
                        <li key={r.id} className="py-2">
                          <Link href={sectionNavigationHref(bookId, r)} prefetch={false}>
                            {r.title}
                          </Link>
                        </li>
                      ))}
                  </ul>
                </>
              )}
            </div>
          ) : part === "title" ? (
            <TitleEditor
              ownerKey={session.workspace.id + ":" + session.user.id}
              key={loaded?.id ?? id ?? part}
              bookId={bookId}
              id={section?.id ?? null}
              version={section?.version ?? 0}
              title={book.title}
              author={book.penName || book.authorName}
              included={section?.includeInExport ?? true}
              editable={editable}
              nodes={nodes}
            />
          ) : simpleParagraphs(nodes) ? (
            <PartEditor
              key={loaded?.id ?? id ?? part}
              ownerKey={session.workspace.id + ":" + session.user.id}
              included={
                part === "legal"
                  ? matter?.legalPageMode !== "DISABLED"
                  : (section?.includeInExport ?? true)
              }
              bookId={bookId}
              part={part}
              id={section?.id ?? null}
              version={section?.version ?? 0}
              lines={lines}
              title={book.title}
              author={book.penName || book.authorName}
              editable={editable}
              usesTemplate={part === "legal" && matter?.legalPageMode === "TEMPLATE"}
            />
          ) : (
            <div className="part-sheet">
              <p>Esta sección incluye formato especial. El editor completo conserva su diseño.</p>
            </div>
          )}
          <footer className="part-links">
            {complete && <Link href={complete}>Editor completo</Link>}
            {advanced && <Link href={advanced}>Opciones avanzadas</Link>}
            <Link href={root + "/export"}>Exportar</Link>
          </footer>
        </div>
      }
    />
  );
}
