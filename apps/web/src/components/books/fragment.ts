import { closeHistory } from "@tiptap/pm/history";
import type { Editor, JSONContent } from "@tiptap/core";
import { AllSelection, TextSelection } from "@tiptap/pm/state";
import { formats, type Format } from "./narrative";

export function fragmentRange(editor: Editor) {
  const { doc, selection: s } = editor.state;
  const all = s instanceof AllSelection;
  if (!all && (!(s instanceof TextSelection) || s.$from.depth !== 1 || s.$to.depth !== 1))
    return null;
  let start = all ? 0 : s.$from.before(),
    end = all ? doc.content.size : s.$to.after();
  const id = s.$from.parent.attrs.fragmentId;
  if (s.empty) {
    if (!id) return null;
    while (start > 0) {
      const prev = doc.resolve(start).nodeBefore;
      if (!prev || prev.attrs.fragmentId !== id) break;
      start -= prev.nodeSize;
    }
    while (end < doc.content.size) {
      const next = doc.nodeAt(end);
      if (!next || next.attrs.fragmentId !== id) break;
      end += next.nodeSize;
    }
  }
  const nodes: JSONContent[] = [];
  let valid = true;
  doc.nodesBetween(start, end, (node) => {
    if (node.type.name !== "paragraph") valid = false;
    nodes.push(node.toJSON());
    return false;
  });
  const kind = s.$from.parent.attrs.narrative;
  return valid
    ? { start, end, nodes, kind: Object.hasOwn(formats, kind) ? (kind as Format) : null }
    : null;
}

export function restyle(editor: Editor, kind: Format | null) {
  const range = fragmentRange(editor);
  if (!editor.isEditable || !range) return false;
  const { tr, schema } = editor.state;
  const fragmentId = kind ? crypto.randomUUID() : null;
  let i = 0;
  tr.doc.nodesBetween(range.start, range.end, (node, pos) => {
    const old = node.attrs;
    const center = kind === "poem" || kind === "song";
    const bookAlign =
      kind === null
        ? null
        : center
          ? "center"
          : kind === "chat" && i % 2
            ? "right"
            : kind === "press"
              ? "justify"
              : "left";
    tr.setNodeMarkup(pos, undefined, {
      ...old,
      narrative: kind,
      narrativeItalic:
        !!kind &&
        ["letter", "memory", "thought", "poem", "song", "note"].includes(kind) &&
        (!schema.marks.italic ||
          !tr.doc.rangeHasMark(pos + 1, pos + 1 + node.content.size, schema.marks.italic) ||
          old.narrativeItalic === true),
      fragmentId,
      bookAlign,
      bookIndent: kind ? 0 : null,
    });
    const italic = schema.marks.italic;
    if (italic && node.content.size) {
      const from = pos + 1,
        to = from + node.content.size;
      if (kind && ["letter", "memory", "thought", "poem", "song", "note"].includes(kind))
        tr.addMark(from, to, italic.create());
      else if (old.narrativeItalic === true) tr.removeMark(from, to, italic);
    }
    i++;
    return false;
  });
  editor.view.dispatch(closeHistory(tr).scrollIntoView());
  editor.commands.focus();
  return true;
}

export function moveFragment(editor: Editor, action: "up" | "down" | "copy" | "delete") {
  const range = fragmentRange(editor);
  if (!range?.kind || !editor.isEditable || !editor.state.selection.empty) return false;
  const { start, end } = range;
  const { tr, doc, schema } = editor.state;
  let at = start;
  const content = doc.slice(start, end).content;
  if (action === "copy") {
    const fragmentId = crypto.randomUUID();
    tr.insert(
      end,
      range.nodes.map((n) => schema.nodeFromJSON({ ...n, attrs: { ...n.attrs, fragmentId } })),
    );
    at = end;
  } else if (action === "delete") {
    tr.delete(start, end);
  } else {
    const up = action === "up";
    let edge = up ? start : end;
    const adjacent = () => (up ? doc.resolve(edge).nodeBefore : doc.resolve(edge).nodeAfter);
    const neighbor = adjacent();
    if (!neighbor) return false;
    const id = neighbor.attrs.fragmentId;
    do {
      edge += (up ? -1 : 1) * adjacent()!.nodeSize;
    } while (id && adjacent()?.attrs.fragmentId === id);
    at = up ? edge : edge - (end - start);
    tr.delete(start, end).insert(at, content);
  }
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(at + 1, tr.doc.content.size))));
  editor.view.dispatch(closeHistory(tr).scrollIntoView());
  editor.commands.focus();
  return true;
}
