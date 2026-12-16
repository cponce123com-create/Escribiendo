import { expect, it } from "vitest";
import { SYSTEM_TEMPLATES, templatePagePreset } from "@escribiendo/templates";
import { validateLayoutGeometry } from "@escribiendo/editorial-engine";
import { trimPage, trimLabels } from "./trim";

it.each(SYSTEM_TEMPLATES)("conserva el área útil al cambiar el tamaño de $name", ({ slug }) => {
  const base = templatePagePreset(slug);
  expect(trimPage(base, "template")).toEqual(base);
  for (const key of Object.keys(trimLabels)) {
    const page = trimPage(base, key);
    if (!page) throw Error(key);
    expect(page.format).toBe(key);
    expect(page.marginInnerMm).toBe(base.marginInnerMm);
    expect(validateLayoutGeometry(page).issues.filter((i) => i.severity === "error")).toEqual([]);
  }
});
it("rechaza formatos desconocidos sin aceptar propiedades heredadas", () => {
  for (const key of ["CUSTOM", "constructor", "__proto__", "999"])
    expect(trimPage(templatePagePreset("novela"), key)).toBeNull();
});

it("conserva el formato y los márgenes de encuadernación en las tres composiciones", () => {
  const base = templatePagePreset("novela-auvernia");
  for (const size of ["template", ...Object.keys(trimLabels)]) {
    const original = trimPage(base, size);
    expect(original?.marginOuterMm).toBe(20);
    for (const [suffix, outer] of [
      ["~compact", 15],
      ["~balanced", 16.5],
      ["", 20],
    ] as const) {
      const page = trimPage(base, size + suffix);
      expect(page).toEqual({ ...original, marginOuterMm: outer });
      expect(validateLayoutGeometry(page!).issues.filter((i) => i.severity === "error")).toEqual(
        [],
      );
    }
  }
  for (const key of ["template~tiny", "A5~compact~balanced", "__proto__~compact"])
    expect(trimPage(base, key)).toBeNull();
});
