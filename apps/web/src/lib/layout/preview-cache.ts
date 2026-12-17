import type { SectionResult } from "./blocks";
import { createHash } from "node:crypto";
import type { LaidOutLine, PageNumberingStyle } from "@escribiendo/editorial-engine";
import type { StabilizedComposition } from "../editorial/toc-stabilization";

// Solo en este proceso. Sin texto en claves, disco ni registros.
const lifetime = 120_000;
export class PreviewCache<T> {
  private entries = new Map<string, { value: T; bytes: number; until: number }>();
  private used = 0;
  constructor(
    private limit: number,
    private maxEntries: number,
  ) {}
  get(scope: string, input: unknown, compute: () => T): T {
    const key = createHash("sha256")
      .update(scope)
      .update("\0")
      .update(JSON.stringify(input))
      .digest("hex");
    const now = Date.now();
    const hit = this.entries.get(key);
    if (hit && hit.until > now) {
      // Priorizar párrafos reutilizados sin prolongar la caducidad.
      this.entries.delete(key);
      this.entries.set(key, hit);
      return hit.value;
    }
    const value = compute();
    const bytes = Buffer.byteLength(JSON.stringify(value));
    if (bytes > this.limit) return value;
    if (hit) {
      this.entries.delete(key);
      this.used -= hit.bytes;
    }
    this.entries.set(key, { value, bytes, until: now + lifetime });
    this.used += bytes;
    for (const [id, entry] of this.entries) {
      if (this.used <= this.limit && this.entries.size <= this.maxEntries && entry.until > now)
        break;
      this.entries.delete(id);
      this.used -= entry.bytes;
    }
    return value;
  }
}
const sections = new PreviewCache<SectionResult>(5 * 1024 * 1024, 180);
const paragraphs = new PreviewCache<LaidOutLine[]>(6 * 1024 * 1024, 15000);
const books = new PreviewCache<{ stabilized: StabilizedComposition; wordCount: number }>(
  12 * 1024 * 1024,
  5,
);
export function previewCache(scope: string) {
  return {
    sectionsFor: (references: {
      numbering?: PageNumberingStyle;
      pageMap: ReadonlyMap<string, number>;
      titles: ReadonlyMap<string, string | null>;
    }) => {
      const revision = createHash("sha256")
        .update(
          JSON.stringify([
            references.numbering ?? "arabic",
            Array.from(references.pageMap),
            Array.from(references.titles),
          ]),
        )
        .digest("hex");
      return (input: unknown, compute: () => SectionResult) => {
        const serialized = JSON.stringify(input);
        return sections.get(
          scope,
          [
            createHash("sha256").update(serialized).digest("hex"),
            serialized.includes('"crossReference"') ? revision : null,
          ],
          compute,
        );
      };
    },
    lines: (input: unknown, compute: () => LaidOutLine[]) => paragraphs.get(scope, input, compute),
    book: (
      input: unknown,
      compute: () => { stabilized: StabilizedComposition; wordCount: number },
    ) => books.get(scope, input, compute),
  };
}
