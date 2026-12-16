import type { TiptapDocument, TiptapNode } from "@escribiendo/book-schema";

/**
 * Búsqueda y reemplazo sobre el contenido de las secciones.
 *
 * Solo se toca el texto: la estructura, las marcas y los atributos (notas al
 * pie, imágenes, notas al margen) quedan intactos. Una negrita o una cursiva
 * parten una frase en varios nodos; aquí se busca en la frase entera, tal como
 * se lee. La búsqueda es siempre literal: nunca se ejecutan expresiones
 * aportadas por el usuario.
 */

export const MAX_QUERY_LENGTH = 200;
export const MAX_EXCERPTS_PER_SECTION = 3;

const BACKSLASH = String.fromCharCode(92);
const WORD_CHAR = `${BACKSLASH}p{L}${BACKSLASH}p{N}`;
const WHITESPACE_RUN = new RegExp(`${BACKSLASH}s+`, "gu");

const REGEX_SPECIALS = new Set([
  ".",
  "*",
  "+",
  "?",
  "^",
  "$",
  "{",
  "}",
  "(",
  ")",
  "|",
  "[",
  "]",
  BACKSLASH,
]);

export interface SearchReplaceOptions {
  query: string;
  regex?: boolean;
  caseSensitive?: boolean;
  wholeWord?: boolean;
}

export interface MatchExcerpt {
  before: string;
  match: string;
  after: string;
}

export interface DocumentSearchResult {
  count: number;
  excerpts: MatchExcerpt[];
}

export interface DocumentReplaceResult {
  document: TiptapDocument;
  replacements: number;
}

export type PatternResult = { ok: true; pattern: RegExp } | { ok: false; error: string };

function escapeRegExp(value: string): string {
  return [...value]
    .map((char) => (REGEX_SPECIALS.has(char) ? `${BACKSLASH}${char}` : char))
    .join("");
}

/** Compila la búsqueda; devuelve un error legible si no es válida. */
export function buildSearchPattern(options: SearchReplaceOptions): PatternResult {
  const query = options.query;

  if (query.trim().length === 0) {
    return { ok: false, error: "Escribe el texto que quieres buscar." };
  }

  if (query.length > MAX_QUERY_LENGTH) {
    return { ok: false, error: `La búsqueda no puede superar los ${MAX_QUERY_LENGTH} caracteres.` };
  }

  if (options.regex) {
    return {
      ok: false,
      error: "Las expresiones regulares no están disponibles. Usa una búsqueda literal.",
    };
  }

  let source = escapeRegExp(query);

  if (options.wholeWord) {
    source = `(?<![${WORD_CHAR}])${source}(?![${WORD_CHAR}])`;
  }

  try {
    return {
      ok: true,
      pattern: new RegExp(source, options.caseSensitive ? "gu" : "giu"),
    };
  } catch {
    return { ok: false, error: "La expresión regular no es válida." };
  }
}

function clone(pattern: RegExp): RegExp {
  return new RegExp(
    pattern.source,
    pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`,
  );
}

function excerptAround(text: string, start: number, end: number): MatchExcerpt {
  const before = text.slice(Math.max(0, start - 70), start);
  const after = text.slice(end, Math.min(text.length, end + 70));

  return {
    before: before.replace(WHITESPACE_RUN, " ").trimStart(),
    match: text.slice(start, end),
    after: after.replace(WHITESPACE_RUN, " ").trimEnd(),
  };
}

function isText(node: TiptapNode | undefined): node is TiptapNode & { text: string } {
  return node !== undefined && typeof node.text === "string";
}

/** Final (excluido) del tramo de nodos de texto seguidos que empieza en `start`. */
function runEnd(content: readonly TiptapNode[], start: number): number {
  let end = start;
  while (isText(content[end])) end += 1;
  return end;
}

/** Cuenta coincidencias y recoge extractos sin modificar el documento. */
export function searchDocument(
  document: TiptapDocument,
  pattern: RegExp,
  options: { maxExcerpts?: number } = {},
): DocumentSearchResult {
  const maxExcerpts = options.maxExcerpts ?? MAX_EXCERPTS_PER_SECTION;
  const excerpts: MatchExcerpt[] = [];
  let count = 0;

  const visit = (content: readonly TiptapNode[]): void => {
    for (let index = 0; index < content.length; index += 1) {
      const end = runEnd(content, index);

      if (end === index) {
        visit(content[index]?.content ?? []);
        continue;
      }

      const text = content
        .slice(index, end)
        .map((node) => node.text)
        .join("");

      for (const match of text.matchAll(clone(pattern))) {
        count += 1;

        if (excerpts.length < maxExcerpts) {
          excerpts.push(excerptAround(text, match.index, match.index + match[0].length));
        }
      }

      index = end - 1;
    }
  };

  visit(document.content);

  return { count, excerpts };
}

/**
 * Reemplaza en un tramo de texto.
 *
 * Lo nuevo toma el formato de la primera letra sustituida. Un nodo que se
 * queda sin texto desaparece: el editor no admite nodos vacíos.
 */
function replaceRun(
  run: readonly TiptapNode[],
  pattern: RegExp,
  replacement: string,
): { nodes: TiptapNode[]; count: number } {
  const matches = [
    ...run
      .map((node) => node.text ?? "")
      .join("")
      .matchAll(clone(pattern)),
  ].map((match) => ({ from: match.index, to: match.index + match[0].length }));

  if (matches.length === 0) return { nodes: [...run], count: 0 };

  const nodes: TiptapNode[] = [];
  let offset = 0;
  let first = 0;

  for (const node of run) {
    const source = node.text ?? "";
    const end = offset + source.length;
    let text = "";
    let cursor = offset;

    // Las coincidencias van en orden: las que ya quedaron atrás no se repasan.
    while (first < matches.length && matches[first]!.to <= offset) first += 1;

    for (let index = first; index < matches.length; index += 1) {
      const match = matches[index]!;
      if (match.from >= end) break;

      if (match.from >= offset) {
        text += source.slice(cursor - offset, match.from - offset) + replacement;
      }

      cursor = Math.min(end, match.to);
    }

    text += source.slice(cursor - offset);
    if (text.length > 0) nodes.push(text === source ? node : { ...node, text });
    offset = end;
  }

  return { nodes, count: matches.length };
}

/**
 * Reemplaza en el texto y devuelve un documento nuevo.
 *
 * El reemplazo se inserta siempre tal cual, sin interpretar referencias `$1`.
 */
export function replaceDocument(
  document: TiptapDocument,
  pattern: RegExp,
  replacement: string,
): DocumentReplaceResult {
  let replacements = 0;

  const transform = (node: TiptapNode): TiptapNode => {
    if (!node.content) return node;

    const before = replacements;
    let changed = false;
    const content: TiptapNode[] = [];

    for (let index = 0; index < node.content.length; index += 1) {
      const end = runEnd(node.content, index);

      if (end === index) {
        const child = node.content[index]!;
        const next = transform(child);
        if (next !== child) changed = true;
        content.push(next);
        continue;
      }

      const replaced = replaceRun(node.content.slice(index, end), pattern, replacement);
      replacements += replaced.count;
      content.push(...replaced.nodes);
      index = end - 1;
    }

    return changed || replacements !== before ? { ...node, content } : node;
  };

  return { document: transform(document) as TiptapDocument, replacements };
}
