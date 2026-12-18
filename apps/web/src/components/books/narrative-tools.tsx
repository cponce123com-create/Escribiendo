import type { Editor } from "@tiptap/core";
import { useRef, useState } from "react";
import { sceneSchema } from "@/lib/layout/studio";
import { letterBlocks } from "./letter";

export function NarrativeTools({ editor }: { editor: Editor }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const enabled = () =>
    editor.isEditable && editor.state.selection.empty && !editor.isActive("table");
  function insert(
    content: ReturnType<typeof letterBlocks> | { type: string; attrs: { sceneMark: string } }[],
  ) {
    if (!enabled()) return;
    const { $from } = editor.state.selection;
    const tail = $from.parentOffset === $from.parent.content.size ? [{ type: "paragraph" }] : [];
    if (!editor.commands.insertContent([...content, ...tail])) {
      setError("No se pudo insertar aquí. Elige otro párrafo.");
      return;
    }
    dialog.current?.close();
    if (content[0]?.type === "paragraph") dialog.current?.querySelector("form")?.reset();
    editor.commands.focus();
  }
  return (
    <>
      <button
        type="button"
        className="editor-toolbar__button"
        title="Insertar carta o separador en el cursor"
        aria-haspopup="dialog"
        disabled={!enabled()}
        onClick={() => {
          setError("");
          dialog.current?.showModal();
        }}
      >
        Carta y adornos
      </button>
      <dialog className="narrative-dialog" ref={dialog} aria-label="Carta y separadores">
        <div className="flex items-center justify-between">
          <strong>Separador de escena</strong>
          <button type="button" aria-label="Cerrar" onClick={() => dialog.current?.close()}>
            ✕
          </button>
        </div>
        <div className="scene-options">
          {sceneSchema.options.map((mark) => (
            <button
              key={mark}
              type="button"
              aria-label={"Insertar separador " + mark}
              onClick={() => insert([{ type: "horizontalRule", attrs: { sceneMark: mark } }])}
            >
              {mark}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const get = (key: string) => String(data.get(key) ?? "");
            if (!get("body").trim()) {
              setError("Escribe el cuerpo de la carta.");
              return;
            }
            insert(
              letterBlocks({
                date: get("date"),
                greeting: get("greeting"),
                body: get("body"),
                closing: get("closing"),
                signature: get("signature"),
              }),
            );
          }}
        >
          <strong>Carta</strong>
          <label>
            Lugar y fecha
            <input name="date" placeholder="Lima, 18 de diciembre" />
          </label>
          <label>
            Saludo
            <input name="greeting" placeholder="Querida Lucía," />
          </label>
          <label>
            Mensaje
            <textarea required name="body" rows={5} placeholder="Te escribo porque…" />
          </label>
          <div className="flex gap-2">
            <label>
              Despedida
              <input name="closing" placeholder="Con cariño," />
            </label>
            <label>
              Firma
              <input name="signature" placeholder="Sebastián" />
            </label>
          </div>
          <button type="submit">Insertar carta</button>
        </form>
        {error && <p role="alert">{error}</p>}
      </dialog>
    </>
  );
}
