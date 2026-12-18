import { parseTiptapDocument } from "@escribiendo/book-schema";
import type { Editor } from "@tiptap/core";

export async function restoreBackup(editor: Editor, file: File) {
  const original = editor.state.doc;
  if (file.size > 16 * 1024 * 1024) throw new Error("El respaldo supera los 16 MB.");
  const doc = parseTiptapDocument(JSON.parse(await file.text()));
  const validated = editor.schema.nodeFromJSON(doc);
  validated.check();
  validated.descendants((n) => {
    if (n.type.name === "image" && !/^https:\/\/res\.cloudinary\.com\//i.test(String(n.attrs.src)))
      throw new Error("Hay imágenes externas en el respaldo.");
  });
  if (editor.isDestroyed || !editor.isEditable || original !== editor.state.doc)
    throw new Error("El texto cambió mientras se leía el archivo. Inténtalo otra vez.");
  if (
    !window.confirm(
      "¿Restaurar esta sección desde " +
        file.name +
        "? Se reemplazará el contenido actual. Podrás deshacerlo con Ctrl + Z.",
    )
  )
    return false;
  return editor
    .chain()
    .focus()
    .setContent(validated, { emitUpdate: true, errorOnInvalidContent: true })
    .run();
}
