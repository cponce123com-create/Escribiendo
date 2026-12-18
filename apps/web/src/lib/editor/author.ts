import { extractSpeaker } from "../story/dialogue-analysis";
import type { Node as PMNode } from "@tiptap/pm/model";
export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "");
export function complete(before: string, names: string[], macros: string) {
  const token = before.match(/(?:^|[\s¿¡«—(])(;?[\p{L}\p{M}]+)$/u)?.[1];
  if (!token || token.length < 2) return null;
  const lookup = norm(token);
  const options = token.startsWith(";")
    ? macros.split("\n").flatMap((line) => {
        const i = line.indexOf("=");
        const key = line.slice(0, i).trim().replace(/^;/u, "");
        return i > 0 && norm(";" + key) === lookup ? [line.slice(i + 1).trim()] : [];
      })
    : names.filter((n) => norm(n).startsWith(lookup) && n !== token);
  return options.filter(Boolean).length
    ? { token, options: options.filter(Boolean).slice(0, 4) }
    : null;
}
export function scenes(doc: PMNode) {
  const starts = [0],
    ends: number[] = [];
  doc.forEach((node, pos) => {
    if (node.type.name === "horizontalRule") {
      ends.push(pos);
      starts.push(pos + node.nodeSize);
    }
  });
  ends.push(doc.content.size);
  const seen = new Map<string, number>();
  return starts.map((from, i) => {
    const to = ends[i] ?? from;
    const text = doc.textBetween(from, to, "\n");
    const title = text.trim().split("\n")[0]?.slice(0, 72) || "Sin texto";
    const occurrence = seen.get(title) ?? 0;
    seen.set(title, occurrence + 1);
    return {
      from,
      to,
      title,
      key: JSON.stringify([title, occurrence]),
      words: text.match(/\p{L}+/gu)?.length ?? 0,
      dialogue: text.split("\n").filter((l) => l.trimStart().startsWith("—")).length,
    };
  });
}
export function move(doc: PMNode, source: number, target: number) {
  const list = scenes(doc);
  if (source === target || !list[source] || !list[target] || list.some((s) => s.from === s.to))
    return null;
  const ordered = list.slice();
  ordered.splice(target, 0, ...ordered.splice(source, 1));
  const start = Math.min(source, target),
    end = Math.max(source, target);
  const from = list[start]!.from,
    to = list[end]!.to;
  let content = doc.content.cut(0, 0);
  for (let i = start; i <= end; i++) {
    const item = ordered[i]!;
    if (i !== start) content = content.append(doc.content.cut(list[i - 1]!.to, list[i]!.from));
    content = content.append(doc.content.cut(item.from, item.to));
  }
  return { from, to, content };
}
export function reviewStyle(
  doc: PMNode,
  terms: string,
  level: number,
  quotes: boolean,
  people: { name: string; aliases: string[] }[] = [],
) {
  const hits: { pos: number; end: number; reason: string; value: string }[] = [];
  const voices: {
    speaker: string | null;
    line: string;
    from: number;
    to: number;
    repeat: boolean;
  }[] = [];
  let lastSpeaker: string | null = null;
  const recent = new Map<string, number>();
  let word = 0,
    sentences = 0;
  const patterns = terms
    .split("\n")
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 40)
    .map(
      (t) =>
        new RegExp(
          "(?<![\\p{L}\\p{N}])" + t.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&") + "(?![\\p{L}\\p{N}])",
          "giu",
        ),
    );
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const line = node.textBetween(0, node.content.size, "", "\uFFFC");
    if (/^\s*[—–]\s*\S/u.test(line) && voices.length < 200) {
      const { speaker } = extractSpeaker(line, people);
      voices.push({
        speaker,
        line: line.slice(0, 100),
        from: pos + 1,
        to: pos + 1 + node.content.size,
        repeat: !!speaker && speaker === lastSpeaker,
      });
      lastSpeaker = speaker;
    } else lastSpeaker = null;
    sentences += line.match(/[.!?…]+/gu)?.length ?? 0;
    function add(m: RegExpMatchArray, reason: string) {
      if (hits.length < 100 && m.index !== undefined)
        hits.push({
          pos: pos + 1 + m.index,
          end: pos + 1 + m.index + m[0].length,
          reason,
          value: m[0],
        });
    }
    for (const m of line.matchAll(/[\p{L}\p{M}]+/gu)) {
      word++;
      if (m[0].length < 6) continue;
      const key = m[0].toLowerCase(),
        last = recent.get(key);
      recent.set(key, word);
      if (last && word - last <= level) add(m, "Repetición cercana");
    }
    if (hits.length < 100) {
      for (const pattern of patterns) for (const m of line.matchAll(pattern)) add(m, "Estilo");
      if (quotes)
        for (const m of line.matchAll(/["“][^"”\n]{1,160}["”]/gu)) add(m, "Revisar comillas");
      for (const m of line.matchAll(/^[-–]\s*(?=[¿¡A-ZÁÉÍÓÚÑ])/gu)) add(m, "Posible diálogo");
    }
    return false;
  });
  return { voices, hits: hits.sort((a, b) => a.pos - b.pos), word, sentences };
}
