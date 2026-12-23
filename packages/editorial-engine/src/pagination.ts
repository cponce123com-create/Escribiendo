import {
  computeImageLayout,
  IMAGE_CAPTION_SCALE,
  type EditorialImage,
  type ImageLayout,
} from "./image";
import { dropCapMetrics, normalizeDropCapLines, type DropCapLines } from "./drop-cap";
import { breakIntoLines, measureTextMm, type LineBreak, type MeasureText } from "./measure";
import {
  formatPageNumber,
  type PageNumberingStyle,
  type ResolvedMarginBox,
} from "./page-decoration";
import { breakRunsIntoLines, type InlineFootnote, type InlineRun } from "./rich-text";
import {
  DEFAULT_TYPOGRAPHY_CONFIG,
  withTypographyDefaults,
  type TextAlignment,
  type TypographyConfig,
  type TypographyStyle,
} from "./typography";

/**
 * Motor de paginación.
 *
 * Compone el manuscrito en páginas a partir de la geometría de la maqueta y
 * de la configuración tipográfica, y avisa de los problemas de composición
 * que la edición necesita ver: viudas, huérfanas, desbordes y líneas
 * demasiado largas.
 *
 * La composición se hace por altura, no por número de líneas: así conviven
 * en la misma página un cuerpo de 11 pt y un título de 20 pt sin que la
 * cuenta de líneas tenga que ser la misma para todos.
 */

export type LayoutBlockKind =
  | "title"
  | "body"
  | "firstParagraph"
  | "chapterTitle"
  | "heading1"
  | "heading2"
  | "heading3"
  | "heading4"
  | "blockquote"
  | "code"
  | "list"
  | "rule"
  | "image";

export interface LayoutBlock {
  balanceLines?: boolean;
  endMark?: boolean;
  tableCells?: string[];
  ornament?: "none" | "diamond" | "star" | "leaves";
  /** Separador del manuscrito, independiente de las reglas de los créditos. */
  sceneBreak?: boolean;
  sceneMark?: string;
  /** Párrafo de una cita que sigue a otro de la misma cita: lleva sangría. */
  continuesQuote?: boolean;
  styleOverride?: Partial<
    Pick<
      TypographyStyle,
      | "fontFamily"
      | "alignment"
      | "fontSizePt"
      | "lineHeight"
      | "spaceAfterPt"
      | "spaceBeforePt"
      | "chapterSinkPt"
      | "firstLineIndentMm"
    >
  >;
  /**
   * Entrada de índice. El folio no forma parte del texto: se compone como una
   * columna anclada a la derecha y los líderes se dibujan como geometría.
   */
  tocEntry?: {
    title: string;
    label: string;
    leaders: boolean;
    /** Sección a la que apunta la entrada, para cotejar el folio final. */
    sourceId?: string;
    /** Separación entre el último carácter del título, los líderes y el folio. */
    folioGapMm?: number;
    /** Nivel jerárquico, para sangría en formatos refluibles. */
    level?: number;
  };
  id: string;
  tocTargetId?: string;
  kind: LayoutBlockKind;
  text: string;
  /**
   * Tramos con formato en línea. Si falta, el bloque se compone como texto
   * plano; si está, cada tramo se mide con su estilo.
   */
  runs?: InlineRun[];
  /** Identificador de la sección del libro de la que procede. */
  sectionId?: string;
  /** Título de la sección, para los encabezados de página. */
  sectionTitle?: string;
  /** Página maestra que rige esta sección, si la plantilla la define. */
  pageMaster?: string;
  /** Notas al margen que se anclan a la primera línea de este bloque. */
  marginNotes?: readonly string[];
  /** Abre en página derecha aunque el resto del libro no lo exija. */
  openRecto?: boolean;
  startsChapter?: boolean;
  /** El bloque es el primero de su sección. */
  firstOfSection?: boolean;
  /** Inicial opcional para el primer párrafo del capítulo. */
  dropCapCharacter?: string;
  /** Líneas de cuerpo que ocupa la inicial (2 o 3). */
  dropCapLines?: DropCapLines;
  /** Espacio reservado a la inicial capitular durante sus líneas. */
  dropCapIndentMm?: number;
  /**
   * El bloque tiene que empezar en una página nueva. Se usa para los saltos
   * de página que pide la sección.
   */
  breaksBefore?: boolean;
  /** Referencia de la imagen, cuando `kind` es `image`. */
  image?: EditorialImage;
  /**
   * Alineación propia del bloque, que prevalece sobre la de su clase.
   *
   * Las páginas estructuradas (portadilla, dedicatoria, créditos) usan la
   * misma clase tipográfica que el cuerpo pero no siempre la misma alineación:
   * centrar una dedicatoria no debe obligar a inventar un estilo nuevo.
   */
  alignment?: TextAlignment;
  /**
   * El bloque pertenece a la región inferior de una materia y se ancla al pie
   * del área de texto. El primer bloque anclado de la página absorbe el espacio
   * libre que queda por debajo del contenido, de modo que la región inferior no
   * flota detrás de la superior ni depende de un número fijo de renglones.
   */
  bottomAnchor?: boolean;
  /** Columna acotada solo para los bloques de esta materia. */
  columnWidthMm?: number;
  hideFolio?: boolean;
}

export interface PageGeometry {
  pageWidthMm: number;
  pageHeightMm: number;
  marginTopMm: number;
  marginBottomMm: number;
  marginInnerMm: number;
  marginOuterMm: number;
  gutterMm?: number;
  headerDistanceMm?: number;
  footerDistanceMm?: number;
  /** Cada capítulo empieza en página par (la derecha). */
  chapterStartsRecto?: boolean;
  /** Número de la primera página. */
  firstPageNumber?: number;
  /** Estilo de los folios impresos: arábigo o romano. */
  pageNumbering?: { style?: PageNumberingStyle };
  /** Physical pages preceding the body (cover, preliminaries); independent of folios. */
  physicalPageOffset?: number;
}

export type DiagnosticSeverity = "error" | "warning" | "info";

/** Geometría efectiva de una página, ya resuelta con su página maestra. */
export interface PageFrame {
  pageWidthMm: number;
  pageHeightMm: number;
  marginTopMm: number;
  marginBottomMm: number;
  marginInnerMm: number;
  marginOuterMm: number;
  gutterMm: number;
  headerDistanceMm?: number;
  footerDistanceMm?: number;
}

/** Página maestra: valores que sustituyen a la geometría base. */
export type PageMaster = Partial<PageFrame> & { name?: string };

export type PageMasterMap = Record<string, PageMaster>;

/** Marco que corresponde a una geometría sin página maestra. */
export function frameFromGeometry(geometry: PageGeometry): PageFrame {
  return {
    pageWidthMm: geometry.pageWidthMm,
    pageHeightMm: geometry.pageHeightMm,
    marginTopMm: geometry.marginTopMm,
    marginBottomMm: geometry.marginBottomMm,
    marginInnerMm: geometry.marginInnerMm,
    marginOuterMm: geometry.marginOuterMm,
    gutterMm: geometry.gutterMm ?? 0,
    ...(geometry.headerDistanceMm !== undefined
      ? { headerDistanceMm: geometry.headerDistanceMm }
      : {}),
    ...(geometry.footerDistanceMm !== undefined
      ? { footerDistanceMm: geometry.footerDistanceMm }
      : {}),
  };
}

