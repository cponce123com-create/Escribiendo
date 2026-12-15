import type { PdfDialogue } from "./import-types";
import type { TiptapNode } from "@escribiendo/book-schema";
import type { readInteriorGraphics } from "./pdf-cover";
import { isImportHeading, type ImportTextBlock } from "./import-detection";
export interface PdfImportItem {
  fontName?: string;
  italic?: boolean;
  bold?: boolean;
  str?: string;
  hasEOL?: boolean;
  transform?: number[];
  width?: number;
  height?: number;
}
export interface PdfImportPage {
  width?: number;
  height: number;
  items: PdfImportItem[];
  graphics?: Awaited<ReturnType<typeof readInteriorGraphics>>;
}
interface Line {
  text: string;
  x: number;
  y: number;
  height: number;
  page: number;
  pageHeight: number;
  right: number;
  wraps?: boolean;
  spans?: Array<{ from: number; to: number; italic: boolean; bold: boolean }>;
  column?: number;
}
function pageLines(page: PdfImportPage, index: number): Line[] {
  const lines: Line[] = [];
  let current: Line | undefined;
  let right = 0;
  for (const item of page.items) {
    if (!item.str) continue;
    if (!item.str.trim()) {
      if (current) current.text += " ";
      continue;
    }
    const x = item.transform?.[4] ?? right,
      y = item.transform?.[5] ?? current?.y ?? 0;
    const height = Math.abs(item.height ?? item.transform?.[3] ?? 11) || 11;
    if (
      !current ||
      (page.width &&
        x - right > page.width * 0.09 &&
        right < page.width * 0.5 &&
        x > page.width * 0.5) ||
      Math.abs(y - current.y) > Math.max(2, height * 0.35)
    ) {
      current = { right: 0, text: item.str, x, y, height, page: index, pageHeight: page.height };
      lines.push(current);
    } else {
      const gap = x - right;
      const separator =
        gap > Math.max(1, height * 0.12) && !current.text.endsWith(" ") && !item.str.startsWith(" ")
          ? " "
          : "";
      current.text += separator + item.str;
      current.height = Math.max(current.height, height);
    }
    if (item.italic || item.bold)
      (current.spans ??= []).push({
        from: current.text.length - item.str.length,
        to: current.text.length,
        italic: !!item.italic,
        bold: !!item.bold,
      });
    right = x + (item.width ?? item.str.length * height * 0.45);
    current.right = right;
    if (item.hasEOL) {
      current.wraps = true;
      current = undefined;
    }
  }
  // El orden de los objetos PDF no garantiza el orden visual.
  lines.sort((a, b) => b.y - a.y || a.x - b.x);
  const width = page.width;
  if (width && !page.graphics?.length) {
    // Exigir dos columnas sostenidas y superpuestas en altura. No tratar
    // un índice con números a la derecha ni un verso centrado como columnas.
    const body = lines.filter((l) => l.y > page.height * 0.08 && l.y < page.height * 0.91);
    const left = body.filter((l) => l.right < width * 0.49 && l.x < width * 0.27);
    const right = body.filter(
      (l) => l.x > width * 0.51 && l.right > width * 0.7 && l.text.trim().length > 8,
    );
    if (left.length >= 5 && right.length >= 5) {
      const top = Math.min(left[0]!.y, right[0]!.y),
        bottom = Math.max(left.at(-1)!.y, right.at(-1)!.y);
      const mid = body.filter((l) => l.y <= top + 8 && l.y >= bottom - 8);
      if (top - bottom > 40 && mid.every((l) => l.right < width * 0.5 || l.x > width * 0.5)) {
        for (const l of mid) l.column = l.x > width * 0.5 ? 2 : 1;
        const start = lines.indexOf(mid[0]!);
        mid.sort((a, b) => a.column! - b.column!);
        for (const [offset, line] of mid.entries()) lines[start + offset] = line;
      }
    }
  }
  return lines;
}
export function pdfImportBlocks(
  pages: readonly PdfImportPage[],
  separateDialogues: ReadonlySet<string> = new Set(),
): {
  dialogues: PdfDialogue[];
  blocks: ImportTextBlock[];
  removed: number;
  joined: number;
  columns: number;
} {
  const dialogues: PdfDialogue[] = [];
  const all = pages.map(pageLines);
  const repeated = new Map<string, Set<number>>();
  const margin = (line: Line) => line.y > line.pageHeight * 0.91 || line.y < line.pageHeight * 0.08;
  for (const lines of all)
    for (const line of lines)
      if (margin(line) && line.text.trim().length < 120) {
        const key = line.text.trim().replace(/\d+/gu, "#");
        const seen = repeated.get(key) ?? new Set();
        seen.add(line.page);
        repeated.set(key, seen);
      }
  const threshold = 3;
  const titles = new Set<string>();
  const norm = (s: string) => s.replace(/\s+/gu, " ").trim().toLowerCase();
  for (const lines of all) {
    const body = lines.filter((l) => !margin(l) && l.text.trim());
    const first = body[0],
      second = body[1];
    if (
      first &&
      second &&
      isImportHeading(first.text) &&
      !isImportHeading(second.text) &&
      first.height > 14 &&
      Math.abs(first.height - second.height) < 0.5 &&
      first.y - second.y < first.height * 1.65 &&
      first.y - second.y > first.height * 0.7
    ) {
      first.text += " " + second.text;
      lines.splice(lines.indexOf(second), 1);
    }
    if (first && isImportHeading(first.text)) titles.add(norm(first.text));
  }
  const headerKey = (s: string) => norm(s);
  const headerCount = new Map<string, Set<number>>();
  for (const lines of all)
    for (const l of lines)
      if (margin(l) && l.text.length < 180) {
        const k = headerKey(l.text),
          pages = headerCount.get(k) ?? new Set<number>();
        pages.add(l.page);
        headerCount.set(k, pages);
      }

  let removed = 0,
    joined = 0;
  const blocks: ImportTextBlock[] = [];
  const seenChapterHeaders = new Set<string>();
  let text = "",
    previous: Line | undefined;
  let leading: number | undefined;
  let spans: NonNullable<Line["spans"]> = [];
  function richContent() {
    const out: TiptapNode[] = [];
    // Algunos PDF entregan una operación por palabra y los espacios sin
    // fuente. Unir tramos homogéneos sin absorber letras del estilo vecino.
    const runs: typeof spans = [];
    for (const span of spans) {
      const previous = runs.at(-1);
      if (
        previous &&
        previous.bold === span.bold &&
        previous.italic === span.italic &&
        !text.slice(previous.to, span.from).trim()
      )
        previous.to = span.to;
      else runs.push({ ...span });
    }
    let at = 0;
    for (const span of runs) {
      const end = Math.min(span.to, text.length);
      if (end <= span.from) continue;
      if (at < span.from) out.push({ type: "text", text: text.slice(at, span.from) });
      out.push({
        type: "text",
        text: text.slice(span.from, end),
        marks: [
          ...(span.italic ? [{ type: "italic" as const }] : []),
          ...(span.bold ? [{ type: "bold" as const }] : []),
        ],
      });
      at = end;
    }
    if (at < text.length) out.push({ type: "text", text: text.slice(at) });
    return out;
  }

  const flush = () => {
    if (text.trim())
      blocks.push({
        text: text.trim(),
        ...(leading || spans.length
          ? {
              node: {
                type: "paragraph",
                ...(leading ? { attrs: { pdfLineHeight: leading } } : {}),
                content: richContent(),
              },
            }
          : {}),
      });
    spans = [];
    leading = undefined;
    text = "";
  };
  const legalPage = all.findIndex(
    (lines, i) =>
      i < 6 &&
      (lines.some((l) => margin(l) && /^créditos$/iu.test(l.text.trim())) ||
        lines.some((l) => !margin(l) && /^(?:©|derechos reservados)/iu.test(l.text.trim()))),
  );
  for (const [index, lines] of all.entries()) {
    const body = lines.filter((l) => !margin(l) && l.text.trim());
    const left = body.reduce((m, l) => Math.min(m, l.x), Infinity);
    const right = body.reduce((m, l) => Math.max(m, l.right), 0);
    const first = body[0]?.text.trim();
    const toc =
      first &&
      /^(?:índice|contenido|tabla de contenidos)$/iu.test(first) &&
      body.slice(1).filter((l) => /\d+\s*$/u.test(l.text)).length >= 3;
    if (toc && !pages[index]?.graphics?.length) {
      flush();
      previous = undefined;
      blocks.push({ sourcePage: index + 1, sectionType: "TABLE_OF_CONTENTS", text: first });
      for (const l of body.slice(1)) blocks.push({ literal: true, text: l.text });
      continue;
    }
    const titlePage =
      legalPage > 0 &&
      (index === legalPage - 1 ||
        (index === legalPage + 1 &&
          first === all[legalPage - 1]?.find((l) => !margin(l))?.text.trim())) &&
      first &&
      !isImportHeading(first) &&
      body.length > 0 &&
      body.length <= 5;
    if (index === legalPage || titlePage) {
      flush();
      previous = undefined;
      blocks.push(
        index === legalPage
          ? { sourcePage: index + 1, sectionType: "COPYRIGHT", text: "Página legal" }
          : { sourcePage: index + 1, sectionType: "TITLE_PAGE", text: "Portada interior" },
      );
    }
    const heights = lines.map((line) => line.height).sort((a, b) => a - b);
    const median = heights[Math.floor(heights.length / 2)] ?? 11;
    // Solo conservar un interlineado claramente mayor cuando hay suficientes
    // renglones consecutivos del mismo cuerpo. Ignorar huecos entre párrafos.
    const steps = body
      .flatMap((l, i) => {
        const prev = body[i - 1];
        if (!prev || l.height !== median || prev.height !== median) return [];
        const ratio = (prev.y - l.y) / median;
        return ratio >= 1 && ratio <= 1.5 ? [ratio] : [];
      })
      .sort((a, b) => a - b);
    const spacing = steps.length >= 3 ? (steps[Math.floor(steps.length / 2)] ?? 0) : 0;
    const pending = [...(pages[index]?.graphics ?? [])];
    function placeImages(y: number) {
      while (pending.length && pending[0]!.y >= y) {
        const graphic = pending.shift()!;
        flush();
        previous = undefined;
        blocks.push({
          text: "",
          node: {
            type: "image",
            attrs: {
              src: graphic.src,
              // El ancho extraído se calcula sobre la hoja (×1,32). En la
              // portadilla moderna la caja ocupa el 70 % de la hoja (1,32 × 0,70).
              widthPercent: titlePage
                ? Math.min(100, Math.round(graphic.widthPercent / 0.924))
                : graphic.widthPercent,
              widthPx: graphic.widthPx,
              heightPx: graphic.heightPx,
              alignment: "center",
              alt: titlePage && graphic.widthPercent < 50 ? "Logotipo editorial" : "Ilustración",
            },
          },
        });
      }
    }
    for (const [row, line] of lines.entries()) {
      placeImages(line.y);
      const value = line.text.trim().replace(/(\d)-\s+(?=\d)/gu, "$1-");
      if (!value) continue;
      const key = value.replace(/\d+/gu, "#");
      const repeatedMargin = margin(line) && (repeated.get(key)?.size ?? 0) >= threshold;
      const pureFolio =
        margin(line) && pages.length >= 2 && /^(?:[0-9]+|[ivxlcdm]+)$/iu.test(value);
      if (
        margin(line) &&
        (titles.has(norm(value)) || (index === legalPage && /^créditos$/iu.test(value)))
      ) {
        removed++;
        continue;
      }
      if (
        (repeatedMargin && (headerCount.get(headerKey(value))?.size ?? 0) >= threshold) ||
        pureFolio
      ) {
        const firstChapterHeader = isImportHeading(value) && !seenChapterHeaders.has(value);
        if (firstChapterHeader) seenChapterHeaders.add(value);
        else {
          removed++;
          continue;
        }
      }
      if (previous?.column && previous.column !== line.column) {
        flush();
        previous = undefined;
      }
      if (
        index !== legalPage &&
        (isImportHeading(value) || (value.length < 120 && line.height > median * 1.3))
      ) {
        flush();
        blocks.push({
          sourcePage: index + 1,
          text: value,
          ...(line.height > median * 1.3 ? { headingLevel: 1 } : {}),
        });
        previous = undefined;
        continue;
      }
      const samePage = previous?.page === line.page;
      const gap = samePage ? Math.abs(previous!.y - line.y) : 0;
      // La sangría se mide contra la caja de cada hoja. En un pliego los
      // márgenes cambian de lado y dos párrafos pueden empezar en la misma x.
      const indented =
        !line.column && line.x - left > Math.max(8, median * 0.8) && line.x - left < median * 3;
      const wrapped = previous && (samePage ? previous.right >= right - median * 2 : true);
      const split =
        (wrapped || previous?.wraps) &&
        /\p{L}[-\u00ad]$/u.test(text) &&
        /^\p{Ll}/u.test(value) &&
        !indented;
      // Una acotación puede caer justo al inicio del renglón siguiente.
      let attribution = false;
      if (
        previous &&
        samePage &&
        index !== legalPage &&
        !titlePage &&
        !line.column &&
        !indented &&
        Math.abs(line.x - left) <= median * 0.35 &&
        previous.right >= right - median * 1.25 &&
        Math.abs(previous.height - line.height) <= median * 0.15 &&
        gap >= median * 0.8 &&
        gap <= median * 1.6 &&
        /^—\S/u.test(text) &&
        /^—(?:(?:me|te|se|nos|le|les|lo|la)\s+)?(?:(?:había|habían|ha|han)\s+)?(?:dijo|dicho|preguntó|respondió|añadió|explicó|admitió|comentó|ofreció|susurró|murmuró|replicó|contestó|exclamó)(?=[\s—.,;:!?…]|$)/u.test(
          value,
        ) &&
        dialogues.length < 500
      ) {
        const id = index + 1 + ":" + row;
        dialogues.push({ id, page: index + 1, before: text.slice(-80), after: value.slice(0, 90) });
        attribution = !separateDialogues.has(id);
      }
      const paragraphBreak =
        previous &&
        !split &&
        (indented ||
          (samePage &&
            (gap > median * 1.65 ||
              (previous.right < right - median * 2 && /[.!?…»”]$/u.test(text)))) ||
          (!attribution && /^—/u.test(value)) ||
          titlePage ||
          (index === legalPage && !wrapped) ||
          (samePage &&
            previous.right < right - median * 3 &&
            /^[A-ZÁÉÍÓÚ¿¡]/u.test(value) &&
            /[.:!?…»”]$/u.test(text)));
      if (paragraphBreak) flush();
      const pos = split || text.endsWith("\u00ad") ? text.length - 1 : text.length + (text ? 1 : 0);
      const trim = line.text.length - line.text.trimStart().length;
      if (pos < text.length && spans.length) spans.at(-1)!.to = Math.min(pos, spans.at(-1)!.to);
      if (value === line.text.trim())
        for (const span of line.spans ?? []) {
          const from = pos + Math.max(0, span.from - trim),
            to = pos + Math.min(value.length, span.to - trim);
          if (to > from) spans.push({ ...span, from, to });
        }
      if (split) {
        text = text.slice(0, -1) + value;
        joined++;
        previous = line;
        continue;
      }
      if (!text && !titlePage && index !== legalPage && line.height === median && spacing >= 1.2)
        leading = Math.round(spacing * 100) / 100;
      // Las continuaciones de renglón y de página se reúnen sin inventar palabras.
      text = text.endsWith("\u00ad")
        ? text.slice(0, -1) + value
        : text
          ? `${text} ${value}`
          : value;
      previous = line;
    }
    placeImages(-Infinity);
  }
  flush();
  return {
    blocks,
    removed,
    joined,
    dialogues,
    columns: all.filter((lines) => lines.some((l) => l.column)).length,
  };
}

/** El pie de una sección puede quedar unido sin espacio al título siguiente.
 * Señalarlo para revisión, sin tomar decisiones sobre el manuscrito. */
export function joinedTitles(sections: readonly { title: string }[]) {
  return sections
    .filter(({ title }, i) => {
      const previous = sections[i - 1]?.title.trim().toLowerCase().split(/\s+/u);
      if (!previous || previous.length < 3) return false;
      const suffix = previous.slice(-3).join(" ");
      const current = title.trim().toLowerCase();
      return (
        suffix.length >= 10 &&
        current.endsWith(suffix) &&
        /\p{L}/u.test(current.at(-suffix.length - 1) ?? "")
      );
    })
    .map((s) => s.title);
}
