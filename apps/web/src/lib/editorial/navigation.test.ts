import { expect, it } from "vitest";
import {
  sectionNavigationHref,
  editorialGalleryHref,
  editorialMatterKind,
  partForSection,
  manuscriptLabel,
} from "./navigation";
it("copyright e índice antiguos llevan al formulario conservando la referencia al contenido", () => {
  expect(sectionNavigationHref("book", { id: "legal", type: "COPYRIGHT" })).toBe(
    "/books/book/sections/legal",
  );
  expect(sectionNavigationHref("book", { id: "toc", type: "TABLE_OF_CONTENTS" })).toBe(
    "/books/book/sections/toc",
  );
  expect(editorialGalleryHref("book", "toc")).toBe("/books/book/edicion#toc-title");
});
it("los capítulos conservan su editor", () => {
  for (const type of ["CHAPTER", "CUSTOM"])
    expect(sectionNavigationHref("book", { id: "section", type })).toBe(
      "/books/book/sections/section",
    );
  expect(editorialMatterKind("CHAPTER")).toBeNull();
});

it("distingue las portadas sin modificar el título que se exporta", () => {
  const rows = ["a", "b"].map((id) => ({ id, type: "TITLE_PAGE", title: "Portada interior" }));
  expect(rows.map((r) => manuscriptLabel(r, rows))).toEqual([
    "Portada interior · 1",
    "Portada interior · 2",
  ]);
  expect(partForSection("TITLE_PAGE")).toBe("title");
  expect(partForSection("CHAPTER")).toBeUndefined();
});
