import "server-only";
import { hashToken } from "@/lib/auth/tokens";
import type { SessionContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { BODY_TYPES, hasContent } from "@/lib/export/final-review";
import { loadManuscript, type ExportSection } from "@/lib/export/manuscript";

/**
 * Enlaces de lectura.
 *
 * Quien tiene el enlace lee el texto guardado, sin cuenta y sin poder cambiar
 * nada. La base de datos solo conoce la huella del enlace: ni una copia de la
 * base permite reconstruirlo.
 */

/** Longitud de `generateToken()`: 32 bytes en base64url. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/u;

/** Secciones que tiene sentido dar a leer: las que tienen texto o imágenes. */
export function shareableSections(sections: readonly ExportSection[]): ExportSection[] {
  return sections.filter((section) => BODY_TYPES.has(section.type) && hasContent(section.content));
}

export interface ShareLinkSummary {
  id: string;
  label: string;
  sectionCount: number;
  expiresAt: Date;
  revokedAt: Date | null;
  lastReadAt: Date | null;
}

export async function listShareLinks(
  session: SessionContext,
  bookId: string,
): Promise<ShareLinkSummary[]> {
  const links = await prisma.bookShareLink.findMany({
    where: { bookId, book: { workspaceId: session.workspace.id, deletedAt: null } },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      label: true,
      sectionIds: true,
      expiresAt: true,
      revokedAt: true,
      lastReadAt: true,
    },
  });

  return links.map(({ sectionIds, ...link }) => ({ ...link, sectionCount: sectionIds.length }));
}

export interface SharedBook {
  linkId: string;
  label: string;
  title: string;
  author: string;
  sections: ExportSection[];
}

/** Libro que abre un enlace vigente; `null` si no existe, caducó o se anuló. */
export async function openSharedBook(token: string, now = new Date()): Promise<SharedBook | null> {
  if (!TOKEN.test(token)) return null;

  const link = await prisma.bookShareLink.findFirst({
    where: {
      tokenHash: hashToken(token),
      revokedAt: null,
      expiresAt: { gt: now },
      book: { deletedAt: null },
    },
    select: {
      id: true,
      label: true,
      sectionIds: true,
      book: {
        select: { id: true, workspaceId: true, title: true, authorName: true, penName: true },
      },
    },
  });

  if (!link) return null;

  const allowed = new Set(link.sectionIds);
  const sections = shareableSections(
    await loadManuscript({ workspace: { id: link.book.workspaceId } }, link.book.id),
  ).filter((section) => allowed.size === 0 || allowed.has(section.id));

  return {
    linkId: link.id,
    label: link.label,
    title: link.book.title,
    author: link.book.penName ?? link.book.authorName,
    sections,
  };
}

/** Anota la lectura de un capítulo. No se guarda quién ni desde dónde. */
export async function markShareLinkRead(linkId: string): Promise<void> {
  await prisma.bookShareLink
    .updateMany({ where: { id: linkId }, data: { lastReadAt: new Date() } })
    .catch(() => undefined);
}
