import { useEffect } from "react";
import type { Editor } from "@tiptap/react";
export function useManuscriptPosition(
  editor: Editor | null,
  ready: boolean,
  user: string,
  book: string,
  section: string,
) {
  useEffect(() => {
    if (!editor || !ready) return;
    const key = "writing:" + user + ":" + book;
    try {
      localStorage.setItem(key, section);
      const pos = Number(localStorage.getItem(key + ":" + section));
      if (
        Number.isSafeInteger(pos) &&
        pos > 0 &&
        pos < editor.state.doc.content.size &&
        !editor.isFocused &&
        !location.search &&
        !location.hash
      ) {
        editor.commands.setTextSelection(pos);
        editor.commands.scrollIntoView();
      }
    } catch {
      /* Almacenamiento no disponible */
    }
    function remember() {
      if (!editor || editor.isDestroyed) return;
      try {
        localStorage.setItem(key + ":" + section, String(editor.state.selection.head));
      } catch {
        /* Privado */
      }
    }
    editor.on("selectionUpdate", remember);
    return () => {
      editor.off("selectionUpdate", remember);
    };
  }, [editor, ready, user, book, section]);
}
