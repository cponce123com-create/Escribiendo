import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  find: vi.fn(),
  update: vi.fn(),
  relations: vi.fn(),
  moveRelation: vi.fn(),
  events: vi.fn(),
  suggestions: vi.fn(),
  createRelations: vi.fn(),
  book: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/audit", () => ({ writeAuditLog: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("./cast-query", () => ({ loadCast: vi.fn() }));
vi.mock("./action-helpers", () => ({
  beginStoryAction: async () => ({
    ok: true,
    session: { workspace: { id: "w" }, user: { id: "u" } },
    context: {},
  }),
  storyBookExists: m.book,
  logStoryError: vi.fn(),
  revalidateStoryPaths: vi.fn(),
}));
vi.mock("@/lib/db", () => {
  const db = {
    storyCharacter: { findMany: m.find, updateMany: m.update },
    storyCharacterRelation: {
      findMany: m.relations,
      update: m.moveRelation,
      createMany: m.createRelations,
    },
    storyCharacterEvent: { updateMany: m.events },
    storyCharacterSuggestion: { updateMany: m.suggestions },
  };
  return {
    prisma: {
      ...db,
      $transaction: async (work: unknown) =>
        typeof work === "function" ? work(db) : Promise.all(work as Promise<unknown>[]),
    },
  };
});
import { addCastRelations, applyCastRoles, mergeCharacters } from "./cast-actions";

const KEEP = "11111111-1111-4111-8111-111111111111",
  JOIN = "22222222-2222-4222-8222-222222222222",
  OTHER = "33333333-3333-4333-8333-333333333333",
  BOOK = "44444444-4444-4444-8444-444444444444";
const card = (id: string, name: string, extra = {}) => ({
  id,
  name,
  aliases: [],
  bookId: BOOK,
  role: "OTHER",
  version: 1,
  age: null,
  occupation: null,
  ...extra,
});
beforeEach(() => {
  vi.clearAllMocks();
  m.book.mockResolvedValue(true);
  m.update.mockResolvedValue({ count: 1 });
  m.relations.mockResolvedValue([]);
});

describe("unir fichas", () => {
  it("no pisa lo escrito y conserva los nombres como alias", async () => {
    m.find.mockResolvedValue([
      card(KEEP, "Eusebio Rojas", { aliases: ["Eusebio"], age: "60", role: "MENTOR" }),
      card(JOIN, "Rojas", { aliases: ["eusebio"], age: "58", occupation: "Agricultor" }),
    ]);
    expect((await mergeCharacters(KEEP, JOIN)).status).toBe("success");
    const [kept, joined] = m.update.mock.calls.map(([call]) => call);
    expect(kept.data).toMatchObject({ aliases: ["Eusebio", "Rojas"], occupation: "Agricultor" });
    expect(kept.data.age).toBeUndefined();
    expect(kept.data.role).toBeUndefined();
    expect(joined.data.deletedAt).toBeInstanceOf(Date);
    expect(m.events).toHaveBeenCalledWith(expect.objectContaining({ data: { characterId: KEEP } }));
  });

  it("traslada los vínculos sin duplicarlos ni dejar a nadie unido a sí mismo", async () => {
    m.find.mockResolvedValue([card(KEEP, "A"), card(JOIN, "B")]);
    const link = (id: string, source: string, target: string) => ({
      id,
      sourceCharacterId: source,
      targetCharacterId: target,
      kind: "FAMILY",
    });
    m.relations.mockResolvedValue([
      link("igual", KEEP, OTHER),
      link("repetido", JOIN, OTHER),
      link("propio", JOIN, KEEP),
      link("nuevo", OTHER, JOIN),
    ]);
    await mergeCharacters(KEEP, JOIN);
    expect(m.moveRelation.mock.calls.map(([call]) => call.where.id)).toEqual(["nuevo"]);
  });

  it("se niega con fichas de otro libro o cambiadas en otra pestaña", async () => {
    m.find.mockResolvedValueOnce([card(KEEP, "A"), card(JOIN, "B", { bookId: OTHER })]);
    expect((await mergeCharacters(KEEP, JOIN)).status).toBe("error");
    expect((await mergeCharacters(KEEP, KEEP)).status).toBe("error");
    m.find.mockResolvedValueOnce([card(KEEP, "A"), card(JOIN, "B")]);
    m.update.mockResolvedValueOnce({ count: 0 });
    expect((await mergeCharacters(KEEP, JOIN)).message).toContain("otra sesión");
  });
});

it("aplica los papeles solo dentro del libro y del estudio", async () => {
  expect((await applyCastRoles(BOOK, [{ id: KEEP, role: "MAIN" }])).status).toBe("success");
  expect(m.update.mock.calls[0]![0].where).toMatchObject({
    workspaceId: "w",
    bookId: BOOK,
    deletedAt: null,
  });
  expect((await applyCastRoles(BOOK, [{ id: KEEP, role: "REY" }])).status).toBe("error");
});

it("no guarda vínculos con personajes ajenos al libro", async () => {
  m.find.mockResolvedValue([{ id: KEEP, name: "Daniel" }]);
  const link = { fromId: KEEP, toId: OTHER, kind: "FAMILY", label: "hermano" };
  expect((await addCastRelations(BOOK, [link])).status).toBe("error");
  m.find.mockResolvedValue([
    { id: KEEP, name: "Daniel" },
    { id: OTHER, name: "Lucía" },
  ]);
  m.createRelations.mockResolvedValue({ count: 1 });
  expect((await addCastRelations(BOOK, [link])).status).toBe("success");
  expect(m.createRelations.mock.calls[0]![0].data[0].description).toBe(
    "Daniel es hermano de Lucía",
  );
});
