import { describe, expect, it } from "vitest";
import { createDraftBackup, parseDraftBackup } from "./draft-backup";
import type { DraftRecord } from "./drafts";

const scope = { userId: "u", bookId: "b", sectionId: "s" };
const content = JSON.stringify({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "Texto íntegro 📝", marks: [{ type: "bold" }] }],
    },
  ],
});
function draft(extra: Partial<DraftRecord> = {}): DraftRecord {
  return {
    key: "u:b:s:writer:one",
    writerId: "one",
    ...scope,
    content,
    baseVersion: 3,
    serverVersion: 4,
    localVersion: 8,
    updatedAt: "2026-12-11T10:00:00.000Z",
    syncState: "local",
    ...extra,
  };
}

describe("respaldo local de una sección", () => {
  it("conserva el documento completo y excluye otras cuentas, secciones y marcas de borrado", () => {
    const text = createDraftBackup(
      [
        draft(),
        draft({ key: "other", userId: "otra", content: "contenido ajeno" }),
        draft({ key: "other-section", sectionId: "otra" }),
        draft({ key: "deleted", deleted: true, content: "" }),
      ],
      scope,
    );
    const backup = parseDraftBackup(text, scope);
    expect(backup.drafts).toHaveLength(1);
    expect(backup.drafts[0]).toMatchObject({ content, baseVersion: 3, serverVersion: 4 });
    expect(text).not.toContain("contenido ajeno");
    expect(text).not.toContain("writer:one");
  });

  it("rechaza una copia de otra cuenta, libro o sección", () => {
    const text = createDraftBackup([draft()], scope);
    for (const changed of [
      { ...scope, userId: "otro" },
      { ...scope, bookId: "otro" },
      { ...scope, sectionId: "otra" },
    ])
      expect(() => parseDraftBackup(text, changed)).toThrow(/no corresponde/u);
  });

  it("conserva documentos dañados y rechaza metadatos inválidos", () => {
    const exported = parseDraftBackup(
      createDraftBackup([draft({ content: "{incompleto" })], scope),
      scope,
    );
    expect(exported.drafts[0]).toMatchObject({ content: "{incompleto", requiresRepair: true });
    const value = JSON.parse(createDraftBackup([draft()], scope));
    value.drafts[0].content = '{"type":"ajeno"}';
    const damaged = parseDraftBackup(JSON.stringify(value), scope);
    expect(damaged.drafts[0]).toMatchObject({ content: '{"type":"ajeno"}', requiresRepair: true });
    value.drafts[0].content = content;
    value.drafts[0].baseVersion = -1;
    expect(() => parseDraftBackup(JSON.stringify(value), scope)).toThrow(/no es válido/u);
    expect(() => parseDraftBackup("{", scope)).toThrow(/no es válido/u);
  });

  it("no crea un respaldo vacío", () => {
    expect(() => createDraftBackup([], scope)).toThrow(/No hay borradores/u);
  });
});

describe("fallos de almacenamiento", () => {
  it("marca como parcial la lectura cuando IndexedDB no abre", async () => {
    const { readSectionDraftsForBackup } = await import("./drafts");
    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      value: {
        open: () => {
          throw new Error("bloqueada");
        },
      },
    });
    try {
      const result = await readSectionDraftsForBackup(scope.userId, scope.bookId, scope.sectionId);
      expect(result.storageAvailable).toBe(false);
      expect(
        parseDraftBackup(createDraftBackup([draft()], scope, "current-tab"), scope).coverage,
      ).toBe("current-tab");
    } finally {
      Reflect.deleteProperty(globalThis, "indexedDB");
    }
  });

  it("no añade copias en memoria si se aborta la transacción de importación", async () => {
    const { importSectionDraftBackup, listSectionDrafts } = await import("./drafts");
    const tx = {
      objectStore: () => ({ add: () => ({}) }),
      oncomplete: null as null | (() => void),
      onabort: null as null | (() => void),
      onerror: null as null | (() => void),
      abort: () => {},
    };
    const openRequest = {
      result: {
        transaction: () => {
          queueMicrotask(() => tx.onabort?.());
          return tx;
        },
        close: () => {},
      },
      onsuccess: null as null | (() => void),
    };
    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      value: {
        open: () => {
          queueMicrotask(() => openRequest.onsuccess?.());
          return openRequest;
        },
      },
    });
    try {
      await expect(
        importSectionDraftBackup(scope, createDraftBackup([draft()], scope)),
      ).rejects.toThrow(/no se modificaron/u);
    } finally {
      Reflect.deleteProperty(globalThis, "indexedDB");
    }
    expect(await listSectionDrafts(scope.userId, scope.bookId, scope.sectionId)).toEqual([]);
  });
});
