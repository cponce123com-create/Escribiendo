import { breakIntoLines, measureTextMm, type MeasureText } from "@escribiendo/editorial-engine";
import type { PdfColor, PdfFill, PdfImage, PdfPage, PdfRun } from "@escribiendo/export-engine";
import { coverPlacement, type CoverCropGeometry } from "@/lib/export/cover-placement";
import { ean13Modules } from "./ean13";

/**
 * Cubierta completa para imprenta: contraportada, lomo y portada en una hoja.
 *
 * Es una composición pura: recibe la imagen ya preparada y devuelve la página
 * que dibuja el escritor de PDF.
 */

/** 0,125 pulgadas: el sangrado que piden KDP e IngramSpark y sirve a los demás. */
export const COVER_BLEED_MM = 3.175;
/** Por debajo de este grosor las imprentas no aceptan texto en el lomo. */
export const MIN_SPINE_TEXT_MM = 6;
const SAFE_MM = 13;
const POINT_MM = 25.4 / 72;
const BARCODE = { widthMm: 46, heightMm: 30, moduleMm: 0.33, barsMm: 19 };

export interface PrintCoverInput {
  trimWidthMm: number;
  trimHeightMm: number;
  spineWidthMm: number;
  title: string;
  author: string;
  publisher: string;
  backText: string;
  /** Color de la contraportada y el lomo, en `#rrggbb`. */
  background: string;
  /** Trece dígitos de un ISBN válido, o `null`. */
  isbn: string | null;
  /** Deja un recuadro blanco para que la imprenta ponga el código. */
  reserveBarcode: boolean;
  front: {
    data: Uint8Array;
    widthPx: number;
    heightPx: number;
    crop: CoverCropGeometry;
  };
  measure?: MeasureText;
}

export class CoverTextOverflowError extends Error {
  constructor() {
    super("El texto de la contraportada no cabe. Acórtalo y vuelve a generar la cubierta.");
    this.name = "CoverTextOverflowError";
  }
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

export function composePrintCover(input: PrintCoverInput): PdfPage {
  const { trimWidthMm, trimHeightMm, spineWidthMm } = input;
  const widthMm = trimWidthMm * 2 + spineWidthMm;
  const bleed = COVER_BLEED_MM;
  const background = hexColor(input.background);
  const ink = readableOn(background);
  const runs: PdfRun[] = [];
  const overlayFills: PdfFill[] = [];
  const measured = (text: string, fontSizePt: number, bold = false): number =>
    measureTextMm(text, {
      fontFamily: "serif",
      fontSizePt,
      letterSpacingPt: 0,
      bold,
      ...(input.measure ? { measure: input.measure } : {}),
    });

  // Portada: cubre su panel y el sangrado de los tres bordes exteriores.
  const frontX = trimWidthMm + spineWidthMm;
  const panel = {
    xMm: frontX,
    topMm: -bleed,
    widthMm: trimWidthMm + bleed,
    heightMm: trimHeightMm + bleed * 2,
  };
  const placement = coverPlacement(
    panel.widthMm,
    panel.heightMm,
    input.front.widthPx,
    input.front.heightPx,
    input.front.crop,
  );
  const image: PdfImage = {
    xMm: panel.xMm + placement.xMm,
    topMm: panel.topMm + placement.topMm,
    widthMm: placement.widthMm,
    heightMm: placement.heightMm,
    data: input.front.data,
    pixelWidth: input.front.widthPx,
    pixelHeight: input.front.heightPx,
    alt: `Portada de ${input.title}`,
    clip: panel,
  };

  // Lomo: título arriba y autoría abajo, leídos de arriba abajo.
  if (spineWidthMm >= MIN_SPINE_TEXT_MM) {
    const available = trimHeightMm - SAFE_MM * 2;
    let size = Math.min(16, ((spineWidthMm - 3) * 0.62) / POINT_MM);
    const length = (value: number): number =>
      measured(input.title, value, true) + measured(input.author, value * 0.85) + 10;
    while (size > 6 && length(size) > available) size -= 0.25;

    const centre = trimWidthMm + spineWidthMm / 2;
    const baselineFor = (value: number): number => centre - value * POINT_MM * 0.32;
    const authorSize = size * 0.85;

    if (length(size) <= available) {
      runs.push(
        {
          text: input.title,
          font: "bold",
          family: "serif",
          sizePt: size,
          xMm: baselineFor(size),
          baselineMm: SAFE_MM,
          color: ink,
          sideways: true,
        },
        {
          text: input.author,
          font: "regular",
          family: "serif",
          sizePt: authorSize,
          xMm: baselineFor(authorSize),
          baselineMm: trimHeightMm - SAFE_MM - measured(input.author, authorSize),
          color: ink,
          sideways: true,
        },
      );
    }
  }

  // Contraportada.
  const barcodeTop = trimHeightMm - SAFE_MM - BARCODE.heightMm;
  const hasBox = input.isbn !== null || input.reserveBarcode;
  const textTop = SAFE_MM + 5;
  const textBottom = hasBox || input.publisher ? barcodeTop - 8 : trimHeightMm - SAFE_MM;
  const paragraphs = input.backText
    .split(/\r?\n/u)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  if (paragraphs.length > 0) {
    let fitted = false;

    for (let size = 12.5; size >= 9 && !fitted; size -= 0.5) {
      const lineMm = size * 1.35 * POINT_MM;
      const gapMm = lineMm * 0.5;
      const blocks = paragraphs.map((paragraph) =>
        breakIntoLines(paragraph, {
          fontFamily: "serif",
          fontSizePt: size,
          letterSpacingPt: 0,
          lineWidthMm: trimWidthMm - SAFE_MM * 2,
          hyphenation: false,
          ...(input.measure ? { measure: input.measure } : {}),
        }),
      );
      const height =
        blocks.reduce((total, lines) => total + lines.length * lineMm, 0) +
        (blocks.length - 1) * gapMm;

      if (height > textBottom - textTop || blocks.flat().some((line) => line.overflow)) continue;

      fitted = true;
      let y = textTop;

      for (const lines of blocks) {
        for (const line of lines) {
          runs.push({
            text: line.text,
            font: "regular",
            family: "serif",
            sizePt: size,
            xMm: SAFE_MM,
            baselineMm: y + lineMm * 0.8,
            color: ink,
          });
          y += lineMm;
        }
        y += gapMm;
      }
    }

    if (!fitted) throw new CoverTextOverflowError();
  }

  if (input.publisher) {
    runs.push({
      text: input.publisher,
      font: "regular",
      family: "serif",
      sizePt: 9,
      xMm: SAFE_MM,
      baselineMm: trimHeightMm - SAFE_MM,
      color: ink,
    });
  }

  if (hasBox) {
    const boxX = trimWidthMm - SAFE_MM - BARCODE.widthMm;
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

      const label = `ISBN ${isbn}`;
      const labelWidth = measureTextMm(label, {
        fontFamily: "sans-serif",
        fontSizePt: 7.5,
        letterSpacingPt: 0,
        ...(input.measure ? { measure: input.measure } : {}),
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

  return {
    widthMm,
    heightMm: trimHeightMm,
    bleedMm: bleed,
    cropMarks: false,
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
    images: [image],
    overlayFills,
    runs,
  };
}
