import type { CharacterAnalysisResult } from "@/lib/story/engine/types";
export function sectionReview(text: string, report: CharacterAnalysisResult) {
  const dates: string[] = [],
    seen = new Map<string, number>();
  for (const raw of text.split(/\r?\n/u)) {
    const line = raw.trim();
    if (
      dates.length < 16 &&
      /\b(?:\d{1,2} de (?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)|(?:18|19|20)\d\d|al día siguiente|esa noche|(?:días|meses|años) (?:antes|después))\b/iu.test(
        line,
      )
    )
      dates.push(line.slice(0, 150));
    if (line.length < 24) continue;
    const key = line.toLowerCase().replace(/\s+/gu, " ");
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  return {
    alerts: report.alerts.slice(0, 24),
    total: report.alerts.length,
    warnings: report.warnings.slice(0, 3),
    names: report.characters
      .slice()
      .sort((a, b) => b.mentionCount - a.mentionCount)
      .slice(0, 20)
      .map((c) => c.primaryName + " · " + c.mentionCount),
    dates,
    repeats: Array.from(seen)
      .filter(([, n]) => n > 1)
      .slice(0, 12)
      .map(([s, n]) => n + " × " + s.slice(0, 120)),
  };
}
