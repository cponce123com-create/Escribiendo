import type { LayoutProfileSummary } from "./profiles";
import { PAGE_FORMAT_PRESETS } from "@escribiendo/editorial-engine";
import type { TemplatePagePreset } from "@escribiendo/templates";

export const trimLabels = {
  INCH_6X9: "Trade · 6 × 9″",
  INCH_5_5X8_5: "Digest · 5,5 × 8,5″",
  INCH_5X8: "Estándar · 5 × 8″",
  POCKET: "Bolsillo · 4,25 × 6,87″",
  A5: "A5 · 148 × 210 mm",
  B5: "B5 · 176 × 250 mm",
  A4: "A4 · 210 × 297 mm",
};

export const compositions = [
  { id: "compact", label: "Compacta", outer: 15 },
  { id: "balanced", label: "Equilibrada", outer: 16.5 },
  { id: "wide", label: "Amplia", outer: 20 },
] as const;

// Amplia conserva las claves de las ediciones y favoritos anteriores.
export function trimKey(base: string, mode: string) {
  return mode === "wide" ? base : base + "~" + mode;
}
export function splitTrim(key: string) {
  const [base = "", mode = "wide"] = key.split("~");
  return { base, mode };
}
export const trimChoices = Object.fromEntries(
  Object.entries({ template: "Según el estilo", ...trimLabels }).flatMap(([base, label]) =>
    compositions.map(({ id, label: name }) => [
      trimKey(base, id),
      id === "wide" ? label : label + " · " + name,
    ]),
  ),
);
export function trimPage(page: TemplatePagePreset, key: string): TemplatePagePreset | null {
  if (!Object.hasOwn(trimChoices, key)) return null;
  const { base, mode } = splitTrim(key);
  if (mode !== "wide") {
    const preset = compositions.find((c) => c.id === mode);
    const original = trimPage(page, base);
    return preset && original ? { ...original, marginOuterMm: preset.outer } : null;
  }
  if (key === "template") return page;
  if (!Object.hasOwn(trimLabels, key)) return null;
  const preset = PAGE_FORMAT_PRESETS[key as keyof typeof trimLabels];
  return { ...page, format: preset.id, pageWidthMm: preset.widthMm, pageHeightMm: preset.heightMm };
}

// Un perfil puede editarse en Ajustes avanzados. Solo recuperar el nombre
// comercial si todavía representa exactamente la geometría guardada.
export function appliedTrim(
  settings: unknown,
  base?: TemplatePagePreset,
  profile?: LayoutProfileSummary | null,
) {
  if (
    !base ||
    !profile ||
    !settings ||
    typeof settings !== "object" ||
    !("trim" in settings) ||
    typeof settings.trim !== "string"
  )
    return undefined;
  const page = trimPage(base, settings.trim);
  if (!page) return undefined;
  const keys = [
    "format",
    "pageWidthMm",
    "pageHeightMm",
    "marginInnerMm",
    "marginOuterMm",
    "marginTopMm",
    "marginBottomMm",
    "gutterMm",
    "bleedMm",
    "headerDistanceMm",
    "footerDistanceMm",
    "mirrorMargins",
    "showPageNumbers",
    "chapterStartsRecto",
  ] as const;
  return keys.every((key) => profile[key] === page[key]) ? settings.trim : undefined;
}
