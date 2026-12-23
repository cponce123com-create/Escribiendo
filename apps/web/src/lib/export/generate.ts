import "server-only";
import { buildLegalPage, buildTocEntries } from "@escribiendo/templates";
import { createHash } from "node:crypto";
import {
  prepareImageAsset,
  buildDocx,
  buildEpub,
  buildHtml,
  buildMarkdown,
  buildPdfSteps,
  buildPlainText,
  type ExportChapter,
  type ExportBlock,
  type ExportImage,
  type ExportDocumentModel,
  type ExportImageMap,
  type ImageTarget,
} from "@escribiendo/export-engine";
import {
  pageGeometryFromProfile,
  textBlockSize,
  withTypographyDefaults,
  type DropCapLines,
} from "@escribiendo/editorial-engine";
import { getBookEdition, getDefaultLayoutProfile } from "@/lib/layout/profiles";
import { prepareBookLayout } from "@/lib/layout/editorial-review";
import { sectionDisplayTitles } from "@/lib/layout/section-title";
import { prisma } from "@/lib/db";
import {
  sectionToBlocks as layoutSectionToBlocks,
  bookToBlocks,
  isChapterType,
  type MatterLayout,
} from "@/lib/layout/blocks";
import {
  sectionsForMatter,
  EMPTY_MATTER,
  assertLegalReady,
  composeMatter,
  type BookMatter,
} from "@/lib/editorial/book-matter";
import { runCooperatively } from "@/lib/layout/cooperative";
import { assertTocReliable, stabilizeSteps } from "@/lib/editorial/toc-stabilization";
import type { SessionContext } from "@/lib/auth/session";
import type { ExportSection } from "./manuscript";
import { editorialSections } from "../editorial/title-page";
import { sectionToBlocks } from "./manuscript";
import { imageProblems, type ImageProblem } from "@/lib/editorial/image-problems";
import { loadExportImages } from "./images";
import { isImportedJpeg } from "../layout/image";
import { loadPdfFonts } from "./fonts";
import { toPdfPages, type PdfLayoutProfile } from "./pdf-layout";
import { outlineFromPages } from "./pdf-pages";
import { chaptersForReflowableFormats } from "./chapter-titles";
import { coverSheet } from "./cover-placement";
import type { RunningHeadTemplate } from "@/lib/layout/running-heads";
import { applyEditionDecoration, decorationFromSettings } from "@/lib/layout/decoration";
import { AppError } from "@/lib/errors";

/**
 * Generación de los archivos de exportación.
 *
 * El PDF se compone con el mismo motor de paginación que la vista previa, de
 * modo que el archivo y lo que se ve en pantalla cuentan las mismas páginas.
 * El EPUB y el DOCX no dependen de la maqueta: son formatos reflowables.
 */

export type ExportFormat =
  "PDF_DIGITAL" | "PDF_PRINT" | "EPUB3" | "DOCX" | "MARKDOWN" | "HTML" | "TXT";

export interface ExportMetadata {
  /** Tamaño del archivo, en bytes. */
  bytes: number;
  /** Huella del contenido, para comprobar que la descarga es la esperada. */
  sha256: string;
  /** Páginas, en los formatos paginados. */
  pageCount: number | null;
  wordCount: number;
  sectionCount: number;
  /** Momento de la generación, en ISO. */
  generatedAt: string;
  /** Si la composición se ha estimado sin métricas reales de la fuente. */
  estimatedPagination: boolean;
  /**
   * Caracteres que el archivo no ha podido representar, si los hay. No se
   * pierde nada en silencio: se avisa.
   */
  caracteresPerdidos: string[];
  /** Imágenes que se han incorporado al archivo. */
  imagenesIncrustadas: number;
  /** Imágenes que no se han podido resolver y quedan marcadas o como texto. */
  imagenesOmitidas: number;
  /** Imágenes que faltan, con su sección y el motivo. */
  imagenesConProblema?: ImageProblem[];
  /** Fuentes TrueType incrustadas en el PDF. */
  fuentesIncrustadas: number;
  /** Fuentes que no se han podido interpretar y han caído a Times. */
  fuentesOmitidas: number;
}

export interface GeneratedFile {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  metadata: ExportMetadata;
}

