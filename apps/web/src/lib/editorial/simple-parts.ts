export const partLabels = {
  legal: "Página legal",
  dedication: "Dedicatoria",
  epigraph: "Epígrafe",
  toc: "Índice",
  thanks: "Agradecimientos",
  notes: "Nota del autor",
  bio: "Sobre el autor",
  books: "Otros libros",
} as const;
export type Part = keyof typeof partLabels;
export const partTypes = {
  legal: "COPYRIGHT",
  dedication: "DEDICATION",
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
  } else if (free.length === 1) take(/edici[oó]n/iu.test(free[0]!) ? 4 : 3);
  take(5);
  take(6);
  take(7);
  return JSON.stringify(creditLines(notice, values)) === JSON.stringify(lines)
    ? { notice, values }
    : null;
}
