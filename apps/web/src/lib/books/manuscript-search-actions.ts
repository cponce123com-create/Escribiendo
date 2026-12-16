"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { searchManuscript, type ManuscriptMatch } from "./manuscript-search";
import { buildSearchPattern } from "./search-replace";
import { replaceInBook } from "./search-replace-actions";

const MAX_PANEL_QUERY_LENGTH = 120;

/** Búsqueda del panel del editor, también para quien solo puede leer. */
export async function searchBookManuscriptAction(
  bookId: string,
  query: string,
): Promise<ManuscriptMatch[]> {
  const session = await getSession();
  if (!session) redirect("/login");

  const built = buildSearchPattern({ query: query.trim().slice(0, MAX_PANEL_QUERY_LENGTH) });
  if (!built.ok) return [];

  const matches = await searchManuscript(
    prisma,
    { workspaceId: session.workspace.id, bookId },
    built.pattern,
  );

  return matches.map(({ sectionId, sectionTitle, count, excerpts }) => {
    const first = excerpts[0];
    return {
      sectionId,
      sectionTitle,
      count,
      excerpt: first ? `${first.before}${first.match}${first.after}` : "",
    };
  });
}

export async function replaceBookManuscriptAction(
  bookId: string,
  search: string,
  replacement: string,
): Promise<{ count: number; error?: string }> {
  const query = search.trim().slice(0, MAX_PANEL_QUERY_LENGTH);
  if (query === replacement) return { count: 0 };

  const result = await replaceInBook(bookId, { query, replacement });

  return result.ok ? { count: result.replacements } : { count: 0, error: result.error };
}
