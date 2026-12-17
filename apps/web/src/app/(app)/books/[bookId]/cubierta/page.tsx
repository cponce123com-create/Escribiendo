import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookFlowNav } from "@/components/books/book-flow-nav";
import { PrintCoverStudio } from "@/components/covers/print-cover-studio";
import { requireSession } from "@/lib/auth/session";
import { canPerform } from "@/lib/books/permissions";
import { getBookHeading } from "@/lib/books/queries";
import { loadPrintCoverSource, printCoverView } from "@/lib/covers/print-cover-data";

export const metadata: Metadata = { title: "Cubierta de imprenta" };

export default async function PrintCoverPage({ params }: { params: Promise<{ bookId: string }> }) {
  const session = await requireSession();
  const { bookId } = await params;
  const book = await getBookHeading(session, bookId);

  if (!book) notFound();

  const canExport = canPerform(session.workspace.role, "export:create");
  const source = canExport ? await loadPrintCoverSource(session, book.id) : null;

  if (source === "SIN_LIBRO") notFound();

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <header className="space-y-3">
        <p className="eyebrow">
          <Link className="underline" href={`/books/${book.id}`}>
            {book.title}
          </Link>
        </p>
        <h1 className="font-serif text-[clamp(1.8rem,3.5vw,2.6rem)] leading-[1.05] text-ink">
          Cubierta de imprenta
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-soft">
          Contraportada, lomo y portada en una sola hoja, como la pide la imprenta.
        </p>
        <Link className="btn btn-secondary" href={`/books/${book.id}/export`}>
          ← Exportación
        </Link>
      </header>

      <BookFlowNav bookId={book.id} current="export" />

      {source === null ? (
        <p className="panel p-6 text-sm text-ink-muted">
          No tienes permisos para preparar la cubierta en este espacio de trabajo.
        </p>
      ) : source === "SIN_MAQUETA" ? (
        <p className="panel p-6 text-sm text-ink-soft">
          La cubierta necesita el tamaño del libro.{" "}
          <Link className="underline" href={`/books/${book.id}/layout`}>
            Elegirlo en Maquetación
          </Link>
          .
        </p>
      ) : (
        <PrintCoverStudio
          bookId={book.id}
          coverUrl={source.cover?.url ?? null}
          garamond={source.garamond}
          initialSettings={source.settings}
          initialIsbn={source.isbn}
          initialPictures={{ logo: source.logo, photo: source.photo }}
          initialView={await printCoverView(source, source.settings)}
          canSave={canPerform(session.workspace.role, "layout:manage")}
        />
      )}
    </div>
  );
}
