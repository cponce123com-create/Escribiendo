import { describe, expect, it } from "vitest";
import {
  composePrintCover,
  COVER_BLEED_MM,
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
    const { page } = composePrintCover(input);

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
      composePrintCover({ ...input, spineWidthMm }).page.runs.filter((run) => run.sideways);

    expect(spine(20).map((run) => run.text)).toEqual([input.title, input.author]);
    expect(spine(5)).toEqual([]);
  });

  it("no encima el texto de la contraportada con el código de barras", () => {
    const { page } = composePrintCover({ ...input, backText: "Palabras que cuentan. ".repeat(45) });
    const boxTop = Math.min(...page.overlayFills!.map((fill) => fill.topMm));
    const lines = page.runs.filter((run) => run.text.startsWith("Palabras") || run.sizePt >= 9);
    const body = lines.filter((run) => run.xMm === 13 && run.text !== input.publisher);

    expect(body.length).toBeGreaterThan(5);
    expect(Math.max(...body.map((run) => run.baselineMm))).toBeLessThan(boxTop);
  });

  it("avisa cuando el texto no cabe en lugar de cortarlo", () => {
    const { problems } = composePrintCover({
      ...input,
      backText: "Demasiadas palabras. ".repeat(400),
    });

    expect(problems).toMatchObject([{ code: "BACK_OVERFLOW", blocking: true }]);
  });

  it("dice por qué el lomo sale sin texto", () => {
    const codes = (overrides: Partial<PrintCoverInput>) =>
      composePrintCover({ ...input, ...overrides }).problems.map((problem) => problem.code);

    expect(codes({})).toEqual([]);
    expect(codes({ spineWidthMm: 5 })).toEqual(["SPINE_THIN"]);
    expect(codes({ title: "Un título interminable ".repeat(9) })).toEqual(["SPINE_LONG"]);
    expect(codes({ spineWidthMm: 5, showSpineText: false })).toEqual([]);
  });

  it("con solapas, la portada acaba en el doblez y la biografía va en la suya", () => {
    const photo = { data: new Uint8Array(), widthPx: 600, heightPx: 800 };
    const { page, roles } = composePrintCover({
      ...input,
      flapMm: 80,
      bio: "Ana Torres nació en Tarma.",
      flapText: "Otros libros de la autora.",
      photo,
    });
    const run = (start: string) => page.runs.find((item) => item.text.startsWith(start))!;

    expect(page.widthMm).toBe(274 + 160);
    expect(page.images?.[0]?.clip).toMatchObject({ xMm: 80 + 147, widthMm: 127 });
    expect(run("Ana Torres nació").xMm).toBe(80 + 147 + 127 + 8);
    expect(run("Otros libros").xMm).toBe(8);
    expect(run("Una mujer").xMm).toBe(80 + 13);
    expect(roles).toEqual(["front", "photo"]);
  });

  it("sin solapas, la biografía acompaña a la sinopsis y nada pisa el pie", () => {
    const { page, problems } = composePrintCover({
      ...input,
      bio: "Ana Torres nació en Tarma.",
      quote: "Un libro que no se suelta.",
      quoteSource: "Diario Regional",
      collection: "Novela",
      website: "ejemplo.test",
      price: "S/ 45.00",
      logo: { data: new Uint8Array(), widthPx: 800, heightPx: 400 },
      photo: { data: new Uint8Array(), widthPx: 600, heightPx: 800 },
    });
    const logo = page.images!.find((image) => image.alt?.startsWith("Logotipo"))!;
    const photo = page.images!.find((image) => image.alt?.startsWith("Fotografía"))!;
    const texts = page.runs.map((run) => run.text);

    expect(problems).toEqual([]);
    expect(texts).toEqual(
      expect.arrayContaining(["— Diario Regional", "Novela", "ejemplo.test", "S/ 45.00"]),
    );
    const bio = page.runs.find((run) => run.text.startsWith("Ana Torres nació"))!;
    expect(bio.baselineMm).toBeLessThan(logo.topMm);
    expect(photo.clip!.topMm + photo.clip!.heightMm).toBeLessThan(logo.clip!.topMm);
    expect(bio.xMm).toBeGreaterThan(photo.clip!.xMm + photo.clip!.widthMm);
  });

  it("marca los dobleces fuera del sangrado solo si se piden", () => {
    expect(composePrintCover(input).page.rules).toEqual([]);
    const { page } = composePrintCover({ ...input, marks: true, bleedMm: 5, flapMm: 80 });

    expect(new Set(page.rules!.map((rule) => rule.x1Mm))).toEqual(new Set([80, 354, 207, 227]));
    expect(page.rules!.every((rule) => rule.y1Mm < -5 || rule.y1Mm > input.trimHeightMm + 5)).toBe(
      true,
    );
  });

  it("calcula la resolución real de la portada", () => {
    expect(composePrintCover(input).frontDpi).toBeGreaterThan(290);
    expect(
      composePrintCover({ ...input, front: { ...input.front, widthPx: 800, heightPx: 1280 } })
        .frontDpi,
    ).toBeLessThan(160);
  });

  it("elige tinta legible sobre el fondo", () => {
    expect(readableOn(hexColor("#12332e"))).toEqual([1, 1, 1]);
    expect(readableOn(hexColor("#ffffff"))).toEqual([0, 0, 0]);
  });
});
