import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DiagnosticsPanel } from "./diagnostics-panel";

it("agrupa los ajustes de un libro largo y deja visibles los errores reales", () => {
  const html = renderToStaticMarkup(
    DiagnosticsPanel({
      diagnostics: [
        ...Array.from({ length: 102 }, (_, i) => ({
          code: "ORPHAN" as const,
          severity: "warning" as const,
          page: i + 1,
          message: "Párrafo movido",
        })),
        ...Array.from({ length: 12 }, (_, i) => ({
          code: "CHAPTER_NOT_ON_RECTO" as const,
          severity: "info" as const,
          page: i + 1,
          message: "Hoja añadida",
        })),
        { code: "OVERFLOW", severity: "error", page: 120, message: "Texto fuera de página" },
        { code: "LONG_WORD", severity: "warning", page: 130, message: "Palabra muy larga" },
      ],
    }),
  );
  expect(html).toContain("Ajustes automáticos (114)");
  expect(html).toContain("Párrafos movidos (102)");
  expect(html).not.toContain("Párrafo movido");
  expect(html.split("<details")[0]).toContain("Texto fuera de página");
  expect(html).toContain("Palabra muy larga");
  expect(html).not.toContain("Sin problemas pendientes");
});
