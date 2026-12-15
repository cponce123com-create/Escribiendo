import type { TiptapDocument, TiptapNode } from "@escribiendo/book-schema";
import type { ImportSectionType } from "./import-types";
export interface ImportTextBlock {
  literal?: boolean;
  sourcePage?: number;
  text: string;
  heading?: boolean;
  boundary?: boolean;
  headingLevel?: number;
  node?: TiptapNode;
  sectionType?: ImportSectionType;
}
export interface DetectedImportSection {
  sourcePage?: number;
  title: string;
  paragraphs: string[];
  type: ImportSectionType;
  content: TiptapDocument;
  detection: { score: number; signals: string[]; confidence: "alta" | "media" | "baja" };
}
const NUMBER =
  "(?:[0-9]+|[IVXLCDM]+|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|primero|segundo|tercero|primera|segunda|tercera)";
const NUMBERED = new RegExp(
  `^(?:cap[ií]tulo|chapter|chapitre|capitolo|parte|part|libro)\\s+${NUMBER}(?:[.:)\\s—–-]+.{0,130})?$`,
  "iu",
);
const SPECIAL =
  /^(?:pr[oó]logo|ep[ií]logo|introducci[oó]n|prefacio|foreword|dedicatoria:?|nota del autor|nota de la autora|agradecimientos|reconocimientos|[ií]ndice|contenido|tabla de contenidos|copyright|derechos de autor|p[aá]gina legal|bibliograf[ií]a|ep[ií]grafe|acerca del autor|sobre el autor)(?:\s*[.:—–-]\s*.{1,100})?$/iu;
export function inferImportSectionType(title: string): ImportSectionType {
  const t = title.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
  const patterns: Array<[RegExp, ImportSectionType]> = [
    [/^(parte|part|libro)\b/u, "PART"],
    [/^prologo\b/u, "PROLOGUE"],
    [/^epilogo\b/u, "EPILOGUE"],
    [/^introduccion\b/u, "INTRODUCTION"],
    [/^(prefacio|foreword)\b/u, "FOREWORD"],
    [/^dedicatoria\b/u, "DEDICATION"],
    [/^epigrafe\b/u, "EPIGRAPH"],
    [/^(agradecimientos|reconocimientos)\b/u, "ACKNOWLEDGMENTS"],
    [/^(indice|contenido|tabla de contenidos)$/u, "TABLE_OF_CONTENTS"],
    [/^(copyright|derechos de autor|pagina legal)\b/u, "COPYRIGHT"],
    [/^bibliografia\b/u, "BIBLIOGRAPHY"],
    [/^(acerca del autor|sobre el autor|nota del autor|nota de la autora)\b/u, "ABOUT_AUTHOR"],
  ];
  return patterns.find(([pattern]) => pattern.test(t))?.[1] ?? "CHAPTER";
}
export function isImportHeading(text: string): boolean {
  const value = text.trim();
  return (
    value.length <= 180 &&
    value.split(/\s+/u).length <= 24 &&
    !/\.{3,}|…\s*\d+\s*$/u.test(value) &&
    (NUMBERED.test(value) || SPECIAL.test(value))
  );
}
export function detectImportSections(
  blocks: readonly ImportTextBlock[],
  defaultTitle: string,
): DetectedImportSection[] {
  const levels = blocks.flatMap((block) =>
    block.headingLevel && block.headingLevel > 0 ? [block.headingLevel] : block.heading ? [1] : [],
  );
  const top = levels.length ? Math.min(...levels) : 1;
  const boundary = (block: ImportTextBlock) =>
    !block.literal &&
    Boolean(
      block.boundary ||
      block.sectionType ||
      (block.headingLevel ?? (block.heading ? 1 : 99)) === top ||
      isImportHeading(block.text),
    );
  const result: DetectedImportSection[] = [];
  let sourcePage: number | undefined;
  let title = defaultTitle,
    type: ImportSectionType = blocks.some(boundary) ? "CUSTOM" : "CHAPTER",
    explicit = false;
  let detection: DetectedImportSection["detection"] = {
    score: 0,
    signals: [],
    confidence: "baja",
  };
  let content: TiptapNode[] = [],
    paragraphs: string[] = [];
  function flush() {
    if (content.length || explicit)
      result.push({
        ...(sourcePage ? { sourcePage } : {}),
        title: title.slice(0, 300),
        type,
        paragraphs,
        content: { type: "doc", content: content.length ? content : [{ type: "paragraph" }] },
        detection,
      });
    content = [];
    paragraphs = [];
  }
  for (const block of blocks) {
    const text = block.text.replace(/\r\n?/gu, "\n").trim();
    if (block.node?.type === "image") {
      content.push(block.node);
      continue;
    }
    if (!text) continue;
    if (boundary(block)) {
      if (explicit && !content.length && text === title) continue;
      // Un rótulo numerado seguido de su título compone una sola cabecera.
      if (
        explicit &&
        !content.length &&
        NUMBERED.test(title) &&
        !isImportHeading(text) &&
        !block.sectionType
      ) {
        title = `${title} — ${text}`;
        continue;
      }
      flush();
      const signals: string[] = [];
      let score = 0;
      if (block.sectionType) {
        score += 35;
        signals.push("Tipo indicado por el documento");
      }
      if (block.boundary) {
        score += 35;
        signals.push("Separación del índice o del documento");
      }
      if ((block.headingLevel ?? (block.heading ? 1 : 99)) === top) {
        score += 25;
        signals.push("Estilo de encabezado principal");
      }
      if (NUMBERED.test(text)) {
        score += 30;
        signals.push("Numeración de capítulo o parte");
      } else if (SPECIAL.test(text)) {
        score += 15;
        signals.push("Rótulo editorial reconocible");
      }
      if (result.length === 0) score += 5;
      detection = {
        score: Math.min(score, 100),
        signals,
        confidence: score >= 60 ? "alta" : score >= 35 ? "media" : "baja",
      };
      sourcePage = block.sourcePage;
      title = text;
      type = block.sectionType ?? inferImportSectionType(text);
      explicit = true;
      continue;
    }
    paragraphs.push(text);
    content.push(
      block.node ?? {
        type: block.headingLevel ? "heading" : "paragraph",
        ...(block.headingLevel ? { attrs: { level: Math.min(3, block.headingLevel) } } : {}),
        content: [{ type: "text", text }],
      },
    );
  }
  flush();
  return result;
}

