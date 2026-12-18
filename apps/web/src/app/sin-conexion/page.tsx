"use client";
import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { parseTiptapDocument } from "@escribiendo/book-schema";
import { manuscriptExtensions } from "@/components/books/manuscript-extensions";
import {
  listCopies,
  persist,
  removeCopy,
  unlock,
  type Envelope,
  type Copy,
} from "@/lib/editor/offline-copy";
import { draftWriterKey, saveDraft } from "@/lib/editor/drafts";

type Session = { record: Envelope; copy: Copy; key: CryptoKey };
export default function OfflinePage() {
  const [copies, list] = useState<Envelope[]>([]),
    [message, status] = useState("Buscando copias…"),
    [session, open] = useState<Session | null>(null);
  useEffect(() => {
    void listCopies()
      .then((rows) => {
        list(rows);
        status(
          rows.length
            ? "Abre una copia con su clave local."
            : "No hay copias. Con internet, abre la vista de escritura y elige Sin conexión.",
        );
      })
      .catch(() => status("Almacenamiento local no disponible."));
  }, []);
  return (
    <main id="offline-shell" className="mx-auto max-w-4xl p-4 space-y-4">
      <header className="flex flex-wrap justify-between gap-3">
        <strong>ESCRIBIENDO</strong>
        <span>Edición local</span>
      </header>
      {session ? (
        <LocalEditor session={session} />
      ) : (
        <>
          <h1 className="font-serif text-3xl">Mis copias sin conexión</h1>
          <p role="status">{message}</p>
          {copies.map((record, i) => (
            <form
              key={record.id}
              className="panel flex flex-wrap gap-3 p-4 items-end"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const { key, copy } = await unlock(
                    record,
                    String(new FormData(e.currentTarget).get("pass")),
                  );
                  parseTiptapDocument(copy.doc);
                  open({ record, key, copy });
                } catch {
                  status("Clave incorrecta o copia dañada.");
                }
              }}
            >
              <label>
                Copia {copies.length - i} · {new Date(record.updated).toLocaleString("es-PE")}
                <input
                  className="field-input"
                  type="password"
                  required
                  name="pass"
                  placeholder="Clave local"
                  autoComplete="off"
                />
              </label>
              <button className="btn btn-primary" type="submit">
                Abrir copia
              </button>
            </form>
          ))}
        </>
      )}
    </main>
  );
}

function LocalEditor({ session }: { session: Session }) {
  const { record, copy, key } = session;
  const revision = useRef(record.revision),
    pending = useRef(false),
    queue = useRef(Promise.resolve()),
    counter = useRef(0);
  const [message, status] = useState("Copia local"),
    [busy, block] = useState(false);
  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      if (pending.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  const editor = useEditor({
    extensions: manuscriptExtensions,
    content: copy.doc,
    immediatelyRender: false,
    editorProps: {
      attributes: { "aria-label": "Texto sin conexión", role: "textbox" },
      handlePaste: (view, event) => {
        const text = event.clipboardData?.getData("text/plain");
        if (text) view.dispatch(view.state.tr.insertText(text));
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      pending.current = true;
      status("Guardando en este equipo…");
      const n = ++counter.current;
      queue.current = queue.current
        .then(async () => {
          if (n !== counter.current || ed.isDestroyed) return;
          await persist(
            record.id,
            revision.current,
            { ...copy, doc: ed.getJSON() },
            key,
            record.salt,
          );
          revision.current++;
          if (n === counter.current) {
            pending.current = false;
            status("Guardado en este equipo");
          }
        })
        .catch(() =>
          status(
            "No se pudo guardar. Puede haber otra pestaña abierta. Descarga un respaldo antes de salir.",
          ),
        );
    },
  });
  return (
    <>
      <h1 className="font-serif text-3xl">{copy.title}</h1>
      <div className="sticky top-0 z-10 flex flex-wrap gap-2 bg-surface p-2">
        {(["toggleBold", "toggleItalic", "undo", "redo"] as const).map((cmd, i) => (
          <button
            type="button"
            className="btn btn-secondary"
            key={cmd}
            onClick={() => editor?.chain().focus()[cmd]().run()}
          >
            {["Negrita", "Cursiva", "Deshacer", "Rehacer"][i]}
          </button>
        ))}
        <span role="status">{message}</span>
      </div>
      <div className="panel manuscript-editor p-5">
        <EditorContent editor={editor} />
      </div>
      <p>
        Las imágenes externas pueden quedar ocultas. Al volver a internet, lleva el borrador a la
        cuenta original para sincronizarlo o comparar versiones.
      </p>
      <div className="flex flex-wrap gap-3">
        <button
          className="btn btn-primary"
          disabled={!editor || busy}
          onClick={async () => {
            if (!editor || pending.current || !navigator.onLine) {
              status("Espera al guardado y comprueba tu conexión.");
              return;
            }
            if (
              !confirm(
                "¿Pasar los cambios al editor conectado? Se creará un borrador local para sincronizar con tu cuenta.",
              )
            )
              return;
            block(true);
            editor.setEditable(false, false);
            try {
              const { userId, bookId, sectionId, version } = copy;
              const writerId = crypto.randomUUID();
              const content = JSON.stringify(parseTiptapDocument(editor.getJSON()));
              if (
                !(await saveDraft({
                  userId,
                  bookId,
                  sectionId,
                  writerId,
                  key: draftWriterKey(userId, bookId, sectionId, writerId),
                  baseVersion: version,
                  serverVersion: version,
                  localVersion: 1,
                  content,
                  updatedAt: new Date().toISOString(),
                  syncState: "local",
                }))
              )
                throw Error();
              // Recarga completa para reabrir IndexedDB incluso con la ruta virtual del service worker.
              // eslint-disable-next-line @next/next/no-location-assign-relative-destination
              location.assign(
                "/books/" +
                  encodeURIComponent(bookId) +
                  "/sections/" +
                  encodeURIComponent(sectionId),
              );
            } catch {
              editor.setEditable(true, false);
              block(false);
              status("No se pudo transferir. Descarga un respaldo.");
            }
          }}
        >
          Llevar al editor
        </button>
        <button
          className="btn btn-secondary"
          disabled={!editor}
          onClick={() => {
            const a = document.createElement("a");
            a.href = URL.createObjectURL(
              new Blob([JSON.stringify(editor?.getJSON())], { type: "application/json" }),
            );
            a.download = "respaldo-local.json";
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 30000);
          }}
        >
          Descargar respaldo JSON
        </button>
        <a className="btn btn-secondary" href="/sin-conexion">
          Cerrar copia
        </a>
        <button
          className="btn btn-ghost"
          disabled={busy}
          onClick={async () => {
            if (
              !pending.current &&
              confirm(
                "¿Eliminar esta copia local y sus cambios sin transferir? Esta acción es irreversible.",
              )
            ) {
              try {
                await removeCopy(record.id, revision.current);
                // Recarga completa para reabrir IndexedDB incluso con la ruta virtual del service worker.
                // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                location.assign("/sin-conexion");
              } catch {
                status("No se pudo eliminar la copia.");
              }
            }
          }}
        >
          Eliminar copia local
        </button>
      </div>
    </>
  );
}
