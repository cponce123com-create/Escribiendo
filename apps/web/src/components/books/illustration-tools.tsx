"use client";
import { useRef, useState } from "react";

export function IllustrationTools({
  src,
  disabled,
  apply,
}: {
  src: string;
  disabled: boolean;
  apply: (f: File) => void;
}) {
  const [turn, setTurn] = useState(0);
  const [crop, setCrop] = useState(0);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const preview = useRef<HTMLCanvasElement>(null);
  const image = useRef<HTMLImageElement | null>(null);
  function draw(canvas: HTMLCanvasElement, rotation: number, percent: number, max: number) {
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
      (img.naturalWidth - w) / 2,
      (img.naturalHeight - h) / 2,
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
  async function save() {
    if (!image.current) return;
    setWorking(true);
    try {
      const canvas = document.createElement("canvas");
      draw(canvas, turn, crop, 4096);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error();
      if (preview.current?.isConnected)
        apply(new File([blob], "ilustracion.png", { type: "image/png" }));
    } catch {
      setError("No se pudo procesar la copia. El original se conserva.");
    } finally {
      setWorking(false);
    }
  }
  const [ready, setReady] = useState(false);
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
          Recorte centrado · {crop}% por lado{" "}
          <input
            type="range"
            min="0"
            max="40"
            value={crop}
            onChange={(e) => refresh(turn, Number(e.target.value))}
          />
        </label>
        <button
          type="button"
          className="secondary-button"
          onClick={() => refresh((turn + 1) % 4, crop)}
        >
          Girar 90°
        </button>
        <button type="button" className="secondary-button" onClick={() => refresh(0, 0)}>
          Restablecer
        </button>
        <button
          type="button"
          className="secondary-button"
          disabled={!crop && !turn}
          onClick={() => void save()}
        >
          Aplicar copia
        </button>
      </fieldset>
      <p>La copia tendrá hasta 4096 px por lado. El original seguirá en la biblioteca.</p>
    </details>
  );
}
