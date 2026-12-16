import { beforeEach, describe, expect, it, vi } from "vitest";

const totals = vi.hoisted(() => vi.fn());
vi.mock("./statistics", () => ({ recomputeBookTotals: totals }));

import { replaceInManuscript, searchManuscript } from "./manuscript-search";
import { buildSearchPattern } from "./search-replace";

const scope = { workspaceId: "w", bookId: "b", userId: "u" };
const doc = (...content: unknown[]) => ({
  type: "doc",
  content: [{ type: "paragraph", content }],
});
const text = (value: string) => ({ type: "text", text: value });
const tx = {
  $queryRaw: vi.fn(),
  bookSection: { findMany: vi.fn(), updateMany: vi.fn() },
  sectionRevision: { create: vi.fn() },
};

function pattern(query: string): RegExp {
  const built = buildSearchPattern({ query });
  if (!built.ok) throw new Error(built.error);
  return built.pattern;
}

const replace = (query: string, replacement: string) =>
  replaceInManuscript(tx as never, scope, pattern(query), replacement);

describe("buscar en el libro", () => {
  it("sigue el orden de lectura", async () => {
    tx.bookSection.findMany.mockResolvedValue([
      { id: "cap", title: "Cuerpo", type: "CHAPTER", content: doc(text("hola")), sortOrder: 0 },
      { id: "pro", title: "Prólogo", type: "PROLOGUE", content: doc(text("hola")), sortOrder: 9 },
    ]);
    const found = await searchManuscript(tx as never, scope, pattern("hola"));
    expect(found.map((section) => section.sectionId)).toEqual(["pro", "cap"]);
  });
});

describe("reemplazar en el libro", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tx.$queryRaw.mockResolvedValue([{ status: "DRAFT" }]);
    tx.bookSection.updateMany.mockResolvedValue({ count: 1 });
    tx.bookSection.findMany.mockResolvedValue([
      { id: "s1", title: "A", version: 1, content: doc(text("que ".repeat(6_000))) },
      { id: "s2", title: "B", version: 4, content: doc(text("que ".repeat(3_000))) },
      { id: "s3", title: "C", version: 1, content: doc(text("nada")) },
    ]);
  });

  it("cambia todas las coincidencias por muchas que sean y actualiza los totales", async () => {
    const result = await replace("que", "xx");

    expect(result).toEqual({ sectionIds: ["s1", "s2"], replacements: 9_000 });
    expect(tx.sectionRevision.create).toHaveBeenCalledTimes(2);
    expect(tx.bookSection.updateMany.mock.calls[1]?.[0]).toMatchObject({
      where: { id: "s2", version: 4, bookId: "b", book: { workspaceId: "w", deletedAt: null } },
      data: { version: 5 },
    });
    expect(totals).toHaveBeenCalledWith(tx, "b");
  });

  it("no escribe nada si alguna sección quedaría fuera de los límites", async () => {
    await expect(replace("nada", "x".repeat(500_001))).rejects.toThrow(/límites/u);
    await expect(replace("que", "\u0007")).rejects.toThrow(/límites/u);
    expect(tx.sectionRevision.create).not.toHaveBeenCalled();
  });

  it("cancela todo si una sección cambió por el camino", async () => {
    tx.bookSection.updateMany.mockResolvedValue({ count: 0 });
    await expect(replace("que", "xx")).rejects.toThrow(/cambió/u);
    expect(totals).not.toHaveBeenCalled();
  });

  it("respeta un libro aprobado", async () => {
    tx.$queryRaw.mockResolvedValue([{ status: "COMPLETE" }]);
    await expect(replace("que", "xx")).rejects.toThrow(/aprobado/u);
    expect(tx.bookSection.findMany).not.toHaveBeenCalled();
  });
});
