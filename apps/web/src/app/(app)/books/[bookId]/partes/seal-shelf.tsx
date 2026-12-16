"use client";
import { useState } from "react";

type Seal = { name: string; file: File; width: number };

// Only open local storage when requested. A transaction per change avoids
// overwriting the collection if another book is open in a second tab.
function seals(owner: string, change?: Seal | string) {
  return new Promise<Seal[]>((resolve, reject) => {
    const request = indexedDB.open("escribiendo.seals." + owner, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("logos", { keyPath: "name" });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("logos", change === undefined ? "readonly" : "readwrite");
      const store = tx.objectStore("logos");
      if (typeof change === "string") store.delete(change);
      else if (change) store.add(change);
      const list = store.getAll();
      tx.oncomplete = () => resolve(list.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

export function SealShelf({
  owner,
  source,
  width,
  apply,
}: {
  owner: string;
  source: (() => File) | undefined;
  width: number;
  apply: (file: File, width: number) => void;
}) {
  const [items, setItems] = useState<Seal[]>([]);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const current = items.find((item) => item.name === selected);
  async function sync(action: "open" | "add" | "remove") {
    setBusy(true);
    try {
      const label = name.trim();
      const file = action === "add" ? source?.() : undefined;
      const list = await seals(
        owner,
        action === "open"
          ? undefined
          : action === "remove"
            ? selected
            : file
              ? { name: label, file, width }
              : undefined,
      );
      setItems(list);
      setSelected(action === "add" ? label : "");
      if (action === "add") setName("");
      setNotice(
        action === "open"
          ? ""
          : action === "add"
            ? "Sello guardado en este navegador."
            : "Sello retirado de la biblioteca. El libro conserva su diseño.",
      );
    } catch (error) {
      setNotice(
        error instanceof DOMException && error.name === "ConstraintError"
          ? "Este nombre ya existe. Elige otro."
          : "No se pudo acceder al sello. Prueba con un archivo local y comprueba el espacio disponible.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) void sync("open");
      }}
    >
      <summary className="cursor-pointer text-sm font-medium">Mis sellos</summary>
      <fieldset disabled={busy} className="grid gap-2 py-2">
        <p className="part-hint">
          Logotipo y tamaño guardados solo en este navegador. Usa una versión oscura para papel
          blanco.
        </p>
        {items.length > 0 && (
          <>
            <label>
              Sellos guardados
              <select
                className="field-input"
                value={selected}
                onChange={(e) => {
                  setSelected(e.target.value);
                  setNotice("");
                }}
              >
                <option value="">Elige un sello</option>
                {items.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name} · {item.width} %
                  </option>
                ))}
              </select>
            </label>
            {current && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    apply(current.file, current.width);
                    setNotice("");
                  }}
                >
                  Aplicar sello
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    if (window.confirm("¿Retirar este sello solo de la biblioteca local?"))
                      void sync("remove");
                  }}
                >
                  Retirar de la lista
                </button>
              </div>
            )}
          </>
        )}
        <label>
          Nombre del sello
          <input
            className="field-input"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
        </label>
        <button
          type="button"
          disabled={!source || !name.trim()}
          className="btn btn-secondary btn-sm"
          onClick={() => void sync("add")}
        >
          Guardar logotipo actual
        </button>
        <span role="status" className="part-hint">
          {notice}
        </span>
      </fieldset>
    </details>
  );
}
