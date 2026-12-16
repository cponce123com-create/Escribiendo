"use client";

import { useActionState } from "react";
import { createNextChapterAction } from "@/lib/books/chapter-actions";
import { initialLibraryActionState } from "@/lib/books/action-state";
import { StudioIcon } from "./studio-icon";

/** Crea el capítulo siguiente con una sola pulsación y lo abre. */
export function NextChapterButton({ bookId, className }: { bookId: string; className: string }) {
  const [state, action, pending] = useActionState(
    createNextChapterAction,
    initialLibraryActionState,
  );

  return (
    <form action={action}>
      <input type="hidden" name="bookId" value={bookId} />
      <button type="submit" className={className} disabled={pending}>
        <StudioIcon name="plus" />
        <span>{pending ? "Creando…" : "Nuevo capítulo"}</span>
      </button>
      {state.status === "error" ? (
        <p className="field-error" role="alert">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
