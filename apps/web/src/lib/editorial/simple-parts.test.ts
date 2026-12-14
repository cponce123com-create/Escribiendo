import { expect, it } from "vitest";
import { creditLines, readCredits, simpleParagraphs, partParagraphs } from "./simple-parts";
it("los créditos se pueden editar por campos sin cambiar el texto ni el orden", () => {
  const notice = "© Aviso del autor\nSegunda línea";
  for (const values of [
    ["Obra", "Autora", "Sello", "Lima", "2a. edición", "0000-12345", "mail@example.org", "Perú"],
    ["Obra", "Autor", "", "", "", "", "", ""],
  ]) {
    expect(readCredits(creditLines(notice, values))).toEqual({ notice, values });
  }
  expect(readCredits(["Aviso libre", "Título: Obra", "Autor: Nombre", "A", "B", "C"])).toBeNull();
});

it("mantiene la cursiva de la dedicatoria y protege el formato mixto", () => {
  const mark = { type: "text", text: "A mi familia", marks: [{ type: "italic" }] };
  const nodes = [{ type: "paragraph", content: [mark] }];
  expect(simpleParagraphs(nodes)).toBe(true);
  expect(partParagraphs(["Para mis amigos"], nodes)[0]?.content[0]?.marks).toEqual(mark.marks);
  expect(partParagraphs(["Una nota", "A mi familia"], nodes)[1]?.content[0]?.marks).toEqual(
    mark.marks,
  );
  const mixed = [{ type: "paragraph", content: [mark, { type: "text", text: " y a mis amigos" }] }];
  expect(simpleParagraphs(mixed)).toBe(false);
  expect(() => partParagraphs(["Otro texto"], mixed)).toThrow();
});
