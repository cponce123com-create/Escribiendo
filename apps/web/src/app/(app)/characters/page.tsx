import type { Metadata } from "next";
import Link from "next/link";
import { CharacterDirectory } from "@/components/story/character-directory";
import { BibleExportButton } from "@/components/story/bible-export-button";
import { CharacterFilters } from "@/components/story/character-filters";
import { RemovedCharacters } from "@/components/story/removed-characters";
import { RememberBook } from "@/components/app/remember-book";
import { plural } from "@/lib/ui/format";
import { requireSession } from "@/lib/auth/session";
import { canPerform } from "@/lib/books/permissions";
import { CHARACTER_ROLE_VALUES, type CharacterRoleValue } from "@/lib/story/labels";
import { resolveCurrentBook } from "@/lib/story/current-book";
import { ALL_BOOKS } from "@/lib/story/current-book-key";
import {
  countGeneralCharacters,
  listCharacters,
  listRemovedCharacters,
  listStoryBooks,
} from "@/lib/story/queries";
import { guardStorySchema } from "@/lib/story/schema-guard";

export const metadata: Metadata = {
  title: "Personajes",
};

function isCharacterRole(value: string | undefined): value is CharacterRoleValue {
  return CHARACTER_ROLE_VALUES.includes(value as CharacterRoleValue);
}

interface CharactersPageProps {
  searchParams: Promise<{ book?: string; role?: string; q?: string }>;
}

export default async function CharactersPage({ searchParams }: CharactersPageProps) {
  const session = await requireSession();
  const params = await searchParams;

  const books = await guardStorySchema(() => listStoryBooks(session));
  const selectedBook = await guardStorySchema(() =>
    resolveCurrentBook(session, params.book, books),
  );
  const role = isCharacterRole(params.role) ? params.role : undefined;
  const search = params.q?.trim() ?? "";
  const characters = await guardStorySchema(() =>
    listCharacters(session, {
      bookId: selectedBook?.id,
      role,
      search,
    }),
  );
  const canManage = canPerform(session.workspace.role, "story:manage");
  const isFiltered = Boolean(role || search);
  const [general, removed] = await guardStorySchema(() =>
    Promise.all([
      selectedBook ? countGeneralCharacters(session) : 0,
      selectedBook && canManage ? listRemovedCharacters(session, selectedBook.id) : [],
    ]),
  );

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      {selectedBook ? <RememberBook bookId={selectedBook.id} /> : null}
      <header className="space-y-3">
        {selectedBook && (
          <p className="eyebrow">
            <Link className="underline" href={`/books/${selectedBook.id}`}>
              {selectedBook.title}
            </Link>
          </p>
        )}
        <h1 className="font-serif text-[clamp(2rem,4vw,3rem)] leading-[1.03] text-ink">
          Personajes
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-soft">
          {selectedBook
            ? "El reparto de este libro. Las fichas quedan fuera del manuscrito."
            : "Las fichas de todos tus libros. Elige uno para ver solo su reparto y analizarlo."}
        </p>
      </header>

      <section className="panel filter-panel p-5" aria-label="Filtros de personajes">
        <CharacterFilters
          books={books}
          bookId={selectedBook?.id ?? ALL_BOOKS}
          role={role ?? ""}
          search={search}
        />
      </section>

      {canManage && selectedBook ? <BibleExportButton bookId={selectedBook.id} /> : null}

      <CharacterDirectory
        books={books}
        characters={characters}
        canManage={canManage}
        defaultBookId={selectedBook?.id ?? ""}
        isFiltered={isFiltered}
      />

      {general > 0 ? (
        <p className="text-sm text-ink-muted">
          Tienes {plural(general, "ficha", "fichas")} sin libro asignado.{" "}
          <Link className="underline" href={`/characters?book=${ALL_BOOKS}`}>
            Ver todo el estudio
          </Link>
        </p>
      ) : null}
      {selectedBook && canManage ? <RemovedCharacters items={removed} /> : null}
    </div>
  );
}
