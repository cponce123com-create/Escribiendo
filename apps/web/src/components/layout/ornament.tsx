import { ornamentLines } from "@/lib/layout/ornaments";
import type { Ornament } from "@/lib/layout/studio";
export function ChapterOrnament({ kind, top }: { kind: Ornament; top?: number }) {
  if (kind === "none") return null;
  return (
    <svg
      aria-hidden="true"
      data-ornament={kind}
      viewBox="-17 -4 34 8"
      fill="none"
      stroke="currentColor"
      strokeWidth={0.14}
      style={
        top === undefined
          ? { width: "32%", margin: "0 auto" }
          : {
              position: "absolute",
              width: "34mm",
              height: "8mm",
              left: "50%",
              transform: "translateX(-50%)",
              top: top + "mm",
            }
      }
    >
      {ornamentLines(kind).map(([x1, y1, x2, y2], i) => (
        <line key={i} x1={x1} x2={x2} y1={y1} y2={y2} />
      ))}
    </svg>
  );
}
