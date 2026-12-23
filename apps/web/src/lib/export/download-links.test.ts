import { expect, it } from "vitest";
import { datedFileName, downloadProblemMessage, isRepeatableExport } from "./download-links";
import { EXPORT_ENGINE_VERSION } from "./engine-version";

it("pone en el nombre la fecha de creación en hora de Perú", () => {
  expect(datedFileName("libro.epub", new Date("2026-12-23T03:05:00Z"))).toBe(
    "libro_2026-12-22_22-05.epub",
  );
});

it("solo ofrece repetir lo que hizo el motor actual", () => {
  expect(isRepeatableExport({ layout: { engine: EXPORT_ENGINE_VERSION } })).toBe(true);
  expect(isRepeatableExport({ layout: { engine: EXPORT_ENGINE_VERSION - 1 } })).toBe(false);
  expect(isRepeatableExport({})).toBe(false);
  expect(isRepeatableExport(null)).toBe(false);
});

it("no enseña códigos desconocidos", () => {
  expect(downloadProblemMessage("ocupada")).toContain("otra exportación");
  expect(downloadProblemMessage("toString")).toBeNull();
  expect(downloadProblemMessage(["ocupada"])).toBeNull();
});
