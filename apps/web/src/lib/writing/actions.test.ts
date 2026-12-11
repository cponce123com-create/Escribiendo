import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, session } = vi.hoisted(() => ({
  db: { writingNote: { findFirst: vi.fn(), updateMany: vi.fn() } },
  session: { user: { id: "user-1" }, workspace: { id: "workspace-1" } },
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn().mockResolvedValue(session) }));
vi.mock("@/lib/security/request-context", () => ({
  assertServerActionOrigin: vi.fn().mockResolvedValue({}),
}));
vi.mock("@/lib/auth/audit", () => ({ writeAuditLog: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { deleteNoteAction, toggleNotePinAction, updateNoteAction } from "./actions";

const id = "11111111-1111-4111-8111-111111111111";
function form() {
  const result = new FormData();
  result.set("noteId", id);
  result.set("title", "Título");
  result.set("content", "Contenido");
  return result;
}
const idle = { status: "idle" } as const;

describe("aislamiento de notas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.writingNote.findFirst.mockResolvedValue({ id, bookId: "book-1", isPinned: false });
    db.writingNote.updateMany.mockResolvedValue({ count: 1 });
  });

  it.each([deleteNoteAction, toggleNotePinAction, updateNoteAction])(
    "restringe la lectura y la escritura al usuario y al espacio activo",
    async (action) => {
      expect((await action(idle, form())).status).toBe("success");
      const restriction = {
        id,
        userId: "user-1",
        deletedAt: null,
        book: { workspaceId: "workspace-1", deletedAt: null },
      };
      expect(db.writingNote.findFirst.mock.calls[0]?.[0].where).toMatchObject(restriction);
      expect(db.writingNote.updateMany.mock.calls[0]?.[0].where).toMatchObject(restriction);
    },
  );

  it.each([deleteNoteAction, toggleNotePinAction, updateNoteAction])(
    "rechaza una nota que ya no está disponible al escribir",
    async (action) => {
      db.writingNote.updateMany.mockResolvedValue({ count: 0 });
      expect((await action(idle, form())).status).toBe("error");
    },
  );
});
