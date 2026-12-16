import type { BookStatus, Prisma } from "@escribiendo/database";

export const BOOK_APPROVED_MESSAGE =
  "El libro está aprobado. Devuélvelo a escritura desde su ficha para cambiar el manuscrito.";

/** El manuscrito de un libro aprobado no se toca: lo aprobado es lo que se publica. */
export class BookApprovedError extends Error {
  constructor() {
    super(BOOK_APPROVED_MESSAGE);
    this.name = "BookApprovedError";
  }
}

/** Un libro aprobado se lee y se exporta, pero no se edita. */
export function isManuscriptLocked(status: BookStatus): boolean {
  return status === "COMPLETE";
}

/**
 * Bloquea el libro para cambiar su texto o su estructura.
 *
 * Todo lo que escribe en el manuscrito pasa por aquí. Así los cambios de un
 * mismo libro van de uno en uno y ninguno se cuela mientras se aprueba: la
 * aprobación bloquea la misma fila.
 */
export async function lockWritableBook(
  transaction: Prisma.TransactionClient,
  workspaceId: string,
  bookId: string,
): Promise<void> {
  const rows = await transaction.$queryRaw<Array<{ status: BookStatus }>>`
    SELECT status FROM books
    WHERE id = ${bookId}::uuid AND "workspaceId" = ${workspaceId}::uuid AND "deletedAt" IS NULL
    FOR NO KEY UPDATE
  `;
  const book = rows[0];

  if (!book) throw new Error("BOOK_UNAVAILABLE");
  if (isManuscriptLocked(book.status)) throw new BookApprovedError();
}