// El índice impreso puede omitir una nota final sin excluirla del libro.
// Solo sugerir esa selección si se reconoce el índice completo, con sus folios.
export function pdfBackMatterToc(
  sections: readonly { type?: ImportSectionType; title: string; paragraphs: string[] }[],
) {
  const tables = sections.filter((s) => s.type === "TABLE_OF_CONTENTS");
  const result = new Map<number, boolean>();
  if (tables.length !== 1) return result;
  const key = (s: string) =>
    s
      .normalize("NFC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, "");
  const titles = new Set<string>();
  for (const line of tables[0]!.paragraphs) {
    if (line.length > 1024) return result;
    const entry = line.match(/^(.+?)(?:\.{2,}|…|\s)\s*\d+$/u);
    if (!entry) return result;
    titles.add(key(entry[1]!));
  }
  const chapters = sections.filter((s) => s.type === "CHAPTER");
  if (titles.size < 3 || !chapters.length || !chapters.every((s) => titles.has(key(s.title))))
    return result;
  sections.forEach((s, index) => {
    if (s.type === "ABOUT_AUTHOR" || s.type === "ACKNOWLEDGMENTS" || s.type === "BIBLIOGRAPHY")
      result.set(index, titles.has(key(s.title)));
  });
  return result;
}

// Detectar restos de la cabecera anterior unidos al título sin espacio.
// Nunca cambiar el título ni el texto del archivo por esta heurística.
export function joinedHeadingWarnings(sections: readonly { title: string }[]) {
  const warnings: string[] = [];
  for (let i = 1; i < sections.length; i++) {
    const prior = sections[i - 1]!.title.trim().normalize("NFC");
    const current = sections[i]!.title.trim().normalize("NFC");
    const words = prior.split(/\s+/u);
    for (let n = Math.min(words.length, 8); n >= 2; n--) {
      const tail = words.slice(-n).join(" ");
      if (tail.length < 10 || !current.toLowerCase().endsWith(tail.toLowerCase())) continue;
      const before = current.slice(0, -tail.length);
      if (/\p{L}$/u.test(before) && /^\p{L}/u.test(tail)) {
        warnings.push(
          `Revisa el título de la sección ${i + 1}. El fragmento «${tail.slice(0, 80)}» parece venir del título anterior.`,
        );
        break;
      }
    }
  }
  return warnings;
}
