import { coverStyle, coverSize } from "@/lib/editorial/cover-design";
import { letteringInset, halfTitleNodes } from "../editorial/title-page";
import { sceneSchema, chapterHeading, type ChapterStyle } from "./studio";
import {
  CHAPTER_LIKE_SECTION_TYPES,
  isTypedSceneBreak,
  parseTiptapDocument,
  type TiptapDocument,
  type TiptapNode,
} from "@escribiendo/book-schema";
import {
  dropCapGrapheme,
  runsToText,
  type DropCapLines,
  type InlineRun,
  type LayoutBlock,
  type LayoutBlockKind,
  type PageNumberingStyle,
} from "@escribiendo/editorial-engine";
import { buildDedicationPage } from "@escribiendo/templates";
import { matterPageToBlocks } from "@/lib/editorial/matter-blocks";
import type { DedicationSettings } from "@/lib/editorial/template-settings";
import { editorialImageFromNode } from "./image";
import { inlineRuns, listRuns, trimRuns, type FootnoteCounter, type InlineOptions } from "./inline";
import { sectionDisplayTitles } from "./section-title";

/**
 * Conversión del manuscrito a bloques de maquetación.
 *
 * El motor de paginación no sabe nada de Tiptap: recibe bloques con su clase
 * y sus tramos de texto con formato. La traducción vive aquí, que es donde se
 * conoce el documento.
 */

export interface PreviewSection {
  id: string;
  title: string;
  type: string;
  content: unknown;
  /** La sección abre un capítulo. */
  isChapter: boolean;
  /** La sección debe empezar en página par. */
  startOnOddPage: boolean;
  /** La sección empieza en página nueva, aunque no abra capítulo. */
  pageBreakBefore: boolean;
  /** La sección entra en la maqueta y en la exportación. */
  includeInExport: boolean;
  /** El título editorial entra en el índice. */
  showInToc: boolean;
  /** El título editorial se muestra en el cuerpo. */
  showTitle: boolean;
  /** El título se acompaña con la etiqueta del tipo. */
  showSectionType: boolean;
  /** El título se acompaña con el número correlativo. */
  showSectionNumber: boolean;
}

const SECTION_TYPES_WITH_TITLE = new Set([
  "PART",
  "CHAPTER",
  "INTERLUDE",
  "PROLOGUE",
  "EPILOGUE",
  "INTRODUCTION",
  "FOREWORD",
  "ACKNOWLEDGMENTS",
  "AUTHOR_NOTES",
  "ABOUT_AUTHOR",
  "OTHER_BOOKS",
  "BIBLIOGRAPHY",
  "GLOSSARY",
  "APPENDIX",
  "SUBCHAPTER",
]);

/**
 * Materia editorial ya compuesta, lista para entrar en la maqueta.
 *
 * El identificador es el de la materia y no el de una sección: permite auditar
 * qué bloque vino de los preliminares y no del manuscrito.
 */
export interface MatterLayout {
  id: string;
  blocks: readonly LayoutBlock[];
}

export interface SectionResult {
  blocks: LayoutBlock[];
  next: number;
}
export interface BookBlocksOptions {
  reuseSection?: (key: unknown, compute: () => SectionResult) => SectionResult;
  overrides?: Record<string, ChapterStyle> | undefined;
  ornament?: LayoutBlock["ornament"];
  preservePdfSpacing?: boolean;
  explicitLeading?: boolean;
  /** Compone la inicial capitular del primer párrafo de cada capítulo. */
  dropCaps?: boolean;
  /** Líneas de cuerpo que ocupa la inicial (2 o 3; por defecto, 3). */
  dropCapLines?: DropCapLines;
  /**
   * Excepciones por sección: permiten activar o desactivar la inicial y fijar
   * sus líneas sin cambiar la decisión general de la edición.
   */
  dropCapOverrides?: Record<string, { enabled: boolean; lines: DropCapLines }>;
  /** Preliminares, en orden editorial y ya compuestos. */
  frontMatter?: readonly MatterLayout[];
  /** Materias finales, en orden editorial y ya compuestos. */
  backMatter?: readonly MatterLayout[];
  /**
   * Composición elegida para la dedicatoria. Si falta, la sección se compone
   * como antes: activar el preset nunca altera libros que no lo pidieron.
   */
  dedication?: DedicationSettings;
  /** Altura útil real, para resolver las posiciones proporcionales al formato. */
  contentHeightMm?: number;
  /** Folios y títulos para resolver las referencias cruzadas. */
  crossReferences?: {
    /** Estilo de los folios impresos, para que la referencia diga lo mismo. */
    numbering?: PageNumberingStyle;
    pageMap: ReadonlyMap<string, number>;
    titles: ReadonlyMap<string, string | null>;
  };
  /** Tipo de sección → nombre de página maestra. */
  sectionMasters?: Record<string, string>;
}

