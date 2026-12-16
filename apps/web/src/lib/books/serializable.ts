/**
 * Indica si Postgres canceló la transacción por un choque con otra.
 *
 * Prisma lo notifica como P2034, salvo cuando el choque ocurre en una consulta
 * escrita a mano: entonces llega como P2010 con el código de Postgres dentro.
 */
export function isSerializationConflict(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) return false;
  if (error.code === "P2034") return true;
  if (error.code !== "P2010" || !("meta" in error)) return false;

  const meta = error.meta as { code?: unknown } | null | undefined;
  return meta?.code === "40001" || meta?.code === "40P01";
}

/** Retry only database serialization/deadlock aborts; never application conflicts. */
export async function withSerializableRetry<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= 2 || !isSerializationConflict(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 20 * 2 ** attempt));
    }
  }
}
