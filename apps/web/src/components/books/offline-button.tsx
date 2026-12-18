"use client";
import { useState } from "react";
import type { Editor } from "@tiptap/core";
import { derive, persist } from "@/lib/editor/offline-copy";
export function OfflineButton({
  editor,
  userId,
  bookId,
  sectionId,
  offline,
}: {
  editor: Editor;
  userId: string;
  bookId: string;
  sectionId: string;
  offline: { title: string; version: number } | null;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  return (
    <details>
      <summary>Sin conexión</summary>
      <p>
        Prepara una copia de esta sección para este navegador. Guarda la clave local. No se puede
        recuperar.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!offline || busy || !editor.isEditable) return;
          const form = e.currentTarget,
            pass = String(new FormData(form).get("pass") ?? "");
          if (pass.length < 10) return;
          const copy = { userId, bookId, sectionId, ...offline, doc: editor.getJSON() };
          setBusy(true);
          setMessage("Preparando…");
          try {
            const registration = await navigator.serviceWorker.register("/escritura-sw.js");
            const worker = registration.installing ?? registration.waiting ?? registration.active;
            if (!worker) throw Error();
            await new Promise<void>((resolve, reject) => {
              function check() {
                if (worker?.state === "activated") resolve();
                else if (worker?.state === "redundant") reject(Error());
              }
              worker.addEventListener("statechange", check);
              check();
            });
            if (!(await (await caches.open("escribiendo-shell-v1")).match("/sin-conexion")))
              throw Error();
            const salt = crypto.getRandomValues(new Uint8Array(16));
            await persist(crypto.randomUUID(), 0, copy, await derive(pass, salt), salt);
            form.reset();
            setMessage("Copia lista. Guarda el enlace a tus copias en favoritos.");
          } catch {
            setMessage(
              "No se pudo preparar. Revisa la conexión y el almacenamiento del navegador.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Clave local
          <input
            className="field-input"
            name="pass"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
            placeholder="Mínimo 10 caracteres"
          />
        </label>
        <button disabled={busy || !offline} type="submit">
          Preparar sección
        </button>
      </form>
      <p role="status">{message || (!offline ? "Espera a que se guarden los cambios." : "")}</p>
      <a href="/sin-conexion">Abrir mis copias</a>
    </details>
  );
}
