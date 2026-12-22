import { imageSourceProblem, safeImageSource, type ImageSourceProblem } from "@/lib/layout/image";

/** Imagen del manuscrito que no llegará a la vista previa ni al archivo. */
export interface ImageProblem {
  sectionId: string;
  sectionTitle: string;
  /** Texto alternativo o pie, para reconocerla. */
  label: string;
  reason: ImageSourceProblem | "descarga" | "formato";
}

export const IMAGE_PROBLEM_LABELS: Record<ImageProblem["reason"], string> = {
  vacia: "no tiene archivo",
  incrustada: "se pegó dentro del texto y no está en la biblioteca",
  externa: "está enlazada desde otra web",
  descarga: "no se pudo descargar de Cloudinary",
  formato: "el archivo está dañado o no se reconoce",
};

interface ImageNode {
  type?: unknown;
  attrs?: Record<string, unknown> | null;
  content?: unknown;
}

/** Recorre las imágenes de un documento, también las que están dentro de citas. */
export function eachImage(
  document: unknown,
  visit: (attrs: Record<string, unknown>) => void,
): void {
  const stack: unknown[] = [document];

  while (stack.length > 0) {
    const node = stack.pop() as ImageNode | null | undefined;
    if (!node || typeof node !== "object") continue;
    if (node.type === "image") visit(node.attrs ?? {});
    if (Array.isArray(node.content))
      for (let index = node.content.length - 1; index >= 0; index -= 1)
        stack.push(node.content[index]);
  }
}

/** Imágenes que no se pueden componer. `failures` añade las que fallan al descargarse. */
export function imageProblems(
  sections: readonly { id: string; title: string; content: unknown }[],
  failures?: ReadonlyMap<string, "origen" | "descarga" | "formato">,
): ImageProblem[] {
  const problems: ImageProblem[] = [];

  for (const section of sections) {
    eachImage(section.content, (attrs) => {
      const failure = failures?.get(safeImageSource(attrs.src) ?? "");
      const reason =
        imageSourceProblem(attrs.src) ?? (failure === "origen" ? "externa" : failure) ?? null;

      if (!reason) return;

      const label = [attrs.alt, attrs.caption].find(
        (value): value is string => typeof value === "string" && value.trim().length > 0,
      );

      problems.push({
        sectionId: section.id,
        sectionTitle: section.title,
        label: label?.trim().slice(0, 120) ?? "Imagen sin descripción",
        reason,
      });
    });
  }

  return problems;
}
