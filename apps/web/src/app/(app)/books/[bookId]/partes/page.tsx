import Link from "next/link";
import { notFound } from "next/navigation";
import { parseTiptapDocument } from "@escribiendo/book-schema";
import { requireSession } from "@/lib/auth/session";
import { getBook, getSection, getSectionTree } from "@/lib/books/queries";
import { flattenSectionTree } from "@/lib/books/section-tree";
import { canPerform } from "@/lib/books/permissions";
import { sectionNavigationHref, editorialGalleryHref } from "@/lib/editorial/navigation";
import { sectionGroup } from "@/lib/books/studio";
import { partKeys, isPart, partTypes, partLabels } from "@/lib/editorial/simple-parts";
import { loadBookMatter } from "@/lib/editorial/book-matter";
import { PartEditor } from "./editor";

export default async function Parts({
  params,
  searchParams,
}: {
  params: Promise<{ bookId: string }>;
  searchParams: Promise<{ tipo?: string; id?: string }>;
}) {
  const { bookId } = await params;
  const { tipo, id } = await searchParams;
  if (!isPart(tipo)) notFound();
  const session = await requireSession();
  const [book, tree] = await Promise.all([
    getBook(session, bookId),
    getSectionTree(session, bookId),
  ]);
  if (!book) notFound();
  const rows = flattenSectionTree(tree);
  const selected = rows.find((r) => r.type === partTypes[tipo] && (!id || r.id === id));
  if (id && !selected) notFound();
  const section = selected ? await getSection(session, bookId, selected.id) : null;
  const nodes = section ? parseTiptapDocument(section.content).content : [];
  const plain = nodes.every(
    (n) =>
      n.type === "paragraph" &&
      (!n.attrs || Object.values(n.attrs).every((v) => v === null)) &&
      n.content?.every((t) => t.type === "text" && !t.marks?.length) !== false,
  );
  const lines = nodes.map((n) => n.content?.map((t) => t.text).join("") ?? "");
  const role = session.workspace.role;
  const editable =
    canPerform(role, section ? "section:update" : "section:create") &&
    (tipo !== "legal" || canPerform(role, "layout:manage"));
  const root = "/books/" + bookId;
  const chapters = rows.filter((r) => !Object.values(partTypes).some((t) => t === r.type));
  const toc = tipo === "toc" || tipo === "legal" ? await loadBookMatter(session, bookId, []) : null;
  const advanced =
    tipo === "dedication"
      ? root + "/edicion#dedication-title"
      : tipo === "toc" || tipo === "legal"
        ? editorialGalleryHref(bookId, tipo, section?.id)
        : null;
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Link
        className="text-sm underline"
        href={chapters[0] ? sectionNavigationHref(bookId, chapters[0]) : root}
      >
        Volver al manuscrito
      </Link>
      <div className="grid overflow-hidden rounded-2xl border border-current/10 shadow-sm md:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label="Manuscrito" className="bg-[#183838] text-white p-4">
          <p className="font-serif text-xl mb-5 break-words">{book.title}</p>
          {["Preliminares", "Páginas finales"].map((group) => (
            <div key={group}>
              <p className="my-3 text-xs uppercase tracking-widest text-teal-100">{group}</p>
              <div className="flex flex-wrap gap-1 md:flex-col">
                {partKeys
                  .filter((k) => sectionGroup(partTypes[k]) === group)
                  .map((k) => (
                    <Link
                      key={k}
                      aria-current={k === tipo ? "page" : undefined}
                      className="rounded-lg px-3 py-2 hover:bg-white/10 aria-[current=page]:bg-teal-700"
                      href={root + "/partes?tipo=" + k}
                    >
                      {partLabels[k]}
                    </Link>
                  ))}
              </div>
            </div>
          ))}
          <details className="mt-5">
            <summary className="cursor-pointer">Otras secciones</summary>
            {chapters.map((r) => (
              <Link
                key={r.id}
                prefetch={false}
                className="block py-2 text-sm hover:underline"
                href={sectionNavigationHref(bookId, r)}
              >
                {r.title}
              </Link>
            ))}
          </details>
        </nav>
        <section className="min-w-0 px-5 py-8 md:p-10">
          <div className="mx-auto max-w-2xl space-y-6">
            <header className="flex items-center justify-between gap-3 flex-wrap">
              <h1 className="font-serif text-3xl">{partLabels[tipo]}</h1>
              <Link className="btn" href={root + "/preview"}>
                Vista previa
              </Link>
            </header>
            {tipo === "toc" ? (
              <>
                {toc?.tocMode === "DISABLED" ? (
                  <p>Índice desactivado</p>
                ) : toc?.tocMode === "MANUAL" ? (
                  <div className="whitespace-pre-wrap">{lines.join("\n")}</div>
                ) : (
                  <>
                    <p>Los números de página se calculan al maquetar.</p>
                    <ul className="divide-y divide-current/10">
                      {rows
                        .filter((r) => r.showInToc && r.includeInExport)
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
              </>
            ) : plain ? (
              <PartEditor
                ownerKey={session.workspace.id + ":" + session.user.id}
                included={
                  tipo === "legal"
                    ? toc?.legalPageMode !== "DISABLED"
                    : (section?.includeInExport ?? true)
                }
                key={tipo + (id ?? "")}
                bookId={bookId}
                part={tipo}
                id={section?.id ?? null}
                version={section?.version ?? 0}
                lines={lines}
                title={book.title}
                author={book.penName || book.authorName}
                editable={editable}
              />
            ) : (
              <p>
                Esta sección contiene formato o imágenes. Usa el editor completo para conservarlos.
              </p>
            )}
            <footer className="flex flex-wrap gap-5 text-sm underline">
              {advanced && <Link href={advanced}>Opciones avanzadas</Link>}
              {section && (
                <Link href={root + "/sections/" + section.id + "?editLegacy=1"}>
                  Editor completo
                </Link>
              )}
              <Link href={root + "/export"}>Exportar</Link>
            </footer>
          </div>
        </section>
      </div>
    </div>
  );
}
