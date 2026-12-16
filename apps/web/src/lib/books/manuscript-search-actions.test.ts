import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findSections: vi.fn(),
  replace: vi.fn(),
  session: { user: { id: "u" }, workspace: { id: "w", role: "REVIEWER" } },
}));
vi.mock("@/lib/db", () => ({ prisma: { bookSection: { findMany: mocks.findSections } } }));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn(async () => mocks.session) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("./statistics", () => ({ recomputeBookTotals: vi.fn() }));
vi.mock("./search-replace-actions", () => ({ replaceInBook: mocks.replace }));

import {
  replaceBookManuscriptAction,
  searchBookManuscriptAction,
} from "./manuscript-search-actions";

beforeEach(() => {
  vi.clearAllMocks();
});

it("quien solo lee puede buscar, dentro de su estudio", async () => {
  mocks.findSections.mockResolvedValue([
    {
      id: "s",
      title: "Uno",
      type: "CHAPTER",
      content: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Dijo hola y salió" }] }],
      },
    },
  ]);
  expect(await searchBookManuscriptAction("b", " HOLA ")).toEqual([
    { sectionId: "s", sectionTitle: "Uno", count: 1, excerpt: "Dijo hola y salió" },
  ]);
  expect(mocks.findSections.mock.calls[0]?.[0].where).toMatchObject({
    bookId: "b",
    book: { workspaceId: "w", deletedAt: null },
  });
});

it("reemplaza con el mismo código que la página «Buscar y reemplazar»", async () => {
  mocks.replace.mockResolvedValue({ ok: true, sections: 1, replacements: 2 });
  expect(await replaceBookManuscriptAction("b", " hola ", "Hola")).toEqual({ count: 2 });
  expect(mocks.replace).toHaveBeenCalledWith("b", { query: "hola", replacement: "Hola" });

  mocks.replace.mockResolvedValue({ ok: false, error: "No." });
  expect(await replaceBookManuscriptAction("b", "hola", "")).toEqual({ count: 0, error: "No." });
});
