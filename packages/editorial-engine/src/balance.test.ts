import { expect, it } from "vitest";
import { alignedSpaces, spanishBreaks } from "./balance";
import { breakIntoLines, measureTextMm } from "./measure";
import { breakRunsIntoLines } from "./rich-text";

const options = {
  fontFamily: "serif" as const,
  fontSizePt: 11,
  lineWidthMm: 47,
  hyphenation: true,
  balanced: true,
};
it("respeta diptongos, dígrafos y palabras no divisibles", () => {
  expect(spanishBreaks("montaña")).toContain(3);
  expect(spanishBreaks("carretera")).not.toContain(3);
  expect(spanishBreaks("cuchara")).not.toContain(3);
  for (const word of ["UNE-123", "Arequipa", "ejemplo.org", "sueño", "ABCDEF"])
    expect(spanishBreaks(word)).toEqual([]);
});
it("compone sin perder letras ni encadenar tres guiones y conserva la sangría capitular", () => {
  const text =
    "El caminante cruzaba la carretera entre los eucaliptos cuando apareció la montaña. ".repeat(
      12,
    );
  const lines = breakIntoLines(text, { ...options, lineIndentsMm: [7, 6, 4] });
  expect(
    lines
      .map((l) => l.text)
      .join("")
      .replace(/[ -]/gu, ""),
  ).toBe(text.replace(/ /gu, ""));
  expect(lines.some((l) => l.hyphenated)).toBe(true);
  lines.forEach((l, i) => {
    expect(measureTextMm(l.text, options)).toBeLessThanOrEqual(47 - ([7, 6, 4][i] ?? 0) + 0.001);
    expect(l.hyphenated && lines[i - 1]?.hyphenated && lines[i - 2]?.hyphenated).not.toBe(true);
  });
});
it("mantiene las marcas de la palabra partida y no altera los tramos originales", () => {
  const runs = [{ text: "caminantes ".repeat(20), marks: { italic: true } }];
  const lines = breakRunsIntoLines(runs, options);
  expect(
    lines
      .flatMap((l) => l.segments)
      .filter((s) => s.text.trim())
      .every((s) => s.marks?.italic),
  ).toBe(true);
  expect(
    lines
      .map((l) => l.text)
      .join("")
      .replace(/[ -]/gu, ""),
  ).toBe("caminantes".repeat(20));
  expect(runs[0]?.text).toBe("caminantes ".repeat(20));
});
it("no pierde el final de una palabra con múltiples separadores", () => {
  const text = "lima-ica-puno-cusco-tacna-piura";
  const opts = { ...options, lineWidthMm: 13, balanced: false };
  for (const lines of [
    breakIntoLines(text, opts),
    breakRunsIntoLines([{ text, marks: { bold: true } }], opts),
  ]) {
    expect(lines.map((l) => l.text).join("")).toBe(text);
  }
});

it("penaliza huecos que se alinean a lo largo de tres renglones con sangría", () => {
  const first = alignedSpaces([10, 20], 40, 2, undefined);
  const second = alignedSpaces([15, 25], 45, 2, first.spaces);
  expect(second.rivers).toBe(0);
  expect(alignedSpaces([15, 25], 45, 2, second.spaces).rivers).toBe(2);
  expect(alignedSpaces([18, 28], 45, 2, second.spaces).rivers).toBe(0);
});

it("cuenta los signos de apertura al dividir diálogos y citas", () => {
  expect(spanishBreaks("—¿montaña?»")).toEqual([5]);
  expect(spanishBreaks("«carretera».")).toEqual(spanishBreaks("carretera").map((n) => n + 1));
  expect(spanishBreaks("—¿Arequipa?")).toEqual([]);
});
it("evita dos guiones consecutivos en modo estricto sin perder texto", () => {
  const text = "El caminante cruzaba la carretera entre los eucaliptos cuando apareció la montaña. "
    .repeat(10)
    .trim();
  const lines = breakIntoLines(text, { ...options, control: "strict" });
  expect(lines.some((l) => l.hyphenated)).toBe(true);
  expect(lines.some((l, i) => l.hyphenated && lines[i - 1]?.hyphenated)).toBe(false);
  expect(
    lines
      .map((l) => l.text)
      .join("")
      .replace(/[ -]/gu, ""),
  ).toBe(text.replace(/ /gu, ""));
});

it("solo permite compensar con blancos cuando el dibujante lo admite", () => {
  const text = "Uno dos tres cuatro";
  const lineWidthMm = measureTextMm(text, options) - measureTextMm(" ", options) * 0.45;
  for (const allowShrink of [false, true]) {
    const settings = { ...options, hyphenation: false, lineWidthMm, allowShrink };
    for (const lines of [
      breakIntoLines(text, settings),
      breakRunsIntoLines([{ text }], settings),
    ]) {
      expect(lines.length).toBe(allowShrink ? 1 : 2);
      expect(lines.map((l) => l.text).join(" ")).toBe(text);
    }
  }
});
