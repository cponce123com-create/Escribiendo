"use client";

import Link from "next/link";
import { useParams } from "next/navigation";

/** Si la composición falla, el resto del libro sigue a mano. */
export default function PreviewError({ retry }: { retry: () => void }) {
  const { bookId } = useParams<{ bookId: string }>();

  return (
    <div className="mx-auto max-w-2xl space-y-4" role="alert">
      <h1 className="font-serif text-3xl text-ink">No se pudo preparar la vista previa</h1>
      <p className="text-sm leading-relaxed text-ink-soft">
        El texto de tu libro no se ha modificado. Si acabas de exportar un PDF, el servidor puede
        estar reiniciándose: espera un minuto y vuelve a intentarlo.
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary" onClick={retry}>
          Volver a intentarlo
        </button>
        <Link className="btn btn-secondary" href={`/books/${bookId}/layout`}>
          Ir a la maquetación
        </Link>
        <Link className="btn btn-secondary" href={`/books/${bookId}`}>
          Volver al libro
        </Link>
      </div>
    </div>
  );
}
