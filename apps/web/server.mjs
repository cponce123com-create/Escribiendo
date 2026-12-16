/**
 * Servidor de producción.
 *
 * Es `next start` con un control previo: el tamaño de cada petición se
 * comprueba antes de que Next la guarde en memoria. Ver `body-guard.ts`.
 */
import { createServer } from "node:http";
import next from "next";
import { guardBody } from "./src/lib/security/body-guard.ts";

process.env.NODE_ENV ??= "production";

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
