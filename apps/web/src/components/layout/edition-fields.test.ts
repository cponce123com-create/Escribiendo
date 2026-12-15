import { it, expect } from "vitest";
import { splitEdition } from "./edition-fields";
it.each([
  "2a. edición – febrero 2026",
  "2.ª edición – febrero 2026",
  "2ª edición - febrero de 2026",
])("reconoce %s sin reescribir el original", (line) => {
  expect(splitEdition(line)).toEqual(["2.ª edición", "febrero", "2026"]);
});
it("conserva una edición especial hasta que se elija otra", () => {
  expect(splitEdition("Edición conmemorativa, Lima")).toBeNull();
  expect(splitEdition("2026")).toEqual(["", "", "2026"]);
  expect(splitEdition("febrero")).toEqual(["", "febrero", ""]);
});
