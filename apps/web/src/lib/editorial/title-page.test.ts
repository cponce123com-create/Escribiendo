import { it, expect } from "vitest";
import {
  halfTitleNodes,
  editorialSections,
  LETTERING_ALT,
  titlePageModel,
  titlePageContent,
  LOGO_ALT,
} from "./title-page";
const text = (s: string) => ({
  type: "paragraph",
  content: [{ type: "text", text: s, marks: [{ type: "italic" }] }],
});
const illustration = {
  type: "image",
  attrs: { src: "art", alt: "Ilustración", widthPercent: 100 },
};
const logo = { type: "image", attrs: { src: "seal", alt: LOGO_ALT, widthPercent: 34 } };
it("propone el título y el seudónimo para una portada nueva", () => {
  const fields = titlePageModel([], "Viento", "Ana").fields;
  expect(fields.map((f) => f.value)).toEqual(["Viento", "Ana", ""]);
  expect(titlePageContent([], ["Viento", "Ana", ""], logo)).toHaveLength(3);
  expect(() => titlePageContent([], ["", "Ana", ""], null)).toThrow();
});
it("recupera el logotipo del PDF, preserva el rótulo y permite reemplazar solo el sello", () => {
  const nodes = [illustration, text("Ana"), logo];
  expect(titlePageModel(nodes).logo).toEqual(logo);
  expect(titlePageContent(nodes, ["Ana"], undefined)).toEqual(nodes);
  const other = { ...logo, attrs: { ...logo.attrs, src: "nuevo" } };
  expect(titlePageContent(nodes, ["Marta"], other, 24)).toEqual([
    illustration,
    text("Marta"),
    { ...other, attrs: { ...other.attrs, widthPercent: 24 } },
  ]);
  expect(titlePageContent(nodes, ["Ana"], null)).toEqual([illustration, text("Ana")]);
});
it("mantiene la ilustración y el formato enriquecido al añadir el logotipo", () => {
  const rich = { type: "heading", content: [{ type: "text", text: "Noche" }] };
  const nodes = [rich, illustration, text("Editorial")];
  expect(titlePageContent(nodes, ["Editorial"], logo)).toEqual([...nodes, logo]);
  expect(() => titlePageContent(nodes, ["otra", "extra"], null)).toThrow();
});

it("sitúa el sello al final al añadir una editorial y respeta un logotipo intercalado", () => {
  const nodes = [text("Título"), text("Ana")];
  expect(titlePageContent([...nodes, logo], ["Título", "Ana", "Brisa"], undefined)).toEqual([
    ...nodes,
    { type: "paragraph", content: [{ type: "text", text: "Brisa" }] },
    logo,
  ]);
  expect(titlePageContent(nodes, ["Otro título", "María", ""], undefined)).toEqual([
    text("Otro título"),
    text("María"),
  ]);
  const special = [illustration, logo, text("Ana")];
  expect(titlePageContent(special, ["Ana"], undefined)).toEqual(special);
});

it("reconoce la portadilla antes de retirar la página legal sin cambiar las secciones guardadas", () => {
  const rows = ["TITLE_PAGE", "COPYRIGHT", "TITLE_PAGE", "CHAPTER"].map((type) => ({ type }));
  expect(editorialSections(rows)[2]?.type).toBe("HALF_TITLE");
  expect(rows[2]?.type).toBe("TITLE_PAGE");
  expect(editorialSections(rows.slice(1))).toEqual(rows.slice(1));
});
it("conserva el autor en el documento pero solo compone título y pie, incluso con un rótulo nuevo", () => {
  const nodes = [
    text("Niebla"),
    text("Ana"),
    text("Editorial Sur - Lima 2026"),
    { type: "paragraph", content: [] },
  ];
  expect(halfTitleNodes(nodes)).toEqual([nodes[0], nodes[2]]);
  const art = { ...illustration, attrs: { ...illustration.attrs, alt: LETTERING_ALT } };
  const updated = titlePageContent(nodes, ["Niebla", "Ana", "Editorial Sur - Lima 2026", ""], art);
  expect(halfTitleNodes(updated)).toEqual([art, nodes[2]]);
  expect(
    titlePageContent(updated, ["Niebla", "Ana", "Editorial Sur - Lima 2026", ""], null),
  ).toEqual(nodes);
  expect(halfTitleNodes([nodes[1]!, illustration, nodes[2]!])).toEqual([illustration, nodes[2]]);
});
