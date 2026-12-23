import "server-only";
import { editorialOrder } from "@/lib/books/reading-order";
import { prisma } from "@/lib/db";
import { EXCLUDED } from "./book-character-scan";
import { readCast } from "./cast";
import { extractPlainText } from "./engine/text";

/** Lee el libro una vez: el repaso del reparto y la biblia parten de los mismos datos. */
export async function loadCast(workspaceId: string, bookId: string) {
  const [characters, rows] = await Promise.all([
    prisma.storyCharacter.findMany({
      where: { workspaceId, bookId, deletedAt: null, book: { deletedAt: null } },
      orderBy: { name: "asc" },
    }),
    prisma.bookSection.findMany({
      where: { bookId, deletedAt: null, isHidden: false, book: { workspaceId, deletedAt: null } },
      select: {
        id: true,
        title: true,
        type: true,
        parentId: true,
        sortOrder: true,
        wordCount: true,
        content: true,
      },
    }),
  ]);
  const sections = editorialOrder(rows, false)
    .filter((section) => !EXCLUDED.has(section.type))
    .map(({ content, ...section }) => ({
      ...section,
      // Los párrafos importan: la raya abre diálogo solo al principio de uno.
      text: extractPlainText(JSON.stringify(content)),
    }));
  return { characters, sections, reading: readCast(characters, sections) };
}
