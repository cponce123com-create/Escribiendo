import { expect, it } from "vitest";
import { designSchema, mergeDesign, type Design } from "./edition-merge";
const one = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa",
  two = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
const base: Design = {
  style: one,
  size: "A5",
  scene: "* * *",
  ornament: "none",
  chapter: "template",
  balanced: false,
  overrides: {},
};
it("conserva el tamaño de otra sesión al cambiar solo el adorno", () => {
  const remote = { ...base, size: "POCKET", style: two };
  expect(mergeDesign(base, { ...base, ornament: "leaves" }, remote)).toEqual({
    design: { ...remote, ornament: "leaves" },
    conflicts: [],
  });
});
it("muestra ambos tamaños sin perder los demás cambios al resolver", () => {
  const mine = { ...base, size: "B5", balanced: true },
    current = { ...base, size: "POCKET", chapter: "modern" as const };
  const local = mergeDesign(base, mine, current);
  expect(local.conflicts).toEqual([{ field: "size", mine: "B5", current: "POCKET" }]);
  expect(local.design).toEqual({ ...mine, chapter: "modern" });
  expect(mergeDesign(base, mine, current, "current").design).toEqual({
    ...current,
    balanced: true,
  });
  expect(mergeDesign(base, mine, mine).conflicts).toEqual([]);
});
it("compara cada capítulo y respeta la eliminación explícita de un estilo", () => {
  const previous: Design = { ...base, overrides: { [one]: "classic" } };
  const current: Design = { ...previous, overrides: { [one]: "modern", [two]: "compact" } };
  const { design, conflicts } = mergeDesign(previous, base, current);
  expect(conflicts).toEqual([{ field: "overrides", id: one, mine: undefined, current: "modern" }]);
  expect(design.overrides).toEqual({ [two]: "compact" });
});
it("rechaza datos de referencia incompletos, tamaños inventados y adornos inválidos", () => {
  for (const patch of [
    { size: "toString" },
    { size: "A3" },
    { scene: null },
    { style: "" },
    { ornament: "dibujo" },
  ])
    expect(designSchema.safeParse({ ...base, ...patch }).success).toBe(false);
});
