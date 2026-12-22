import type { Metadata } from "next";
import Link from "next/link";
import { SharedChapter } from "@/components/sharing/shared-chapter";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { sectionToBlocks } from "@/lib/export/manuscript";
import { markShareLinkRead, openSharedBook } from "@/lib/sharing/links";

// El título del libro no se adelanta en la vista previa de un chat.
export const metadata: Metadata = { title: "Lectura privada", referrer: "no-referrer" };

interface SharedReadingPageProps {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ capitulo?: string | string[] }>;
}

/**
 * Lectura pública de un enlace compartido.
 *
 * La portada lista los capítulos; cada uno se abre por separado para que un
 * libro largo cargue rápido en el teléfono.
 */
export default async function SharedReadingPage({ params, searchParams }: SharedReadingPageProps) {
  const [{ token }, { capitulo }] = await Promise.all([params, searchParams]);
  const shared = await openSharedBook(token);

  if (!shared)
    return (
      <main className="mx-auto flex min-h-svh max-w-xl flex-col justify-center gap-4 px-6">
        <h1 className="font-serif text-3xl text-ink">Este enlace ya no está disponible</h1>
        <p className="text-ink-soft">
          Puede haber caducado o haber sido anulado. Pide uno nuevo a quien te lo envió.
        </p>
      </main>
    );

  const base = `/lectura/${token}`;
  const position = typeof capitulo === "string" ? Number(capitulo) : 0;
  const current = Number.isInteger(position) ? shared.sections[position - 1] : undefined;

  if (current) await markShareLinkRead(shared.linkId);

  return (
    <main className="mx-auto min-h-svh max-w-2xl px-6 py-8">
      <div className="mb-10 flex items-center justify-between gap-4 text-sm text-ink-muted">
        {current ? (
          <Link className="underline" href={base} prefetch={false}>
            ← Todos los capítulos
          </Link>
        ) : (
          <span>Lectura privada para {shared.label}</span>
        )}
        <ThemeToggle />
      </div>

      {current ? (
        <article>
          <p className="text-sm text-ink-muted">{shared.title}</p>
          <h1 className="mb-8 mt-2 font-serif text-4xl leading-tight text-ink">{current.title}</h1>
          <SharedChapter blocks={sectionToBlocks(current)} />
          <nav
            className="mt-14 flex flex-wrap justify-between gap-4 border-t border-line pt-6"
            aria-label="Capítulos"
          >
            {position > 1 ? (
              <Link
                className="btn btn-secondary"
                href={`${base}?capitulo=${position - 1}`}
                prefetch={false}
              >
                ← Anterior
              </Link>
            ) : (
              <span />
            )}
            {position < shared.sections.length ? (
              <Link
                className="btn btn-primary"
                href={`${base}?capitulo=${position + 1}`}
                prefetch={false}
              >
                Siguiente →
              </Link>
            ) : null}
          </nav>
        </article>
      ) : (
        <>
          <h1 className="font-serif text-4xl leading-tight text-ink sm:text-5xl">{shared.title}</h1>
          <p className="mt-3 text-lg text-ink-soft">{shared.author}</p>
          <ol className="mt-10 divide-y divide-line border-y border-line">
            {shared.sections.map((section, index) => (
              <li key={section.id}>
                <Link
                  className="flex min-h-12 items-center py-3 font-serif text-lg text-ink hover:text-accent"
                  href={`${base}?capitulo=${index + 1}`}
                  prefetch={false}
                >
                  {section.title || `Capítulo ${index + 1}`}
                </Link>
              </li>
            ))}
          </ol>
          <p className="mt-8 text-sm text-ink-muted">
            Es un borrador: el autor puede seguir cambiándolo. Por favor, no reenvíes el enlace.
          </p>
        </>
      )}
    </main>
  );
}
