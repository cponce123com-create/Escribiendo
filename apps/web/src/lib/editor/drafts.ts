/**
 * Borradores locales del manuscrito.
 *
 * El editor guarda una copia del texto en el navegador antes de enviarla al
 * servidor. Si la conexión se cae, si el equipo se suspende o si se cierra la
 * pestaña a mitad de una frase, el trabajo sigue ahí y se puede recuperar.
 *
 * Se usa **IndexedDB** y no `localStorage` por dos razones: un manuscrito
 * completo no cabe cómodamente en `localStorage` (su límite son unos 5 MB y es
 * síncrono, así que bloquea el hilo principal), e IndexedDB permite guardar
 * estructuras sin convertirlas a texto.
 *
 * Privacidad: los borradores son de la persona que escribe y viven en su
 * navegador. En un equipo compartido, quien pueda usar el mismo perfil del
 * sistema operativo podría abrirlos desde las herramientas del navegador.
 * Por eso el borrador se identifica con el identificador de la cuenta y solo
 * se recuperan los de esa cuenta.
 */

import { parseDraftBackup } from "./draft-backup";

export type DraftSyncState = "local" | "syncing" | "synced" | "conflict";

export interface DraftRecord {
  /** Clave: cuenta, libro, sección y, para borradores nuevos, editor. */
  key: string;
  /** Identificador único del editor que produjo esta versión. */
  writerId?: string;
  /** Marca sin contenido que impide resucitar escrituras anteriores ya confirmadas. */
  deleted?: boolean;
  userId: string;
  bookId: string;
  sectionId: string;
  /** Versión del servidor sobre la que se editó. */
  baseVersion: number;
  /** Versión local, para ordenar los cambios. */
  localVersion: number;
  /** Contenido del documento Tiptap, en JSON. */
  content: string;
  /** Fecha de la última modificación local, en ISO. */
  updatedAt: string;
  /** Estado de la sincronización con el servidor. */
  syncState: DraftSyncState;
  /** Versión del servidor en el momento de la última sincronización. */
  serverVersion: number;
}

const DATABASE_NAME = "escribiendo-borradores";
const DATABASE_VERSION = 1;
const STORE_NAME = "borradores";

/** Estado de la memoria, usado cuando IndexedDB no está disponible. */
const memoria = new Map<string, DraftRecord>();

function clave(userId: string, bookId: string, sectionId: string): string {
  return `${userId}:${bookId}:${sectionId}`;
}

/** Cada editor conserva su propia versión; no compara contadores de pestañas distintas. */
export function draftWriterKey(
  userId: string,
  bookId: string,
  sectionId: string,
  writerId: string,
): string {
  return `${clave(userId, bookId, sectionId)}:writer:${writerId}`;
}

function isOlderFromSameWriter(incoming: DraftRecord, current: DraftRecord | undefined): boolean {
  return Boolean(
    incoming.writerId &&
    current?.writerId === incoming.writerId &&
    (incoming.localVersion < current.localVersion ||
      (current.deleted === true && incoming.localVersion === current.localVersion)),
  );
}

/** Indica si el navegador puede usar IndexedDB. */
export function indexedDbDisponible(): boolean {
  return typeof indexedDB !== "undefined";
}

function abrir(): Promise<IDBDatabase | null> {
  if (!indexedDbDisponible()) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let peticion: IDBOpenDBRequest;

    try {
      peticion = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    } catch {
      resolve(null);
      return;
    }

    peticion.onupgradeneeded = () => {
      const db = peticion.result;

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "key" });
        store.createIndex("bookId", "bookId", { unique: false });
        store.createIndex("userId", "userId", { unique: false });
      }
    };

    peticion.onsuccess = () => resolve(peticion.result);
    peticion.onerror = () => resolve(null);
    peticion.onblocked = () => resolve(null);
  });
}

function transaccion<T>(
  db: IDBDatabase,
  modo: IDBTransactionMode,
  operacion: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, modo);
      const peticion = operacion(tx.objectStore(STORE_NAME));

      // El éxito de una petición no garantiza que la transacción haga commit.
      tx.oncomplete = () => resolve(peticion.result);
      tx.onabort = () => resolve(null);
      tx.onerror = () => resolve(null);
      peticion.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Guarda un borrador.
 *
 * Devuelve `true` si se ha escrito en el almacén persistente. Si no es
 * posible, el borrador queda solo en memoria, que sirve mientras la pestaña
 * siga abierta.
 */
