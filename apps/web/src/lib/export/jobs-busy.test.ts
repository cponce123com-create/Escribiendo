import { expect, it, vi } from "vitest";

const create = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  prisma: {
    book: { findFirst: async () => ({ id: "b", title: "Libro", authorName: "Ana" }) },
    exportJob: { findFirst: async () => null, create },
  },
}));
vi.mock("./generate", () => ({
  exportContext: async () => ({
    profile: null,
    typography: null,
    runningHeadTemplate: null,
    glossary: [],
  }),
  generateFile: vi.fn(),
}));
vi.mock("./reproduce", () => ({ resolveExportJobInput: vi.fn() }));
vi.mock("./manuscript", () => ({
  currentSectionSnapshots: async () => [],
  loadManuscriptFromSnapshot: async () => [],
  manuscriptHash: () => "huella",
}));
vi.mock("@/lib/books/covers", () => ({ getBookCover: async () => null }));
vi.mock("@/lib/editorial/book-matter", () => ({ loadBookMatter: async () => null }));

import { toSafeErrorMessage } from "@/lib/errors";
import type { SessionContext } from "@/lib/auth/session";
import { requestExport } from "./jobs";
import { liberarHuecoDeExportacion, reservarHuecoDeExportacion } from "./slot";

it("con otra exportación en marcha lo dice y no deja un trabajo pendiente", async () => {
  const slot = reservarHuecoDeExportacion()!;
  try {
    const session = { workspace: { id: "w" }, user: { id: "u" } } as SessionContext;
    const error = await requestExport(session, "b", "EPUB3").catch((reason: unknown) => reason);
    expect(toSafeErrorMessage(error, "genérico")).toContain("Ya hay una exportación en marcha");
    expect(create).not.toHaveBeenCalled();
  } finally {
    liberarHuecoDeExportacion(slot);
  }
});