export interface GenerateInput {
  format: ExportFormat;
  title: string;
  author: string;
  sections: ExportSection[];
  /** Perfil de página; necesario para el PDF. */
  profile: PdfLayoutProfile | null;
  typography: unknown;
  /** Encabezados de página guardados en la plantilla editorial. */
  runningHeadTemplate?: RunningHeadTemplate | null;
  /** Título del libro usado para resolver `{libro}` en el encabezado. */
  bookTitle?: string;
  /** Activa una inicial capitular en el primer párrafo de cada capítulo. */
  dropCaps?: boolean;
  /** Líneas de cuerpo que ocupa la inicial (2 o 3; por defecto, 3). */
  dropCapLines?: DropCapLines;
  /** Imágenes ya resueltas, para pruebas o para una exportación reproducible. */
  images?: ExportImageMap;
  /** Portada del libro, cuando existe. */
  cover?: ExportImage;
  /** Materias editoriales ya cargadas; el índice se numera con las páginas reales. */
  matter?: BookMatter | null;
  /** Fecha de creación del documento; fija el resultado para que sea reproducible. */
  createdAt: Date;
  /** El PDF de imprenta lleva sangrado y marcas de corte. */
  printMarks?: boolean;
  /** Términos del glosario, para el tooltip de las marcas en HTML y EPUB. */
  glossary?: readonly { term: string; definition: string }[];
}

