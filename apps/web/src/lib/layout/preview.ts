import "server-only";
import { prepareBookLayout } from "./editorial-review";
import { previewCache } from "./preview-cache";
import { runCooperatively } from "./cooperative";
import { previewWindow, studioOptions } from "./studio";
import { cache } from "react";
import { editorialOrder } from "@/lib/books/reading-order";
import { prisma } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import {
  paginate,
  pageGeometryFromProfile,
  textBlockSize,
  withTypographyDefaults,
  type DropCapLines,
  type LayoutBlock,
  type LayoutDiagnostic,
  type LaidOutPage,
  type MeasureText,
  type PaginationResult,
  type TypographyConfig,
} from "@escribiendo/editorial-engine";
import { buildLegalPage, type LegalPageInput } from "@escribiendo/templates";
import { legalPageToBlocks } from "@/lib/editorial/matter-blocks";
import {
  bookToBlocks,
  isChapterType,
  seccionesExportables,
  type MatterLayout,
  type PreviewSection,
} from "./blocks";
import {
  legalPageErrors,
  loadBookMatter,
  sectionsForMatter,
  type BookMatter,
} from "@/lib/editorial/book-matter";
import { attachMatterLogo, loadMatterLogo } from "@/lib/editorial/logo";
import {
  stabilizeSteps,
  tocDiagnostics,
  type TocStability,
} from "@/lib/editorial/toc-stabilization";
import { resolvePageDecorations } from "./running-heads";
import { sectionDisplayTitles } from "./section-title";
import { applyEditionDecoration, decorationFromSettings } from "./decoration";
import { previewLineDrawings, type PreviewLineDrawing } from "./preview-drawing";
import { loadPdfFonts } from "@/lib/export/fonts";
import { outlineFromPages } from "@/lib/export/pdf-pages";
import { getBookCover } from "@/lib/books/covers";
import type { CoverCrop } from "@/lib/books/cover-shared";
import {
  getBookEdition,
  getDefaultLayoutProfile,
  type LayoutProfileSummary,
  type TemplateSummary,
} from "./profiles";

/** Plantilla con la decoración que haya elegido la edición. */
function effectiveTemplateOf(
  edition: { template: TemplateSummary | null; settings: unknown } | null,
): TemplateSummary | null {
  if (!edition?.template) {
    return null;
  }

  return {
    ...edition.template,
    config: applyEditionDecoration(
      edition.template.config,
      decorationFromSettings(edition.settings),
    ),
  };
}

/**
 * Vista previa paginada.
 *
 * Toma el manuscrito del libro, la geometría del perfil de página y la
 * tipografía de la plantilla, y devuelve las páginas compuestas con los
 * problemas de composición detectados.
 */

export interface PreviewPage extends LaidOutPage {
  /** Encabezado ya resuelto con los marcadores de la plantilla. */
  runningHead: string | null;
  /** Posiciones de línea medidas con la misma fuente que el PDF. */
  drawnLines: PreviewLineDrawing[];
}

/** Entrada del índice (marcadores) que también llevará el PDF exportado. */
export interface PreviewOutlineItem {
  title: string;
  /** Página, empezando en cero. */
  pageIndex: number;
}

/** Portada que abre el archivo, con el recorte elegido por el autor. */
export interface PreviewCover {
  url: string;
  alt: string;
  crop: CoverCrop;
  /** Tamaño del archivo, si se conoce: da la proporción de la hoja. */
  width: number | null;
  height: number | null;
}

export interface PreviewResult {
  /** Si la edición se compone con Garamond. */
  garamond: boolean;
  pageCount: number;
  pages: PreviewPage[];
  diagnostics: LayoutDiagnostic[];
  profile: LayoutProfileSummary;
  template: TemplateSummary | null;
  typography: TypographyConfig;
  /** Índice del libro: las secciones visibles, con su página. */
  outline: PreviewOutlineItem[];
  /** Portada que abre el archivo, si el libro tiene una. */
  cover: PreviewCover | null;
  /** Si la composición incluye la inicial capitular, como el PDF. */
  dropCaps: boolean;
  /** Líneas de cuerpo que ocupa la inicial (2 o 3). */
  dropCapLines: DropCapLines;
  /** Secciones que se han compuesto. */
  sectionCount: number;
  /** Palabras del manuscrito. */
  wordCount: number;
  /** Si no hay edición, se ha usado el perfil predeterminado del estudio. */
  usingDefaultProfile: boolean;
  /**
   * `true` si la composición se ha calculado con las métricas reales de la
   * fuente. Si es `false`, la paginación es aproximada.
   */
  realMetrics: boolean;
  /** Convergencia del índice y folios que no coinciden con su sección. */
  toc: TocStability;
}

