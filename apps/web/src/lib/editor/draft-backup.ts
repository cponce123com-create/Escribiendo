import { parseTiptapDocument } from "@escribiendo/book-schema";
import type { DraftRecord } from "./drafts";

/** Límite compartido por exportación e importación para no crear copias irrecuperables. */
export const MAX_DRAFT_BACKUP_BYTES = 50 * 1024 * 1024;
const MAX_DRAFTS = 1000;
const FORMAT = "escribiendo-section-drafts";

export interface DraftBackupScope {
  userId: string;
  bookId: string;
  sectionId: string;
}

export interface DraftBackupItem {
  content: string;
  baseVersion: number;
  serverVersion: number;
  updatedAt: string;
  /** Se conserva el texto original aun si el editor no puede abrirlo. */
  requiresRepair: boolean;
}

export interface DraftBackup {
  format: typeof FORMAT;
  version: 1;
  scope: DraftBackupScope;
  exportedAt: string;
  coverage: "stored-and-current" | "current-tab";
  drafts: DraftBackupItem[];
}

function validVersion(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/** Valida el formato y el ámbito antes de intentar escribir nada. */
export function parseDraftBackup(text: string, scope: DraftBackupScope): DraftBackup {
  if (new TextEncoder().encode(text).byteLength > MAX_DRAFT_BACKUP_BYTES) {
    throw new Error("El archivo supera el límite de 50 MB.");
  }
  try {
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    const input = value as Record<string, unknown>;
    const source = input.scope as Record<string, unknown> | null;
    if (
      input.format !== FORMAT ||
      input.version !== 1 ||
      !source ||
      typeof source !== "object" ||
      source.userId !== scope.userId ||
      source.bookId !== scope.bookId ||
      source.sectionId !== scope.sectionId ||
      (input.coverage !== "stored-and-current" && input.coverage !== "current-tab") ||
      typeof input.exportedAt !== "string" ||
      !Number.isFinite(Date.parse(input.exportedAt)) ||
      !Array.isArray(input.drafts) ||
      input.drafts.length === 0 ||
      input.drafts.length > MAX_DRAFTS
    )
      throw new Error();
    const drafts: DraftBackupItem[] = input.drafts.map((item: unknown) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error();
      const candidate = item as Record<string, unknown>;
      if (
        typeof candidate.content !== "string" ||
        !validVersion(candidate.baseVersion) ||
        !validVersion(candidate.serverVersion) ||
        typeof candidate.updatedAt !== "string" ||
        !Number.isFinite(Date.parse(candidate.updatedAt))
      )
        throw new Error();
      let requiresRepair = false;
      try {
        parseTiptapDocument(JSON.parse(candidate.content));
      } catch {
        requiresRepair = true;
      }
      return {
        content: candidate.content,
        baseVersion: candidate.baseVersion,
        serverVersion: candidate.serverVersion,
        updatedAt: candidate.updatedAt,
        requiresRepair,
      };
    });
    return {
      format: FORMAT,
      version: 1,
      scope,
      exportedAt: input.exportedAt,
      coverage: input.coverage,
      drafts,
    };
  } catch {
    throw new Error("El archivo no es válido o no corresponde a esta cuenta, libro y sección.");
  }
}

/** Crea una copia con el documento completo, sin marcas de borrado ni claves internas. */
export function createDraftBackup(
  records: DraftRecord[],
  scope: DraftBackupScope,
  coverage: DraftBackup["coverage"] = "stored-and-current",
): string {
  const drafts = records
    .filter(
      (item) =>
        !item.deleted &&
        item.userId === scope.userId &&
        item.bookId === scope.bookId &&
        item.sectionId === scope.sectionId,
    )
    .map(({ content, baseVersion, serverVersion, updatedAt }) => ({
      content,
      baseVersion,
      serverVersion,
      updatedAt,
    }));
  if (drafts.length === 0) throw new Error("No hay borradores pendientes para respaldar.");
  if (drafts.length > MAX_DRAFTS)
    throw new Error(
      "Hay más de 1000 borradores; el respaldo no puede prepararse en un solo archivo.",
    );
  const text = JSON.stringify({
    format: FORMAT,
    version: 1,
    scope,
    exportedAt: new Date().toISOString(),
    coverage,
    drafts,
  });
  // El mismo validador garantiza que una copia exportada pueda importarse.
  parseDraftBackup(text, scope);
  return text;
}
