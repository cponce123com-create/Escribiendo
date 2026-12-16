import { expect, it } from "vitest";
import {
  controls,
  studioOptions,
  chapterHeading,
  chapterFromSettings,
  previewGroup,
  previewWindow,
} from "./studio";
import { DEFAULT_TYPOGRAPHY_CONFIG } from "@escribiendo/editorial-engine";
it.each([1, 11, 12, 13, 23, 24, 523, 39, 40, 41, 79, 80, 250, 500, 799, 1000])(
  "recorre %i páginas sin perder ni repetir hojas",
  (count) => {
    const { last } = previewWindow(count, undefined);
    const seen: number[] = [];
    for (let n = 1; n <= last; n++) {
      const { start, end } = previewWindow(count, String(n));
      if (n > 1) expect((start + 1) % 2).toBe(0);
      expect(end - start).toBeLessThanOrEqual(12);
      for (let i = start; i < end; i++) {
        expect(previewGroup(i + 1)).toBe(n);
        seen.push(i);
      }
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

it("elige Editorial por defecto y conserva el control elegido", () => {
  for (const settings of [null, {}, { control: "incorrecto" }])
    expect(studioOptions(settings).control).toBe("editorial");
  expect(studioOptions({}).balanced).toBe(true);
  for (const [control, n] of [
    ["standard", 2],
    ["editorial", 3],
    ["strict", 4],
  ] as const) {
    expect(controls[studioOptions({ control }).control].lines).toBe(n);
  }
});