/** Secciones del libro con su contenido, en orden de lectura. */
async function readPreviewSections(
  session: SessionContext,
  bookId: string,
): Promise<PreviewSection[]> {
  const sections = await prisma.bookSection.findMany({
    where: {
      bookId,
      deletedAt: null,
      book: { workspaceId: session.workspace.id, deletedAt: null },
    },
    orderBy: [{ sortOrder: "asc" }, { title: "asc" }, { id: "asc" }],
    select: {
      id: true,
      title: true,
      type: true,
      content: true,
      parentId: true,
      sortOrder: true,
      startOnOddPage: true,
      pageBreakBefore: true,
      includeInExport: true,
      showInToc: true,
      showTitle: true,
      showSectionType: true,
      showSectionNumber: true,
    },
  });

  // Una sección excluida del libro no se compone: la vista previa tiene que
  // parecerse al PDF, que tampoco la incluye.
  return seccionesExportables(editorialOrder(sections)).map((section) => ({
    id: section.id,
    title: section.title,
    type: section.type,
    content: section.content,
    isChapter: isChapterType(section.type),
    startOnOddPage: section.startOnOddPage,
    pageBreakBefore: section.pageBreakBefore,
    includeInExport: section.includeInExport,
    showInToc: section.showInToc,
    showTitle: section.showTitle,
    showSectionType: section.showSectionType,
    showSectionNumber: section.showSectionNumber,
  }));
}

// Caché limitada a la petición de render: nunca comparte datos entre usuarios.
export const loadPreviewSections = cache(readPreviewSections);
export const loadPreviewEdition = cache(getBookEdition);
const previewDefaultProfile = cache(getDefaultLayoutProfile);
export const loadPreviewCover = cache(getBookCover);
const previewBookTitle = cache(
  async (session: SessionContext, bookId: string) =>
    (
      await prisma.book.findFirst({
        where: { id: bookId, workspaceId: session.workspace.id },
        select: { title: true },
      })
    )?.title ?? "",
);

/** Opciones de composición de la vista previa. */
export interface PreviewOptions {
  trial?: { profile: LayoutProfileSummary; template: TemplateSummary; settings: unknown };
  group?: string;
  bookTitle?: string;
  tocOnly?: boolean;
  /** Interior de imprenta: sin la portada, que se imprime aparte. */
  interior?: boolean;
  /** Compone la inicial capitular del primer párrafo, como el PDF. */
  dropCaps?: boolean;
  matterOverride?: BookMatter;
}

/**
 * Compone la vista previa de un libro.
 *
 * Devuelve `null` cuando el libro no tiene perfil de página: sin geometría
 * no hay maqueta que enseñar.
 */
