import type { BookStatus, Prisma } from "@escribiendo/database";

/** Un único bloqueo por libro serializa la aprobación con nuevos comentarios. */
export async function lockReviewBook(
  transaction: Prisma.TransactionClient,
  workspaceId: string,
  bookId: string,
): Promise<{ id: string; status: BookStatus } | null> {
  const rows = await transaction.$queryRaw<Array<{ id: string; status: BookStatus }>>`
    SELECT id, status FROM books
    WHERE id = ${bookId}::uuid AND "workspaceId" = ${workspaceId}::uuid AND "deletedAt" IS NULL
    FOR UPDATE
  `;
  return rows[0] ?? null;
}

export async function createCoordinatedComment(
  transaction: Prisma.TransactionClient,
  input: {
    workspaceId: string;
    bookId: string;
    sectionId: string | null;
    authorId: string;
    body: string;
  },
): Promise<{ comment: { id: string } } | { error: string }> {
  const current = await lockReviewBook(transaction, input.workspaceId, input.bookId);
  if (!current) return { error: "El libro ya no está disponible." };
  if (current.status === "COMPLETE")
    return { error: "Devuelve el libro a escritura antes de añadir comentarios." };
  if (input.sectionId) {
    const section = await transaction.bookSection.findFirst({
      where: { id: input.sectionId, bookId: input.bookId, deletedAt: null },
      select: { id: true },
    });
    if (!section) return { error: "La sección ya no está disponible." };
  }
  const comment = await transaction.editorialComment.create({
    data: {
      bookId: input.bookId,
      sectionId: input.sectionId,
      authorId: input.authorId,
      body: input.body,
    },
    select: { id: true },
  });
  return { comment };
}

export async function reopenCoordinatedComment(
  transaction: Prisma.TransactionClient,
  input: { workspaceId: string; bookId: string; commentId: string },
): Promise<string | null> {
  const current = await lockReviewBook(transaction, input.workspaceId, input.bookId);
  if (!current) return "El libro ya no está disponible.";
  if (current.status === "COMPLETE")
    return "Devuelve el libro a escritura antes de reabrir comentarios.";
  const changed = await transaction.editorialComment.updateMany({
    where: { id: input.commentId, bookId: input.bookId, deletedAt: null, status: "RESOLVED" },
    data: { status: "OPEN", resolvedAt: null, resolvedById: null },
  });
  return changed.count === 1 ? null : "El comentario cambió. Recarga e inténtalo de nuevo.";
}

export async function approveCoordinatedBook(
  transaction: Prisma.TransactionClient,
  input: { workspaceId: string; bookId: string; expectedStatus: BookStatus },
): Promise<string | null> {
  const current = await lockReviewBook(transaction, input.workspaceId, input.bookId);
  if (!current || current.status !== input.expectedStatus || current.status !== "REVIEW")
    return "El libro cambió. Recarga e inténtalo de nuevo.";
  const open = await transaction.editorialComment.count({
    where: { bookId: input.bookId, status: "OPEN", deletedAt: null },
  });
  if (open > 0)
    return `Quedan ${open} ${open === 1 ? "comentario abierto" : "comentarios abiertos"}. Resuélvelos antes de aprobar el libro.`;
  await transaction.book.update({ where: { id: input.bookId }, data: { status: "COMPLETE" } });
  return null;
}