export async function saveDraft(record: DraftRecord): Promise<boolean> {
  const currentMemory = memoria.get(record.key);
  if (!isOlderFromSameWriter(record, currentMemory)) memoria.set(record.key, record);

  const db = await abrir();
  if (!db) return false;
  try {
    return await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const request = store.get(record.key);
        request.onsuccess = () => {
          const current = request.result as DraftRecord | undefined;
          if (
            !isOlderFromSameWriter(record, current) &&
            !isOlderFromSameWriter(record, memoria.get(record.key))
          ) {
            store.put(record);
          }
        };
        tx.oncomplete = () => resolve(true);
        tx.onabort = () => resolve(false);
        tx.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  } finally {
    db.close();
  }
}

/** Recupera el borrador de una sección. */
export async function loadDraft(
  userId: string,
  bookId: string,
  sectionId: string,
): Promise<DraftRecord | null> {
  const key = clave(userId, bookId, sectionId);

  const db = await abrir();

  if (!db) {
    return memoria.get(key) ?? null;
  }

  const resultado = await transaccion<DraftRecord>(db, "readonly", (store) => store.get(key));

  db.close();

  return resultado ?? memoria.get(key) ?? null;
}

/** Borra el borrador de una sección. */
export async function deleteDraft(
  userId: string,
  bookId: string,
  sectionId: string,
): Promise<void> {
  const key = clave(userId, bookId, sectionId);

  memoria.delete(key);

  const db = await abrir();

  if (!db) {
    return;
  }

  await transaccion(db, "readwrite", (store) => store.delete(key));

  db.close();
}

/** Borra solo el contenido confirmado, sin eliminar una edición posterior de otra pestaña. */
export async function deleteDraftIfContentMatches(
  userId: string,
  bookId: string,
  sectionId: string,
  content: string,
  recordKey = clave(userId, bookId, sectionId),
  confirmedLocalVersion?: number,
): Promise<void> {
  const base = clave(userId, bookId, sectionId);
  if (recordKey !== base && !recordKey.startsWith(`${base}:writer:`)) return;
  const key = recordKey;
  const writerId = key === base ? undefined : key.slice(`${base}:writer:`.length);
  const tombstone = (version: number): DraftRecord => ({
    key,
    writerId,
    userId,
    bookId,
    sectionId,
    baseVersion: 0,
    serverVersion: 0,
    localVersion: version,
    content: "",
    updatedAt: new Date().toISOString(),
    syncState: "synced",
    deleted: true,
  });
  // Solo el editor que envió el cambio conoce el contador confirmado.
  // Para otros editores y claves antiguas se exige igualdad de contenido.
  function canClear(draft: DraftRecord | undefined): boolean {
    if (writerId && confirmedLocalVersion !== undefined) {
      if (!draft) return true;
      if (draft.writerId !== writerId) return false;
      if (draft.localVersion !== confirmedLocalVersion)
        return draft.localVersion < confirmedLocalVersion;
    }
    return draft?.content === content;
  }

  const currentMemory = memoria.get(key);
  if (canClear(currentMemory)) {
    if (writerId) memoria.set(key, tombstone(confirmedLocalVersion ?? currentMemory!.localVersion));
    else memoria.delete(key);
  }

  const db = await abrir();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      try {
        // La comparación y la limpieza son atómicas frente a otras pestañas.
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const request = store.get(key);
        request.onsuccess = () => {
          const draft = request.result as DraftRecord | undefined;
          if (!canClear(draft)) return;
          if (writerId) store.put(tombstone(confirmedLocalVersion ?? draft!.localVersion));
          else store.delete(key);
        };
        tx.oncomplete = () => resolve();
        tx.onabort = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  } finally {
    db.close();
  }
}

/** Todos los borradores de una cuenta en un libro. */
export async function listDrafts(
  userId: string,
  bookId: string,
  includeDeleted = false,
): Promise<DraftRecord[]> {
  return readDrafts(userId, bookId, includeDeleted);
}