export async function buildPreview(
  session: SessionContext,
  bookId: string,
  options: PreviewOptions = {},
): Promise<PreviewResult | null> {
  const [persisted, original, savedCover, tituloLibro] = await Promise.all([
    loadPreviewEdition(session, bookId),
    loadPreviewSections(session, bookId),
    loadPreviewCover(session, bookId),
    options.bookTitle ?? previewBookTitle(session, bookId),
  ]);
  const cover = options.interior ? null : savedCover;
  const edition = options.trial ?? persisted;
  const profile = edition?.profile ?? (await previewDefaultProfile(session));

  if (!profile) {
    return null;
  }

  const [fuentes, baseMatter] = await Promise.all([
    loadPdfFonts(edition?.template?.config.serifFace === "garamond"),
    options.matterOverride ?? loadBookMatter(session, bookId, original),
  ]);
  const {
    sections,
    matter,
    diagnostics: review,
  } = prepareBookLayout(
    original,
    baseMatter ? await attachMatterLogo(baseMatter) : null,
    options.trial ? studioOptions(options.trial.settings).omitRepeatedChapters : undefined,
  );

  // La inicial es una decisión persistida de la edición. La opción explícita
  // solo permite previsualizar un estado sin guardarlo (pruebas y galerías).
  const dropCaps = options.dropCaps ?? matter?.dropCap.enabled ?? false;
  const dropCapLines: DropCapLines = matter?.dropCap.lines ?? 3;

  // La tipografía de la plantilla prima sobre la del perfil: la plantilla
  // describe el estilo editorial y el perfil la geometría.
  const typography = edition?.template
    ? withTypographyDefaults(edition.template.config.typography)
    : withTypographyDefaults(profile.typography);
  const effectiveTemplate = edition?.template
    ? {
        ...edition.template,
        config: applyEditionDecoration(
          edition.template.config,
          decorationFromSettings(edition.settings),
        ),
      }
    : null;

  // La misma métrica que usa el PDF: si las fuentes están disponibles, la
  // vista previa y el archivo salen con los mismos cortes de línea.

  const geometry = {
    ...pageGeometryFromProfile(profile),
    physicalPageOffset: cover ? 1 : 0,
    firstPageNumber:
      cover && ["TITLE_PAGE", "HALF_TITLE"].includes(sections[0]?.type ?? "") ? 2 : 1,
    pageNumbering: { style: effectiveTemplate?.config.pageNumbering ?? "arabic" },
  };
  const crossReferences = {
    numbering: geometry.pageNumbering.style,
    pageMap: new Map<string, number>(),
    titles: sectionDisplayTitles(sections),
  };
  let blocks: LayoutBlock[] = [];
  const compose = (
    front: readonly MatterLayout[],
    back: readonly MatterLayout[],
  ): LayoutBlock[] => {
    blocks = bookToBlocks(sectionsForMatter(sections, matter), {
      reuseSection: reuse.sectionsFor(crossReferences),
      overrides: effectiveTemplate?.config.overrides,
      ornament: effectiveTemplate?.config.ornament,
      explicitLeading: effectiveTemplate?.config.explicitLeading ?? false,
      preservePdfSpacing:
        effectiveTemplate?.config.preservePdfSpacing ??
        effectiveTemplate?.config.serifFace === "garamond",
      dropCaps,
      dropCapLines,
      crossReferences,
      ...(matter?.dropCap?.overrides ? { dropCapOverrides: matter.dropCap.overrides } : {}),
      frontMatter: front,
      backMatter: back,
      ...(matter?.dedication ? { dedication: matter.dedication } : {}),
      contentHeightMm: textBlockSize(geometry).heightMm,
      ...(effectiveTemplate?.config.sectionMasters
        ? { sectionMasters: effectiveTemplate.config.sectionMasters }
        : {}),
    });

    return blocks;
  };

  // Primera pasada: materias sin páginas. Después se estabiliza el índice,
  // porque sus propias páginas desplazan el cuerpo que numera.
  const scope = JSON.stringify([
    session.workspace.id,
    session.user.id,
    bookId,
    !!fuentes,
    effectiveTemplate?.config.serifFace,
  ]);
  const reuse = previewCache(scope);
  const { stabilized, wordCount } = await reuse.book(
    [sections, matter, geometry, typography, effectiveTemplate, dropCaps, dropCapLines],
    async () => {
      const stabilized = await runCooperatively(() =>
        stabilizeSteps({
          reuseLines: reuse.lines,
          matter,
          geometry,
          typography,
          ...(fuentes?.measure ? { measure: fuentes.measure } : {}),
          ...(effectiveTemplate?.config.pageMasters
            ? { masters: effectiveTemplate.config.pageMasters }
            : {}),
          references: crossReferences,
          compose,
        }),
      );
      return {
        stabilized,
        wordCount: blocks.reduce(
          (total, block) => total + (block.text.match(/\S+/gu)?.length ?? 0),
          0,
        ),
      };
    },
  );
  const { composition: result, stability } = stabilized;
  // Componer todo conserva los folios del PDF. Dibujar solo las hojas pedidas
  // evita medir y serializar líneas que el lector todavía no va a ver.
  const coverShift = cover ? 1 : 0;
  const pageCount = result.pages.length + coverShift;
  const { start, end } = previewWindow(pageCount, options.group);
  const pages = toPreviewPages(
    result,
    profile,
    effectiveTemplate,
    tituloLibro,
    fuentes?.measure,
    options.tocOnly
      ? (page) => page.blocks.some((block) => block.sectionId === "matter-toc")
      : options.group !== undefined
        ? (_, i) => i + coverShift >= start && i + coverShift < end
        : undefined,
  );

  // El índice que se enseña aquí es el mismo que llevarán los marcadores del
  // PDF exportado: una sola historia entre pantalla y archivo.
  const outline = outlineFromPages(result.pages, sections).map((item) => ({
    ...item,
    pageIndex: item.pageIndex + coverShift,
  }));

  const legalDiagnostics: LayoutDiagnostic[] = legalPageErrors(matter).map((message) => ({
    code: "LEGAL_PAGE_INVALID",
    severity: "error",
    message,
    sectionId: "matter-copyright",
  }));
  const logoDiagnostics: LayoutDiagnostic[] =
    matter?.legal?.logoUrl && !matter.logoImage
      ? [
          {
            code: "MATTER_LOGO_OMITIDO",
            severity: "warning",
            message: "El logotipo editorial no se pudo resolver y se ha omitido.",
            sectionId: "matter-copyright",
          },
        ]
      : [];

  return {
    pages,
    pageCount,
    diagnostics: [
      ...review.map((d) => {
        const affected = result.pages.filter((p) =>
          p.blocks.some((b) => b.sectionId === d.sectionId),
        );
        const page = d.severity === "warning" ? affected[0] : affected.at(-1);
        return page ? { ...d, page: page.index + coverShift } : d;
      }),
      ...result.diagnostics.map((d) =>
        d.page && coverShift ? { ...d, page: d.page + coverShift } : d,
      ),
      ...result.pages.flatMap((page) =>
        page.blocks.flatMap((block): LayoutDiagnostic[] => {
          const box = block.imageLayout;
          const image = block.image;
          if (!box || !image?.widthPx || !image.heightPx) return [];
          const ppi = Math.round(
            Math.min(image.widthPx / box.widthMm, image.heightPx / box.heightMm) * 25.4,
          );
          return ppi < 150
            ? [
                {
                  code: "LOW_IMAGE_RESOLUTION",
                  severity: "warning",
                  page: page.index + coverShift,
                  blockId: block.id,
                  message: `La imagen tiene ${ppi} ppp al tamaño elegido. Para imprimir, reduce su tamaño o usa un original de mayor resolución.`,
                },
              ]
            : [];
        }),
      ),
      ...tocDiagnostics(stability),
      ...legalDiagnostics,
      ...logoDiagnostics,
    ],
    toc: stability,
    profile,
    template: effectiveTemplate,
    typography,
    outline,
    cover: cover
      ? {
          url: cover.url,
          alt: `Portada de ${tituloLibro || "el libro"}`,
          crop: cover.crop,
          width: cover.width,
          height: cover.height,
        }
      : null,
    dropCaps,
    dropCapLines,
    sectionCount: sections.length,
    wordCount,
    garamond: effectiveTemplate?.config.serifFace === "garamond",
    usingDefaultProfile: !edition?.profile,
    realMetrics: Boolean(fuentes),
  };
}

