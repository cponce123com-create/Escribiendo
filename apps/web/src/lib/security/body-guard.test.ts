import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, it, vi } from "vitest";
import {
  ANONYMOUS_BODY_BYTES,
  guardBody,
  IMPORT_BODY_BYTES,
  SESSION_BODY_BYTES,
  type SessionCheck,
} from "./body-guard";

let server: Server;
/** Bytes que llegaron al manejador: lo que Next habría guardado en memoria. */
let reached = 0;

async function start(hasSession: SessionCheck): Promise<void> {
  reached = 0;
  server = createServer(
    guardBody((incoming, response) => {
      incoming.on("data", (chunk: Buffer) => (reached += chunk.length));
      incoming.on("end", () => response.end("ok"));
      incoming.on("error", () => undefined);
    }, hasSession),
  );
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
}

function send(path: string, bytes: number, chunked = false): Promise<number> {
  return new Promise((resolve, reject) => {
    const outgoing = request(
      {
        port: (server.address() as AddressInfo).port,
        host: "127.0.0.1",
        path,
        method: "POST",
        headers: {
          cookie: "sesion=1",
          ...(chunked ? { "transfer-encoding": "chunked" } : { "content-length": bytes }),
        },
      },
      (response) => {
        response.resume();
        resolve(response.statusCode ?? 0);
      },
    );
    // El servidor cierra sin leer el resto: escribir después da error.
    outgoing.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code !== "EPIPE" && error.code !== "ECONNRESET") reject(error);
    });
    for (let sent = 0; sent < bytes; sent += 65_536) {
      outgoing.write(Buffer.alloc(Math.min(65_536, bytes - sent)));
    }
    outgoing.end();
  });
}

afterEach(() => new Promise((resolve) => server.close(resolve)));

it("deja pasar un formulario pequeño sin consultar la sesión", async () => {
  const hasSession = vi.fn<SessionCheck>();
  await start(hasSession);
  expect(await send("/login", ANONYMOUS_BODY_BYTES)).toBe(200);
  expect(hasSession).not.toHaveBeenCalled();
});

it("rechaza un envío grande sin sesión antes de leerlo", async () => {
  await start(async () => false);
  expect(await send("/login", 200_000)).toBe(401);
  expect(await send("/books/import", 200_000)).toBe(401);
  expect(reached).toBe(0);
});

it("con sesión admite un capítulo grande, y un libro solo en la importación", async () => {
  await start(async () => true);
  expect(await send("/books/b/sections/s", 3_000_000)).toBe(200);
  expect(await send("/books/import?x=1", 15_000_000)).toBe(200);
  reached = 0;
  expect(await send("/books/b/sections/s", SESSION_BODY_BYTES + 1)).toBe(413);
  expect(await send("/books/import", IMPORT_BODY_BYTES + 1)).toBe(413);
  expect(reached).toBe(0);
});

it("corta un envío que no declara su tamaño", async () => {
  await start(async () => false);
  expect(await send("/login", 10_000, true)).toBe(200);
  reached = 0;
  expect(await send("/login", 1_000_000, true)).toBe(413);
  expect(reached).toBeLessThanOrEqual(ANONYMOUS_BODY_BYTES);
});

it("si no puede comprobar la sesión, no acepta el envío", async () => {
  await start(async () => {
    throw new Error("sin base de datos");
  });
  expect(await send("/books/import", 200_000)).toBe(503);
  expect(reached).toBe(0);
});
