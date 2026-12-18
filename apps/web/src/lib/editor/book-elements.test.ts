import { it, expect } from "vitest";
import { proofreadText } from "./local-proofreader";
import { sectionToBlocks } from "../layout/blocks";
import { newTable } from "../../components/editor/book-elements";
it("mantiene el texto y los rangos del diálogo y la concordancia", () => {
  const text = "- Hola...\nHubieron dos visitas.\nVienes?";
  const issues = proofreadText(text);
  expect(issues.map((i) => i.suggestion)).toEqual(["—", "…", "Hubo", "¿V"]);
  for (const issue of issues) expect(text.slice(issue.from, issue.to)).toBe(issue.original);
});
it("respeta una pregunta bien abierta y cantidades negativas", () => {
  expect(proofreadText("—¿Vienes?\n-42\nHabían llegado temprano.")).toEqual([]);
});
it("usa filas editables con cabecera", () => {
  const table = newTable(3, 2);
  expect(table.content).toHaveLength(3);
  expect(table.content[0]?.content.map((c) => c.type)).toEqual(["tableHeader", "tableHeader"]);
});
it("mantiene los saltos y el contenido de la tabla en la composición", () => {
  const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const blocks = sectionToBlocks({
    id: "a",
    title: "Uno",
    type: "CHAPTER",
    isChapter: true,
    startOnOddPage: false,
    pageBreakBefore: false,
    includeInExport: true,
    showInToc: true,
    showTitle: true,
    showSectionType: false,
    showSectionNumber: false,
    content: {
      type: "doc",
      content: [
        paragraph("Inicio"),
        { ...paragraph("Cambio"), attrs: { breakBefore: true } },
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: ["Ana", "Lima"].map((s) => ({ type: "tableCell", content: [paragraph(s)] })),
            },
          ],
        },
      ],
    },
  });
  expect(blocks[1]?.breaksBefore).toBe(true);
  expect(blocks[2]?.text).toMatch(/Ana\s+\|\s+Lima/);
});
