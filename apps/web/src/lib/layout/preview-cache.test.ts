import { expect, it, vi } from "vitest";
import { PreviewCache, previewCache } from "./preview-cache";
it("reutiliza solo párrafos sin cambios del mismo ámbito y respeta el límite", () => {
  const c = new PreviewCache<number>(100, 2);
  let calls = 0;
  const compute = () => ++calls;
  expect(c.get("libro1", ["texto", 12], compute)).toBe(1);
  expect(c.get("libro1", ["texto", 12], compute)).toBe(1);
  expect(c.get("libro1", ["texto", 13], compute)).toBe(2);
  expect(c.get("libro2", ["texto", 12], compute)).toBe(3);
  expect(c.get("libro1", ["texto", 12], compute)).toBe(4);
});
it("caduca aunque no haya otras ediciones", () => {
  vi.useFakeTimers();
  try {
    const c = new PreviewCache<number>(100, 2);
    c.get("a", [], () => 1);
    vi.advanceTimersByTime(120001);
    expect(c.get("a", [], () => 2)).toBe(2);
  } finally {
    vi.useRealTimers();
  }
});

it("conserva el párrafo revisitado al insertar una corrección", () => {
  const cache = new PreviewCache<number>(100, 2);
  const read = (key: string, value: number) => cache.get("ejemplar", key, () => value);
  read("inicio", 1);
  read("fin", 2);
  expect(read("inicio", 3)).toBe(1);
  read("nuevo", 4);
  expect(read("inicio", 5)).toBe(1);
  expect(read("fin", 6)).toBe(6);
});
it("reutiliza secciones independientes y conserva la numeración de notas entre pasadas", () => {
  const refs = { pageMap: new Map<string, number>(), titles: new Map<string, string>() };
  const scoped = previewCache("prueba").sectionsFor(refs);
  const compute = vi.fn(() => ({ blocks: [], next: 4 }));
  scoped(["A", 1], compute);
  scoped(["B", 4], compute);
  expect(scoped(["A", 1], compute).next).toBe(4);
  scoped(["B editada", 4], compute);
  previewCache("otro").sectionsFor(refs)(["A", 1], compute);
  expect(compute).toHaveBeenCalledTimes(4);
  scoped([{ type: "crossReference" }], compute);
  refs.pageMap.set("a", 7);
  const revised = previewCache("prueba").sectionsFor(refs);
  revised(["A", 1], compute);
  revised([{ type: "crossReference" }], compute);
  expect(compute).toHaveBeenCalledTimes(6);
});
