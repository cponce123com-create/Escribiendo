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
