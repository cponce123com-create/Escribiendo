import "server-only";
import {
  controls,
  readingStyle,
  studioOptions,
  ornamentFromSettings,
  sceneFromSettings,
  chapterFromSettings,
  chapterHeading,
} from "./studio";
import { prisma } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import type { BookFormat, Prisma } from "@escribiendo/database";
import { withTypographyDefaults, type TypographyConfig } from "@escribiendo/editorial-engine";
import {
  SYSTEM_TEMPLATES,
  templatePagePreset,
  withTemplateDefaults,
  type EditorialTemplateConfig,
  type TemplatePagePreset,
} from "@escribiendo/templates";

/**
 * Perfiles de página, plantillas editoriales y ediciones.
 *
 * Un perfil de página describe la geometría (tamaño, márgenes, sangrado) y
 * la tipografía. Una plantilla editorial describe los estilos. Una edición
 * es la unión de ambos para un libro concreto.
 */

export interface LayoutProfileSummary {
  id: string;
  name: string;
  format: BookFormat;
  pageWidthMm: number;
  pageHeightMm: number;
  marginTopMm: number;
  marginBottomMm: number;
  marginInnerMm: number;
  marginOuterMm: number;
  gutterMm: number;
  bleedMm: number;
  headerDistanceMm: number;
  footerDistanceMm: number;
  mirrorMargins: boolean;
  showPageNumbers: boolean;
  chapterStartsRecto: boolean;
  isDefault: boolean;
  typography: TypographyConfig;
  /** Número de ediciones que usan este perfil. */
  usedBy: number;
}

export interface TemplateSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isSystem: boolean;
  config: EditorialTemplateConfig;
  /** Geometría predeterminada que la aplicación deriva al aplicar la plantilla. */
  page: TemplatePagePreset;
}

export interface EditionSummary {
  tocDepth: string | null;
  tocIncludeFrontMatter: boolean;
  tocIncludeBackMatter: boolean;
  id: string;
  bookId: string;
  name: string;
  format: BookFormat;
  isDefault: boolean;
  pageCount: number | null;
  settings: unknown;
  profile: LayoutProfileSummary | null;
  template: TemplateSummary | null;
}

function toNumber(value: unknown): number {
  return typeof value === "number" ? value : Number(value ?? 0);
}

function mapProfile(profile: {
  id: string;
  name: string;
  format: BookFormat;
  pageWidthMm: unknown;
  pageHeightMm: unknown;
  marginTopMm: unknown;
  marginBottomMm: unknown;
  marginInnerMm: unknown;
  marginOuterMm: unknown;
  gutterMm: unknown;
  bleedMm: unknown;
  headerDistanceMm: unknown;
  footerDistanceMm: unknown;
  mirrorMargins: boolean;
  showPageNumbers: boolean;
  chapterStartsRecto: boolean;
  isDefault: boolean;
  typographyConfig: unknown;
  _count?: { editions: number };
}): LayoutProfileSummary {
  return {
    id: profile.id,
    name: profile.name,
    format: profile.format,
    pageWidthMm: toNumber(profile.pageWidthMm),
    pageHeightMm: toNumber(profile.pageHeightMm),
    marginTopMm: toNumber(profile.marginTopMm),
    marginBottomMm: toNumber(profile.marginBottomMm),
    marginInnerMm: toNumber(profile.marginInnerMm),
    marginOuterMm: toNumber(profile.marginOuterMm),
    gutterMm: toNumber(profile.gutterMm),
    bleedMm: toNumber(profile.bleedMm),
    headerDistanceMm: toNumber(profile.headerDistanceMm),
    footerDistanceMm: toNumber(profile.footerDistanceMm),
    mirrorMargins: profile.mirrorMargins,
    showPageNumbers: profile.showPageNumbers,
    chapterStartsRecto: profile.chapterStartsRecto,
    isDefault: profile.isDefault,
    typography: withTypographyDefaults(profile.typographyConfig),
    usedBy: profile._count?.editions ?? 0,
  };
}

