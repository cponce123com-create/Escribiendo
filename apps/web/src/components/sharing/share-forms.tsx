"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { TextField } from "@/components/forms/text-field";
import { initialActionState } from "@/lib/action-state";
import {
  createShareLinkAction,
  revokeShareLinkAction,
  type ShareActionState,
} from "@/lib/sharing/actions";

/** El enlace se enseña una sola vez: el estudio solo guarda su huella. */
function NewLink({ path }: { path: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const url = `${window.location.origin}${path}`;

  return (
    <div className="rounded-lg border border-accent/40 bg-accent/5 p-4">
      <label className="field-label" htmlFor="new-share-link">
        Copia el enlace ahora: no se vuelve a mostrar
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          id="new-share-link"
          className="field-input min-w-0 flex-1"
          readOnly
          value={url}
          onFocus={(event) => event.currentTarget.select()}
        />
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            navigator.clipboard.writeText(url).then(
              () => setCopied(true),
              () => setCopied(false),
            );
          }}
        >
          Copiar enlace
        </button>
      </div>
      <p className="mt-2 text-sm text-ink-soft" role="status">
        {copied === true
          ? "Copiado. Pégalo en WhatsApp o en un correo."
          : copied === false
            ? "No se pudo copiar. Selecciona el texto y cópialo a mano."
            : ""}
      </p>
    </div>
  );
}

interface ShareableSection {
  id: string;
  title: string;
}

/**
 * Campos del enlace.
 *
 * No se envía con `action`: React vacía entonces el formulario y la opción
 * volvería sola a «libro entero», aun después de un error.
 */
function ShareFields({
  bookId,
  sections,
  pending,
  send,
}: {
  bookId: string;
  sections: readonly ShareableSection[];
  pending: boolean;
  send: (data: FormData) => void;
}) {
  const [scope, setScope] = useState<"book" | "sections">("book");
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => send(data));
  };

  return (
    <form className="space-y-5" onSubmit={submit}>
      <input type="hidden" name="bookId" value={bookId} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          name="label"
          label="Para quién es"
          placeholder="Mi hermana Rosa"
          autoComplete="off"
        />
        <div>
          <label className="field-label" htmlFor="share-days">
            Caduca en
          </label>
          <select id="share-days" name="days" className="field-input" defaultValue="30">
            <option value="7">7 días</option>
            <option value="30">30 días</option>
            <option value="90">90 días</option>
          </select>
        </div>
      </div>
      <fieldset className="space-y-2 text-sm">
        <legend className="field-label">Qué puede leer</legend>
        <label className="flex items-center gap-3 py-1">
          <input
            type="radio"
            name="scope"
            value="book"
            checked={scope === "book"}
            onChange={() => setScope("book")}
          />
          El libro entero, también lo que escribas después
        </label>
        <label className="flex items-center gap-3 py-1">
          <input
            type="radio"
            name="scope"
            value="sections"
            checked={scope === "sections"}
            onChange={() => setScope("sections")}
          />
          Solo algunos capítulos
        </label>
        {scope === "sections" && (
          <div className="max-h-72 space-y-1 overflow-y-auto rounded-lg border border-line p-3">
            {sections.map((section) => (
              <label key={section.id} className="flex items-center gap-3 py-1">
                <input type="checkbox" name="section" value={section.id} />
                {section.title || "Sección sin título"}
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Creando…" : "Crear enlace"}
      </button>
    </form>
  );
}

export function CreateShareForm({
  bookId,
  sections,
}: {
  bookId: string;
  sections: readonly ShareableSection[];
}) {
  const [state, send, pending] = useActionState<ShareActionState, FormData>(
    createShareLinkAction,
    initialActionState,
  );

  return (
    <div className="space-y-5">
      <FormMessage state={state} />
      {state.sharePath ? <NewLink key={state.sharePath} path={state.sharePath} /> : null}
      {/* Cada enlace creado deja el formulario limpio para el siguiente. */}
      <ShareFields
        key={`fields-${state.sharePath ?? ""}`}
        bookId={bookId}
        sections={sections}
        pending={pending}
        send={send}
      />
    </div>
  );
}

export function RevokeShareForm({ id, label }: { id: string; label: string }) {
  const [state, action] = useActionState(revokeShareLinkAction, initialActionState);

  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        className="btn btn-ghost btn-sm"
        aria-label={`Anular el enlace de ${label}`}
      >
        Anular
      </button>
      {state.status === "error" ? <FormMessage state={state} /> : null}
    </form>
  );
}