/** Extensión y tipo de cada formato. */
const FORMAT_INFO: Record<ExportFormat, { extension: string; mimeType: string }> = {
  PDF_DIGITAL: { extension: "pdf", mimeType: "application/pdf" },
  PDF_PRINT: { extension: "pdf", mimeType: "application/pdf" },
  EPUB3: { extension: "epub", mimeType: "application/epub+zip" },
  DOCX: {
    extension: "docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
  MARKDOWN: { extension: "md", mimeType: "text/markdown; charset=utf-8" },
  HTML: { extension: "html", mimeType: "text/html; charset=utf-8" },
  TXT: { extension: "txt", mimeType: "text/plain; charset=utf-8" },
};

/** A partir de este lado se pide a Cloudinary una copia reducida. */
const LARGE_IMAGE_PX = 2_400;
const pixelsAt300 = (mm: number): number => Math.ceil((mm / 25.4) * 300);
/** El aviso enumera las imágenes que faltan sin inflar la fila del trabajo. */
const MAX_REPORTED_IMAGES = 50;

/** Sangrado mínimo cuando se piden marcas de corte. */
const PRINT_BLEED_MM = 3;

/** Nombre de archivo seguro a partir del título. */
export function fileNameFor(title: string, format: ExportFormat): string {
  const base = title
    .normalize("NFD")
    .replace(/[̀-ͯ]/gu, "")
    .replace(/[^a-zA-Z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .toLowerCase()
    .slice(0, 80);

  return `${base || "libro"}.${FORMAT_INFO[format].extension}`;
}

/** Genera el archivo en el formato pedido. */
export async function generateFile(request: GenerateInput): Promise<GeneratedFile> {
  // El interior de imprenta va sin portada: se imprime aparte, en otro papel.
  // Si contara como primera página, al retirarla quedarían invertidos los
  // márgenes de encuadernación de todo el libro.
  const input: GenerateInput =
    request.format === "PDF_PRINT" ? { ...request, cover: undefined } : request;
  // Una página legal habilitada pero inválida no puede omitirse en silencio:
  // se detiene la exportación y el editor ve qué campo corregir.
  assertLegalReady(input.matter ?? null);

  const info = FORMAT_INFO[input.format];
  // Proyectar la edición antes de contar y resolver imágenes. Solo el PDF
  // y la vista previa emplean las reglas propias de la página impresa.
  const prepared =
    input.format === "PDF_DIGITAL" || input.format === "PDF_PRINT"
      ? prepareBookLayout(
          input.sections.map((section) => ({ ...section, isChapter: isChapterType(section.type) })),
          input.matter ?? null,
        )
      : null;
  const footnoteCounter = { next: 1 };
  const sectionBlocks = (prepared?.sections ?? editorialSections(input.sections)).map((section) =>
    sectionToBlocks(section, footnoteCounter),
  );
  const wordCount = sectionBlocks.reduce(
    (total, blocks) =>
      total + blocks.reduce((sum, block) => sum + (block.text.match(/\S+/gu)?.length ?? 0), 0),
    0,
  );

  const sources: string[] = [];
  if (input.cover?.src) {
    sources.push(input.cover.src);
  }
  const legal = prepared?.matter ?? input.matter;
  const legalEnabled =
    legal?.legal &&
    legal.legalPageMode !== "DISABLED" &&
    legal.legalPageMode !== "MANUAL" &&
    (!legal.hasCopyrightSection || legal.legalPageMode === "TEMPLATE");
  const legalLogoUrl = legalEnabled
    ? (legal.frozenLegal ?? buildLegalPage(legal.legal!, { mode: legal.legalMode })).blocks
        .find((block) => block.role === "logo")
        ?.text.trim()
    : undefined;
  if (legalLogoUrl) {
    sources.push(legalLogoUrl);
  }
  sources.push(
    ...sectionBlocks.flatMap((blocks) =>
      blocks.flatMap((block) => (block.image?.src ? [block.image.src] : [])),
    ),
  );
  const isTextFormat =
    input.format === "MARKDOWN" || input.format === "HTML" || input.format === "TXT";
  const target: ImageTarget =
    input.format === "EPUB3" ? "epub" : input.format === "DOCX" ? "docx" : "pdf";
  // Los formatos de texto conservan la referencia de la imagen, no sus bytes:
  // no se descarga ninguna imagen para exportar Markdown, HTML o texto.
  // Los JPEG importados se preparan en memoria. Las fuentes
  // de las imágenes del manuscrito mantienen su lista de orígenes permitidos.
  const provided = new Map(input.images);
  const coverSrc = input.cover?.src;
  const prefix = "data:image/jpeg;base64,";
  if (!isTextFormat && coverSrc?.startsWith(prefix) && coverSrc.length <= 524288 + prefix.length) {
    const bytes = Buffer.from(coverSrc.slice(prefix.length), "base64");
    if (bytes[0] === 255 && bytes[1] === 216) {
      const asset = await prepareImageAsset(bytes, target);
      if (asset) provided.set(coverSrc, asset);
    }
  }
  if (!isTextFormat) {
    let remaining = 4 * 1024 * 1024;
    for (const src of new Set(sources)) {
      if (!isImportedJpeg(src) || provided.has(src) || src.length > remaining) continue;
      remaining -= src.length;
      const asset = await prepareImageAsset(
        Buffer.from(src.slice(prefix.length), "base64"),
        target,
      );
      if (asset) provided.set(src, asset);
    }
  }
  const large = new Set(
    sectionBlocks.flatMap((blocks) =>
      blocks.flatMap(({ image }) =>
        image?.src && Math.max(image.widthPx ?? 0, image.heightPx ?? 0) > LARGE_IMAGE_PX
          ? [image.src]
          : [],
      ),
    ),
  );
  if (input.cover?.src) large.add(input.cover.src);
  const loadedImages = await loadExportImages({
    sources: isTextFormat ? [] : sources,
    target,
    provided,
    large,
    ...(input.cover?.src ? { fullSize: input.cover.src } : {}),
    // Más de 300 ppp a página completa no se aprecia en papel y duplica la
    // memoria que necesita el servidor para componer el PDF.
    ...(target === "pdf" && input.profile
      ? {
          box: {
            width: pixelsAt300(input.profile.pageWidthMm),
            height: pixelsAt300(input.profile.pageHeightMm),
          },
        }
      : {}),
  });
  const imagenesConProblema = imageProblems(input.sections, loadedImages.failures)
    // Markdown y HTML guardan la dirección: una imagen de otra web sí se conserva.
    .filter((problem) => !isTextFormat || problem.reason !== "externa")
    .slice(0, MAX_REPORTED_IMAGES);
  const logoAsset = legalLogoUrl ? loadedImages.assets.get(legalLogoUrl) : undefined;
  if (legalLogoUrl && !isTextFormat && !logoAsset) {
    throw new AppError(
      "SERVICE_UNAVAILABLE",
      "No se pudo recuperar el logotipo de la página legal. Comprueba que siga disponible y vuelve a exportar.",
      503,
    );
  }
  const matter = legal
    ? {
        ...legal,
        ...(legalLogoUrl && (logoAsset || isTextFormat)
          ? {
              logoImage: {
                src: legalLogoUrl,
                alt: "Logotipo editorial",
                ...(logoAsset ? { widthPx: logoAsset.width, heightPx: logoAsset.height } : {}),
                widthPercent: 25,
                alignment: "center" as const,
              },
            }
          : {}),
      }
    : null;
  const imageOccurrences = sectionBlocks.reduce(
    (total, blocks) =>
      total + blocks.filter((block) => block.kind === "image" && block.image?.src).length,
    0,
  );
  const embeddedOccurrences = sectionBlocks.reduce(
    (total, blocks) =>
      total +
      blocks.filter(
        (block) =>
          block.kind === "image" &&
          block.image?.src !== undefined &&
          loadedImages.assets.has(block.image.src),
      ).length,
    0,
  );

  let bytes: Uint8Array;
  let pageCount: number | null = null;
  let caracteresPerdidos: string[] = [];
  let imagenesIncrustadas = embeddedOccurrences;
  // HTML y Markdown conservan referencias; TXT sí reemplaza imágenes por texto.
  let imagenesOmitidas =
    input.format === "HTML" || input.format === "MARKDOWN"
      ? 0
      : Math.max(0, imageOccurrences - embeddedOccurrences);
  let estimatedPagination = false;
  let fuentesIncrustadas = 0;
  if (!isTextFormat && input.cover?.src && !loadedImages.assets.has(input.cover.src)) {
    throw new AppError(
      "CONFLICT",
      "No se pudo recuperar la portada de esta exportación. El archivo no se generará sin ella.",
    );
  }

  let fuentesOmitidas = 0;

  if (prepared) {
    if (!input.profile) {
      throw new AppError(
        "CONFLICT",
        "El libro necesita una plantilla de maquetación para exportar a PDF. Configúrala antes de exportar.",
      );
    }

    const typography = withTypographyDefaults(input.typography);
    // La maqueta del PDF es la misma que la de la vista previa: si aquí se
    // ignorara el salto de página o la apertura en recto, los dos archivos
    // dirían cosas distintas.
    const previewSections = prepared.sections;
    const geometry = {
      ...pageGeometryFromProfile(input.profile),
      physicalPageOffset: input.cover ? 1 : 0,
      firstPageNumber:
        input.cover && ["TITLE_PAGE", "HALF_TITLE"].includes(previewSections[0]?.type ?? "")
          ? 2
          : 1,
      pageNumbering: { style: input.runningHeadTemplate?.pageNumbering ?? "arabic" },
    };
    const crossReferences = {
      numbering: geometry.pageNumbering.style,
      pageMap: new Map<string, number>(),
      titles: sectionDisplayTitles(previewSections),
    };
    const compose = (front: readonly MatterLayout[], back: readonly MatterLayout[]) =>
      bookToBlocks(sectionsForMatter(previewSections, matter), {
        overrides: input.runningHeadTemplate?.overrides,
        ornament: input.runningHeadTemplate?.ornament,
        explicitLeading: input.runningHeadTemplate?.explicitLeading ?? false,
        preservePdfSpacing:
          input.runningHeadTemplate?.preservePdfSpacing ??
          input.runningHeadTemplate?.serifFace === "garamond",
        crossReferences,
        dropCaps: input.dropCaps === true,
        ...(input.dropCapLines ? { dropCapLines: input.dropCapLines } : {}),
        ...(matter?.dropCap?.overrides ? { dropCapOverrides: matter.dropCap.overrides } : {}),
        frontMatter: front,
        backMatter: back,
        ...(matter?.dedication ? { dedication: matter.dedication } : {}),
        contentHeightMm: textBlockSize(geometry).heightMm,
        ...(input.runningHeadTemplate?.sectionMasters
          ? { sectionMasters: input.runningHeadTemplate.sectionMasters }
          : {}),
      });
    const pdfFonts = await loadPdfFonts(input.runningHeadTemplate?.serifFace === "garamond");
    const measure = pdfFonts?.measure;
    estimatedPagination = !pdfFonts;
    const { composition, stability } = await runCooperatively(() =>
      stabilizeSteps({
        matter,
        geometry,
        typography,
        ...(measure ? { measure } : {}),
        ...(input.runningHeadTemplate?.pageMasters
          ? { masters: input.runningHeadTemplate.pageMasters }
          : {}),
        references: crossReferences,
        compose,
      }),
    );

    assertTocReliable(stability);
    const pdfComposition = toPdfPages(
      composition.pages,
      input.profile,
      typography,
      loadedImages.assets,
      measure,
      input.runningHeadTemplate,
      input.bookTitle ?? input.title,
      input.format === "PDF_PRINT" ? null : input.cover?.src ? 1 : 0,
    );
    // Las plataformas de impresión bajo demanda piden la hoja a su tamaño
    // final; las marcas y el sangrado se añaden solo cuando se solicitan.
    const marks = input.format === "PDF_PRINT" && input.printMarks === true;
    const pdfPages =
      input.format === "PDF_PRINT"
        ? pdfComposition.pdfPages.map((page) => ({
            ...page,
            bleedMm: marks ? Math.max(PRINT_BLEED_MM, page.bleedMm ?? 0) : 0,
            cropMarks: marks,
          }))
        : pdfComposition.pdfPages;

    const cover = input.cover;
    const coverAsset = cover?.src ? loadedImages.assets.get(cover.src) : undefined;
    if (coverAsset) {
      const sheet = coverSheet(
        input.profile.pageWidthMm,
        input.profile.pageHeightMm,
        coverAsset.width,
        coverAsset.height,
        cover?.crop,
      );

      pdfPages.unshift({
        widthMm: sheet.widthMm,
        heightMm: sheet.heightMm,
        runs: [],
        images: [
          {
            topMm: sheet.image.topMm,
            xMm: sheet.image.xMm,
            widthMm: sheet.image.widthMm,
            heightMm: sheet.image.heightMm,
            data: coverAsset.data,
            pixelWidth: coverAsset.width,
            pixelHeight: coverAsset.height,
            alt: cover?.alt ?? `Portada de ${input.title}`,
          },
        ],
      });
    }

    pageCount = pdfPages.length;

    // Marcadores del PDF: se calculan sobre las páginas del motor y se
    // desplazan si la portada ocupa la primera página. Así el índice del
    // archivo apunta a la página real, no a la del motor.
    const outline = outlineFromPages(composition.pages, previewSections).map((item) => ({
      ...item,
      pageIndex: item.pageIndex + (coverAsset ? 1 : 0),
    }));

    const pdf = await runCooperatively(() =>
      buildPdfSteps({
        title: input.title,
        author: input.author,
        subject: input.format === "PDF_PRINT" ? "Documento para imprenta" : "Documento digital",
        createdAt: input.createdAt,
        tagged: input.format === "PDF_DIGITAL",
        language: "es",
        ...(outline.length > 0 ? { outline } : {}),
        pages: pdfPages,
        ...(pdfFonts
          ? {
              fonts: pdfFonts.programs,
              // El refuerzo del trazo es para el papel: en pantalla los lectores
              // lo redondean a un píxel entero y el cuerpo parece negrita.
              serifStrokeEm:
                input.format === "PDF_PRINT" ? (input.runningHeadTemplate?.serifStrokeEm ?? 0) : 0,
            }
          : {}),
      }),
    );

    bytes = pdf.bytes;
    caracteresPerdidos = pdf.caracteresPerdidos;
    imagenesIncrustadas = pdf.imagenesIncrustadas;
    imagenesOmitidas = pdf.imagenesOmitidas;
    fuentesIncrustadas = pdf.fuentesIncrustadas;
    fuentesOmitidas = pdf.fuentesOmitidas;
  } else {
    const reflowSections = sectionsForMatter(input.sections, matter);
    const reflowBlocks = reflowSections.map((section) => {
      const blocks =
        sectionBlocks[input.sections.findIndex((item) => item.id === section.id)] ?? [];
      const layoutBlocks = layoutSectionToBlocks({
        ...section,
        isChapter: isChapterType(section.type),
      });
      const headingIds = new Map<string, string[]>();
      for (const block of layoutBlocks) {
        if (block.kind.startsWith("heading")) {
          const ids = headingIds.get(block.text) ?? [];
          ids.push(block.id);
          headingIds.set(block.text, ids);
        }
      }
      return blocks.map((block) => ({
        ...block,
        ...(block.kind === "heading" ? { id: headingIds.get(block.text)?.shift() } : {}),
        ...(section.type === "DEDICATION" ? { alignment: "right" as const } : {}),
      }));
    });
    const chapters = chaptersForReflowableFormats(
      reflowSections,
      reflowBlocks,
      input.dropCaps === true,
    );

    // Materias generadas por la misma ruta; en formatos refluibles no hay folios físicos.
    const generated = matter ? composeMatter(matter, new Map()) : EMPTY_MATTER;
    const generatedChapters: ExportChapter[] = generated.front
      .filter((item) => input.format !== "EPUB3" || item.id !== "matter-toc")
      .map((item) => ({
        id: item.id,
        title:
          item.id === "matter-toc" ? (matter?.tocParameters?.tocTitle ?? "Índice") : "Página legal",
        showTitle: false,
        showInToc: false,
        blocks: item.blocks.map((block) => ({
          kind: (["title", "chapterTitle", "heading1", "heading2", "heading3"].includes(block.kind)
            ? "heading"
            : block.kind === "rule"
              ? "rule"
              : block.kind === "image"
                ? "image"
                : "body") as ExportBlock["kind"],
          text: block.text,
          ...(block.image ? { image: block.image } : {}),
          ...(block.runs ? { runs: block.runs } : {}),
          ...(block.tocEntry
            ? {
                toc: {
                  title: block.tocEntry.title.trim(),
                  label: block.tocEntry.label,
                  leaders: block.tocEntry.leaders,
                  ...(block.tocEntry.level !== undefined ? { level: block.tocEntry.level } : {}),
                },
              }
            : {}),
          ...(["left", "center", "right"].includes(block.alignment ?? "")
            ? { alignment: block.alignment as "left" | "center" | "right" }
            : {}),
          level: block.kind === "heading2" ? 2 : 1,
        })),
      }));
    chapters.unshift(...generatedChapters);
    const model: ExportDocumentModel = {
      title: input.title,
      author: input.author,
      language: "es",
      identifier: `urn:uuid:${createHash("sha256")
        .update(`${input.title}:${input.author}`)
        .digest("hex")
        .slice(0, 32)
        .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/u, "$1-$2-$3-$4-$5")}`,
      chapters,
      ...(matter
        ? {
            toc: {
              title: matter.tocParameters?.tocTitle ?? "Índice",
              entries: buildTocEntries(matter.tocSources, matter.tocOptions).map((entry) => ({
                ...entry,
                sectionId:
                  reflowSections.find(
                    (section) =>
                      section.id === entry.sourceId || entry.sourceId.startsWith(`${section.id}-`),
                  )?.id ?? entry.sourceId,
              })),
            },
          }
        : {}),
      cover: input.cover,
      ...(input.glossary && input.glossary.length > 0 ? { glossary: input.glossary } : {}),
    };

    if (input.format === "EPUB3") {
      bytes = buildEpub(model, input.createdAt, loadedImages.assets);
    } else if (input.format === "DOCX") {
      bytes = buildDocx(model, input.createdAt, loadedImages.assets, {
        pageWidthMm: input.profile?.pageWidthMm,
        pageHeightMm: input.profile?.pageHeightMm,
        marginTopMm: input.profile?.marginTopMm,
        marginBottomMm: input.profile?.marginBottomMm,
        marginInnerMm: input.profile?.marginInnerMm,
        marginOuterMm: input.profile?.marginOuterMm,
        gutterMm: input.profile?.gutterMm,
        dropCapLines: input.dropCapLines ?? 3,
      });
    } else if (input.format === "MARKDOWN") {
      bytes = buildMarkdown(model);
    } else if (input.format === "HTML") {
      bytes = buildHtml(model);
    } else {
      bytes = buildPlainText(model);
    }
  }

  return {
    bytes,
    fileName: fileNameFor(input.title, input.format),
    mimeType: info.mimeType,
    metadata: {
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      pageCount,
      wordCount,
      sectionCount: input.sections.length,
      generatedAt: input.createdAt.toISOString(),
      estimatedPagination,
      caracteresPerdidos,
      imagenesIncrustadas,
      imagenesOmitidas,
      ...(imagenesConProblema.length > 0 ? { imagenesConProblema } : {}),
      fuentesIncrustadas,
      fuentesOmitidas,
    },
  };
}

/** Datos de exportación de un libro, con su perfil y su tipografía. */
export async function exportContext(
  session: SessionContext,
  bookId: string,
): Promise<{
  title: string;
  author: string;
  profile: NonNullable<GenerateInput["profile"]> | null;
  typography: unknown;
  runningHeadTemplate: RunningHeadTemplate | null;
  glossary: readonly { term: string; definition: string }[];
}> {
  const [edition, defaultProfile, glossary] = await Promise.all([
    getBookEdition(session, bookId),
    getDefaultLayoutProfile(session),
    prisma.bookGlossaryTerm.findMany({
      where: { bookId },
      orderBy: { term: "asc" },
      select: { term: true, definition: true },
    }),
  ]);

  const profile = edition?.profile ?? defaultProfile;
  const runningHeadTemplate = edition?.template
    ? applyEditionDecoration(edition.template.config, decorationFromSettings(edition.settings))
    : null;
  const typography = runningHeadTemplate
    ? runningHeadTemplate.typography
    : (profile?.typography ?? {});

  return {
    title: edition?.name ?? "Manuscrito",
    author: "ESCRIBIENDO",
    profile,
    typography,
    runningHeadTemplate,
    glossary,
  };
}
