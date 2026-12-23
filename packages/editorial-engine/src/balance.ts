// Optimización acotada del párrafo. Cada arco cabe en una línea y cada
// vértice representa la siguiente palabra (o su resto tras un guion).
interface Step {
  index: number;
  offset: number;
  line: number;
  consecutive: number;
  cost: number;
  prev?: Step;
  spaces?: { center: number; aligned: boolean }[];
}
export interface Span {
  start: number;
  offset: number;
  end: number;
  cut: number;
}
const vowels = /[aeiouáéíóúü]/iu;
// Solo divisiones interiores con un núcleo a ambos lados. No intentar
// resolver hiatos, siglas, enlaces, extranjerismos ni guiones léxicos.
export function spanishBreaks(word: string): number[] {
  const prefix = word.match(/^[¿¡«“(—]+/u)?.[0].length ?? 0;
  if (prefix) return spanishBreaks(word.slice(prefix)).map((cut) => cut + prefix);
  if (word.length < 6 || word.length > 48 || !/^[a-záéíóúñü]+[.,;:!?»”)]*$/u.test(word)) return [];
  const core = word.replace(/[.,;:!?»”)]+$/u, "");
  // No separar grupos con u muda ni cortar antes de una h intercalada.
  const cuts: number[] = [];
  for (let i = 1; i < core.length - 1; i++) {
    if (!vowels.test(core[i - 1]!) || vowels.test(core[i]!)) continue;
    let j = i;
    while (j < core.length && !vowels.test(core[j]!)) j++;
    if (j >= core.length || j - i > 4) continue;
    const lastTwo = core.slice(j - 2, j);
    if (core[j] === "u" && /[qg]/u.test(core[j - 1]!) && /[eiéí]/u.test(core[j + 1] ?? "")) {
      const onset = j - 1;
      if (onset >= 3 && core.length - onset >= 3) cuts.push(onset);
      continue;
    }
    const cut = j - (/^(ch|ll|rr|[bcdfgpt]r|[bcfgp]l)$/u.test(lastTwo) ? 2 : 1);
    if (
      cut >= 3 &&
      core.length - cut >= 3 &&
      core[cut] !== "h" &&
      !/[qg]$/u.test(core.slice(0, cut))
    )
      cuts.push(cut);
  }
  return cuts;
}
// Aproximar los ríos verticales con los centros de los huecos de tres líneas.
// Medimos desde la derecha para incluir la sangría de cada renglón.
export function alignedSpaces(
  ends: number[],
  width: number,
  space: number,
  previous: Step["spaces"],
) {
  let cursor = 0,
    rivers = 0;
  const tolerance = space * 0.35;
  const spaces = ends.map((end, i) => {
    const center = end - width + i * space + space / 2;
    while (previous?.[cursor] && previous[cursor]!.center < center - tolerance) cursor++;
    const gap = previous?.[cursor];
    const aligned = !!gap && Math.abs(gap.center - center) <= tolerance;
    if (aligned && gap.aligned) rivers++;
    return { center, aligned };
  });
  return { spaces, rivers };
}

// Ajuste máximo del blanco natural. El dibujo debe aplicar también el ajuste
// negativo en la última línea cuando evita dejar una sola palabra.
export const MAX_SHRINK = 0.25;

export function balanceParagraph(
  words: string[],
  measure: (i: number, start: number, end: number, hyphen: boolean) => number,
  width: (line: number) => number,
  space: number,
  hyphenate: boolean,
  control: "standard" | "editorial" | "strict" = "standard",
  allowShrink = false,
): Span[] | undefined {
  if (!words.length || words.length > 1400 || space <= 0) return;
  const strength = control === "strict" ? 3 : control === "editorial" ? 2 : 1;
  const lengths = words.map((w, i) => measure(i, 0, w.length, false));
  const cuts = words.map((w) => (hyphenate ? spanishBreaks(w) : []));
  const states = Array.from({ length: words.length + 1 }, () => new Map<number, Step>());
  states[0]!.set(0, { index: 0, offset: 0, line: 0, cost: 0, consecutive: 0 });
  let budget = 90000;
  for (let i = 0; i < words.length; i++) {
    for (const from of states[i]!.values()) {
      const max = width(from.line);
      let used = 0;
      const ends: number[] = [];
      function offer(index: number, offset: number, total: number, gaps: number) {
        const last = index === words.length;
        const slack = max - total;
        const stretch = slack / (space * Math.max(gaps, 1));
        const badness =
          stretch < 0
            ? 8 * (stretch / MAX_SHRINK) ** 2
            : last
              ? from.line > 0 && total < max * 0.24
                ? 24 * (1 - total / max)
                : 0
              : Math.min(1200, Math.pow(stretch, 2.6) * 9);
        // Penalizar la última línea de una sola palabra y las líneas
        // justificadas con un único espacio muy estirado.
        const isolated = last && from.line > 0 && !gaps && total < max * 0.45;
        const loose = !last && gaps === 1 && stretch > 1.8;
        const cost =
          from.cost +
          4 +
          (isolated ? 45 * strength : loose ? 35 * strength : 0) +
          badness +
          (offset ? 4 + from.consecutive * 15 * strength : 0);
        const bucket = states[index]!;
        const previous = bucket.get(offset);
        if (previous && previous.cost <= cost) return;
        const gapsInfo =
          !last && gaps > 0 && gaps <= 60
            ? alignedSpaces(ends, max, space + slack / gaps, from.spaces)
            : undefined;
        const adjusted = cost + Math.min(12, (gapsInfo?.rivers ?? 0) * 4) * strength;
        if (!previous || previous.cost > adjusted)
          bucket.set(offset, {
            index,
            offset,
            spaces: gapsInfo?.spaces,
            cost: adjusted,
            prev: from,
            line: from.line + 1,
            consecutive: offset ? from.consecutive + 1 : 0,
          });
      }
      for (let j = i; j < words.length; j++) {
        if (--budget < 0) return;
        const w = words[j]!;
        const start = j === i ? from.offset : 0;
        const next = used + (start ? measure(j, start, w.length, false) : lengths[j]!);
        if (next > max + (allowShrink ? (j - i) * space * MAX_SHRINK : 0)) {
          if (from.consecutive < (control === "strict" ? 1 : 2) && !start && j < words.length - 1) {
            for (const cut of cuts[j]!) {
              const partial = used + measure(j, 0, cut, true);
              if (partial <= max) offer(j, cut, partial, j - i);
            }
          }
          break;
        }
        if (next >= max * 0.58 || j === words.length - 1 || j === i) offer(j + 1, 0, next, j - i);
        ends.push(next - (j - i) * space);
        used = next + space;
      }
    }
  }
  let step = states[words.length]!.get(0);
  if (!step) return;
  const result: Span[] = [];
  while (step.prev) {
    result.push({
      start: step.prev.index,
      offset: step.prev.offset,
      end: step.index,
      cut: step.offset,
    });
    step = step.prev;
  }
  return result.reverse();
}
