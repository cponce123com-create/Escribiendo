"use server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { getBookHeading } from "@/lib/books/queries";
import { assertServerActionOrigin } from "@/lib/security/request-context";
import { prisma } from "@/lib/db";

const words = z
  .array(
    z
      .string()
      .min(1)
      .max(100)
      .regex(/^[\p{L}\p{M}]+$/u),
  )
  .max(1000);
export async function syncBookWords(bookId: string, added: string[], removed: string[]) {
  await assertServerActionOrigin();
  const session = await getSession();
  if (
    !session ||
    !z.string().uuid().safeParse(bookId).success ||
    !(await getBookHeading(session, bookId))
  )
    throw new Error("Libro no disponible");
  const userId = session.user.id,
    workspaceId = session.workspace.id;
  const add = words.parse(added),
    remove = new Set(words.parse(removed));
  const where = { bookId_userId: { bookId, userId } };
  const characters = await prisma.storyCharacter.findMany({
    where: { workspaceId, bookId, deletedAt: null },
    select: { name: true, aliases: true },
    take: 500,
  });
  const dictionary = await prisma.$transaction(
    async (tx) => {
      const current = await tx.laboratoryReviewState.findUnique({
        where,
        select: { dictionary: true },
      });
      if (!add.length && !remove.size) return current?.dictionary ?? [];
      const next = words.parse(
        [...new Set([...(current?.dictionary ?? []), ...add])].filter((w) => !remove.has(w)),
      );
      await tx.laboratoryReviewState.upsert({
        where,
        create: { userId, workspaceId, bookId, dictionary: next },
        update: { dictionary: next },
      });
      return next;
    },
    { isolationLevel: "Serializable" },
  );
  return { dictionary, names: characters.flatMap((c) => [c.name, ...c.aliases]) };
}
