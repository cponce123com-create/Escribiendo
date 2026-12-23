import "server-only";
import { cookies } from "next/headers";
import type { SessionContext } from "@/lib/auth/session";
import { getStoryBookOption, type StoryBookOption } from "./queries";
import { ALL_BOOKS, CURRENT_BOOK_COOKIE } from "./current-book-key";

/**
 * Libro con el que se está trabajando.
 *
 * Manda la dirección; si no dice nada, el último libro abierto en este
 * navegador y, en su defecto, el editado más recientemente. Ver todo el estudio
 * mezclado es una elección explícita, nunca el punto de partida.
 */
export async function resolveCurrentBook(
  session: SessionContext,
  requested: string | undefined,
  books: StoryBookOption[],
): Promise<StoryBookOption | null> {
  if (requested === ALL_BOOKS) return null;
  const chosen = await getStoryBookOption(session, requested);
  if (chosen) return chosen;
  const remembered = (await cookies()).get(CURRENT_BOOK_COOKIE)?.value;
  return books.find((book) => book.id === remembered) ?? books[0] ?? null;
}
