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
