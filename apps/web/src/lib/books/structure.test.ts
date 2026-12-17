import { describe, it, expect } from "vitest";
import { neighborAfterDelete, releasePart, moveChapters } from "./structure";
import { editorialOrder } from "./reading-order";
function row(id: string, type: string, sortOrder: number, parentId: string | null = null) {
  return { id, type, title: id, sortOrder, parentId };
}
const rows = [
  row("pre", "COPYRIGHT", 0),
  row("a", "PART", 2),
  row("x", "CHAPTER", 9, "a"),
  row("y", "CHAPTER", 12, "a"),
  row("b", "PART", 8),
  row("z", "CHAPTER", 0, "b"),
  row("last", "EPILOGUE", 12),
];
function apply(changes: ReturnType<typeof moveChapters>, removed?: string) {
  return editorialOrder(
    rows
      .filter((r) => r.id !== removed)
      .map((r) => ({ ...r, ...changes.find((c) => c.id === r.id) })),
  );
}
describe("Organizar manuscrito", () => {
  it("solo retira la parte y no cambia el orden editorial", () => {
    const result = apply(releasePart(rows, "a"), "a");
    expect(result.map((n) => n.id)).toEqual(["pre", "x", "y", "b", "z", "last"]);
    expect(result.filter((r) => r.type === "CHAPTER").map((r) => r.parentId)).toEqual([
      null,
      null,
      "b",
    ]);
  });
  it("conserva el orden de lectura al seleccionar en orden inverso", () => {
    expect(apply(moveChapters(rows, ["y", "x"], "b", 1)).map((n) => n.id)).toEqual([
      "pre",
      "a",
      "b",
      "z",
      "x",
      "y",
      "last",
    ]);
  });
  it("rechaza duplicados, destinos ajenos y anidamiento entre capítulos", () => {
    expect(() => moveChapters(rows, ["x", "x"], "b", 0)).toThrow();
    expect(() => moveChapters(rows, ["x"], "unknown", 0)).toThrow();
    expect(() => moveChapters(rows, ["x"], "z", 0)).toThrow();
    expect(() => releasePart(rows, "x")).toThrow();
  });
});
describe("Navegación tras eliminar", () => {
  it("abre el primer capítulo liberado", () =>
    expect(neighborAfterDelete(rows, "a", ["a"])).toBe("x"));
  it("prefiere el siguiente capítulo a igual distancia y retrocede al final", () => {
    const items = [row("p", "CHAPTER", 0), row("empty", "PART", 1), row("n", "CHAPTER", 2)];
    expect(neighborAfterDelete(items, "empty", ["empty"])).toBe("n");
    expect(neighborAfterDelete(items.slice(0, 2), "empty", ["empty"])).toBe("p");
  });
  it("omite el conjunto eliminado y usa una sección superviviente", () => {
    expect(neighborAfterDelete(rows.slice(0, 4), "a", ["a", "x", "y"])).toBe("pre");
    expect(neighborAfterDelete([row("a", "PART", 0)], "a", ["a"])).toBeUndefined();
  });
});
