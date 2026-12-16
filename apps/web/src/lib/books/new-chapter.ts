import type { Prisma } from "@escribiendo/database";
import { editorialOrder } from "./reading-order";
import { recomputeBookTotals } from "./statistics";
import { lockWritableBook } from "./writable-book";

/**
 * Añade el siguiente capítulo, vacío y con un nombre provisional.
 *
 * Va detrás del último capítulo y dentro de la misma parte, si la hay. Las
 * páginas finales no estorban: el orden editorial ya las coloca después del
 * cuerpo de la obra.
 */
export async function appendChapter(
  transaction: Prisma.TransactionClient,
  workspaceId: string,
  bookId: string,
): Promise<{ id: string; title: string }> {
  // Dos pulsaciones seguidas no deben dar el mismo número ni la misma posición.
  await lockWritableBook(transaction, workspaceId, bookId);

  const sections = editorialOrder(
    await transaction.bookSection.findMany({
      where: { bookId, deletedAt: null },
      select: { id: true, type: true, title: true, parentId: true, sortOrder: true },
    }),
    false,
  );
  const chapters = sections.filter((section) => section.type === "CHAPTER");
  const parentId = chapters.at(-1)?.parentId ?? null;
  const siblings = sections.filter((section) => (section.parentId ?? null) === parentId);
  const title = nextChapterTitle(chapters.map((chapter) => chapter.title));
  const created = await transaction.bookSection.create({
    data: {
      bookId,
      parentId,
      type: "CHAPTER",
      title,
      content: { type: "doc", content: [{ type: "paragraph" }] },
      sortOrder: Math.max(-1, ...siblings.map((section) => section.sortOrder)) + 1,
    },
    select: { id: true, title: true },
  });

  await recomputeBookTotals(transaction, bookId);

  return created;
}

/** «Capítulo N», saltando los nombres que el autor ya usó. */
export function nextChapterTitle(titles: readonly string[]): string {
  const used = new Set(titles.map((title) => title.trim().toLocaleLowerCase("es")));
  let number = titles.length + 1;

  while (used.has(`capítulo ${number}`)) number += 1;

  return `Capítulo ${number}`;
}
