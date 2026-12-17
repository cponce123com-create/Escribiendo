import { beforeEach, expect, it, vi } from "vitest";

const findMany = vi.hoisted(() => vi.fn());
const findFirst = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: { bookSection: { findMany, findFirst } } }));
vi.mock("@/lib/auth/session", () => ({
  requireSession: async () => ({ workspace: { id: "w" }, user: { id: "u" } }),
}));
vi.mock("@/lib/security/request-context", () => ({ assertServerActionOrigin: vi.fn() }));
vi.mock("@/lib/books/covers", () => ({ getBookCovers: vi.fn() }));

import { chapterSample } from "@/lib/books/queries";
import type { SessionContext } from "@/lib/auth/session";
import { layoutChapters } from "./preferences";

const row = (id: string, type: string, parentId: string | null, sortOrder: number) => ({
  id,
  title: id,
  type,
  parentId,
  sortOrder,
  includeInExport: true,
  wordCount: type === "CHAPTER" ? 10 : 0,
});

beforeEach(() => {
  vi.clearAllMocks();
  // Como los devuelve la base: cada parte empieza a contar sus capítulos en 0.
  findMany.mockResolvedValue([
    row("capitulo-3", "CHAPTER", "parte-2", 0),
    row("capitulo-1", "CHAPTER", "parte-1", 0),
    row("capitulo-4", "CHAPTER", "parte-2", 1),
    row("capitulo-2", "CHAPTER", "parte-1", 1),
    row("parte-2", "PART", null, 2),
    row("parte-1", "PART", null, 1),
    row("dedicatoria", "DEDICATION", null, 0),
  ]);
});

it("Maquetación enumera los capítulos en orden de lectura, no por posición dentro de su parte", async () => {
  expect((await layoutChapters("b")).map((item) => item.id)).toEqual([
    "parte-1",
    "capitulo-1",
    "capitulo-2",
    "parte-2",
    "capitulo-3",
    "capitulo-4",
  ]);
});

it("la muestra empieza por el primer capítulo del libro", async () => {
  findFirst.mockResolvedValue(null);
  await chapterSample({ workspace: { id: "w" } } as SessionContext, "b");
  expect(findFirst.mock.calls[0]?.[0].where.id).toBe("capitulo-1");
});
