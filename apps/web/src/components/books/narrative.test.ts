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
