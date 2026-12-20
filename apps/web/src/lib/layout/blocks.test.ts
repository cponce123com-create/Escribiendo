import { describe, expect, it } from "vitest";
import { paginate } from "@escribiendo/editorial-engine";
import {
  bookToBlocks,
  repeatsSectionTitle,
  sectionShowsTitle,
  seccionesExportables,
  sectionToBlocks,
  withEditorialPageBreaks,
  type MatterLayout,
  type PreviewSection,
} from "./blocks";

/**
 * Sección mínima para probar la conversión del contenido.
 *
 * El título por defecto evita que las pruebas de bookToBlocks confundan una
 * sección sin título con una que no presenta el suyo. Las pruebas de contenido
 * no lo miran: sectionToBlocks es una traducción pura del cuerpo.
 */
function seccion(content: unknown, title = "Prólogo"): PreviewSection {
  return {
    id: "s1",
    title,
    type: "CHAPTER",
    content,
    isChapter: true,
    startOnOddPage: false,
    pageBreakBefore: false,
    includeInExport: true,
    showInToc: true,
    showTitle: true,
    showSectionType: false,
    showSectionNumber: false,
  };
}

function documento(...nodes: unknown[]): unknown {
  return { type: "doc", content: nodes };
}

describe("sectionToBlocks", () => {
  it("convierte solo el contenido y deja la composición del título a bookToBlocks", () => {
    const bloques = sectionToBlocks(
      seccion(
        documento({
          type: "paragraph",
          content: [{ type: "text", text: "El contenido empieza aqui." }],
        }),
        "Prologo",
      ),
    );

    expect(bloques.map((bloque) => bloque.kind)).toEqual(["body"]);
    expect(bloques[0]?.text).toBe("El contenido empieza aqui.");
    expect(bloques[0]?.firstOfSection).toBe(true);
  });

  it("no duplica el titulo cuando el contenido ya abre con un encabezado equivalente", () => {
    const bloques = sectionToBlocks(
      seccion(
        documento(
          { type: "paragraph", content: [{ type: "text", text: "" }] },
          {
            type: "heading",
            attrs: { level: 1 },
            content: [{ type: "text", text: "  PRÓLOGO  " }],
          },
          { type: "paragraph", content: [{ type: "text", text: "Cuerpo." }] },
        ),
        "Prologo",
      ),
    );

    expect(bloques.map((bloque) => bloque.kind)).toEqual(["heading1", "body"]);
  });

  it("compone etiqueta y numero de capítulo sin numerar el prologo", () => {
    const contenido = documento({
      type: "paragraph",
      content: [{ type: "text", text: "Cuerpo." }],
    });
    const prologo: PreviewSection = {
      ...seccion(contenido, "Prólogo"),
      id: "p1",
      type: "PROLOGUE",
      showSectionType: true,
    };
    const primero: PreviewSection = {
      ...seccion(contenido, "El despertar"),
      id: "c1",
      type: "CHAPTER",
      showSectionType: true,
      showSectionNumber: true,
    };
    const segundo: PreviewSection = {
      ...seccion(contenido, "La vuelta"),
      id: "c2",
      type: "CHAPTER",
      showSectionNumber: true,
    };

    const bloques = bookToBlocks([prologo, primero, segundo]);
    const titulos = bloques
      .filter((bloque) => bloque.kind === "chapterTitle")
      .map((bloque) => bloque.text);

    expect(titulos).toEqual(["Prólogo", "Capítulo 1 — El despertar", "2 — La vuelta"]);
  });

  it("inserta una sola vez el título del capítulo en el cuerpo", () => {
    const section = {
      ...seccion(
        documento({ type: "paragraph", content: [{ type: "text", text: "Cuerpo." }] }),
        "Prólogo exportable",
      ),
      showSectionType: true,
      showSectionNumber: true,
    };
    const blocks = bookToBlocks([section]);

    expect(blocks.filter((block) => block.kind === "chapterTitle")).toHaveLength(1);
    expect(blocks.filter((block) => block.kind === "body")).toHaveLength(1);
  });

  it("no inserta el titulo cuando el autor lo oculta", () => {
    const bloques = bookToBlocks([
      {
        ...seccion(
          documento({ type: "paragraph", content: [{ type: "text", text: "Cuerpo." }] }),
          "Prólogo",
        ),
        showTitle: false,
      },
    ]);

    expect(bloques.some((bloque) => bloque.kind === "chapterTitle")).toBe(false);
    expect(bloques[0]?.kind).toBe("body");
  });

  it("conserva el título compuesto aunque el contenido guardado no se pueda leer", () => {
    const bloques = bookToBlocks([seccion({ type: "doc", content: "invalido" }, "Epílogo")]);

    expect(bloques).toHaveLength(1);
    expect(bloques[0]?.kind).toBe("chapterTitle");
    expect(bloques[0]?.text).toBe("Epílogo");
  });

  it("conserva la negrita y la cursiva en tramos separados", () => {
    const bloques = sectionToBlocks(
      seccion(
        documento({
          type: "paragraph",
          content: [
            { type: "text", text: "La " },
            { type: "text", text: "noche", marks: [{ type: "bold" }] },
            { type: "text", text: " era " },
            { type: "text", text: "oscura", marks: [{ type: "italic" }] },
            { type: "text", text: "." },
          ],
        }),
      ),
    );

    expect(bloques).toHaveLength(1);
    expect(bloques[0]?.text).toBe("La noche era oscura.");
    expect(bloques[0]?.runs).toEqual([
      { text: "La " },
      { text: "noche", marks: { bold: true } },
      { text: " era " },
      { text: "oscura", marks: { italic: true } },
      { text: "." },
    ]);
  });

  it("conserva subrayado, tachado, superíndice y enlace", () => {
    const bloques = sectionToBlocks(
      seccion(
        documento({
          type: "paragraph",
          content: [
            { type: "text", text: "nota" },
            { type: "text", text: "2", marks: [{ type: "superscript" }] },
            { type: "text", text: " " },
            { type: "text", text: "tachado", marks: [{ type: "strike" }] },
            { type: "text", text: " " },
            { type: "text", text: "subrayado", marks: [{ type: "underline" }] },
            { type: "text", text: " " },
            {
              type: "text",
              text: "enlace",
              marks: [{ type: "link", attrs: { href: "https://ejemplo.test" } }],
            },
          ],
        }),
      ),
    );

    const runs = bloques[0]?.runs ?? [];

    expect(runs.find((run) => run.text === "2")?.marks?.superscript).toBe(true);
    expect(runs.find((run) => run.text === "tachado")?.marks?.strike).toBe(true);
    expect(runs.find((run) => run.text === "subrayado")?.marks?.underline).toBe(true);
    expect(runs.find((run) => run.text === "enlace")?.marks?.link).toBe("https://ejemplo.test");
  });

  it("convierte el separador de escena en una regla, no en un salto de página", () => {
    const bloques = sectionToBlocks(
      seccion(
        documento(
          { type: "paragraph", content: [{ type: "text", text: "Antes." }] },
          { type: "horizontalRule" },
          { type: "paragraph", content: [{ type: "text", text: "Después." }] },
        ),
      ),
    );

    expect(bloques.map((bloque) => bloque.kind)).toEqual(["body", "rule", "body"]);
    expect(bloques[1]?.text).toBe("");
  });

  it("conserva la imagen, su pie y sus proporciones", () => {
    const bloques = sectionToBlocks(
      seccion(
        documento({
          type: "image",
          attrs: {
            src: "https://ejemplo.test/plaza.jpg",
            alt: "La plaza al anochecer",
            caption: "La plaza, desde el balcón.",
            widthPx: 1200,
            heightPx: 800,
            widthPercent: 75,
            alignment: "right",
          },
        }),
      ),
    );

    expect(bloques[0]?.kind).toBe("image");
    expect(bloques[0]?.image).toEqual({
      src: "https://ejemplo.test/plaza.jpg",
      alt: "La plaza al anochecer",
      caption: "La plaza, desde el balcón.",
      widthPx: 1200,
      heightPx: 800,
      widthPercent: 75,
      alignment: "right",
    });
  });

  it("numera los elementos de una lista ordenada", () => {
    const bloques = sectionToBlocks(
      seccion(
        documento({
          type: "orderedList",
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "Uno" }] }],
            },
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "Dos" }] }],
            },
          ],
        }),
      ),
    );

    expect(bloques[0]?.kind).toBe("list");
    expect(bloques[0]?.text).toBe("1. Uno\n2. Dos");
    expect(bloques[0]?.runs?.[0]).toEqual({ text: "1. " });
  });

  it("convierte una nota al pie en una llamada con su texto", () => {
    const bloques = sectionToBlocks(
      seccion(
        documento({
          type: "paragraph",
          content: [
            { type: "text", text: "Una llamada" },
            {
              type: "footnote",
              attrs: { id: "nota-1", note: "Texto de la nota." },
            },
          ],
        }),
      ),
    );

    expect(bloques[0]?.runs?.at(-1)).toEqual({
      text: "1",
      marks: { superscript: true },
      footnote: { id: "nota-1-1", number: 1, note: "Texto de la nota." },
    });
  });

  it("numera las notas de todo el libro en orden de lectura", () => {
    const primera = seccion(
      documento({
        type: "paragraph",
        content: [
          { type: "text", text: "Primera" },
          { type: "footnote", attrs: { id: "nota-1", note: "Uno." } },
        ],
      }),
    );
    const segunda: PreviewSection = {
      ...primera,
      id: "s2",
      title: "Segundo",
      content: documento({
        type: "paragraph",
        content: [
          { type: "text", text: "Segunda" },
          { type: "footnote", attrs: { id: "nota-2", note: "Dos." } },
        ],
      }),
    };

    const notas = bookToBlocks([primera, segunda])
      .flatMap((bloque) => bloque.runs ?? [])
      .flatMap((run) => (run.footnote ? [run.footnote] : []));

    expect(notas.map((nota) => nota.number)).toEqual([1, 2]);
  });

  it("distingue dos llamadas copiadas con el mismo identificador guardado", () => {
    const bloques = sectionToBlocks(
      seccion(
        documento({
          type: "paragraph",
          content: [
            { type: "text", text: "Primera" },
            { type: "footnote", attrs: { id: "repetida", note: "Uno." } },
            { type: "text", text: " segunda" },
            { type: "footnote", attrs: { id: "repetida", note: "Dos." } },
          ],
        }),
      ),
    );
    const notas = (bloques[0]?.runs ?? []).flatMap((run) => (run.footnote ? [run.footnote] : []));

    expect(notas.map((nota) => nota.number)).toEqual([1, 2]);
    expect(new Set(notas.map((nota) => nota.id)).size).toBe(2);
    expect(notas.map((nota) => nota.note)).toEqual(["Uno.", "Dos."]);
  });

  it("no inventa bloques con contenido inválido", () => {
    expect(sectionToBlocks(seccion({ type: "doc", content: "no es un arreglo" }))).toEqual([]);
  });
});

