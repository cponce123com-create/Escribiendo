import { expect, it } from "vitest";
import { sectionToBlocks } from "./blocks";
function paragraph(attrs: Record<string, unknown>) {
  return sectionToBlocks({
    id: "s1",
    title: "Capítulo",
    type: "CHAPTER",
    content: {
      type: "doc",
      content: [{ type: "paragraph", attrs, content: [{ type: "text", text: "Un párrafo." }] }],
    },
    isChapter: true,
    startOnOddPage: false,
    pageBreakBefore: false,
    includeInExport: true,
    showInToc: true,
    showTitle: true,
    showSectionType: false,
    showSectionNumber: false,
  })[0];
}
it("aplica alineación y sangría explícita sin perder el cero", () => {
  for (const bookIndent of [0, 4, 8])
    expect(paragraph({ bookAlign: "right", bookIndent })).toMatchObject({
      alignment: "right",
      styleOverride: { firstLineIndentMm: bookIndent },
    });
});
it("conserva la plantilla ante atributos desconocidos", () =>
  expect(paragraph({ bookAlign: "invalid", bookIndent: 200 })).toEqual(paragraph({})));
