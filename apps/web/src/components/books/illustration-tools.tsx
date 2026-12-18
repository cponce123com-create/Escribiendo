"use client";
import { useRef, useState } from "react";

export function IllustrationTools({
  src,
  widthPercent,
  disabled,
  apply,
}: {
  src: string;
  widthPercent: number;
  disabled: boolean;
  apply: (f: File) => void;
}) {
  const [limit, setLimit] = useState(4096);
  const [compact, setCompact] = useState(false);
  const [anchor, setAnchor] = useState([50, 50]);
  const [mm, setMm] = useState(115);
  const [size, setSize] = useState([0, 0]);
  const [turn, setTurn] = useState(0);
  const [crop, setCrop] = useState(0);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const preview = useRef<HTMLCanvasElement>(null);
  const image = useRef<HTMLImageElement | null>(null);
  function draw(
    canvas: HTMLCanvasElement,
    rotation: number,
    percent: number,
    max: number,
    origin = anchor,
  ) {
    const img = image.current;
    if (!img) return;
    const w = Math.max(1, Math.round(img.naturalWidth * (1 - percent / 50))),
      h = Math.max(1, Math.round(img.naturalHeight * (1 - percent / 50)));
    const scale = Math.min(1, max / Math.max(w, h));
    const width = Math.max(1, Math.round(w * scale)),
      height = Math.max(1, Math.round(h * scale));
    canvas.width = rotation % 2 ? height : width;
    canvas.height = rotation % 2 ? width : height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotation * Math.PI) / 2);
    ctx.drawImage(
      img,
      ((img.naturalWidth - w) * (origin[0] ?? 50)) / 100,
      ((img.naturalHeight - h) * (origin[1] ?? 50)) / 100,
      w,
      h,
      -width / 2,
      -height / 2,
      width,
      height,
    );
  }
  function refresh(rotation: number, percent: number) {
    setTurn(rotation);
    setCrop(percent);
    if (preview.current) draw(preview.current, rotation, percent, 340);
  }
  function changeAnchor(i: number, value: number) {
    const next = [...anchor];
    next[i] = value;
    setAnchor(next);
    if (preview.current) draw(preview.current, turn, crop, 340, next);
  }
  async function save() {
    if (!image.current) return;
    setWorking(true);
    try {
      const canvas = document.createElement("canvas");
      draw(canvas, turn, crop, limit);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, compact ? "image/webp" : "image/png", 0.88),
      );
      if (!blob || blob.size > 15 * 1024 * 1024) throw new Error();
      if (preview.current?.isConnected)
        apply(
          new File([blob], blob.type === "image/webp" ? "ilustracion.webp" : "ilustracion.png", {
            type: blob.type,
          }),
        );
    } catch {
      setError("No se pudo procesar la copia. El original se conserva.");
    } finally {
      setWorking(false);
    }
  }
  const [ready, setReady] = useState(false);
  const scale = Math.min(1 - crop / 50, limit / Math.max(1, ...size));
  const pixels = Math.max(1, Math.round((size[turn % 2] ?? 0) * scale));
  const dpi = Math.round((pixels * 25.4) / ((mm * widthPercent) / 100));
  return (
    <details
      className="text-sm"
      onToggle={(event) => {
        if (!event.currentTarget.open || image.current || disabled) return;
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          image.current = img;
          refresh(0, 0);
          setSize([img.naturalWidth, img.naturalHeight]);
          setReady(true);
          setError("");
        };
        img.onerror = () => setError("No se pudo abrir esta imagen para edición.");
        img.src = src;
      }}
    >
      <summary className="cursor-pointer py-2">Recortar y girar</summary>
      <canvas
        className="mx-auto max-w-full"
        hidden={!ready}
        ref={preview}
        aria-label="Vista previa del recorte"
      />
      {error && <p role="alert">{error}</p>}
      <fieldset
        disabled={!ready || working || disabled}
        className="flex flex-wrap items-center gap-3"
      >
        <label>
          Recorte · {crop}% por lado{" "}
          <input
            type="range"
            min="0"
            max="40"
            value={crop}
            onChange={(e) => refresh(turn, Number(e.target.value))}
          />
        </label>
        {crop > 0 && (
          <label>
            Centro horizontal
            <input
              type="range"
              min={0}
              max={100}
              value={anchor[0]}
              onChange={(e) => changeAnchor(0, Number(e.target.value))}
            />
          </label>
        )}
        {crop > 0 && (
          <label>
            Centro vertical
            <input
              type="range"
              min={0}
              max={100}
              value={anchor[1]}
              onChange={(e) => changeAnchor(1, Number(e.target.value))}
            />
          </label>
        )}{" "}
        <label>
          Lado máximo{" "}
          <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
            {[4096, 2400, 1600, 960].map((n) => (
              <option key={n} value={n}>
                {n} px
              </option>
            ))}
          </select>
        </label>
        <label>
          <input type="checkbox" checked={compact} onChange={(e) => setCompact(e.target.checked)} />{" "}
          Comprimir en WebP
        </label>
        <label>
          Ancho de texto en mm{" "}
          <input
            className="w-16"
            type="number"
            min="20"
            max="500"
            value={mm}
            onChange={(e) => setMm(Number(e.target.value))}
          />
        </label>
        {ready && mm >= 20 && mm <= 500 && (
          <output>
            {pixels} × {Math.max(1, Math.round((size[1 - (turn % 2)] ?? 0) * scale))} px · {dpi} ppp
            estimados {dpi < 300 ? "· Para impresión, reduce el ancho o usa más resolución" : ""}
          </output>
        )}
        <button
          type="button"
          className="secondary-button"
          onClick={() => refresh((turn + 1) % 4, crop)}
        >
          Girar 90°
        </button>
        <button
          type="button"
          className="secondary-button"
          onClick={() => {
            setAnchor([50, 50]);
            setCompact(false);
            setLimit(4096);
            refresh(0, 0);
          }}
        >
          Restablecer
        </button>
        <button
          type="button"
          className="secondary-button"
          disabled={!crop && !turn && !compact && Math.max(...size) <= limit}
          onClick={() => void save()}
        >
          Aplicar copia
        </button>
      </fieldset>
      <p>La copia conserva las proporciones. El original seguirá en la biblioteca.</p>
    </details>
  );
}
