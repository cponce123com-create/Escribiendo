import "server-only";
import { AppError } from "@/lib/errors";
import { consumeRateLimit } from "@/lib/security/rate-limit";

/**
 * Componer es lo más caro que hace el servidor. Sesenta muestras por minuto
 * sobran para probar diseños y evitan que una sola cuenta lo acapare.
 */
export function assertPreviewRate(userId: string): void {
  const rate = consumeRateLimit({
    scope: "layout-preview",
    identifier: userId,
    limit: 60,
    windowMs: 60_000,
  });

  if (!rate.allowed) {
    throw new AppError("RATE_LIMITED", "Demasiadas muestras seguidas. Espera unos segundos.", 429);
  }
}
