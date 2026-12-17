import "server-only";
import { extractPlainText, parseTiptapDocument } from "@escribiendo/book-schema";
import type { SessionContext } from "@/lib/auth/session";
import { getBookCover, type BookCoverSummary } from "@/lib/books/covers";
import { getBook } from "@/lib/books/queries";
import { prisma } from "@/lib/db";
import { loadBookMatter } from "@/lib/editorial/book-matter";
import { settingsRecord } from "@/lib/editorial/template-settings";
import { loadPdfFonts, type PdfFontSet } from "@/lib/export/fonts";
import { getBookEdition } from "@/lib/layout/profiles";
import { buildPreview } from "@/lib/layout/preview";
import { isbn13Digits } from "./ean13";
import { coverChecklist, type CoverItem } from "./print-cover-checklist";
import {
  composePrintCover,
  type CoverImageRole,
  type CoverPicture,
  type PrintCoverComposition,
} from "./print-cover";
import {
  PRINT_COVER_BASE,
  printCoverSettingsFrom,
  type PrintCoverSettings,
} from "./print-cover-settings";
import { computePrintCoverLayout, findPaperStock } from "./print-layout";

/** Imagen guardada de la cubierta: logotipo o foto del autor. */
export interface CoverPictureRef {
  url: string;
  width: number;
  height: number;
}

export interface PrintCoverSource {
  bookId: string;
  bookTitle: string;
  trimWidthMm: number;
  trimHeightMm: number;
  garamond: boolean;
  defaults: PrintCoverSettings;
  settings: PrintCoverSettings;
  isbn: string;
  cover: BookCoverSummary | null;
  logo: CoverPictureRef | null;
  photo: CoverPictureRef | null;
  bookPages: number | null;
}

export const coverPicturePrefix = (bookId: string, role: "logo" | "photo"): string =>
  `print-cover/${bookId}/${role}/`;

/** El texto de «Sobre el autor» del manuscrito, como primera biografía. */
async function authorBio(session: SessionContext, bookId: string): Promise<string> {
  const section = await prisma.bookSection.findFirst({
    where: {
      bookId,
      type: "ABOUT_AUTHOR",
      deletedAt: null,
      book: { workspaceId: session.workspace.id, deletedAt: null },
    },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: { content: true },
  });

  if (!section) return "";

  try {
    return extractPlainText(parseTiptapDocument(section.content)).trim().slice(0, 2_000);
  } catch {
    return "";
  }
}

async function picture(
  session: SessionContext,
  bookId: string,
  role: "logo" | "photo",
): Promise<CoverPictureRef | null> {
  const asset = await prisma.asset.findFirst({
    where: {
      workspaceId: session.workspace.id,
      deletedAt: null,
      publicId: { startsWith: coverPicturePrefix(bookId, role) },
      bookLinks: { some: { bookId } },
    },
    orderBy: { createdAt: "desc" },
    select: { secureUrl: true, width: true, height: true },
  });

  return asset?.width && asset.height
    ? { url: asset.secureUrl, width: asset.width, height: asset.height }
    : null;
}

/** Todo lo que hace falta para componer la cubierta de un libro. */
export async function loadPrintCoverSource(
  session: SessionContext,
  bookId: string,
): Promise<PrintCoverSource | "SIN_LIBRO" | "SIN_MAQUETA"> {
  const [book, edition] = await Promise.all([
    getBook(session, bookId),
    getBookEdition(session, bookId),
  ]);

  if (!book) return "SIN_LIBRO";
  if (!edition?.profile) return "SIN_MAQUETA";

  const [matter, cover, bio, logo, photo, preview] = await Promise.all([
    loadBookMatter(session, bookId, []),
    getBookCover(session, bookId),
    authorBio(session, bookId),
    picture(session, bookId, "logo"),
    picture(session, bookId, "photo"),
    buildPreview(session, bookId, { bookTitle: book.title, tocOnly: true, interior: true }),
  ]);
  const legal = matter?.legal;
  const defaults: PrintCoverSettings = {
    ...PRINT_COVER_BASE,
    spineTitle: book.title.trim(),
    spineAuthor: book.penName?.trim() || book.authorName.trim(),
    backText: (book.description ?? "").trim().slice(0, 4_000),
    bio,
    publisher: (legal?.imprint || legal?.publisherName || "").slice(0, 200),
    website: (legal?.website ?? "").slice(0, 200),
    collection: (book.genre ?? "").slice(0, 120),
  };

  return {
    bookId,
    bookTitle: book.title,
    trimWidthMm: edition.profile.pageWidthMm,
    trimHeightMm: edition.profile.pageHeightMm,
    garamond: edition.template?.config.serifFace === "garamond",
    defaults,
    settings: printCoverSettingsFrom(settingsRecord(edition.settings).printCover, defaults),
    isbn: legal?.isbn ?? "",
    cover,
    logo,
    photo,
    bookPages: preview?.pageCount ?? null,
  };
}

export interface CoverPictures {
  front: CoverPicture;
  logo: CoverPicture | null;
  photo: CoverPicture | null;
}

