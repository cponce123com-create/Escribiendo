import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { fileNameFor } from "./generate";

describe("fileNameFor", () => {
  it("usa la extensión propia de cada formato de texto", () => {
    expect(fileNameFor("El velo de la tarde", "MARKDOWN")).toBe("el-velo-de-la-tarde.md");
    expect(fileNameFor("El velo de la tarde", "HTML")).toBe("el-velo-de-la-tarde.html");
    expect(fileNameFor("El velo de la tarde", "TXT")).toBe("el-velo-de-la-tarde.txt");
  });

  it("conserva las extensiones de los formatos anteriores", () => {
    expect(fileNameFor("El velo de la tarde", "PDF_DIGITAL")).toBe("el-velo-de-la-tarde.pdf");
    expect(fileNameFor("El velo de la tarde", "PDF_PRINT")).toBe("el-velo-de-la-tarde.pdf");
    expect(fileNameFor("El velo de la tarde", "EPUB3")).toBe("el-velo-de-la-tarde.epub");
    expect(fileNameFor("El velo de la tarde", "DOCX")).toBe("el-velo-de-la-tarde.docx");
  });

  it("cae a un nombre genérico cuando el título no deja caracteres", () => {
    expect(fileNameFor("   ", "TXT")).toBe("libro.txt");
  });
});

import * as yauzl from "yauzl";
import { generateFile, type ExportFormat } from "./generate";
import type { BookMatter } from "@/lib/editorial/book-matter";

const logoUrl = "https://res.cloudinary.com/demo/image/upload/logo.png";
const legalMatter: BookMatter = {
  tocSources: [],
  tocOptions: { depth: "chapters-h1" },
  legal: { template: "copyright-international", title: "Libro", author: "Ana", logoUrl },
  legalPageMode: "TEMPLATE",
  dropCap: { enabled: false, lines: 3 },
  legalMode: "print",
  hasTocSection: true,
  hasCopyrightSection: false,
};
const logo = {
  data: new Uint8Array([1, 2, 3]),
  mimeType: "image/png",
  extension: "png" as const,
  width: 20,
  height: 10,
};
const base = {
  title: "Libro",
  author: "Ana",
  sections: [],
  profile: null,
  typography: {},
  createdAt: new Date("2026-01-01T00:00:00Z"),
  matter: legalMatter,
  images: new Map([[logoUrl, logo]]),
};
async function zipContents(bytes: Uint8Array) {
  const zip = await yauzl.fromBufferPromise(Buffer.from(bytes), {
    lazyEntries: true,
    autoClose: false,
  });
  const entries = new Map<string, Buffer>();
  try {
    for await (const entry of zip.eachEntry()) {
      const chunks: Buffer[] = [];
      const stream = await zip.openReadStreamPromise(entry);
      for await (const chunk of stream) chunks.push(Buffer.from(chunk));
      entries.set(entry.fileName, Buffer.concat(chunks));
    }
  } finally {
    zip.close();
  }
  return entries;
}

describe("exportación de imágenes editoriales", () => {
  it.each(["EPUB3", "DOCX"] as ExportFormat[])("conserva el logo legal en %s", async (format) => {
    const file = await generateFile({ ...base, format });
    const entries = await zipContents(file.bytes);
    const paths = [...entries.keys()];
    expect(paths.some((path) => /\.(?:png|jpg)$/u.test(path))).toBe(true);
    const xml = [...entries.values()].map((data) => data.toString("utf8")).join("\n");
    expect(xml).toMatch(format === "DOCX" ? /<w:drawing>/u : /<img\b/u);
  });

  it.each(["HTML", "MARKDOWN"] as ExportFormat[])(
    "conserva la referencia de imagen en %s sin aviso falso",
    async (format) => {
      const file = await generateFile({
        ...base,
        format,
        sections: [
          {
            id: "chapter",
            title: "Capítulo",
            type: "CHAPTER",
            version: 1,
            content: {
              type: "doc",
              content: [{ type: "image", attrs: { src: logoUrl, alt: "Ilustración" } }],
            },
            startOnOddPage: false,
            pageBreakBefore: false,
            includeInExport: true,
            showInToc: true,
            showTitle: true,
            showSectionType: false,
            showSectionNumber: false,
          },
        ],
      });
      expect(new TextDecoder().decode(file.bytes)).toContain(logoUrl);
      expect(file.metadata.imagenesOmitidas).toBe(0);
    },
  );
});

