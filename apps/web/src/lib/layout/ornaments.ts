import type { Ornament } from "./studio";
// Trazos en milímetros alrededor del centro. PDF y SVG usan el mismo dibujo.
export function ornamentLines(kind: Ornament) {
  const lines: [number, number, number, number][] = [];
  const line = (x: number, y: number, X: number, Y: number) => lines.push([x, y, X, Y]);
  function loop(points: [number, number][]) {
    points.forEach(([x, y], i) => {
      const [X, Y] = points[(i + 1) % points.length]!;
      line(x, y, X, Y);
    });
  }
  if (kind === "none") return lines;
  if (kind === "star") {
    loop(
      Array.from({ length: 16 }, (_, i) => {
        const t = (i * Math.PI) / 8,
          r = i % 2 ? 0.85 : i % 4 ? 2 : 3;
        return [r * Math.cos(t), r * Math.sin(t)];
      }),
    );
  }
  if (kind === "star" || kind === "diamond") {
    const r = kind === "star" ? 0.42 : 1.15;
    loop([
      [0, -r],
      [r, 0],
      [0, r],
      [-r, 0],
    ]);
  }
  if (kind === "diamond")
    loop([
      [0, -2.4],
      [2.4, 0],
      [0, 2.4],
      [-2.4, 0],
    ]);
  for (const s of [-1, 1]) {
    if (kind === "leaves") {
      for (let i = 0; i < 5; i++) {
        const x = i * 2.85,
          y = 1.4 - (x * x) / 65;
        line(s * x, y, s * (x + 2.85), 1.4 - (x + 2.85) ** 2 / 65);
        for (const v of [-1, 1]) {
          if (i === 0 && v === 1) continue;
          loop([
            [s * x, y],
            [s * (x + 0.8), y + v * 1.3 - 0.3],
            [s * (x + 2.45), y + v * 1.75 - 0.65],
            [s * (x + 1.55), y + v * 0.55 - 0.4],
          ]);
        }
      }
    } else {
      line(s * 6, 0, s * 15, 0);
      loop([
        [s * 15, 0],
        [s * 15.7, -0.36],
        [s * 16.4, 0],
        [s * 15.7, 0.36],
      ]);
      loop([
        [s * 3.6, 0],
        [s * 4.4, -0.7],
        [s * 5.2, 0],
        [s * 4.4, 0.7],
      ]);
    }
  }
  return lines;
}