export interface LayoutDiagnostic {
  code:
    | "WIDOW"
    | "ORPHAN"
    | "OVERFLOW"
    | "LINE_TOO_LONG"
    | "LONG_WORD"
    | "EMPTY_PAGE"
    | "CHAPTER_NOT_ON_RECTO"
    | "FOOTNOTE_OVERFLOW"
    | "TOC_NOT_CONVERGED"
    | "TOC_FOLIO_MISMATCH"
    | "MATTER_LOGO_OMITIDO"
    | "CHAPTER_REPEAT"
    | "CHAPTER_ART"
    | "PAGE_HYPHEN"
    | "LOW_IMAGE_RESOLUTION"
    | "LEGAL_PAGE_INVALID";
  severity: DiagnosticSeverity;
  message: string;
  /** Página en la que se ha detectado, contando desde 1. */
  page?: number;
  sectionId?: string;
  blockId?: string;
}

export interface LaidOutLine {
  tableStrip?: { values: string[]; first: boolean; last: boolean };
  text: string;
  hyphenated: boolean;
  overflow: boolean;
  /** Tramos con su formato, para dibujar la línea con sus estilos. */
  segments?: InlineRun[];
  /**
   * Folio de una entrada de índice y sus líderes, en milímetros relativos al
   * borde izquierdo de la caja de texto. No forma parte de `text`.
   */
  toc?: TocFolioGeometry;
}

/** Columna de folio de una línea de índice, ya medida. */
export interface TocFolioGeometry {
  /** Texto impreso del folio. */
  text: string;
  /** Borde izquierdo del folio. */
  xMm: number;
  /** Ancho medido del folio. */
  widthMm: number;
  /** Inicio del líder; `null` si la plantilla no dibuja puntos. */
  leaderStartMm: number | null;
  /** Fin del líder. */
  leaderEndMm: number | null;
  /** El líder se dibuja punteado. */
  dotted: boolean;
}

export interface LaidOutBlock {
  ornament?: "none" | "diamond" | "star" | "leaves";
  /** Separador del manuscrito, independiente de las reglas de los créditos. */
  sceneBreak?: boolean;
  sceneMark?: string;
  id: string;
  tocTargetId?: string;
  kind: LayoutBlockKind;
  style: TypographyStyle;
  lines: LaidOutLine[];
  /** Espacio en blanco antes del bloque, en milímetros. */
  spaceBeforeMm: number;
  /** Espacio en blanco después del bloque, en milímetros. */
  spaceAfterMm: number;
  sectionId?: string;
  sectionTitle?: string;
  startsChapter?: boolean;
  /** El bloque es el primero de su sección. */
  firstOfSection?: boolean;
  /** El bloque continúa de un párrafo partido en la página anterior. */
  continues?: boolean;
  continued?: boolean;
  /** Inicial opcional para la primera línea del párrafo. */
  dropCapCharacter?: string;
  /** Líneas de cuerpo que ocupa la inicial. */
  dropCapLines?: DropCapLines;
  /** Cuerpo de la inicial, en puntos. */
  dropCapSizePt?: number;
  /** Espacio reservado a la inicial capitular durante sus líneas. */
  dropCapIndentMm?: number;
  /** Sangría aplicada solo a la primera línea del primer fragmento. */
  firstLineIndentMm?: number;
  /** Imagen y su caja compuesta, cuando el bloque es una imagen. */
  image?: EditorialImage;
  imageLayout?: ImageLayout;
}

/** Nota al pie compuesta en una página. */
export interface LaidOutFootnote {
  id: string;
  number: number;
  /** Texto original de la nota, sin el número. */
  text: string;
  /** Líneas ya compuestas, con el número delante de la primera. */
  lines: string[];
}

/** Nota al margen compuesta en la columna exterior de una página. */
export interface LaidOutMarginNote {
  text: string;
  /** Líneas ya compuestas al ancho de la columna exterior. */
  lines: string[];
  /** Distancia desde el borde superior del área de texto, en milímetros. */
  yMm: number;
  heightMm: number;
}

export interface LaidOutPage {
  hideFolio?: boolean;
  /** Número de página, contando desde 1. */
  index: number;
  /** Notas al margen ya compuestas, con su posición vertical. */
  marginNotes?: LaidOutMarginNote[];
  /** Folio impreso. */
  folio: number;
  /** Folio tal como se imprime, con el estilo de numeración aplicado. */
  folioLabel?: string;
  /** Cajas de margen ya compuestas (cabeceras, folios, autoría). */
  marginBoxes?: ResolvedMarginBox[];
  /** Marco efectivo de la página (tamaño y márgenes). */
  frame?: PageFrame;
  /** Página maestra aplicada, si la sección la declara. */
  pageMaster?: string;
  /** `recto` es la página derecha (impar), `verso` la izquierda. */
  side: "recto" | "verso";
  blocks: LaidOutBlock[];
  /** Altura ocupada en la página, incluidas las notas, en milímetros. */
  usedHeightMm: number;
  /** Altura disponible, en milímetros. */
  totalHeightMm: number;
  /** Notas al pie que corresponden a llamadas de esta página. */
  footnotes: LaidOutFootnote[];
  /** Altura reservada por las notas al pie, en milímetros. */
  footnotesHeightMm: number;
  /** Encabezado de la página. */
  runningHead: string | null;
  /** Página en blanco insertada para forzar un comienzo en par. */
  blank: boolean;
}

export interface PaginationResult {
  pages: LaidOutPage[];
  diagnostics: LayoutDiagnostic[];
  /** Ancho del área de texto, en milímetros. */
  textWidthMm: number;
  /** Alto del área de texto, en milímetros. */
  textHeightMm: number;
}

const POINTS_TO_MM = 25.4 / 72;

/** Proporción del cuerpo que se usa para las notas al pie. */
const FOOTNOTE_SCALE = 0.78;
/** Interlineado de las notas, más compacto que el del cuerpo. */
const FOOTNOTE_LINE_HEIGHT = 1.3;
/** Separación entre dos notas consecutivas. */
const FOOTNOTE_GAP_MM = 1.5;
/** Espacio de la línea separadora antes de la primera nota. */
const FOOTNOTE_SEPARATOR_MM = 3;
/** Caída tipográfica que separa el título de capítulo del borde superior. */
export const CHAPTER_TITLE_SINK_PT = 36;

/** Indica si la clase de bloque se compone en negrita. */
export function isHeadingKind(kind: LayoutBlockKind): boolean {
  return kind === "title" || kind === "chapterTitle" || kind.startsWith("heading");
}

function toMm(points: number): number {
  return points * POINTS_TO_MM;
}

function styleFor(config: TypographyConfig, kind: LayoutBlockKind): TypographyStyle {
  switch (kind) {
    case "title":
    case "heading1":
    case "chapterTitle":
      return config.heading1;
    case "heading2":
      return config.heading2;
    case "heading3":
      return config.heading3;
    case "heading4":
      return config.heading4;
    case "blockquote":
      return config.blockquote;
    case "code":
      return config.code;
    case "list":
      return config.list;
    case "firstParagraph":
      return config.firstParagraph;
    case "body":
    case "rule":
    case "image":
      return config.body;
  }
}

/** Altura de una línea, en milímetros. */
export function lineHeightMm(style: TypographyStyle): number {
  return toMm(style.fontSizePt * style.lineHeight);
}

/** Ancho y alto del área de texto. */
export function textBlockSize(geometry: PageGeometry): { widthMm: number; heightMm: number } {
  const widthMm =
    geometry.pageWidthMm -
    geometry.marginInnerMm -
    geometry.marginOuterMm -
    (geometry.gutterMm ?? 0);

  const heightMm = geometry.pageHeightMm - geometry.marginTopMm - geometry.marginBottomMm;

  return { widthMm, heightMm };
}