/** Lo mínimo que necesita una miniatura: páginas ya compuestas con su hoja. */
export interface MatterPreview {
  /** Si el libro se compone con Garamond: la hoja tiene que dibujarse con ella. */
  garamond: boolean;
  pages: PreviewPage[];
  profile: LayoutProfileSummary;
  typography: TypographyConfig;
  diagnostics: LayoutDiagnostic[];
}

function toPreviewPages(
  result: PaginationResult,
  profile: LayoutProfileSummary,
  template: TemplateSummary | null,
  bookTitle: string,
  measure?: MeasureText,
  include?: (page: LaidOutPage, index: number) => boolean,
): PreviewPage[] {
  const visible = include ? result.pages.filter(include) : result.pages;
  const decorated = resolvePageDecorations(visible, template?.config ?? null, {
    firstPage: result.pages[0],
    bookTitle,
    pageCount: result.pages.length,
    showPageNumbers: profile.showPageNumbers,
  });
  return decorated.map((page) => {
    const frame = page.frame ?? profile;
    const interior = profile.mirrorMargins ? page.side === "recto" : true;
    const leftMm = interior ? frame.marginInnerMm + frame.gutterMm : frame.marginOuterMm;

    return {
      ...page,
      drawnLines: previewLineDrawings(
        page,
        frame.pageWidthMm - frame.marginInnerMm - frame.marginOuterMm - frame.gutterMm,
        leftMm,
        measure,
        frame.marginTopMm,
      ),
    };
  });
}

/**
 * Compone solo la página legal, sin paginar el libro.
 *
 * La galería necesita ver la hoja con los datos reales, pero no que el cuerpo
 * entero se componga por cada plantilla o cada tecla. Esta ruta usa la misma
 * geometría y tipografía que la vista previa completa y no lee el manuscrito.
 */
