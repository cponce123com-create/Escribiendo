import { expect, it } from "vitest";
import { sectionNavigationHref, editorialGalleryHref, editorialMatterKind } from "./navigation";
it("copyright e índice antiguos llevan al formulario conservando la referencia al contenido", () => {
  expect(sectionNavigationHref("book", { id: "legal", type: "COPYRIGHT" })).toBe(
    "/books/book/partes?tipo=legal&id=legal",
  );
  expect(sectionNavigationHref("book", { id: "toc", type: "TABLE_OF_CONTENTS" })).toBe(
    "/books/book/partes?tipo=toc&id=toc",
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
