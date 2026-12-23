import { creditStyle } from "./credit-style";
import "server-only";
import { editorialSections } from "./title-page";
import { cache } from "react";
import { AppError } from "@/lib/errors";
import {
  dedicationSettingsFrom,
  dropCapSettingsFrom,
  legalFieldsSchema,
  settingsRecord,
  type DedicationSettings,
  type DropCapSettings,
} from "./template-settings";
import {
  formatPageNumber,
  type EditorialImage,
  type LaidOutPage,
  type PageNumberingStyle,
} from "@escribiendo/editorial-engine";
import {
  tocParametersFrom,
  type TocParameters,
  buildLegalPage,
  buildTocEntries,
  legalPageTemplates,
  type BuildTocOptions,
  type LegalPageInput,
  type LegalPageTemplate,
  type TocDepth,
  type TocGroup,
  type TocSource,
} from "@escribiendo/templates";
import type { SessionContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { sectionToBlocks } from "@/lib/layout/blocks";
import type { MatterLayout, PreviewSection } from "@/lib/layout/blocks";
import { legalPageToBlocks, tocToBlocks } from "./matter-blocks";

/**
 * Materias editoriales del libro, listas para entrar en la maqueta.
 *
 * El índice y la página legal no se guardan como secciones: se derivan de los
 * datos de la obra y de la edición. Este módulo es el único lugar que decide
 * qué materias automáticas existen y cómo se componen, de modo que la vista
 * previa y el PDF exportado impriman exactamente lo mismo.
 */

export interface BookMatter {
  /** Solo para la galería: permite ver los bloques disponibles y sus avisos. */
  previewIncompleteLegal?: boolean;
  omitRepeatedChapters?: boolean;
  /** Secciones canónicas, en orden editorial. */
  tocSources: TocSource[];
  tocOptions: BuildTocOptions;
  tocParameters?: TocParameters;
  tocTemplateVersion?: number;
  /** Datos de la página legal; `null` si el libro no tiene título o autoría. */
  legal: LegalPageInput | null;
  /**
   * Composición de la dedicatoria elegida para esta edición. `undefined`
   * significa que la edición nunca la configuró: se conserva la composición
   * anterior de la sección, sin migraciones silenciosas.
   */
  dedication?: DedicationSettings;
  /** Letra capital de la edición; siempre presente, con valores por defecto. */
  dropCap: DropCapSettings;
  legalMode: "print" | "digital";
  /** El manuscrito ya incluye una sección de índice. */
  hasTocSection: boolean;
  tocMode?: "AUTOMATIC" | "MANUAL" | "DISABLED";
  /** El manuscrito ya incluye una página de créditos. */
  hasCopyrightSection: boolean;
  legalPageMode?: "TEMPLATE" | "MANUAL" | "DISABLED";
  legalPageSectionId?: string | null;
  manualLegalLayout?: MatterLayout;
  legalTemplateVersion?: number;
  frozenLegal?: ReturnType<typeof buildLegalPage>;
  /** Logotipo del sello ya resuelto con sus dimensiones, si existe. */
  logoImage?: EditorialImage;
}

/**
 * Errores que impiden componer una página legal habilitada.
 *
 * Una página deshabilitada, manual o sustituida por una sección propia no se
 * valida: el editor ha decidido no generarla. Si se genera y no está lista,
 * la exportación se detiene en lugar de omitirla en silencio.
 */
export function legalPageErrors(matter: BookMatter | null): string[] {
  return legalPageIssues(matter, "error");
}

/** Avisos de la página legal que se va a generar; `only` se queda con los que bloquean. */
export function legalPageIssues(matter: BookMatter | null, only?: "error"): string[] {
  if (!matter?.legal) return [];

  const mode = matter.legalPageMode;

  if (mode === "DISABLED" || mode === "MANUAL") return [];
  if (matter.hasCopyrightSection && mode !== "TEMPLATE") return [];

  const composed = matter.frozenLegal ?? buildLegalPage(matter.legal, { mode: matter.legalMode });

  return composed.warnings
    .filter((warning) => warning.severity === "error" || (!only && warning.severity === "warning"))
    .map((warning) => warning.message);
}

/** Error de exportación: hay una página legal habilitada que no se puede componer. */
export class LegalPageInvalidError extends AppError {
  constructor(readonly errors: readonly string[]) {
    super(
      "INVALID_INPUT",
      `La página legal tiene errores que impiden exportar: ${errors.join(" ")}`,
    );
    this.name = "LegalPageInvalidError";
  }
}

export function assertLegalReady(matter: BookMatter | null): void {
  const errors = legalPageErrors(matter);

  if (errors.length > 0) {
    throw new LegalPageInvalidError(errors);
  }
}

export interface ComposedMatter {
  front: MatterLayout[];
  back: MatterLayout[];
  /** Firma estable para detectar si el índice cambió entre pasadas. */
  signature: string;
}

export const EMPTY_MATTER: ComposedMatter = { front: [], back: [], signature: "" };

const TOC_DEPTHS = [
  "parts-chapters",
  "chapters-h1",
  "chapters-h1-h2",
  "chapters-h1-h2-h3",
] as const satisfies readonly TocDepth[];

const FRONT_TYPES = new Set([
  "HALF_TITLE",
  "TITLE_PAGE",
  "COPYRIGHT",
  "DEDICATION",
  "EPIGRAPH",
  "TABLE_OF_CONTENTS",
  "FOREWORD",
  "PROLOGUE",
  "INTRODUCTION",
]);

const BACK_TYPES = new Set([
  "ACKNOWLEDGMENTS",
  "AUTHOR_NOTES",
  "ABOUT_AUTHOR",
  "BIBLIOGRAPHY",
  "GLOSSARY",
  "APPENDIX",
  "OTHER_BOOKS",
]);

const CONTRIBUTOR_LABELS: Record<string, string> = {
  AUTHOR: "Autoría",
  CO_AUTHOR: "Coautoría",
  EDITOR: "Edición",
  TRANSLATOR: "Traducción",
  ILLUSTRATOR: "Ilustración",
  PROLOGUE_AUTHOR: "Prólogo",
  CONTRIBUTOR: "Colaboración",
  OTHER: "Colaboración",
};

function tocLevel(type: string): number {
  const normalized = type.toUpperCase();

  if (normalized === "PART") {
    return 0;
  }

  if (normalized === "SUBCHAPTER") {
    return 2;
  }

  return 1;
}

function tocGroup(type: string): TocGroup {
  const normalized = type.toUpperCase();

  if (FRONT_TYPES.has(normalized)) {
    return "front";
  }

  if (BACK_TYPES.has(normalized)) {
    return "back";
  }

  return "body";
}

function tocDepthFrom(value: string | null | undefined): TocDepth {
  return (TOC_DEPTHS as readonly string[]).includes(value ?? "")
    ? (value as TocDepth)
    : "chapters-h1";
}

export function editionTocDepth(
  edition: { tocDepth?: string | null; settings?: unknown } | null,
  hasParts: boolean,
) {
  return tocDepthFrom(
    edition?.tocDepth ??
      settingString(edition?.settings, "tocDepth") ??
      (hasParts ? "parts-chapters" : null),
  );
}

function settingString(settings: unknown, key: string): string | null {
  if (typeof settings !== "object" || settings === null) {
    return null;
  }

  const value = (settings as Record<string, unknown>)[key];

  return typeof value === "string" ? value : null;
}

function legalTemplateFrom(value: string | null): LegalPageTemplate | null {
  return value !== null && (legalPageTemplates as readonly string[]).includes(value)
    ? (value as LegalPageTemplate)
    : null;
}

function contributorRoleLabel(role: string): string {
  return CONTRIBUTOR_LABELS[role] ?? "Colaboración";
}

/**
 * Folio impreso de la primera página de cada sección.
 *
 * Se toma el primer bloque de la sección, igual que los marcadores del PDF: la
 * página donde el lector encuentra de verdad el comienzo, no la última en la
 * que aparece una línea suelta. Se devuelve el folio y no el índice interno
 * porque el índice del libro debe anunciar el número que se imprime.
 */
export function pageFolioBySection(pages: readonly LaidOutPage[]): Map<string, number> {
  const map = new Map<string, number>();

  pages.forEach((page) => {
    for (const block of page.blocks) {
      if (!map.has(block.id)) map.set(block.id, page.folio);
      if (block.sectionId && block.firstOfSection && !map.has(block.sectionId)) {
        map.set(block.sectionId, page.folio);
      }
    }
  });

  return map;
}

/**
 * Carga los datos que alimentan las materias automáticas.
 *
 * Devuelve `null` cuando el libro no pertenece al espacio de trabajo: la
 * composición no debe inventar materias para un libro ajeno.
 */
/** Páginas sin folio impreso: el índice no puede remitir a ellas. */
const NOT_IN_TOC = new Set([
  "TABLE_OF_CONTENTS",
  "COPYRIGHT",
  "HALF_TITLE",
  "TITLE_PAGE",
  "DEDICATION",
]);

async function readBookMatter(
  session: SessionContext,
  bookId: string,
  sections: readonly (Pick<
    PreviewSection,
    "id" | "title" | "type" | "showInToc" | "includeInExport"
  > & { content?: unknown })[],
): Promise<BookMatter | null> {
  const book = await prisma.book.findFirst({
    where: { id: bookId, workspaceId: session.workspace.id, deletedAt: null },
    select: {
      title: true,
      subtitle: true,
      authorName: true,
      penName: true,
      language: true,
      editorialMetadata: true,
      contributors: {
        where: { visible: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        select: { role: true, name: true, creditName: true },
      },
    },
  });

  if (!book) {
    return null;
  }

  const edition = await prisma.bookEdition.findFirst({
    where: { bookId, book: { workspaceId: session.workspace.id, deletedAt: null } },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    select: {
      id: true,
      format: true,
      settings: true,
      publicationDate: true,
      printedBy: true,
      printRun: true,
      legalDepositStatus: true,
      editorialPreset: true,
      tocDepth: true,
      tocIncludeFrontMatter: true,
      tocIncludeBackMatter: true,
      publisherProfile: {
        select: {
          name: true,
          imprint: true,
          legalName: true,
          taxId: true,
          contactEmail: true,
          website: true,
          address: true,
          city: true,
          country: true,
          logoUrl: true,
        },
      },
    },
  });

  const identifiers = await prisma.bookIdentifier.findMany({
    where: { bookId },
    select: { type: true, value: true, editionId: true },
  });

  const pickIdentifier = (type: "ISBN_13" | "ISBN_10" | "LEGAL_DEPOSIT"): string | null => {
    const preferred = identifiers.find(
      (identifier) => identifier.type === type && identifier.editionId === edition?.id,
    );
    const fallback = identifiers.find((identifier) => identifier.type === type);

    return (preferred ?? fallback)?.value ?? null;
  };

  const metadata = book.editorialMetadata;
  const publisher = edition?.publisherProfile ?? null;
  const author = book.penName?.trim() || book.authorName.trim();
  const title = book.title.trim();
  const legalTemplate =
    legalTemplateFrom(settingString(edition?.settings, "legalPageTemplate")) ??
    (metadata?.publicationCountry === "PE" || publisher?.country === "PE"
      ? "copyright-peru-author"
      : "copyright-international");

  const contributors = book.contributors.map((contributor) => ({
    role: contributorRoleLabel(contributor.role),
    name: contributor.creditName?.trim() || contributor.name.trim(),
  }));

  const legal: LegalPageInput | null =
    title.length === 0 || author.length === 0
      ? null
      : {
          template: legalTemplate,
          title,
          subtitle: book.subtitle,
          author,
          rightsHolder: metadata?.rightsHolder ?? null,
          copyrightYear:
            metadata?.publicationYear ?? edition?.publicationDate?.getUTCFullYear() ?? null,
          editionNumber: metadata?.editionNumber ?? null,
          editionLabel:
            metadata?.editionLabel ??
            (metadata?.editionNumber ? `${metadata.editionNumber}.ª ed.` : null),
          publicationDate: edition?.publicationDate ?? null,
          publicationCity: metadata?.publicationCity ?? publisher?.city ?? null,
          publicationCountry: metadata?.publicationCountry ?? publisher?.country ?? null,
          language: book.language,
          publisherName: publisher?.name ?? null,
          imprint: publisher?.imprint ?? null,
          legalPublisher: publisher?.legalName ?? null,
          taxId: publisher?.taxId ?? null,
          address: publisher?.address ?? null,
          contactEmail: publisher?.contactEmail ?? null,
          website: publisher?.website ?? null,
          isbn: pickIdentifier("ISBN_13") ?? pickIdentifier("ISBN_10"),
          legalDeposit: pickIdentifier("LEGAL_DEPOSIT"),
          legalDepositStatus: edition?.legalDepositStatus ?? null,
          printer: edition?.printedBy ?? null,
          printRun: edition?.printRun ?? null,
          contributors,
          imageCredits: metadata?.imageRightsHolder ?? null,
          logoUrl: publisher?.logoUrl ?? null,
          customClauses: Array.isArray(settingsRecord(edition?.settings).legalPageClauses)
            ? (settingsRecord(edition?.settings).legalPageClauses as string[])
            : [],
          formatLabel: edition?.format ?? null,
        };

  const fields = legalFieldsSchema.safeParse(
    settingsRecord(edition?.settings).legalPageFields ?? {},
  );
  if (legal && fields.success) Object.assign(legal, fields.data);
  const license = settingsRecord(edition?.settings).legalPageLicense;
  if (
    legal &&
    typeof license === "string" &&
    ["cc-by", "cc-by-sa", "cc-by-nc", "cc-by-nc-nd", "cc0"].includes(license)
  )
    legal.license = license as LegalPageInput["license"];
  const rows = await prisma.editorialMatter.findMany({
    where: {
      bookId,
      kind: "COPYRIGHT",
      deletedAt: null,
      book: { workspaceId: session.workspace.id, deletedAt: null },
    },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
  const legalRow =
    rows.find((row) => settingsRecord(row.data).editionId === edition?.id) ??
    rows.find((row) => !settingsRecord(row.data).editionId);
  if (legal && !settingString(edition?.settings, "legalPageTemplate")) {
    const savedTemplate = legalTemplateFrom(legalRow?.templateSlug ?? null);
    if (savedTemplate) legal.template = savedTemplate;
  }
  const mode =
    settingString(edition?.settings, "legalPageMode") ??
    (legalRow?.enabled === false ? "DISABLED" : legalRow?.mode);
  const manualId = settingString(edition?.settings, "legalPageSectionId") ?? legalRow?.sectionId;
  let manualLegalLayout: MatterLayout | undefined;
  if (mode === "MANUAL" && manualId) {
    const section = await prisma.bookSection.findFirst({
      where: {
        id: manualId,
        bookId,
        deletedAt: null,
        book: { workspaceId: session.workspace.id, deletedAt: null },
      },
      select: { id: true, title: true, type: true, content: true },
    });
    if (section) {
      const blocks = sectionToBlocks({
        ...section,
        isChapter: false,
        startOnOddPage: false,
        pageBreakBefore: true,
        includeInExport: true,
        showInToc: false,
        showTitle: false,
        showSectionType: false,
        showSectionNumber: false,
      });
      manualLegalLayout = {
        id: section.id,
        blocks: blocks.map((block, index) => ({
          ...block,
          sectionId: section.id,
          ...(section.type === "COPYRIGHT"
            ? {
                alignment: block.alignment ?? ("left" as const),
                columnWidthMm: 68,
                hideFolio: true,
                styleOverride: {
                  ...block.styleOverride,
                  ...creditStyle(
                    index,
                    block.text,
                    blocks[index - 1]?.text,
                    blocks[index - 2]?.text,
                  ),
                },
              }
            : {}),
          firstOfSection: index === 0,
          breaksBefore: index === 0,
        })),
      };
    }
  }
  const tocSources: TocSource[] = sections.map((section) => ({
    id: section.id,
    sectionType: section.type,
    title: section.title,
    level: tocLevel(section.type),
    group: tocGroup(section.type),
    showInToc: section.showInToc && !NOT_IN_TOC.has(section.type),
    includeInExport: section.includeInExport,
    enabled: true,
  }));

  // Los encabezados usan ids de bloque reales; el folio se obtiene de la composición.
  sections.forEach((section) => {
    if (!section.content || section.type === "TABLE_OF_CONTENTS" || section.type === "COPYRIGHT")
      return;
    const blocks = sectionToBlocks({
      ...section,
      content: section.content,
      isChapter: false,
      startOnOddPage: false,
      pageBreakBefore: false,
      showTitle: true,
      showSectionType: false,
      showSectionNumber: false,
    });
    const sourceIndex = tocSources.findIndex((source) => source.id === section.id);
    const headings = blocks
      .filter((block) => ["heading1", "heading2", "heading3"].includes(block.kind))
      .map((block) => ({
        id: block.id,
        title: block.text,
        level: Number(block.kind.at(-1)) + 1,
        headingLevel: Number(block.kind.at(-1)),
        group: tocGroup(section.type),
        showInToc: section.showInToc,
        includeInExport: section.includeInExport,
      }));
    tocSources.splice(sourceIndex + 1, 0, ...headings);
  });
  const tocRows = await prisma.editorialMatter.findMany({
    where: {
      bookId,
      kind: "TABLE_OF_CONTENTS",
      deletedAt: null,
      book: { workspaceId: session.workspace.id, deletedAt: null },
    },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
  const tocRow =
    tocRows.find((row) => settingsRecord(row.data).editionId === edition?.id) ??
    tocRows.find((row) => !settingsRecord(row.data).editionId);
  const dedication = dedicationSettingsFrom(settingsRecord(edition?.settings).dedication);
  const dropCap = dropCapSettingsFrom(settingsRecord(edition?.settings).dropCap);
  return {
    omitRepeatedChapters: settingsRecord(edition?.settings).omitRepeatedChapters !== false,
    tocMode:
      tocRow?.mode === "MANUAL"
        ? "MANUAL"
        : tocRow?.mode === "DISABLED" || tocRow?.enabled === false
          ? "DISABLED"
          : "AUTOMATIC",
    tocSources,
    tocParameters: tocParametersFrom({
      ...settingsRecord(edition?.settings),
      ...(!settingString(edition?.settings, "tocTemplate") && tocRow?.templateSlug
        ? { tocTemplate: tocRow.templateSlug }
        : {}),
    }),
    tocTemplateVersion:
      typeof settingsRecord(edition?.settings).tocTemplateVersion === "number"
        ? (settingsRecord(edition?.settings).tocTemplateVersion as number)
        : undefined,
    tocOptions: {
      depth: editionTocDepth(
        edition,
        sections.some((s) => s.type === "PART" && s.showInToc && s.includeInExport),
      ),
      includeFrontMatter: edition?.tocIncludeFrontMatter ?? true,
      includeBackMatter: edition?.tocIncludeBackMatter ?? true,
      skipEmptyTitles: true,
    },
    legal,
    ...(dedication ? { dedication } : {}),
    dropCap,
    legalPageMode:
      mode === "MANUAL" || mode === "DISABLED"
        ? mode
        : mode === "TEMPLATE"
          ? "TEMPLATE"
          : undefined,
    legalPageSectionId: manualId,
    ...(manualLegalLayout ? { manualLegalLayout } : {}),
    legalTemplateVersion:
      typeof settingsRecord(edition?.settings).legalPageTemplateVersion === "number"
        ? (settingsRecord(edition?.settings).legalPageTemplateVersion as number)
        : undefined,
    legalMode: legal?.template === "copyright-digital" ? "digital" : "print",
    hasTocSection: sections.some((section) => section.type.toUpperCase() === "TABLE_OF_CONTENTS"),
    hasCopyrightSection: sections.some((section) => section.type.toUpperCase() === "COPYRIGHT"),
  };
}

export const loadBookMatter = cache(readBookMatter);

/**
 * Compone las materias automáticas con las páginas ya calculadas.
 *
 * El índice se recalcula en cada pasada: sus propios números pueden mover el
 * cuerpo y, con él, las páginas que anuncia. Las materias que el manuscrito ya
 * trae como sección no se duplican.
 */
export function composeMatter(
  matter: BookMatter,
  pageBySection: ReadonlyMap<string, number>,
  numbering: PageNumberingStyle = "arabic",
): ComposedMatter {
  const front: MatterLayout[] = [];
  if (matter.legalPageMode === "MANUAL" && matter.manualLegalLayout)
    front.push(matter.manualLegalLayout);

  if (
    matter.legalPageMode !== "DISABLED" &&
    matter.legalPageMode !== "MANUAL" &&
    (!matter.hasCopyrightSection || matter.legalPageMode === "TEMPLATE") &&
    matter.legal
  ) {
    const composed = matter.frozenLegal ?? buildLegalPage(matter.legal, { mode: matter.legalMode });
    const logo = matter.logoImage;
    const blocks = legalPageToBlocks(
      matter.previewIncompleteLegal ? { ...composed, ready: true } : composed,
      {
        id: "matter-copyright",
        sectionTitle: "Créditos",
        pageBreakBefore: true,
        ...(logo ? { resolveImage: (src: string) => (src === logo.src ? logo : null) } : {}),
      },
    );

    if (blocks.length > 0) {
      front.push({ id: "matter-copyright", blocks });
    }
  }

  if (matter.tocMode !== "MANUAL" && matter.tocMode !== "DISABLED") {
    const entries = buildTocEntries(
      matter.tocSources.map((source) => {
        const folio = pageBySection.get(source.id);

        return {
          ...source,
          pageLabel: folio === undefined ? null : formatPageNumber(folio, numbering),
        };
      }),
      matter.tocOptions,
    );
    const blocks = tocToBlocks(entries, {
      id: "matter-toc",
      heading: matter.tocParameters?.tocTitle ?? "Índice",
      parameters: matter.tocParameters,
      pageBreakBefore: true,
      widthChars: 58,
    });

    if (entries.length > 0) {
      front.push({ id: "matter-toc", blocks });
    }
  }

  return {
    front,
    back: [],
    signature: front
      .flatMap((matterLayout) =>
        matterLayout.blocks.map((block) =>
          // El folio no vive en `text` desde ECP-01: si la firma solo mirara el
          // texto, dos índices con números distintos se considerarían iguales.
          block.tocEntry ? `${block.text}\u0000${block.tocEntry.label}` : block.text,
        ),
      )
      .join("|"),
  };
}

/** Excluye únicamente las materias sustituidas de la composición, nunca del manuscrito. */
export function sectionsForMatter<T extends { id: string; type: string }>(
  sections: readonly T[],
  matter: BookMatter | null,
): T[] {
  const normalized = editorialSections(sections);
  if (!matter) return normalized;
  return normalized.filter((section) => {
    if (
      matter.tocMode !== "MANUAL" &&
      matter.tocMode !== "DISABLED" &&
      section.type === "TABLE_OF_CONTENTS"
    )
      return false;
    if (matter.legalPageMode && section.type === "COPYRIGHT") return false;
    if (matter.legalPageMode === "MANUAL" && section.id === matter.legalPageSectionId) return false;
    return true;
  });
}
