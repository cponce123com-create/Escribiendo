import { expect, it } from "vitest";
import { paginate, withTypographyDefaults } from "@escribiendo/editorial-engine";
import { toPdfPages } from "../export/pdf-layout";
import { proofreadText } from "./local-proofreader";
it("ajusta cada columna por separado y dibuja la cuadrícula en el PDF", () => {
  const profile = {
    pageWidthMm: 100,
    pageHeightMm: 140,
    marginTopMm: 12,
    marginBottomMm: 12,
    marginInnerMm: 10,
    marginOuterMm: 10,
    gutterMm: 0,
    bleedMm: 0,
    headerDistanceMm: 6,
    footerDistanceMm: 6,
    mirrorMargins: false,
    showPageNumbers: false,
    chapterStartsRecto: false,
  };
  const typography = withTypographyDefaults({
    body: { fontSizePt: 10, lineHeight: 1.5, alignment: "left", firstLineIndentMm: 0 },
  });
  const cells = ["Ana", "El camino hacia el pueblo era mucho más largo de lo que recordaba."];
  const result = paginate(
    [{ id: "row", kind: "body", text: cells.join(" | "), tableCells: cells }],
    profile,
    typography,
  );
  const pdf = toPdfPages(result.pages, profile, typography, new Map()).pdfPages[0];
  expect(pdf?.rules?.length).toBeGreaterThan(5);
  const ana = pdf?.runs.find((r) => r.text === "Ana");
  expect(ana?.xMm).toBeCloseTo(11);
  expect(pdf?.runs.find((r) => r.text.startsWith("El camino"))?.xMm).toBeCloseTo(51);
  expect(pdf?.runs.some((r) => r.text.includes("recordaba"))).toBe(true);
});
it("revisa concordancia sin alterar el original ni los rangos", () => {
  const text = "Ellas estaba lejos desde hace 2 año.";
  const issues = proofreadText(text);
  expect(issues.map((i) => i.suggestion)).toEqual(["Ellas estaban", "desde hace 2 años"]);
  for (const i of issues) expect(text.slice(i.from, i.to)).toBe(i.original);
  expect(proofreadText("Ellos tenían 2 años.")).toEqual([]);
});
