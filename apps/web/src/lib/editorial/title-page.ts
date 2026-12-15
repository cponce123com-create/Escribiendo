import type { TiptapNode } from "@escribiendo/book-schema";
import { partParagraphs, simpleParagraphs } from "./simple-parts";

export const LETTERING_ALT = "Rótulo de portadilla";
export const LOGO_ALT = "Logotipo editorial";
export const MAX_LOGO_BYTES = 4 * 1024 * 1024;
export const logoFormats = ["image/jpeg", "image/png", "image/webp"];

function textOf(node: TiptapNode): string {
  return node.text ?? node.content?.map(textOf).join("") ?? "";
}

export function titlePageModel(nodes: TiptapNode[], title = "", author = "") {
  // Nunca deducir que una ilustración pequeña es el sello del editor.
  const logo = nodes.find(
    (n) => n.type === "image" && (n.attrs?.alt === LOGO_ALT || n.attrs?.alt === LETTERING_ALT),
  );
  const body = nodes.filter((n) => n !== logo);
  const simple = body.length <= 3 && simpleParagraphs(body);
  const fields = simple
    ? ["Título", "Autor o seudónimo", "Sello editorial"].map((label, i) => ({
        label,
        value: body[i] ? textOf(body[i]!) : "",
      }))
    : body.flatMap((node, i) =>
        simpleParagraphs([node])
          ? [
              {
                label:
                  textOf(node) === author
                    ? "Autor o seudónimo"
                    : textOf(node) === title
                      ? "Título"
                      : /^editorial\s/iu.test(textOf(node))
                        ? "Sello editorial"
                        : "Crédito adicional " + (i + 1),
                value: textOf(node),
              },
            ]
          : [],
      );
  if (simple && !fields.some((f) => f.value.trim())) {
    fields[0]!.value = title;
    fields[1]!.value = author;
  }
  return { logo, body, simple, fields };
}

/** Edita únicamente párrafos simples. El arte y los nodos enriquecidos proceden del servidor. */
export function titlePageContent(
  nodes: TiptapNode[],
  lines: string[],
  nextLogo: TiptapNode | null | undefined,
  width?: number,
) {
  const { logo, body, simple, fields } = titlePageModel(nodes);
  if (lines.length !== fields.length || (simple && !lines[0]?.trim()))
    throw new Error("Portada incompleta");
  let index = 0;
  const result: TiptapNode[] = simple
    ? lines.map((value, i) => {
        const original = body[i];
        if (original && textOf(original) === value) return original;
        return partParagraphs([value], original ? [original] : [])[0]!;
      })
    : body.map((node) => {
        if (!simpleParagraphs([node])) return node;
        const value = lines[index++]!;
        return textOf(node) === value ? node : partParagraphs([value], [node])[0]!;
      });
  if (simple) while (result.length > 1 && !textOf(result.at(-1)!)) result.pop();
  const image = nextLogo === undefined ? logo : nextLogo;
  if (image) {
    const at =
      logo && logo !== nodes.at(-1) ? Math.min(nodes.indexOf(logo), result.length) : result.length;
    result.splice(
      at,
      0,
      width === undefined ? image : { ...image, attrs: { ...image.attrs, widthPercent: width } },
    );
  }
  return result;
}

// Una importación antigua puede intercalar autor y párrafos vacíos antes del pie.
// La proyección conserva los nodos originales para edición y revisiones.
export function halfTitleSlots(nodes: TiptapNode[]) {
  const images = nodes.filter((n) => n.type === "image");
  const lines = nodes.filter((n) => n.type !== "image");
  if (images.length > 1 || !simpleParagraphs(lines)) return null;
  const art = images[0];
  const filled = lines.map((n, i) => (textOf(n).trim() ? i : -1)).filter((i) => i >= 0);
  const title = art ? -1 : (filled[0] ?? 0);
  const last = filled.at(-1);
  const imprint =
    last !== undefined &&
    last !== title &&
    (last >= 2 ||
      filled.length > (art ? 1 : 2) ||
      /^(editorial|ediciones|sello)\b|\b\d{4}\b|·/iu.test(textOf(lines[last]!)))
      ? last
      : !art && lines.length <= 3
        ? 2
        : -1;
  return { title, imprint, art, lines };
}

export function halfTitleNodes(nodes: TiptapNode[], replacement?: string): TiptapNode[] {
  const lettering = nodes.find((n) => n.type === "image" && n.attrs?.alt === LETTERING_ALT);
  const slots = halfTitleSlots(nodes.filter((n) => n !== lettering));
  if (!slots) return nodes;
  const { art, lines, title, imprint } = slots;
  const heading =
    lettering ??
    (art && replacement ? partParagraphs([replacement], [])[0] : (art ?? lines[title]));
  const footer = lines[imprint];
  return [...(heading ? [heading] : []), ...(footer ? [footer] : [])];
}

export function editorialSections<T extends { type: string }>(rows: readonly T[]): T[] {
  if (
    rows[0]?.type !== "TITLE_PAGE" ||
    rows[1]?.type !== "COPYRIGHT" ||
    rows[2]?.type !== "TITLE_PAGE" ||
    rows.filter((r) => r.type === "TITLE_PAGE").length !== 2
  )
    return [...rows];
  return rows.map((row, i) => (i === 2 ? { ...row, type: "HALF_TITLE" } : row));
}

export function letteringInset(width: number, height: number) {
  return Math.max(0, 100 - (150 * height) / Math.max(1, width));
}
