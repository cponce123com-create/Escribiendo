import { createHash } from "node:crypto";
import { parseTiptapDocument } from "@escribiendo/book-schema";

function digest(json: string) {
  return createHash("sha256").update(json, "utf8").digest("hex");
}

/** JSONB puede reordenar claves, incluso en las marcas y atributos. El orden del texto sí importa. */
export function characterContentHash(value: unknown): string {
  return digest(
    JSON.stringify(value, (_key, item) =>
      item && typeof item === "object" && !Array.isArray(item)
        ? Object.fromEntries(
            Object.keys(item)
              .sort()
              .map((key) => [key, item[key]]),
          )
        : item,
    ),
  );
}

/** Tareas y sugerencias previas usaban el orden del editor o el devuelto por PostgreSQL. */
export function matchesCharacterContent(value: unknown, expected: string): boolean {
  if (characterContentHash(value) === expected || digest(JSON.stringify(value)) === expected)
    return true;
  try {
    return digest(JSON.stringify(parseTiptapDocument(value))) === expected;
  } catch {
    return false;
  }
}
