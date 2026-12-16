import { Extension, InputRule } from "@tiptap/core";

/** Sustituye lo tecleado por su signo, sin arrastrar el formato del párrafo. */
function replaceWith(find: RegExp, text: string): InputRule {
  return new InputRule({
    find,
    handler: ({ state, range, match }) => {
      const typed = match[1] ?? match[0];
      state.tr.insertText(text, range.to - typed.length, range.to);
    },
  });
}

/**
 * Signos de la narrativa en español mientras se escribe.
 *
 * - `- ` al empezar un párrafo abre un diálogo con raya. El editor lo
 *   convertía en una lista, que casi nunca es lo que quiere quien escribe una
 *   novela; para una lista están `* ` y el botón de la barra.
 * - `--` es una raya, `...` son puntos suspensivos y `<<` `>>` son comillas
 *   latinas.
 *
 * Deshacer (Ctrl+Z) devuelve lo que se había tecleado.
 */
export const SpanishTypography = Extension.create({
  name: "spanishTypography",
  // Antes que las listas, que también reaccionan a «- ».
  priority: 1_000,
  addInputRules() {
    return [
      new InputRule({
        find: /^-\s$/u,
        handler: ({ state, range }) => {
          // Dentro de una lista, «- » conserva su significado.
          if (state.selection.$from.depth > 1) return null;
          state.tr.insertText("—", range.from, range.to);
        },
      }),
      replaceWith(/(?:^|[^-])(--)$/u, "—"),
      replaceWith(/(\.\.\.)$/u, "…"),
      replaceWith(/(<<)$/u, "«"),
      replaceWith(/(>>)$/u, "»"),
    ];
  },
});
