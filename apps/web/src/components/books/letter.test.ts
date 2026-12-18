import { expect, it } from "vitest";
import { sectionToBlocks } from "@/lib/layout/blocks";
import { letterBlocks } from "./letter";
it("compone cartas y respeta el separador de cada escena", () => {
  const letter = letterBlocks({
    date: "Lima",
    greeting: "",
    body: "Uno\r\nDos",
    closing: "",
    signature: "S.",
  });
  const blocks = sectionToBlocks({
    id: "s",
    title: "Historia",
    type: "CHAPTER",
    content: {
      type: "doc",
      content: [
        ...letter,
        ...["— · —", "desconocido"].map((sceneMark) => ({
          type: "horizontalRule",
          attrs: { sceneMark },
        })),
      ],
    },
    isChapter: true,
    startOnOddPage: false,
    pageBreakBefore: false,
    includeInExport: true,
    showInToc: true,
    showTitle: true,
    showSectionType: false,
    showSectionNumber: false,
  });
  expect(blocks.slice(0, 4).map((b) => b.alignment)).toEqual(["right", "left", "left", "right"]);
  expect(blocks[1]).toMatchObject({
    text: "Uno",
    runs: [{ marks: { italic: true } }],
    styleOverride: { firstLineIndentMm: 0 },
  });
  expect(blocks[4]).toMatchObject({ kind: "rule", sceneMark: "— · —" });
  expect(blocks[5]?.sceneMark).toBeUndefined();
});
