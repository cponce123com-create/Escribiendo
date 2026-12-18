import { it, expect } from "vitest";
import { Schema } from "@tiptap/pm/model";
import { changes, locate, chunks } from "./review-blocks";
const schema = new Schema({
  nodes: { doc: { content: "paragraph+" }, paragraph: { content: "text*" }, text: {} },
  marks: { bold: {} },
});
function make(...lines: string[]) {
  return schema.node(
    "doc",
    null,
    lines.map((s) => schema.node("paragraph", null, s ? [schema.text(s)] : [])),
  );
}
it("distingue texto repetido y conserva posiciones Unicode", () => {
  expect(locate(make("¡Sí! 🎯 Ana"), "Ana")).toEqual({ from: 9, to: 12 });
  expect(locate(make("Sol", "Sol"), "Sol")).toBeNull();
});
it("permite recuperar un bloque sin alterar otro", () => {
  const old = make("Uno", "Dos", "Tres"),
    now = make("A", "Dos", "B");
  const edits = changes(old, now);
  expect(edits).toHaveLength(2);
  const c = edits[0]!;
  expect(
    now.replace(c.start, c.end, old.slice(c.oldStart, c.oldEnd)).eq(make("Uno", "Dos", "B")),
  ).toBe(true);
});
it("conserva marcas, inserciones y eliminaciones", () => {
  const bold = schema.node("doc", null, [
    schema.node("paragraph", null, [schema.text("Fin", [schema.mark("bold")])]),
  ]);
  expect(changes(make("Fin"), bold)).toHaveLength(1);
  for (const [old, now] of [
    [make("A", "B"), make("B")],
    [make("B"), make("B", "C")],
    [make(""), make("Fin")],
  ] as const) {
    const c = changes(old, now)[0]!;
    expect(now.replace(c.start, c.end, old.slice(c.oldStart, c.oldEnd)).eq(old)).toBe(true);
  }
});
it("limita la matriz y segmenta lecturas extensas", () => {
  const a = make(...Array(5000).fill("primera")),
    b = make(...Array(5000).fill("segunda"));
  expect(changes(a, b)).toHaveLength(1);
  expect(changes(a, a)).toHaveLength(0);
  expect(chunks("Hola. ¿Qué tal?\n" + "A".repeat(800))).toHaveLength(6);
});