/**
 * Piezas que siempre ocupan su propia página.
 *
 * La portadilla, la dedicatoria o los agradecimientos nunca comparten hoja con
 * la pieza anterior. No depende de `pageBreakBefore`: ese campo vale `false`
 * por defecto y una dedicatoria creada a mano acababa al pie de la portadilla.
 */
const PRELIMINARY_SECTION_TYPES = new Set([
  "HALF_TITLE",
  "TITLE_PAGE",
  "COPYRIGHT",
  "DEDICATION",
  "EPIGRAPH",
  "TABLE_OF_CONTENTS",
]);
/**
 * Páginas que se cuentan pero no imprimen su número.
 *
 * Es la convención del libro impreso: portadas, créditos, dedicatoria y
 * epígrafe van sin folio. El índice y los textos preliminares sí lo llevan.
 */
const UNNUMBERED_SECTION_TYPES = new Set([
  "HALF_TITLE",
  "TITLE_PAGE",
  "COPYRIGHT",
  "DEDICATION",
  "EPIGRAPH",
]);
const OWN_PAGE_SECTION_TYPES = new Set([
  ...PRELIMINARY_SECTION_TYPES,
  "FOREWORD",
  "ACKNOWLEDGMENTS",
  "AUTHOR_NOTES",
  "ABOUT_AUTHOR",
  "BIBLIOGRAPHY",
  "GLOSSARY",
  "APPENDIX",
  "OTHER_BOOKS",
]);

/**
 * Aplica el salto de página que exige cada pieza del libro.
 *
 * También abre página lo que sigue a un preliminar, sea del tipo que sea. Un
 * epígrafe situado dentro del cuerpo acompaña a su capítulo y conserva la
 * elección del autor.
 */
export function withEditorialPageBreaks<
  T extends Pick<PreviewSection, "type" | "isChapter" | "pageBreakBefore">,
>(sections: readonly T[]): T[] {
  let inBody = false;
  let afterPreliminary = false;

  return sections.map((section) => {
    const type = section.type.toUpperCase();
    const inlineEpigraph = type === "EPIGRAPH" && inBody;
    const opensPage = (OWN_PAGE_SECTION_TYPES.has(type) && !inlineEpigraph) || afterPreliminary;

    inBody ||= section.isChapter;
    afterPreliminary = PRELIMINARY_SECTION_TYPES.has(type) && !inlineEpigraph;

    return opensPage && !section.pageBreakBefore ? { ...section, pageBreakBefore: true } : section;
  });
}

/** Indica si el tipo de sección presenta el título guardado. */
export function sectionShowsTitle(type: string, title: string): boolean {
  return SECTION_TYPES_WITH_TITLE.has(type.toUpperCase()) && title.trim().length > 0;
}

/** Detecta si el primer bloque del cuerpo ya repite el nombre de la sección. */
export function repeatsSectionTitle(
  blocks: readonly Pick<LayoutBlock, "text">[],
  sectionTitle: string,
): boolean {
  const first = blocks[0]?.text;

  return first !== undefined && normalizeTitle(first) === normalizeTitle(sectionTitle);
}

function normalizeTitle(value: string): string {
  return value
    .trim()
    .replace(/^(capítulo\s+\d+)\.\s+/iu, "$1: ")
    .replace(/\s+/gu, "")
    .toLocaleLowerCase("es");
}

/**
 * Secciones que entran en la maqueta y en los archivos exportados.
 *
 * Una sección puede quedar excluida del libro; entonces no se compone ni se
 * exporta, y la vista previa tiene que reflejarlo igual que el PDF.
 */
export function seccionesExportables<T extends { id: string; includeInExport?: boolean }>(
  sections: readonly T[],
): T[] {
  return sections.filter((section) => section.includeInExport !== false);
}

