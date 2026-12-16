import "server-only";
import type { Prisma } from "@escribiendo/database";
import type { SessionContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recomputeBookTotals } from "./statistics";
import { lockWritableBook } from "./writable-book";

/**
 * Papelera de libros y secciones.
 *
 * Eliminar solo marca la fila, así que el texto y su historial siguen enteros.
 * Aquí se listan y se devuelven a su sitio.
 */

export interface TrashedBook {
  id: string;
  title: string;
  authorName: string;
  wordCount: number;
  deletedAt: Date;
}

export interface TrashedSection {
  id: string;
  title: string;
  type: string;
  wordCount: number;
  /** Secciones que se eliminaron con ella y vuelven con ella. */
  children: number;
  deletedAt: Date;
}

interface TrashRow {
  id: string;
  parentId: string | null;
  deletedAt: Date | null;
}

/** La sección y las que se eliminaron junto a ella, en el mismo momento. */
export function trashedBranch<T extends TrashRow>(rows: readonly T[], root: T): T[] {
  const branch = [root];
  const seen = new Set([root.id]);

  for (const current of branch) {
    for (const row of rows) {
      if (
        row.parentId === current.id &&
        !seen.has(row.id) &&
        row.deletedAt?.getTime() === root.deletedAt?.getTime()
      ) {
        seen.add(row.id);
        branch.push(row);
      }
    }
  }

  return branch;
}

export async function listTrashedBooks(session: SessionContext): Promise<TrashedBook[]> {
  const books = await prisma.book.findMany({
    where: { workspaceId: session.workspace.id, deletedAt: { not: null } },
    orderBy: { deletedAt: "desc" },
    select: { id: true, title: true, authorName: true, wordCount: true, deletedAt: true },
  });

  return books.flatMap(({ deletedAt, ...book }) => (deletedAt ? [{ ...book, deletedAt }] : []));
}

export async function listTrashedSections(
  session: SessionContext,
  bookId: string,
): Promise<TrashedSection[]> {
  const rows = await prisma.bookSection.findMany({
    where: {
      bookId,
      deletedAt: { not: null },
      book: { workspaceId: session.workspace.id, deletedAt: null },
    },
    orderBy: [{ deletedAt: "desc" }, { sortOrder: "asc" }],
    select: {
      id: true,
      parentId: true,
      title: true,
      type: true,
      wordCount: true,
      deletedAt: true,
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));

  return rows.flatMap((row) => {
    const parent = row.parentId ? byId.get(row.parentId) : undefined;
    if (!row.deletedAt || parent?.deletedAt?.getTime() === row.deletedAt.getTime()) return [];

    const branch = trashedBranch(rows, row);
    return [
      {
        id: row.id,
        title: row.title,
        type: row.type,
        wordCount: branch.reduce((sum, section) => sum + section.wordCount, 0),
        children: branch.length - 1,
        deletedAt: row.deletedAt,
      },
    ];
  });
}

/** Motivo por el que una sección no puede volver al libro. */
export class RestoreSectionError extends Error {}

/** Páginas que un libro solo puede tener una vez. */
const SINGLE_TYPES = new Set(["HALF_TITLE", "TITLE_PAGE", "COPYRIGHT", "TABLE_OF_CONTENTS"]);

/**
 * Devuelve una sección, con las que se eliminaron junto a ella, a su posición.
 *
 * Si la parte de la que colgaba ya no está, vuelve al primer nivel del libro.
 */
export async function restoreSection(
  transaction: Prisma.TransactionClient,
  scope: { workspaceId: string; bookId: string; sectionId: string },
): Promise<{ title: string; restored: number }> {
  const { workspaceId, bookId, sectionId } = scope;
  await lockWritableBook(transaction, workspaceId, bookId);

  const trashed = await transaction.bookSection.findMany({
    where: { bookId, deletedAt: { not: null } },
    select: {
      id: true,
      parentId: true,
      title: true,
      type: true,
      sortOrder: true,
      deletedAt: true,
    },
  });
  const root = trashed.find((section) => section.id === sectionId);
  if (!root) throw new RestoreSectionError("Esa sección ya no está en la papelera.");

  const branch = trashedBranch(trashed, root);

  for (const { type, title } of branch) {
    if (!SINGLE_TYPES.has(type)) continue;
    const current = await transaction.bookSection.findFirst({
      where: { bookId, type, deletedAt: null },
      select: { title: true },
    });
    if (current) {
      throw new RestoreSectionError(
        `No se puede recuperar «${title}»: el libro ya tiene «${current.title}» en su lugar.`,
      );
    }
  }

  const parent = root.parentId
    ? await transaction.bookSection.findFirst({
        where: { id: root.parentId, bookId, deletedAt: null },
        select: { id: true },
      })
    : null;
  const parentId = parent?.id ?? null;

  // Si perdió su parte, su posición ya no significa nada: va al final.
  let sortOrder = root.sortOrder;
  if (root.parentId && !parent) {
    const last = await transaction.bookSection.aggregate({
      where: { bookId, parentId: null, deletedAt: null },
      _max: { sortOrder: true },
    });
    sortOrder = (last._max.sortOrder ?? -1) + 1;
  } else {
    await transaction.bookSection.updateMany({
      where: { bookId, parentId, deletedAt: null, sortOrder: { gte: sortOrder } },
      data: { sortOrder: { increment: 1 } },
    });
  }

  await transaction.bookSection.updateMany({
    where: { bookId, id: { in: branch.map((section) => section.id) } },
    data: { deletedAt: null },
  });
  await transaction.bookSection.update({
    where: { id: root.id },
    data: { parentId, sortOrder },
  });
  await recomputeBookTotals(transaction, bookId);

  return { title: root.title, restored: branch.length };
}
