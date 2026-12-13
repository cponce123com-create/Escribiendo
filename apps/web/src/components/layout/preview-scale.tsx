"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Ajusta solo la presentación. Los saltos y los márgenes pertenecen al motor. */
export function PreviewScale({ widthMm, children }: { widthMm: number; children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(true);
  const [ratio, setRatio] = useState(1);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0)
        setRatio(Math.min(1, (entry.contentRect.width * 25.4) / (widthMm * 96)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [widthMm]);
  return (
    <div ref={host} className="min-w-0 max-w-full">
      {ratio < 1 && (
        <button
          type="button"
          className="btn btn-secondary mb-3 min-h-11"
          onClick={() => setFit(!fit)}
        >
          {fit ? "Ver al 100 %" : "Ajustar al ancho"}
        </button>
      )}
      <section aria-label="páginas" className="max-w-full overflow-x-auto pb-4" tabIndex={0}>
        <div style={{ zoom: fit ? ratio : 1 }}>{children}</div>
      </section>
    </div>
  );
}
