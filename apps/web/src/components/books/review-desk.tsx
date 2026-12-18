"use client";
import { useRef, useEffect, useMemo, useState } from "react";
import type { Editor } from "@tiptap/core";
import type { Node as Doc } from "@tiptap/pm/model";
import { closeHistory } from "@tiptap/pm/history";
import { createNoteAction } from "@/lib/writing/actions";
import { diffWords } from "@escribiendo/book-schema";
import { changes, locate, type Change } from "@/lib/editor/review-blocks";
import { deskComments, deskDocument, deskHistory } from "@/lib/editor/desk-actions";
import {
  createCommentAction,
  resolveCommentAction,
  reopenCommentAction,
} from "@/lib/review/actions";
import { assignCommentAction } from "@/lib/team/assignments";
import { initialActionState } from "@/lib/action-state";

type Context = { editor: Editor; bookId: string; sectionId: string; close: () => void };
export function ReviewDesk({
  editor,
  bookId,
  sectionId,
  base,
  setBase,
  close,
}: Context & { base: Doc; setBase: (doc: Doc) => void }) {
  const [versions, setVersions] = useState<Awaited<ReturnType<typeof deskHistory>>>([]);
  const [current, setCurrent] = useState(() => editor.state.doc);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, say] = useState("");
  const [mode, setMode] = useState("sesión");
  useEffect(() => {
    let live = true;
    const changed = () => setCurrent(editor.state.doc);
    editor.on("update", changed);
    void deskHistory(bookId, sectionId)
      .then((v) => {
        if (live) setVersions(v);
      })
      .catch(() => {
        if (live) say("Historial sin conexión. Puedes comparar los cambios de esta sesión.");
      });
    return () => {
      live = false;
      editor.off("update", changed);
    };
  }, [bookId, sectionId, editor]);
  const edits = useMemo(() => changes(base, current), [base, current]);
  const pos = Math.min(index, edits.length - 1);
  const item = edits[pos];
  const a = item ? base.textBetween(item.oldStart, item.oldEnd, "\n", "[Elemento]") : "";
  const b = item ? current.textBetween(item.start, item.end, "\n", "[Elemento]") : "";
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function archive() {
    const form = new FormData();
    form.set("bookId", bookId);
    form.set("sectionId", sectionId);
    form.set("title", "Descarte · " + a.slice(0, 64));
    form.set("content", a);
    setBusy(true);
    try {
      const result = await createNoteAction(initialActionState, form);
      say(result.message ?? "");
    } catch {
      say("No se confirmó el guardado. Comprueba tus notas.");
    } finally {
      setBusy(false);
    }
  }
  async function load(id: string) {
    setBusy(true);
    say("");
    try {
      const json = await deskDocument(bookId, sectionId, id);
      const doc = editor.schema.nodeFromJSON(json);
      doc.check();
      doc.descendants((n) => {
        if (
          n.type.name === "image" &&
          !/^https:\/\/res\.cloudinary\.com\//iu.test(String(n.attrs.src))
        )
          throw Error();
      });
      if (editor.isDestroyed || !mounted.current) return;
      setBase(doc);
      setMode("v" + versions.find((v) => v.id === id)?.version);
      setIndex(0);
    } catch {
      say("No se pudo abrir esa revisión. El manuscrito sigue intacto.");
    } finally {
      setBusy(false);
    }
  }
  function decide(accept: boolean, c?: Change) {
    if (busy || editor.isDestroyed || !editor.isEditable || editor.state.doc !== current) {
      say("El texto cambió. Revisa de nuevo.");
      return;
    }
    if (accept) {
      setBase(c ? base.replace(c.oldStart, c.oldEnd, current.slice(c.start, c.end)) : current);
      say("Se conserva el texto actual en la comparación de esta sesión.");
      return;
    }
    if (
      (!c ||
        base.content.cut(c.oldStart, c.oldEnd).childCount > 1 ||
        current.content.cut(c.start, c.end).childCount > 1) &&
      !window.confirm(
        "¿Recuperar estos bloques y reemplazar los cambios actuales? Podrás deshacerlo.",
      )
    )
      return;
    try {
      const tr = closeHistory(editor.state.tr).replace(
        c?.start ?? 0,
        c?.end ?? current.content.size,
        base.slice(c?.oldStart ?? 0, c?.oldEnd ?? base.content.size),
      );
      tr.doc.check();
      editor.view.dispatch(tr);
      editor.view.dispatch(closeHistory(editor.state.tr));
      say("Restaurado en el editor. Puedes deshacerlo.");
    } catch {
      say("No se pudo aplicar el cambio con este formato.");
    }
  }
  return (
    <>
      <label>
        Comparar con una versión guardada
        <select
          aria-label="Versión de referencia"
          value=""
          disabled={busy}
          onChange={(e) => {
            if (e.target.value) void load(e.target.value);
          }}
        >
          <option value="">Elegir versión…</option>
          {versions.map((v) => (
            <option key={v.id} value={v.id}>
              v{v.version} · {v.createdBy.name} · {new Date(v.createdAt).toLocaleString("es-PE")}
            </option>
          ))}
        </select>
      </label>
      <p>
        Referencia de {mode}. Aceptar conserva el borrador y actualiza solo esta comparación.
        Rechazar modifica el manuscrito.
      </p>
      <p role="status">{busy ? "Cargando versión…" : message}</p>
      {item ? (
        <fieldset disabled={busy}>
          <header>
            <button type="button" disabled={pos <= 0} onClick={() => setIndex(pos - 1)}>
              ← Anterior
            </button>
            <b>
              {pos + 1} de {edits.length}
            </b>
            <button
              type="button"
              disabled={pos === edits.length - 1}
              onClick={() => setIndex(pos + 1)}
            >
              Siguiente →
            </button>
          </header>
          <div className="desk-grid">
            {[
              ["Referencia", a],
              ["Actual", b],
            ].map(([title, value]) => (
              <article key={title}>
                <strong>{title}</strong>
                <div className="proof-text">{value || "Sin texto"}</div>
              </article>
            ))}
          </div>
          <div className="proof-text">
            {a === b
              ? "Cambió el formato o un elemento sin texto."
              : diffWords(a, b).map((part, i) =>
                  part.type === "delete" ? (
                    <del key={i}>{part.text}</del>
                  ) : part.type === "insert" ? (
                    <ins key={i}>{part.text}</ins>
                  ) : (
                    part.text
                  ),
                )}
          </div>
          <header>
            <button type="button" onClick={() => decide(true, item)}>
              Aceptar cambio
            </button>
            <button type="button" onClick={() => decide(false, item)}>
              Rechazar cambio
            </button>
            <button
              type="button"
              onClick={() => {
                close();
                editor
                  .chain()
                  .focus()
                  .setTextSelection(Math.min(item.start + 1, current.content.size))
                  .scrollIntoView()
                  .run();
              }}
            >
              Ir al texto
            </button>
          </header>
          {a.trim() && a !== b && a.length <= 20000 && (
            <button type="button" onClick={() => void archive()}>
              Guardar texto anterior en mis descartes
            </button>
          )}
          <details>
            <summary>Todos los cambios</summary>
            <button type="button" onClick={() => decide(true)}>
              Aceptar todos
            </button>
            <button type="button" onClick={() => decide(false)}>
              Rechazar todos
            </button>
          </details>
        </fieldset>
      ) : (
        <p>Sin diferencias con la referencia.</p>
      )}
    </>
  );
}

