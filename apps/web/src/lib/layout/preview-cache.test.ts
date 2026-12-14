import { expect, it, vi } from "vitest";
import { PreviewCache } from "./preview-cache";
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
