import type { TiptapNode } from "@escribiendo/book-schema";
export const partLabels = {
  title: "Portada interior",
  legal: "Página legal",
  half: "Portadilla editorial",
  dedication: "Dedicatoria",
  prologue: "Prólogo",
  epigraph: "Epígrafe",
  toc: "Índice",
  thanks: "Agradecimientos",
  notes: "Nota del autor",
  bio: "Sobre el autor",
  books: "Otros libros",
} as const;
export const preliminaryKeys = ["title", "legal", "half", "dedication", "prologue"] as const;
export type Part = keyof typeof partLabels;
export const partTypes = {
  title: "TITLE_PAGE",
  legal: "COPYRIGHT",
  half: "HALF_TITLE",
  dedication: "DEDICATION",
  prologue: "PROLOGUE",
  epigraph: "EPIGRAPH",
  toc: "TABLE_OF_CONTENTS",
  thanks: "ACKNOWLEDGMENTS",
  notes: "AUTHOR_NOTES",
  bio: "ABOUT_AUTHOR",
  books: "OTHER_BOOKS",
} as const;
export const partKeys = Object.keys(partLabels) as Part[];
export function isPart(value: unknown): value is Part {
  return typeof value === "string" && Object.hasOwn(partLabels, value);
}
export type WritablePart = Exclude<Part, "toc">;
export const creditFields = [
  "Título",
  "Autor",
  "Editorial",
  "Dirección",
  "Edición y fecha",
  "Depósito Legal N°",
  "Correo electrónico",
  "Lugar de impresión",
];
export const creditPrefixes = [
  "Título: ",
  "Autor: ",
  "",
  "",
  "",
  "Depósito Legal N° ",
  "Correo electrónico: ",
  "Impreso en ",
];

export function creditLines(notice: string, values: string[]) {
  const lines = notice.split(/\r?\n/u);
  values.forEach((v, i) => {
    if (!v.trim()) return;
    if (i === 2) lines.push("Editado por:");
    lines.push(creditPrefixes[i] + v.trim());
  });
  return lines;
}
/** Solo separar campos si se puede recomponer cada línea sin pérdidas. */
export function readCredits(lines: string[]) {
  const start = lines.findIndex((line) => line.startsWith("Título: "));
  if (start < 1) return null;
  const notice = lines.slice(0, start).join("\n");
  const values = creditFields.map(() => "");
  let cursor = start;
  function take(index: number) {
    const prefix = creditPrefixes[index]!;
    const line = lines[cursor];
    if (line?.startsWith(prefix)) {
      values[index] = line.slice(prefix.length);
      cursor++;
    }
  }
  take(0);
  take(1);
  if (lines[cursor] === "Editado por:") {
    cursor++;
    take(2);
  }
  const tail = lines.slice(cursor);
  const stop = tail.findIndex((l) => creditPrefixes.slice(5).some((p) => l.startsWith(p)));
  const free = tail.slice(0, stop < 0 ? tail.length : stop);
  if (free.length === 2) {
    take(3);
    take(4);
  } else if (free.length === 1)
    take(
      /edici[oó]n|^(?:(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)(?: de)?(?: |$))?(?:\d{4})?$/iu.test(
        free[0]!,
      )
        ? 4
        : 3,
    );
  take(5);
  take(6);
  take(7);
  return JSON.stringify(creditLines(notice, values)) === JSON.stringify(lines)
    ? { notice, values }
    : null;
}

/** Un solo estilo por párrafo se puede volver a aplicar al editar la línea. */
export function simpleParagraphs(nodes: TiptapNode[]) {
  return nodes.every(
    (n) =>
      n.type === "paragraph" &&
      (!n.attrs || Object.values(n.attrs).every((v) => v === null)) &&
      n.content?.every(
        (t) =>
          t.type === "text" &&
          (!t.marks?.length || t.marks.every((m) => m.type === "italic" || m.type === "bold")) &&
          ((!t.text?.trim() && !t.marks?.length) ||
            JSON.stringify(t.marks ?? []) === JSON.stringify(n.content?.[0]?.marks ?? [])),
      ) !== false,
  );
}

export function partParagraphs(lines: string[], nodes: TiptapNode[]) {
  if (!simpleParagraphs(nodes)) throw new Error("Se requiere el editor completo.");
  const original = nodes.map((n) => n.content?.map((t) => t.text).join("") ?? "");
  return lines.map((text, index) => {
    const known = original[index] === text ? index : original.indexOf(text);
    const source = known < 0 && lines.length === original.length ? index : known;
    const marks = nodes[source]?.content?.[0]?.marks;
    return {
      type: "paragraph",
      content: text ? [{ type: "text", text, ...(marks?.length ? { marks } : {}) }] : [],
    };
  });
}

export function preliminaryRank(type: string) {
  const rank = preliminaryKeys.findIndex((k) => partTypes[k] === type);
  return rank < 0 ? preliminaryKeys.length : rank;
}