async function readDrafts(
  userId: string,
  bookId: string,
  includeDeleted: boolean,
  sectionId?: string,
): Promise<DraftRecord[]> {
  const matches = (record: DraftRecord) =>
    record.userId === userId &&
    record.bookId === bookId &&
    (sectionId === undefined || record.sectionId === sectionId);
  const db = await abrir();
  const byKey = new Map<string, DraftRecord>();
  if (db) {
    const records = await transaccion<DraftRecord[]>(db, "readonly", (store) => {
      if (sectionId === undefined) return store.index("bookId").getAll(bookId);
      // La clave antigua y las de sus editores comparten prefijo. El límite
      // superior es exclusivo y sigue al separador ":" en el orden de claves.
      const base = clave(userId, bookId, sectionId);
      return store.getAll(IDBKeyRange.bound(base, base + ";", false, true));
    });
    db.close();
    for (const record of records ?? []) {
      if (matches(record)) byKey.set(record.key, record);
    }
  }
  for (const record of memoria.values()) {
    if (!matches(record)) continue;
    const stored = byKey.get(record.key);
    if (!stored || isOlderFromSameWriter(stored, record)) byKey.set(record.key, record);
  }
  return [...byKey.values()]
    .filter((record) => includeDeleted || !record.deleted)
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

/** Devuelve todas las versiones de una sección, incluida la clave anterior a esta función. */
export async function listSectionDrafts(
  userId: string,
  bookId: string,
  sectionId: string,
): Promise<DraftRecord[]> {
  return readDrafts(userId, bookId, false, sectionId);
}

/** Informa si fue imposible leer IndexedDB para no ocultar un respaldo parcial. */
export async function readSectionDraftsForBackup(
  userId: string,
  bookId: string,
  sectionId: string,
): Promise<{ records: DraftRecord[]; storageAvailable: boolean }> {
  const db = await abrir();
  let records: DraftRecord[] | null = null;
  if (db) {
    try {
      records = await transaccion<DraftRecord[]>(db, "readonly", (store) =>
        store.index("bookId").getAll(bookId),
      );
    } finally {
      db.close();
    }
  }
  const byKey = new Map(
    (records ?? [])
      .filter(
        (record) =>
          record.userId === userId && record.bookId === bookId && record.sectionId === sectionId,
      )
      .map((record) => [record.key, record]),
  );
  for (const record of memoria.values()) {
    if (record.userId !== userId || record.bookId !== bookId || record.sectionId !== sectionId)
      continue;
    const stored = byKey.get(record.key);
    if (!stored || isOlderFromSameWriter(stored, record)) byKey.set(record.key, record);
  }
  return {
    records: [...byKey.values()].filter((record) => !record.deleted),
    storageAvailable: records !== null,
  };
}

/** Importa sin reemplazar registros existentes; la transacción es todo o nada. */
export async function importSectionDraftBackup(
  scope: { userId: string; bookId: string; sectionId: string },
  text: string,
): Promise<{ coverage: "stored-and-current" | "current-tab"; requiresRepair: boolean }> {
  const { drafts, coverage } = parseDraftBackup(text, scope);
  const db = await abrir();
  if (!db) throw new Error("No se pudo escribir en el almacenamiento de este equipo.");
  try {
    const records: DraftRecord[] = drafts.map((draft) => {
      const writerId = crypto.randomUUID();
      const { requiresRepair: _requiresRepair, ...data } = draft;
      return {
        ...data,
        ...scope,
        writerId,
        key: draftWriterKey(scope.userId, scope.bookId, scope.sectionId, writerId),
        localVersion: 1,
        syncState: "local",
      };
    });
    await new Promise<void>((resolve, reject) => {
      let tx: IDBTransaction;
      try {
        tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        for (const record of records) store.add(record);
      } catch {
        try {
          tx!.abort();
        } catch {
          /* No se abrió una transacción. */
        }
        reject(new Error("No se pudo importar el respaldo; no se modificaron los borradores."));
        return;
      }
      tx.oncomplete = () => resolve();
      tx.onabort = () =>
        reject(new Error("No se pudo importar el respaldo; no se modificaron los borradores."));
      tx.onerror = () => {
        /* La transacción rechazará al abortarse. */
      };
    });
    for (const record of records) memoria.set(record.key, record);
    return { coverage, requiresRepair: drafts.some((draft) => draft.requiresRepair) };
  } finally {
    db.close();
  }
}

/** Borra todos los borradores de una cuenta en un libro. */
export async function clearDrafts(userId: string, bookId: string): Promise<void> {
  const borradores = await listDrafts(userId, bookId, true);

  for (const borrador of borradores) {
    memoria.delete(borrador.key);
    const db = await abrir();
    if (!db) continue;
    await transaccion(db, "readwrite", (store) => store.delete(borrador.key));
    db.close();
  }
}
