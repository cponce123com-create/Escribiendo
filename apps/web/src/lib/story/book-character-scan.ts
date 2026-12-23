import "server-only";
import { prisma } from "@/lib/db";
import { characterContentHash } from "./character-content";
import type { CharacterSourceSnapshot } from "./verified-character-storage";
import type { NarrativeSection } from "./character-analysis";
import { CHARACTER_NAME_LIMITS, verifyCharacterNamesResult } from "./character-name-verifier";
import { filterCharacterCandidates } from "./character-analysis-quality";
import { extractPlainText } from "./engine/text";
import { editorialOrder } from "@/lib/books/reading-order";
export const EXCLUDED = new Set([
  "TITLE_PAGE",
  "COPYRIGHT",
  "DEDICATION",
  "TABLE_OF_CONTENTS",
  "BIBLIOGRAPHY",
  "GLOSSARY",
  "ABOUT_AUTHOR",
]);

/** Mismo ámbito para la revisión manual y el guardado: las sugerencias pertenecen al libro. */
export async function scanBookCharacters(workspaceId: string, bookId: string, bookTitle: string) {
  const [metadata, existing, removed] = await Promise.all([
    prisma.bookSection.findMany({
      where: { bookId, deletedAt: null, isHidden: false, book: { workspaceId, deletedAt: null } },
      select: { id: true, title: true, type: true, parentId: true, sortOrder: true },
    }),
    prisma.storyCharacter.findMany({
      where: { workspaceId, bookId, deletedAt: null },
      select: { name: true, aliases: true },
    }),
    // Lo eliminado por el autor no se vuelve a proponer: puede recuperarlo él.
    prisma.storyCharacter.findMany({
      where: { workspaceId, bookId, deletedAt: { not: null } },
      select: { name: true, aliases: true },
    }),
  ]);
  const eligible = editorialOrder(metadata, false).filter((section) => !EXCLUDED.has(section.type));
  const selected = eligible.slice(0, CHARACTER_NAME_LIMITS.sections),
    narrative: NarrativeSection[] = [],
    sources: CharacterSourceSnapshot[] = [];
  let bytes = 0,
    limited = eligible.length > selected.length;
  for (let offset = 0; offset < selected.length; offset += 5) {
    const rows = await prisma.bookSection.findMany({
      where: {
        bookId,
        id: { in: selected.slice(offset, offset + 5).map((row) => row.id) },
        deletedAt: null,
        isHidden: false,
        book: { workspaceId, deletedAt: null },
      },
      select: { id: true, title: true, version: true, content: true },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    for (const meta of selected.slice(offset, offset + 5)) {
      const row = byId.get(meta.id);
      if (!row) throw new Error("CHARACTER_SOURCE_CHANGED");
      const json = JSON.stringify(row.content),
        size = Buffer.byteLength(json, "utf8");
      if (bytes + size > 16_000_000) {
        limited = true;
        continue;
      }
      bytes += size;
      const text = extractPlainText(json);

      if (text.length > CHARACTER_NAME_LIMITS.sectionCharacters) limited = true;
      if (text.trim()) narrative.push({ id: row.id, title: row.title, text });
      sources.push({
        id: row.id,
        version: row.version,
        contentHash: characterContentHash(row.content),
      });
    }
  }
  if (
    narrative.reduce((sum, section) => sum + section.text.length, 0) >
    CHARACTER_NAME_LIMITS.totalCharacters
  )
    limited = true;
  const report = verifyCharacterNamesResult(narrative);
  limited ||= report.limitsHit.length > 0;
  const candidates = filterCharacterCandidates(report.candidates, {
    sectionText: narrative.map((section) => section.text).join("\n"),
    bookTitle,
    existingCharacterNames: [...existing, ...removed].flatMap(({ name, aliases }) => [
      name,
      ...(aliases ?? []),
    ]),
  });
  return { sources, candidates, limited };
}
