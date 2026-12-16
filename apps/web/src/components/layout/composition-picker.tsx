"use client";
import { useState } from "react";
import { compositions, splitTrim } from "@/lib/layout/trim";
import { estimatePages } from "@/lib/layout/estimate";
import type { Design } from "@/lib/layout/edition-merge";
import type { TemplatePagePreset } from "@escribiendo/templates";

export function CompositionPicker({
  bookId,
  design,
  page,
  choose,
  disabled,
  showMargins = true,
}: {
  bookId: string;
  design: Design;
  page: Pick<
    TemplatePagePreset,
    "pageWidthMm" | "pageHeightMm" | "marginInnerMm" | "marginTopMm" | "marginBottomMm"
  >;
  choose: (id: string) => void;
  disabled: boolean;
  showMargins?: boolean;
}) {
  const { mode } = splitTrim(design.size);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ key: string; count: number | null }>();
  const key = JSON.stringify([bookId, design]);
  const {
    pageWidthMm: w,
    pageHeightMm: h,
    marginInnerMm: inner,
    marginTopMm: top,
    marginBottomMm: bottom,
  } = page;
  async function calculate() {
    setBusy(true);
    try {
      setResult({ key, count: await estimatePages(bookId, design) });
    } catch {
      setResult({ key, count: null });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div role="group" aria-label="Composición" className="min-w-0 space-y-2">
      {showMargins && (
        <>
          <span className="field-label">Composición</span>
          <div className="grid grid-cols-3 gap-1">
            {compositions.map(({ id, label, outer }) => {
              const active = mode === id;
              const width = w - inner - outer;
              return (
                <button
                  key={id}
                  type="button"
                  disabled={disabled}
                  aria-label={label}
                  aria-pressed={active}
                  onClick={() => choose(id)}
                  className={`min-w-0 rounded-lg border py-2 text-center text-xs ${active ? "border-current bg-teal-500/10 font-bold ring-1 ring-current" : "border-line"}`}
                >
                  <svg
                    aria-hidden="true"
                    className="mx-auto mb-1 h-20 w-full"
                    viewBox={`-4 -4 ${w + 8} ${h + 8}`}
                  >
                    <rect
                      width={w}
                      height={h}
                      fill="#fffef9"
                      stroke={active ? "#08736b" : "#99a5a7"}
                      strokeWidth={active ? 4 : 2}
                    />
                    <rect
                      x={inner}
                      y={top}
                      width={width}
                      height={h - top - bottom}
                      fill="#cce3df"
                    />
                    <rect x={w - outer} width={outer} height={h} fill="#e5be86" />
                    {Array.from({ length: 15 }, (_, i) => (
                      <path
                        key={i}
                        stroke="#285751"
                        strokeWidth={2.2}
                        d={`M${inner} ${top + ((i + 1) * (h - top - bottom)) / 16}h${width * (i % 5 === 4 ? 0.64 : 1)}`}
                      />
                    ))}
                  </svg>
                  <span className="block break-words">
                    {active ? "✓ " : ""}
                    {label}
                  </span>
                  <span className="block font-normal">{String(outer).replace(".", ",")} mm</span>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-ink-muted">
            Margen exterior en dorado · Interior fijo de {inner} mm
          </p>
        </>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={disabled || busy}
          className="btn btn-secondary btn-sm"
          onClick={calculate}
        >
          {busy ? "Calculando…" : "Estimar páginas"}
        </button>
        <span aria-live="polite" className="text-sm">
          {!busy &&
            result?.key === key &&
            (result.count === null
              ? "No se pudo calcular. Vuelve a intentarlo."
              : `≈ ${result.count} páginas`)}
        </span>
      </div>
    </div>
  );
}
