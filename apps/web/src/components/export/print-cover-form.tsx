"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  computePrintCoverLayout,
  findPaperStock,
  PAPER_STOCKS,
  parsePositiveNumber,
} from "@/lib/covers/print-layout";

interface PrintCoverFormProps {
  bookId: string;
  coverUrl: string | null;
  /** Páginas del último interior de imprenta, si ya se generó. */
  pageCount: number | null;
  backText: string;
  trimWidthMm: number;
  trimHeightMm: number;
  /** La edición tiene un ISBN válido: el código de barras se dibuja solo. */
  hasIsbn: boolean;
}

/** Contraportada, lomo y portada en una sola hoja lista para la imprenta. */
export function PrintCoverForm({
  bookId,
  coverUrl,
  pageCount,
  backText,
  trimWidthMm,
  trimHeightMm,
  hasIsbn,
}: PrintCoverFormProps) {
  const [pages, setPages] = useState(pageCount ? String(pageCount) : "");
  const [paper, setPaper] = useState("CREAM_80");
  const [spine, setSpine] = useState("");
  const [color, setColor] = useState("#ffffff");
  const [reserve, setReserve] = useState(true);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  if (!coverUrl) {
    return (
      <p className="text-sm text-ink-soft">
        Para armar la cubierta hace falta la portada.{" "}
        <Link className="underline" href={`/books/${bookId}/edit`}>
          Añadir la portada
        </Link>
        .
      </p>
    );
  }

  const count = Number.parseInt(pages, 10);
  const calculated = computePrintCoverLayout({
    trimWidthMm,
    trimHeightMm,
    pageCount: Number.isFinite(count) ? count : 0,
    paperCaliperMm: findPaperStock(paper)?.caliperMm ?? 0.1,
    bleedMm: 0,
    safetyMm: 0,
    dpi: 300,
    withBleed: false,
  }).spineWidthMm;
  const spineMm = spine.trim() ? parsePositiveNumber(spine, calculated) : calculated;
  const number = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 1 });

  async function generate(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setMessage(null);

    try {
      const response = await fetch(`/api/books/${bookId}/cover-print`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pageCount: count,
          paper,
          spineMm: spine.trim() ? spineMm : null,
          background: color,
          backText: String(data.get("backText") ?? ""),
          reserveBarcode: reserve,
        }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setMessage({ ok: false, text: body?.error ?? "No se ha podido generar la cubierta." });
        return;
      }

      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download =
        /filename="([^"]+)"/u.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ??
        "cubierta.pdf";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setMessage({ ok: true, text: "Cubierta generada." });
    } catch {
      setMessage({ ok: false, text: "No hay conexión. Inténtalo de nuevo." });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void generate(event)} className="space-y-5">
      {message ? (
        <p
          className={`alert ${message.ok ? "alert-success" : "alert-error"}`}
          role={message.ok ? "status" : "alert"}
        >
          {message.text}
        </p>
      ) : null}

      <svg
        viewBox={`0 0 ${trimWidthMm * 2 + spineMm} ${trimHeightMm}`}
        className="mx-auto block w-full max-w-md border border-line"
        role="img"
        aria-label={`Cubierta: contraportada, lomo de ${number.format(spineMm)} milímetros y portada`}
      >
        <rect width={trimWidthMm + spineMm} height={trimHeightMm} fill={color} />
        {hasIsbn || reserve ? (
          <rect
            x={trimWidthMm - 59}
            y={trimHeightMm - 43}
            width={46}
            height={30}
            fill="#ffffff"
            stroke="#999999"
            strokeWidth={0.4}
          />
        ) : null}
        <image
          href={coverUrl}
          x={trimWidthMm + spineMm}
          width={trimWidthMm}
          height={trimHeightMm}
          preserveAspectRatio="xMidYMid slice"
        />
        <path
          d={`M${trimWidthMm} 0V${trimHeightMm}M${trimWidthMm + spineMm} 0V${trimHeightMm}`}
          stroke="#999999"
          strokeWidth={0.5}
          strokeDasharray="3 2"
        />
      </svg>

      <div className="grid gap-5 sm:grid-cols-2">
        <label className="field-label block">
          Páginas del interior
          <input
            className="field-input mt-2"
            type="number"
            min={24}
            max={2000}
            required
            value={pages}
            onChange={(event) => setPages(event.target.value)}
          />
          <span className="field-hint block font-normal">
            {pageCount
              ? "Tomadas del último PDF de imprenta."
              : "Genera primero el PDF de imprenta para conocer el número exacto."}
          </span>
        </label>
        <label className="field-label block">
          Papel del interior
          <select
            className="field-input mt-2"
            value={paper}
            onChange={(event) => setPaper(event.target.value)}
          >
            {PAPER_STOCKS.map((stock) => (
              <option key={stock.id} value={stock.id}>
                {stock.label}
              </option>
            ))}
          </select>
          <span className="field-hint block font-normal">
            Lomo calculado: {number.format(calculated)} mm.
          </span>
        </label>
        <label className="field-label block">
          Lomo según la imprenta (mm)
          <input
            className="field-input mt-2"
            inputMode="decimal"
            placeholder="Opcional"
            value={spine}
            onChange={(event) => setSpine(event.target.value)}
          />
          <span className="field-hint block font-normal">
            Si te dieron la medida exacta, sustituye al cálculo.
          </span>
        </label>
        <label className="field-label block">
          Color de contraportada y lomo
          <input
            className="field-input mt-2 h-11"
            type="color"
            value={color}
            onChange={(event) => setColor(event.target.value)}
          />
        </label>
      </div>

      <label className="field-label block">
        Texto de la contraportada
        <textarea
          name="backText"
          className="field-input mt-2 min-h-36"
          maxLength={4000}
          defaultValue={backText}
        />
      </label>

      {hasIsbn ? (
        <p className="text-sm text-ink-soft">El código de barras se dibuja con tu ISBN.</p>
      ) : (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={reserve}
            onChange={(event) => setReserve(event.target.checked)}
          />
          <span>Reservar un recuadro blanco para el código de barras.</span>
        </label>
      )}

      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Generando…" : "Generar cubierta"}
      </button>
    </form>
  );
}
