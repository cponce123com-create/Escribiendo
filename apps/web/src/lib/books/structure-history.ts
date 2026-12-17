import type { Prisma } from "@escribiendo/database";
import { z } from "zod";
import { isDeepStrictEqual } from "node:util";

type Tx = Prisma.TransactionClient;
type Owner = { workspaceId: string; actorId: string; entityId: string };
const entry = z.object({
  id: z.string().uuid(),
  parentId: z.string().uuid().nullable(),
  sortOrder: z.number().int(),
  version: z.number().optional(),
  deletedAt: z.string().nullable(),
});
const change = z.object({ before: z.array(entry), after: z.array(entry), deletion: z.boolean() });
async function snapshot(tx: Tx, bookId: string) {
  const rows = await tx.bookSection.findMany({
    where: { bookId },
    orderBy: { id: "asc" },
    select: { version: true, id: true, parentId: true, sortOrder: true, deletedAt: true },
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

type Event = { id: string; action: string; metadata: unknown };
export function historyTarget(events: Event[], redo: boolean) {
  const past: Event[] = [],
    future: Event[] = [];
  for (const event of events) {
    if (event.action === "STRUCTURE_CHANGE") {
      past.push(event);
      future.length = 0;
      continue;
    }
    const [source, destination] =
      event.action === "STRUCTURE_UNDO" ? [past, future] : [future, past];
    const id = z.object({ changeId: z.string() }).safeParse(event.metadata);
    if (!id.success || source.at(-1)?.id !== id.data.changeId) {
      past.length = 0;
      future.length = 0;
      continue;
    }
    destination.push(source.pop()!);
  }
  return (redo ? future : past).at(-1);
}
export async function undoStructure(
  tx: Tx,
  owner: Owner,
  authorize: (deletion: boolean) => void,
  redo = false,
  expected?: string,
  preview?: (id: string, count: number, deletion: boolean) => void,
) {
  const events = await tx.auditLog.findMany({
    where: {
      ...owner,
      entityType: "Book",
      action: { in: ["STRUCTURE_CHANGE", "STRUCTURE_UNDO", "STRUCTURE_REDO"] },
      createdAt: { gte: new Date(Date.now() - 900000) },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, action: true, metadata: true },
  });
  const last = historyTarget(events.reverse(), redo);
  if (!last || (expected && expected !== last.id)) return false;
  const { before, after, deletion } = change.parse(last.metadata);
  authorize(deletion);
  const [origin, target] = redo ? [before, after] : [after, before];
  const actual = await snapshot(tx, owner.entityId);
  const geometry = ({ id, parentId, sortOrder, deletedAt }: z.infer<typeof entry>) => ({
    id,
    parentId,
    sortOrder,
    deletedAt,
  });
  if (
    !isDeepStrictEqual(origin.map(geometry), actual.map(geometry)) ||
    target.length !== actual.length
  )
    return false;
  const changes = target.filter(
    (row, i) => !isDeepStrictEqual(geometry(row), geometry(origin[i]!)),
  );
  if (
    !changes.length ||
    target.some(
      (row, i) =>
        row.id !== actual[i]?.id ||
        (row.deletedAt && !origin[i]?.deletedAt && row.version !== actual[i]?.version),
    )
  )
    return false;
  if (preview) {
    preview(last.id, changes.length, deletion);
    return true;
  }
  for (const row of changes) {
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
      action: redo ? "STRUCTURE_REDO" : "STRUCTURE_UNDO",
      metadata: { changeId: last.id },
    },
  });
  return true;
}