const PROFILE_SELECT = {
  id: true,
  name: true,
  format: true,
  pageWidthMm: true,
  pageHeightMm: true,
  marginTopMm: true,
  marginBottomMm: true,
  marginInnerMm: true,
  marginOuterMm: true,
  gutterMm: true,
  bleedMm: true,
  headerDistanceMm: true,
  footerDistanceMm: true,
  mirrorMargins: true,
  showPageNumbers: true,
  chapterStartsRecto: true,
  isDefault: true,
  typographyConfig: true,
  _count: { select: { editions: true } },
} as const;

const TEMPLATE_SELECT = {
  id: true,
  name: true,
  slug: true,
  description: true,
  isSystem: true,
  config: true,
} as const;

const SYSTEM_TEMPLATE_ORDER = new Map(
  SYSTEM_TEMPLATES.map((template, index) => [template.slug, index]),
);

function mapTemplate(template: {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isSystem: boolean;
  config: unknown;
}): TemplateSummary {
  // Las instalaciones existentes conservan la etiqueta que tenía el catálogo al crearse.
  const system = template.isSystem
    ? SYSTEM_TEMPLATES.find((item) => item.slug === template.slug)
    : undefined;
  return {
    id: template.id,
    name: system?.name ?? template.name,
    slug: template.slug,
    description: system?.description ?? template.description,
    isSystem: template.isSystem,
    config: withTemplateDefaults(
      system?.slug === "novela-auvernia" ? system.config : template.config,
    ),
    page: templatePagePreset(template.slug, template.isSystem),
  };
}

/**
 * Orden de presentación: primero las plantillas de sistema en el orden del
 * catálogo (Novela, Ensayo, Poesía, Manual) y después las propias por nombre.
 */
function compareTemplates(a: TemplateSummary, b: TemplateSummary): number {
  if (a.isSystem !== b.isSystem) {
    return a.isSystem ? -1 : 1;
  }

  if (a.isSystem) {
    const aOrder = SYSTEM_TEMPLATE_ORDER.get(a.slug) ?? Number.MAX_SAFE_INTEGER;
    const bOrder = SYSTEM_TEMPLATE_ORDER.get(b.slug) ?? Number.MAX_SAFE_INTEGER;

    if (aOrder !== bOrder) {
      return aOrder - bOrder;
    }
  }

  return a.name.localeCompare(b.name, "es");
}

/** Perfiles de página del espacio de trabajo. */
export async function listLayoutProfiles(session: SessionContext): Promise<LayoutProfileSummary[]> {
  const profiles = await prisma.layoutProfile.findMany({
    where: { workspaceId: session.workspace.id, deletedAt: null },
    orderBy: [{ isDefault: "desc" }, { name: "asc" }],
    select: PROFILE_SELECT,
  });

  return profiles.map(mapProfile);
}

/** Un perfil de página del espacio de trabajo. */
export async function getLayoutProfile(
  session: SessionContext,
  profileId: string,
): Promise<LayoutProfileSummary | null> {
  const profile = await prisma.layoutProfile.findFirst({
    where: { id: profileId, workspaceId: session.workspace.id, deletedAt: null },
    select: PROFILE_SELECT,
  });

  return profile ? mapProfile(profile) : null;
}

/** El perfil predeterminado del espacio de trabajo, si lo hay. */
export async function getDefaultLayoutProfile(
  session: SessionContext,
): Promise<LayoutProfileSummary | null> {
  const profile = await prisma.layoutProfile.findFirst({
    where: { workspaceId: session.workspace.id, deletedAt: null, isDefault: true },
    select: PROFILE_SELECT,
  });

  return profile ? mapProfile(profile) : null;
}

/** Plantillas de sistema y propias del espacio de trabajo. */
export async function listTemplates(session: SessionContext): Promise<TemplateSummary[]> {
  const templates = await prisma.editorialTemplate.findMany({
    where: {
      deletedAt: null,
      OR: [{ workspaceId: null }, { workspaceId: session.workspace.id }],
    },
    select: TEMPLATE_SELECT,
  });

  return templates.map(mapTemplate).sort(compareTemplates);
}

