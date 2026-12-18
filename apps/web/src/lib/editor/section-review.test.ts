import { expect, it } from "vitest";
import { analyzeManuscript } from "@/lib/story/engine";
import { sectionReview } from "./section-review";
it("ordena referencias, detecta párrafos completos y acota el resumen", () => {
  const text =
    "Esa noche volvió a buscar la carta.\n\nEsa noche  volvió a buscar la carta.\n" +
    "En 1985.\n".repeat(5000);
  const review = sectionReview(text, analyzeManuscript([]));
  expect(review.dates).toHaveLength(16);
  expect(review.dates[2]).toBe("En 1985.");
  expect(review.repeats).toEqual(["2 × esa noche volvió a buscar la carta."]);
});
