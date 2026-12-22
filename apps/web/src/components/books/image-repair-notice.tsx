"use client";

import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { imageSourceProblem } from "@/lib/layout/image";

export interface BrokenImage {
  pos: number;
  src: string;
  alt: string;
}

/** Imágenes de la sección que no saldrán en el libro, por tipo de arreglo. */
export function brokenImages(editor: Editor): {
  embedded: BrokenImage[];
  external: BrokenImage[];
} {
  const embedded: BrokenImage[] = [];
  const external: BrokenImage[] = [];

  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== "image") return !node.isTextblock;
    const src = String(node.attrs.src ?? "");
    const problem = imageSourceProblem(src);
    if (problem)
      (problem === "incrustada" ? embedded : external).push({
        pos,
        src,
        alt: String(node.attrs.alt ?? ""),
      });
    return false;
  });

  return { embedded, external };
}

export function ImageRepairNotice({
  editor,
  busy,
  upload,
  select,
}: {
  editor: Editor | null;
  busy: boolean;
  upload: () => void;
  select: (pos: number) => void;
}) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!current) return null;
      const { embedded, external } = brokenImages(current);
      return {
        embedded: embedded.length,
        external: external.length,
        first: external[0]?.pos ?? 0,
      };
    },
  });

  if (!state || !editor?.isEditable || state.embedded + state.external === 0) return null;

  return (
    <section
      className="alert alert-error block space-y-2"
      role="status"
      aria-label="Imágenes por revisar"
    >
      {state.embedded > 0 ? (
        <>
          <p>
            {state.embedded === 1
              ? "Una imagen está pegada dentro del texto"
              : `${state.embedded} imágenes están pegadas dentro del texto`}
            : no saldrán en el PDF y pueden impedir que el capítulo se guarde.
          </p>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={upload}>
            {busy ? "Subiendo…" : "Subirlas a la biblioteca"}
          </button>
        </>
      ) : null}
      {state.external > 0 ? (
        <>
          <p>
            {state.external === 1
              ? "Una imagen no tiene archivo o está enlazada desde otra web"
              : `${state.external} imágenes no tienen archivo o están enlazadas desde otra web`}
            . Reemplázalas por un archivo de tu equipo.
          </p>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={busy}
            onClick={() => select(state.first)}
          >
            Ir a la imagen
          </button>
        </>
      ) : null}
    </section>
  );
}