function headingKind(node: TiptapNode): LayoutBlockKind {
  const level = Number(node.attrs?.level ?? 1);

  if (level <= 1) {
    return "heading1";
  }

  if (level === 2) {
    return "heading2";
  }

  if (level === 3) {
    return "heading3";
  }

  return "heading4";
}

/**
 * Párrafos de una cita, en orden y sin perder los de una cita anidada.
 *
 * Una cita mal formada con el texto directamente dentro se trata como un solo
 * párrafo, que es lo que era.
 */
export function quoteParagraphs(
  node: TiptapNode,
  runsOf: (child: TiptapNode) => InlineRun[],
): InlineRun[][] {
  const children = node.content ?? [];

  if (children.every((child) => child.type === "text" || child.type === "hardBreak"))
    return [runsOf(node)];

  return children.flatMap((child) =>
    child.type === "blockquote" ? quoteParagraphs(child, runsOf) : [runsOf(child)],
  );
}

/**
 * Convierte el contenido de una sección en bloques de maquetación.
 *
 * Es una traducción pura del contenido. El título editorial no se inserta aquí:
 * lo compone y deduplica bookToBlocks, que tiene visión del libro completo.
 */
export function sectionToBlocks(
  section: PreviewSection,
  footnotes?: FootnoteCounter,
  preservePdfSpacing = false,
  crossReferences?: BookBlocksOptions["crossReferences"],
): LayoutBlock[] {
  const blocks: LayoutBlock[] = [];
  // Una llamada directa sin contador compartido sigue numerando dentro de su
  // propia sección; el libro completo debe pasar un contador desde bookToBlocks.
  const counter = footnotes ?? { next: 1 };
  let index = 0;
  let document: TiptapDocument;

  try {
    document = parseTiptapDocument(section.content);
  } catch {
    // Un contenido ilegible no debe romper la composición del libro: la sección
    // queda vacía y bookToBlocks conserva igualmente su título editorial.
    return blocks;
  }

  const registration = (): Pick<LayoutBlock, "sectionId" | "sectionTitle"> => ({
    sectionId: section.id,
    sectionTitle: section.title,
  });

  let stanzaGap = 0;
  const pushRuns = (kind: LayoutBlockKind, runs: InlineRun[]): void => {
    const limpios = trimRuns(runs);
    const text = runsToText(limpios);

    if (text.trim().length === 0) {
      return;
    }

    blocks.push({
      id: `${section.id}-${index}`,
      kind,
      text,
      runs: limpios,
      ...registration(),
      firstOfSection: index === 0,
    });

    index += 1;
  };

  /** Reglas y separadores: no tienen texto, pero sí ocupan su línea. */
  const pushRule = (value: unknown): void => {
    const sceneMark = sceneSchema.safeParse(value).data;
    blocks.push({
      id: `${section.id}-${index}`,
      kind: "rule",
      sceneBreak: true,
      ...(sceneMark ? { sceneMark } : {}),
      text: "",
      runs: [],
      ...registration(),
      firstOfSection: index === 0,
    });

    index += 1;
  };

  /** Imagen: conserva origen, pie, proporciones y alineación. */
  const pushImage = (node: TiptapNode): void => {
    const image = editorialImageFromNode(node);

    blocks.push({
      id: `${section.id}-${index}`,
      kind: "image",
      text: image.alt ?? image.caption ?? "",
      image,
      ...registration(),
      firstOfSection: index === 0,
    });

    index += 1;
  };

  // La dedicatoria conserva los saltos manuales del autor; el resto del
  // manuscrito se compone por párrafos y un salto duro equivale a un espacio.
  const inlineOptions: InlineOptions =
    section.type.toUpperCase() === "DEDICATION" ? { hardBreak: "newline" } : {};

  if (crossReferences) inlineOptions.crossReferences = crossReferences;
  const coverTitle =
    section.type === "TITLE_PAGE" || section.type === "HALF_TITLE"
      ? coverStyle(document).artTitle
      : undefined;
  const art = coverTitle
    ? document.content.filter((n) => n.type === "image" && n.attrs?.alt !== "Logotipo editorial")
    : [];
  const body =
    section.type === "HALF_TITLE"
      ? halfTitleNodes(document.content, coverTitle)
      : coverTitle && art.length === 1
        ? [
            { type: "paragraph", content: [{ type: "text", text: coverTitle }] },
            ...document.content.filter((n) => n !== art[0]),
          ]
        : document.content;
  for (const node of body) {
    switch (node.type) {
      case "heading":
        pushRuns(headingKind(node), inlineRuns(node, counter, inlineOptions));
        break;

      case "paragraph": {
        if (node.attrs?.narrative && !node.content?.length) {
          stanzaGap = Math.min(6, stanzaGap + 1);
          break;
        }
        // «* * *» escrito a mano es un separador, no un párrafo con sangría.
        if (isTypedSceneBreak(node)) {
          pushRule(undefined);
          break;
        }
        const before = blocks.length;
        pushRuns("body", inlineRuns(node, counter, inlineOptions));
        if (stanzaGap && blocks[before] && node.attrs?.narrative)
          blocks[before].styleOverride = { spaceBeforePt: stanzaGap * 12 };
        stanzaGap = 0;
        const lineHeight = node.attrs?.pdfLineHeight;
        const block = blocks[before];
        if (block && node.attrs?.breakBefore === true) block.breaksBefore = true;
        const align = node.attrs?.bookAlign,
          indent = node.attrs?.bookIndent;
        if (
          block &&
          (align === "left" || align === "center" || align === "right" || align === "justify")
        )
          block.alignment = align;
        if (block && (indent === 0 || indent === 4 || indent === 8))
          block.styleOverride = { ...block.styleOverride, firstLineIndentMm: indent };

        if (
          preservePdfSpacing &&
          block &&
          typeof lineHeight === "number" &&
          lineHeight >= 1.2 &&
          lineHeight <= 1.5
        )
          // Interlineados amplios del PDF de origen no deben multiplicarse
          // sin límite al componer la narrativa con otra familia y cuerpo.
          block.styleOverride = {
            ...block.styleOverride,
            lineHeight:
              section.isChapter || ["PROLOGUE", "EPILOGUE"].includes(section.type)
                ? Math.min(1.32, lineHeight)
                : lineHeight,
          };
        break;
      }

      case "blockquote": {
        // Cada párrafo de la cita es un bloque: unirlos pegaba las frases
        // («amor:No sé…») y convertía una carta entera en un solo párrafo.
        const paragraphs = quoteParagraphs(node, (child) =>
          child.type === "bulletList" || child.type === "orderedList"
            ? listRuns(child, counter, inlineOptions)
            : inlineRuns(child, counter, inlineOptions),
        );
        const first = blocks.length;
        for (const runs of paragraphs) pushRuns("blockquote", runs);
        const quote = blocks.slice(first);
        quote.forEach((block, position) => {
          if (position > 0) {
            block.continuesQuote = true;
            block.styleOverride = { ...block.styleOverride, spaceBeforePt: 0 };
          }
          if (position < quote.length - 1)
            block.styleOverride = { ...block.styleOverride, spaceAfterPt: 0 };
        });
        break;
      }

      case "codeBlock":
        pushRuns("code", inlineRuns(node, counter, inlineOptions));
        break;

      case "bulletList":
      case "orderedList":
        pushRuns("list", listRuns(node, counter, inlineOptions));
        break;

      case "table":
        for (const row of node.content ?? []) {
          const cells = (row.content ?? []).map((cell) =>
            (cell.content ?? [])
              .map((p) => runsToText(inlineRuns(p, counter, inlineOptions)))
              .join(" "),
          );
          const before = blocks.length;
          pushRuns("body", [{ text: cells.join("  |  ") }]);
          const rowBlock = blocks[before];
          if (rowBlock && cells.length > 0 && cells.length <= 12) {
            rowBlock.tableCells = cells;
            rowBlock.styleOverride = {
              firstLineIndentMm: 0,
              spaceBeforePt: 0,
              spaceAfterPt: 0,
              fontSizePt: 9,
            };
          }
        }
        break;
      case "horizontalRule":
      case "sceneBreak":
        pushRule(node.attrs?.sceneMark);
        break;

      case "image":
        pushImage(node);
        break;

      case "marginNote": {
        const note = (node.content ?? [])
          .map((child) => child.text ?? "")
          .join(" ")
          .trim();
        const previous = blocks.at(-1);

        if (note && previous) {
          blocks[blocks.length - 1] = {
            ...previous,
            marginNotes: [...(previous.marginNotes ?? []), note],
          };
        }

        break;
      }

      default: {
        const runs = inlineRuns(node, counter, inlineOptions);

        if (runs.length > 0) {
          pushRuns("body", runs);
        }

        break;
      }
    }
  }

  return blocks;
}

