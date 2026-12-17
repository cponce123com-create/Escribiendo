import {
  breakIntoLines,
  measureTextMm,
  type LineBreak,
  type MeasureText,
} from "@escribiendo/editorial-engine";
import type {
  PdfColor,
  PdfFill,
  PdfFont,
  PdfImage,
  PdfPage,
  PdfRule,
  PdfRun,
} from "@escribiendo/export-engine";
import { coverPlacement, type CoverCropGeometry } from "@/lib/export/cover-placement";
import { ean13Modules } from "./ean13";

/**
 * Cubierta completa para imprenta en una sola hoja: contraportada, lomo y
 * portada y, si se piden, las dos solapas.
 *
 * Es una composición pura: recibe las imágenes ya preparadas y devuelve la
 * página que dibujan la muestra en pantalla y el escritor de PDF. Lo que no
 * cabe no se calla: sale en `problems`.
 */

/** 0,125 pulgadas: el sangrado que piden KDP e IngramSpark y sirve a los demás. */
export const COVER_BLEED_MM = 3.175;
/** Por debajo de este grosor las imprentas no aceptan texto en el lomo. */
export const MIN_SPINE_TEXT_MM = 6;
const SAFE_MM = 13;
const FLAP_SAFE_MM = 8;
const POINT_MM = 25.4 / 72;
const BARCODE = { widthMm: 46, heightMm: 30, moduleMm: 0.33, barsMm: 19 };
const LOGO = { widthMm: 28, heightMm: 14 };
const FOOTER_PT = 9;

export interface CoverPicture {
  data: Uint8Array;
  widthPx: number;
  heightPx: number;
}

export interface PrintCoverInput {
  trimWidthMm: number;
  trimHeightMm: number;
  spineWidthMm: number;
  bleedMm?: number;
  marks?: boolean;
  /** Ancho de cada solapa; 0 o ausente, sin solapas. */
  flapMm?: number;
  title: string;
  author: string;
  showSpineText?: boolean;
  headline?: string;
  backText: string;
  quote?: string;
  quoteSource?: string;
  /** Biografía: va en la solapa de la portada o, sin solapas, al pie del texto. */
  bio?: string;
  /** Texto de la solapa de la contraportada. */
  flapText?: string;
  publisher: string;
  collection?: string;
  website?: string;
  price?: string;
  /** Color de la contraportada, el lomo y las solapas, en `#rrggbb`. */
  background: string;
  ink?: "auto" | "dark" | "light";
  family?: "serif" | "sans-serif";
  /** Trece dígitos de un ISBN válido, o `null`. */
  isbn: string | null;
  /** El ISBN tal como se escribe, con sus guiones. */
  isbnLabel?: string;
  /** Deja un recuadro blanco para que la imprenta ponga el código. */
  reserveBarcode: boolean;
  front: CoverPicture & { crop: CoverCropGeometry };
  logo?: CoverPicture | null;
  photo?: CoverPicture | null;
  measure?: MeasureText;
}

export type CoverProblemCode = "BACK_OVERFLOW" | "FLAP_OVERFLOW" | "SPINE_THIN" | "SPINE_LONG";

export interface CoverProblem {
  code: CoverProblemCode;
  message: string;
  /** Con un problema así el archivo no sirve y no se genera. */
  blocking: boolean;
}

export type CoverImageRole = "front" | "logo" | "photo";

export interface PrintCoverComposition {
  page: PdfPage;
  /** Papel de cada imagen de la página, en el mismo orden. */
  roles: CoverImageRole[];
  problems: CoverProblem[];
  /** Puntos por pulgada reales de la portada a su tamaño impreso. */
  frontDpi: number;
}

