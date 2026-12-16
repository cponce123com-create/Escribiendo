import { expect, it } from "vitest";
import { expectOwnVersion, forgetOwnVersion, isOwnVersion } from "./own-versions";

it("distingue los guardados propios de los que llegan de fuera", () => {
  expectOwnVersion("a", 4);
  expect(isOwnVersion("a", 4)).toBe(true);
  expect(isOwnVersion("a", 5)).toBe(false);
  expect(isOwnVersion("b", 4)).toBe(false);
  forgetOwnVersion("a", 4);
  expect(isOwnVersion("a", 4)).toBe(false);
});
