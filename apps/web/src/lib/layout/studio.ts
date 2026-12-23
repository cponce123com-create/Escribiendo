import { z } from "zod";
import type { TypographyConfig } from "@escribiendo/editorial-engine";

export const ornamentSchema = z.enum(["none", "diamond", "star", "leaves"]);
export type Ornament = z.infer<typeof ornamentSchema>;
export function ornamentFromSettings(settings: unknown): Ornament {
  return z.object({ ornament: ornamentSchema }).safeParse(settings).data?.ornament ?? "none";
}
export const sceneSchema = z.enum(["* * *", "— · —", "· · ·", "— — —", "— * —", "•   •   •"]);
export type SceneMark = z.infer<typeof sceneSchema>;
export function sceneFromSettings(settings: unknown): SceneMark {
  return z.object({ sceneMark: sceneSchema }).safeParse(settings).data?.sceneMark ?? "* * *";
}
export const chapterSchema = z.enum([
  "template",
  "classic",
  "modern",
  "compact",
  "literary",
  "minimal",
  "book16",
  "book20",
]);
export type ChapterStyle = z.infer<typeof chapterSchema>;
export const overridesSchema = z
  .record(z.string().uuid(), chapterSchema)
  .refine((v) => Object.keys(v).length <= 500);
export const controlSchema = z.enum(["standard", "editorial", "strict"]);
export const controls = {
  standard: { label: "Estándar", lines: 2 },
  editorial: { label: "Editorial", lines: 3 },
  strict: { label: "Estricto", lines: 4 },
} as const;
export const readingSchema = z.enum(["template", "dense", "relaxed"]);
export const readingLabels = {
  template: "Según la plantilla",
  dense: "Cormorant Garamond · 11,6 pt",
  relaxed: "Liberation Serif · 11 pt",
};
export function readingStyle(value?: z.infer<typeof readingSchema>) {
  if (value === "dense")
    return {
      fontSizePt: 11.6,
      lineHeight: 1.2,
      letterSpacingPt: 0.08,
      serifStrokeEm: 0.012,
      serifFace: "garamond" as const,
    };
  if (value === "relaxed")
    return {
      fontSizePt: 11,
      lineHeight: 1.5,
      letterSpacingPt: 0,
      serifStrokeEm: 0,
      serifFace: "liberation" as const,
    };
  return null;
}
export function studioOptions(settings: unknown) {
  const options = z
    .object({
      control: controlSchema.optional().catch(undefined),
      reading: readingSchema.optional().catch(undefined),
      omitRepeatedChapters: z.boolean().optional(),
      balanced: z.boolean().optional(),
      overrides: overridesSchema.optional(),
    })
    .safeParse(settings).data;
  return {
    reading: options?.reading ?? ("template" as const),
    control: options?.control ?? ("editorial" as const),
    omitRepeatedChapters: options?.omitRepeatedChapters ?? true,
    balanced: options?.balanced ?? true,
    overrides: options?.overrides ?? {},
  };
}
export const chapterLabels: Record<ChapterStyle, string> = {
  template: "Según la plantilla",
  classic: "Clásico · centrado",
  modern: "Moderno · izquierda",
  compact: "Compacto · izquierda",
  literary: "Literario · centrado",
  minimal: "Minimalista · derecha",
  book16: "Narrativa · 16 pt",
  book20: "Narrativa · 20 pt",
};
export function chapterFromSettings(settings: unknown): ChapterStyle {
  return (
    z.object({ chapterStyle: chapterSchema }).safeParse(settings).data?.chapterStyle ?? "template"
  );
}
export function chapterHeading<
  T extends Pick<
    TypographyConfig["heading1"],
    "fontFamily" | "fontSizePt" | "alignment" | "spaceAfterPt"
  >,
>(base: T, style: ChapterStyle, reading?: z.infer<typeof readingSchema>) {
  if (style === "template") return base;
  if (style === "book16" || style === "book20")
    return {
      ...base,
      fontFamily: "serif" as const,
      alignment: "center" as const,
      fontSizePt: style === "book16" ? 16 : 20,
      chapterSinkPt: style === "book16" ? 38 : 0,
      spaceAfterPt: style === "book16" ? 24 : 26,
      ...(reading === "relaxed" && style === "book20"
        ? { spaceBeforePt: 0, chapterSinkPt: 36, spaceAfterPt: 24 }
        : {}),
    };
  if (style === "literary" || style === "minimal") {
    const literary = style === "literary";
    return {
      ...base,
      chapterSinkPt: 36,
      fontFamily: literary ? ("serif" as const) : ("sans-serif" as const),
      alignment: literary ? ("center" as const) : ("right" as const),
      fontSizePt: literary ? 26 : 17,
      spaceAfterPt: literary ? 36 : 18,
    };
  }
  return {
    ...base,
    chapterSinkPt: 36,
    fontFamily: style === "modern" ? ("sans-serif" as const) : ("serif" as const),
    alignment: style === "classic" ? ("center" as const) : ("left" as const),
    fontSizePt: style === "compact" ? 16 : style === "classic" ? 22 : 20,
    spaceAfterPt: style === "compact" ? 12 : 24,
  };
}

// La primera hoja es derecha. Los bloques siguientes empiezan en página par.
const PREVIEW_SIZE = 12;
export function previewGroup(physicalPage: number) {
  return Math.floor(physicalPage / PREVIEW_SIZE) + 1;
}
export function previewWindow(count: number, requested: string | undefined) {
  const size = PREVIEW_SIZE;
  const last = Math.max(1, previewGroup(count));
  const n = Number(requested);
  const current = Number.isSafeInteger(n) && n > 0 ? Math.min(n, last) : 1;
  return {
    current,
    last,
    start: Math.max(0, (current - 1) * size - 1),
    end: Math.min(count, current * size - 1),
  };
}
