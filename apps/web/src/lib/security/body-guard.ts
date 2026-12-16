import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";

/**
 * Límite de tamaño de las peticiones, antes de que lleguen a Next.
 *
 * Next guarda en memoria el cuerpo completo antes de ejecutar `proxy.ts` o una
 * Server Action, también el de quien no ha iniciado sesión. Con 512 MB, unas
 * decenas de envíos anónimos dejaban el servidor al borde. Aquí el tamaño se
 * decide con las cabeceras, cuando el cuerpo todavía no se ha leído.
 *
 * `server.mjs` carga este archivo directamente con Node: no puede usar alias
 * de importación ni sintaxis que Node no sepa retirar.
 */

/** Sin sesión solo se envían formularios: acceso, invitación, recuperación. */
export const ANONYMOUS_BODY_BYTES = 64 * 1024;
/** Un capítulo llega a 2 MB y un logotipo a 4 MB; el margen es de la codificación. */
export const SESSION_BODY_BYTES = 8 * 1024 * 1024;
/** Un libro de 15 MB más los campos del formulario. Igual que en `next.config.ts`. */
export const IMPORT_BODY_BYTES = 16 * 1024 * 1024;

const IMPORT_PATH = "/books/import";

export const SESSION_REQUIRED_MESSAGE =
  "Tu sesión ha caducado. Inicia sesión en otra pestaña y vuelve a intentarlo.";
const TOO_LARGE_MESSAGE = "El envío es demasiado grande.";
const UNAVAILABLE_MESSAGE = "El servicio no está disponible. Inténtalo de nuevo en un momento.";

export type SessionCheck = (cookieHeader: string | undefined) => Promise<boolean>;

/** Tamaño declarado, `null` si no se conoce o 0 si la petición no lleva cuerpo. */
function declaredLength(request: IncomingMessage): number | null {
  if (request.headers["transfer-encoding"] !== undefined) return null;
  return Number(request.headers["content-length"] ?? 0);
}

function reject(response: ServerResponse, status: number, message: string): void {
  if (response.headersSent) {
    response.destroy();
    return;
  }

  response.writeHead(status, {
    // Next solo muestra el mensaje de error si el tipo es exactamente este.
    "Content-Type": "text/plain",
    "Cache-Control": "no-store",
    // Lo que queda por llegar no se lee: se cierra la conexión.
    Connection: "close",
  });
  response.end(message);
}

/**
 * Corta la petición si el cuerpo supera lo permitido mientras llega.
 *
 * Hace falta cuando el tamaño no se declara. Node entrega cada trozo con
 * `push`, lo lea quien lo lea.
 */
function enforceLimit(request: IncomingMessage, response: ServerResponse, limit: number): void {
  const push = request.push.bind(request);
  // Mientras se consultaba la sesión pudo llegar el principio del cuerpo.
  let received = request.readableLength;

  request.push = (chunk: Buffer | null, encoding?: BufferEncoding): boolean => {
    received += chunk?.length ?? 0;

    if (received > limit) {
      reject(response, 413, TOO_LARGE_MESSAGE);
      request.destroy();
      return false;
    }

    return push(chunk, encoding);
  };
}

/** Envuelve el manejador de Next con el control de tamaño. */
export function guardBody(handle: RequestListener, hasSession: SessionCheck): RequestListener {
  return async (request, response) => {
    const length = declaredLength(request);

    if (length !== null && length <= ANONYMOUS_BODY_BYTES) {
      handle(request, response);
      return;
    }

    const path = (request.url ?? "").split("?")[0]?.replace(/\/+$/u, "");
    const sessionLimit = path === IMPORT_PATH ? IMPORT_BODY_BYTES : SESSION_BODY_BYTES;

    // Demasiado grande con o sin sesión: ni siquiera se consulta la base.
    if (length !== null && length > sessionLimit) {
      reject(response, 413, TOO_LARGE_MESSAGE);
      return;
    }

    let session: boolean;

    try {
      session = await hasSession(request.headers.cookie);
    } catch {
      reject(response, 503, UNAVAILABLE_MESSAGE);
      return;
    }

    if (!session && length !== null) {
      reject(response, 401, SESSION_REQUIRED_MESSAGE);
      return;
    }

    if (length === null) {
      enforceLimit(request, response, session ? sessionLimit : ANONYMOUS_BODY_BYTES);
    }

    handle(request, response);
  };
}
