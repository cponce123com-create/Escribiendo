"use server";
import { getSession } from "@/lib/auth/session";
import { assertServerActionOrigin } from "@/lib/security/request-context";
import { getBookHeading } from "@/lib/books/queries";
import { prisma } from "@/lib/db";
import { z } from "zod";

export async function authorNames(bookId: string) {
  await assertServerActionOrigin();
  const session = await getSession();
  if (
    !session ||
    !z.string().uuid().safeParse(bookId).success ||
    !(await getBookHeading(session, bookId))
  )
    return { names: [], people: [] };
  const options = {
    where: { workspaceId: session.workspace.id, bookId, deletedAt: null },
    select: { name: true, aliases: true },
    take: 500,
  };
  const [people, places] = await Promise.all([
    prisma.storyCharacter.findMany(options),
    prisma.storyWorld.findMany(options),
  ]);
  const names = Array.from(
    new Set([...people, ...places].flatMap((p) => [p.name, ...p.aliases])),
  ).filter((n) => n.trim().length > 1);
  return { names, people };
}
export async function chapterIndex(bookId: string) {
  await assertServerActionOrigin();
  const session = await getSession();
  if (
    !session ||
    !z.string().uuid().safeParse(bookId).success ||
    !(await getBookHeading(session, bookId))
  )
    return [];
  return prisma.bookSection.findMany({
    where: { bookId, deletedAt: null, type: { in: ["PART", "CHAPTER"] } },
    select: { id: true, title: true, type: true, parentId: true, wordCount: true },
    orderBy: { sortOrder: "asc" },
  });
}