/**
 * Compone el contenido de una sección.
 *
 * La dedicatoria puede tener una composición elegida por edición: se alimenta
 * del texto de la propia sección y pasa por el generador de materias, de modo
 * que plantilla, alineación, posición y firma son las mismas en la vista previa
 * y en el PDF. Sin configuración guardada se conserva la composición anterior.
 */
function composeSectionBlocks(
  section: PreviewSection,
  footnotes: FootnoteCounter,
  options: BookBlocksOptions,
): LayoutBlock[] {
  const blocks = sectionToBlocks(
    section,
    footnotes,
    options.preservePdfSpacing &&
      !(
        options.explicitLeading &&
        (section.isChapter || ["PROLOGUE", "EPILOGUE", "INTERLUDE"].includes(section.type))
      ),
    options.crossReferences,
  );

  if (
    section.type === "DEDICATION" &&
    section.pageBreakBefore &&
    !options.dedication?.signature &&
    !options.dedication?.template
  ) {
    // Conservar la rúbrica solo si está explícita en el original.
    const caption =
      options.preservePdfSpacing &&
      section.showTitle &&
      /^dedicatoria\s*:$/iu.test(section.title.trim());
    if (caption && blocks.length && !repeatsSectionTitle(blocks, section.title)) {
      blocks.unshift({
        ...registrationFor(section),
        id: section.id + "-dedication-label",
        kind: "body",
        text: section.title,
        runs: [{ text: section.title, marks: { italic: true } }],
      });
    }
    return blocks.map((block, index) => ({
      ...block,
      alignment: "right" as const,
      balanceLines: !block.text.includes("\n"),
      runs: block.runs?.map((r) => ({ ...r, marks: { ...r.marks, italic: true } })),
      styleOverride: {
        ...block.styleOverride,
        firstLineIndentMm: 0,
        spaceBeforePt: caption ? (index === 0 ? 40 : index === 1 ? 14 : 6) : index === 0 ? 64 : 6,
      },
    }));
  }
  if (section.type !== "DEDICATION" || !options.dedication) {
    return blocks.map((block) =>
      section.type === "DEDICATION" ? { ...block, alignment: "right" as const } : block,
    );
  }

  // La sección es la fuente del texto: cada párrafo compuesto vuelve a ser un
  // párrafo de la dedicatoria, sin inventar ni recortar contenido.
  const text = blocks
    .map((block) => block.text.trim())
    .filter(Boolean)
    .join("\n\n");
  const page = buildDedicationPage({
    text,
    template: options.dedication.template,
    alignment: options.dedication.alignment,
    verticalPosition: options.dedication.verticalPosition,
    signature: options.dedication.signature,
  });

  return matterPageToBlocks(page, {
    id: section.id,
    sectionTitle: section.title,
    ...(section.pageBreakBefore ? { pageBreakBefore: true } : {}),
    ...(options.contentHeightMm !== undefined ? { contentHeightMm: options.contentHeightMm } : {}),
  });
}

