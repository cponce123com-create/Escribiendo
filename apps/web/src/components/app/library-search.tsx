"use client";

import { useEffect, useRef } from "react";

import { StudioIcon } from "@/components/books/studio-icon";

/** Búsqueda real en la biblioteca, disponible desde cualquier pantalla del estudio. */
export function LibrarySearch() {
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        if (!input.current?.getClientRects().length || document.querySelector("dialog[open]"))
          return;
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
  );
}
