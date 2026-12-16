import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, session } = vi.hoisted(() => ({
  db: {
    writingNote: { findFirst: vi.fn(), updateMany: vi.fn() },
    writingGoal: { create: vi.fn() },
  },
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

import { deleteNoteAction, setGoalAction, toggleNotePinAction, updateNoteAction } from "./actions";

const id = "11111111-1111-4111-8111-111111111111";
function form() {
  const result = new FormData();
  result.set("noteId", id);
  result.set("title", "Título");
  result.set("content", "Contenido");
  result.set("updatedAt", "2026-12-16T15:00:00.000Z");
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

  it("no pisa una nota que cambió desde que se abrió", async () => {
    await updateNoteAction(idle, form());
    expect(db.writingNote.updateMany.mock.calls[0]?.[0].where.updatedAt).toEqual(
      new Date("2026-12-16T15:00:00.000Z"),
    );

    const sinVersion = form();
    sinVersion.delete("updatedAt");
    db.writingNote.updateMany.mockClear();
    expect((await updateNoteAction(idle, sinVersion)).status).toBe("error");
    expect(db.writingNote.updateMany).not.toHaveBeenCalled();
  });

  it.each([deleteNoteAction, toggleNotePinAction, updateNoteAction])(
    "rechaza una nota que ya no está disponible al escribir",
    async (action) => {
      db.writingNote.updateMany.mockResolvedValue({ count: 0 });
      expect((await action(idle, form())).status).toBe("error");
    },
  );
});

describe("objetivo de escritura", () => {
  const goal = (periodStart: string, periodEnd: string) => {
    const data = new FormData();
    data.set("periodStart", periodStart);
    data.set("periodEnd", periodEnd);
    data.set("targetWords", "500");
    return setGoalAction(idle, data);
  };

  it("admite un solo día y lo guarda como día de calendario", async () => {
    expect((await goal("2026-12-16", "2026-12-16")).status).toBe("success");
    expect(db.writingGoal.create.mock.calls[0]?.[0].data).toMatchObject({
      periodStart: new Date("2026-12-16T00:00:00Z"),
      periodEnd: new Date("2026-12-16T23:59:59.999Z"),
    });
  });

  it("rechaza un final anterior al principio y lo que no es una fecha", async () => {
    expect((await goal("2026-12-17", "2026-12-16")).status).toBe("error");
    expect((await goal("16/12/2026", "2026-12-17")).status).toBe("error");
  });
});
