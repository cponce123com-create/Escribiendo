import { beforeEach, expect, it, vi } from "vitest";

const totals = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: {} }));
vi.mock("./statistics", () => ({ recomputeBookTotals: totals }));

import { restoreSection, trashedBranch } from "./trash";

const noon = new Date("2026-12-16T12:00:00Z");
const before = new Date("2026-12-15T12:00:00Z");
const row = (id: string, parentId: string | null, deletedAt = noon, extra = {}) => ({
  id,
  parentId,
  deletedAt,
  title: id,
  type: "CHAPTER",
  sortOrder: 2,
  ...extra,
});
const tx = {
  $queryRaw: vi.fn(),
  bookSection: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    aggregate: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
};
const restore = (sectionId: string) =>
  restoreSection(tx as never, { workspaceId: "w", bookId: "b", sectionId });

beforeEach(() => {
  vi.clearAllMocks();
  tx.$queryRaw.mockResolvedValue([{ status: "DRAFT" }]);
  tx.bookSection.findFirst.mockResolvedValue(null);
});

it("agrupa lo que se eliminó a la vez y deja fuera lo eliminado antes", () => {
  const rows = [
    row("parte", null),
    row("cap", "parte"),
    row("nota", "cap"),
    row("viejo", "parte", before),
  ];
  expect(trashedBranch(rows, rows[0]!).map((section) => section.id)).toEqual([
    "parte",
    "cap",
    "nota",
  ]);
});

it("devuelve la rama a su posición y recalcula el libro", async () => {
  tx.bookSection.findMany.mockResolvedValue([row("parte", null), row("cap", "parte")]);
  expect(await restore("parte")).toEqual({ title: "parte", restored: 2 });
  expect(tx.bookSection.updateMany.mock.calls.map(([call]) => call.data)).toEqual([
    { sortOrder: { increment: 1 } },
    { deletedAt: null },
  ]);
  expect(tx.bookSection.update.mock.calls[0]?.[0].data).toEqual({ parentId: null, sortOrder: 2 });
  expect(totals).toHaveBeenCalledWith(tx, "b");
});

it("sin la parte de la que colgaba, vuelve al final del libro", async () => {
  tx.bookSection.findMany.mockResolvedValue([row("cap", "parte")]);
  tx.bookSection.aggregate.mockResolvedValue({ _max: { sortOrder: 7 } });
  await restore("cap");
  expect(tx.bookSection.update.mock.calls[0]?.[0].data).toEqual({ parentId: null, sortOrder: 8 });
});

it("no duplica la portada ni toca un libro aprobado", async () => {
  tx.bookSection.findMany.mockResolvedValue([row("vieja", null, noon, { type: "TITLE_PAGE" })]);
  tx.bookSection.findFirst.mockResolvedValue({ title: "Portada" });
  await expect(restore("vieja")).rejects.toThrow(/ya tiene «Portada»/u);

  tx.$queryRaw.mockResolvedValue([{ status: "COMPLETE" }]);
  await expect(restore("vieja")).rejects.toThrow(/aprobado/u);
  expect(tx.bookSection.update).not.toHaveBeenCalled();
});
