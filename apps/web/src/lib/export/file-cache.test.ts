import { createHash, randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }));

import { abrirArchivoTemporal, guardarArchivoTemporal } from "./file-cache";

const bytes = new TextEncoder().encode("contenido");
const sha256 = createHash("sha256").update(bytes).digest("hex");

it("devuelve el mismo archivo que se generó", async () => {
  const id = randomUUID();
  await guardarArchivoTemporal(id, sha256, bytes);
  const stored = await abrirArchivoTemporal(id, sha256);

  expect(stored?.bytes).toBe(bytes.length);
  expect(await new Response(stored?.stream).text()).toBe("contenido");
});

it("no entrega una copia de otro trabajo, alterada o con una ruta manipulada", async () => {
  const id = randomUUID();
  await guardarArchivoTemporal(id, sha256, new Uint8Array([1]));

  expect(await abrirArchivoTemporal(id, sha256)).toBeNull();
  expect(await abrirArchivoTemporal(randomUUID(), sha256)).toBeNull();
  expect(await abrirArchivoTemporal("../../etc/passwd", sha256)).toBeNull();
  expect(await abrirArchivoTemporal(id, null)).toBeNull();
});
