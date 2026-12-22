import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), find: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSession: mocks.session }));
vi.mock("@/lib/db", () => ({ prisma: { exportJob: { findFirst: mocks.find } } }));
vi.mock("@/lib/export/generate", () => ({ generateFile: vi.fn() }));
vi.mock("@/lib/export/reproduce", () => ({ resolveExportJobInput: vi.fn() }));
vi.mock("@/lib/export/signature", () => ({ verifyDownload: vi.fn(() => true) }));
vi.mock("@/lib/export/file-cache", () => ({ abrirArchivoTemporal: vi.fn(async () => null) }));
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

it.each([
  { label: "diferente", expected: "0".repeat(64), message: "ya no coincide" },
  { label: "ausente", expected: null, message: "no tiene una huella verificable" },
])("rechaza una huella $label y libera la reserva", async ({ expected, message }) => {
  const { generateFile } = await import("@/lib/export/generate");
  const { reservarHuecoDeExportacion, liberarHuecoDeExportacion } =
    await import("@/lib/export/slot");
  const reserva = Symbol("export");
  mocks.session.mockResolvedValue({ user: { id: "u" }, workspace: { id: "w", role: "OWNER" } });
  mocks.find.mockResolvedValue({
    id: "j",
    status: "COMPLETED",
    options: {},
    resultMetadata: expected ? { sha256: expected } : null,
  });
  vi.mocked(reservarHuecoDeExportacion).mockReturnValue(reserva);
  vi.mocked(generateFile).mockResolvedValue({
    bytes: new TextEncoder().encode("contenido"),
    fileName: "libro.txt",
    mimeType: "text/plain",
    metadata: {},
  } as never);
  const response = await GET(new Request("https://example.test/api/exports/j/download"), {
    params: Promise.resolve({ jobId: "j" }),
  });
  expect(response.status).toBe(409);
  expect((await response.json()).error).toContain(message);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(liberarHuecoDeExportacion).toHaveBeenCalledWith(reserva);
});

it("entrega los bytes cuando coinciden con la huella guardada", async () => {
  const { createHash } = await import("node:crypto");
  const { generateFile } = await import("@/lib/export/generate");
  const { reservarHuecoDeExportacion } = await import("@/lib/export/slot");
  const bytes = new TextEncoder().encode("contenido");
  mocks.session.mockResolvedValue({ user: { id: "u" }, workspace: { id: "w", role: "OWNER" } });
  mocks.find.mockResolvedValue({
    id: "j",
    status: "COMPLETED",
    options: {},
    resultMetadata: { sha256: createHash("sha256").update(bytes).digest("hex") },
  });
  vi.mocked(reservarHuecoDeExportacion).mockReturnValue(Symbol("export"));
  vi.mocked(generateFile).mockResolvedValue({
    bytes,
    fileName: "libro.txt",
    mimeType: "text/plain",
    metadata: {},
  } as never);
  const response = await GET(new Request("https://example.test/api/exports/j/download"), {
    params: Promise.resolve({ jobId: "j" }),
  });
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("contenido");
});
