"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/forms/submit-button";
import { changeBookStatusAction } from "@/lib/books/actions";
import { initialLibraryActionState } from "@/lib/books/action-state";

/** Explica por qué no se puede escribir y deja volver a hacerlo en un clic. */
export function ApprovedNotice({
  bookId,
  canReopen,
  className = "alert",
}: {
  bookId: string;
  canReopen: boolean;
  className?: string;
}) {
  const [state, action] = useActionState(changeBookStatusAction, initialLibraryActionState);

  return (
    <form action={action} className={`${className} flex flex-wrap items-center gap-3`}>
      <input type="hidden" name="bookId" value={bookId} />
      <input type="hidden" name="status" value="IN_PROGRESS" />
      <p role="status">
        Este libro está aprobado y su texto no se puede cambiar.
        {canReopen ? " Al devolverlo a escritura tendrá que aprobarse otra vez." : ""}
      </p>
      {canReopen ? (
        <SubmitButton
          label="Volver a escritura"
          pendingLabel="Cambiando…"
          className="btn btn-secondary btn-sm"
        />
      ) : null}
      {state.status === "error" && state.message ? (
        <p className="text-danger" role="alert">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
