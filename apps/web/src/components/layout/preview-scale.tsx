"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
export function PreviewScale({
  widthMm,
  children,
  first,
}: {
  widthMm: number;
  children: ReactNode;
  first: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(true);
  const [spread, setSpread] = useState(false);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const sheet = (widthMm * 96) / 25.4;
  const total = spread ? 2 * sheet + 16 : sheet;
  const ratio = width ? Math.min(1, width / total) : 1;
  return (
    <div id="lectura" ref={host} className="min-w-0 max-w-full scroll-mt-24">
      <div className="mb-3 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-secondary min-h-11"
          aria-pressed={spread}
          onClick={() => {
            setSpread(!spread);
            setFit(true);
          }}
        >
          Doble página
        </button>
        {ratio < 1 && (
          <button type="button" className="btn btn-secondary min-h-11" onClick={() => setFit(!fit)}>
            {fit ? "Ver al 100 %" : "Ajustar al ancho"}
          </button>
        )}
      </div>
      <section aria-label="páginas" className="max-w-full overflow-x-auto pb-4" tabIndex={0}>
        <div
          style={{ zoom: fit ? ratio : 1, width: total }}
          className={`mx-auto ${spread ? "[&>div]:grid [&>div]:grid-cols-2 [&>div]:gap-x-[16px] [&>div]:gap-y-8 [&_figure]:mb-0 [&_figure:nth-child(odd)]:justify-items-end" : ""} ${spread && first ? "[&_figure:first-child]:col-start-2" : ""}`}
        >
          {children}
        </div>
      </section>
    </div>
  );
}
