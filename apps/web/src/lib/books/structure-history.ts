import type { Prisma } from "@escribiendo/database";
import { z } from "zod";
import { isDeepStrictEqual } from "node:util";

type Tx = Prisma.TransactionClient;
type Owner = { workspaceId: string; actorId: string; entityId: string };
const entry = z.object({
  id: z.string().uuid(),
  parentId: z.string().uuid().nullable(),
  sortOrder: z.number().int(),
  deletedAt: z.string().nullable(),
});
const change = z.object({ before: z.array(entry), after: z.array(entry), deletion: z.boolean() });
async function snapshot(tx: Tx, bookId: string) {
  const rows = await tx.bookSection.findMany({
    where: { bookId },
    orderBy: { id: "asc" },
    select: { id: true, parentId: true, sortOrder: true, deletedAt: true },
  });
  return rows.map((r) => ({ ...r, deletedAt: r.deletedAt?.toISOString() ?? null }));
}
export async function beginStructureChange(tx: Tx, owner: Owner, deletion: boolean) {
  const before = await snapshot(tx, owner.entityId);
  return async () => {
    const after = await snapshot(tx, owner.entityId);
    if (!isDeepStrictEqual(before, after))
      await tx.auditLog.create({
        data: {
          ...owner,
          entityType: "Book",
          action: "STRUCTURE_CHANGE",
          metadata: { before, after, deletion },
        },
      });
  };
}
export async function undoStructure(tx: Tx, owner: Owner, authorize: (deletion: boolean) => void) {
  const last = await tx.auditLog.findFirst({
    where: {
      ...owner,
      entityType: "Book",
      action: { in: ["STRUCTURE_CHANGE", "STRUCTURE_UNDO"] },
      createdAt: { gte: new Date(Date.now() - 900000) },
    },
    orderBy: { createdAt: "desc" },
  });
  if (!last || last.action !== "STRUCTURE_CHANGE") return false;
  const { before, after, deletion } = change.parse(last.metadata);
  authorize(deletion);
  if (!isDeepStrictEqual(after, await snapshot(tx, owner.entityId))) return false;
  for (const [i, row] of before.entries()) {
    if (isDeepStrictEqual(row, after[i])) continue;
    await tx.bookSection.update({
      where: { id: row.id, bookId: owner.entityId },
      data: {
        parentId: row.parentId,
        sortOrder: row.sortOrder,
        deletedAt: row.deletedAt ? new Date(row.deletedAt) : null,
      },
    });
  }
  await tx.auditLog.create({
    data: {
      ...owner,
      entityType: "Book",
      action: "STRUCTURE_UNDO",
      metadata: { changeId: last.id },
    },
  });
  return true;
}
