import { expect, it } from "vitest";
import { chapterHeading, chapterFromSettings, previewWindow } from "./studio";
import { DEFAULT_TYPOGRAPHY_CONFIG } from "@escribiendo/editorial-engine";
it.each([1, 39, 40, 41, 79, 80, 250, 500, 799, 1000])(
  "recorre %i páginas sin perder ni repetir hojas",
  (count) => {
    const { last } = previewWindow(count, undefined);
    const seen: number[] = [];
    for (let n = 1; n <= last; n++) {
      const { start, end } = previewWindow(count, String(n));
      if (n > 1) expect((start + 1) % 2).toBe(0);
      expect(end - start).toBeLessThanOrEqual(40);
      for (let i = start; i < end; i++) seen.push(i);
    }
    expect(seen).toEqual(Array.from({ length: count }, (_, i) => i));
    expect(previewWindow(count, "999999").current).toBe(last);
    expect(previewWindow(count, "-5").current).toBe(1);
  },
);
it("mantiene el estilo original y recupera ediciones antiguas", () => {
  const base = DEFAULT_TYPOGRAPHY_CONFIG.heading1;
  expect(chapterHeading(base, chapterFromSettings({ chapterStyle: "unknown" }))).toBe(base);
  expect(
    chapterHeading(base, chapterFromSettings({ chapterStyle: "modern", decoration: {} })),
  ).toMatchObject({ fontFamily: "sans-serif", alignment: "left", fontSizePt: 20 });
  expect(chapterHeading(base, "compact").fontSizePt).toBe(16);
  expect(chapterHeading(base, "classic")).toMatchObject({ fontSizePt: 22, alignment: "center" });
});
