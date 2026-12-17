import { useState } from "react";
import type { Editor } from "@tiptap/react";

export function PartOpening({ editor, title }: { editor: Editor; title: string }) {
  const [subtitle, setSubtitle] = useState("");
  const [quote, setQuote] = useState("");
  const [by, setBy] = useState("");
  const [mark, setMark] = useState("");
  const [error, setError] = useState("");
  const lines = [
    [subtitle.trim(), "bold"],
    [mark, ""],
    [quote.trim(), "italic"],
    [quote.trim() && by.trim() ? "— " + by.trim() : "", ""],
  ].filter(([text]) => text);
  function insert() {
    if (!editor.isEditable || !lines.length) return;
    const blocks = lines.map(([text, style]) => ({
      type: "paragraph",
      content: [{ type: "text", text, marks: style ? [{ type: style }] : [] }],
    }));
    const ok = editor
      .chain()
      .focus()
      .insertContentAt(0, blocks, { errorOnInvalidContent: true })
      .run();
    if (!ok) {
      setError("No se pudo insertar la apertura.");
      return;
    }
    setSubtitle("");
    setQuote("");
    setBy("");
    setMark("");
    setError("");
  }
  return (
    <details className="panel p-3">
      <summary className="cursor-pointer font-medium">Diseñar apertura de la parte</summary>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <label className="block">
            Subtítulo
            <input
              className="field-input"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
            />
          </label>
          <label className="block">
            Ornamento
            <select className="field-input" value={mark} onChange={(e) => setMark(e.target.value)}>
              <option value="">Sin ornamento</option>
              {["* * *", "— • —", "· · ·"].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label className="block">
            Epígrafe
            <input
              className="field-input"
              value={quote}
              onChange={(e) => setQuote(e.target.value)}
            />
          </label>
          <label className="block">
            Autor del epígrafe
            <input
              className="field-input"
              disabled={!quote.trim()}
              value={by}
              onChange={(e) => setBy(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!lines.length}
            onClick={insert}
          >
            Insertar al inicio
          </button>
          <p className="text-xs">
            Después puedes editar el texto o deshacer la inserción con Ctrl+Z.
          </p>
          {error && <p role="alert">{error}</p>}
        </div>
        <div className="panel space-y-4 break-words p-6 text-center font-serif">
          <small>Muestra de apertura</small>
          <h2>{title}</h2>
          {lines.map(([t, style], i) => (
            <p
              key={i}
              className={style === "bold" ? "font-bold" : style === "italic" ? "italic" : ""}
            >
              {t}
            </p>
          ))}
        </div>
      </div>
    </details>
  );
}