/** Compone el manuscrito en páginas, de una vez. */
export function paginate(...input: Parameters<typeof paginateSteps>): PaginationResult {
  const steps = paginateSteps(...input);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/**
 * Compone el manuscrito deteniéndose entre bloques.
 *
 * El resultado es el de `paginate`. Las pausas permiten a quien lo recorre
 * atender otras peticiones: un libro largo tarda segundos en un servidor
 * pequeño y, sin ellas, nadie más podía guardar mientras tanto.
 */
export function* paginateSteps(
  blocks: LayoutBlock[],
  geometry: PageGeometry,
  typographyInput: unknown,
  measure?: MeasureText,
  masters?: PageMasterMap,
  reuseLines?: (input: unknown, compute: () => LaidOutLine[]) => LaidOutLine[],
): Generator<void, PaginationResult, void> {
  const typography = withTypographyDefaults(typographyInput ?? DEFAULT_TYPOGRAPHY_CONFIG);
  const diagnostics: LayoutDiagnostic[] = [];
  const baseSize = textBlockSize(geometry);
  let widthMm = baseSize.widthMm;
  let heightMm = baseSize.heightMm;
  let frame = frameFromGeometry(geometry);
  let currentMaster: string | undefined;

  const pages: LaidOutPage[] = [];
  const chapterStartsRecto = geometry.chapterStartsRecto ?? true;
  const firstPageNumber = geometry.firstPageNumber ?? 1;
  const numberingStyle = geometry.pageNumbering?.style ?? "arabic";
  const minAtBottom = typography.widowOrphan.minLinesAtBottom;
  const minAtTop = typography.widowOrphan.minLinesAtTop;
  // Mínimo profesional al que se puede ceder para no dejar un hueco al pie.
  // El control estricto lo ha pedido expresamente el editor y no cede.
  const relaxedMinimum = typography.body.control === "strict" ? Infinity : 2;

  let currentBlocks: LaidOutBlock[] = [];
  let usedHeightMm = 0;
  let currentFootnotes: LaidOutFootnote[] = [];
  type PendingMarginNote = LaidOutMarginNote & { blockId: string };
  let currentMarginNotes: PendingMarginNote[] = [];
  let footnotesHeightMm = 0;
  let currentRunningHead: string | null = null;
  let pageIndex = 0;

  const footnoteFontSizePt = typography.body.fontSizePt * FOOTNOTE_SCALE;
  const footnoteLineHeightMm = toMm(footnoteFontSizePt * FOOTNOTE_LINE_HEIGHT);

  const pageSide = (index: number): "recto" | "verso" =>
    (index - 1 + (geometry.physicalPageOffset ?? 0)) % 2 === 0 ? "recto" : "verso";

  /**
   * Bloques que forman la región inferior de una materia.
   *
   * Se guardan por id porque el mismo bloque puede llegar partido entre dos
   * páginas: solo la primera parte ancla la región, no su continuación.
   */
  const unnumbered = new Set(blocks.filter((b) => b.hideFolio).map((b) => b.id));
  const bottomAnchoredIds = new Set(
    blocks.filter((block) => block.bottomAnchor === true).map((block) => block.id),
  );

  /**
   * Centra en vertical las ilustraciones que se han quedado solas en la página.
   *
   * Pegadas al borde superior de una página vacía parecen un error de caja. En
   * vertical se toma el centro de la hoja; en horizontal, el del área de texto,
   * que ya descuenta lo que se come la encuadernación.
   */
  const centerIsolatedImages = (): boolean => {
    const first = currentBlocks[0];
    const last = currentBlocks.at(-1);

    if (
      !first ||
      !last ||
      currentFootnotes.length > 0 ||
      currentMarginNotes.length > 0 ||
      !currentBlocks.every(
        (block) => block.image?.placement === "auto" || block.image?.placement === "page",
      )
    )
      return false;

    first.spaceBeforeMm = 0;
    last.spaceAfterMm = 0;
    const contentMm = currentBlocks.reduce(
      (total, block) =>
        total + block.spaceBeforeMm + (block.imageLayout?.totalHeightMm ?? 0) + block.spaceAfterMm,
      0,
    );
    const pageCenter = (frame.pageHeightMm - contentMm) / 2 - frame.marginTopMm;
    first.spaceBeforeMm = Math.min(Math.max(0, pageCenter), Math.max(0, heightMm - contentMm));
    usedHeightMm = first.spaceBeforeMm + contentMm;
    return true;
  };

  const flushPage = (blank = false): void => {
    // La región inferior de una materia se ancla al pie del área de texto: el
    // espacio libre se suma al primer bloque anclado. Así la posición no
    // depende de contar renglones y la vista previa y el PDF comparten la
    // misma geometría.
    const anchorIndex = currentBlocks.findIndex(
      (block) => block.continued !== true && bottomAnchoredIds.has(block.id),
    );
    const anchor = anchorIndex >= 0 ? currentBlocks[anchorIndex] : undefined;

    if (anchor) {
      anchor.spaceBeforeMm += Math.max(0, heightMm - usedHeightMm);
      usedHeightMm = heightMm;
    }

    const isolated = !anchor && centerIsolatedImages();

    pageIndex += 1;

    const folio = firstPageNumber + pageIndex - 1;
    const pageBlockIds = new Set(currentBlocks.map((block) => block.id));
    const placedNotes = currentMarginNotes.filter((note) => pageBlockIds.has(note.blockId));
    const carriedNotes = currentMarginNotes.filter((note) => !pageBlockIds.has(note.blockId));
    const sortedNotes = [...placedNotes].sort((a, b) => a.yMm - b.yMm);
    let noteCursor = 0;

    for (const note of sortedNotes) {
      note.yMm = Math.max(note.yMm, noteCursor);
      noteCursor = note.yMm + note.heightMm + 2;
    }

    pages.push({
      index: pageIndex,
      folio,
      folioLabel: formatPageNumber(folio, numberingStyle),
      side: pageSide(pageIndex),
      blocks: currentBlocks,
      usedHeightMm,
      totalHeightMm: heightMm,
      frame: { ...frame },
      // Una lámina no lleva folio ni encabezado a la vista, aunque cuenta.
      ...(isolated || currentBlocks.some((b) => unnumbered.has(b.id)) ? { hideFolio: true } : {}),
      ...(currentMaster ? { pageMaster: currentMaster } : {}),
      ...(sortedNotes.length > 0
        ? {
            marginNotes: sortedNotes.map((note) => ({
              text: note.text,
              lines: note.lines,
              yMm: note.yMm,
              heightMm: note.heightMm,
            })),
          }
        : {}),
      footnotes: currentFootnotes,
      footnotesHeightMm,
      // La página que abre un capítulo lleva el título en el cuerpo; repetirlo
      // como encabezado sería una duplicación visible.
      runningHead:
        blank || currentBlocks.some((block) => block.kind === "title") ? null : currentRunningHead,
      blank,
    });

    currentBlocks = [];
    currentFootnotes = [];
    currentMarginNotes = carriedNotes.map((note) => ({ ...note, yMm: 0 }));
    usedHeightMm = 0;
    footnotesHeightMm = 0;
  };

  const placeBlock = (block: LaidOutBlock, height: number): void => {
    currentBlocks.push(block);
    usedHeightMm += height;
  };

  /** Compone las notas al margen de un bloque y las ancla a su primera línea. */
  const registerMarginNotes = (block: LayoutBlock, topMm: number): void => {
    if (!block.marginNotes?.length) {
      return;
    }

    const noteFontSizePt = 8;
    const noteLineHeightMm = (noteFontSizePt * 1.25 * 25.4) / 72;
    const noteWidthMm = Math.max(16, frame.marginOuterMm - 4);

    for (const text of block.marginNotes) {
      const clean = text.trim();

      if (!clean) {
        continue;
      }

      const lines = breakIntoLines(clean, {
        fontFamily: typography.body.fontFamily,
        fontSizePt: noteFontSizePt,
        letterSpacingPt: 0,
        lineWidthMm: noteWidthMm,
        hyphenation: false,
        ...(measure ? { measure } : {}),
      }).map((line) => line.text);

      currentMarginNotes.push({
        blockId: block.id,
        text: clean,
        lines,
        yMm: topMm,
        heightMm: lines.length * noteLineHeightMm,
      });
    }
  };

  /** Compone el texto de una nota con el cuerpo menor y el ancho útil. */
  const composeFootnote = (reference: InlineFootnote): LaidOutFootnote => {
    const lines = breakIntoLines(`${reference.number}. ${reference.note}`, {
      fontFamily: typography.body.fontFamily,
      fontSizePt: footnoteFontSizePt,
      letterSpacingPt: 0,
      lineWidthMm: widthMm,
      hyphenation: typography.body.hyphenation,
      ...(measure ? { measure } : {}),
    });

    return {
      id: reference.id,
      number: reference.number,
      text: reference.note,
      lines: lines.map((line) => line.text),
    };
  };

  /** Notas nuevas que aparecen en un grupo de líneas, sin repetir las ya puestas. */
  const newFootnotesIn = (lines: ReadonlyArray<{ segments?: InlineRun[] }>): LaidOutFootnote[] => {
    const known = new Set(currentFootnotes.map((footnote) => footnote.id));
    const result: LaidOutFootnote[] = [];

    for (const line of lines) {
      for (const segment of line.segments ?? []) {
        const reference = segment.footnote;

        if (!reference || known.has(reference.id)) {
          continue;
        }

        known.add(reference.id);
        result.push(composeFootnote(reference));
      }
    }

    return result;
  };

  /** Altura que añaden unas notas, incluida la línea separadora si es la primera. */
  const footnoteHeight = (notes: readonly LaidOutFootnote[]): number => {
    if (notes.length === 0) {
      return 0;
    }

    const separator = currentFootnotes.length === 0 ? FOOTNOTE_SEPARATOR_MM : 0;
    return (
      separator +
      notes.reduce(
        (total, note) => total + note.lines.length * footnoteLineHeightMm + FOOTNOTE_GAP_MM,
        0,
      )
    );
  };

  /** Registra las notas de un grupo de líneas y descuenta su altura de la página. */
  const registerFootnotes = (lines: ReadonlyArray<{ segments?: InlineRun[] }>): number => {
    const notes = newFootnotesIn(lines);

    if (notes.length === 0) {
      return 0;
    }

    const height = footnoteHeight(notes);
    currentFootnotes.push(...notes);
    footnotesHeightMm += height;
    usedHeightMm += height;

    return height;
  };

  /** Aire sobre una imagen: ninguno al principio de la página ni tras un título u otra imagen. */
  const imageSpaceBefore = (own: number, line: number): number => {
    const previous = currentBlocks.at(-1);
    if (!previous) return 0;
    return isHeadingKind(previous.kind) || previous.kind === "image" ? own : Math.max(own, line);
  };

  let fullFrame: PageFrame | undefined;
  for (const [blockIndex, block] of blocks.entries()) {
    yield;
    if (fullFrame && !block.columnWidthMm) {
      if (currentBlocks.length) flushPage();
      frame = fullFrame;
      fullFrame = undefined;
      widthMm = textBlockSize(frame).widthMm;
    }
    const masterName = block.pageMaster;

    if (masterName && masterName !== currentMaster && masters?.[masterName]) {
      if (currentBlocks.length > 0) {
        flushPage();
      }

      currentMaster = masterName;
      frame = { ...frameFromGeometry(geometry), ...masters[masterName] };
      const size = textBlockSize(frame);
      widthMm = size.widthMm;
      heightMm = size.heightMm;
    }

    if (block.columnWidthMm && !fullFrame && widthMm > block.columnWidthMm) {
      if (currentBlocks.length) flushPage();
      fullFrame = frame;
      const spare = widthMm - block.columnWidthMm;
      const inset = Math.min(7, spare / 2);
      const recto = pageSide(pageIndex + 1) === "recto";
      frame = {
        ...frame,
        marginInnerMm: frame.marginInnerMm + (recto ? inset : spare - inset),
        marginOuterMm: frame.marginOuterMm + (recto ? spare - inset : inset),
      };
      widthMm = block.columnWidthMm;
    }
    const abreCapitulo = block.startsChapter === true;
    const cortaPagina = block.breaksBefore === true || block.openRecto === true;

    if (abreCapitulo || cortaPagina) {
      // Un capítulo o un bloque con salto propio empieza en página nueva. Si
      // la página en curso ya tiene contenido, se cierra **con su contenido**:
      // marcar como en blanco una página compuesta esconde texto que sí va en
      // el archivo final.
      if (currentBlocks.length > 0) {
        flushPage();
      }
    }

    if ((abreCapitulo && chapterStartsRecto) || block.openRecto) {
      // Se insertan páginas vacías hasta que la siguiente sea un recto. La
      // página insertada no tiene bloques: está realmente en blanco.
      while (pageSide(pageIndex + 1) !== "recto") {
        flushPage(true);

        diagnostics.push({
          code: "CHAPTER_NOT_ON_RECTO",
          severity: "info",
          message: "Se ha insertado una página en blanco para que la sección abra a la derecha.",
          page: pageIndex,
          sectionId: block.sectionId,
        });
      }
    }

    if (block.sectionTitle && block.sectionTitle !== currentRunningHead) {
      currentRunningHead = block.sectionTitle;
    }

    const baseStyle = { ...styleFor(typography, block.kind), ...block.styleOverride };
    const chapterStyle =
      block.kind === "chapterTitle"
        ? {
            ...baseStyle,
            spaceBeforePt:
              baseStyle.spaceBeforePt + (baseStyle.chapterSinkPt ?? CHAPTER_TITLE_SINK_PT),
          }
        : baseStyle;
    // La alineación del bloque manda sobre la de su clase: así una página
    // centrada no obliga a crear un estilo tipográfico por cada materia.
    const style: TypographyStyle = block.alignment
      ? { ...chapterStyle, alignment: block.alignment }
      : chapterStyle;
    const spaceBeforeMm =
      toMm(style.spaceBeforePt) + (block.ornament && block.ornament !== "none" ? 10 : 0);
    let spaceAfterMm = toMm(style.spaceAfterPt);
    const lineHeight = lineHeightMm(style);

    registerMarginNotes(block, usedHeightMm + spaceBeforeMm);

    if (block.kind === "rule") {
      // Un separador de escena respira: media línea en blanco antes y otra
      // después. Suman una línea entera, así el texto que sigue no se sale de
      // la retícula. Arriba de una página no hace falta el aire de antes.
      const breath = block.sceneBreak ? lineHeight / 2 : 0;
      const ruleBefore = spaceBeforeMm + (usedHeightMm > 0 ? breath : 0);
      const ruleAfter = spaceAfterMm + breath;
      const height = ruleBefore + lineHeight + ruleAfter;
      // Un separador de escena no puede cerrar la página: el lector no sabría
      // si la escena cambia. Viaja con las primeras líneas de lo que sigue.
      const following = blocks[blockIndex + 1];
      const keepWithNext =
        block.sceneBreak &&
        following &&
        following.kind !== "rule" &&
        !following.startsChapter &&
        !following.breaksBefore
          ? Math.max(1, minAtBottom) * lineHeight
          : 0;

      if (usedHeightMm + height + keepWithNext > heightMm && usedHeightMm > 0) {
        flushPage();
      }

      placeBlock(
        {
          ...(block.sceneBreak ? { sceneBreak: true } : {}),
          ...(block.sceneMark ? { sceneMark: block.sceneMark } : {}),
          id: block.id,
          kind: block.kind,
          style,
          lines: [],
          spaceBeforeMm: ruleBefore,
          spaceAfterMm: ruleAfter,
          sectionId: block.sectionId,
          sectionTitle: block.sectionTitle,
          startsChapter: block.startsChapter,
          firstOfSection: block.firstOfSection,
        },
        height,
      );
      continue;
    }

    if (block.kind === "image") {
      // El espacio anterior y posterior también ocupa página: la imagen debe
      // caber con ellos, no solo con su pie.
      const availableHeightMm = Math.max(12, heightMm - spaceBeforeMm - spaceAfterMm);
      const imageLayout = computeImageLayout(block.image, {
        textWidthMm: widthMm,
        textHeightMm: availableHeightMm,
        captionFontFamily: typography.body.fontFamily,
        captionFontSizePt: typography.body.fontSizePt * IMAGE_CAPTION_SCALE,
        ...(measure ? { measure } : {}),
      });
      const placement = block.image?.placement;

      if (placement === "page" && currentBlocks.length > 0) flushPage();
      if (
        usedHeightMm +
          (placement ? 0 : spaceBeforeMm + spaceAfterMm) +
          imageLayout.totalHeightMm +
          (placement ? imageSpaceBefore(spaceBeforeMm, lineHeight) : 0) >
          heightMm &&
        usedHeightMm > 0
      ) {
        flushPage();
      }

      let before = spaceBeforeMm;
      let after = spaceAfterMm;

      if (placement) {
        // Una línea en blanco antes y otra después, y el conjunto redondeado a
        // líneas enteras: el texto que sigue conserva la retícula y las líneas
        // de las dos caras de la hoja coinciden.
        before = imageSpaceBefore(spaceBeforeMm, lineHeight);
        after = Math.max(spaceAfterMm, lineHeight);
        const total = before + imageLayout.totalHeightMm + after;
        const slack = Math.ceil(total / lineHeight - 1e-6) * lineHeight - total;
        if (before > 0) before += slack / 2;
        after += before > 0 ? slack / 2 : slack;
        const free = Math.max(0, heightMm - usedHeightMm - imageLayout.totalHeightMm);
        before = Math.min(before, free);
        after = Math.min(after, free - before);
      }

      placeBlock(
        {
          id: block.id,
          kind: block.kind,
          style,
          lines: [],
          spaceBeforeMm: before,
          spaceAfterMm: after,
          sectionId: block.sectionId,
          sectionTitle: block.sectionTitle,
          startsChapter: block.startsChapter,
          firstOfSection: block.firstOfSection,
          image: block.image,
          imageLayout,
        },
        before + imageLayout.totalHeightMm + after,
      );
      if (placement === "page") flushPage();
      continue;
    }

    const previous = blocks[blockIndex - 1];
    const indentMm =
      block.styleOverride?.firstLineIndentMm ??
      (block.kind === "blockquote" && block.continuesQuote
        ? typography.body.firstLineIndentMm
        : undefined) ??
      // Tras un separador de escena el párrafo arranca sin sangría, como al
      // empezar el capítulo.
      (block.kind === "body" && (block.firstOfSection || previous?.sceneBreak === true)
        ? typography.firstParagraphNoIndent
          ? 0
          : typography.bodyFirstLineIndentMm
        : block.kind === "firstParagraph"
          ? 0
          : style.firstLineIndentMm);

    const dropCapLines = normalizeDropCapLines(block.dropCapLines);
    const dropCap = block.dropCapCharacter
      ? dropCapMetrics(
          block.dropCapCharacter,
          {
            fontFamily: style.fontFamily,
            fontSizePt: style.fontSizePt,
            letterSpacingPt: style.letterSpacingPt,
            uppercase: style.uppercase,
            bold: isHeadingKind(block.kind),
          },
          dropCapLines,
          measure,
        )
      : null;
    const dropCapIndentMm = dropCap?.advanceMm ?? 0;
    const dropCapFields = dropCap
      ? { dropCapSizePt: dropCap.sizePt, dropCapLines: dropCap.lines }
      : {};
    const breakOptions = {
      fontFamily: style.fontFamily,
      fontSizePt: style.fontSizePt,
      letterSpacingPt: style.letterSpacingPt,
      uppercase: style.uppercase,
      smallCaps: style.smallCaps,
      lineWidthMm: widthMm,
      firstLineIndentMm: indentMm + dropCapIndentMm,
      ...(dropCap
        ? {
            lineIndentsMm: Array.from({ length: dropCap.lines }, (_, lineIndex) =>
              lineIndex === 0 ? indentMm + dropCapIndentMm : dropCapIndentMm,
            ),
          }
        : {}),
      control: style.control,
      italic: block.kind === "blockquote",
      allowShrink: !dropCap,
      balanced: style.balanced === true && style.alignment === "justify" && block.kind === "body",
      hyphenation: style.hyphenation,
      // Los títulos se componen en negrita: si se midieran como redonda, la
      // línea cabría en el cálculo y se saldría en el papel.
      bold: isHeadingKind(block.kind),
      ...(measure ? { measure } : {}),
    };

    const wrapAt = (options: typeof breakOptions): LaidOutLine[] =>
      block.runs && block.runs.length > 0
        ? breakRunsIntoLines(block.runs, options)
        : breakIntoLines(block.text, options).map((line) => ({
            ...line,
            segments: [{ text: line.text }],
          }));

    const balanceTitle =
      (block.balanceLines ||
        ((block.kind === "chapterTitle" || (block.kind === "body" && style.balanced === true)) &&
          style.alignment === "center")) &&
      !block.tocEntry &&
      !dropCap &&
      !indentMm;
    const wrap = () => {
      let best = wrapAt(breakOptions);
      if (
        !balanceTitle ||
        best.length < 2 ||
        best.length > 5 ||
        best.some((l) => l.overflow || l.hyphenated)
      )
        return best;
      // Buscar el ancho más estrecho que mantenga todos los renglones.
      const count = best.length;
      let low = widthMm / 2,
        high = widthMm;
      for (let pass = 0; pass < 7; pass++) {
        const mid = (low + high) / 2;
        const candidate = wrapAt({ ...breakOptions, lineWidthMm: mid });
        if (candidate.length === count && candidate.every((l) => !l.overflow && !l.hyphenated)) {
          high = mid;
          best = candidate;
        } else low = mid;
      }
      return best;
    };
    const composeRow = (cells: string[]): LaidOutLine[] => {
      const columns = cells.map((text) =>
        breakIntoLines(text, {
          ...breakOptions,
          lineWidthMm: Math.max(1, widthMm / cells.length - 2),
          firstLineIndentMm: 0,
          balanced: false,
        }),
      );
      const height = Math.max(1, ...columns.map((c) => c.length));
      return Array.from({ length: height }, (_, i) => {
        const values = columns.map((c) => c[i]?.text ?? "");
        return {
          text: values.join(" | "),
          hyphenated: false,
          overflow: columns.some((c) => c[i]?.overflow),
          tableStrip: { values, first: i === 0, last: i === height - 1 },
        };
      });
    };
    let lines = block.tableCells?.length
      ? composeRow(block.tableCells)
      : reuseLines && !block.tocEntry
        ? reuseLines([block.text, block.runs, breakOptions, balanceTitle], wrap)
        : wrap();
    if (block.tocEntry) {
      const entry = block.tocEntry;
      const measureString = (text: string) => measureTextMm(text, { ...breakOptions });
      const gapMm = Math.max(0, entry.folioGapMm ?? 1.5);
      const labelWidth = measureString(entry.label);
      // El folio se ancla al borde derecho de la caja: su columna empieza donde
      // termina el ancho útil menos el ancho medido del número.
      const folioXMm = Math.max(0, widthMm - labelWidth);
      const titles = breakIntoLines(entry.title, {
        ...breakOptions,
        lineWidthMm: Math.max(10, folioXMm - gapMm),
      });

      lines = titles.map((line, index) => {
        const segments = [{ text: line.text }];

        if (index !== titles.length - 1) {
          return { ...line, segments };
        }

        const titleEndMm = (index === 0 ? indentMm : 0) + measureString(line.text);
        const leaderStartMm = titleEndMm + gapMm;
        const leaderEndMm = folioXMm - gapMm;
        const hasLeader = entry.leaders && leaderEndMm - leaderStartMm >= 0.5;

        return {
          ...line,
          segments,
          toc: {
            text: entry.label,
            xMm: folioXMm,
            widthMm: labelWidth,
            leaderStartMm: hasLeader ? leaderStartMm : null,
            leaderEndMm: hasLeader ? leaderEndMm : null,
            dotted: entry.leaders,
          },
        };
      });
    }
    if (lines.length === 0) {
      continue;
    }

    if (lines.some((line) => line.overflow)) {
      diagnostics.push({
        code: "LONG_WORD",
        severity: "warning",
        message:
          "Hay una palabra más ancha que el área de texto. Reduce el tamaño de letra, amplía la caja o activa el guionado.",
        sectionId: block.sectionId,
        blockId: block.id,
      });
    }

    // Un título no puede quedar solo al pie de una página: debe caber con
    // algunas líneas del bloque que le sigue.
    if (style.keepWithNext) {
      const needed = spaceBeforeMm + lines.length * lineHeight + minAtBottom * lineHeight;

      if (usedHeightMm + needed > heightMm && usedHeightMm > 0) {
        flushPage();
      }
    }

    // Reservar la altura de la capitular aunque el párrafo sea un diálogo breve.
    if (dropCap && lines.length > 0 && lines.length < dropCap.lines)
      spaceAfterMm = Math.max(spaceAfterMm, (dropCap.lines - lines.length) * lineHeight);
    const nextBlock = blocks[blockIndex + 1];
    // Solo se reserva espacio en el último fragmento. Las cartas extensas se
    // siguen paginando y nunca se unen dos citas distintas ni se cruzan saltos.
    const followingSpace = () => {
      if (
        !nextBlock ||
        nextBlock.sectionId !== block.sectionId ||
        nextBlock.breaksBefore ||
        nextBlock.openRecto ||
        nextBlock.startsChapter
      )
        return 0;
      if (nextBlock.endMark && block.kind === "body") {
        const endStyle = { ...typography.body, ...nextBlock.styleOverride };
        return toMm(endStyle.spaceBeforePt + endStyle.spaceAfterPt) + lineHeightMm(endStyle);
      }
      if (
        block.kind !== "blockquote" ||
        nextBlock.kind !== "blockquote" ||
        !nextBlock.continuesQuote
      )
        return 0;
      const first = !block.continuesQuote && lines.length <= 2;
      const last = !blocks[blockIndex + 2]?.continuesQuote;
      if (!first && !last) return 0;
      const nextStyle = { ...typography.blockquote, ...nextBlock.styleOverride };
      const opts = {
        ...breakOptions,
        firstLineIndentMm:
          nextBlock.styleOverride?.firstLineIndentMm ?? typography.body.firstLineIndentMm,
        fontSizePt: nextStyle.fontSizePt,
        fontFamily: nextStyle.fontFamily,
        hyphenation: nextStyle.hyphenation,
      };
      const nextLines: LaidOutLine[] = nextBlock.runs?.length
        ? breakRunsIntoLines(nextBlock.runs, opts)
        : breakIntoLines(nextBlock.text, opts);
      if (!nextLines.length || (!first && nextLines.length > 2)) return 0;
      const min = Math.max(2, minAtBottom);
      const count = nextLines.length < min + minAtTop ? nextLines.length : min;
      return (
        toMm(nextStyle.spaceBeforePt + (count === nextLines.length ? nextStyle.spaceAfterPt : 0)) +
        count * lineHeightMm(nextStyle) +
        footnoteHeight(newFootnotesIn(nextLines.slice(0, count)))
      );
    };
    const reserve = followingSpace();
    const keepAfter =
      reserve +
        spaceAfterMm +
        Math.min(lines.length, Math.max(2, minAtTop)) * lineHeight +
        spaceBeforeMm <=
      heightMm
        ? reserve
        : 0;
    const closesSection =
      block.kind === "body" &&
      !!block.sectionId &&
      (!nextBlock ||
        ((nextBlock.startsChapter || nextBlock.breaksBefore) &&
          nextBlock.sectionId !== block.sectionId));
    let pending = lines;
    let isFirstChunk = true;

    /**
     * Líneas que caben teniendo en cuenta las notas que arrastran.
     *
     * No basta con dividir la altura entre el interlineado: una llamada puede
     * añadir varias líneas al pie y dejar sin sitio al texto que la contiene.
     */
    const capacityFor = (candidate: readonly LaidOutLine[], before: number): number => {
      let max = Math.min(
        candidate.length,
        Math.max(0, Math.floor((heightMm - usedHeightMm - before) / lineHeight)),
      );

      while (max > 0) {
        const notes = newFootnotesIn(candidate.slice(0, max));
        const added = footnoteHeight(notes);
        const after =
          max === candidate.length
            ? spaceAfterMm +
              (usedHeightMm > 0 ||
              before + max * lineHeight + spaceAfterMm + added + keepAfter <= heightMm
                ? keepAfter
                : 0)
            : 0;

        if (before + max * lineHeight + after + added <= heightMm - usedHeightMm) {
          return max;
        }

        max -= 1;
      }

      return 0;
    };

    let triedWithoutHyphens = false;
    while (pending.length > 0) {
      const before = isFirstChunk ? spaceBeforeMm : 0;
      const capacity = capacityFor(pending, before);

      if (capacity <= 0) {
        if (usedHeightMm > 0) {
          flushPage();
          continue;
        }

        // La línea cabe, pero su nota no: se conserva todo y se avisa. Es
        // preferible una nota que se sale del área a una nota que desaparece.
        if (before + lineHeight <= heightMm) {
          const first = pending.slice(0, 1);
          registerFootnotes(first);

          placeBlock(
            {
              id: block.id,
              ...(block.tocTargetId ? { tocTargetId: block.tocTargetId } : {}),
              kind: block.kind,
              style,
              lines: first.map(toLaidOutLine),
              spaceBeforeMm: before,
              ...(isFirstChunk && block.ornament ? { ornament: block.ornament } : {}),
              spaceAfterMm: 0,
              sectionId: block.sectionId,
              sectionTitle: block.sectionTitle,
              startsChapter: block.startsChapter,
              firstOfSection: block.firstOfSection,
              continued: !isFirstChunk,
              firstLineIndentMm: isFirstChunk ? indentMm : 0,
              dropCapCharacter: isFirstChunk ? block.dropCapCharacter : undefined,
              dropCapIndentMm: isFirstChunk ? dropCapIndentMm : undefined,
              ...(isFirstChunk ? dropCapFields : {}),
            },
            before + lineHeight,
          );

          diagnostics.push({
            code: "FOOTNOTE_OVERFLOW",
            severity: "warning",
            message: `La nota ${first[0]?.segments?.find((segment) => segment.footnote)?.footnote?.number ?? ""} no cabe en la página con su llamada. Se ha conservado y la maqueta debe revisarse.`,
            page: pageIndex + 1,
            sectionId: block.sectionId,
            blockId: block.id,
          });

          pending = pending.slice(1);
          flushPage();
          isFirstChunk = false;
          continue;
        }

        // Ni una línea cabe en una página vacía: la maqueta es inviable.
        diagnostics.push({
          code: "OVERFLOW",
          severity: "error",
          message:
            "El área de texto no tiene altura suficiente para una sola línea con este tamaño de letra. Revisa los márgenes y el cuerpo.",
          page: pageIndex + 1,
          sectionId: block.sectionId,
          blockId: block.id,
        });
        break;
      }

      if (pending.length <= capacity) {
        registerFootnotes(pending);

        placeBlock(
          {
            id: block.id,
            ...(block.tocTargetId ? { tocTargetId: block.tocTargetId } : {}),
            kind: block.kind,
            style,
            lines: pending.map(toLaidOutLine),
            spaceBeforeMm: before,
            ...(isFirstChunk && block.ornament ? { ornament: block.ornament } : {}),
            spaceAfterMm: spaceAfterMm,
            sectionId: block.sectionId,
            sectionTitle: block.sectionTitle,
            startsChapter: block.startsChapter,
            firstOfSection: block.firstOfSection,
            continued: !isFirstChunk,
            firstLineIndentMm: isFirstChunk ? indentMm : 0,
            dropCapCharacter: isFirstChunk ? block.dropCapCharacter : undefined,
            dropCapIndentMm: isFirstChunk ? dropCapIndentMm : undefined,
            ...(isFirstChunk ? dropCapFields : {}),
          },
          before + pending.length * lineHeight + spaceAfterMm,
        );
        pending = [];
        break;
      }

      // El bloque no cabe entero: hay que partirlo.
      // Si con los mínimos de la edición el párrafo entero saltaría de página y
      // dejaría renglones vacíos al pie, se reparte con dos y dos líneas.
      const splits = (bottom: number, top: number): boolean =>
        capacity >= bottom && pending.length - bottom >= top;
      const relax =
        !splits(minAtBottom, minAtTop) && splits(relaxedMinimum, relaxedMinimum) && !dropCap;
      const bottomLines = relax ? Math.min(minAtBottom, relaxedMinimum) : minAtBottom;
      const topLines = relax ? Math.min(minAtTop, relaxedMinimum) : minAtTop;
      const minimum = isFirstChunk && dropCap ? Math.max(minAtBottom, dropCap.lines) : bottomLines;
      if (capacity < minimum && usedHeightMm > 0) {
        // Huérfana: quedan menos líneas de las mínimas al pie de la página.
        diagnostics.push({
          code: "ORPHAN",
          severity: "warning",
          message: `Quedarían ${capacity} ${capacity === 1 ? "línea" : "líneas"} del párrafo al pie de la página. Se ha movido el párrafo a la página siguiente.`,
          page: pageIndex + 1,
          sectionId: block.sectionId,
          blockId: block.id,
        });

        flushPage();
        continue;
      }

      let take = capacity;
      const rest = pending.length - take;

      if (rest > 0 && rest < topLines) {
        // Viuda: la continuación quedaría con muy pocas líneas arriba.
        take = Math.max(1, pending.length - topLines);
        diagnostics.push({
          code: "WIDOW",
          severity: "warning",
          message: `La continuación del párrafo quedaría con ${rest} ${rest === 1 ? "línea" : "líneas"} arriba. Se han repartido las líneas de otra manera.`,
          page: pageIndex + 1,
          sectionId: block.sectionId,
          blockId: block.id,
        });
      }

      // Evitar que corregir una viuda cree una huérfana en la página anterior.
      if (take < minimum && usedHeightMm > 0) {
        flushPage();
        continue;
      }
      if (closesSection && style.control && style.control !== "standard" && take > minimum) {
        const target = style.control === "strict" ? 5 : 4;
        take = Math.min(take, Math.max(minimum, pending.length - target));
      } else if (closesSection && take > minimum) {
        const remaining = pending.length - take;
        // Dar una línea más al cierre corto sin crear una huérfana.
        if (
          remaining === 2 ||
          (remaining === 3 &&
            style.balanced &&
            pending.at(-1)?.text.trim().split(/\s+/u).length === 1)
        )
          take--;
      }
      // No dejar un guion de composición al pie si podemos retroceder sin
      // crear una huérfana. Para párrafos cortos probar una composición sin guiones.
      if (pending[take - 1]?.hyphenated && style.balanced) {
        let safe = take;
        while (safe >= minimum && pending[safe - 1]?.hyphenated) safe--;
        if (safe >= minimum) take = safe;
        else if (
          isFirstChunk &&
          !triedWithoutHyphens &&
          breakOptions.hyphenation &&
          !block.tableCells &&
          !block.tocEntry
        ) {
          const alternate = wrapAt({ ...breakOptions, hyphenation: false });
          if (
            alternate.length &&
            alternate.length <= lines.length + 1 &&
            alternate.every((l) => !l.overflow)
          ) {
            pending = alternate;
            triedWithoutHyphens = true;
            continue;
          }
        }
      }
      registerFootnotes(pending.slice(0, take));

      placeBlock(
        {
          id: block.id,
          ...(block.tocTargetId ? { tocTargetId: block.tocTargetId } : {}),
          kind: block.kind,
          style,
          lines: pending.slice(0, take).map(toLaidOutLine),
          continues: true,
          spaceBeforeMm: before,
          ...(isFirstChunk && block.ornament ? { ornament: block.ornament } : {}),
          spaceAfterMm: 0,
          sectionId: block.sectionId,
          sectionTitle: block.sectionTitle,
          startsChapter: block.startsChapter,
          firstOfSection: block.firstOfSection,
          continued: !isFirstChunk,
          firstLineIndentMm: isFirstChunk ? indentMm : 0,
          dropCapCharacter: isFirstChunk ? block.dropCapCharacter : undefined,
          dropCapIndentMm: isFirstChunk ? dropCapIndentMm : undefined,
          ...(isFirstChunk ? dropCapFields : {}),
        },
        before + take * lineHeight,
      );

      pending = pending.slice(take);
      flushPage();
      isFirstChunk = false;
    }
  }

  if (currentBlocks.length > 0) {
    flushPage();
  }

  if (pages.length === 0) {
    flushPage(true);
  }

  if (blocks.some((b) => b.tocTargetId)) balanceContents(pages, blocks);

  // Igualar bases solo en pliegos de narrativa casi llenos. No cambiar
  // cortes de línea, folios, posiciones de notas ni páginas de apertura.
  if (typography.body.control === "editorial" || typography.body.control === "strict")
    balanceEndings(
      pages,
      typography.body.control === "strict" ? 5 : 4,
      new Set(
        blocks
          .filter((b) => b.breaksBefore || b.openRecto || b.startsChapter || b.columnWidthMm)
          .map((b) => b.id),
      ),
    );
  for (const page of pages) {
    const last = page.blocks.at(-1);
    if (last?.lines.at(-1)?.hyphenated)
      diagnostics.push({
        code: "PAGE_HYPHEN",
        severity: "info",
        blockId: last.id,
        sectionId: last.sectionId,
        page: page.index,
        message: "Se mantiene un guion al pie para respetar la composición del párrafo.",
      });
  }
  if (typography.body.balanced) balanceSpreads(pages);
  return {
    pages,
    diagnostics,
    textWidthMm: baseSize.widthMm,
    textHeightMm: baseSize.heightMm,
  };
}

/** Repartir las dos últimas páginas del índice sin cambiar el número de
 * hojas. Si hay partes, preferir una apertura de parte cerca de la mitad. */
function balanceContents(pages: LaidOutPage[], blocks: readonly LayoutBlock[]) {
  const source = new Map(blocks.filter((b) => b.tocTargetId).map((b) => [b.id, b]));
  for (let i = 1; i < pages.length; i++) {
    const from = pages[i - 1]!,
      to = pages[i]!,
      first = to.blocks[0];
    if (
      !first?.tocTargetId ||
      !first.sectionId ||
      first.continued ||
      pages[i + 1]?.blocks[0]?.sectionId === first.sectionId ||
      from.pageMaster !== to.pageMaster ||
      JSON.stringify(from.frame) !== JSON.stringify(to.frame) ||
      from.footnotes.length ||
      to.footnotes.length ||
      from.marginNotes?.length ||
      to.marginNotes?.length ||
      !to.blocks.every((b) => b.tocTargetId && b.sectionId === first.sectionId) ||
      from.usedHeightMm <= to.usedHeightMm ||
      source.get(first.id)?.breaksBefore
    )
      continue;
    const difference = from.usedHeightMm - to.usedHeightMm;
    const penalty = (b: LaidOutBlock) =>
      source.get(b.id)?.tocEntry?.level === 0 ? 0 : to.totalHeightMm * 0.2;
    let best = difference + penalty(first),
      move = 0,
      height = 0,
      sum = 0;
    for (let j = from.blocks.length - 1; j > 0; j--) {
      const block = from.blocks[j]!;
      const entry = source.get(block.id);
      if (
        !entry ||
        block.sectionId !== first.sectionId ||
        entry.breaksBefore ||
        entry.openRecto ||
        entry.startsChapter ||
        block.continued ||
        block.continues ||
        !from.blocks[j - 1]?.tocTargetId
      )
        break;
      sum +=
        block.spaceBeforeMm + block.lines.length * lineHeightMm(block.style) + block.spaceAfterMm;
      if (to.usedHeightMm + sum > to.totalHeightMm) break;
      const score = Math.abs(difference - 2 * sum) + penalty(block);
      if (score < best) {
        best = score;
        move = j;
        height = sum;
      }
    }
    if (move) {
      to.blocks.unshift(...from.blocks.splice(move));
      from.usedHeightMm -= height;
      to.usedHeightMm += height;
    }
  }
}

// Trasladar párrafos completos al cierre sin volver a cortar líneas ni
// alterar la posición de llamadas, notas o saltos explícitos.
export function balanceEndings(
  pages: LaidOutPage[],
  target: number,
  protectedIds = new Set<string>(),
) {
  for (let i = 1; i < pages.length; i++) {
    const end = pages[i]!,
      prev = pages[i - 1]!,
      first = end.blocks[0],
      id = first?.sectionId;
    if (
      !id ||
      first?.continued ||
      pages[i + 1]?.blocks[0]?.sectionId === id ||
      prev.blocks.at(-1)?.sectionId !== id ||
      prev.pageMaster !== end.pageMaster ||
      JSON.stringify(prev.frame) !== JSON.stringify(end.frame)
    )
      continue;
    if (
      prev.footnotes.length ||
      end.footnotes.length ||
      prev.marginNotes?.length ||
      end.marginNotes?.length
    )
      continue;
    const plain = (b: LaidOutBlock) =>
      !b.tocTargetId &&
      !protectedIds.has(b.id) &&
      b.kind === "body" &&
      b.sectionId === id &&
      !b.startsChapter &&
      !b.firstOfSection &&
      !b.ornament &&
      !b.sceneBreak &&
      !b.dropCapCharacter &&
      !b.continued &&
      !b.continues;
    if (!end.blocks.every(plain)) continue;
    let count = end.blocks.reduce((n, b) => n + b.lines.length, 0);
    while (count < target && prev.blocks.length > 1) {
      const last = prev.blocks.at(-1)!;
      if (!plain(last) || last.lines.length > target) break;
      const h =
        last.spaceBeforeMm + last.lines.length * lineHeightMm(last.style) + last.spaceAfterMm;
      if (
        end.usedHeightMm + h > end.totalHeightMm ||
        prev.usedHeightMm - h < prev.totalHeightMm * 0.65
      )
        break;
      prev.blocks.pop();
      end.blocks.unshift(last);
      prev.usedHeightMm -= h;
      end.usedHeightMm += h;
      count += last.lines.length;
    }
  }
}
export function balanceSpreads(pages: LaidOutPage[]) {
  const eligible = (p: LaidOutPage) =>
    !p.footnotes.length &&
    !p.marginNotes?.length &&
    p.blocks.length >= 3 &&
    p.usedHeightMm >= p.totalHeightMm * 0.88 &&
    p.blocks.every(
      (b) =>
        b.kind === "body" &&
        !b.startsChapter &&
        !b.sceneBreak &&
        !b.dropCapCharacter &&
        b.style.balanced &&
        b.spaceAfterMm === 0 &&
        b.spaceBeforeMm === 0,
    );
  for (let i = 0; i + 1 < pages.length; i++) {
    const a = pages[i]!,
      b = pages[i + 1]!;
    if (
      a.side !== "verso" ||
      b.side !== "recto" ||
      a.totalHeightMm !== b.totalHeightMm ||
      a.frame?.marginTopMm !== b.frame?.marginTopMm ||
      !eligible(a) ||
      !eligible(b)
    )
      continue;
    const [short, long] = a.usedHeightMm < b.usedHeightMm ? [a, b] : [b, a];
    const gap = long.usedHeightMm - short.usedHeightMm;
    if (gap < 0.01 || gap > 5 || long.usedHeightMm > short.totalHeightMm) continue;
    const add = gap / (short.blocks.length - 1);
    if (add > 0.45) continue;
    for (const block of short.blocks.slice(1)) block.spaceBeforeMm += add;
    short.usedHeightMm = long.usedHeightMm;
  }
}

function toLaidOutLine(
  line: LineBreak & {
    segments?: InlineRun[];
    toc?: TocFolioGeometry;
    tableStrip?: LaidOutLine["tableStrip"];
  },
): LaidOutLine {
  return {
    text: line.text,
    hyphenated: line.hyphenated,
    overflow: line.overflow,
    ...(line.segments && line.segments.length > 0 ? { segments: line.segments } : {}),
    ...(line.tableStrip ? { tableStrip: line.tableStrip } : {}),
    ...(line.toc ? { toc: line.toc } : {}),
  };
}

/**
 * Comprueba si un bloque de texto cabe en el área de texto.
 *
 * Sirve para avisar de que el tamaño de letra elegido deja un área de texto
 * demasiado estrecha para el contenido.
 */
export function fitsTextBlock(
  text: string,
  geometry: PageGeometry,
  typographyInput: unknown,
): { fits: boolean; widthMm: number; heightMm: number } {
  const typography = withTypographyDefaults(typographyInput ?? DEFAULT_TYPOGRAPHY_CONFIG);
  const { widthMm, heightMm } = textBlockSize(geometry);
  const style = typography.body;
  const textWidth = measureTextMm(text, {
    fontFamily: style.fontFamily,
    fontSizePt: style.fontSizePt,
    letterSpacingPt: style.letterSpacingPt,
  });

  return { fits: textWidth <= widthMm, widthMm, heightMm };
}
