import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TrashList } from "@/components/books/trash-list";
import { requireSession } from "@/lib/auth/session";
import { canPerform } from "@/lib/books/permissions";
import { getBook } from "@/lib/books/queries";
import { listTrashedSections } from "@/lib/books/trash";
import { SECTION_TYPE_LABELS, formatDateTime, formatNumber } from "@/lib/ui/format";

export const metadata: Metadata = { title: "Papelera del libro" };

interface BookTrashPageProps {
  params: Promise<{ bookId: string }>;
}

export default async function BookTrashPage({ params }: BookTrashPageProps) {
  const session = await requireSession();
  const { bookId } = await params;
  const book = canPerform(session.workspace.role, "section:delete")
    ? await getBook(session, bookId)
    : null;

  if (!book) notFound();

  const sections = await listTrashedSections(session, book.id);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <p className="eyebrow">
          <Link className="underline" href={`/books/${book.id}`}>
            {book.title}
          </Link>
        </p>
        <h1 className="mt-1 font-serif text-3xl text-ink">Papelera del libro</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
          Cada sección vuelve a su sitio con su texto y su historial. Nada se borra solo.
        </p>
      </header>

      <TrashList
        bookId={book.id}
        items={sections.map((section) => ({
          id: section.id,
          title: section.title,
          detail: [
            SECTION_TYPE_LABELS[section.type] ?? section.type,
            `${formatNumber(section.wordCount)} palabras`,
            ...(section.children > 0
              ? [
                  section.children === 1
                    ? "incluye 1 subsección"
                    : `incluye ${section.children} subsecciones`,
                ]
              : []),
            `Eliminada el ${formatDateTime(section.deletedAt)}`,
          ].join(" · "),
        }))}
      />
    </div>
  );
}