export function CommentsDesk({ editor, bookId, sectionId, close }: Context) {
  const [data, setData] = useState<Awaited<ReturnType<typeof deskComments>>>();
  const [status, say] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, write] = useState("");
  const [reply, setReply] = useState("");
  const [onlyOpen, filter] = useState(true);
  const { from, to, $from, $to } = editor.state.selection;
  const quote =
    $from.sameParent($to) && to - from <= 1000 && (from !== 0 || editor.state.doc.childCount === 1)
      ? editor.state.doc.textBetween(from, to, "", "\uFFFC")
      : "";
  useEffect(() => {
    let live = true;
    void deskComments(bookId, sectionId)
      .then((v) => {
        if (live) setData(v);
      })
      .catch(() => {
        if (live) say("No se pudieron cargar los comentarios.");
      });
    return () => {
      live = false;
    };
  }, [bookId, sectionId]);
  async function send(action: typeof createCommentAction, values: Record<string, string>) {
    const form = new FormData();
    Object.entries(values).forEach(([k, v]) => form.set(k, v));
    setBusy(true);
    try {
      const result = await action(initialActionState, form);
      say(result.message ?? "");
      if (result.status === "success") {
        if (action === createCommentAction) {
          write("");
          setReply("");
        }
        try {
          setData(await deskComments(bookId, sectionId));
        } catch {
          say("Cambio guardado. Vuelve a abrir el panel para actualizarlo.");
        }
      }
    } catch {
      say("No se confirmó el cambio. Verifica los comentarios antes de repetirlo.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset disabled={busy}>
      <p>
        Visible para el equipo. Selecciona hasta 1000 caracteres de un párrafo para vincular una
        cita.
      </p>
      {quote && <blockquote>{quote}</blockquote>}
      {reply && (
        <button type="button" onClick={() => setReply("")}>
          {reply} ×
        </button>
      )}
      <label>
        Comentario editorial
        <textarea maxLength={8500} value={draft} onChange={(e) => write(e.target.value)} />
      </label>
      <button
        type="button"
        disabled={!draft.trim()}
        onClick={() =>
          void send(createCommentAction, {
            bookId,
            sectionId,
            body: (quote ? "«" + quote + "»\n" : "") + (reply ? reply + "\n" : "") + draft.trim(),
          })
        }
      >
        Publicar comentario
      </button>
      <p role="status">{status}</p>
      <label>
        <input type="checkbox" checked={onlyOpen} onChange={(e) => filter(e.target.checked)} /> Solo
        pendientes
      </label>
      {data?.comments
        .filter((c) => !onlyOpen || c.status === "OPEN")
        .map((c) => {
          const anchor = /^«(.{1,1000}?)»\s/u.exec(c.body)?.[1];
          const range = anchor ? locate(editor.state.doc, anchor) : null;
          return (
            <article key={c.id}>
              <strong>
                {c.author.name} · {c.status === "OPEN" ? "Pendiente" : "Resuelto"}
              </strong>
              <div className="proof-text">{c.body}</div>
              {anchor &&
                (range ? (
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      editor.chain().focus().setTextSelection(range).scrollIntoView().run();
                    }}
                  >
                    Ir a la cita
                  </button>
                ) : (
                  <p>Cita modificada o repetida. Revisa el texto.</p>
                ))}
              <button
                type="button"
                onClick={() =>
                  setReply("En respuesta a " + c.author.name + " · " + c.body.slice(0, 80))
                }
              >
                Responder
              </button>
              <button
                type="button"
                onClick={() =>
                  void send(c.status === "OPEN" ? resolveCommentAction : reopenCommentAction, {
                    commentId: c.id,
                  })
                }
              >
                {c.status === "OPEN" ? "Resolver" : "Reabrir"}
              </button>
              <label>
                Responsable
                <select
                  value={c.assigneeId ?? ""}
                  onChange={(e) =>
                    void send(assignCommentAction, { commentId: c.id, assigneeId: e.target.value })
                  }
                >
                  <option value="" disabled>
                    Asignar…
                  </option>
                  {data.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
            </article>
          );
        })}
      <a href={"/books/" + bookId + "/review"} target="_blank" rel="noreferrer">
        Ver pendientes del libro ↗
      </a>
    </fieldset>
  );
}
