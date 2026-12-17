import { expect, it, vi } from "vitest";
import { runCooperatively } from "./cooperative";

vi.mock("server-only", () => ({}));

function* busy(ms: number, log: string[], name: string): Generator<void, string, void> {
  log.push(`${name} empieza`);
  const end = performance.now() + ms;
  while (performance.now() < end) yield;
  log.push(`${name} acaba`);
  return name;
}

it("deja atender a otros mientras calcula", async () => {
  let turns = 0;
  const timer = setInterval(() => (turns += 1), 1);
  await runCooperatively(() => busy(120, [], "libro"));
  clearInterval(timer);
  expect(turns).toBeGreaterThan(3);
});

it("no solapa dos composiciones y sigue tras un fallo", async () => {
  const log: string[] = [];
  const first = runCooperatively(() => busy(30, log, "uno"));
  const broken = runCooperatively(function* (): Generator<void, string, void> {
    throw new Error("roto");
  });
  const last = runCooperatively(() => busy(5, log, "dos"));
  await expect(broken).rejects.toThrow("roto");
  expect(await Promise.all([first, last])).toEqual(["uno", "dos"]);
  expect(log).toEqual(["uno empieza", "uno acaba", "dos empieza", "dos acaba"]);
});
