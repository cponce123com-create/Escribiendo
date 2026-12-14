import type { readInteriorGraphics } from "./pdf-cover";
import { isImportHeading, type ImportTextBlock } from "./import-detection";
export interface PdfImportItem {
  str?: string;
  hasEOL?: boolean;
  transform?: number[];
  width?: number;
  height?: number;
}
export interface PdfImportPage {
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
    if (!current || Math.abs(y - current.y) > Math.max(2, height * 0.35)) {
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
    right = x + (item.width ?? item.str.length * height * 0.45);
    current.right = right;
    if (item.hasEOL) {
      current.wraps = true;
      current = undefined;
    }
  }
  // El orden de los objetos PDF no garantiza el orden visual.
  return lines.sort((a, b) => b.y - a.y || a.x - b.x);
}
export function pdfImportBlocks(pages: readonly PdfImportPage[]): {
  blocks: ImportTextBlock[];
  removed: number;
  joined: number;
} {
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
  const threshold = Math.max(3, Math.ceil(pages.length * 0.6));
  let removed = 0,
    joined = 0;
  const blocks: ImportTextBlock[] = [];
  const seenChapterHeaders = new Set<string>();
  let text = "",
    previous: Line | undefined;
  let leading: number | undefined;
  const flush = () => {
    if (text.trim())
      blocks.push({
        text: text.trim(),
        ...(leading
          ? {
              node: {
                type: "paragraph",
                attrs: { pdfLineHeight: leading },
                content: [{ type: "text", text: text.trim() }],
              },
            }
          : {}),
      });
    leading = undefined;
    text = "";
  };
  const legalPage = all.findIndex(
    (lines, i) =>
      i < 6 && lines.some((l) => !margin(l) && /^(?:©|derechos reservados)/iu.test(l.text.trim())),
  );
  for (const [index, lines] of all.entries()) {
    const body = lines.filter((l) => !margin(l) && l.text.trim());
    const left = body.reduce((m, l) => Math.min(m, l.x), Infinity);
    const right = body.reduce((m, l) => Math.max(m, l.right), 0);
    const first = body[0]?.text.trim();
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
          ? { sectionType: "COPYRIGHT", text: "Página legal" }
          : { sectionType: "TITLE_PAGE", text: "Portada interior" },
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
              widthPercent: graphic.widthPercent,
              widthPx: graphic.widthPx,
              heightPx: graphic.heightPx,
              alignment: "center",
              alt: titlePage && graphic.widthPercent < 50 ? "Logotipo editorial" : "Ilustración",
            },
          },
        });
      }
    }
    for (const line of lines) {
      placeImages(line.y);
      const value = line.text.trim().replace(/(\d)-\s+(?=\d)/gu, "$1-");
      if (!value) continue;
      const key = value.replace(/\d+/gu, "#");
      const repeatedMargin = margin(line) && (repeated.get(key)?.size ?? 0) >= threshold;
      const pureFolio =
        margin(line) && pages.length >= 2 && /^(?:[0-9]+|[ivxlcdm]+)$/iu.test(value);
      if (repeatedMargin || pureFolio) {
        const firstChapterHeader = isImportHeading(value) && !seenChapterHeaders.has(value);
        if (firstChapterHeader) seenChapterHeaders.add(value);
        else {
          removed++;
          continue;
        }
      }
      if (isImportHeading(value) || (value.length < 120 && line.height > median * 1.3)) {
        flush();
        blocks.push({ text: value, ...(line.height > median * 1.3 ? { headingLevel: 1 } : {}) });
        previous = undefined;
        continue;
      }
      const samePage = previous?.page === line.page;
      const gap = samePage ? Math.abs(previous!.y - line.y) : 0;
      // La sangría se mide contra la caja de cada hoja. En un pliego los
      // márgenes cambian de lado y dos párrafos pueden empezar en la misma x.
      const indented = line.x - left > Math.max(8, median * 0.8) && line.x - left < median * 3;
      const wrapped = previous && (samePage ? previous.right >= right - median * 2 : true);
      const split =
        (wrapped || previous?.wraps) &&
        /\p{L}[-\u00ad]$/u.test(text) &&
        /^\p{Ll}/u.test(value) &&
        !indented;
      const paragraphBreak =
        previous &&
        !split &&
        (indented ||
          (samePage &&
            (gap > median * 1.65 ||
              (previous.right < right - median * 2 && /[.!?…»”]$/u.test(text)))) ||
          /^—/u.test(value) ||
          titlePage ||
          (index === legalPage && !wrapped));
      if (split) {
        text = text.slice(0, -1) + value;
        joined++;
        previous = line;
        continue;
      }
      if (paragraphBreak) flush();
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
  return { blocks, removed, joined };
}
