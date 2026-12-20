import type { TiptapMark, TiptapNode } from "@escribiendo/book-schema";
import {
  formatPageNumber,
  runsToText,
  type InlineMarks,
  type InlineRun,
  type PageNumberingStyle,
} from "@escribiendo/editorial-engine";

/**
 * Lectura del formato en línea de Tiptap.
 *
 * Vive aparte porque la usan dos caminos que no deben divergir: la vista
 * previa paginada y la exportación. Si cada uno interpretara las marcas a su
 * manera, el archivo exportado dejaría de contar lo mismo que la pantalla.
 */

/** Estado compartido para numerar las notas en orden de lectura. */
export interface FootnoteCounter {
  next: number;
}

/** Traduce las marcas de Tiptap a las del motor editorial. */
export function marksOf(marks: readonly TiptapMark[] | undefined): InlineMarks | undefined {
  if (!marks || marks.length === 0) {
    return undefined;
  }

  const result: InlineMarks = {};

  for (const mark of marks) {
    switch (mark.type) {
      case "bold":
      case "strong":
        result.bold = true;
        break;
      case "italic":
      case "em":
        result.italic = true;
        break;
      case "underline":
        result.underline = true;
        break;
      case "strike":
      case "strikethrough":
        result.strike = true;
        break;
      case "superscript":
        result.superscript = true;
        break;
      case "subscript":
        result.subscript = true;
        break;
      case "code":
        result.code = true;
        break;
      case "glossaryTerm": {
        const term = mark.attrs?.term;

        if (typeof term === "string" && term.length > 0) {
          result.glossary = term;
        }

        break;
      }
      case "link": {
        const href = mark.attrs?.href;

        if (typeof href === "string" && href.length > 0) {
          result.link = href;
        }

        break;
      }
      default:
        break;
    }
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * Tramos de un nodo en línea.
 *
 * Por defecto los saltos duros se convierten en un espacio, porque el cuerpo
 * se compone por párrafos. Las materias que conservan la disposición del autor
 * (dedicatoria) piden `hardBreak: "newline"`.
 */
export interface InlineOptions {
  hardBreak?: "space" | "newline";
  /** Folios y títulos para resolver las referencias cruzadas. */
  crossReferences?: {
    /** Estilo de los folios impresos, para que la referencia diga lo mismo. */
    numbering?: PageNumberingStyle;
    pageMap: ReadonlyMap<string, number>;
    titles: ReadonlyMap<string, string | null>;
  };
}

export function inlineRuns(
  node: TiptapNode,
  footnotes?: FootnoteCounter,
  options: InlineOptions = {},
): InlineRun[] {
  if (node.type === "crossReference") {
    const attrs = node.attrs ?? {};
    const targetId = typeof attrs.targetId === "string" ? attrs.targetId : "";
    const label = typeof attrs.label === "string" ? attrs.label : "";
    const title = options.crossReferences?.titles.get(targetId) ?? label;
    const format = attrs.format === "title" ? "title" : "page";
    const folio = options.crossReferences?.pageMap.get(targetId);
    // Sin mapa de páginas (EPUB, DOCX) la referencia cae al título: un número
    // inventado sería peor que el nombre de la sección.
    const text =
      format === "title" || !options.crossReferences
        ? title || "sección"
        : folio === undefined
          ? "00"
          : formatPageNumber(folio, options.crossReferences.numbering);

    return text.length > 0 ? [{ text }] : [];
  }

  if (node.type === "text") {
    const text = node.text ?? "";
    const marks = marksOf(node.marks);

    return text.length > 0 ? [{ text, ...(marks ? { marks } : {}) }] : [];
  }

  if (node.type === "hardBreak") {
    return [{ text: options.hardBreak === "newline" ? "\n" : " " }];
  }

  if (node.type === "footnote") {
    const note = typeof node.attrs?.note === "string" ? node.attrs.note.trim() : "";

    // Una nota vacía no se inventa: el esquema la rechaza al guardar, pero un
    // documento antiguo o corrupto no debe romper la composición.
    if (note.length === 0) {
      return [];
    }

    const number = footnotes ? footnotes.next++ : 1;
    const storedId =
      typeof node.attrs?.id === "string" && node.attrs.id.trim().length > 0
        ? node.attrs.id.trim()
        : null;
    // El identificador guardado puede repetirse al copiar y pegar una llamada.
    // Para la composición y la exportación se usa la aparición concreta; así
    // cada nota conserva su texto y el EPUB no genera identificadores duplicados.
    const id = storedId ? `${storedId}-${number}` : `fn-${number}`;

    return [
      {
        text: String(number),
        marks: { superscript: true },
        footnote: { id, number, note },
      },
    ];
  }

  return (node.content ?? []).flatMap((child) => inlineRuns(child, footnotes, options));
}

/** Texto de un nodo, incluidos sus descendientes. */
export function nodeText(node: TiptapNode): string {
  return runsToText(inlineRuns(node));
}

/** Recorta los espacios de los extremos de una lista de tramos. */
export function trimRuns(runs: readonly InlineRun[]): InlineRun[] {
  const result = runs.map((run) => ({ ...run }));

  while (result.length > 0) {
    const first = result[0];

    if (!first) {
      break;
    }

    const trimmed = first.text.replace(/^\s+/u, "");

    if (trimmed.length > 0) {
      first.text = trimmed;
      break;
    }

    result.shift();
  }

  while (result.length > 0) {
    const last = result[result.length - 1];

    if (!last) {
      break;
    }

    const trimmed = last.text.replace(/\s+$/u, "");

    if (trimmed.length > 0) {
      last.text = trimmed;
      break;
    }

    result.pop();
  }

  return closePunctuationGaps(result).filter((run) => run.text.length > 0);
}

/** Signos que nunca llevan espacio delante. */
const CLOSING_PUNCTUATION = /^[,;:?!)\]»”]/u;

/**
 * Quita el espacio que queda delante de una coma, un punto y coma, dos puntos,
 * un cierre de interrogación o exclamación, un paréntesis o unas comillas.
 *
 * Suele colarse al poner una palabra en cursiva con el espacio dentro
 * («*lamentablemente *,»): en pantalla apenas se nota, pero en el libro deja
 * la coma separada de su palabra. Se mira también entre tramos con distinto
 * formato, que es donde aparece.
 */
function closePunctuationGaps(runs: InlineRun[]): InlineRun[] {
  for (const [index, run] of runs.entries()) {
    run.text = run.text.replace(/[ \u00a0]+(?=[,;:?!)\]»”])/gu, "");
    const next = runs.slice(index + 1).find((candidate) => candidate.text.length > 0);
    if (next && !run.footnote && CLOSING_PUNCTUATION.test(next.text))
      run.text = run.text.replace(/[ \u00a0]+$/u, "");
  }

  return runs;
}

/** Tramos de una lista: cada elemento en su propia línea. */
export function listRuns(
  node: TiptapNode,
  footnotes?: FootnoteCounter,
  options: InlineOptions = {},
): InlineRun[] {
  const runs: InlineRun[] = [];
  let position = 1;

  for (const child of node.content ?? []) {
    if (child.type !== "listItem") {
      continue;
    }

    const itemRuns = trimRuns(inlineRuns(child, footnotes, options));

    if (itemRuns.length === 0) {
      continue;
    }

    if (runs.length > 0) {
      runs.push({ text: "\n" });
    }

    if (node.type === "orderedList") {
      runs.push({ text: `${position}. ` });
      position += 1;
    } else {
      runs.push({ text: "· " });
    }

    runs.push(...itemRuns);
  }

  return runs;
}
