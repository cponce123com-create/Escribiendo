import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ findFirst: vi.fn(), production: true }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma: { session: { findFirst: mocks.findFirst } } }));
vi.mock("@/lib/env", () => ({ isProduction: () => mocks.production }));

import { hasActiveSession, readCookie } from "./session-cookie";
import { hashToken } from "./tokens";

beforeEach(() => {
  mocks.findFirst.mockReset();
});

it("encuentra la cookie exacta entre otras parecidas", () => {
  expect(readCookie("a=1; x-sesion=no; sesion=si=si; b=2", "sesion")).toBe("si=si");
  expect(readCookie("sesion=", "sesion")).toBeNull();
  expect(readCookie(undefined, "sesion")).toBeNull();
});

it("no basta con enviar una cookie: la sesión tiene que existir y estar en vigor", async () => {
  mocks.findFirst.mockResolvedValue(null);
  expect(await hasActiveSession("__Host-escribiendo_session=inventada")).toBe(false);
  expect(mocks.findFirst.mock.calls[0]?.[0].where).toMatchObject({
    tokenHash: hashToken("inventada"),
    revokedAt: null,
    user: { isActive: true, deletedAt: null },
  });

  mocks.findFirst.mockResolvedValue({ id: "s" });
  expect(await hasActiveSession("otra=1; __Host-escribiendo_session=buena")).toBe(true);
});

it("sin la cookie de producción no consulta la base de datos", async () => {
  expect(await hasActiveSession("escribiendo_session=de-desarrollo")).toBe(false);
  expect(mocks.findFirst).not.toHaveBeenCalled();
});
