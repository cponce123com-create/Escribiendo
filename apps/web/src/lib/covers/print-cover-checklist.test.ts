import { describe, expect, it } from "vitest";
import { coverChecklist, type CoverChecklistInput } from "./print-cover-checklist";
import {
  PRINT_COVER_BASE,
  printCoverChanges,
  printCoverSettingsFrom,
  printCoverSettingsSchema,
} from "./print-cover-settings";

const complete: CoverChecklistInput = {
  settings: { ...PRINT_COVER_BASE, backText: "Una mujer vuelve a la selva." },
  hasCover: true,
  frontDpi: 320,
  trim: { widthMm: 148, heightMm: 210 },
  bookPages: 220,
  spineMm: 12.5,
  spineHasText: true,
  isbn: "978-84-376-0494-7",
  hasLogo: false,
  hasPhoto: false,
  problems: [],
};
const pending = (input: CoverChecklistInput) =>
  coverChecklist(input)
    .filter((item) => item.state === "missing" || item.state === "warning")
    .map((item) => item.id);
const withSettings = (settings: Partial<typeof PRINT_COVER_BASE>): CoverChecklistInput => ({
  ...complete,
  settings: { ...complete.settings, ...settings },
});

describe("lista de datos de la cubierta", () => {
  it("con lo imprescindible no queda nada pendiente", () => {
    expect(pending(complete)).toEqual([]);
  });

  it("señala cada dato que falta o no sirve", () => {
    expect(pending({ ...complete, hasCover: false })).toEqual(["cover"]);
    expect(pending({ ...complete, frontDpi: 180 })).toEqual(["cover"]);
    expect(pending({ ...complete, bookPages: null })).toEqual(["pages"]);
    expect(pending({ ...complete, bookPages: 12 })).toEqual(["pages"]);
    expect(pending({ ...complete, isbn: "978-84-376-0494-8" })).toEqual(["isbn"]);
    expect(pending({ ...complete, isbn: "" })).toEqual(["isbn"]);
    expect(pending(withSettings({ backText: " " }))).toEqual(["back"]);
  });

  it("avisa si las páginas escritas a mano ya no son las del libro", () => {
    expect(pending(withSettings({ pages: 200 }))).toEqual(["pages"]);
    expect(pending(withSettings({ pages: 220 }))).toEqual([]);
  });

  it("recuerda lo que Amazon rechaza solo con papel de Amazon", () => {
    const kdp = withSettings({ paper: "KDP_CREAM", marks: true, flapMm: 80 });
    expect(pending({ ...kdp, bookPages: 60 })).toEqual(["spine", "marks", "flaps"]);
    expect(pending({ ...withSettings({ marks: true, flapMm: 80 }), bookPages: 60 })).toEqual([]);
  });

  it("dice dónde se pide el ISBN", () => {
    const item = coverChecklist({ ...complete, isbn: "" }).find((entry) => entry.id === "isbn");
    expect(item?.external?.href).toContain("bnp.gob.pe");
  });
});

describe("datos guardados de la cubierta", () => {
  const defaults = { ...PRINT_COVER_BASE, spineTitle: "El regreso", backText: "Sinopsis" };

  it("guarda solo lo que se aparta de los datos del libro", () => {
    const edited = { ...defaults, headline: "Nadie vuelve igual" };
    const stored = printCoverChanges(edited, defaults);
    expect(stored).toEqual({ headline: "Nadie vuelve igual" });
    // Si el título del libro cambia después, la cubierta lo sigue.
    expect(printCoverSettingsFrom(stored, { ...defaults, spineTitle: "El retorno" })).toMatchObject(
      { headline: "Nadie vuelve igual", spineTitle: "El retorno" },
    );
  });

  it("un campo vaciado a propósito no recupera el del libro", () => {
    const stored = printCoverChanges({ ...defaults, backText: "" }, defaults);
    expect(printCoverSettingsFrom(stored, defaults).backText).toBe("");
  });

  it("un campo dañado no arrastra a los demás", () => {
    expect(
      printCoverSettingsFrom({ background: "rojo", flapMm: 7, price: "S/ 45" }, defaults),
    ).toEqual({ ...defaults, price: "S/ 45" });
    expect(printCoverSettingsFrom(null, defaults)).toEqual(defaults);
  });

  it("rechaza medidas imposibles", () => {
    for (const wrong of [{ flapMm: 20 }, { pages: 10 }, { spineMm: 0 }, { bleedMm: 4 }])
      expect(printCoverSettingsSchema.safeParse({ ...defaults, ...wrong }).success).toBe(false);
  });
});
