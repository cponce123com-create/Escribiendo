import { editorialOrder } from "./reading-order";
type Row = { id: string; type: string; parentId: string | null; sortOrder: number; title: string };
export function releasePart(rows: Row[], id: string) {
  const ordered = editorialOrder(rows);
  const part = ordered.find((r) => r.id === id);
  if (!part || part.type !== "PART" || part.parentId) throw new Error("Invalid root part");
  return ordered
    .filter((r) => r.id !== id && (!r.parentId || r.parentId === id))
    .map((r, sortOrder) => ({ id: r.id, parentId: null, sortOrder }))
    .filter(({ id, sortOrder }) => {
      const r = rows.find((x) => x.id === id)!;
      return r.parentId !== null || r.sortOrder !== sortOrder;
    });
}
export function moveChapters(
  rows: Row[],
  ids: string[],
  parentId: string | null,
  position: number,
) {
  const chosen = new Set(ids);
  const ordered = editorialOrder(rows);
  const chapters = ordered.filter((r) => chosen.has(r.id) && r.type === "CHAPTER");
  if (
    chapters.length !== ids.length ||
    !ids.length ||
    (parentId && !rows.some((r) => r.id === parentId && r.type === "PART" && !r.parentId))
  )
    throw new Error("Invalid destination");
  const siblings = ordered.filter((r) => r.parentId === parentId && !chosen.has(r.id));
  siblings.splice(position, 0, ...chapters);
  return siblings.flatMap((r, sortOrder) =>
    r.parentId === parentId && r.sortOrder === sortOrder ? [] : [{ id: r.id, sortOrder, parentId }],
  );
}