describe("disponibilidad del logotipo legal", () => {
  it.each(["PDF_DIGITAL", "PDF_PRINT", "EPUB3", "DOCX"] as ExportFormat[])(
    "rechaza %s si una página legal activa necesita un logo inaccesible",
    async (format) => {
      await expect(generateFile({ ...base, format, images: new Map() })).rejects.toThrow(
        "No se pudo recuperar el logotipo de la página legal",
      );
    },
  );

  it.each(["EPUB3", "DOCX"] as ExportFormat[])(
    "permite %s si la página legal está desactivada o es manual",
    async (format) => {
      for (const legalPageMode of ["DISABLED", "MANUAL"] as const) {
        await expect(
          generateFile({
            ...base,
            format,
            images: new Map(),
            matter: { ...legalMatter, legalPageMode },
          }),
        ).resolves.toHaveProperty("bytes");
      }
    },
  );

  it.each(["HTML", "MARKDOWN", "TXT"] as ExportFormat[])(
    "genera %s sin descargar el logo",
    async (format) => {
      const file = await generateFile({ ...base, format, images: new Map() });
      const result = new TextDecoder().decode(file.bytes);
      expect(result).toContain(format === "TXT" ? "Logotipo editorial" : logoUrl);
    },
  );

  it("usa el logo guardado en la instantánea legal", async () => {
    const { buildLegalPage } = await import("@escribiendo/templates");
    const savedLogo = "https://res.cloudinary.com/demo/image/upload/guardado.png";
    const frozenLegal = buildLegalPage({ ...legalMatter.legal!, logoUrl: savedLogo });
    const file = await generateFile({
      ...base,
      format: "EPUB3",
      matter: { ...legalMatter, frozenLegal },
      images: new Map([[savedLogo, logo]]),
    });
    expect([...(await zipContents(file.bytes)).keys()].some((path) => path.endsWith(".png"))).toBe(
      true,
    );
  });
});

describe("refuerzo del trazo", () => {
  it.each([
    ["PDF_PRINT", true],
    ["PDF_DIGITAL", false],
  ] as const)("en %s aplica el refuerzo: %s", async (format, reinforced) => {
    const { getSystemTemplate } = await import("@escribiendo/templates");
    const { pdfContent } = await import("../../../../../packages/export-engine/src/test-utils");
    const template = getSystemTemplate("novela-auvernia")!;
    const file = await generateFile({
      ...base,
      format,
      matter: null,
      images: new Map(),
      profile: template.page,
      typography: template.config.typography,
      runningHeadTemplate: template.config,
      sections: [
        {
          id: "chapter",
          title: "Capítulo",
          type: "CHAPTER",
          version: 1,
          content: {
            type: "doc",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Lima amanecía." }] }],
          },
          startOnOddPage: false,
          pageBreakBefore: false,
          includeInExport: true,
          showInToc: true,
          showTitle: true,
          showSectionType: false,
          showSectionNumber: false,
        },
      ],
    });

    expect(file.metadata.fuentesIncrustadas).toBeGreaterThan(0);
    expect(pdfContent(file.bytes).includes(" 2 Tr")).toBe(reinforced);
  });
});

