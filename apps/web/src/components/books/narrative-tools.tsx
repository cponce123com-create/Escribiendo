import type { Editor } from "@tiptap/core";
import { useRef, useState } from "react";
import { sceneSchema } from "@/lib/layout/studio";
import { compose, formats, type Format, type Draft } from "./narrative";
import type { JSONContent } from "@tiptap/core";

export function NarrativeTools({ editor }: { editor: Editor }) {
  const [kind, setKind] = useState<Format>("letter");
  const [drafts, setDrafts] = useState<Partial<Record<Format, Draft>>>({});
  const draft = drafts[kind] ?? {};
  const labels = formats[kind];
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const enabled = () =>
    editor.isEditable && editor.state.selection.empty && !editor.isActive("table");
  function insert(content: JSONContent[]) {
    if (!enabled()) return;
    const { $from } = editor.state.selection;
    const tail = $from.parentOffset === $from.parent.content.size ? [{ type: "paragraph" }] : [];
    if (!editor.commands.insertContent([...content, ...tail])) {
      setError("No se pudo insertar aquí. Elige otro párrafo.");
      return;
    }
    dialog.current?.close();
    if (content[0]?.type === "paragraph") setDrafts({ ...drafts, [kind]: {} });
    editor.commands.focus();
  }
  return (
    <>
      <button
        type="button"
        className="editor-toolbar__button"
        title="Insertar carta, poema, conversación o separador"
        aria-haspopup="dialog"
        disabled={!enabled()}
        onClick={() => {
          setError("");
          dialog.current?.showModal();
        }}
      >
        Formatos
      </button>
      <dialog className="narrative-dialog" ref={dialog} aria-label="Formatos narrativos">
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
            if (!draft.body?.trim()) {
              setError("Escribe el texto antes de insertarlo.");
              return;
            }
            insert(compose(kind, draft));
          }}
        >
          <label>
            Formato narrativo
            <select
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as Format);
                setError("");
              }}
            >
              {Object.entries(formats).map(([key, [label]]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {(["date", "greeting", "closing", "body", "signature"] as const).map((key) => {
            const label = labels[{ date: 1, greeting: 2, body: 3, closing: 4, signature: 5 }[key]];
            if (!label) return null;
            const props = {
              name: key,
              value: draft[key] ?? "",
              onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                setError("");
                setDrafts({ ...drafts, [kind]: { ...draft, [key]: e.target.value } });
              },
            };
            return (
              <label key={key}>
                {label}
                {key === "body" ? (
                  <textarea
                    {...props}
                    rows={4}
                    required
                    placeholder={
                      kind === "chat"
                        ? "Una línea por turno, empezando por la izquierda"
                        : kind === "poem"
                          ? "Un verso por línea"
                          : undefined
                    }
                  />
                ) : (
                  <input {...props} />
                )}
              </label>
            );
          })}
          {draft.body?.trim() && (
            <section aria-label="Muestra del fragmento" className="fragment-preview">
              {compose(kind, draft).map((block, i) => {
                const run = block.content?.[0];
                const mark = run?.marks?.[0]?.type;
                return (
                  <div
                    key={i}
                    style={{
                      textAlign: block.attrs?.bookAlign,
                      fontStyle: mark === "italic" ? "italic" : "normal",
                      fontWeight: mark === "bold" ? 700 : 400,
                    }}
                  >
                    {run?.text}
                  </div>
                );
              })}
            </section>
          )}
          <button type="submit">Insertar {labels[0].toLowerCase()}</button>
        </form>
        {error && <p role="alert">{error}</p>}
      </dialog>
    </>
  );
}