describe("bookToBlocks", () => {
  it("antepone el título y deja sin sangría el primer párrafo", () => {
    const section: PreviewSection = {
      ...seccion(documento({ type: "paragraph", content: [{ type: "text", text: "Texto." }] })),
      startOnOddPage: true,
    };
    const blocks = bookToBlocks([section]);

    expect(blocks.map((block) => block.kind)).toEqual(["chapterTitle", "body"]);
    expect(blocks[0]?.startsChapter).toBe(true);
    expect(blocks[0]?.breaksBefore).toBe(false);
    expect(blocks[1]?.startsChapter).toBe(false);
    expect(blocks[1]?.firstOfSection).toBe(true);
  });

  it("abre capítulo aunque sea el primero y no pida página impar", () => {
    const section = seccion(
      documento({ type: "paragraph", content: [{ type: "text", text: "Texto." }] }),
    );
    const blocks = bookToBlocks([section]);

    // Sin esto, la página de apertura recibiría además el encabezado con el
    // título que ya se compone en el cuerpo.
    expect(blocks[0]?.kind).toBe("chapterTitle");
    expect(blocks[0]?.startsChapter).toBe(true);
  });

  it("marca solo la inicial del primer párrafo de un capítulo cuando se activa", () => {
    const section: PreviewSection = {
      ...seccion(
        documento({ type: "paragraph", content: [{ type: "text", text: "Una entrada." }] }),
      ),
      startOnOddPage: true,
    };
    const bloques = bookToBlocks([section], { dropCaps: true });
    const cuerpo = bloques.find((bloque) => bloque.kind === "body");

    expect(cuerpo?.dropCapCharacter).toBe("U");
    expect(bookToBlocks([section])[1]?.dropCapCharacter).toBeUndefined();
  });

  it("aplica excepciones de inicial por capítulo en ambos sentidos", () => {
    const uno: PreviewSection = {
      ...seccion(
        documento({ type: "paragraph", content: [{ type: "text", text: "Uno." }] }),
        "Uno",
      ),
      id: "s1",
    };
    const dos: PreviewSection = {
      ...seccion(
        documento({ type: "paragraph", content: [{ type: "text", text: "Dos." }] }),
        "Dos",
      ),
      id: "s2",
    };

    const globalOn = bookToBlocks([uno, dos], {
      dropCaps: true,
      dropCapLines: 3,
      dropCapOverrides: { s2: { enabled: false, lines: 2 } },
    });
    expect(globalOn.filter((bloque) => bloque.dropCapCharacter)).toHaveLength(1);
    expect(globalOn.find((bloque) => bloque.dropCapCharacter)?.dropCapLines).toBe(3);

    const globalOff = bookToBlocks([uno, dos], {
      dropCaps: false,
      dropCapOverrides: { s2: { enabled: true, lines: 2 } },
    });
    const conInicial = globalOff.filter((bloque) => bloque.dropCapCharacter);
    expect(conInicial).toHaveLength(1);
    expect(conInicial[0]?.dropCapLines).toBe(2);
  });

  it("quita un título de contenido repetido sin distinguir espacios ni mayúsculas", () => {
    const section = seccion(
      documento(
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "PRÓLOGO" }] },
        { type: "paragraph", content: [{ type: "text", text: "Texto." }] },
      ),
    );
    const blocks = bookToBlocks([section]);

    expect(blocks.map((block) => block.kind)).toEqual(["chapterTitle", "body"]);
    expect(repeatsSectionTitle(blocks.slice(1), " pró logo ")).toBe(false);
    expect(repeatsSectionTitle([{ text: " Pró\nlogo " }], "Prólogo")).toBe(true);
  });

  it("usa heading2 para subcapítulos y no añade títulos a secciones preliminares", () => {
    const subchapter = { ...seccion(documento()), type: "SUBCHAPTER", title: "Una pausa" };
    const dedication = { ...seccion(documento()), type: "DEDICATION", title: "A mi madre" };

    expect(bookToBlocks([subchapter])[0]?.kind).toBe("heading2");
    expect(bookToBlocks([dedication])).toEqual([]);
    expect(sectionShowsTitle("ABOUT_AUTHOR", " Sobre el autor ")).toBe(true);
    expect(sectionShowsTitle("COPYRIGHT", "Derechos")).toBe(false);
  });

  it("compone la dedicatoria con la plantilla, posición y firma elegidas", () => {
    const dedication: PreviewSection = {
      ...seccion(
        documento(
          { type: "paragraph", content: [{ type: "text", text: "Para Ana." }] },
          { type: "paragraph", content: [{ type: "text", text: "Con todo mi cariño." }] },
        ),
        "Dedicatoria",
      ),
      type: "DEDICATION",
    };

    const bloques = bookToBlocks([dedication], {
      dedication: {
        template: "classic",
        alignment: "right",
        verticalPosition: "lower",
        signature: "La autora",
      },
      contentHeightMm: 200,
    });

    expect(bloques.map((bloque) => bloque.kind)).toEqual(["rule", "body", "body", "rule", "body"]);
    expect(bloques[0]?.styleOverride?.spaceBeforePt).toBeCloseTo((0.64 * 200 * 72) / 25.4, 5);
    expect(bloques[1]?.alignment).toBe("right");
    expect(bloques.at(-1)?.text).toBe("La autora");
    expect(bloques.at(-1)?.alignment).toBe("right");
  });

  it("conserva los saltos de línea del autor en la dedicatoria", () => {
    const dedication: PreviewSection = {
      ...seccion(
        documento({
          type: "paragraph",
          content: [
            { type: "text", text: "Para Ana," },
            { type: "hardBreak" },
            { type: "text", text: "que siempre lee." },
          ],
        }),
        "Dedicatoria",
      ),
      type: "DEDICATION",
    };

    expect(sectionToBlocks(dedication)[0]?.text).toBe("Para Ana,\nque siempre lee.");

    const bloques = bookToBlocks([dedication], {
      dedication: {
        template: "classic",
        alignment: "right",
        verticalPosition: "upper",
        signature: "",
      },
    });

    expect(bloques[1]?.text).toBe("Para Ana,\nque siempre lee.");
  });

  it("compone la dedicatoria en página propia aunque la sección no pida el salto", () => {
    const dedication: PreviewSection = {
      ...seccion(
        documento({ type: "paragraph", content: [{ type: "text", text: "Para Ana." }] }),
        "Dedicatoria",
      ),
      type: "DEDICATION",
    };

    const bloques = bookToBlocks([dedication]);

    expect(bloques.map((bloque) => bloque.kind)).toEqual(["body"]);
    expect(bloques[0]).toMatchObject({
      alignment: "right",
      breaksBefore: true,
      styleOverride: { firstLineIndentMm: 0, spaceBeforePt: 64 },
    });
  });

  it("marca el salto de página propio de la sección", () => {
    const conSalto: PreviewSection = {
      ...seccion(documento({ type: "paragraph", content: [{ type: "text", text: "Texto." }] })),
      pageBreakBefore: true,
    };

    const bloques = bookToBlocks([conSalto]);

    expect(bloques[0]?.breaksBefore).toBe(true);
  });

  it("no marca salto de página cuando la sección no lo pide", () => {
    const bloques = bookToBlocks([
      seccion(documento({ type: "paragraph", content: [{ type: "text", text: "Texto." }] })),
    ]);

    expect(bloques[0]?.breaksBefore).toBe(false);
  });
});

