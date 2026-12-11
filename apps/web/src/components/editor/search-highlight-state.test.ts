import { expect, it } from "vitest";
import { currentSearchHighlight, rememberSearchHighlight } from "./search-highlight-state";

it("conserva la búsqueda al remontar y no la comparte con otras secciones", () => {
  rememberSearchHighlight("/books/a/sections/one", "tormenta");
  expect(currentSearchHighlight("/books/a/sections/one")).toBe("tormenta");
  expect(currentSearchHighlight("/books/a/sections/two")).toBe("");
  rememberSearchHighlight("/books/a/sections/one", "");
  expect(currentSearchHighlight("/books/a/sections/one")).toBe("");
});