/** Medidas del lomo con los datos elegidos. */
export function spineOf(
  settings: PrintCoverSettings,
  source: Pick<PrintCoverSource, "trimWidthMm" | "trimHeightMm" | "bookPages">,
): { calculatedMm: number; spineMm: number } {
  const calculatedMm = computePrintCoverLayout({
    trimWidthMm: source.trimWidthMm,
    trimHeightMm: source.trimHeightMm,
    pageCount: settings.pages ?? source.bookPages ?? 24,
    paperCaliperMm: findPaperStock(settings.paper)?.caliperMm ?? 0.1,
    bleedMm: 0,
    safetyMm: 0,
    dpi: 300,
    withBleed: false,
  }).spineWidthMm;

  return { calculatedMm, spineMm: settings.spineMm ?? calculatedMm };
}

/** Compone la cubierta: la misma llamada sirve a la muestra y al PDF. */
export function composeFromSource(
  source: PrintCoverSource,
  settings: PrintCoverSettings,
  pictures: CoverPictures,
  fonts: PdfFontSet | null,
): PrintCoverComposition {
  const digits = isbn13Digits(source.isbn);

  return composePrintCover({
    trimWidthMm: source.trimWidthMm,
    trimHeightMm: source.trimHeightMm,
    spineWidthMm: spineOf(settings, source).spineMm,
    bleedMm: settings.bleedMm,
    marks: settings.marks,
    flapMm: settings.flapMm,
    title: settings.spineTitle.trim(),
    author: settings.spineAuthor.trim(),
    showSpineText: settings.showSpineText,
    headline: settings.headline,
    backText: settings.backText,
    quote: settings.quote,
    quoteSource: settings.quoteSource,
    bio: settings.bio,
    flapText: settings.flapText,
    publisher: settings.publisher,
    collection: settings.collection,
    website: settings.website,
    price: settings.price,
    background: settings.background,
    ink: settings.ink,
    family: settings.family,
    isbn: settings.barcode === "isbn" ? digits : null,
    // Con los guiones que escribió el autor, salvo que fuera un ISBN antiguo.
    ...(source.isbn.replace(/\D/gu, "") === digits ? { isbnLabel: source.isbn.trim() } : {}),
    // Sin ISBN todavía, el hueco se reserva igual: la imprenta pone el código.
    reserveBarcode: settings.barcode !== "none" && (settings.barcode === "reserve" || !digits),
    front: { ...pictures.front, crop: source.cover?.crop ?? { x: 50, y: 50, zoom: 1 } },
    logo: pictures.logo,
    photo: pictures.photo,
    ...(fonts ? { measure: fonts.measure } : {}),
  });
}

/** Página lista para dibujar en pantalla, sin los bytes de las imágenes. */
export interface CoverDrawing {
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  trimWidthMm: number;
  spineMm: number;
  flapMm: number;
  fills: PrintCoverComposition["page"]["fills"];
  overlayFills: PrintCoverComposition["page"]["overlayFills"];
  runs: PrintCoverComposition["page"]["runs"];
  images: Array<{
    role: CoverImageRole;
    xMm: number;
    topMm: number;
    widthMm: number;
    heightMm: number;
    clip?: { xMm: number; topMm: number; widthMm: number; heightMm: number };
  }>;
}

export interface PrintCoverView {
  drawing: CoverDrawing;
  items: CoverItem[];
  bookPages: number | null;
  calculatedSpineMm: number;
  /** Impide generar el archivo. */
  blocked: string | null;
}

/** Muestra y lista de datos pendientes para unos ajustes concretos. */
export async function printCoverView(
  source: PrintCoverSource,
  settings: PrintCoverSettings,
): Promise<PrintCoverView> {
  const fonts = await loadPdfFonts(source.garamond);
  const blank = new Uint8Array();
  const ref = (value: CoverPictureRef | null): CoverPicture | null =>
    value ? { data: blank, widthPx: value.width, heightPx: value.height } : null;
  const coverWidth = source.cover?.width ?? 0;
  const coverHeight = source.cover?.height ?? 0;
  const composition = composeFromSource(
    source,
    settings,
    {
      front: { data: blank, widthPx: coverWidth || 1600, heightPx: coverHeight || 2560 },
      logo: ref(source.logo),
      photo: ref(source.photo),
    },
    fonts,
  );
  const { page, roles, problems, frontDpi } = composition;
  const spine = spineOf(settings, source);

  return {
    drawing: {
      widthMm: page.widthMm,
      heightMm: page.heightMm,
      bleedMm: page.bleedMm ?? 0,
      trimWidthMm: source.trimWidthMm,
      spineMm: spine.spineMm,
      flapMm: settings.flapMm,
      fills: page.fills,
      overlayFills: page.overlayFills,
      runs: page.runs,
      images: (page.images ?? []).map((image, index) => ({
        role: roles[index] ?? "front",
        xMm: image.xMm,
        topMm: image.topMm,
        widthMm: image.widthMm,
        heightMm: image.heightMm,
        ...(image.clip ? { clip: image.clip } : {}),
      })),
    },
    items: coverChecklist({
      settings,
      hasCover: source.cover !== null,
      frontDpi: coverWidth && coverHeight ? frontDpi : null,
      trim: { widthMm: source.trimWidthMm, heightMm: source.trimHeightMm },
      bookPages: source.bookPages,
      spineMm: spine.spineMm,
      spineHasText: page.runs.some((run) => run.sideways),
      isbn: source.isbn,
      hasLogo: source.logo !== null,
      hasPhoto: source.photo !== null,
      problems,
    }),
    bookPages: source.bookPages,
    calculatedSpineMm: spine.calculatedMm,
    blocked:
      source.cover === null
        ? "Falta la imagen de portada."
        : (problems.find((item) => item.blocking)?.message ?? null),
  };
}
