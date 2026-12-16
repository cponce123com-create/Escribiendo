import "server-only";
import { prisma } from "@/lib/db";
import { isProduction } from "@/lib/env";
import { hashToken } from "./tokens";

/** Con `__Host-`, el navegador exige `Secure` y no admite la cookie de un subdominio. */
export function sessionCookieName(): string {
  return isProduction() ? "__Host-escribiendo_session" : "escribiendo_session";
}

/** Valor de una cookie en la cabecera `Cookie`, o `null` si no está. */
export function readCookie(header: string | undefined, name: string): string | null {
  for (const pair of header?.split(";") ?? []) {
    const separator = pair.indexOf("=");
    if (separator > 0 && pair.slice(0, separator).trim() === name) {
      return pair.slice(separator + 1).trim() || null;
    }
  }

  return null;
}

/**
 * Indica si la cabecera trae una sesión en vigor.
 *
 * Solo sirve para decidir si se acepta un envío grande: los permisos de cada
 * operación se comprueban después, con `getSession`.
 */
export async function hasActiveSession(cookieHeader: string | undefined): Promise<boolean> {
  const token = readCookie(cookieHeader, sessionCookieName());
  if (!token) return false;

  const session = await prisma.session.findFirst({
    where: {
      tokenHash: hashToken(token),
      revokedAt: null,
      expiresAt: { gt: new Date() },
      user: { isActive: true, deletedAt: null },
    },
    select: { id: true },
  });

  return session !== null;
}
