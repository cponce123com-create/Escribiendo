import { z } from "zod";
import type { EditionSummary } from "./profiles";
import { appliedTrim, trimChoices } from "./trim";
import {
  chapterFromSettings,
  controlSchema,
  controls,
  readingSchema,
  readingLabels,
  chapterSchema,
  chapterLabels,
  ornamentFromSettings,
  ornamentSchema,
  overridesSchema,
  sceneFromSettings,
  sceneSchema,
  studioOptions,
} from "./studio";

export const designSchema = z.object({
  style: z.string().uuid(),
  size: z.union([z.literal("template"), z.enum(Object.keys(trimChoices)), z.string().uuid()]),
  chapter: chapterSchema,
  scene: sceneSchema,
  ornament: ornamentSchema,
  control: controlSchema.optional(),
  reading: readingSchema.optional(),
  omitRepeatedChapters: z.boolean().optional(),
  balanced: z.boolean(),
  overrides: overridesSchema,
});
export type Design = z.infer<typeof designSchema>;

export function editionDesign(edition: EditionSummary | null, defaultStyle: string): Design {
  const settings = edition?.settings;
  return {
    ...studioOptions(settings),
    style: edition?.template?.id ?? defaultStyle,
    size:
      appliedTrim(settings, edition?.template?.page, edition?.profile) ??
      edition?.profile?.id ??
      "template",
    chapter: chapterFromSettings(settings),
    scene: sceneFromSettings(settings),
    ornament: ornamentFromSettings(settings),
  };
}

export type DesignField = keyof Design;
export const designLabels = {
  size: "Tamaño de página",
  style: "Estilo editorial",
  scene: "Separador de escenas",
  chapter: "Títulos de capítulo",
  ornament: "Adorno de capítulo",
  control: "Control tipográfico",
  reading: "Cuerpo del texto",
  omitRepeatedChapters: "Omitir capítulos duplicados",
  balanced: "Justificación",
  overrides: "Estilo del capítulo",
};
export function describeValue(
  field: DesignField,
  value: string | boolean | undefined,
  names: Map<string, string>,
) {
  if (value === undefined) return "Heredado";
  if (field === "control" && typeof value === "string" && Object.hasOwn(controls, value))
    return controls[value as keyof typeof controls].label;
  if (field === "reading" && typeof value === "string" && Object.hasOwn(readingLabels, value))
    return readingLabels[value as keyof typeof readingLabels];
  if (typeof value === "boolean") return value ? "Sí" : "No";
  if (value === "template" && field === "size") return "De la plantilla";
  if (field === "size" && Object.hasOwn(trimChoices, value))
    return trimChoices[value as keyof typeof trimChoices];
  if (chapterSchema.safeParse(value).success)
    return chapterLabels[value as keyof typeof chapterLabels];
  if (field === "ornament")
    return (
      {
        none: "Sin adorno",
        star: "Estrella",
        diamond: "Rombos",
        leaves: "Rama de olivo",
      } as Record<string, string>
    )[value];
  return names.get(value) ?? value;
}

/** Mezcla de tres vías. Una eliminación de estilo por capítulo también es un cambio. */
export function mergeDesign(
  base: Design,
  mine: Design,
  current: Design,
  prefer: "mine" | "current" = "mine",
) {
  const conflicts: {
    field: DesignField;
    id?: string;
    mine: string | boolean | undefined;
    current: string | boolean | undefined;
  }[] = [];
  function pick<T extends string | boolean | undefined>(
    field: DesignField,
    before: T,
    local: T,
    remote: T,
    id?: string,
  ): T {
    if (local === before) return remote;
    if (remote !== before && local !== remote) {
      conflicts.push({ field, id, mine: local, current: remote });
      if (prefer === "current") return remote;
    }
    return local;
  }
  const overrides: Design["overrides"] = {};
  for (const id of new Set([...Object.keys(mine.overrides), ...Object.keys(current.overrides)])) {
    const value = pick(
      "overrides",
      base.overrides[id],
      mine.overrides[id],
      current.overrides[id],
      id,
    );
    if (value) overrides[id] = value;
  }
  const design: Design = {
    style: pick("style", base.style, mine.style, current.style),
    size: pick("size", base.size, mine.size, current.size),
    chapter: pick("chapter", base.chapter, mine.chapter, current.chapter),
    ornament: pick("ornament", base.ornament, mine.ornament, current.ornament),
    scene: pick("scene", base.scene, mine.scene, current.scene),
    control: pick("control", base.control, mine.control, current.control),
    reading: pick("reading", base.reading, mine.reading, current.reading),
    omitRepeatedChapters: pick(
      "omitRepeatedChapters",
      base.omitRepeatedChapters,
      mine.omitRepeatedChapters,
      current.omitRepeatedChapters,
    ),
    balanced: pick("balanced", base.balanced, mine.balanced, current.balanced),
    overrides,
  };
  return { design, conflicts };
}