describe("seccionesExportables", () => {
  it("deja fuera la sección que no se quiere exportar", () => {
    const incluida = seccion(
      documento({ type: "paragraph", content: [{ type: "text", text: "Sí." }] }),
    );
    const excluida: PreviewSection = {
      ...incluida,
      id: "s2",
      includeInExport: false,
    };

    const exportables = seccionesExportables([incluida, excluida]);

    expect(exportables.map((section) => section.id)).toEqual(["s1"]);
  });

  it("una sección sin el dato se exporta", () => {
    const exportables = seccionesExportables([
      { id: "s1", title: "Sección", type: "CHAPTER", content: null, isChapter: true },
    ]);

    expect(exportables).toHaveLength(1);
  });
});

describe("materias en la maqueta", () => {
  const materia = (id: string, text: string): MatterLayout => ({
    id,
    blocks: [{ id: `${id}-0`, kind: "body", text }],
  });

  it("compone los preliminares antes del cuerpo y abre página tras ellos", () => {
    const cuerpo = {
      ...seccion(documento({ type: "paragraph", content: [{ type: "text", text: "Cuerpo." }] })),
      type: "SUBCHAPTER",
      isChapter: false,
    };

    const bloques = bookToBlocks([cuerpo], { frontMatter: [materia("portadilla", "Título")] });

    expect(bloques.map((bloque) => bloque.text)).toEqual(["Título", "Prólogo", "Cuerpo."]);
    expect(bloques[0]?.breaksBefore).toBe(true);
    expect(bloques[1]?.breaksBefore).toBe(true);
  });

  it("cierra la maqueta con las materias finales", () => {
    const bloques = bookToBlocks([seccion(documento())], {
      backMatter: [materia("colofon", "Colofón")],
    });
    const colofon = bloques.at(-1);

    expect(colofon?.text).toBe("Colofón");
    expect(colofon?.breaksBefore).toBe(true);
  });

  it("una materia sin bloques no altera la maqueta", () => {
    const section = seccion(documento());
    const sinMateria = bookToBlocks([section]);
    const conMateriaVacia = bookToBlocks([section], {
      frontMatter: [{ id: "vacia", blocks: [] }],
    });

    expect(conMateriaVacia).toEqual(sinMateria);
  });

  it("no toca el salto del capítulo que ya abre página", () => {
    const chapter = { ...seccion(documento()), startOnOddPage: true };

    const bloques = bookToBlocks([chapter], { frontMatter: [materia("creditos", "Créditos")] });

    expect(bloques[1]?.startsChapter).toBe(true);
    expect(bloques[1]?.breaksBefore).toBe(false);
  });
});

