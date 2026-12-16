import { describe, expect, it } from "vitest";
import {
  composePrintCover,
  COVER_BLEED_MM,
  CoverTextOverflowError,
  hexColor,
  readableOn,
  type PrintCoverInput,
} from "./print-cover";

const input: PrintCoverInput = {
  trimWidthMm: 127,
  trimHeightMm: 203.2,
  spineWidthMm: 20,
  title: "Donde la vida vuelve a empezar",
  author: "Ana Torres",
  publisher: "Editorial Sur",
  backText: "Una mujer vuelve al lugar donde todo terminó.\n\nY decide quedarse.",
  background: "#12332e",
  isbn: "9788437604947",
  reserveBarcode: false,
  front: {
    data: new Uint8Array(),
    widthPx: 1600,
    heightPx: 2560,
    crop: { x: 50, y: 50, zoom: 1 },
  },
};

describe("cubierta completa", () => {
  it("suma contraportada, lomo y portada, y la portada llega al sangrado", () => {
    const page = composePrintCover(input);

    expect(page.widthMm).toBe(274);
    expect(page.images?.[0]?.clip).toEqual({
      xMm: 147,
      topMm: -COVER_BLEED_MM,
      widthMm: 127 + COVER_BLEED_MM,
      heightMm: 203.2 + COVER_BLEED_MM * 2,
    });
  });

  it("escribe en el lomo solo si la imprenta puede imprimirlo", () => {
    const spine = (spineWidthMm: number) =>
      composePrintCover({ ...input, spineWidthMm }).runs.filter((run) => run.sideways);

    expect(spine(20).map((run) => run.text)).toEqual([input.title, input.author]);
    expect(spine(5)).toEqual([]);
  });

  it("no encima el texto de la contraportada con el código de barras", () => {
    const page = composePrintCover({ ...input, backText: "Palabras que cuentan. ".repeat(45) });
    const boxTop = Math.min(...page.overlayFills!.map((fill) => fill.topMm));
    const lines = page.runs.filter((run) => run.text.startsWith("Palabras") || run.sizePt >= 9);
    const body = lines.filter((run) => run.xMm === 13 && run.text !== input.publisher);

    expect(body.length).toBeGreaterThan(5);
    expect(Math.max(...body.map((run) => run.baselineMm))).toBeLessThan(boxTop);
  });

  it("avisa cuando el texto no cabe en lugar de cortarlo", () => {
    expect(() =>
      composePrintCover({ ...input, backText: "Demasiadas palabras. ".repeat(400) }),
    ).toThrow(CoverTextOverflowError);
  });

  it("elige tinta legible sobre el fondo", () => {
    expect(readableOn(hexColor("#12332e"))).toEqual([1, 1, 1]);
    expect(readableOn(hexColor("#ffffff"))).toEqual([0, 0, 0]);
  });
});
