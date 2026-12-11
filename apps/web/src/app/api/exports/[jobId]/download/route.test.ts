import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), find: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSession: mocks.session }));
vi.mock("@/lib/db", () => ({ prisma: { exportJob: { findFirst: mocks.find } } }));
vi.mock("@/lib/export/generate", () => ({ generateFile: vi.fn() }));
vi.mock("@/lib/export/reproduce", () => ({ resolveExportJobInput: vi.fn() }));
vi.mock("@/lib/export/signature", () => ({ verifyDownload: vi.fn(() => true) }));
vi.mock("@/lib/export/slot", () => ({
  reservarHuecoDeExportacion: vi.fn(),
  liberarHuecoDeExportacion: vi.fn(),
}));
vi.mock("@/lib/security/rate-limit", () => ({
  consumeRateLimit: vi.fn(() => ({ allowed: true })),
}));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }));

import { GET } from "./route";

it("rechaza la descarga si el rol actual perdió el permiso de exportar", async () => {
  mocks.session.mockResolvedValue({ user: { id: "u" }, workspace: { id: "w", role: "REVIEWER" } });
  const response = await GET(new Request("https://example.test/api/exports/j/download"), {
    params: Promise.resolve({ jobId: "j" }),
  });
  expect(response.status).toBe(403);
  expect(mocks.find).not.toHaveBeenCalled();
});

it("explica un logotipo inaccesible al descargar y libera la reserva", async () => {
  const { AppError } = await import("@/lib/errors");
  const { generateFile } = await import("@/lib/export/generate");
  const { reservarHuecoDeExportacion, liberarHuecoDeExportacion } =
    await import("@/lib/export/slot");
  const reserva = Symbol("export");
  mocks.session.mockResolvedValue({ user: { id: "u" }, workspace: { id: "w", role: "OWNER" } });
  mocks.find.mockResolvedValue({ id: "j", status: "COMPLETED", options: {} });
  vi.mocked(reservarHuecoDeExportacion).mockReturnValue(reserva);
  vi.mocked(generateFile).mockRejectedValue(
    new AppError("SERVICE_UNAVAILABLE", "Falta el logotipo.", 503),
  );
  const response = await GET(new Request("https://example.test/api/exports/j/download"), {
    params: Promise.resolve({ jobId: "j" }),
  });
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "Falta el logotipo." });
  expect(liberarHuecoDeExportacion).toHaveBeenCalledWith(reserva);
});
