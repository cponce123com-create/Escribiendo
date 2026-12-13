import { beforeEach, describe, expect, it } from "vitest";
import {
  clearDrafts,
  deleteDraft,
  deleteDraftIfContentMatches,
  draftWriterKey,
  listSectionDrafts,
  indexedDbDisponible,
  listDrafts,
  loadDraft,
  saveDraft,
  type DraftRecord,
} from "./drafts";

function borrador(sectionId: string, extra: Partial<DraftRecord> = {}): DraftRecord {
  return {
    key: `usuario:libro:${sectionId}`,
    userId: "usuario",
    bookId: "libro",
    sectionId,
    baseVersion: 3,
    localVersion: 7,
    content: '{"type":"doc","content":[]}',
    updatedAt: "2026-10-20T10:00:00.000Z",
    syncState: "local",
    serverVersion: 3,
    ...extra,
  };
}

describe("almacén de borradores", () => {
  beforeEach(async () => {
    await clearDrafts("usuario", "libro");
  });

  it("guarda y recupera un borrador", async () => {
    await saveDraft(borrador("seccion-1"));

    const recuperado = await loadDraft("usuario", "libro", "seccion-1");

    expect(recuperado).not.toBeNull();
    expect(recuperado?.localVersion).toBe(7);
    expect(recuperado?.content).toContain("doc");
  });

  it("no devuelve el borrador de otra cuenta", async () => {
    await saveDraft(borrador("seccion-1", { userId: "otro", key: "otro:libro:seccion-1" }));

    const recuperado = await loadDraft("usuario", "libro", "seccion-1");

    expect(recuperado).toBeNull();
  });

  it("borra un borrador", async () => {
    await saveDraft(borrador("seccion-1"));
    await deleteDraft("usuario", "libro", "seccion-1");

    expect(await loadDraft("usuario", "libro", "seccion-1")).toBeNull();
  });

  it("conserva un borrador más nuevo al limpiar contenido confirmado", async () => {
    await saveDraft(borrador("seccion-1", { content: "versión posterior" }));
    await deleteDraftIfContentMatches("usuario", "libro", "seccion-1", "versión confirmada");
    expect((await loadDraft("usuario", "libro", "seccion-1"))?.content).toBe("versión posterior");
    await deleteDraftIfContentMatches("usuario", "libro", "seccion-1", "versión posterior");
    expect(await loadDraft("usuario", "libro", "seccion-1")).toBeNull();
  });

  it("conserva las versiones de dos editores y rechaza una escritura anterior del mismo editor", async () => {
    const first = borrador("seccion-1", {
      writerId: "primera",
      key: draftWriterKey("usuario", "libro", "seccion-1", "primera"),
      localVersion: 3,
      content: "primera nueva",
    });
    const second = borrador("seccion-1", {
      writerId: "segunda",
      key: draftWriterKey("usuario", "libro", "seccion-1", "segunda"),
      localVersion: 1,
      content: "segunda",
    });
    await saveDraft(first);
    await saveDraft(second);
    await saveDraft({ ...first, localVersion: 2, content: "primera antigua" });
    const drafts = await listSectionDrafts("usuario", "libro", "seccion-1");
    expect(drafts.map((draft) => draft.content).sort()).toEqual(["primera nueva", "segunda"]);
    await deleteDraftIfContentMatches("usuario", "libro", "seccion-1", first.content, first.key);
    expect(
      (await listSectionDrafts("usuario", "libro", "seccion-1")).map((draft) => draft.content),
    ).toEqual(["segunda"]);
  });

  it("no resucita una escritura anterior después de confirmar y limpiar", async () => {
    const key = draftWriterKey("usuario", "libro", "seccion-1", "escritora");
    const current = borrador("seccion-1", {
      key,
      writerId: "escritora",
      localVersion: 5,
      content: "confirmada",
    });
    await saveDraft(current);
    await deleteDraftIfContentMatches("usuario", "libro", "seccion-1", current.content, key, 5);
    await saveDraft({ ...current, localVersion: 4, content: "antigua" });
    expect(await listSectionDrafts("usuario", "libro", "seccion-1")).toEqual([]);
    await saveDraft({ ...current, localVersion: 5, content: "confirmada" });
    expect(await listSectionDrafts("usuario", "libro", "seccion-1")).toEqual([]);
    await saveDraft({ ...current, localVersion: 6, content: "edición nueva" });
    expect(
      (await listSectionDrafts("usuario", "libro", "seccion-1")).map((draft) => draft.content),
    ).toEqual(["edición nueva"]);
  });

  it("conserva una edición posterior aunque repita el texto confirmado", async () => {
    const key = draftWriterKey("usuario", "libro", "seccion-1", "autor");
    const newer = borrador("seccion-1", { key, writerId: "autor", localVersion: 6 });
    await saveDraft(newer);
    await deleteDraftIfContentMatches("usuario", "libro", "seccion-1", newer.content, key, 5);
    expect(await listSectionDrafts("usuario", "libro", "seccion-1")).toEqual([newer]);
  });

  it("retira versiones anteriores si la confirmación se adelanta al guardado local", async () => {
    const key = draftWriterKey("usuario", "libro", "seccion-1", "autor");
    const older = borrador("seccion-1", { key, writerId: "autor", localVersion: 4 });
    await saveDraft(older);
    await deleteDraftIfContentMatches("usuario", "libro", "seccion-1", "nuevo", key, 5);
    await saveDraft({ ...older, localVersion: 5, content: "nuevo" });
    expect(await listSectionDrafts("usuario", "libro", "seccion-1")).toEqual([]);
  });

  it("protege también una limpieza anterior al primer commit local", async () => {
    const key = draftWriterKey("usuario", "libro", "seccion-1", "tardía");
    await deleteDraftIfContentMatches("usuario", "libro", "seccion-1", "confirmada", key, 5);
    await saveDraft(
      borrador("seccion-1", { key, writerId: "tardía", localVersion: 4, content: "antigua" }),
    );
    expect(await listSectionDrafts("usuario", "libro", "seccion-1")).toEqual([]);
  });

  it("incluye borradores anteriores al cambio junto con los de un editor nuevo", async () => {
    const legacy = borrador("seccion-1", { content: "borrador anterior" });
    const current = borrador("seccion-1", {
      key: draftWriterKey("usuario", "libro", "seccion-1", "nueva"),
      writerId: "nueva",
      content: "borrador nuevo",
    });
    await saveDraft(legacy);
    await saveDraft(current);
    expect(
      (await listSectionDrafts("usuario", "libro", "seccion-1"))
        .map((draft) => draft.content)
        .sort(),
    ).toEqual(["borrador anterior", "borrador nuevo"]);
  });

  it("lista los borradores de un libro, del más reciente al más antiguo", async () => {
    await saveDraft(borrador("seccion-1", { updatedAt: "2026-10-20T10:00:00.000Z" }));
    await saveDraft(borrador("seccion-2", { updatedAt: "2026-10-21T10:00:00.000Z" }));

    const lista = await listDrafts("usuario", "libro");

    expect(lista.map((registro) => registro.sectionId)).toEqual(["seccion-2", "seccion-1"]);
  });

  it("no lista los borradores de otro libro", async () => {
    await saveDraft(
      borrador("seccion-1", { bookId: "otro-libro", key: "usuario:otro-libro:seccion-1" }),
    );

    expect(await listDrafts("usuario", "libro")).toHaveLength(0);
  });

  it("limpia todos los borradores de un libro", async () => {
    await saveDraft(borrador("seccion-1"));
    await saveDraft(borrador("seccion-2"));

    await clearDrafts("usuario", "libro");

    expect(await listDrafts("usuario", "libro")).toHaveLength(0);
  });

  it("funciona aunque el navegador no tenga IndexedDB", async () => {
    // En el entorno de pruebas no hay IndexedDB: el almacén debe caer en la
    // memoria sin romperse.
    expect(indexedDbDisponible()).toBe(false);

    await saveDraft(borrador("seccion-1"));

    const recuperado = await loadDraft("usuario", "libro", "seccion-1");

    expect(recuperado?.sectionId).toBe("seccion-1");
  });
});

describe("confirmación de transacción IndexedDB", () => {
  it("no confirma persistencia si el commit se aborta después del put", async () => {
    const putRequest = { result: "usuario:libro:abortada" };
    const getRequest = { result: undefined, onsuccess: null as null | (() => void) };
    const tx = {
      objectStore: () => ({
        get: () => {
          queueMicrotask(() => getRequest.onsuccess?.());
          return getRequest;
        },
        put: () => putRequest,
      }),
      oncomplete: null as null | (() => void),
      onabort: null as null | (() => void),
      onerror: null as null | (() => void),
    };
    const openRequest = {
      result: { transaction: () => tx, close: () => {} },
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
      const pending = saveDraft(borrador("abortada"));
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      tx.onabort?.();
      expect(await pending).toBe(false);
    } finally {
      Reflect.deleteProperty(globalThis, "indexedDB");
    }
  });
});
