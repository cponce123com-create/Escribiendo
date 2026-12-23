import { describe, expect, it, vi } from "vitest";
import { bookToBlocks, type PreviewSection } from "./blocks";
import { prepareBookLayout } from "./editorial-review";
vi.mock("server-only", () => ({}));

const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const chapter = (
  id: string,
  title: string,
  content: unknown[],
  type = "CHAPTER",
): PreviewSection => ({
  id,
  title,
  type,
  content: { type: "doc", content },
  isChapter: type === "CHAPTER" || type === "PART",
  includeInExport: true,
  startOnOddPage: false,
  pageBreakBefore: true,
  showInToc: true,
  showTitle: true,
  showSectionType: false,
  showSectionNumber: false,
});
const body = Array.from({ length: 3 }, (_, i) =>
  para("Párrafo " + i + ". " + "Todas las tardes cruzaba el puente de madera. ".repeat(6)),
);
const heading = { ...para("Capítulo 2. Regreso"), type: "heading", attrs: { level: 1 } };
const art = (name: string) => ({
  type: "image",
  attrs: { src: "https://example.org/" + name + ".jpg", alt: name },
});
function pair(copy: unknown[], following: unknown[] = body) {
  return [
    chapter("a", "Capítulo 1: Partida", [para("Texto anterior."), heading, ...copy, art("tren")]),
    chapter("b", "Capítulo 2: Regreso", [...following, art("casa")]),
  ];
}
describe("revisión de la maqueta del libro", () => {
  it("omite solo la copia completa, mantiene ambas láminas y nunca modifica la entrada", () => {
    const source = pair(body);
    const saved = structuredClone(source);
    const review = prepareBookLayout(source, null);
    const blocks = bookToBlocks(review.sections);
    expect(source).toEqual(saved);
    expect(review.diagnostics[0]).toMatchObject({
      code: "CHAPTER_REPEAT",
      severity: "info",
      sectionId: "a",
    });
    expect(blocks.filter((b) => b.kind === "image").map((b) => b.image?.alt)).toEqual([
      "tren",
      "casa",
    ]);
    expect(blocks.filter((b) => b.text.startsWith("Párrafo"))).toHaveLength(3);
    expect(blocks.filter((b) => b.text.startsWith("Capítulo 2"))).toHaveLength(1);
    expect(prepareBookLayout(source, null, false).sections).toEqual(source);
  });
  it("conserva ambas versiones cuando cambia una palabra, una marca o hay una nota o una cita breve", () => {
    const short = [para("Sí."), para("Tal vez."), para("No.")];
    const special = [
      ...body,
      {
        type: "paragraph",
        content: [{ type: "footnote", attrs: { id: "n1", note: "Anotación" } }],
      },
    ];
    const marked = [
      { type: "paragraph", content: [{ ...body[0]!.content[0], marks: [{ type: "italic" }] }] },
      ...body.slice(1),
    ];
    for (const source of [
      pair([para(body[0]!.content[0]!.text.replace("tardes", "noches")), ...body.slice(1)]),
      pair(marked),
      pair(short, short),
      pair(special, special),
    ]) {
      const review = prepareBookLayout(source, null);
      expect(review.sections).toEqual(source);
      expect(review.diagnostics[0]).toMatchObject({ code: "CHAPTER_REPEAT", severity: "warning" });
    }
  });
  it("respeta capítulos excluidos y no salta una parte intermedia", () => {
    const [a, b] = pair(body);
    for (const source of [
      [a!, { ...b!, includeInExport: false }],
      [a!, chapter("p", "Parte II", [], "PART"), b!],
    ]) {
      expect(prepareBookLayout(source, null).sections).toEqual(source);
    }
  });
  it("normaliza la puntuación predominante y avisa de un cierre sin ilustración", () => {
    const source = [
      ...pair([]),
      chapter("c", "Capítulo 3. Norte", [art("mar")]),
      chapter("d", "Capítulo 4: Fin", [para("FIN")]),
    ];
    const review = prepareBookLayout(source, null);
    expect(review.sections[2]?.title).toBe("Capítulo 3: Norte");
    expect(review.diagnostics).toContainEqual(
      expect.objectContaining({ code: "CHAPTER_ART", sectionId: "d" }),
    );
    expect(bookToBlocks(review.sections).at(-1)).toMatchObject({
      alignment: "center",
      endMark: true,
    });
  });
  it("ordena la portadilla y respeta los títulos de parte personalizados", () => {
    const preliminary = ["TITLE_PAGE", "COPYRIGHT", "TITLE_PAGE"].map((type, i) =>
      chapter(String(i), type, [para("Prueba")], type),
    );
    const review = prepareBookLayout(preliminary, null);
    expect(review.sections.map((s) => s.type)).toEqual(["HALF_TITLE", "TITLE_PAGE", "COPYRIGHT"]);
    const part = chapter("p", "PARTE II: El puerto", [], "PART");
    const blocks = bookToBlocks([part]);
    expect(blocks.map((b) => b.text)).toEqual(["PARTE II", "El puerto"]);
    expect(blocks.filter((b) => b.firstOfSection)).toHaveLength(1);
    expect(bookToBlocks([part], { overrides: { p: "modern" } }).map((b) => b.text)).toEqual([
      part.title,
    ]);
  });
});
