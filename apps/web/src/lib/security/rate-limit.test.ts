import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const warn = vi.hoisted(() => vi.fn());
vi.mock("@/lib/logger", () => ({ logger: { warn } }));
import {
  assertSingleProcessInProduction,
  warnIfMultipleProcesses,
  consumeRateLimit,
  resetRateLimitsForTests,
} from "./rate-limit";
beforeEach(() => {
  warn.mockClear();
  resetRateLimitsForTests();
});
it("advierte si hay varios procesos y el límite sigue en memoria", () => {
  warnIfMultipleProcesses("2");
  expect(warn).toHaveBeenCalledOnce();
  expect(warn).toHaveBeenCalledWith("security.rate_limit_multiple_processes", { processes: 2 });
});
it.each([undefined, "1", "0", "basura"])("no advierte para %s", (value) => {
  warnIfMultipleProcesses(value);
  expect(warn).not.toHaveBeenCalled();
});
it("rechaza arrancar en producción con varios procesos", () => {
  vi.stubEnv("NODE_ENV", "production");
  expect(() => assertSingleProcessInProduction("2")).toThrow(/WEB_CONCURRENCY/u);
  expect(() => assertSingleProcessInProduction("1")).not.toThrow();
  expect(() => assertSingleProcessInProduction(undefined)).not.toThrow();
  vi.unstubAllEnvs();
});
it("mantiene la ventana de una instancia", () => {
  const input = { scope: "test", identifier: "ip", limit: 1, windowMs: 1000, now: 1 };
  expect(consumeRateLimit(input).allowed).toBe(true);
  expect(consumeRateLimit(input).allowed).toBe(false);
  expect(consumeRateLimit({ ...input, now: 1002 }).allowed).toBe(true);
});

it("acota la memoria sin restablecer límites activos cuando se satura", () => {
  const policy = { scope: "saturacion", limit: 1, windowMs: 1000, now: 1 };
  for (let index = 0; index < 10_000; index += 1) {
    expect(consumeRateLimit({ ...policy, identifier: `ip-${index}` }).allowed).toBe(true);
  }
  const nuevo = { ...policy, identifier: "nueva-ip" };
  expect(consumeRateLimit(nuevo)).toMatchObject({ allowed: false, retryAfterSeconds: 1 });
  expect(consumeRateLimit({ ...policy, identifier: "ip-0" }).allowed).toBe(false);
  expect(consumeRateLimit({ ...nuevo, now: 1002 }).allowed).toBe(true);
});