export function hexColor(hex: string): PdfColor {
  const value = /^#([0-9a-f]{6})$/iu.exec(hex)?.[1] ?? "ffffff";

  return [0, 2, 4].map((at) => Number.parseInt(value.slice(at, at + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
}

/** Texto negro o blanco, el que contraste más con el fondo. */
export function readableOn(color: PdfColor): PdfColor {
  const [r, g, b] = color.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;

  return luminance > 0.179 ? [0, 0, 0] : [1, 1, 1];
}

/** Párrafo de una columna: su tamaño es relativo al del texto principal. */
interface ColumnText {
  text: string;
  scale?: number;
  font?: PdfFont;
  /** Aire antes del párrafo, en renglones. */
  gap?: number;
  /** Hueco a la izquierda, para la foto del autor. */
  indentMm?: number;
  /** La foto que acompaña a este párrafo. */
  photoMm?: number;
}

const paragraphsOf = (value: string | undefined): string[] =>
  (value ?? "")
    .split(/\r?\n/u)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

export function composePrintCover(input: PrintCoverInput): PrintCoverComposition {
  const { trimWidthMm, trimHeightMm, spineWidthMm } = input;
  const bleed = input.bleedMm ?? COVER_BLEED_MM;
  const flap = input.flapMm ?? 0;
  const family = input.family ?? "serif";
  const backX = flap;
  const spineX = flap + trimWidthMm;
  const frontX = spineX + spineWidthMm;
  const widthMm = frontX + trimWidthMm + flap;
  const background = hexColor(input.background);
  const ink: PdfColor =
    input.ink === "dark" ? [0, 0, 0] : input.ink === "light" ? [1, 1, 1] : readableOn(background);
  const runs: PdfRun[] = [];
  const overlayFills: PdfFill[] = [];
  const images: PdfImage[] = [];
  const roles: CoverImageRole[] = [];
  const rules: PdfRule[] = [];
  const problems: CoverProblem[] = [];
  const measureOptions = input.measure ? { measure: input.measure } : {};
  const measured = (text: string, fontSizePt: number, bold = false): number =>
    measureTextMm(text, {
      fontFamily: family,
      fontSizePt,
      letterSpacingPt: 0,
      bold,
      ...measureOptions,
    });

  // Portada: cubre su panel y el sangrado. Con solapa acaba justo en el doblez.
  const panel = {
    xMm: frontX,
    topMm: -bleed,
    widthMm: trimWidthMm + (flap > 0 ? 0 : bleed),
    heightMm: trimHeightMm + bleed * 2,
  };
  const placement = coverPlacement(
    panel.widthMm,
    panel.heightMm,
    input.front.widthPx,
    input.front.heightPx,
    input.front.crop,
  );
  images.push({
    xMm: panel.xMm + placement.xMm,
    topMm: panel.topMm + placement.topMm,
    widthMm: placement.widthMm,
    heightMm: placement.heightMm,
    data: input.front.data,
    pixelWidth: input.front.widthPx,
    pixelHeight: input.front.heightPx,
    alt: `Portada de ${input.title}`,
    clip: panel,
  });
  roles.push("front");

  const addPicture = (
    role: "logo" | "photo",
    picture: CoverPicture,
    box: { xMm: number; topMm: number; widthMm: number; heightMm: number },
    fill: boolean,
  ): void => {
    const ratio = picture.widthPx / Math.max(1, picture.heightPx);
    const wide = ratio > box.widthMm / box.heightMm;
    const width = wide === fill ? box.heightMm * ratio : box.widthMm;
    const height = wide === fill ? box.heightMm : box.widthMm / ratio;
    images.push({
      xMm: box.xMm + (fill ? (box.widthMm - width) / 2 : 0),
      topMm: box.topMm + (box.heightMm - height) / (fill ? 2 : 1),
      widthMm: width,
      heightMm: height,
      data: picture.data,
      pixelWidth: picture.widthPx,
      pixelHeight: picture.heightPx,
      alt: role === "logo" ? "Logotipo de la editorial" : `Fotografía de ${input.author}`,
      clip: box,
    });
    roles.push(role);
  };

  // Lomo: título arriba y autoría abajo, leídos de arriba abajo.
  if ((input.showSpineText ?? true) && (input.title || input.author)) {
    if (spineWidthMm < MIN_SPINE_TEXT_MM) {
      problems.push({
        code: "SPINE_THIN",
        message: `El lomo es demasiado estrecho para llevar texto: hacen falta ${MIN_SPINE_TEXT_MM} mm. Sale sin título.`,
        blocking: false,
      });
    } else {
      const available = trimHeightMm - SAFE_MM * 2;
      let size = Math.min(16, ((spineWidthMm - 3) * 0.62) / POINT_MM);
      const length = (value: number): number =>
        measured(input.title, value, true) + measured(input.author, value * 0.85) + 10;
      while (size > 6 && length(size) > available) size -= 0.25;

      const centre = spineX + spineWidthMm / 2;
      const baselineFor = (value: number): number => centre - value * POINT_MM * 0.32;
      const authorSize = size * 0.85;

      if (length(size) > available) {
        problems.push({
          code: "SPINE_LONG",
          message:
            "El título y el autor no caben en el lomo. Usa un título más corto para el lomo.",
          blocking: false,
        });
      } else {
        if (input.title)
          runs.push({
            text: input.title,
            font: "bold",
            family,
            sizePt: size,
            xMm: baselineFor(size),
            baselineMm: SAFE_MM,
            color: ink,
            sideways: true,
          });
        if (input.author)
          runs.push({
            text: input.author,
            font: "regular",
            family,
            sizePt: authorSize,
            xMm: baselineFor(authorSize),
            baselineMm: trimHeightMm - SAFE_MM - measured(input.author, authorSize),
            color: ink,
            sideways: true,
          });
      }
    }
  }

  /**
   * Compone una columna al mayor cuerpo que quepa. Si no cabe ni al mínimo, la
   * dibuja hasta donde llega, para que se vea qué sobra, y devuelve `false`.
   */
  const column = (
    items: readonly ColumnText[],
    box: { xMm: number; topMm: number; widthMm: number; bottomMm: number },
    sizes: { max: number; min: number },
  ): boolean => {
    if (items.length === 0) return true;

    for (let size = sizes.max; ; size -= 0.5) {
      const last = size - 0.5 < sizes.min;
      const placed: Array<{ item: ColumnText; lines: LineBreak[]; topMm: number; lineMm: number }> =
        [];
      let y = box.topMm;
      let photoBottom = 0;
      let overflow = false;

      for (const [index, item] of items.entries()) {
        const sizePt = size * (item.scale ?? 1);
        const lineMm = sizePt * 1.35 * POINT_MM;
        // Lo que sigue a una foto empieza por debajo de ella.
        if (!item.indentMm) y = Math.max(y, photoBottom);
        if (index > 0) y += lineMm * (item.gap ?? 0.5);
        if (item.photoMm) photoBottom = y + item.photoMm;
        const lines = breakIntoLines(item.text, {
          fontFamily: family,
          fontSizePt: sizePt,
          letterSpacingPt: 0,
          lineWidthMm: box.widthMm - (item.indentMm ?? 0),
          hyphenation: false,
          bold: item.font === "bold",
          italic: item.font === "italic",
          ...measureOptions,
        });
        overflow ||= lines.some((line) => line.overflow);
        placed.push({ item, lines, topMm: y, lineMm });
        y += lines.length * lineMm;
      }

      overflow ||= Math.max(y, photoBottom) > box.bottomMm + 0.01;
      if (overflow && !last) continue;

      for (const { item, lines, topMm, lineMm } of placed) {
        if (item.photoMm && input.photo && topMm + item.photoMm <= box.bottomMm + 0.01)
          addPicture(
            "photo",
            input.photo,
            { xMm: box.xMm, topMm, widthMm: item.photoMm, heightMm: item.photoMm },
            true,
          );
        for (const [at, line] of lines.entries()) {
          if (topMm + (at + 1) * lineMm > box.bottomMm + 0.01) break;
          runs.push({
            text: line.text,
            font: item.font ?? "regular",
            family,
            sizePt: size * (item.scale ?? 1),
            xMm: box.xMm + (item.indentMm ?? 0),
            baselineMm: topMm + (at + 0.8) * lineMm,
            color: ink,
          });
        }
      }

      return !overflow;
    }
  };

  // Pie de la contraportada: datos a la izquierda, código de barras a la derecha.
  const hasBox = input.isbn !== null || input.reserveBarcode;
  const barcodeTop = trimHeightMm - SAFE_MM - BARCODE.heightMm;
  const footer = [input.collection, input.publisher, input.website, input.price]
    .map((line) => line?.trim() ?? "")
    .filter(Boolean);
  const footerWidth = trimWidthMm - SAFE_MM * 2 - (hasBox ? BARCODE.widthMm + 4 : 0);
  const footerLine = FOOTER_PT * 1.35 * POINT_MM;
  let footerTop = trimHeightMm - SAFE_MM - footer.length * footerLine;

  for (const [index, line] of footer.entries()) {
    const natural = measured(line, FOOTER_PT);
    runs.push({
      text: line,
      font: "regular",
      family,
      sizePt: natural > footerWidth ? (FOOTER_PT * footerWidth) / natural : FOOTER_PT,
      xMm: backX + SAFE_MM,
      baselineMm: trimHeightMm - SAFE_MM - (footer.length - 1 - index) * footerLine,
      color: ink,
    });
  }

  if (input.logo) {
    const gap = footer.length > 0 ? 3 : 0;
    const widthAvailable = Math.min(LOGO.widthMm, footerWidth);
    footerTop -= LOGO.heightMm + gap;
    addPicture(
      "logo",
      input.logo,
      {
        xMm: backX + SAFE_MM,
        topMm: footerTop,
        widthMm: widthAvailable,
        heightMm: LOGO.heightMm,
      },
      false,
    );
  }

  const hasFooter = footer.length > 0 || Boolean(input.logo);
  const textBottom = Math.min(
    trimHeightMm - SAFE_MM,
    hasBox ? barcodeTop - 8 : Number.POSITIVE_INFINITY,
    hasFooter ? footerTop - 6 : Number.POSITIVE_INFINITY,
  );
  const bio = paragraphsOf(input.bio);
  const back: ColumnText[] = [
    ...paragraphsOf(input.headline).map((text): ColumnText => ({ text, scale: 1.3, font: "bold" })),
    ...paragraphsOf(input.backText).map((text): ColumnText => ({ text })),
    ...paragraphsOf(input.quote).map((text, index): ColumnText => ({
      text,
      font: "italic",
      gap: index === 0 ? 1.2 : 0.3,
    })),
    ...paragraphsOf(input.quote ? input.quoteSource : "").map((text): ColumnText => ({
      text: `— ${text}`,
      scale: 0.85,
      gap: 0.2,
    })),
  ];

  if (flap === 0 && bio.length > 0) {
    const photoMm = input.photo ? 26 : 0;
    const indentMm = photoMm ? photoMm + 4 : 0;
    back.push(
      {
        text: input.author || "Sobre el autor",
        scale: 0.9,
        font: "bold",
        gap: 1.4,
        indentMm,
        ...(photoMm ? { photoMm } : {}),
      },
      ...bio.map((text): ColumnText => ({ text, scale: 0.85, gap: 0.2, indentMm })),
    );
  }

  if (
    !column(
      back,
      {
        xMm: backX + SAFE_MM,
        topMm: SAFE_MM + 5,
        widthMm: trimWidthMm - SAFE_MM * 2,
        bottomMm: textBottom,
      },
      { max: 12.5, min: 9 },
    )
  )
    problems.push({
      code: "BACK_OVERFLOW",
      message: "El texto de la contraportada no cabe. Acórtalo.",
      blocking: true,
    });

  // Solapas.
  if (flap > 0) {
    const flapBox = {
      topMm: SAFE_MM + 5,
      widthMm: flap - FLAP_SAFE_MM * 2,
      bottomMm: trimHeightMm - SAFE_MM,
    };
    const photoMm = input.photo ? Math.min(40, flapBox.widthMm) : 0;
    const author: ColumnText[] =
      bio.length > 0 || photoMm
        ? [
            ...(photoMm ? [{ text: "", photoMm, indentMm: 0 } satisfies ColumnText] : []),
            ...(input.author
              ? [{ text: input.author, font: "bold", scale: 1.1, gap: 1 } satisfies ColumnText]
              : []),
            ...bio.map((text): ColumnText => ({ text, gap: 0.4 })),
          ]
        : [];
    const fits = [
      column(
        author,
        { ...flapBox, xMm: frontX + trimWidthMm + FLAP_SAFE_MM },
        { max: 10.5, min: 8 },
      ),
      column(
        paragraphsOf(input.flapText).map((text): ColumnText => ({ text })),
        { ...flapBox, xMm: FLAP_SAFE_MM },
        { max: 10.5, min: 8 },
      ),
    ];

    if (fits.includes(false))
      problems.push({
        code: "FLAP_OVERFLOW",
        message: "El texto de una solapa no cabe. Acórtalo o ensancha la solapa.",
        blocking: true,
      });
  }

  if (hasBox) {
    const boxX = backX + trimWidthMm - SAFE_MM - BARCODE.widthMm;
    overlayFills.push({
      xMm: boxX,
      topMm: barcodeTop,
      widthMm: BARCODE.widthMm,
      heightMm: BARCODE.heightMm,
      color: [1, 1, 1],
    });

    if (input.isbn) {
      const isbn = input.isbn;
      const modules = ean13Modules(isbn);
      const codeWidth = modules.length * BARCODE.moduleMm;
      const codeX = boxX + (BARCODE.widthMm - codeWidth) / 2 + 1;
      const codeTop = barcodeTop + 5.5;

      for (const match of modules.matchAll(/1+/gu)) {
        const at = match.index;
        const guard = at < 3 || at >= 92 || (at >= 45 && at < 50);
        overlayFills.push({
          xMm: codeX + at * BARCODE.moduleMm,
          topMm: codeTop,
          widthMm: match[0].length * BARCODE.moduleMm,
          heightMm: BARCODE.barsMm + (guard ? 1.6 : 0),
          color: [0, 0, 0],
        });
      }

      const digit = (text: string, centreX: number): void => {
        runs.push({
          text,
          font: "regular",
          family: "sans-serif",
          sizePt: 8,
          xMm: centreX - (8 * 0.556 * POINT_MM) / 2,
          baselineMm: codeTop + BARCODE.barsMm + 3.2,
        });
      };
      digit(isbn[0]!, codeX - 2.4);
      [...isbn.slice(1, 7)].forEach((value, index) =>
        digit(value, codeX + (3 + index * 7 + 3.5) * BARCODE.moduleMm),
      );
      [...isbn.slice(7)].forEach((value, index) =>
        digit(value, codeX + (50 + index * 7 + 3.5) * BARCODE.moduleMm),
      );

      const label = `ISBN ${input.isbnLabel ?? isbn}`;
      const labelWidth = measureTextMm(label, {
        fontFamily: "sans-serif",
        fontSizePt: 7.5,
        letterSpacingPt: 0,
        ...measureOptions,
      });
      runs.push({
        text: label,
        font: "regular",
        family: "sans-serif",
        sizePt: 7.5,
        xMm: boxX + (BARCODE.widthMm - labelWidth) / 2,
        baselineMm: barcodeTop + 4,
      });
    }
  }

  // Marcas de doblez, fuera del sangrado, junto a las de corte.
  if (input.marks) {
    for (const x of [...(flap > 0 ? [flap, widthMm - flap] : []), spineX, frontX]) {
      for (const [y1, y2] of [
        [-bleed - 5, -bleed - 0.5],
        [trimHeightMm + bleed + 0.5, trimHeightMm + bleed + 5],
      ] as const)
        rules.push({ x1Mm: x, y1Mm: y1, x2Mm: x, y2Mm: y2, widthPt: 0.5, dash: [0.8, 0.6] });
    }
  }

  return {
    page: {
      widthMm,
      heightMm: trimHeightMm,
      bleedMm: bleed,
      cropMarks: input.marks === true,
      showBleed: true,
      fills: [
        {
          xMm: -bleed,
          topMm: -bleed,
          widthMm: widthMm + bleed * 2,
          heightMm: trimHeightMm + bleed * 2,
          color: background,
        },
      ],
      images,
      overlayFills,
      rules,
      runs,
    },
    roles,
    problems,
    frontDpi: Math.round((input.front.widthPx / placement.widthMm) * 25.4),
  };
}
