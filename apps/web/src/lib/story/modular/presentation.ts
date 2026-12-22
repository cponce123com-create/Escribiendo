import { z } from "zod";
import { tieneControlesIlegales } from "@escribiendo/shared";
import type { PlanNode } from "./structure";
export const PLAN_TONES = ["blue", "mint", "amber", "rose", "violet"] as const;
export const planVisualSchema = z.object({
  version: z.literal(1).default(1),
  tone: z.enum(["auto", ...PLAN_TONES]).default("auto"),
  imageAssetId: z.uuid().nullable().default(null),
  labels: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(24)
        .refine((s) => !tieneControlesIlegales(s)),
    )
    .max(8)
    .default([]),
});
export function planVisual(value: unknown) {
  const parsed = planVisualSchema.safeParse(value);
  return parsed.success ? parsed.data : planVisualSchema.parse({});
}
export function parsePlanLabels(text: string): string[] {
  const labels = text
    .split(/[,\n]/u)
    .map((s) => s.normalize("NFC").trim())
    .filter(Boolean);
  const seen = new Set<string>();
  return planVisualSchema.shape.labels.parse(
    labels.filter((label) => {
      const key = label.toLocaleLowerCase("es");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }),
  );
}
export function planProgress(nodes: readonly Pick<PlanNode, "kind" | "status">[]) {
  const chapters = nodes.filter((n) => n.kind === "CHAPTER");
  const done = chapters.filter((n) => n.status === "DONE").length;
  return {
    total: chapters.length,
    done,
    percent: chapters.length ? Math.round((done * 100) / chapters.length) : 0,
  };
}
export function planTone(value: unknown, index: number) {
  const tone = planVisual(value).tone;
  return tone === "auto"
    ? PLAN_TONES[((index % PLAN_TONES.length) + PLAN_TONES.length) % PLAN_TONES.length]!
    : tone;
}

/** Tipos de sección que el tablero representa con una tarjeta. */
const PLAN_SECTION_TYPES = new Set(["PART", "CHAPTER", "PROLOGUE", "EPILOGUE"]);

export interface PlanChapterProgress {
  id: string;
  /** Palabras del manuscrito, con sus apartados; `null` si no está vinculado. */
  written: number | null;
  target: number | null;
  /** Campos de la ficha que siguen vacíos. */
  missing: string[];
}

/**
 * Cruza el plan con lo que ya está escrito.
 *
 * El tablero solo conocía el estado que se marcaba a mano: con el libro
 * terminado seguía diciendo «0 %» y no avisaba de los capítulos nuevos.
 */
export function planWriting(
  nodes: readonly (Pick<PlanNode, "id" | "kind"> & {
    sectionId: string | null;
    targetWords: number | null;
    summary: string | null;
    goal: string | null;
    outcome: string | null;
  })[],
  sections: readonly {
    id: string;
    parentId: string | null;
    type: string;
    wordCount: number;
  }[],
) {
  const children = new Map<string | null, (typeof sections)[number][]>();
  for (const section of sections)
    children.set(section.parentId, [...(children.get(section.parentId) ?? []), section]);

  const byId = new Map(sections.map((section) => [section.id, section]));
  const words = (section: (typeof sections)[number]): number =>
    section.wordCount +
    (children.get(section.id) ?? [])
      .filter((child) => !PLAN_SECTION_TYPES.has(child.type))
      .reduce((total, child) => total + words(child), 0);

  const chapters = nodes
    .filter((node) => node.kind === "CHAPTER")
    .map((node): PlanChapterProgress => {
      const section = node.sectionId ? byId.get(node.sectionId) : undefined;
      return {
        id: node.id,
        written: section ? words(section) : null,
        target: node.targetWords,
        missing: [
          node.summary ? "" : "resumen",
          node.goal ? "" : "objetivo",
          node.outcome ? "" : "cierre",
        ].filter(Boolean),
      };
    });
  const linked = new Set(nodes.flatMap((node) => (node.sectionId ? [node.sectionId] : [])));

  return {
    chapters,
    written: chapters.reduce((total, chapter) => total + (chapter.written ?? 0), 0),
    target: chapters.reduce((total, chapter) => total + (chapter.target ?? 0), 0),
    /** Partes y capítulos del manuscrito que todavía no tienen tarjeta. */
    unlinked: sections.filter(
      (section) => PLAN_SECTION_TYPES.has(section.type) && !linked.has(section.id),
    ).length,
  };
}
