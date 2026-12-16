import { expect, it } from "vitest";
import { spanishBreaks } from "./balance";
import { breakIntoLines } from "./measure";

it("conserva la u muda junto a la consonante y la vocal", () => {
  expect(spanishBreaks("conquista")).toContain(3);
  expect(spanishBreaks("conquista")).not.toContain(4);
  expect(spanishBreaks("—manguera")).toContain(4);
  expect(spanishBreaks("—manguera")).not.toContain(5);
});

it("evita dejar solo el fragmento final de la última palabra", () => {
  for (const lineWidthMm of [32, 36, 40, 44, 48, 52, 56]) {
    const lines = breakIntoLines("El viento se llevó los secretos de la montaña", {
      fontFamily: "serif",
      fontSizePt: 11,
      lineWidthMm,
      balanced: true,
      hyphenation: true,
    });
    expect(lines.at(-1)?.text.endsWith("montaña")).toBe(true);
  }
});
