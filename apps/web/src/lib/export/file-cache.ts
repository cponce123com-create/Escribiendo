import "server-only";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { logger } from "@/lib/logger";

/**
 * Copia temporal del último archivo generado.
 *
 * Generar y descargar componían el libro dos veces: el doble de memoria, el
 * doble de descargas de imágenes y, si una fallaba solo la segunda vez, una
 * huella distinta y un error 409. La copia vive en el disco temporal de la
 * instancia, dura lo que el enlace firmado y puede faltar sin consecuencias:
 * entonces la descarga vuelve a generar el archivo.
 */
const DIRECTORY = path.join(tmpdir(), "escribiendo-exportaciones");
const LIFETIME_MS = 15 * 60 * 1_000;
/** El disco de la instancia es pequeño y un PDF ilustrado pasa de 30 MB. */
const MAX_FILES = 4;

function fileFor(jobId: string, sha256: string): string | null {
  return /^[A-Za-z0-9-]{1,64}$/u.test(jobId) && /^[a-f0-9]{64}$/u.test(sha256)
    ? path.join(DIRECTORY, `${jobId}.${sha256}`)
    : null;
}

async function prune(): Promise<void> {
  const names = await readdir(DIRECTORY);
  const entries = await Promise.all(
    names.map(async (name) => {
      const file = path.join(DIRECTORY, name);
      const info = await stat(file).catch(() => null);
      return { file, modified: info?.mtimeMs ?? 0 };
    }),
  );
  const oldest = Date.now() - LIFETIME_MS;

  await Promise.all(
    entries
      .sort((a, b) => b.modified - a.modified)
      .filter((entry, index) => index >= MAX_FILES || entry.modified < oldest)
      .map((entry) => rm(entry.file, { force: true })),
  );
}

/** Guarda el archivo recién generado. Si el disco falla, se sigue sin copia. */
export async function guardarArchivoTemporal(
  jobId: string,
  sha256: string,
  bytes: Uint8Array,
): Promise<void> {
  const file = fileFor(jobId, sha256);
  if (!file) return;

  try {
    await mkdir(DIRECTORY, { recursive: true, mode: 0o700 });
    await writeFile(file, bytes, { mode: 0o600 });
    await prune();
  } catch (error) {
    await rm(file, { force: true }).catch(() => undefined);
    logger.warn("export.temp_file_error", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
  }
}

async function hashOf(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/** Abre la copia si sigue vigente y coincide con la huella del trabajo. */
export async function abrirArchivoTemporal(
  jobId: string,
  sha256: string | null,
): Promise<{ stream: ReadableStream<Uint8Array>; bytes: number } | null> {
  const file = sha256 ? fileFor(jobId, sha256) : null;
  if (!file || !sha256) return null;

  try {
    const info = await stat(file);
    if (info.mtimeMs < Date.now() - LIFETIME_MS || (await hashOf(file)) !== sha256) return null;

    return {
      stream: Readable.toWeb(createReadStream(file)) as ReadableStream<Uint8Array>,
      bytes: info.size,
    };
  } catch {
    return null;
  }
}
