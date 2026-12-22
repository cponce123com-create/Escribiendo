import Link from "next/link";

/**
 * Revisión esencial del manuscrito: ortografía, repeticiones e
 * inconsistencias. El resto del laboratorio vive en el modo avanzado.
 */
export function SimpleReview({
  bookId,
  sections,
  canShare = false,
}: {
  bookId: string;
  sections: readonly { id: string; title: string }[];
  canShare?: boolean;
}) {
  const book = `/books/${bookId}`;
  const [first] = sections;

  return (
    <>
      <ol className="grid gap-4 md:grid-cols-3" aria-label="Pasos de la revisión">
        <li className="panel flex flex-col p-5">
          <p className="meta-label">Paso 1</p>
          <h2 className="mt-1 font-serif text-2xl text-ink">Ortografía</h2>
          <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-soft">
            Las faltas aparecen subrayadas en el editor. Corrígelas con el botón derecho o, en el
            teléfono, tocando la palabra.
          </p>
          <Link
            className="btn btn-primary btn-sm mt-4 self-start"
            href={first ? `${book}/sections/${first.id}` : `${book}#new-section-title`}
          >
            {first ? "Revisar el primer capítulo" : "Crear el primer capítulo"}
          </Link>
          {sections.length > 1 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer py-1">Elegir otro capítulo</summary>
              <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
                {sections.map((section) => (
                  <li key={section.id}>
                    <Link
                      className="block py-1 text-accent underline-offset-4 hover:underline"
                      href={`${book}/sections/${section.id}`}
                      prefetch={false}
                    >
                      {section.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </li>
        <li className="panel flex flex-col p-5">
          <p className="meta-label">Paso 2</p>
          <h2 className="mt-1 font-serif text-2xl text-ink">Repeticiones</h2>
          <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-soft">
            Palabras y frases que se repiten muy cerca en todo el libro.
          </p>
          <Link
            className="btn btn-secondary btn-sm mt-4 self-start"
            href={`${book}/analysis`}
            prefetch={false}
          >
            Buscar repeticiones
          </Link>
        </li>
        <li className="panel flex flex-col p-5">
          <p className="meta-label">Paso 3</p>
          <h2 className="mt-1 font-serif text-2xl text-ink">Inconsistencias</h2>
          <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-soft">
            Edades, fechas, rasgos y nombres que no coinciden entre capítulos.
          </p>
          <Link
            className="btn btn-secondary btn-sm mt-4 self-start"
            href={`${book}/continuity`}
            prefetch={false}
          >
            Buscar inconsistencias
          </Link>
        </li>
      </ol>
      {canShare && (
        <section className="panel flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <h2 className="font-serif text-xl text-ink">Lectores de prueba</h2>
            <p className="mt-1 text-sm text-ink-soft">
              Envía un enlace para que alguien lea el libro sin crear cuenta.
            </p>
          </div>
          <Link className="btn btn-secondary btn-sm" href={`${book}/compartir`}>
            Compartir con lectores
          </Link>
        </section>
      )}
      <p className="text-sm text-ink-muted">
        ¿Buscas estilo, legibilidad, ritmo o diálogos? Activa el{" "}
        <Link className="underline" href="/account">
          modo avanzado en Mi cuenta
        </Link>
        .
      </p>
    </>
  );
}
