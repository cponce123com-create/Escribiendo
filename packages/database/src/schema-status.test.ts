import { expect, it, vi } from "vitest";
import { schemaStatus } from "./schema";

const query = vi.hoisted(() => vi.fn());
vi.mock("./client", () => ({ prisma: { $queryRaw: query } }));
it("distingue las columnas ausentes de una consulta fallida o sin respuesta", async () => {
  query
    .mockResolvedValueOnce([])
    .mockRejectedValueOnce(new Error("timeout"))
    .mockImplementationOnce(() => new Promise(() => {}));
  expect(await schemaStatus()).toBe("outdated");
  expect(await schemaStatus()).toBe("unavailable");
  expect(await schemaStatus(5)).toBe("unavailable");
});
