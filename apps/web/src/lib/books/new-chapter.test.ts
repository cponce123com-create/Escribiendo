import { expect, it, vi } from "vitest";
vi.mock("./statistics", () => ({ recomputeBookTotals: vi.fn() }));
import { appendChapter, nextChapterTitle } from "./new-chapter";

it("numera el capítulo siguiente sin repetir un nombre", () => {
  expect(nextChapterTitle([])).toBe("Capítulo 1");
  expect(nextChapterTitle(["La casa", "El viaje"])).toBe("Capítulo 3");
  expect(nextChapterTitle(["capítulo 2"])).toBe("Capítulo 3");
});

it("continúa dentro de la última parte, detrás de su último capítulo", async () => {
  const create = vi.fn().mockResolvedValue({ id: "nuevo", title: "Capítulo 3" });
  const transaction = {
    $queryRaw: vi.fn().mockResolvedValue([{ status: "DRAFT" }]),
    bookSection: {
      create,
      findMany: vi.fn().mockResolvedValue([
        { id: "p1", type: "PART", title: "Uno", parentId: null, sortOrder: 0 },
        { id: "c1", type: "CHAPTER", title: "A", parentId: "p1", sortOrder: 0 },
        { id: "p2", type: "PART", title: "Dos", parentId: null, sortOrder: 1 },
        { id: "c2", type: "CHAPTER", title: "B", parentId: "p2", sortOrder: 4 },
        { id: "g", type: "ACKNOWLEDGMENTS", title: "Gracias", parentId: null, sortOrder: 2 },
      ]),
    },
  };
  await appendChapter(transaction as never, "estudio", "libro");
  expect(create.mock.calls[0]![0].data).toMatchObject({
    parentId: "p2",
    sortOrder: 5,
    title: "Capítulo 3",
    type: "CHAPTER",
  });
});
