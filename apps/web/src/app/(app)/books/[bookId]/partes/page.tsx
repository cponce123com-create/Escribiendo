import Link from "next/link";
import { notFound } from "next/navigation";
import { parseTiptapDocument } from "@escribiendo/book-schema";
import { requireSession } from "@/lib/auth/session";
import { getBook, getSection, getSectionTree } from "@/lib/books/queries";
import { flattenSectionTree } from "@/lib/books/section-tree";
import { canPerform } from "@/lib/books/permissions";
import { sectionNavigationHref, editorialGalleryHref } from "@/lib/editorial/navigation";
import { partTypes, partLabels, type Part } from "@/lib/editorial/simple-parts";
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
  if (tipo !== "legal" && tipo !== "dedication" && tipo !== "toc") notFound();
  const session = await requireSession();
  const book = await getBook(session, bookId);
  if (!book) notFound();
  const rows = flattenSectionTree(await getSectionTree(session, bookId));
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
  const toc = tipo === "toc" ? await loadBookMatter(session, bookId, []) : null;
  const advanced =
    tipo === "dedication"
      ? root + "/edicion#dedication-title"
      : editorialGalleryHref(bookId, tipo, section?.id);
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
          <p className="mb-2 text-xs uppercase tracking-widest text-teal-100">Preliminares</p>
          <div className="flex flex-wrap gap-1 md:flex-col">
            {(Object.keys(partLabels) as Part[]).map((k) => (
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
                      {chapters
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
              <Link href={advanced}>Opciones avanzadas</Link>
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
