"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { deskDocument } from "@/lib/editor/desk-actions";
import { draftRecoveryDecision } from "@/lib/editor/draft-recovery";
import { listDrafts } from "@/lib/editor/drafts";

/** Tope de secciones que se cotejan con el servidor al abrir la página. */
const MAX_CHECKED = 20;

/**
 * Avisa de los capítulos con cambios que solo están en este equipo.
 *
 * La vista previa y la exportación leen el servidor. Si un guardado falló, el
 * archivo sale con la versión anterior y, sin este aviso, nada lo dice.
 */
export function PendingDraftsNotice({
  userId,
  bookId,
  sections,
}: {
  userId: string;
  bookId: string;
  sections: readonly { id: string; title: string }[];
}) {
  const [pending, setPending] = useState<{ id: string; title: string }[]>([]);

  useEffect(() => {
    let active = true;

    void (async () => {
      const drafts = await listDrafts(userId, bookId).catch(() => []);
      const newest = new Map<string, (typeof drafts)[number]>();
      // Vienen del más reciente al más antiguo: basta el primero de cada sección.
      for (const draft of drafts)
        if (!newest.has(draft.sectionId)) newest.set(draft.sectionId, draft);

      const found: { id: string; title: string }[] = [];

      for (const section of sections) {
        const draft = newest.get(section.id);
        if (!draft || found.length >= MAX_CHECKED) continue;

        // Un borrador ya enviado puede seguir en el equipo si la pestaña se
        // cerró antes de recibir la confirmación: no es un cambio pendiente.
        const saved = await deskDocument(bookId, section.id).catch(() => null);
        if (!active) return;
        if (saved && draftRecoveryDecision(draft, saved, draft.baseVersion) === "synced") continue;
        found.push({ id: section.id, title: section.title });
      }

      if (active) setPending(found);
    })();

    return () => {
      active = false;
    };
  }, [userId, bookId, sections]);

  if (pending.length === 0) return null;

  return (
    <section className="alert alert-error block space-y-2 text-sm" role="alert">
      <p className="font-semibold">
        {pending.length === 1
          ? "Un capítulo tiene cambios sin guardar en el servidor"
          : `${pending.length} capítulos tienen cambios sin guardar en el servidor`}
      </p>
      <p>Lo que ves aquí y el archivo exportado usan la versión anterior. Ábrelos y guárdalos:</p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {pending.map((section) => (
          <li key={section.id}>
            <Link className="underline" href={`/books/${bookId}/sections/${section.id}`}>
              {section.title || "Sección sin título"}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
