import { detectImportSections } from "./import-detection";
import { expect, it } from "vitest";
import { joinedTitles, pdfImportBlocks, type PdfImportPage } from "./import-pdf-layout";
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

it("suprime cabeceras por capítulo y agrupa títulos en dos renglones sin duplicar el índice", () => {
  const pages = [
    {
      height: 800,
      items: [
        line("Índice", 700),
        line("Capítulo 1: El río 7", 680),
        line("Capítulo 2: El bosque 9", 660),
        line("Epílogo 11", 640),
      ],
    },
    {
      height: 800,
      items: [
        line("Capítulo 1: El", 690, 50, 20),
        line("río", 666, 60, 20),
        line("La primera parte.", 600),
      ],
    },
    ...Array.from({ length: 4 }, () => ({
      height: 800,
      items: [line("Capítulo 1: El río", 780), line("Una palabra.", 640)],
    })),
    ...Array.from({ length: 6 }, () => ({ height: 800, items: [line("Otro pasaje.", 650)] })),
  ];
  const result = pdfImportBlocks(pages);
  expect(result.removed).toBe(4);
  expect(detectImportSections(result.blocks, "Sin título").map((s) => s.title)).toEqual([
    "Índice",
    "Capítulo 1: El río",
  ]);
});
it("reconstruye dos columnas de izquierda a derecha", () => {
  const items = Array.from({ length: 6 }, (_, i) => [
    line("Texto izquierdo " + i, 620 - 15 * i),
    line("Texto derecho " + i, 620 - 15 * i, 320),
  ]).flat();
  const result = pdfImportBlocks([{ width: 550, height: 800, items }]);
  expect(result.columns).toBe(1);
  const text = result.blocks.map((b) => b.text).join(" ");
  expect(text.indexOf("izquierdo 5")).toBeLessThan(text.indexOf("derecho 0"));
});
it("mantiene cursivas en un párrafo partido y la raya de diálogo", () => {
  const result = pdfImportBlocks([
    {
      height: 800,
      items: [
        { ...line("—Regre-", 630), italic: true },
        { ...line("saremos.", 617), italic: true },
        line("—Bien.", 604),
      ],
    },
  ]);
  expect(result.blocks.map((b) => b.text)).toEqual(["—Regresaremos.", "—Bien."]);
  const nodes = result.blocks[0]!.node!.content!;
  expect(nodes.map((n) => n.text).join("")).toBe("—Regresaremos.");
  expect(nodes.every((n) => n.marks?.[0]?.type === "italic")).toBe(true);
});

it("avisa si hay restos de una cabecera pegados al título sin borrar el original", () => {
  const titles = [
    "Capítulo 1: La luz del faro",
    "Parte II. El viajeroLuz del faro",
    "Parte III. El viajero Luz del faro",
  ];
  expect(joinedTitles(titles.map((title) => ({ title })))).toEqual([titles[1]]);
});

it("agrupa cursivas separadas por espacios de PDF y mantiene el resto sin marcas", () => {
  const lines = [
    { ...line("Este", 600, 40), italic: true, hasEOL: false },
    { ...line("aviso", 600, 65), italic: true, hasEOL: false },
    line("final.", 600, 95),
  ];
  const { blocks } = pdfImportBlocks([{ height: 800, items: lines }]);
  expect(blocks[0]?.node?.content).toEqual([
    { type: "text", text: "Este aviso", marks: [{ type: "italic" }] },
    { type: "text", text: " final." },
  ]);
});

it("permite conservar el salto antes de una acotación de diálogo", () => {
  const pages = [
    {
      height: 800,
      items: [
        line("—¿Sabes dónde están las llaves?", 650),
        line("—preguntó Ana.", 637),
        line("—Aquí.", 624),
      ],
    },
  ];
  const { blocks, dialogues } = pdfImportBlocks(pages);
  expect(blocks.map((b) => b.text)).toEqual([
    "—¿Sabes dónde están las llaves? —preguntó Ana.",
    "—Aquí.",
  ]);
  expect(dialogues).toHaveLength(1);
  expect(pdfImportBlocks(pages, new Set([dialogues[0]!.id])).blocks).toHaveLength(3);
});
it.each([
  line("—respondió Ana.", 637, 55),
  line("—respondió Ana.", 620),
  line("—Respondió Ana.", 637),
  line("—dijote.", 637),
])("respeta nuevos párrafos y otras voces (%o)", (next) => {
  const pages = [{ height: 800, items: [line("—¿Sabes dónde están las llaves?", 650), next] }];
  expect(pdfImportBlocks(pages).dialogues).toEqual([]);
});
