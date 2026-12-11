"use client";

import { useState, type ChangeEvent } from "react";
import {
  createDraftBackup,
  MAX_DRAFT_BACKUP_BYTES,
  parseDraftBackup,
} from "@/lib/editor/draft-backup";
import {
  importSectionDraftBackup,
  readSectionDraftsForBackup,
  type DraftRecord,
} from "@/lib/editor/drafts";

interface DraftBackupPanelProps {
  userId: string;
  bookId: string;
  sectionId: string;
  getCurrentDraft: () => DraftRecord | null;
  onImported: () => void;
}

/** Los archivos permanecen en el navegador; no se envían al servidor. */
export function DraftBackupPanel({
  userId,
  bookId,
  sectionId,
  getCurrentDraft,
  onImported,
}: DraftBackupPanelProps) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scope = { userId, bookId, sectionId };

  async function download(): Promise<void> {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const { records, storageAvailable } = await readSectionDraftsForBackup(
        userId,
        bookId,
        sectionId,
      );
      const current = getCurrentDraft();
      if (
        current &&
        !records.some(
          (item) => item.content === current.content && item.baseVersion === current.baseVersion,
        )
      )
        records.push(current);
      const text = createDraftBackup(
        records,
        scope,
        storageAvailable ? "stored-and-current" : "current-tab",
      );
      const requiresRepair = parseDraftBackup(text, scope).drafts.some(
        (draft) => draft.requiresRepair,
      );
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `borradores-${sectionId}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      const coverageMessage = storageAvailable
        ? "Respaldo preparado. Contiene texto privado: guárdalo en un lugar seguro."
        : "Respaldo parcial: no se pudo leer el almacenamiento del navegador. Solo incluye lo disponible en esta pestaña; otras versiones pueden faltar. Guárdalo en un lugar seguro.";
      setMessage(
        requiresRepair
          ? `${coverageMessage} Hay versiones que el editor no puede abrir y requieren reparación.`
          : coverageMessage,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo preparar el respaldo.");
    } finally {
      setBusy(false);
    }
  }

  async function upload(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      if (file.size > MAX_DRAFT_BACKUP_BYTES)
        throw new Error("El archivo supera el límite de 50 MB.");
      const result = await importSectionDraftBackup(scope, await file.text());
      const coverageMessage =
        result.coverage === "current-tab"
          ? "Respaldo parcial importado sin reemplazar borradores; otras versiones pueden faltar. Guarda tus cambios y vuelve a abrir esta sección para revisarlo."
          : "Respaldo importado sin reemplazar borradores. Guarda tus cambios y vuelve a abrir esta sección para revisarlo.";
      setMessage(
        result.requiresRepair
          ? `${coverageMessage} Hay versiones que el editor no puede abrir y requieren reparación.`
          : coverageMessage,
      );
      try {
        onImported();
      } catch {
        // La importación ya está confirmada; se puede revisar al reabrir.
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo importar el respaldo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="panel p-5">
      <summary>Respaldo de borradores de esta sección</summary>
      <p>
        El respaldo incluye las versiones locales de esta sección y conserva su contenido y formato.
        Solo puede importarse en la misma cuenta, libro y sección.
      </p>
      <p>
        No incluye cambios que otras pestañas aún no hayan registrado en el navegador. Guarda el
        archivo en un lugar seguro.
      </p>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={busy}
        onClick={() => void download()}
      >
        Descargar respaldo local
      </button>
      <div>
        <label className="field-label" htmlFor="importar-respaldo-borradores">
          Importar respaldo local
        </label>
        <input
          id="importar-respaldo-borradores"
          type="file"
          accept="application/json,.json"
          disabled={busy}
          onChange={(event) => void upload(event)}
        />
      </div>
      {message ? <p role="status">{message}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
    </details>
  );
}
