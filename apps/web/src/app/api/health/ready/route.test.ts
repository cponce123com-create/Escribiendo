import { expect, it, vi } from "vitest";
import { checkDatabaseConnection, schemaStatus } from "@escribiendo/database";
import { GET } from "./route";

vi.mock("@escribiendo/database", () => ({
  checkDatabaseConnection: vi.fn(),
  schemaStatus: vi.fn(),
}));

it.each([
  [false, "ok", "unchecked", 503],
  [true, "unavailable", "unavailable", 503],
  [true, "outdated", "outdated", 503],
  [true, "ok", "ok", 200],
] as const)("conexión %s y consulta %s devuelven %s", async (connected, status, expected, code) => {
  vi.clearAllMocks();
  vi.mocked(checkDatabaseConnection).mockResolvedValue(connected);
  vi.mocked(schemaStatus).mockResolvedValue(status);
  const response = await GET(new Request("https://example.test/api/health/ready"));
  expect(response.status).toBe(code);
  expect((await response.json()).checks.schema).toBe(expected);
  expect(schemaStatus).toHaveBeenCalledTimes(connected ? 1 : 0);
});