describe("notas al margen", () => {
  it("ancla la nota al párrafo anterior sin crear un bloque de texto", () => {
    const bloques = sectionToBlocks(
      seccion(
        documento(
          { type: "paragraph", content: [{ type: "text", text: "Un párrafo." }] },
          { type: "marginNote", content: [{ type: "text", text: "Aclaración al margen." }] },
        ),
      ),
    );

    expect(bloques).toHaveLength(1);
    expect(bloques[0]?.marginNotes).toEqual(["Aclaración al margen."]);
  });

  it("acumula varias notas en el mismo párrafo", () => {
    const bloques = sectionToBlocks(
      seccion(
        documento(
          { type: "paragraph", content: [{ type: "text", text: "Un párrafo." }] },
          { type: "marginNote", content: [{ type: "text", text: "Primera." }] },
          { type: "marginNote", content: [{ type: "text", text: "Segunda." }] },
        ),
      ),
    );

    expect(bloques[0]?.marginNotes).toEqual(["Primera.", "Segunda."]);
  });

  it("ignora una nota sin párrafo previo", () => {
    const bloques = sectionToBlocks(
      seccion(documento({ type: "marginNote", content: [{ type: "text", text: "Suelta." }] })),
    );

    expect(bloques).toEqual([]);
  });
});

