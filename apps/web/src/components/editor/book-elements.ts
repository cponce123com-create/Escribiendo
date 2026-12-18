import { Node, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";

// Una tabla sigue siendo texto editable en el documento, también sin conexión.
export const tableNodes = [
  Node.create({
    name: "table",
    group: "block",
    content: "tableRow+",
    isolating: true,
    parseHTML: () => [{ tag: "table" }],
    renderHTML: () => ["table", ["tbody", 0]],
  }),
  Node.create({
    name: "tableRow",
    content: "(tableHeader | tableCell)+",
    parseHTML: () => [{ tag: "tr" }],
    renderHTML: () => ["tr", 0],
  }),
  ...(["tableHeader", "tableCell"] as const).map((name) => {
    const tag = name === "tableHeader" ? "th" : "td";
    return Node.create({
      name,
      content: "paragraph+",
      isolating: true,
      parseHTML: () => [{ tag }],
      renderHTML: () => [tag, 0],
    });
  }),
];
export function newTable(rows: number, columns: number) {
  return {
    type: "table",
    content: Array.from({ length: rows }, (_, i) => ({
      type: "tableRow",
      content: Array.from({ length: columns }, () => ({
        type: i === 0 ? "tableHeader" : "tableCell",
        content: [{ type: "paragraph" }],
      })),
    })),
  };
}
export function growTable(editor: Editor, column: boolean) {
  const { selection, schema, tr } = editor.state;
  const pos = selection.$from;
  for (let d = pos.depth; d > 0; d--) {
    const table = pos.node(d);
    if (table.type.name !== "table") continue;
    const row = table.lastChild;
    if (!row) return;
    const cell = (type: string) => schema.nodes[type]!.createAndFill() as PMNode;
    if (column) {
      let end = pos.end(d);
      for (let i = table.childCount - 1; i >= 0; i--) {
        const current = table.child(i);
        tr.insert(end - 1, cell(current.lastChild?.type.name ?? "tableCell"));
        end -= current.nodeSize;
      }
    } else
      tr.insert(
        pos.end(d),
        schema.nodes.tableRow!.create(
          null,
          Array.from({ length: row.childCount }, () => cell("tableCell")),
        ),
      );
    editor.view.dispatch(tr);
    editor.commands.focus();
    return;
  }
}
export const styles = {
  verse: { label: "Poesía", bookAlign: "center", italic: true },
  letter: { label: "Carta", bookAlign: "left", italic: true },
  diary: { label: "Diario", bookAlign: "left", italic: false },
  message: { label: "Mensaje", bookAlign: "right", italic: false },
  epigraph: { label: "Epígrafe", bookAlign: "right", italic: true },
  quote: { label: "Cita destacada", bookAlign: "center", italic: false },
};
