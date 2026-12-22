/**
 * Servidor de producción.
 *
 * Es `next start` con un control previo: el tamaño de cada petición se
 * comprueba antes de que Next la guarde en memoria. Ver `body-guard.ts`.
 */
import { createServer } from "node:http";
import path from "node:path";
import next from "next";
import { guardBody } from "./src/lib/security/body-guard.ts";

process.env.NODE_ENV ??= "production";

// En Linux, glibc reserva un bloque de memoria por hilo y casi no lo devuelve:
// tras exportar un libro ilustrado el proceso se quedaba con el doble de lo que
// usaba y superaba los 512 MB de la instancia. Este ajuste solo se lee al
// arrancar, así que el proceso se sustituye a sí mismo una vez.
if (process.platform === "linux" && !process.env.MALLOC_ARENA_MAX && process.execve) {
  try {
    process.execve(
      process.execPath,
      // La misma línea de comando que usa `pnpm start`, para reconocer el proceso.
      ["node", ...process.execArgv, path.relative(process.cwd(), import.meta.filename)],
      { ...process.env, MALLOC_ARENA_MAX: "2" },
    );
  } catch {
    // Sin este ajuste el servidor funciona igual; solo gasta más memoria.
  }
}

const port = Number(process.env.PORT ?? 3000);
const hostname = "0.0.0.0";
const app = next({ dev: false, dir: import.meta.dirname, hostname, port });

await app.prepare();

// La deja lista `instrumentation.ts`, en este mismo proceso, para no abrir otra
// conexión a la base. Si faltara, ningún envío grande se aceptaría.
const hasSession = (cookies) => {
  const check = globalThis.__escribiendoHasActiveSession;
  if (!check) throw new Error("La comprobación de sesión no está disponible.");
  return check(cookies);
};

const server = createServer(guardBody(app.getRequestHandler(), hasSession));

server.listen(port, hostname, () => {
  process.stdout.write(`Escribiendo escucha en el puerto ${port}.\n`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    // Deja terminar los guardados en curso; las conexiones en reposo se cierran.
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 20_000).unref();
  });
}