it("Auvernia respeta el interlineado de párrafo del PDF sin afectar otras plantillas", () => {
  const chapter = seccion(
    documento({
      type: "paragraph",
      attrs: { pdfLineHeight: 1.28 },
      content: [{ type: "text", text: "Un pasaje." }],
    }),
  );
  const body = (preservePdfSpacing: boolean) =>
    bookToBlocks([chapter], { preservePdfSpacing }).find((b) => b.kind === "body");
  expect(body(true)?.styleOverride?.lineHeight).toBe(1.28);
  expect(body(false)?.styleOverride?.lineHeight).toBeUndefined();
});
it("usa el folio calculado en las referencias del manuscrito", () => {
  const chapter = seccion(
    documento({
      type: "paragraph",
      content: [
        { type: "text", text: "Véase la página " },
        { type: "crossReference", attrs: { targetId: "destino", format: "page", label: "Cierre" } },
      ],
    }),
  );
  const lines = bookToBlocks([chapter], {
    crossReferences: { pageMap: new Map([["destino", 37]]), titles: new Map() },
  });
  expect(lines.at(-1)?.text).toBe("Véase la página 37");
});

it("recupera el rótulo de la dedicatoria importada solo si está visible", () => {
  const dedication = {
    ...seccion(
      documento({ type: "paragraph", content: [{ type: "text", text: "A mis amigos." }] }),
      "Dedicatoria:",
    ),
    type: "DEDICATION",
    isChapter: false,
    pageBreakBefore: true,
  };
  const options = { preservePdfSpacing: true };
  expect(bookToBlocks([dedication], options).map((b) => b.text)).toEqual([
    "Dedicatoria:",
    "A mis amigos.",
  ]);
  expect(bookToBlocks([{ ...dedication, showTitle: false }], options).map((b) => b.text)).toEqual([
    "A mis amigos.",
  ]);
});

