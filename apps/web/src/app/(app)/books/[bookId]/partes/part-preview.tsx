"use client";
import { useState, useSyncExternalStore } from "react";
import { Dialog } from "@/components/forms/dialog";
import { StudioIcon } from "@/components/books/studio-icon";
import type { DedicationSettings } from "@/lib/editorial/template-settings";
import { creditStyle } from "@/lib/editorial/credit-style";

export type Paper = {
  width: number;
  height: number;
  top: number;
  bottom: number;
  inner: number;
  outer: number;
  size: number;
  garamond: boolean;
  caption: string;
  dedication: DedicationSettings | null;
};
const subscribe = () => () => {};
export function PartPreview({
  paper: p,
  lines,
  legal,
  include,
}: {
  paper: Paper;
  lines: string[];
  legal: boolean;
  include: boolean;
}) {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [open, setOpen] = useState(false);
  const name = legal ? "página legal" : "dedicatoria";
  const mm = (value: number) => (value * 100) / p.width + "cqw";
  const pt = (value: number) => mm((value * 25.4) / 72);
  const d = p.dedication;
  const content = lines.map((l) => l.trim()).filter(Boolean);
  const caption = !d && p.garamond && p.caption && p.caption !== content[0] ? p.caption : "";
  const offset = d
    ? (p.height - p.top - p.bottom) * { upper: 0.12, center: 0.38, lower: 0.64 }[d.verticalPosition]
    : ((caption ? 40 : 64) * 25.4) / 72;
  const sheet = ready && (
    <div className="matter-paper" style={{ aspectRatio: p.width + "/" + p.height }}>
      <div
        className="matter-print"
        style={{
          inset: [p.top, legal ? p.inner : p.outer, p.bottom, legal ? p.outer : p.inner]
            .map(mm)
            .join(" "),
          fontFamily: p.garamond
            ? '"Cormorant Garamond", Georgia, serif'
            : '"Liberation Serif",Georgia,serif',
        }}
      >
        {!content.length ? (
          <div className="matter-empty">
            {legal ? "Escribe el aviso de derechos" : "Escribe tu dedicatoria"}
          </div>
        ) : legal ? (
          <div style={{ width: mm(68), maxWidth: "100%" }}>
            {content.map((line, i) => {
              const style = creditStyle(i, line, content[i - 1], content[i - 2]);
              return (
                <p
                  key={i}
                  style={{
                    paddingTop: pt(style.spaceBeforePt),
                    fontSize: pt(style.fontSizePt),
                    lineHeight: style.lineHeight,
                    textAlign: i > 0 && i < 4 ? "justify" : "left",
                  }}
                >
                  {line}
                </p>
              );
            })}
          </div>
        ) : (
          <div
            style={{
              paddingTop: mm(offset),
              fontSize: pt(p.size),
              fontStyle: !d || d.template === "literary" ? "italic" : "normal",
              textAlign: d?.alignment ?? "right",
              lineHeight: 1.3,
            }}
          >
            {caption && <p style={{ paddingBottom: pt(14) }}>{caption}</p>}
            {d?.template === "classic" && <hr />}
            {content.map((line, i) => (
              <p key={i} style={{ paddingTop: i ? pt(6) : 0 }}>
                {line}
              </p>
            ))}
            {d?.template === "classic" && <hr />}
            {d?.signature && (
              <p style={{ textAlign: "right", paddingTop: pt(12) }}>{d.signature}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
  return (
    <aside className="matter-sample" aria-label={"Vista previa de " + name}>
      <div className="matter-sticky">
        <div className="matter-toolbar">
          <span>Vista previa</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>
            <StudioIcon name="expand" />
            Ampliar
          </button>
        </div>
        {sheet}
        <p className="part-hint">
          {include ? "Muestra orientativa" : "Fuera de la exportación"} · {p.width} × {p.height} mm
        </p>
      </div>
      {open && (
        <Dialog abierto titulo={"Vista previa de " + name} onCerrar={() => setOpen(false)}>
          {sheet}
        </Dialog>
      )}
    </aside>
  );
}
