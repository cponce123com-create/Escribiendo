"use client";
import { useEffectEvent, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { previewGroup } from "@/lib/layout/studio";

export function PreviewScale({
  widthMm,
  heightMm,
  bleedMm = 0,
  children,
  first,
  start,
  count,
  thumbnails,
}: {
  widthMm: number;
  heightMm?: number;
  bleedMm?: number;
  children: ReactNode;
  first: boolean;
  start: number;
  count: number;
  thumbnails: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [guides, setGuides] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ element: HTMLElement; fraction: number; position: number } | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const [spread, setSpread] = useState(false);
  const [focus, setFocus] = useState(false);
  const [showThumbs, setThumbs] = useState(false);
  const [maxHeight, setMaxHeight] = useState(Infinity);
  useEffect(() => {
    const resize = () =>
      setMaxHeight(window.innerWidth >= 1024 ? window.innerHeight * 0.78 : Infinity);
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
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
  const bleed = guides ? (bleedMm * 96) / 25.4 : 0;
  const gap = Math.max(16, bleed * 2 + 4);
  const total = (spread ? 2 * sheet + gap : sheet) + 2 * bleed;
  const ratio = width
    ? Math.min(
        1,
        width / total,
        heightMm && !focus ? maxHeight / ((heightMm * 96) / 25.4 + 2 * bleed) : 1,
      )
    : 1;
  const scale = zoom ?? ratio;
  const wheel = useEffectEvent((event: WheelEvent) => {
    if (!(event.ctrlKey || event.metaKey) || !event.deltaY) return;
    event.preventDefault();
    const fig = event.target instanceof Element ? event.target.closest("figure") : null;
    if (fig) {
      const rect = fig.getBoundingClientRect();
      anchor.current = {
        element: fig,
        fraction: (event.clientY - rect.top) / rect.height,
        position: event.clientY,
      };
    }
    setZoom((old) => Math.min(2, Math.max(0.2, (old ?? ratio) - Math.sign(event.deltaY) * 0.1)));
  });
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const listener = (e: WheelEvent) => wheel(e);
    el.addEventListener("wheel", listener, { passive: false });
    return () => el.removeEventListener("wheel", listener);
  }, []);
  useEffect(() => {
    const point = anchor.current;
    anchor.current = null;
    if (!point?.element.isConnected) return;
    const rect = point.element.getBoundingClientRect();
    const offset = rect.top + rect.height * point.fraction - point.position;
    if (focus) document.getElementById("lectura")?.scrollBy(0, offset);
    else window.scrollBy(0, offset);
  }, [scale, focus]);
  const navigate = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      event.shiftKey ||
      !["ArrowLeft", "ArrowRight"].includes(event.key)
    )
      return;
    if (
      event.target instanceof Element &&
      event.target.closest("input,textarea,select,[contenteditable=true],[role=dialog]")
    )
      return;
    const area = host.current;
    if (
      !area ||
      (!focus &&
        event.target !== document.body &&
        event.target instanceof Element &&
        !event.target.closest("#lectura"))
    )
      return;
    const top = toolbar.current?.getBoundingClientRect().bottom ?? 0;
    const bounds = area.getBoundingClientRect();
    if (bounds.bottom <= top || bounds.top > window.innerHeight / 2) return;
    const figures = Array.from(area.querySelectorAll<HTMLElement>("figure[id^=hoja-]"));
    let current: HTMLElement | undefined;
    let visible = 0;
    for (const figure of figures) {
      const rect = figure.getBoundingClientRect();
      const height = Math.min(window.innerHeight, rect.bottom) - Math.max(top, rect.top);
      if (height > visible + 1) {
        visible = height;
        current = figure;
      }
    }
    if (!current) return;
    const n = Number(current.id.slice(5));
    const right = event.key === "ArrowRight";
    const next = spread ? (right ? n + 2 - (n % 2) : n - 2) : n + (right ? 1 : -1);
    event.preventDefault();
    jump(Math.max(1, Math.min(count, next)));
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => navigate(e);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, []);
  function jump(page: number) {
    if (!Number.isInteger(page) || page < 1 || page > count) return;
    const target = document.getElementById("hoja-" + page);
    if (target) {
      if (input.current) input.current.value = String(page);
      target.scrollIntoView({ block: "start", behavior: "instant" });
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
        ref={toolbar}
        className={`panel sticky ${focus ? "top-0" : "top-16"} z-10 mb-3 flex flex-wrap items-center gap-1 p-1 sm:gap-2 sm:p-2 text-sm`}
      >
        <button
          title="Doble página"
          type="button"
          className="btn btn-secondary max-sm:w-11 max-sm:px-0 min-h-11"
          aria-pressed={spread}
          onClick={() => {
            setSpread(!spread);
            setZoom(null);
          }}
        >
          <svg
            aria-hidden="true"
            className="sm:hidden"
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          >
            <path d="M2 4h20v16H2z M12 4v16" />
          </svg>
          <span className="max-sm:sr-only">Doble página</span>
        </button>
        <button
          title="Miniaturas"
          type="button"
          className="btn btn-secondary max-sm:w-11 max-sm:px-0"
          aria-expanded={showThumbs}
          onClick={() => setThumbs(!showThumbs)}
        >
          <svg
            aria-hidden="true"
            className="sm:hidden"
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          >
            <path d="M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z" />
          </svg>
          <span className="max-sm:sr-only">Miniaturas</span>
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
        <button
          type="button"
          className="btn btn-secondary"
          aria-pressed={guides}
          onClick={() => setGuides(!guides)}
          title="Mostrar área de texto y sangrado"
        >
          Guías
        </button>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            jump(Number(new FormData(e.currentTarget).get("page")));
          }}
        >
          <input
            ref={input}
            aria-label="Ir a la página"
            key={start}
            name="page"
            required
            type="number"
            className="w-20 rounded-md border border-line bg-transparent p-2 max-sm:w-12"
            min={1}
            max={count}
            defaultValue={start + 1}
          />{" "}
          de {count}
          <button className="btn btn-secondary">Ir</button>
        </form>
        <button
          title={focus ? "Salir de lectura" : "Modo lectura"}
          type="button"
          className="btn btn-secondary max-sm:w-11 max-sm:px-0 ml-auto"
          aria-pressed={focus}
          onClick={() => setFocus(!focus)}
        >
          <svg
            aria-hidden="true"
            className="sm:hidden"
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          >
            <path
              d={
                focus
                  ? "M9 3v6H3 M15 3v6h6 M15 21v-6h6 M9 21v-6H3"
                  : "M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6"
              }
            />
          </svg>
          <span className="max-sm:sr-only">{focus ? "Salir de lectura" : "Modo lectura"}</span>
        </button>
      </div>
      {guides && (
        <p className="text-center text-xs mb-3 text-ink-muted">
          Turquesa · Área de texto ·{" "}
          {bleedMm ? "Rojo · Sangrado de " + bleedMm + " mm" : "Sin sangrado"} · ← → Cambiar página
          · Ctrl + rueda para ampliar
        </p>
      )}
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
                style={
                  {
                    zoom: scale,
                    width: total,
                    padding: bleed,
                    "--spread-gap": gap + "px",
                  } as React.CSSProperties
                }
                className={`mx-auto ${guides ? "[&_[data-proof-guide]]:block" : ""} [&>div>figure]:scroll-mt-48 ${spread ? "[&>div]:grid [&>div]:grid-cols-2 [&>div]:gap-x-[var(--spread-gap)] [&>div]:gap-y-8 [&>div>figure]:mb-0 [&>div>figure:nth-child(odd)]:justify-items-end" : ""} ${spread && first ? "[&>div>figure:first-child]:col-start-2" : ""}`}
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