it("un sello no convierte el título escrito en una portada ilustrada", () => {
  const title = { type: "paragraph", content: [{ type: "text", text: "La ventana" }] };
  const logo = {
    type: "image",
    attrs: {
      src: "https://example.com/img.jpg",
      alt: "Logotipo editorial",
      widthPercent: 24,
      widthPx: 200,
      heightPx: 160,
    },
  };
  const section = {
    ...seccion({ type: "doc", content: [title, logo] }),
    type: "TITLE_PAGE",
    isChapter: false,
  };
  const blocks = bookToBlocks([section]);
  expect(blocks[0]?.styleOverride?.fontSizePt).toBe(20);
  expect(blocks[1]?.bottomAnchor).toBe(true);
  expect(blocks[1]?.image?.widthPercent).toBe(24);
});

describe("Portadas con estructura fija", () => {
  const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const coverDesign = { family: "sans-serif", size: 28, weight: "boldItalic", uppercase: true };
  const section = {
    ...seccion({
      ...documentoBase(),
      content: [paragraph("La lluvia"), paragraph("Sur · Lima 2026")],
    }),
    type: "HALF_TITLE",
    isChapter: false,
    showTitle: false,
    pageBreakBefore: true,
  };
  function documentoBase() {
    return { type: "doc", attrs: { coverDesign } };
  }
  it("ancla el sello al pie sin extender el estilo del título", () => {
    const [title, seal] = bookToBlocks([section]);
    expect(title?.styleOverride).toMatchObject({
      fontFamily: "sans-serif",
      fontSizePt: 28,
      uppercase: true,
    });
    expect(title?.runs?.[0]?.marks).toMatchObject({ bold: true, italic: true });
    expect(seal).toMatchObject({
      text: "Sur · Lima 2026",
      bottomAnchor: true,
      alignment: "center",
    });
    expect(seal?.styleOverride?.fontSizePt).toBe(10);
  });
  it("permite elegir texto y restaurar la ilustración original", () => {
    const content = {
      ...documentoBase(),
      content: [
        { type: "image", attrs: { src: "https://example.org/art.jpg", alt: "Ilustración" } },
        paragraph("Ana"),
        paragraph("Editorial Sur"),
      ],
    };
    const replaced = {
      ...content,
      attrs: { coverDesign: { ...coverDesign, artTitle: "La tormenta" } },
    };
    expect(bookToBlocks([{ ...section, content: replaced }]).map((b) => b.text)).toEqual([
      "La tormenta",
      "Editorial Sur",
    ]);
    expect(bookToBlocks([{ ...section, content }])[0]?.kind).toBe("image");
  });
  it("reduce el tamaño de un título largo", () => {
    const content = { ...documentoBase(), content: [paragraph("Caminos del sur ".repeat(10))] };
    expect(bookToBlocks([{ ...section, content }])[0]?.styleOverride?.fontSizePt).toBe(14);
  });
});

