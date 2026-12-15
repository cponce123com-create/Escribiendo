import { partKeys, partTypes } from "./simple-parts";
/** Destino común para las materias automáticas y las secciones antiguas. */
export function editorialMatterKind(type: string): "legal" | "toc" | null {
  return type === "COPYRIGHT" ? "legal" : type === "TABLE_OF_CONTENTS" ? "toc" : null;
}
export function editorialGalleryHref(
  bookId: string,
  kind: "legal" | "toc",
  legacySectionId?: string,
): string {
  const query = legacySectionId ? `?legacySection=${encodeURIComponent(legacySectionId)}` : "";
  return `/books/${bookId}/edicion${query}#${kind === "legal" ? "legal-title" : "toc-title"}`;
}
export function sectionNavigationHref(
  bookId: string,
  section: { id: string; type: string },
): string {
  return `/books/${bookId}/sections/${section.id}`;
}

export function partForSection(type: string) {
  if (type === "PROLOGUE") return undefined;
  return partKeys.find((k) => partTypes[k] === type);
}

/** Dos portadillas de un mismo PDF pueden llevar ilustraciones distintas. */
export function manuscriptLabel(
  row: { id: string; title: string; type: string },
  rows: readonly { id: string; type: string; title: string }[],
) {
  if (row.type !== "TITLE_PAGE") return row.title;
  if (
    rows[0]?.type === "TITLE_PAGE" &&
    rows[1]?.type === "COPYRIGHT" &&
    rows[2]?.type === "TITLE_PAGE" &&
    rows.filter((r) => r.type === "TITLE_PAGE").length === 2
  ) {
    if (row.id === rows[2]?.id) return "Portadilla editorial";
    if (row.id === rows[0]?.id) return row.title;
  }
  const same = rows.filter((r) => r.type === row.type && r.title === row.title);
  return same.length > 1
    ? row.title + " · " + (same.findIndex((r) => r.id === row.id) + 1)
    : row.title;
}
