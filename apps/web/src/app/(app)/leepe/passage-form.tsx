"use client";

import { useActionState, useState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { initialLibraryActionState } from "@/lib/books/action-state";
import { createSectionAction } from "@/lib/books/actions";
import { MAX_PASSAGE } from "@/lib/books/leepe";

type Destination = { id: string; title: string };

export function PassageForm({ books }: { books: Destination[] }) {
  const [state, action, pending] = useActionState(createSectionAction, initialLibraryActionState);
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("");
  const [reading, setReading] = useState(false);

  async function receive() {
    setReading(true);
    try {
      const value = await navigator.clipboard.readText();
      if (!value.trim() || value.length > MAX_PASSAGE) {
        setNotice("El portapapeles está vacío o supera el límite de 28 000 caracteres.");
        return;
      }
      setText(value);
      setNotice("Revisa la cita y la nota antes de crear el capítulo.");
    } catch {
      setNotice("El navegador no permitió leer el portapapeles. Pega el texto en el campo.");
    } finally {
      setReading(false);
    }
  }

  return (
    <form action={action} className="mt-6 grid gap-5">
      <input type="hidden" name="type" value="CHAPTER" />
      <button
        type="button"
        className="btn btn-secondary"
        disabled={reading || pending || !!text}
        onClick={receive}
      >
        Leer cita del portapapeles
      </button>
      <p role="status">{notice}</p>
      <label>
        Texto de Lee.pe
        <textarea
          required
          className="block w-full rounded border p-3"
          name="leepePassage"
          rows={9}
          maxLength={MAX_PASSAGE}
          value={text}
          readOnly={reading || pending}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <label>
        Libro de destino
        <select name="bookId" className="block w-full rounded border p-3" required defaultValue="">
          <option value="">Selecciona un libro</option>
          {books.map((book) => (
            <option key={book.id} value={book.id}>
              {book.title}
            </option>
          ))}
        </select>
      </label>
      <label>
        Título del capítulo
        <input
          name="title"
          className="block w-full rounded border p-3"
          required
          maxLength={300}
          defaultValue="Apuntes de lectura"
        />
      </label>
      <FormMessage state={state} />
      <SubmitButton
        label="Crear capítulo y abrir el editor"
        pendingLabel="Guardando…"
        disabled={pending || reading || !text.trim()}
      />
    </form>
  );
}