it("limita el interlineado importado en la narrativa y conserva la dedicatoria", () => {
  const chapter = seccion(
    documento({
      type: "paragraph",
      attrs: { pdfLineHeight: 1.5 },
      content: [{ type: "text", text: "Algo cambió." }],
    }),
  );
  expect(sectionToBlocks(chapter, undefined, true)[0]?.styleOverride?.lineHeight).toBe(1.32);
  expect(
    sectionToBlocks({ ...chapter, type: "DEDICATION", isChapter: false }, undefined, true)[0]
      ?.styleOverride?.lineHeight,
  ).toBe(1.5);
  expect(sectionToBlocks(chapter)[0]?.styleOverride?.lineHeight).toBeUndefined();
});

describe("páginas propias de los preliminares", () => {
  const texto = (value: string) =>
    documento({ type: "paragraph", content: [{ type: "text", text: value }] });
  const pieza = (id: string, type: string, value: string): PreviewSection => ({
    ...seccion(texto(value)),
    id,
    type,
    isChapter: ["CHAPTER", "PROLOGUE"].includes(type),
    pageBreakBefore: false,
  });

  it("no mezcla la dedicatoria con la portadilla ni con lo que sigue", () => {
    const portadilla = {
      ...pieza("portadilla", "HALF_TITLE", ""),
      content: {
        type: "doc",
        content: ["Donde la vida vuelve a empezar", "Editorial Sur - Lima 2026"].map((value) => ({
          type: "paragraph",
          content: [{ type: "text", text: value }],
        })),
      },
    };
    const blocks = bookToBlocks([
      portadilla,
      pieza("dedicatoria", "DEDICATION", "A ti."),
      pieza("libre", "CUSTOM", "Nota previa."),
      pieza("capitulo", "CHAPTER", "Empieza."),
      pieza("gracias", "ACKNOWLEDGMENTS", "Gracias."),
    ]);
    const pages = paginate(
      blocks,
      {
        pageWidthMm: 127,
        pageHeightMm: 203.2,
        marginTopMm: 22,
        marginBottomMm: 22,
        marginInnerMm: 25,
        marginOuterMm: 16.5,
        chapterStartsRecto: false,
      },
      {},
    ).pages;

    expect(pages.map((page) => [...new Set(page.blocks.map((block) => block.sectionId))])).toEqual([
      ["portadilla"],
      // Reverso en blanco: la dedicatoria abre en página derecha.
      [],
      ["dedicatoria"],
      ["libre"],
      ["capitulo"],
      ["gracias"],
    ]);
  });

  it("no imprime el número en portadilla, dedicatoria y epígrafe inicial", () => {
    const hidden = (type: string) =>
      bookToBlocks([pieza("pieza", type, "Texto.")]).some((block) => block.hideFolio);

    for (const type of ["HALF_TITLE", "TITLE_PAGE", "DEDICATION", "EPIGRAPH", "COPYRIGHT"])
      expect(hidden(type), type).toBe(true);
    for (const type of ["PROLOGUE", "CHAPTER", "ACKNOWLEDGMENTS"])
      expect(hidden(type), type).toBe(false);
  });

  it("abre en página impar la sección que lo pide, tenga o no título visible", () => {
    for (const type of ["ACKNOWLEDGMENTS", "CUSTOM"]) {
      const [first, ...rest] = bookToBlocks([
        { ...pieza("pieza", type, "Texto."), startOnOddPage: true },
      ]);
      expect(first?.openRecto, type).toBe(true);
      expect(rest.every((block) => !block.openRecto)).toBe(true);
    }
  });

  it("pone los créditos al dorso de la portadilla que abre el libro", () => {
    const blocks = bookToBlocks(
      [pieza("portadilla", "HALF_TITLE", "Título"), pieza("dedicatoria", "DEDICATION", "A ti.")],
      {
        frontMatter: [
          { id: "matter-copyright", blocks: [{ id: "legal", kind: "body", text: "©" }] },
        ],
      },
    );

    expect(blocks.map((block) => block.sectionId ?? block.id)).toEqual([
      "portadilla",
      "legal",
      "dedicatoria",
    ]);
    expect(blocks[1]?.hideFolio).toBe(true);
  });

  it("deja el epígrafe del cuerpo junto a su capítulo si el autor no pide salto", () => {
    const sections = withEditorialPageBreaks([
      pieza("inicial", "EPIGRAPH", "Cita."),
      pieza("capitulo", "CHAPTER", "Texto."),
      pieza("interior", "EPIGRAPH", "Otra cita."),
      pieza("sub", "CUSTOM", "Más texto."),
    ]);

    expect(sections.map((section) => section.pageBreakBefore)).toEqual([true, true, false, false]);
  });
});

