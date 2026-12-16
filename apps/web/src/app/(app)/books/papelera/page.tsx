import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TrashList } from "@/components/books/trash-list";
import { requireSession } from "@/lib/auth/session";
import { canPerform } from "@/lib/books/permissions";
import { listTrashedBooks } from "@/lib/books/trash";
import { formatDateTime, formatNumber } from "@/lib/ui/format";

export const metadata: Metadata = { title: "Papelera" };

export default async function LibraryTrashPage() {
  const session = await requireSession();
  if (!canPerform(session.workspace.role, "book:delete")) notFound();

  const books = await listTrashedBooks(session);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <p className="eyebrow">
          <Link className="underline" href="/books">
            Biblioteca
          </Link>
        </p>
        <h1 className="mt-1 font-serif text-3xl text-ink">Papelera</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
          Los libros eliminados conservan su texto y su historial. No se borran solos.
        </p>
      </header>

      <TrashList
        items={books.map((book) => ({
          id: book.id,
          title: book.title,
          detail: `${book.authorName} · ${formatNumber(book.wordCount)} palabras · Eliminado el ${formatDateTime(book.deletedAt)}`,
        }))}
      />
    </div>
  );
}
