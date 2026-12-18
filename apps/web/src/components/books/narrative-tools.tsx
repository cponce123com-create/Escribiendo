import { createPortal } from "react-dom";
import { AuthorDesk } from "./author-desk";
import { closeHistory } from "@tiptap/pm/history";
import type { Editor } from "@tiptap/core";
import { useRef, useState } from "react";
import { sceneSchema } from "@/lib/layout/studio";
import { compose, formats, type Format, type Draft } from "./narrative";
import { fragmentRange, moveFragment, restyle } from "./fragment";
import type { JSONContent } from "@tiptap/core";

export function NarrativeTools({
  editor,
  scope,
  author,
  image,
}: {
  editor: Editor;
  scope?: string;
  author?: { userId: string; bookId: string; sectionId: string };
  image?: () => void;
}) {
  const storageKey = "escribiendo:fragmentos:" + scope;
  const [recoverable, setRecoverable] = useState(true);
  const [mode, setMode] = useState<"insert" | "edit">("insert");
  const [kind, setKind] = useState<Format>("letter");
  const [drafts, setDrafts] = useState<Partial<Record<Format, Draft>>>({});
  const draft = drafts[kind] ?? {};
  const labels = formats[kind];
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const enabled = () =>
    editor.isEditable &&
    !editor.isActive("table") &&
    (editor.state.selection.empty || !!fragmentRange(editor));
  function persist(next: typeof drafts, active: Format) {
    setDrafts(next);
    if (!scope) return;
    try {
      if (Object.values(next).some((d) => Object.values(d ?? {}).some(Boolean)))
        sessionStorage.setItem(storageKey, JSON.stringify({ drafts: next, active }));
      else sessionStorage.removeItem(storageKey);
      setRecoverable(true);
    } catch {
      setRecoverable(false);
    }
  }
  function open(requested?: Format) {
    setError("");
    const range = fragmentRange(editor);
    let active: Format = "letter";
    if (scope && recoverable)
      try {
        const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
        if (
          saved?.drafts &&
          Object.hasOwn(formats, saved.active) &&
          Object.entries(saved.drafts).every(
            ([key, value]) =>
              Object.hasOwn(formats, key) &&
              value &&
              typeof value === "object" &&
              Object.values(value).every((v) => typeof v === "string"),
          )
        ) {
          setDrafts(saved.drafts);
          active = saved.active;
        }
      } catch {
        setRecoverable(false);
      }
    setKind(range?.kind ?? requested ?? active);
    setMode(range ? "edit" : "insert");
    dialog.current?.showModal();
  }
  function finish(ok: boolean) {
    if (!ok) {
      setError("Elige párrafos completos o una posición válida.");
      return;
    }
    dialog.current?.close();
    editor.commands.focus();
  }
  function insert(content: JSONContent[]) {
    if (!enabled() || !editor.state.selection.empty) return;
    const fragmentId = crypto.randomUUID();
    content = content.map((n) =>
      n.type === "paragraph"
        ? {
            ...n,
            attrs: {
              ...n.attrs,
              fragmentId,
              narrative: kind,
              narrativeItalic: n.content?.[0]?.marks?.some((m) => m.type === "italic") ?? false,
            },
          }
        : n,
    );
    const { $from } = editor.state.selection;
    const tail = $from.parentOffset === $from.parent.content.size ? [{ type: "paragraph" }] : [];
    if (
      !editor
        .chain()
        .command(({ tr }) => {
          closeHistory(tr);
          return true;
        })
        .insertContent([...content, ...tail])
        .run()
    ) {
      setError("No se pudo insertar aquí. Elige otro párrafo.");
      return;
    }
    dialog.current?.close();
    if (content[0]?.type === "paragraph") persist({ ...drafts, [kind]: {} }, kind);
    editor.commands.focus();
  }
  return (
    <>
      {author && image && <AuthorDesk {...author} editor={editor} image={image} format={open} />}
      <button
        type="button"
        className="editor-toolbar__button"
        title="Formatos y separadores · Ctrl/⌘ + Alt + N"
        aria-keyshortcuts="Control+Alt+N Meta+Alt+N"
        aria-haspopup="dialog"
        disabled={!enabled()}
        data-fragment-open=""
        onClick={() => open()}
      >
        Formatos
      </button>
      {typeof document !== "undefined" &&
        createPortal(
          <div className="writing-tools">
            <dialog
              onClick={(e) => e.stopPropagation()}
              data-kind={kind}
              className="narrative-dialog"
              ref={dialog}
              aria-label="Formatos narrativos"
            >
              <div className="flex items-center justify-between">
                <strong>{mode === "edit" ? "Formato de párrafos" : "Separador de escena"}</strong>
                <button type="button" aria-label="Cerrar" onClick={() => dialog.current?.close()}>
                  ✕
                </button>
              </div>
              {mode === "insert" && (
                <div className="scene-options">
                  {sceneSchema.options.map((mark, i) => (
                    <button
                      key={mark}
                      title={
                        ["Clásico", "Editorial", "Minimalista", "Rayas", "Estrella", "Puntos"][i]
                      }
                      type="button"
                      aria-label={"Insertar separador " + mark}
                      onClick={() =>
                        insert([{ type: "horizontalRule", attrs: { sceneMark: mark } }])
                      }
                    >
                      {mark}
                    </button>
                  ))}
                </div>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (mode === "edit") {
                    finish(restyle(editor, kind));
                    return;
                  }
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
                {mode === "edit" ? (
                  <>
                    <p>
                      Se aplica a los párrafos completos. Puedes editar el texto directamente en el
                      manuscrito.
                    </p>
                    <button type="submit">Aplicar formato</button>
                    <button type="button" onClick={() => finish(restyle(editor, null))}>
                      Volver a texto normal
                    </button>
                    {editor.state.selection.empty && (
                      <div className="scene-options">
                        {(["up", "down", "copy", "delete"] as const).map((action, i) => (
                          <button
                            type="button"
                            key={action}
                            onClick={() => {
                              if (
                                action === "delete" &&
                                !window.confirm("¿Eliminar el fragmento completo?")
                              )
                                return;
                              finish(moveFragment(editor, action));
                            }}
                          >
                            {["Subir", "Bajar", "Duplicar", "Eliminar"][i]}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    {kind === "chat" && (
                      <small>
                        Escribe «Ana: Hola» en cada línea para elegir quién habla. Sin nombres, se
                        alternan los turnos.
                      </small>
                    )}
                    {(["date", "greeting", "closing", "body", "signature"] as const).map((key) => {
                      const label =
                        labels[{ date: 1, greeting: 2, body: 3, closing: 4, signature: 5 }[key]];
                      if (!label) return null;
                      const props = {
                        name: key,
                        value: draft[key] ?? "",
                        onChange: (
                          e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
                        ) => {
                          setError("");
                          persist({ ...drafts, [kind]: { ...draft, [key]: e.target.value } }, kind);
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
                              {run?.text ?? "\u00a0"}
                            </div>
                          );
                        })}
                      </section>
                    )}
                    {Object.values(draft).some(Boolean) && (
                      <div className="flex justify-between">
                        <small role="status">
                          {recoverable && scope
                            ? "Borrador en esta pestaña"
                            : "Solo en memoria. Inserta antes de recargar."}
                        </small>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm("¿Descartar este borrador?"))
                              persist({ ...drafts, [kind]: {} }, kind);
                          }}
                        >
                          Descartar
                        </button>
                      </div>
                    )}
                    <button type="submit">Insertar {labels[0].toLowerCase()}</button>
                  </>
                )}
              </form>
              {error && <p role="alert">{error}</p>}
            </dialog>
          </div>,
          document.body,
        )}
    </>
  );
}
