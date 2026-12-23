"use client";

import Link from "next/link";
import { useRef } from "react";
import { ALL_BOOKS } from "@/lib/story/current-book-key";
import { CHARACTER_ROLE_OPTIONS } from "@/lib/story/labels";
import type { StoryBookOption } from "@/lib/story/queries";

/** Cambiar de libro o de papel se aplica al momento; «Filtrar» queda para la búsqueda. */
export function CharacterFilters({
  books,
  bookId,
  role,
  search,
}: {
  books: StoryBookOption[];
  bookId: string;
  role: string;
  search: string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const apply = () => form.current?.requestSubmit();

  return (
    <form ref={form} method="get" className="studio-filters">
      <div>
        <label className="field-label" htmlFor="character-book">
          Libro
        </label>
        <select
          key={bookId}
          id="character-book"
          name="book"
          className="field-input"
          defaultValue={bookId}
          onChange={apply}
        >
          {books.map((book) => (
            <option key={book.id} value={book.id}>
              {book.title}
            </option>
          ))}
          <option value={ALL_BOOKS}>Todo el estudio</option>
        </select>
      </div>

      <div>
        <label className="field-label" htmlFor="character-role">
          Papel
        </label>
        <select
          key={role}
          id="character-role"
          name="role"
          className="field-input"
          defaultValue={role}
          onChange={apply}
        >
          <option value="">Todos los papeles</option>
          {CHARACTER_ROLE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="field-label" htmlFor="character-q">
          Buscar
        </label>
        <input
          key={search}
          id="character-q"
          name="q"
          type="search"
          className="field-input"
          placeholder="Nombre, alias u oficio"
          defaultValue={search}
        />
      </div>

      <div className="studio-filter-actions">
        <button type="submit" className="btn btn-secondary">
          Filtrar
        </button>
        {role || search ? (
          <Link className="btn btn-ghost" href={`/characters?book=${bookId}`}>
            Limpiar
          </Link>
        ) : null}
      </div>
    </form>
  );
}