/**
 * Compone los bloques de todas las secciones de un libro.
 *
 * El título editorial se compone aquí con la etiqueta y el número que haya
 * elegido el autor, se deduplica contra el contenido y se descarta cuando el
 * tipo de sección no lo presenta (dedicatoria, cubierta, créditos).
 */
export function bookToBlocks(
  sourceSections: readonly PreviewSection[],
  options: BookBlocksOptions = {},
): LayoutBlock[] {
  const sections = withEditorialPageBreaks(sourceSections);
  const blocks: LayoutBlock[] = [];
  const footnotes: FootnoteCounter = { next: 1 };
  const titles = sectionDisplayTitles(sections);
  const frontMatter = options.frontMatter ?? [];

  // Respetar la portadilla antes de los créditos y la dedicatoria antes
  // del índice. El índice sigue usando la composición y los folios reales.
  const indexMatter = frontMatter.find((m) => m.id === "matter-toc");
  const toc =
    (options.preservePdfSpacing || (indexMatter?.blocks.length ?? 0) >= 20) && indexMatter
      ? {
          ...indexMatter,
          blocks: indexMatter.blocks.map((block, i) =>
            i
              ? block.styleOverride?.fontSizePt !== undefined || block.kind !== "body"
                ? block
                : {
                    ...block,
                    styleOverride: {
                      ...block.styleOverride,
                      fontSizePt: indexMatter.blocks.length >= 20 ? 10 : 11.2,
                      lineHeight: indexMatter.blocks.length >= 20 ? 1.12 : 1.2,
                      spaceAfterPt: indexMatter.blocks.length >= 20 ? 2 : 7,
                    },
                  }
              : {
                  ...block,
                  kind: "heading1" as const,
                  alignment: "center" as const,
                  styleOverride: { spaceBeforePt: 0, spaceAfterPt: 12, fontSizePt: 14 },
                },
          ),
        }
      : indexMatter;
  const legal = frontMatter
    .filter((m) => m !== indexMatter)
    .map((m) => ({ ...m, blocks: m.blocks.map((block) => ({ ...block, hideFolio: true })) }));
  let placedLegal = false,
    placedToc = false;
  const insertFront = (matter: readonly MatterLayout[]) => {
    for (const item of matter) appendMatter(blocks, item);
  };

  let inBody = false;

  for (const [sectionIndex, section] of sections.entries()) {
    const before = blocks.length;
    const sectionType = section.type.toUpperCase();
    const hidesFolio =
      UNNUMBERED_SECTION_TYPES.has(sectionType) && !(sectionType === "EPIGRAPH" && inBody);
    // La dedicatoria va en página derecha; el resto, solo si el autor lo pide.
    const opensRecto = section.startOnOddPage || (sectionType === "DEDICATION" && !inBody);

    inBody ||= section.isChapter;
    // Los créditos van al dorso de la primera portada, nunca delante.
    if (!placedLegal && !(sectionType === "TITLE_PAGE" || sectionType === "HALF_TITLE")) {
      insertFront(legal);
      placedLegal = true;
    }
    if (
      toc &&
      !placedToc &&
      !["TITLE_PAGE", "HALF_TITLE", "DEDICATION", "EPIGRAPH"].includes(section.type)
    ) {
      appendMatter(blocks, toc);
      placedToc = true;
    }
    const followsMatter = blocks.length > before && !section.isChapter;
    const master = options.sectionMasters?.[section.type];
    const compute = () => ({
      blocks: composeSectionBlocks(section, footnotes, options),
      next: footnotes.next,
    });
    const result = options.reuseSection
      ? options.reuseSection(
          [
            section,
            footnotes.next,
            options.preservePdfSpacing,
            options.explicitLeading,
            options.dedication,
            options.contentHeightMm,
          ],
          compute,
        )
      : compute();
    footnotes.next = result.next;
    const sectionBlocks = result.blocks.map((block) =>
      master ? { ...block, pageMaster: master } : block,
    );
    // Todo capítulo abre capítulo, también el primero: su página de apertura
    // ya muestra el título en el cuerpo y no debe repetirlo como encabezado.
    const opensChapter = section.isChapter;
    const visibleTitle = titles.get(section.id) ?? null;
    // Convención editorial (por tipo) y elección del autor: el título compuesto
    // solo aparece cuando las dos lo permiten.
    const showsTitle = sectionShowsTitle(section.type, section.title) && visibleTitle !== null;
    const composed = visibleTitle ?? section.title.trim();
    const repeatsTitle =
      showsTitle &&
      (repeatsSectionTitle(sectionBlocks, section.title) ||
        (visibleTitle !== null && repeatsSectionTitle(sectionBlocks, visibleTitle)));
    const contentBlocks = repeatsTitle ? sectionBlocks.slice(1) : sectionBlocks;
    const cover = section.type === "TITLE_PAGE" || section.type === "HALF_TITLE";
    const design = cover ? coverStyle(section.content) : null;
    const illustratedTitle =
      cover &&
      contentBlocks.some((b) => b.kind === "image" && b.image?.alt !== "Logotipo editorial");
    const titleBlock: LayoutBlock | null = showsTitle
      ? {
          id: `${section.id}-title`,
          kind: section.type.toUpperCase() === "SUBCHAPTER" ? "heading2" : "chapterTitle",
          text: composed,
          ...registrationFor(section),
          ...(master ? { pageMaster: master } : {}),
          firstOfSection: true,
        }
      : null;

    if (titleBlock) {
      const custom =
        section.type === "CHAPTER" || section.type === "PART"
          ? options.overrides?.[section.id]
          : undefined;
      // La anteportada de parte distingue la numeración del título y mantiene
      // cualquier diseño explícito que haya elegido el autor.
      const standalone =
        sectionType === "PART" && !contentBlocks.length && (!custom || custom === "template");
      const label = standalone
        ? /^(parte\s+(?:[IVXLCDM]+|\d+))\s*[.:—-]\s*(.+)$/iu.exec(composed)
        : null;
      if (label) {
        blocks.push({
          ...titleBlock,
          id: section.id + "-part-label",
          kind: "heading2",
          text: label[1]!,
          alignment: "center",
          hideFolio: true,
          startsChapter: opensChapter,
          breaksBefore: followsMatter || section.pageBreakBefore,
          ...(opensRecto ? { openRecto: true } : {}),
          styleOverride: {
            fontSizePt: 12,
            firstLineIndentMm: 0,
            spaceBeforePt: 76,
            spaceAfterPt: 12,
          },
        });
      }
      blocks.push({
        ...(custom && custom !== "template"
          ? {
              styleOverride: chapterHeading(
                { fontFamily: "serif", fontSizePt: 22, alignment: "center", spaceAfterPt: 24 },
                custom,
              ),
            }
          : {}),
        ...titleBlock,
        ...(standalone
          ? {
              text: label?.[2] ?? composed,
              alignment: "center" as const,
              styleOverride: {
                fontSizePt: 23,
                chapterSinkPt: 0,
                spaceBeforePt: label ? 0 : 76,
                firstLineIndentMm: 0,
              },
            }
          : {}),
        ...(section.type === "CHAPTER" && options.ornament && options.ornament !== "none"
          ? { ornament: options.ornament }
          : {}),
        startsChapter: !label && opensChapter,
        firstOfSection: !label,
        breaksBefore: !label && (followsMatter || section.pageBreakBefore === true),
        ...(opensRecto && !label ? { openRecto: true } : {}),
        // La página que solo lleva el título de una parte va sin folio, como
        // la portadilla.
        ...(hidesFolio || (sectionType === "PART" && contentBlocks.length === 0)
          ? { hideFolio: true }
          : {}),
      });
    }

    const dropCapOverride = options.dropCapOverrides?.[section.id];
    const sectionDropCaps = dropCapOverride?.enabled ?? options.dropCaps === true;
    const sectionDropCapLines = dropCapOverride?.lines ?? options.dropCapLines;

    let firstBodyAfterTitle = false;

    contentBlocks.forEach((block, index) => {
      const firstParagraph = titleBlock !== null && block.kind === "body" && !firstBodyAfterTitle;

      if (firstParagraph) {
        firstBodyAfterTitle = true;
      }

      const dropCapCharacter =
        !block.tableCells &&
        sectionDropCaps &&
        section.isChapter &&
        section.type.toUpperCase() !== "SUBCHAPTER" &&
        firstParagraph
          ? dropCapGrapheme(block.text)
          : null;

      blocks.push({
        ...block,
        ...(sectionIndex === sections.length - 1 &&
        index === contentBlocks.length - 1 &&
        block.kind === "body" &&
        !block.alignment &&
        block.text.trim() === "FIN"
          ? {
              alignment: "center" as const,
              styleOverride: { ...block.styleOverride, firstLineIndentMm: 0, spaceBeforePt: 14 },
              endMark: true,
            }
          : {}),
        // Portadas, créditos y dedicatorias tienen su propia composición: la
        // colocación automática es para las ilustraciones del cuerpo.
        ...(block.image
          ? {
              image: {
                ...block.image,
                placement: cover || hidesFolio ? undefined : (block.image.placement ?? "auto"),
              },
            }
          : {}),
        ...(dropCapCharacter
          ? {
              dropCapCharacter,
              ...(sectionDropCapLines ? { dropCapLines: sectionDropCapLines } : {}),
            }
          : {}),
        ...((section.type === "TITLE_PAGE" && sectionIndex === 0 && index === 0) ||
        (opensRecto && !titleBlock && index === 0)
          ? { openRecto: true }
          : {}),
        startsChapter: !titleBlock && opensChapter && index === 0,
        firstOfSection: titleBlock ? firstParagraph : index === 0,
        // Un salto propio de la sección abre página nueva, aunque la sección
        // no sea un capítulo.
        breaksBefore:
          block.breaksBefore === true ||
          (!titleBlock && index === 0 && (followsMatter || section.pageBreakBefore === true)),
        ...(hidesFolio ? { hideFolio: true } : {}),
        ...(cover &&
        block.kind === "image" &&
        block.image?.alt === "Logotipo editorial" &&
        !illustratedTitle
          ? {
              alignment: "center" as const,
              bottomAnchor: index > 0 && index === contentBlocks.length - 1,
            }
          : illustratedTitle
            ? {
                alignment: "center" as const,
                bottomAnchor:
                  index > 0 &&
                  index === contentBlocks.length - 1 &&
                  (block.kind === "image"
                    ? Number(block.image?.widthPercent) < 55
                    : section.type === "HALF_TITLE" || index > 1),
                styleOverride: {
                  ...block.styleOverride,
                  firstLineIndentMm: 0,
                  spaceBeforePt:
                    section.type === "HALF_TITLE" && index === 0 && block.image
                      ? letteringInset(block.image.widthPx ?? 16, block.image.heightPx ?? 9)
                      : 0,
                  spaceAfterPt:
                    (section.type === "HALF_TITLE" || index > 1) && block.kind === "body"
                      ? 36
                      : options.preservePdfSpacing &&
                          block.kind === "image" &&
                          index === contentBlocks.length - 1
                        ? 8
                        : 0,
                  fontSizePt:
                    section.type === "HALF_TITLE"
                      ? 9.5
                      : index > 1
                        ? 9.5
                        : options.preservePdfSpacing
                          ? 14
                          : 12,
                  lineHeight: 1.2,
                },
              }
            : design && block.kind === "body"
              ? {
                  alignment: "center" as const,
                  ...(section.type === "HALF_TITLE" &&
                  index > 0 &&
                  index === contentBlocks.length - 1
                    ? { bottomAnchor: true }
                    : {}),
                  ...(index === 0 && design.weight !== "original" && block.runs
                    ? {
                        runs: block.runs.map((r) => ({
                          ...r,
                          marks: {
                            ...r.marks,
                            bold: design.weight.includes("bold"),
                            italic: design.weight.toLowerCase().includes("italic"),
                          },
                        })),
                      }
                    : {}),
                  styleOverride: {
                    ...block.styleOverride,
                    firstLineIndentMm: 0,
                    ...(section.type === "HALF_TITLE" && index > 0 ? { spaceAfterPt: 36 } : {}),
                    spaceBeforePt:
                      index === 0
                        ? section.type === "HALF_TITLE"
                          ? 92
                          : 50
                        : index === 1
                          ? 16
                          : 32,
                    fontSizePt:
                      index === 0
                        ? coverSize(block.text, design.size)
                        : section.type === "HALF_TITLE" || index > 1
                          ? 10
                          : 13,
                    ...(index === 0
                      ? { fontFamily: design.family, uppercase: design.uppercase, balanced: true }
                      : {}),
                    lineHeight: 1.25,
                  },
                }
              : {}),
      });
    });
  }

  if (!placedLegal) insertFront(legal);
  if (toc && !placedToc) appendMatter(blocks, toc);

  for (const matter of options.backMatter ?? []) {
    appendMatter(blocks, matter);
  }

  return blocks;
}

/**
 * Incorpora una materia a la maqueta.
 *
 * La materia siempre abre página: una dedicatoria al pie de un capítulo es un
 * error de imprenta, no un ahorro de papel. Una materia sin bloques no deja una
 * página en blanco: lo más probable es que no esté lista, y su generador ya
 * emite el aviso.
 */
function appendMatter(target: LayoutBlock[], matter: MatterLayout): void {
  matter.blocks.forEach((block, index) => {
    target.push(index === 0 ? { ...block, breaksBefore: true } : block);
  });
}

function registrationFor(section: PreviewSection): Pick<LayoutBlock, "sectionId" | "sectionTitle"> {
  return { sectionId: section.id, sectionTitle: section.title };
}

/** Indica si un tipo de sección abre un capítulo. */
export function isChapterType(type: string): boolean {
  return CHAPTER_LIKE_SECTION_TYPES.has(
    type as Parameters<typeof CHAPTER_LIKE_SECTION_TYPES.has>[0],
  );
}
