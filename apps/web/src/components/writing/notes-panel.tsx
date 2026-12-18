"use client";

import { useActionState, useState, useTransition } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { TextField } from "@/components/forms/text-field";
import {
  createNoteAction,
  deleteNoteAction,
  toggleNotePinAction,
  updateNoteAction,
} from "@/lib/writing/actions";
import { initialActionState } from "@/lib/action-state";
import type { NoteSummary } from "@/lib/writing/notes";
import { formatDateTime } from "@/lib/ui/format";
import { ConfirmButton } from "@/components/forms/confirm-button";

interface NotesPanelProps {
  bookId: string;
  sections: Array<{ id: string; title: string }>;
  notes: NoteSummary[];
}

/**
 * Notas privadas del libro.
 *
 * Solo las ve su autora. Cada nota puede anclarse a una sección, para
 * poder dejar un apunte al lado del texto que está en marcha.
 *
 * El estado de las acciones de cada nota vive en el panel, no en la
 * tarjeta: al borrar una nota la tarjeta desaparece, y un mensaje que
 * quedara dentro de ella se perdería con ella.
 */
export function NotesPanel({ bookId, sections, notes }: NotesPanelProps) {
  const [createState, createAction] = useActionState(createNoteAction, initialActionState);
  const [deleteState, deleteAction] = useActionState(deleteNoteAction, initialActionState);
  const [pinState, pinAction] = useActionState(toggleNotePinAction, initialActionState);

  return (
    <div className="space-y-6">
      <FormMessage state={createState} />
      <FormMessage state={deleteState} />
      <FormMessage state={pinState} />

      <ul className="space-y-3">
        {notes.map((note) => (
          <NoteCard key={note.id} note={note} pinAction={pinAction} deleteAction={deleteAction} />
        ))}
      </ul>

      <section className="panel p-6" aria-label="Nueva nota">
        <h3 className="font-serif text-xl text-ink">Nueva nota</h3>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          Es privada: solo tú la ves. No se comparte con el resto del estudio.
        </p>

        <form action={createAction} className="mt-5 space-y-5">
          <input type="hidden" name="bookId" value={bookId} />

          <TextField
            name="title"
            label="Título de la nota"
            placeholder="Pendiente: revisar el cierre del capítulo 3"
            error={createState.fieldErrors?.title}
          />

          {sections.length > 0 ? (
            <div>
              <label className="field-label" htmlFor="note-section">
                Anclar en una sección
              </label>
              <select id="note-section" name="sectionId" className="field-input" defaultValue="">
                <option value="">Sin anclar</option>
                {sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.title}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div>
            <label className="field-label" htmlFor="note-content">
              Contenido
            </label>
            <textarea
              id="note-content"
              name="content"
              className="field-input min-h-28"
              placeholder="Tu apunte de trabajo."
              aria-describedby="note-content-hint"
            />
            <p className="field-hint" id="note-content-hint">
              {createState.fieldErrors?.content ?? "Se guarda al confirmar."}
            </p>
          </div>

          <SubmitButton label="Guardar nota" pendingLabel="Guardando…" />
        </form>
      </section>
    </div>
  );
}

/** Una nota: se lee y, al pulsar «Editar», se cambia en el mismo sitio. */
function NoteCard({
  note,
  pinAction,
  deleteAction,
}: {
  note: NoteSummary;
  pinAction: (payload: FormData) => void;
  deleteAction: (payload: FormData) => void;
}) {
  const [editing, setEditing] = useState(false);

  if (editing) return <NoteEditor note={note} onClose={() => setEditing(false)} />;

  return (
    <li id={`note-${note.id}`} className="panel note-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-serif text-lg text-ink">
            {note.isPinned ? <span aria-label="Fijada">📌 </span> : null}
            {note.title}
          </h3>
          {note.sectionTitle ? (
            <p className="mt-1 text-xs text-ink-muted">Anclada en «{note.sectionTitle}»</p>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>
            Editar
          </button>
          <PinButton note={note} action={pinAction} />
          <DeleteButton note={note} action={deleteAction} />
        </div>
      </div>

      <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink-soft">
        {note.content}
      </p>
      <p className="mt-3 text-xs text-ink-muted">Actualizada el {formatDateTime(note.updatedAt)}</p>
    </li>
  );
}

/**
 * Edición de una nota.
 *
 * Recuerda la versión que se abrió: si la nota cambió en otra pestaña, el
 * servidor rechaza el guardado y el texto sigue aquí para copiarlo.
 */
function NoteEditor({ note, onClose }: { note: NoteSummary; onClose: () => void }) {
  const [openedAt] = useState(() => note.updatedAt.toISOString());
  const [title, setTitle] = useState(note.title);
  const [content, setContent] = useState(note.content);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const save = (): void => {
    const data = new FormData();
    data.set("noteId", note.id);
    data.set("updatedAt", openedAt);
    data.set("title", title);
    data.set("content", content);
    setError("");
    startTransition(async () => {
      const result = await updateNoteAction(initialActionState, data);
      if (result.status === "success") onClose();
      else setError(result.message ?? "No se ha podido guardar la nota.");
    });
  };

  return (
    <li id={`note-${note.id}`} className="panel note-card p-5">
      <form
        className="space-y-4"
        aria-label={`Editar la nota «${note.title}»`}
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <div>
          <label className="field-label" htmlFor={`note-title-${note.id}`}>
            Título
          </label>
          <input
            id={`note-title-${note.id}`}
            className="field-input"
            value={title}
            maxLength={200}
            required
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <div>
          <label className="field-label" htmlFor={`note-text-${note.id}`}>
            Texto
          </label>
          <textarea
            id={`note-text-${note.id}`}
            className="field-input min-h-28"
            value={content}
            maxLength={20_000}
            required
            onChange={(event) => setContent(event.target.value)}
          />
        </div>
        {error ? (
          <p className="alert alert-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary btn-sm" disabled={pending}>
            {pending ? "Guardando…" : "Guardar cambios"}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={pending}
            onClick={onClose}
          >
            Cancelar
          </button>
        </div>
      </form>
    </li>
  );
}

function PinButton({ note, action }: { note: NoteSummary; action: (payload: FormData) => void }) {
  return (
    <form action={action}>
      <input type="hidden" name="noteId" value={note.id} />
      <button
        type="submit"
        className="btn btn-ghost btn-sm"
        title={note.isPinned ? "Desfijar" : "Fijar"}
      >
        {note.isPinned ? "Desfijar" : "Fijar"}
      </button>
    </form>
  );
}

function DeleteButton({
  note,
  action,
}: {
  note: NoteSummary;
  action: (payload: FormData) => void;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="noteId" value={note.id} />
      <ConfirmButton
        className="btn btn-ghost btn-sm"
        label="Eliminar"
        confirmLabel="Sí, eliminar"
        description="Eliminar la nota de trabajo"
      />
    </form>
  );
}
