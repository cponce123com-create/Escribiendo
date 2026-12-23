import { beforeEach, expect, it, vi } from "vitest";
import { registerAction } from "./register";

const mocks = vi.hoisted(() => ({
  origin: vi.fn(),
  getSession: vi.fn(),
  createSession: vi.fn(),
  rate: vi.fn(),
  installed: vi.fn(),
  hash: vi.fn(),
  user: vi.fn(),
  workspace: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(url);
  },
}));
vi.mock("@/lib/action-logging", () => ({ logActionError: vi.fn() }));
vi.mock("@/lib/security/request-context", () => ({ assertServerActionOrigin: mocks.origin }));
vi.mock("@/lib/security/rate-limit", () => ({ consumeRateLimit: mocks.rate }));
vi.mock("./password", () => ({ hashPassword: mocks.hash }));
vi.mock("./session", () => ({ getSession: mocks.getSession, createSession: mocks.createSession }));
vi.mock("./audit", () => ({ writeAuditLog: mocks.audit }));
vi.mock("@/lib/db", () => ({
  prisma: {
    user: { findFirst: mocks.installed },
    $transaction: (run: (tx: unknown) => unknown) =>
      run({ user: { create: mocks.user }, workspace: { create: mocks.workspace } }),
  },
}));

function register(changes: Record<string, string> = {}) {
  const data = new FormData();
  const fields = {
    name: "Rosa Silva",
    email: "Rosa@Example.test",
    password: "Mi frase secreta 654",
    confirmPassword: "Mi frase secreta 654",
    ...changes,
  };
  for (const [field, value] of Object.entries(fields)) data.set(field, value);
  return registerAction({ status: "idle" }, data);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.origin.mockResolvedValue({ ip: "127.0.0.1" });
  mocks.getSession.mockResolvedValue(null);
  mocks.rate.mockReturnValue({ allowed: true });
  mocks.installed.mockResolvedValue({ id: "admin" });
  mocks.hash.mockResolvedValue("hash");
  mocks.user.mockResolvedValue({ id: "autora" });
  mocks.workspace.mockResolvedValue({ id: "nuevo" });
});

it("el registro crea una autora y la sesión solo en su propio estudio", async () => {
  await expect(register({ role: "SUPERADMIN", workspaceId: "existente" })).rejects.toThrow(
    "/dashboard",
  );
  expect(mocks.user).toHaveBeenCalledWith(
    expect.objectContaining({
      data: {
        name: "Rosa Silva",
        email: "rosa@example.test",
        passwordHash: "hash",
        role: "AUTHOR",
      },
    }),
  );
  expect(mocks.workspace).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        ownerId: "autora",
        members: { create: { userId: "autora", role: "OWNER" } },
      }),
    }),
  );
  expect(mocks.createSession).toHaveBeenCalledWith("autora", expect.anything(), "nuevo");
  expect(mocks.audit).toHaveBeenCalledWith(
    expect.objectContaining({ action: "AUTH_REGISTERED", workspaceId: "nuevo", actorId: "autora" }),
    expect.anything(),
  );
});

it("no sustituye la instalación protegida por token", async () => {
  mocks.installed.mockResolvedValue(null);
  expect((await register()).status).toBe("error");
  expect(mocks.user).not.toHaveBeenCalled();
});

it("no procesa contraseñas si falla el origen, hay sesión o se supera el límite", async () => {
  mocks.origin.mockRejectedValueOnce(new Error("origen"));
  expect((await register()).status).toBe("error");
  mocks.getSession.mockResolvedValueOnce({ user: { id: "otra" } });
  expect((await register()).status).toBe("error");
  mocks.rate.mockReturnValueOnce({ allowed: false });
  expect((await register()).status).toBe("error");
  expect(mocks.hash).not.toHaveBeenCalled();
});

it.each<Record<string, string>>([
  { email: "invalido" },
  { confirmPassword: "diferente" },
  { password: "Rosa Silva 12345", confirmPassword: "Rosa Silva 12345" },
])("rechaza datos no válidos antes de escribir", async (fields) => {
  expect((await register(fields)).status).toBe("error");
  expect(mocks.user).not.toHaveBeenCalled();
});

it("un correo duplicado no crea otro estudio ni inicia sesión", async () => {
  mocks.user.mockRejectedValue(Object.assign(new Error("duplicado"), { code: "P2002" }));
  expect((await register()).status).toBe("error");
  expect(mocks.workspace).not.toHaveBeenCalled();
  expect(mocks.createSession).not.toHaveBeenCalled();
});
