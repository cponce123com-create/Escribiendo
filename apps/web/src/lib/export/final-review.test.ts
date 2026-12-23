import { describe, expect, it } from "vitest";
import { buildFinalReview, hasContent, printedDpi } from "./final-review";

const text = (value: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
});
const image = (widthPx: number, heightPx: number) => ({
  type: "doc",
  content: [{ type: "image", attrs: { widthPx, heightPx, widthPercent: 100 } }],
});
const base = {
  bookId: "libro",
  sections: [{ id: "uno", title: "Uno", type: "CHAPTER", content: text("Hola") }],
  textArea: { widthMm: 101.6, heightMm: 170 },
  hasCover: true,
  legalIssues: [],
  openComments: 0,
};

describe("revisión final", () => {
  it("un libro completo no deja nada pendiente", () => {
    expect(buildFinalReview(base).every((item) => item.ok)).toBe(true);
  });

  it("los espacios no cuentan como contenido, una imagen sí", () => {
    expect(hasContent({})).toBe(false);
    expect(hasContent(text("   "))).toBe(false);
    expect(hasContent(image(10, 10))).toBe(true);
  });

  it("calcula la resolución al tamaño impreso", () => {
    // 101,6 mm son 4 pulgadas.
    expect(printedDpi({ widthPx: 1200, heightPx: 600 }, base.textArea)).toBe(300);
    expect(printedDpi({ widthPx: 600, heightPx: 300, widthPercent: 50 }, base.textArea)).toBe(300);
    expect(printedDpi({}, base.textArea)).toBeNull();
  });

  it("señala cada problema y dónde se arregla", () => {
    const review = buildFinalReview({
      ...base,
      sections: [
        { id: "vacio", title: "Vacío", type: "CHAPTER", content: text("") },
        { id: "parte", title: "Parte I", type: "PART", content: text("") },
        { id: "foto", title: "Foto", type: "CHAPTER", content: image(400, 200) },
      ],
      hasCover: false,
      legalIssues: ["Falta el ISBN."],
      openComments: 2,
    });
    const pending = Object.fromEntries(
      review.filter((item) => !item.ok).map((item) => [item.id, item]),
    );

    expect(pending.contenido?.links).toEqual([
      { href: "/books/libro/sections/vacio", label: "Vacío" },
    ]);
    expect(pending.resolucion?.links).toEqual([
      { href: "/books/libro/sections/foto", label: "Foto · 100 ppp" },
    ]);
    expect(pending.legal?.help).toBe("Falta el ISBN.");
    expect(Object.keys(pending).sort()).toEqual([
      "comentarios",
      "contenido",
      "legal",
      "portada",
      "resolucion",
    ]);
  });

  it("sin maqueta la pide y no juzga las imágenes", () => {
    const review = buildFinalReview({ ...base, textArea: null });

    expect(review.find((item) => item.id === "maqueta")?.ok).toBe(false);
    expect(review.some((item) => item.id === "resolucion")).toBe(false);
  });
});