describe("interior de imprenta", () => {
  const coverSrc = "https://res.cloudinary.com/demo/image/upload/portada.jpg";
  async function printed(options: object) {
    const { getSystemTemplate } = await import("@escribiendo/templates");
    const { prepareImageAsset } = await import("@escribiendo/export-engine");
    const { default: sharp } = await import("sharp");
    const template = getSystemTemplate("novela-auvernia")!;
    const jpeg = await sharp({
      create: { width: 60, height: 84, channels: 3, background: "#884444" },
    })
      .jpeg()
      .toBuffer();
    const file = await generateFile({
      ...base,
      format: "PDF_PRINT",
      matter: null,
      cover: { src: coverSrc, alt: "Portada" },
      images: new Map([[coverSrc, (await prepareImageAsset(new Uint8Array(jpeg), "pdf"))!]]),
      profile: template.page,
      typography: template.config.typography,
      runningHeadTemplate: template.config,
      sections: [
        {
          id: "chapter",
          title: "Capítulo",
          type: "CHAPTER",
          version: 1,
          content: {
            type: "doc",
            content: Array.from({ length: 40 }, () => ({
              type: "paragraph",
              content: [{ type: "text", text: "Viajamos al sur con la lluvia. ".repeat(12) }],
            })),
          },
          startOnOddPage: false,
          pageBreakBefore: false,
          includeInExport: true,
          showInToc: true,
          showTitle: true,
          showSectionType: false,
          showSectionNumber: false,
        },
      ],
      ...options,
    });
    const { pdfContent } = await import("../../../../../packages/export-engine/src/test-utils");
    return { file, text: pdfContent(file.bytes) };
  }

  it("va sin portada y con el margen de encuadernación del lado correcto", async () => {
    const { file, text } = await printed({});
    const digital = await printed({ format: "PDF_DIGITAL" });

    expect(file.metadata.imagenesIncrustadas).toBe(0);
    expect(digital.file.metadata.pageCount).toBe(file.metadata.pageCount! + 1);

    // Cada página empieza en su margen: interior (25 mm) a la izquierda en las
    // impares y exterior (20 mm) en las pares, contando desde la primera hoja.
    const margins = text
      .split(/\/Type \/Page \//u)
      .slice(1)
      .map((page) =>
        Math.min(...[...page.matchAll(/1 0 0 1 ([\d.]+) [\d.]+ Tm/gu)].map((m) => Number(m[1]))),
      )
      .map((points) => Math.round((points * 25.4) / 72));
    expect(margins.slice(0, 4)).toEqual([25, 20, 25, 20]);
  });

  it("sale a tamaño final o con sangrado y marcas, según la imprenta", async () => {
    const plain = (await printed({})).text;
    const marked = (await printed({ printMarks: true })).text;

    expect(plain).toContain("/MediaBox [0.000 0.000 425.197 595.276]");
    expect(plain).not.toContain("/BleedBox");
    // 150 mm + 2 × (3 de sangrado + 5 de marcas).
    expect(marked).toContain("/MediaBox [0.000 0.000 470.551 640.630]");
    expect(marked).toContain("/BleedBox");
    expect(plain).not.toContain("/Times-Roman");
  });
});

describe("índice y etiquetas de la edición digital", () => {
  const sections = [
    ["parte", "PARTE I: El río", "PART"],
    ["uno", "Capítulo 1: El viaje", "CHAPTER"],
    ["dos", "Capítulo 2: El regreso", "CHAPTER"],
    ["fin", "Epílogo", "EPILOGUE"],
  ].map(([id, title, type]) => ({
    id: id!,
    title: title!,
    type: type!,
    version: 1,
    content: {
      type: "doc",
      content:
        type === "PART"
          ? [{ type: "paragraph" }]
          : [{ type: "paragraph", content: [{ type: "text", text: "Fuimos hasta el río." }] }],
    },
    startOnOddPage: false,
    pageBreakBefore: true,
    includeInExport: true,
    showInToc: true,
    showTitle: true,
    showSectionType: false,
    showSectionNumber: false,
  }));
  const matter: BookMatter = {
    ...legalMatter,
    legal: null,
    legalPageMode: "DISABLED",
    tocOptions: { depth: "parts-chapters" },
    tocSources: sections.map((s) => ({
      id: s.id,
      title: s.title,
      sectionType: s.type,
      level: s.type === "PART" ? 0 : 1,
      group: "body",
      showInToc: true,
    })),
  };
  it.each(["PDF_DIGITAL", "PDF_PRINT"] as const)(
    "enlaza las páginas físicas y distingue la imprenta en %s",
    async (format) => {
      const { getSystemTemplate } = await import("@escribiendo/templates");
      const template = getSystemTemplate("novela-auvernia")!;
      const { prepareImageAsset } = await import("@escribiendo/export-engine");
      const { default: sharp } = await import("sharp");
      const jpeg = await sharp({
        create: { width: 100, height: 160, channels: 3, background: "#882211" },
      })
        .jpeg()
        .toBuffer();
      const src = "https://example.org/cover.jpg";
      const file = await generateFile({
        ...base,
        format,
        matter,
        sections,
        profile: template.page,
        typography: template.config.typography,
        runningHeadTemplate: template.config,
        cover: { src, alt: "El río" },
        images: new Map([[src, (await prepareImageAsset(jpeg, "pdf"))!]]),
      });
      const { pdfContent } = await import("../../../../../packages/export-engine/src/test-utils");
      const pdf = pdfContent(file.bytes);
      const outline = [
        ...pdf.matchAll(
          /(\d+) 0 obj\s*<< \/Title <[^>]+> \/Parent (\d+) 0 R \/Dest \[(\d+) 0 R \/Fit\]/gu,
        ),
      ];
      expect(outline).toHaveLength(4);
      expect(outline.map((m) => m[2])).toEqual([
        outline[0]![2],
        outline[0]![1],
        outline[0]![1],
        outline[0]![2],
      ]);
      const links = [...pdf.matchAll(/\/Subtype \/Link [^\n]*?\/Dest \[(\d+) 0 R \/Fit\]/gu)];
      if (format === "PDF_PRINT") {
        expect(links).toHaveLength(0);
        expect(pdf).not.toContain("/StructTreeRoot");
        return;
      }
      expect(links.map((l) => l[1])).toEqual(outline.map((m) => m[3]));
      expect(pdf).toContain("/Lang <FEFF00650073>");
      expect(pdf).toContain("/MarkInfo << /Marked true >>");
      expect(pdf).toContain("/Type /StructTreeRoot");
      expect(pdf).toContain("/Type /OBJR");
      expect(pdf).toContain("/S /Figure");
      expect(pdf).toContain("/Artifact BMC");
      expect(pdf.match(/\/MCID \d+ >> BDC/gu)?.length).toBe(
        pdf.match(/\/Type \/StructElem /gu)?.length,
      );
      expect(pdf.match(/\b(?:BDC|BMC)\b/gu)?.length).toBe(pdf.match(/\bEMC\b/gu)?.length);
      const boxes = [...pdf.matchAll(/\/MediaBox \[([^\]]+)\]/gu)];
      expect(new Set(boxes.map((m) => m[1])).size).toBe(1);
    },
  );
});
