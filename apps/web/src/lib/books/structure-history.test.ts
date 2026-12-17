import { it, expect, vi } from "vitest";
import type { Prisma } from "@escribiendo/database";
import { undoStructure, historyTarget } from "./structure-history";
const owner = { entityId: "book", actorId: "user", workspaceId: "workspace" };
const row = {
  id: "12345678-1234-4123-8123-123456789abc",
  sortOrder: 0,
  parentId: null,
  deletedAt: null,
};
function fixture() {
  const before = [row],
    after = [{ ...row, sortOrder: 1 }];
  const tx = {
    bookSection: { findMany: vi.fn().mockResolvedValue(after), update: vi.fn() },
    auditLog: {
      findMany: vi.fn().mockResolvedValue([
        {
          id: "change",
          action: "STRUCTURE_CHANGE",
          metadata: { before, after, deletion: false },
        },
      ]),
      create: vi.fn(),
    },
  };
  return {
    tx,
    undo: (permit: (d: boolean) => void) =>
      undoStructure(tx as unknown as Prisma.TransactionClient, owner, permit),
  };
}
it("rechaza sobrescribir cambios posteriores", async () => {
  const { tx, undo } = fixture();
  tx.bookSection.findMany.mockResolvedValue([{ ...row, sortOrder: 2 }]);
  expect(await undo(vi.fn())).toBe(false);
  expect(tx.bookSection.update).not.toHaveBeenCalled();
});
it("comprueba permisos antes de modificar el orden", async () => {
  const { tx, undo } = fixture();
  await expect(
    undo(() => {
      throw Error("denied");
    }),
  ).rejects.toThrow("denied");
  expect(tx.bookSection.update).not.toHaveBeenCalled();
});
it("solo restaura atributos de estructura y registra la reversión", async () => {
  const { tx, undo } = fixture();
  expect(await undo(vi.fn())).toBe(true);
  expect(tx.bookSection.update).toHaveBeenCalledWith({
    where: { id: row.id, bookId: "book" },
    data: { sortOrder: 0, parentId: null, deletedAt: null },
  });
  expect(tx.auditLog.create).toHaveBeenCalledOnce();
});

it("recorre dos niveles y corta la rama de rehacer al mover otra vez", () => {
  const change = (id: string) => ({ id, action: "STRUCTURE_CHANGE", metadata: {} });
  const undo = (changeId: string) => ({
    id: "u" + changeId,
    action: "STRUCTURE_UNDO",
    metadata: { changeId },
  });
  const events = [change("a"), change("b"), undo("b")];
  expect(historyTarget(events, false)?.id).toBe("a");
  events.push(undo("a"));
  expect(historyTarget(events, true)?.id).toBe("a");
  events.push({ ...undo("a"), action: "STRUCTURE_REDO" });
  expect(historyTarget(events, true)?.id).toBe("b");
  expect(historyTarget([...events, change("c")], true)).toBeUndefined();
});
