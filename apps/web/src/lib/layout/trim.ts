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
