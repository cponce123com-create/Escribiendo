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

export function trimPage(page: TemplatePagePreset, key: string): TemplatePagePreset | null {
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