export async function buildLegalMatterPreview(
  session: SessionContext,
  bookId: string,
  legal: LegalPageInput,
  mode: "print" | "digital" = "print",
): Promise<MatterPreview | null> {
  const edition = await loadPreviewEdition(session, bookId);
  const profile = edition?.profile ?? (await previewDefaultProfile(session));

  if (!profile) {
    return null;
  }

  const typography = edition?.template
    ? withTypographyDefaults(edition.template.config.typography)
    : withTypographyDefaults(profile.typography);
  const fuentes = await loadPdfFonts(edition?.template?.config.serifFace === "garamond");
  const cover = await loadPreviewCover(session, bookId);
  const geometry = { ...pageGeometryFromProfile(profile), physicalPageOffset: cover ? 1 : 0 };
  const composed = buildLegalPage(legal, { mode });
  const logo = await loadMatterLogo(legal.logoUrl);
  const blocks = legalPageToBlocks(
    // La galería enseña también las plantillas incompletas y sus avisos.
    { ...composed, ready: true },
    {
      id: "matter-copyright",
      sectionTitle: "Créditos",
      pageBreakBefore: true,
      ...(logo ? { resolveImage: (src: string) => (src === logo.src ? logo : null) } : {}),
    },
  );
  const result = paginate(blocks, geometry, typography, fuentes?.measure);
  const bookTitle = await previewBookTitle(session, bookId);

  return {
    pages: toPreviewPages(
      result,
      profile,
      effectiveTemplateOf(edition),
      bookTitle,
      fuentes?.measure,
    ),
    profile,
    typography,
    diagnostics: result.diagnostics,
    garamond: edition?.template?.config.serifFace === "garamond",
  };
}

/**
 * Compone solo un capítulo, para enseñar el efecto de la inicial.
 *
 * No se pagina el libro entero ni se insertan páginas en blanco para forzar
 * el recto: el editor quiere ver la página del capítulo, no la hoja vacía que
 * la precede en el archivo final.
 */
export async function buildChapterPreview(
  session: SessionContext,
  bookId: string,
  sectionId: string,
  options: {
    dropCaps: boolean;
    dropCapLines: DropCapLines;
    dropCapOverrides?: Record<string, { enabled: boolean; lines: DropCapLines }>;
  },
): Promise<MatterPreview | null> {
  const sections = await loadPreviewSections(session, bookId);
  const section = sections.find((item) => item.id === sectionId && item.isChapter);

  if (!section) {
    return null;
  }

  const edition = await loadPreviewEdition(session, bookId);
  const profile = edition?.profile ?? (await previewDefaultProfile(session));

  if (!profile) {
    return null;
  }

  const typography = edition?.template
    ? withTypographyDefaults(edition.template.config.typography)
    : withTypographyDefaults(profile.typography);
  const fuentes = await loadPdfFonts(edition?.template?.config.serifFace === "garamond");
  const cover = await loadPreviewCover(session, bookId);
  const geometry = {
    ...pageGeometryFromProfile(profile),
    chapterStartsRecto: false,
    physicalPageOffset: cover ? 1 : 0,
  };
  // Los mismos ajustes que el libro: si no, la hoja de muestra enseñaba un
  // título o un interlineado que la vista previa y el PDF no tienen.
  const config = effectiveTemplateOf(edition)?.config;
  const blocks = bookToBlocks([section], {
    overrides: config?.overrides,
    ornament: config?.ornament,
    explicitLeading: config?.explicitLeading ?? false,
    preservePdfSpacing: config?.preservePdfSpacing ?? config?.serifFace === "garamond",
    dropCaps: options.dropCaps,
    dropCapLines: options.dropCapLines,
    ...(options.dropCapOverrides ? { dropCapOverrides: options.dropCapOverrides } : {}),
    contentHeightMm: textBlockSize(geometry).heightMm,
  });
  const result = paginate(blocks, geometry, typography, fuentes?.measure);
  const bookTitle = await previewBookTitle(session, bookId);

  return {
    pages: toPreviewPages(
      result,
      profile,
      effectiveTemplateOf(edition),
      bookTitle,
      fuentes?.measure,
    ),
    profile,
    typography,
    diagnostics: result.diagnostics,
    garamond: edition?.template?.config.serifFace === "garamond",
  };
}
