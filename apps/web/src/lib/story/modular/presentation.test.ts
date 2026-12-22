import { expect, it } from "vitest";
import { parsePlanLabels, planProgress, planTone, planVisual, planWriting } from "./presentation";
it("calcula progreso solo con capítulos terminados, sin inventar avance", () => {
  expect(planProgress([])).toEqual({ total: 0, done: 0, percent: 0 });
  expect(
    planProgress([
      { kind: "ACT", status: "DONE" },
      { kind: "SCENE", status: "DONE" },
      { kind: "CHAPTER", status: "DONE" },
      { kind: "CHAPTER", status: "WRITING" },
    ]),
  ).toEqual({ total: 2, done: 1, percent: 50 });
});
it("normaliza etiquetas explícitas sin inferir temas de la historia", () => {
  expect(parsePlanLabels(" Duelo, Inicio\nDUeLo, Memoria ")).toEqual([
    "Duelo",
    "Inicio",
    "Memoria",
  ]);
  expect(parsePlanLabels("")).toEqual([]);
  expect(() => parsePlanLabels("x".repeat(25))).toThrow();
  expect(() => parsePlanLabels("a\u0000b")).toThrow();
  expect(() =>
    parsePlanLabels(Array.from({ length: 9 }, (_, i) => `tema${i}`).join(",")),
  ).toThrow();
});
it("tolera filas antiguas, paleta cíclica y datos visuales no válidos", () => {
  expect(planVisual(null).labels).toEqual([]);
  expect(planVisual({ imageAssetId: "ajeno-no-uuid" }).imageAssetId).toBeNull();
  expect(planTone({}, 5)).toBe("blue");
  expect(planTone({ tone: "rose" }, 0)).toBe("rose");
});
it("cruza el plan con lo escrito y encuentra los capítulos sin tarjeta", () => {
  const node = {
    kind: "CHAPTER" as const,
    summary: "Resumen",
    goal: null,
    outcome: null,
    targetWords: 1000,
  };
  const section = (
    id: string,
    type: string,
    wordCount: number,
    parentId: string | null = null,
  ) => ({
    id,
    type,
    wordCount,
    parentId,
  });
  const result = planWriting(
    [
      { ...node, id: "a", sectionId: "s1" },
      { ...node, id: "b", sectionId: null, targetWords: null },
    ],
    [
      section("s1", "CHAPTER", 400),
      section("s1a", "SUBCHAPTER", 100, "s1"),
      section("s2", "CHAPTER", 900),
      section("s3", "DEDICATION", 20),
    ],
  );

  expect(result.chapters).toEqual([
    { id: "a", written: 500, target: 1000, missing: ["objetivo", "cierre"] },
    { id: "b", written: null, target: null, missing: ["objetivo", "cierre"] },
  ]);
  expect(result).toMatchObject({ written: 500, target: 1000, unlinked: 1 });
});