/** Una plantilla por su identificador, sea de sistema o del espacio. */
export async function getTemplate(
  session: SessionContext,
  templateId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<TemplateSummary | null> {
  const template = await db.editorialTemplate.findFirst({
    where: {
      id: templateId,
      deletedAt: null,
      OR: [{ workspaceId: null }, { workspaceId: session.workspace.id }],
    },
    select: TEMPLATE_SELECT,
  });

  return template ? mapTemplate(template) : null;
}

/** La edición por defecto de un libro. */
export async function getBookEdition(
  session: SessionContext,
  bookId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<EditionSummary | null> {
  const edition = await db.bookEdition.findFirst({
    where: { bookId, book: { workspaceId: session.workspace.id, deletedAt: null } },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    select: {
      id: true,
      bookId: true,
      name: true,
      format: true,
      isDefault: true,
      pageCount: true,
      settings: true,
      tocDepth: true,
      tocIncludeFrontMatter: true,
      tocIncludeBackMatter: true,
      layoutProfile: { select: PROFILE_SELECT },
      editorialTemplate: { select: TEMPLATE_SELECT },
    },
  });

  if (!edition) {
    return null;
  }

  const template = edition.editorialTemplate ? mapTemplate(edition.editorialTemplate) : null;
  return {
    id: edition.id,
    bookId: edition.bookId,
    name: edition.name,
    format: edition.format,
    isDefault: edition.isDefault,
    pageCount: edition.pageCount,
    settings: edition.settings,
    tocDepth: edition.tocDepth,
    tocIncludeFrontMatter: edition.tocIncludeFrontMatter,
    tocIncludeBackMatter: edition.tocIncludeBackMatter,
    profile: edition.layoutProfile ? mapProfile(edition.layoutProfile) : null,
    template: applyBookDesign(template, edition.settings),
  };
}

/** Solo reutilizamos la maqueta automática de este libro si ninguna otra edición la comparte. */
export async function ensureTemplateProfile(
  tx: Prisma.TransactionClient,
  session: SessionContext,
  book: { id: string; title: string },
  template: TemplateSummary,
  editionId?: string,
) {
  const workspaceId = session.workspace.id;
  const own = await tx.layoutProfile.findFirst({
    where: {
      workspaceId,
      deletedAt: null,
      isDefault: false,
      advancedConfig: { path: ["generatedForBook"], equals: book.id },
      editions: editionId ? { every: { id: editionId } } : { none: {} },
    },
    select: { id: true },
  });
  const data = { ...template.page, typographyConfig: template.config.typography };
  const select = { id: true, format: true } as const;
  if (own) return tx.layoutProfile.update({ where: { id: own.id }, data, select });
  return tx.layoutProfile.create({
    data: {
      ...data,
      workspaceId,
      name: `Maqueta · ${book.title.slice(0, 110)} · ${crypto.randomUUID().slice(0, 8)}`,
      advancedConfig: { generatedForBook: book.id },
    },
    select,
  });
}

export function applyBookDesign(template: TemplateSummary | null, settings: unknown) {
  if (template) {
    const typography = template.config.typography;
    const options = studioOptions(settings);
    const minLines = controls[options.control].lines;
    const reading = readingStyle(options.reading);
    const body = reading
      ? {
          fontFamily: "serif" as const,
          fontSizePt: reading.fontSizePt,
          lineHeight: reading.lineHeight,
          letterSpacingPt: reading.letterSpacingPt,
        }
      : {};
    const config = {
      ...template.config,
      ...(reading
        ? {
            explicitLeading: true,
            preservePdfSpacing:
              template.config.preservePdfSpacing ?? template.config.serifFace === "garamond",
            serifFace: reading.serifFace,
            serifStrokeEm: reading.serifStrokeEm,
          }
        : {}),
      overrides: options.overrides,
      ornament: ornamentFromSettings(settings),
      sceneMark: sceneFromSettings(settings),
      typography: {
        ...typography,
        widowOrphan: { minLinesAtTop: minLines, minLinesAtBottom: minLines },
        body: { ...typography.body, ...body, control: options.control },
        firstParagraph: { ...typography.firstParagraph, ...body },
        ...(options.balanced
          ? {
              body: {
                ...typography.body,
                ...body,
                control: options.control,
                balanced: true as const,
                alignment: "justify" as const,
                hyphenation: true,
              },
            }
          : {}),
        heading1: chapterHeading(
          typography.heading1,
          chapterFromSettings(settings),
          options.reading,
        ),
      },
    };
    return { ...template, config };
  }
  return null;
}
