"use server";
import { getSession } from "@/lib/auth/session";
import { assertServerActionOrigin } from "@/lib/security/request-context";
import { listRevisions, getSection } from "@/lib/books/queries";
import { listBookNotes } from "@/lib/writing/notes";
import { listComments } from "@/lib/review/comments";
import { prisma } from "@/lib/db";
import { z } from "zod";
import { parseTiptapDocument } from "@escribiendo/book-schema";

async function access(bookId: string, sectionId: string) {
  await assertServerActionOrigin();
  const s = await getSession();
  const uuid = z.string().uuid();
  if (!s || !uuid.safeParse(bookId).success || !uuid.safeParse(sectionId).success)
    throw Error("Acceso no disponible");
  const section = await prisma.bookSection.findFirst({
    where: {
      id: sectionId,
      bookId,
      deletedAt: null,
      book: { workspaceId: s.workspace.id, deletedAt: null },
    },
    select: { id: true },
  });
  if (!section) throw Error("Sección no disponible");
  return s;
}
export async function deskHistory(bookId: string, sectionId: string) {
  const s = await access(bookId, sectionId);
  return listRevisions(s, bookId, sectionId, 50);
}
export async function deskDocument(bookId: string, sectionId: string, revision?: string) {
  const session = await access(bookId, sectionId);
  const source =
    revision === undefined
      ? await getSection(session, bookId, sectionId)
      : await prisma.sectionRevision.findFirst({
          where: {
            sectionId,
            id: z.string().uuid().parse(revision),
            section: {
              bookId,
              deletedAt: null,
              book: { deletedAt: null, workspaceId: session.workspace.id },
            },
          },
          select: { content: true },
        });
  if (!source) throw Error("Versión no disponible");
  return parseTiptapDocument(source.content);
}
export async function deskComments(bookId: string, sectionId: string) {
  const s = await access(bookId, sectionId);
  const [comments, members] = await Promise.all([
    listComments(s, { bookId, sectionId }),
    prisma.workspaceMember.findMany({
      where: { workspaceId: s.workspace.id },
      select: { user: { select: { id: true, name: true } } },
      take: 200,
    }),
  ]);
  return { comments, members: members.map((m) => m.user) };
}
export async function deskNotes(bookId: string, sectionId: string) {
  const s = await access(bookId, sectionId);
  return listBookNotes(s, bookId);
}
