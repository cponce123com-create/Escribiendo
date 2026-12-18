"use client";

import { useEffect, useRef } from "react";

import { StudioIcon } from "@/components/books/studio-icon";

/** Búsqueda real en la biblioteca, disponible desde cualquier pantalla del estudio. */
export function LibrarySearch() {
  const input = useRef<HTMLInputElement>(null);

  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        if (document.querySelector("dialog[open]")) return;
        if (trigger.current?.getClientRects().length) {
          event.preventDefault();
          dialog.current?.showModal();
          return;
        }
        if (!input.current?.getClientRects().length) return;
        event.preventDefault();
        input.current.focus();
        input.current.select();
      }
    };
    input.current?.setAttribute("aria-keyshortcuts", "Control+k Meta+k");
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);
  return (
    <>
      <form action="/books" role="search" className="library-search">
        <StudioIcon name="search" />
        <input
          ref={input}
          name="q"
          type="search"
          aria-label="Buscar en la biblioteca"
          placeholder="Buscar libros, autoría o género…"
        />
        <button type="submit" aria-label="Buscar libros" title="Buscar libros (Ctrl/⌘+K)">
          <kbd aria-hidden="true">Ctrl / ⌘ K</kbd>
        </button>
      </form>
      <button
        ref={trigger}
        className="library-search-trigger"
        type="button"
        aria-label="Buscar en la biblioteca"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+k Meta+k"
        onClick={() => dialog.current?.showModal()}
      >
        <StudioIcon name="search" className="size-5" />
      </button>
      <dialog ref={dialog} className="library-search-dialog" aria-label="Buscar en la biblioteca">
        <form
          action="/books"
          role="search"
          className="library-search"
          onSubmit={() => dialog.current?.close()}
        >
          <input
            name="q"
            type="search"
            aria-label="Buscar en la biblioteca"
            placeholder="Buscar…"
          />
          <button type="submit">Buscar</button>
        </form>
        <button type="button" onClick={() => dialog.current?.close()}>
          Cerrar
        </button>
      </dialog>
    </>
  );
}
