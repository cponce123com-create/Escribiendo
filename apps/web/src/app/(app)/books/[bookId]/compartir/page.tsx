import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CreateShareForm, RevokeShareForm } from "@/components/sharing/share-forms";
import { requireSession } from "@/lib/auth/session";
import { canPerform } from "@/lib/books/permissions";
import { getBookHeading } from "@/lib/books/queries";
import { loadManuscript } from "@/lib/export/manuscript";
import { listShareLinks, shareableSections } from "@/lib/sharing/links";
import { formatDate, formatDateTime } from "@/lib/ui/format";

export const metadata: Metadata = { title: "Compartir con lectores" };

export default async function SharePage({ params }: { params: Promise<{ bookId: string }> }) {
  const session = await requireSession();
  const { bookId } = await params;
  const book = await getBookHeading(session, bookId);

  if (!book || !canPerform(session.workspace.role, "export:create")) notFound();

  const [links, manuscript] = await Promise.all([
    listShareLinks(session, book.id),
    loadManuscript(session, book.id),
  ]);
  const sections = shareableSections(manuscript).map(({ id, title }) => ({ id, title }));
  const now = new Date();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="space-y-2">
        <p className="eyebrow">
          <Link className="underline" href={`/books/${book.id}`}>
            {book.title}
          </Link>
        </p>
        <h1 className="font-serif text-3xl text-ink sm:text-4xl">Compartir con lectores</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-soft">
          Crea un enlace para que alguien lea sin tener cuenta. No puede cambiar ni descargar el
          libro, pero sí copiar el texto o reenviar el enlace: dáselo a gente de confianza.
        </p>
      </header>

      <section className="panel p-6" aria-labelledby="new-share-title">
        <h2 id="new-share-title" className="mb-5 font-serif text-2xl text-ink">
          Nuevo enlace
        </h2>
        {sections.length > 0 ? (
          <CreateShareForm bookId={book.id} sections={sections} />
        ) : (
          <p className="text-sm text-ink-muted">Escribe un capítulo antes de compartir.</p>
        )}
      </section>

      <section className="panel p-6" aria-labelledby="share-list-title">
        <h2 id="share-list-title" className="font-serif text-2xl text-ink">
          Enlaces creados
        </h2>
        {links.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">Todavía no has compartido este libro.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {links.map((link) => {
              const status = link.revokedAt
                ? "Anulado"
                : link.expiresAt <= now
                  ? "Caducado"
                  : `Activo hasta el ${formatDate(link.expiresAt)}`;
              return (
                <li
                  key={link.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 text-sm">
                    <p className="break-words font-medium text-ink">{link.label}</p>
                    <p className="text-ink-muted">
                      {status} ·{" "}
                      {link.sectionCount === 0
                        ? "Libro entero"
                        : link.sectionCount === 1
                          ? "1 capítulo"
                          : `${link.sectionCount} capítulos`}{" "}
                      ·{" "}
                      {link.lastReadAt
                        ? `Última lectura: ${formatDateTime(link.lastReadAt)}`
                        : "Sin leer"}
                    </p>
                  </div>
                  {!link.revokedAt && link.expiresAt > now ? (
                    <RevokeShareForm id={link.id} label={link.label} />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
