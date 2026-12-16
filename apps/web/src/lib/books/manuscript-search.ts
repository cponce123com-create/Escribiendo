import {
  countWordsInDocument,
  parseTiptapDocument,
  type TiptapDocument,
} from "@escribiendo/book-schema";
import type { Prisma } from "@escribiendo/database";
import { editorialOrder } from "./reading-order";
import { replaceDocument, searchDocument, type MatchExcerpt } from "./search-replace";
import { recomputeBookTotals } from "./statistics";
import { lockWritableBook } from "./writable-book";

/**
 * Búsqueda y reemplazo en el libro entero.
 *
 * El panel del editor y la página «Buscar y reemplazar» usan este mismo
 * código: buscar lo mismo en los dos sitios da siempre el mismo resultado.
 */

/** Coincidencia tal como la muestra el panel del editor. */
export interface ManuscriptMatch {
  sectionId: string;
  sectionTitle: string;
  count: number;
  excerpt: string;
}

export interface SectionMatches {
  sectionId: string;
  sectionTitle: string;
  count: number;
  excerpts: MatchExcerpt[];
}

/** Motivos por los que el reemplazo se cancela entero, con su explicación. */
export class ManuscriptReplaceError extends Error {}

interface Scope {
  workspaceId: string;
  bookId: string;
}

const scopeWhere = ({ workspaceId, bookId }: Scope) => ({
  bookId,
  deletedAt: null,
  book: { workspaceId, deletedAt: null },
});

/** Busca en todas las secciones, en orden de lectura. */
export async function searchManuscript(
  client: Pick<Prisma.TransactionClient, "bookSection">,
  scope: Scope,
  pattern: RegExp,
): Promise<SectionMatches[]> {
  const sections = await client.bookSection.findMany({
    where: scopeWhere(scope),
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: { id: true, title: true, type: true, content: true, parentId: true, sortOrder: true },
  });

  return editorialOrder(sections, false).flatMap((section) => {
    let document: TiptapDocument;

    try {
      document = parseTiptapDocument(section.content);
    } catch {
      return [];
    }

    const found = searchDocument(document, pattern);
    return found.count > 0
      ? [{ sectionId: section.id, sectionTitle: section.title, ...found }]
      : [];
  });
}

/**
 * Reemplaza en todas las secciones o en ninguna.
 *
 * Lee el texto con el libro ya bloqueado, de modo que nunca trabaja sobre una
 * versión vieja. Cada sección cambiada guarda su revisión.
 */
export async function replaceInManuscript(
  transaction: Prisma.TransactionClient,
  scope: Scope & { userId: string },
  pattern: RegExp,
  replacement: string,
): Promise<{ sectionIds: string[]; replacements: number }> {
  await lockWritableBook(transaction, scope.workspaceId, scope.bookId);

  const sections = await transaction.bookSection.findMany({
    where: scopeWhere(scope),
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: { id: true, title: true, version: true, content: true },
  });

  let replacements = 0;
  // Se prepara todo antes de escribir nada.
  const planned = sections.flatMap((section) => {
    try {
      const replaced = replaceDocument(parseTiptapDocument(section.content), pattern, replacement);
      if (replaced.replacements === 0) return [];
      replacements += replaced.replacements;
      return [{ section, document: parseTiptapDocument(replaced.document) }];
    } catch {
      throw new ManuscriptReplaceError(
        `El texto de «${section.title}» supera los límites o no es válido. No se modificó ninguna sección.`,
      );
    }
  });

  for (const { section, document } of planned) {
    const version = section.version + 1;
    const content = document as unknown as Prisma.InputJsonValue;
    const wordCount = countWordsInDocument(document);

    await transaction.sectionRevision.create({
      data: {
        sectionId: section.id,
        createdById: scope.userId,
        version,
        content,
        wordCount,
        reason: "MANUAL",
        title: section.title,
      },
    });
    const saved = await transaction.bookSection.updateMany({
      where: { id: section.id, version: section.version, ...scopeWhere(scope) },
      data: { content, wordCount, version },
    });

    if (saved.count !== 1) {
      throw new ManuscriptReplaceError(
        "El manuscrito cambió mientras se aplicaba el reemplazo. No se modificó ninguna sección; recarga y vuelve a intentarlo.",
      );
    }
  }

  if (planned.length > 0) await recomputeBookTotals(transaction, scope.bookId);

  return { sectionIds: planned.map(({ section }) => section.id), replacements };
}
