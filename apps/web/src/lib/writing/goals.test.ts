import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/auth/session";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    writingGoal: { findMany: vi.fn() },
    bookSection: { findMany: vi.fn() },
    sectionRevision: { findMany: vi.fn() },
    $queryRaw: vi.fn(),
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: mockPrisma }));

import { listGoals } from "./goals";

const session = {
  sessionId: "session-1",
  user: { id: "user-1", email: "user@example.com", name: "User", role: "AUTHOR" },
  workspace: { id: "workspace-1", name: "Workspace", slug: "workspace", role: "OWNER" },
  workspaces: [{ id: "workspace-1", name: "Workspace", slug: "workspace", role: "OWNER" }],
} as unknown as SessionContext;

const periodStart = new Date("2026-10-01T00:00:00+02:00");
const periodEnd = new Date("2026-10-31T23:59:59+01:00");
const revisionDate = new Date("2026-10-15T12:00:00+02:00");

describe("objetivos de escritura", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.writingGoal.findMany.mockResolvedValue([
      {
        id: "goal-a",
        bookId: "book-a",
        periodStart,
        periodEnd,
        targetWords: 100,
        book: { title: "Libro A" },
      },
      {
        id: "goal-general",
        bookId: null,
        periodStart,
        periodEnd,
        targetWords: 100,
        book: null,
      },
    ]);
    mockPrisma.$queryRaw.mockResolvedValue([]);
    mockPrisma.bookSection.findMany.mockImplementation(
      async (args: { where: { book?: { id?: string } } }) => {
        if (args.where.book?.id === "book-a") {
          return [{ id: "s-a", bookId: "book-a" }];
        }

        return [
          { id: "s-a", bookId: "book-a" },
          { id: "s-b", bookId: "book-b" },
        ];
      },
    );
    mockPrisma.sectionRevision.findMany.mockImplementation(
      async (args: { where: { sectionId: { in: string[] } } }) =>
        args.where.sectionId.in.map((sectionId) => ({
          sectionId,
          version: 1,
          wordCount: 50,
          createdAt: revisionDate,
          createdById: "user-1",
          reason: "MANUAL",
        })),
    );
  });

  it("limita las palabras de un objetivo de libro a ese libro", async () => {
    const goals = await listGoals(session);

    const delLibro = goals.find((goal) => goal.id === "goal-a");
    const general = goals.find((goal) => goal.id === "goal-general");

    // El libro A aporta 50 palabras; el espacio de trabajo, 100 entre sus dos
    // libros. El objetivo general sí puede contarlas todas.
    expect(delLibro?.wordsWritten).toBe(50);
    expect(delLibro?.progress).toBe(50);
    expect(general?.wordsWritten).toBe(100);
    expect(general?.progress).toBe(100);

    // Cada grupo consulta solo las secciones de su ámbito.
    expect(mockPrisma.bookSection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          book: expect.objectContaining({ id: "book-a" }),
        }),
      }),
    );
    expect(mockPrisma.bookSection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          book: expect.not.objectContaining({ id: "book-a" }),
        }),
      }),
    );
  });

  it("cuenta días enteros de Perú y solo lo que escribió la persona", async () => {
    const day = new Date("2026-12-16T00:00:00Z");
    mockPrisma.writingGoal.findMany.mockResolvedValue([
      {
        id: "un-dia",
        bookId: "book-a",
        periodStart: day,
        periodEnd: day,
        targetWords: 100,
        book: { title: "Libro A" },
      },
    ]);
    const revision = (
      version: number,
      wordCount: number,
      createdAt: string,
      author = "user-1",
    ) => ({
      sectionId: "s-a",
      version,
      wordCount,
      createdAt: new Date(createdAt),
      createdById: author,
      reason: "MANUAL",
    });
    mockPrisma.sectionRevision.findMany.mockResolvedValue([
      revision(1, 10, "2026-12-16T04:00:00Z"), // Día 15, a las 23:00.
      revision(2, 30, "2026-12-16T05:30:00Z"), // Día 16, a las 00:30.
      revision(3, 90, "2026-12-16T15:00:00Z", "user-2"),
      revision(4, 95, "2026-12-17T04:30:00Z"), // Día 16, a las 23:30.
      revision(5, 200, "2026-12-17T05:30:00Z"), // Día 17.
    ]);

    expect((await listGoals(session))[0]?.wordsWritten).toBe(25);
    expect(mockPrisma.sectionRevision.findMany.mock.calls.at(-1)?.[0].where.createdAt).toEqual({
      gte: new Date("2026-12-16T05:00:00Z"),
    });
  });
});
