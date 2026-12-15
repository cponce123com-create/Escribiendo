import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { parseTiptapDocument } from "@escribiendo/book-schema";
import { characterContentHash, matchesCharacterContent } from "./character-content";

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const doc = { type: "doc", content: [paragraph("Andrés Salazar."), paragraph("Raúl Peña.")] };
const db = {
  content: doc.content.map((p) => ({
    content: p.content.map((t) => ({ text: t.text, type: t.type })),
    type: p.type,
  })),
  type: "doc",
};
it("la huella es independiente del orden de las claves JSONB a cualquier profundidad", () => {
  expect(characterContentHash(doc)).toBe(characterContentHash(db));
  expect(characterContentHash({ marks: [{ attrs: { z: 0, a: 2 } }] })).toBe(
    characterContentHash({ marks: [{ attrs: { a: 2, z: 0 } }] }),
  );
});
it("no confunde un cambio de orden de los párrafos o de la ortografía con el reordenamiento JSONB", () => {
  const hash = characterContentHash(doc);
  expect(matchesCharacterContent({ ...doc, content: [...doc.content].reverse() }, hash)).toBe(
    false,
  );
  expect(
    matchesCharacterContent(
      { ...doc, content: [paragraph("Andres Salazar."), doc.content[1]] },
      hash,
    ),
  ).toBe(false);
});
it("permite leer las sugerencias y tareas históricas sin aceptar un texto distinto", () => {
  for (const value of [db, parseTiptapDocument(doc)]) {
    const legacy = createHash("sha256").update(JSON.stringify(value)).digest("hex");
    expect(matchesCharacterContent(db, legacy)).toBe(true);
    expect(matchesCharacterContent({ type: "doc", content: [paragraph("Otro.")] }, legacy)).toBe(
      false,
    );
  }
});
