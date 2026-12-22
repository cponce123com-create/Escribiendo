import { imageSourceProblem } from "@/lib/layout/image";

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

/** Convierte una imagen `data:` en un archivo que se pueda subir, o `null` si no se admite. */
export function dataUrlToFile(source: string, name = "imagen-pegada"): File | null {
  const match = /^data:(image\/[a-z+.-]+);base64,([A-Za-z0-9+/=\s]+)$/iu.exec(source.trim());
  const type = match?.[1]?.toLowerCase().replace("image/jpg", "image/jpeg") ?? "";
  const extension = EXTENSIONS[type];

  if (!match?.[2] || !extension) return null;

  try {
    const binary = atob(match[2].replace(/\s+/gu, ""));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return new File([bytes], `${name}.${extension}`, { type });
  } catch {
    return null;
  }
}

/**
 * Saca del HTML pegado las imágenes que el libro no podría componer.
 *
 * Una imagen incrustada en base64 hace que el capítulo supere el tamaño máximo
 * y deje de guardarse; una enlazada desde otra web no llega al PDF. Las primeras
 * se devuelven como archivos para subirlas a la biblioteca; las segundas se
 * cuentan para poder avisar.
 */
export function takeForeignImages(root: ParentNode): { files: File[]; rejected: number } {
  const files: File[] = [];
  let rejected = 0;

  for (const image of root.querySelectorAll("img")) {
    const source = image.getAttribute("src");
    const problem = imageSourceProblem(source);
    if (!problem) continue;

    const file =
      problem === "incrustada" && source
        ? dataUrlToFile(source, image.getAttribute("alt")?.trim().slice(0, 80) || undefined)
        : null;

    if (file) files.push(file);
    else if (problem !== "vacia") rejected += 1;

    (image.closest("figure[data-editorial-image]") ?? image).remove();
  }

  return { files, rejected };
}
