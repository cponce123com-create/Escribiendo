"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { previewGroup } from "@/lib/layout/studio";

export function PreviewScale({
  widthMm,
  children,
  first,
  start,
  count,
  thumbnails,
}: {
  widthMm: number;
  children: ReactNode;
  first: boolean;
  start: number;
  count: number;
  thumbnails: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [zoom, setZoom] = useState<number | null>(null);
  const [spread, setSpread] = useState(false);
  const [focus, setFocus] = useState(false);
  const [showThumbs, setThumbs] = useState(false);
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
  useEffect(() => {
    if (!focus) return;
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFocus(false);
    };
    document.addEventListener("keydown", escape);
    return () => {
      document.body.style.overflow = old;
      document.removeEventListener("keydown", escape);
    };
  }, [focus]);
  // El servidor entrega la barra y los controles. Montar las hojas después
  // de medir el lector evita estilos en línea bloqueados al recargar la página.
  const measured = width > 0;
  useEffect(() => {
    if (!measured || !/^#hoja-\d+$/u.test(location.hash)) return;
    document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: "start" });
  }, [measured, start]);
  const sheet = (widthMm * 96) / 25.4;
  const total = spread ? 2 * sheet + 16 : sheet;
  const ratio = width ? Math.min(1, width / total) : 1;
  const scale = zoom ?? ratio;
  function jump(page: number) {
    if (!Number.isInteger(page) || page < 1 || page > count) return;
    const target = document.getElementById("hoja-" + page);
    if (target) {
      target.scrollIntoView({ block: "start" });
      return;
    }
    router.push("?grupo=" + previewGroup(page) + "#hoja-" + page);
  }
  return (
    <div
      id="lectura"
      className={
        focus
          ? "fixed inset-0 z-[150] overflow-auto bg-surface p-3"
          : "min-w-0 max-w-full scroll-mt-24"
      }
    >
      <div
        className={`panel sticky ${focus ? "top-0" : "top-16"} z-10 mb-3 flex flex-wrap items-center gap-2 p-2 text-sm`}
      >
        <button
          type="button"
          className="btn btn-secondary min-h-11"
          aria-pressed={spread}
          onClick={() => {
            setSpread(!spread);
            setZoom(null);
          }}
        >
          Doble página
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          aria-expanded={showThumbs}
          onClick={() => setThumbs(!showThumbs)}
        >
          Miniaturas
        </button>
        <div className="flex items-center rounded-lg border border-line">
          <button
            type="button"
            className="p-3"
            aria-label="Reducir zoom"
            disabled={scale <= 0.2}
            onClick={() => setZoom(Math.max(0.2, scale - 0.1))}
          >
            −
          </button>
          <button
            type="button"
            className="min-w-14 py-2"
            aria-label={zoom === null ? "Ver al 100 %" : "Ajustar al ancho"}
            title={zoom === null ? "Ver al 100 %" : "Ajustar al ancho"}
            onClick={() => setZoom(zoom === null ? 1 : null)}
          >
            {Math.round(scale * 100)} %
          </button>
          <button
            type="button"
            className="p-3"
            aria-label="Ampliar zoom"
            disabled={scale >= 2}
            onClick={() => setZoom(Math.min(2, scale + 0.1))}
          >
            +
          </button>
        </div>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            jump(Number(new FormData(e.currentTarget).get("page")));
          }}
        >
          <input
            aria-label="Ir a la página"
            key={start}
            name="page"
            required
            type="number"
            className="w-20 rounded-md border border-line bg-transparent p-2"
            min={1}
            max={count}
            defaultValue={start + 1}
          />{" "}
          de {count}
          <button className="btn btn-secondary">Ir</button>
        </form>
        <button
          type="button"
          className="btn btn-secondary ml-auto"
          aria-pressed={focus}
          onClick={() => setFocus(!focus)}
        >
          {focus ? "Salir de lectura" : "Modo lectura"}
        </button>
      </div>
      <div className={showThumbs ? "grid min-w-0 gap-3 sm:grid-cols-[5rem_minmax(0,1fr)]" : ""}>
        {showThumbs && (
          <nav
            aria-label="Miniaturas del grupo"
            className="flex max-h-32 gap-2 overflow-auto sm:sticky sm:top-32 sm:max-h-[70vh] sm:flex-col"
          >
            {thumbnails}
          </nav>
        )}
        <div className="min-w-0" ref={host}>
          <section
            aria-label="páginas"
            aria-busy={!measured}
            className="max-w-full overflow-x-auto pb-4"
            tabIndex={0}
          >
            {measured ? (
              <div
                style={{ zoom: scale, width: total }}
                className={`mx-auto [&>div>figure]:scroll-mt-48 ${spread ? "[&>div]:grid [&>div]:grid-cols-2 [&>div]:gap-x-[16px] [&>div]:gap-y-8 [&>div>figure]:mb-0 [&>div>figure:nth-child(odd)]:justify-items-end" : ""} ${spread && first ? "[&>div>figure:first-child]:col-start-2" : ""}`}
              >
                {children}
              </div>
            ) : (
              <div className="min-h-64" role="status">
                Ajustando páginas…
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