describe("cartas, separadores y puntuación pegados desde Word", () => {
  const parrafo = (...content: unknown[]) => ({ type: "paragraph", content });
  const texto = (text: string, marks?: unknown[]) => ({
    type: "text",
    text,
    ...(marks ? { marks } : {}),
  });

  it("una cita conserva sus párrafos en lugar de pegar las frases", () => {
    const blocks = sectionToBlocks(
      seccion(
        documento({
          type: "blockquote",
          content: [
            parrafo(texto("Hola, amor:")),
            parrafo(texto("No sé si las cartas llegan a donde estás.")),
            parrafo(texto("Te quiero.")),
          ],
        }),
      ),
    );

    expect(blocks.map((block) => [block.kind, block.text])).toEqual([
      ["blockquote", "Hola, amor:"],
      ["blockquote", "No sé si las cartas llegan a donde estás."],
      ["blockquote", "Te quiero."],
    ]);
    // Aire antes y después de la carta, no entre sus párrafos.
    expect(blocks.map((block) => block.styleOverride ?? {})).toEqual([
      { spaceAfterPt: 0 },
      { spaceBeforePt: 0, spaceAfterPt: 0 },
      { spaceBeforePt: 0 },
    ]);
    expect(blocks.map((block) => block.continuesQuote ?? false)).toEqual([false, true, true]);
  });

  it("«* * *» escrito a mano se compone como el separador del editor", () => {
    const blocks = sectionToBlocks(
      seccion(
        documento(
          parrafo(texto("Fin de la escena.")),
          ...["* * *", "***", " #  ", "⁂", "— * —"].map((mark) => parrafo(texto(mark))),
          parrafo(texto("*Ojo*: esto es texto.")),
          parrafo(texto("—")),
        ),
      ),
    );

    expect(blocks.map((block) => (block.sceneBreak ? "separador" : block.text))).toEqual([
      "Fin de la escena.",
      "separador",
      "separador",
      "separador",
      "separador",
      "separador",
      "*Ojo*: esto es texto.",
      "—",
    ]);
  });

  it("no deja la coma separada de una palabra en cursiva", () => {
    const [block] = sectionToBlocks(
      seccion(
        documento(
          parrafo(
            texto("Borró "),
            texto("lamentablemente ", [{ type: "italic" }]),
            texto(", que sonaba a súplica ; luego ( nada )."),
          ),
        ),
      ),
    );

    expect(block?.text).toBe("Borró lamentablemente, que sonaba a súplica; luego ( nada).");
  });

  it("la página que solo lleva el título de una parte va sin folio", () => {
    const parte = { ...seccion(documento(), "La casa de los recuerdos"), id: "p", type: "PART" };
    const capitulo = {
      ...seccion(documento(parrafo(texto("El segundo día fue peor."))), "Capítulo 1"),
      id: "c",
    };
    const blocks = bookToBlocks([parte, capitulo]);

    expect(blocks.find((block) => block.sectionId === "p")?.hideFolio).toBe(true);
    expect(blocks.filter((block) => block.sectionId === "c").some((b) => b.hideFolio)).toBe(false);
  });
});
