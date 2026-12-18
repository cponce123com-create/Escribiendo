import { expect, it } from "vitest";
import { compose, formats, type Format } from "./narrative";
import { sectionToBlocks } from "@/lib/layout/blocks";

for (const kind of Object.keys(formats) as Format[]) {
  it("conserva el contenido en la maqueta de " + kind, () => {
    const content = compose(kind, { body: "Primera línea\r\nSegunda línea" });
    const blocks = sectionToBlocks({
      id: "s",
      title: "Historia",
      type: "CHAPTER",
      content: { type: "doc", content },
      isChapter: true,
      startOnOddPage: false,
      pageBreakBefore: false,
      includeInExport: true,
      showInToc: true,
      showTitle: true,
      showSectionType: false,
      showSectionNumber: false,
    });
    expect(blocks.map((b) => b.text)).toEqual(["Primera línea", "Segunda línea"]);
    if (kind === "chat") expect(blocks.map((b) => b.alignment)).toEqual(["left", "right"]);
    if (kind === "poem")
      expect(blocks[0]).toMatchObject({ alignment: "center", runs: [{ marks: { italic: true } }] });
  });
}
it("identifica a los interlocutores sin contar líneas vacías", () => {
  expect(
    compose("chat", { date: "Ana", greeting: "Sol", body: "Hola\n\nHola" }).map(
      (b) => b.content?.[0]?.text,
    ),
  ).toEqual(["Ana: Hola", "Sol: Hola"]);
});
it("mantiene la estrofa vacía de una carta y un poema", () => {
  for (const kind of ["letter", "poem", "song"] as const) {
    const blocks = compose(kind, { body: "Luna\n\nSol" });
    expect(blocks).toHaveLength(3);
    expect(blocks[1]?.content ?? []).toEqual([]);
  }
});
it("respeta turnos consecutivos y tres voces", () => {
  const lines = ["Ana: Hola", "Ana: ¿Estás?", "Leo: Sí", "Eva: Yo también"];
  const blocks = compose("chat", { body: lines.join("\n") });
  expect(blocks.map((b) => b.content?.[0]?.text)).toEqual(lines);
  expect(blocks.map((b) => b.attrs?.bookAlign)).toEqual(["left", "left", "right", "left"]);
});
