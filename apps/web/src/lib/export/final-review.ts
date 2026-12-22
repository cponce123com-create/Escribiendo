import type { TiptapNode } from "@escribiendo/book-schema";
import { computeImageLayout } from "@escribiendo/editorial-engine";
import { eachImage } from "@/lib/editorial/image-problems";
import { editorialImageFromNode } from "@/lib/layout/image";

/**
 * Revisión final antes de exportar.
 *
 * Reúne en una sola lista lo que estropea un libro ya terminado. No bloquea:
 * avisa y lleva al sitio donde se arregla.
 */

export interface ReviewItem {
  id: "contenido" | "resolucion" | "maqueta" | "portada" | "legal" | "comentarios";
  ok: boolean;
  title: string;
  /** Qué hacer, cuando hay algo pendiente. */
  help?: string;
  links?: { href: string; label: string }[];
}

export interface FinalReviewInput {
  bookId: string;
  sections: readonly { id: string; title: string; type: string; content: unknown }[];
  /** Área de texto de la maqueta, para saber a qué tamaño se imprime cada imagen. */
  textArea: { widthMm: number; heightMm: number } | null;
  hasCover: boolean;
  legalIssues: readonly string[];
  openComments: number;
}

/** Por debajo de este valor una ilustración impresa se ve borrosa. */
export const MIN_PRINT_DPI = 200;

export const BODY_TYPES: ReadonlySet<string> = new Set([
  "CHAPTER",
  "SUBCHAPTER",
  "PROLOGUE",
  "INTRODUCTION",
  "INTERLUDE",
  "EPILOGUE",
  "FOREWORD",
  "ACKNOWLEDGMENTS",
  "AUTHOR_NOTES",
  "ABOUT_AUTHOR",
  "DEDICATION",
  "EPIGRAPH",
]);

/** Hay texto o alguna imagen. */
export function hasContent(document: unknown): boolean {
  const stack: unknown[] = [document];

  while (stack.length > 0) {
    const node = stack.pop() as TiptapNode | null | undefined;
    if (!node || typeof node !== "object") continue;
    if (node.type === "image") return true;
    if (typeof node.text === "string" && node.text.trim()) return true;
    if (Array.isArray(node.content)) stack.push(...node.content);
  }

  return false;
}

/** Puntos por pulgada con los que saldrá impresa; `null` si no se conoce su tamaño. */
export function printedDpi(
  attrs: Record<string, unknown>,
  textArea: { widthMm: number; heightMm: number },
): number | null {
  const image = editorialImageFromNode({ type: "image", attrs });
  if (!image.widthPx || !image.heightPx) return null;

  const { widthMm } = computeImageLayout(image, {
    textWidthMm: textArea.widthMm,
    textHeightMm: textArea.heightMm,
    captionFontFamily: "serif",
    captionFontSizePt: 9,
  });

  return Math.round(image.widthPx / (widthMm / 25.4));
}

export function buildFinalReview(input: FinalReviewInput): ReviewItem[] {
  const book = `/books/${input.bookId}`;
  const sectionLink = (section: { id: string; title: string }, detail = "") => ({
    href: `${book}/sections/${section.id}`,
    label: `${section.title || "Sección sin título"}${detail}`,
  });

  // Un capítulo que solo abre sus subcapítulos es normal; se avisa igualmente
  // porque la lista es corta y la decisión es del autor.
  const empty = input.sections.filter(
    (section) => BODY_TYPES.has(section.type) && !hasContent(section.content),
  );

  const blurry: { href: string; label: string }[] = [];
  if (input.textArea) {
    for (const section of input.sections) {
      eachImage(section.content, (attrs) => {
        const dpi = printedDpi(attrs, input.textArea!);
        if (dpi !== null && dpi < MIN_PRINT_DPI) blurry.push(sectionLink(section, ` · ${dpi} ppp`));
      });
    }
  }

  return [
    empty.length === 0
      ? { id: "contenido", ok: true, title: "Todas las secciones tienen contenido" }
      : {
          id: "contenido",
          ok: false,
          title: empty.length === 1 ? "Una sección está vacía" : `${empty.length} secciones vacías`,
          help: "Escríbelas o quítalas del libro para que no salga una página en blanco.",
          links: empty.map((section) => sectionLink(section)),
        },
    input.textArea
      ? { id: "maqueta", ok: true, title: "El libro tiene una maqueta aplicada" }
      : {
          id: "maqueta",
          ok: false,
          title: "Falta elegir la maqueta",
          help: "Sin ella no se puede componer el PDF.",
          links: [{ href: `${book}/layout`, label: "Elegir maqueta" }],
        },
    ...(!input.textArea
      ? []
      : [
          blurry.length === 0
            ? ({
                id: "resolucion",
                ok: true,
                title: "Las imágenes tienen resolución para imprimir",
              } as const)
            : ({
                id: "resolucion",
                ok: false,
                title:
                  blurry.length === 1
                    ? "Una imagen puede verse borrosa en papel"
                    : `${blurry.length} imágenes pueden verse borrosas en papel`,
                help: `Usa un archivo más grande o reduce su tamaño en la página. Lo recomendable son 300 ppp; el mínimo, ${MIN_PRINT_DPI}.`,
                links: blurry,
              } as const),
        ]),
    input.hasCover
      ? { id: "portada", ok: true, title: "El libro tiene portada" }
      : {
          id: "portada",
          ok: false,
          title: "Falta la portada",
          help: "El PDF digital y el EPUB saldrán sin ella.",
          links: [{ href: `${book}/edit`, label: "Añadir portada" }],
        },
    input.legalIssues.length === 0
      ? { id: "legal", ok: true, title: "La página legal no tiene avisos" }
      : {
          id: "legal",
          ok: false,
          title: "La página legal tiene datos por revisar",
          help: input.legalIssues.join(" "),
          links: [{ href: `${book}/edicion`, label: "Revisar página legal" }],
        },
    ...(input.openComments > 0
      ? [
          {
            id: "comentarios" as const,
            ok: false,
            title:
              input.openComments === 1
                ? "Queda un comentario sin resolver"
                : `Quedan ${input.openComments} comentarios sin resolver`,
            links: [{ href: `${book}/review`, label: "Ver comentarios" }],
          },
        ]
      : []),
  ];
}
