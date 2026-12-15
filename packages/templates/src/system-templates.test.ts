import { describe, expect, it } from "vitest";
import { paginate, validateLayoutGeometry } from "@escribiendo/editorial-engine";
import {
  editorialTemplateConfigSchema,
  DEFAULT_TEMPLATE_PAGE_PRESET,
  SYSTEM_TEMPLATES,
  getSystemTemplate,
  templatePagePreset,
} from "./system-templates";

/**
 * La plantilla es la única decisión de la maquetación: su geometría tiene que
 * estar completa y ser válida para que la aplicación pueda derivar el perfil
 * sin pedirle medidas a quien escribe.
 */
describe("geometría predeterminada de las plantillas", () => {
  it("cada plantilla de sistema trae una geometría válida", () => {
    for (const template of SYSTEM_TEMPLATES) {
      editorialTemplateConfigSchema.parse(template.config);
      const result = validateLayoutGeometry(template.page);
      const errors = result.issues.filter((issue) => issue.severity === "error");

      expect(errors, `${template.name}: ${errors.map((issue) => issue.message).join(" ")}`).toEqual(
        [],
      );
    }
  });

  it("Novela usa A5 con los márgenes de la maqueta de referencia", () => {
    expect(templatePagePreset("novela")).toMatchObject({
      format: "A5",
      pageWidthMm: 148,
      pageHeightMm: 210,
      marginTopMm: 20,
      marginBottomMm: 20,
      marginInnerMm: 18,
      marginOuterMm: 14,
      headerDistanceMm: 10,
      footerDistanceMm: 10,
      mirrorMargins: true,
      chapterStartsRecto: true,
    });
  });

  it("Auvernia reproduce la caja de lectura sin hojas en blanco entre capítulos", () => {
    const template = getSystemTemplate("novela-auvernia")!;
    expect(template.name).toBe("Novela (versión moderna)");
    expect(template.page).toMatchObject({
      format: "CUSTOM",
      pageWidthMm: 150,
      pageHeightMm: 210,
      marginTopMm: 22,
      marginBottomMm: 22,
      marginInnerMm: 25,
      marginOuterMm: 20,
      chapterStartsRecto: false,
    });
    expect(template.config.typography.body).toMatchObject({
      fontSizePt: 11.6,
      lineHeight: 1.12,
      alignment: "justify",
      firstLineIndentMm: 5,
      hyphenation: true,
    });
    expect(template.config.folioPosition).toBe("bottomCenter");
    expect(template.config.serifFace).toBe("garamond");
    expect(template.config.serifStrokeEm).toBe(0.008);

    const pages = paginate(
      [
        { id: "titulo-1", kind: "chapterTitle", text: "Prólogo", startsChapter: true },
        { id: "parrafo-1", kind: "body", text: "Un primer párrafo breve.", firstOfSection: true },
        { id: "parrafo-2", kind: "body", text: "El segundo párrafo tiene sangría." },
        { id: "titulo-2", kind: "chapterTitle", text: "Capítulo 1", startsChapter: true },
        { id: "parrafo-3", kind: "body", text: "La historia continúa.", firstOfSection: true },
      ],
      template.page,
      template.config.typography,
    ).pages;
    expect(pages).toHaveLength(2);
    expect(pages.every((page) => !page.blank)).toBe(true);
    expect(pages[0]?.blocks.find((block) => block.id === "parrafo-1")?.firstLineIndentMm).toBe(0);
    expect(pages[0]?.blocks.find((block) => block.id === "parrafo-2")?.firstLineIndentMm).toBe(5);
  });

  it("las plantillas propias reciben la geometría neutra", () => {
    expect(templatePagePreset("novela", false)).toEqual(DEFAULT_TEMPLATE_PAGE_PRESET);
    expect(templatePagePreset("plantilla-propia")).toEqual(DEFAULT_TEMPLATE_PAGE_PRESET);
  });
});

it("el catálogo legal publica versiones y nombres únicos", async () => {
  const { LEGAL_TEMPLATE_CATALOG, LEGAL_TEMPLATE_VERSIONS } = await import("./legal-page");
  expect(new Set(LEGAL_TEMPLATE_CATALOG.map((item) => item.slug)).size).toBe(
    LEGAL_TEMPLATE_CATALOG.length,
  );
  for (const item of LEGAL_TEMPLATE_CATALOG)
    expect(item.version).toBe(LEGAL_TEMPLATE_VERSIONS[item.slug]);
});
