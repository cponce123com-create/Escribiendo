"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { initialLibraryActionState } from "@/lib/books/action-state";
import { restoreBookAction, restoreSectionAction } from "@/lib/books/trash-actions";

export interface TrashItem {
  id: string;
  title: string;
  detail: string;
}

/**
 * Lista de lo eliminado, con su botón para recuperarlo.
 *
 * El aviso vive en la lista: al recuperar algo, su fila desaparece.
 */
export function TrashList({ items, bookId }: { items: TrashItem[]; bookId?: string }) {
  const [state, action] = useActionState(
    bookId ? restoreSectionAction : restoreBookAction,
    initialLibraryActionState,
  );

  return (
    <div className="space-y-4">
      <FormMessage state={state} />
      {items.length === 0 ? (
        <p className="panel p-5 text-sm text-ink-muted">La papelera está vacía.</p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li
              key={item.id}
              className="panel flex flex-wrap items-center justify-between gap-4 p-5"
            >
              <div className="min-w-0">
                <h2 className="break-words font-serif text-lg text-ink">{item.title}</h2>
                <p className="mt-1 text-xs text-ink-muted">{item.detail}</p>
              </div>
              <form action={action}>
                <input type="hidden" name="id" value={item.id} />
                {bookId ? <input type="hidden" name="bookId" value={bookId} /> : null}
                <SubmitButton
                  label="Recuperar"
                  pendingLabel="Recuperando…"
                  className="btn btn-secondary btn-sm"
                />
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
