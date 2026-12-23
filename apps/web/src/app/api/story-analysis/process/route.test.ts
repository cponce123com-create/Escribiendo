import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  origin: vi.fn(),
  task: vi.fn(),
  claim: vi.fn(),
  section: vi.fn(),
  book: vi.fn(),
  scan: vi.fn(),
  save: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ getSession: mocks.session }));
vi.mock("@/lib/security/request-context", () => ({ assertRequestOrigin: mocks.origin }));
vi.mock("@/lib/db", () => ({
  prisma: {
    bookSection: { findFirst: mocks.section },
    book: { findFirst: mocks.book },
    characterAnalysisTask: { findFirst: mocks.task, updateMany: mocks.claim },
  },
}));
vi.mock("@/lib/story/book-character-scan", () => ({
  EXCLUDED: new Set(["COPYRIGHT"]),
  scanBookCharacters: mocks.scan,
}));
vi.mock("@/lib/story/verified-character-storage", () => ({
  persistVerifiedCharacters: mocks.save,
}));
import { characterContentHash } from "@/lib/story/character-content";
import { POST } from "./route";
const request = () =>
  new Request("http://localhost/api/story-analysis/process", {
    method: "POST",
    body: JSON.stringify({ taskId: "11111111-1111-4111-8111-111111111111" }),
  });
beforeEach(() => {
  vi.clearAllMocks();
  mocks.origin.mockReturnValue(undefined);
});
it("rechaza una sesión ausente antes de consultar tareas", async () => {
  mocks.session.mockResolvedValue(null);
  expect((await POST(request())).status).toBe(401);
  expect(mocks.task).not.toHaveBeenCalled();
});
it.each(["READER", "REVIEWER"])("impide escrituras del procesador al rol %s", async (role) => {
  mocks.session.mockResolvedValue({ workspace: { id: "workspace", role } });
  expect((await POST(request())).status).toBe(403);
  expect(mocks.task).not.toHaveBeenCalled();
});
it("busca tareas solo dentro del workspace y de un libro vigente", async () => {
  mocks.session.mockResolvedValue({ workspace: { id: "workspace", role: "AUTHOR" } });
  mocks.task.mockResolvedValue(null);
  expect((await POST(request())).status).toBe(404);
  expect(mocks.task).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({
        workspaceId: "workspace",
        book: { workspaceId: "workspace", deletedAt: null },
      }),
    }),
  );
});

it.each(["PROCESSING", "FAILED"])(
  "no procesa una tarea sin reclamación atómica (%s)",
  async (status) => {
    mocks.session.mockResolvedValue({ workspace: { id: "workspace", role: "AUTHOR" } });
    mocks.task.mockResolvedValue({ id: "t", status, attempts: 2 });
    mocks.claim.mockResolvedValue({ count: 0 });
    expect((await POST(request())).status).toBe(200);
    expect(mocks.claim).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          attempts: 2,
          AND: expect.objectContaining({ attempts: { lt: 5 } }),
        }),
      }),
    );
  },
);
it("marca como definitivo el fallo con intentos agotados", async () => {
  mocks.session.mockResolvedValue({ workspace: { id: "workspace", role: "AUTHOR" } });
  mocks.task.mockResolvedValue({ id: "t", status: "FAILED", attempts: 5 });
  mocks.claim.mockResolvedValue({ count: 1 });
  const response = await POST(request());
  expect(await response.json()).toMatchObject({ status: "FAILED", retryable: false });
});

const content = { type: "doc", content: [{ type: "text", text: "Ana" }] };
function prepare() {
  mocks.session.mockResolvedValue({ workspace: { id: "workspace", role: "AUTHOR" } });
  mocks.task.mockResolvedValue({
    id: "t",
    bookId: "b",
    sectionId: "s",
    status: "PENDING",
    attempts: 0,
    contentHash: characterContentHash(content),
  });
  mocks.claim.mockResolvedValue({ count: 1 });
  mocks.section.mockResolvedValue({ id: "s", type: "CHAPTER", version: 2, content });
  mocks.book.mockResolvedValue({ title: "Novela" });
}
it("descarta un texto antiguo antes del barrido global", async () => {
  prepare();
  mocks.section.mockResolvedValue({
    id: "s",
    type: "CHAPTER",
    version: 3,
    content: { type: "doc", content: [] },
  });
  expect(await (await POST(request())).json()).toMatchObject({ status: "SUPERSEDED" });
  expect(mocks.scan).not.toHaveBeenCalled();
  expect(mocks.save).not.toHaveBeenCalled();
});
it.each([
  { limited: true, version: 2 },
  { limited: false, version: 3 },
])(
  "no reemplaza totales con una lectura incompleta o desactualizada %j",
  async ({ version, limited }) => {
    prepare();
    mocks.scan.mockResolvedValue({ sources: [{ id: "s", version }], candidates: [], limited });
    expect(await (await POST(request())).json()).toMatchObject({ status: "SUPERSEDED" });
    expect(mocks.save).not.toHaveBeenCalled();
  },
);
it("procesa con las fuentes del libro aunque PostgreSQL reordene los atributos", async () => {
  prepare();
  const sources = [
    { id: "s", version: 2 },
    { id: "otra", version: 4 },
  ];
  mocks.section.mockResolvedValue({
    id: "s",
    version: 2,
    type: "CHAPTER",
    content: { content: [{ text: "Ana", type: "text" }], type: "doc" },
  });
  mocks.scan.mockResolvedValue({ sources, candidates: [{ mentions: 6 }], limited: false });
  mocks.save.mockResolvedValue(1);
  expect(await (await POST(request())).json()).toEqual({ status: "COMPLETED", suggestions: 1 });
  expect(mocks.save).toHaveBeenCalledWith(
    expect.anything(),
    "b",
    sources,
    [{ mentions: 6 }],
    "t",
    1,
    expect.any(Date),
    true,
  );
});
