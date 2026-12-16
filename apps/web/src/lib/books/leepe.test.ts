import { describe, expect, it } from "vitest";
import { parseTiptapDocument } from "@escribiendo/book-schema";
import { MAX_PASSAGE, passageDocument } from "./leepe";

describe("Pasajes de Lee.pe", () => {
  it("conserva párrafos y trata las etiquetas como texto", () => {
    const doc = passageDocument("Perú\r\n\r\n<b>cita</b>");
    expect(doc.content).toHaveLength(3);
    expect(doc.content[2]).toEqual({
      type: "paragraph",
      content: [{ type: "text", text: "<b>cita</b>" }],
    });
    expect(() => parseTiptapDocument(doc)).not.toThrow();
  });

  it("rechaza entradas vacías, dañadas y demasiado largas", () => {
    for (const text of ["  ", "a\0b", "a".repeat(MAX_PASSAGE + 1), "a\n".repeat(1001)]) {
      expect(() => passageDocument(text)).toThrow();
    }
  });
});
