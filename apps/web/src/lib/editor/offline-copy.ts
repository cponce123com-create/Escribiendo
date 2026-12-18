import type { JSONContent } from "@tiptap/core";
export interface Copy {
  userId: string;
  bookId: string;
  sectionId: string;
  version: number;
  title: string;
  doc: JSONContent;
}
export interface Envelope {
  id: string;
  revision: number;
  salt: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
  updated: number;
}
export async function derive(pass: string, salt: Envelope["salt"]) {
  const raw = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pass),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
function params(id: string, iv: Envelope["iv"]) {
  return { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(id) };
}
export async function unlock(record: Envelope, pass: string) {
  const key = await derive(pass, record.salt);
  const bytes = await crypto.subtle.decrypt(params(record.id, record.iv), key, record.data);
  return { key, copy: JSON.parse(new TextDecoder().decode(bytes)) as Copy };
}
async function openCopies() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("escribiendo-offline", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("copies", { keyPath: "id" });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}
export async function listCopies() {
  const db = await openCopies();
  try {
    return await new Promise<Envelope[]>((resolve, reject) => {
      const req = db.transaction("copies").objectStore("copies").getAll();
      req.onerror = () => reject(req.error);
      req.onsuccess = () =>
        resolve(req.result.sort((a: Envelope, b: Envelope) => b.updated - a.updated));
    });
  } finally {
    db.close();
  }
}
export async function persist(
  id: string,
  revision: number,
  copy: Copy,
  key: CryptoKey,
  salt: Envelope["salt"],
) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    params(id, iv),
    key,
    new TextEncoder().encode(JSON.stringify(copy)),
  );
  const db = await openCopies();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("copies", "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(Error("Conflicto o falta de espacio"));
      const store = tx.objectStore("copies"),
        req = store.get(id);
      req.onsuccess = () => {
        if ((req.result?.revision ?? 0) !== revision) {
          tx.abort();
          return;
        }
        store.put({ id, revision: revision + 1, data, salt, iv, updated: Date.now() });
      };
    });
  } finally {
    db.close();
  }
}
export async function removeCopy(id: string, revision: number) {
  const db = await openCopies();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("copies", "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(Error());
      const store = tx.objectStore("copies"),
        req = store.get(id);
      req.onsuccess = () => {
        if (req.result?.revision === revision) store.delete(id);
        else tx.abort();
      };
    });
  } finally {
    db.close();
  }
}
