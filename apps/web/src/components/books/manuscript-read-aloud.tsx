import Link from "next/link";

interface ManuscriptReadAloudProps {
  bookId: string;
  currentSectionId: string;
}

/** Abre la vista de lectura a pantalla completa, separada del espacio de edición. */
export function ManuscriptReadAloud({ bookId, currentSectionId }: ManuscriptReadAloudProps) {
  return (
    <section
      aria-label="Lector de voz del manuscrito"
      className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3 py-1"
    >
      <h2 className="text-sm font-semibold">Lectura en voz alta</h2>
      <Link
        className="inline-flex min-h-10 items-center justify-center rounded-lg text-accent px-2 text-sm font-semibold hover:underline"
        href={`/books/${bookId}/reader?sectionId=${encodeURIComponent(currentSectionId)}`}
      >
        Abrir lector
      </Link>
    </section>
  );
}
