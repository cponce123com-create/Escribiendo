import { detectImportSections } from "./import-detection";
import { expect, it } from "vitest";
import { pdfImportBlocks, type PdfImportPage } from "./import-pdf-layout";
const line = (str: string, y: number, x = 40, height = 11) => ({
  str,
  hasEOL: true,
  transform: [height, 0, 0, height, x, y],
  height,
  width: str.length * 5,
});
it("reúne renglones en párrafos, separa párrafos y respeta capítulos", () => {
  const pages: PdfImportPage[] = [
    {
      height: 800,
      items: [
        line("Capítulo 1", 700, 40, 18),
        line("Una historia que sigue", 650),
        line("en el renglón siguiente.", 637),
        line("Otro párrafo.", 610),
      ],
    },
  ];
  expect(pdfImportBlocks(pages).blocks.map((block) => block.text)).toEqual([
    "Capítulo 1",
    "Una historia que sigue en el renglón siguiente.",
    "Otro párrafo.",
  ]);
});
it("retira encabezados y folios repetidos en los márgenes sin borrar texto del cuerpo", () => {
  const pages = Array.from({ length: 3 }, (_, i) => ({
    height: 800,
    items: [
      line("Título de la novela", 780),
      line("Texto conservado.", 650),
      line(String(i + 1), 20),
    ],
  }));
  const result = pdfImportBlocks(pages);
  expect(result.removed).toBe(6);
  expect(result.blocks.map((block) => block.text).join(" ")).toBe(
    "Texto conservado. Texto conservado. Texto conservado.",
  );
});
it("ordena visualmente los renglones cuando los objetos llegan desordenados", () => {
  const result = pdfImportBlocks([
    { height: 800, items: [line("Segundo renglón.", 637), line("Primer renglón.", 650)] },
  ]);
  expect(result.blocks[0]?.text).toBe("Primer renglón. Segundo renglón.");
});

it("un encabezado repetido de capítulo no crea capítulos duplicados", () => {
  const pages = Array.from({ length: 3 }, () => ({
    height: 800,
    items: [line("Capítulo 1", 780), line("Texto que continúa.", 650)],
  }));
  const result = pdfImportBlocks(pages);
  expect(result.removed).toBe(2);
  expect(result.blocks.filter((block) => block.text === "Capítulo 1")).toHaveLength(1);
});

it("respeta sangrías consecutivas y une palabras cortadas entre hojas con márgenes opuestos", () => {
  const result = pdfImportBlocks([
    {
      height: 800,
      items: [
        line("Texto de la primera línea.", 690),
        line("Otra frase.", 677, 55),
        line("Una montaña mis-", 664, 55),
      ],
    },
    { height: 800, items: [line("teriosa y lejana.", 700, 70), line("—Volveremos.", 687, 85)] },
  ]);
  expect(result.blocks.map((b) => b.text)).toEqual([
    "Texto de la primera línea.",
    "Otra frase.",
    "Una montaña misteriosa y lejana.",
    "—Volveremos.",
  ]);
  expect(result.joined).toBe(1);
});
it("separa página legal, portadilla, dedicatoria y nota final sin convertir el índice en capítulos", () => {
  const result = pdfImportBlocks(
    ["Una autora", "© Derechos reservados"]
      .map((str) => ({ height: 800, items: [line(str, 650)] }))
      .concat([
        { height: 800, items: [line("Dedicatoria:", 650), line("Para mis amigos", 620)] },
        { height: 800, items: [line("Índice", 650), line("Capítulo 1 ....... 12", 620)] },
        { height: 800, items: [line("Capítulo 1", 650), line("Un comienzo", 620)] },
        { height: 800, items: [line("Nota del autor", 650), line("Un recuerdo", 620)] },
      ]),
  );
  expect(detectImportSections(result.blocks, "Libro").map((s) => s.type)).toEqual([
    "TITLE_PAGE",
    "COPYRIGHT",
    "DEDICATION",
    "TABLE_OF_CONTENTS",
    "CHAPTER",
    "ABOUT_AUTHOR",
  ]);
});
it("intercala imágenes por posición sin generar párrafos ni alterar el texto", () => {
  const graphic = {
    src: "data:image/jpeg;base64,/9j/AA==",
    widthPx: 220,
    heightPx: 150,
    widthPercent: 80,
    y: 470,
  };
  const { blocks } = pdfImportBlocks([
    { height: 800, items: [line("Antes", 600), line("Después", 300)], graphics: [graphic] },
  ]);
  expect(blocks.map((b) => b.node?.type ?? b.text)).toEqual(["Antes", "image", "Después"]);
  const section = detectImportSections(blocks, "Obra")[0]!;
  expect(section.paragraphs).toEqual(["Antes", "Después"]);
  expect(section.content.content[1]?.attrs?.src).toBe(graphic.src);
});
it("conserva el interlineado amplio medido en varios renglones", () => {
  const { blocks } = pdfImportBlocks([
    { height: 800, items: [600, 586, 572, 558].map((y) => line("Una frase", y)) },
  ]);
  expect(blocks[0]?.node?.attrs?.pdfLineHeight).toBe(1.27);
});
