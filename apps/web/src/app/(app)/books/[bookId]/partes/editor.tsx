"use client";
import { PartPreview, type Paper } from "./part-preview";
import { EditionFields } from "@/components/layout/edition-fields";
import { writePreference, readPreference } from "@/lib/layout/preferences";
import { usePartGuard } from "./use-part-guard";
import { useState } from "react";
import {
  type WritablePart,
  partLabels,
  creditFields,
  creditLines,
  readCredits,
} from "@/lib/editorial/simple-parts";
import { savePart } from "@/lib/editorial/part-action";

export function PartEditor({
  paper,
  profile,
  ownerKey,
  included,
  bookId,
  part,
  id,
  version,
  lines,
  title,
  author,
  editable,
  usesTemplate,
}: {
  bookId: string;
  paper: Paper | null;
  profile: string | null;
  part: WritablePart;
  included: boolean;
  ownerKey: string;
  id: string | null;
  version: number;
  lines: string[];
  title: string;
  author: string;
  editable: boolean;
  usesTemplate: boolean;
}) {
  const imprintDefaults = (() => {
    try {
      const a = JSON.parse(profile ?? "null");
      return Array.isArray(a) && a.length === 5 && a.every((x) => typeof x === "string")
        ? (a as string[])
        : null;
    } catch {
      return null;
    }
  })();
  const credits =
    part === "legal"
      ? lines.some((l) => l.trim())
        ? readCredits(lines)
        : {
            notice:
              imprintDefaults?.[4] ??
              "© Reservados todos los derechos.\n\nEsta obra está protegida por la legislación peruana sobre derechos de autor. Queda prohibida la reproducción, distribución, comunicación pública o transformación, total o parcial, de esta obra, por cualquier medio o procedimiento, sin la autorización previa y por escrito del titular de los derechos.\n\nEl incumplimiento de estas disposiciones podrá ser sancionado conforme a la ley.",
            values: [
              title,
              author,
              imprintDefaults?.[0] ?? "",
              imprintDefaults?.[1] ?? "",
              "",
              "",
              imprintDefaults?.[2] ?? "",
              imprintDefaults?.[3] ?? "",
            ],
          }
      : null;
  const [dirty, setDirty] = useState(false);
  const [draft, setDraft] = useState(credits?.notice ?? lines.join("\n"));
  const [values, setValues] = useState(credits?.values ?? []);
  const [include, setInclude] = useState(included);
  const profileKey = "imprint:v1:" + ownerKey;
  async function imprint(action: "save" | "apply" | "clear") {
    setPending(true);
    try {
      if (action !== "apply") {
        await writePreference({
          kind: "imprint",
          value: action === "clear" ? null : [values[2], values[3], values[6], values[7], draft],
        });
        try {
          localStorage.removeItem(profileKey);
        } catch {
          /* Perfil sincronizado. */
        }
        setMessage(action === "clear" ? "Perfil eliminado." : "Perfil guardado en tu cuenta.");
        return;
      }
      const data = JSON.parse(
        (await readPreference("imprint")) ?? localStorage.getItem(profileKey) ?? "null",
      );
      if (!Array.isArray(data) || data.length !== 5 || !data.every((v) => typeof v === "string")) {
        setMessage("Aún no hay un perfil guardado.");
        return;
      }
      const next = values.slice();
      [next[2], next[3], next[6], next[7]] = data as [string, string, string, string, string];
      setDraft(data[4]!);
      setValues(next);
      setDirty(true);
      setMessage("Perfil aplicado. Cambios sin guardar.");
    } catch {
      setMessage("No se pudo sincronizar el perfil. Inténtalo de nuevo.");
    } finally {
      setPending(false);
    }
  }
  const [saved, setSaved] = useState({ id, version });
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const { clear, warning } = usePartGuard({
    ownerKey,
    bookId,
    part,
    ...saved,
    editable,
    dirty,
    pending,
    data: { values, include, draft },
    restore(copy) {
      setValues(copy.values);
      setInclude(copy.include);
      setDraft(copy.draft ?? "");
      setDirty(true);
      setMessage("Borrador recuperado. Cambios sin guardar.");
    },
  });
  const content = credits ? creditLines(draft, values) : draft.split(/\r?\n/u);
  const field =
    "block mt-2 w-full rounded-lg border border-current/20 bg-transparent px-3 py-2 font-normal focus:ring-2 focus:ring-teal-600";
  return (
    <form
      className={paper ? "title-editor matter-editor" : "part-sheet"}
      onChange={() => {
        setDirty(true);
        setMessage("Cambios sin guardar");
      }}
      onSubmit={async (event) => {
        event.preventDefault();
        setPending(true);
        try {
          const result = await savePart({ bookId, part, ...saved, include, lines: content });
          if ("error" in result) setMessage(result.error);
          else {
            clear();
            setDirty(false);
            setSaved(result);
            setMessage("Guardado");
          }
        } catch {
          setMessage("No se pudo confirmar el guardado. Revisa tu conexión.");
        } finally {
          setPending(false);
        }
      }}
    >
      <div className="matter-fields space-y-5">
        {warning && <p role="alert">{warning}</p>}
        {usesTemplate && (
          <p className="part-hint">
            Al guardar, esta página sustituirá a la plantilla legal en la exportación.
          </p>
        )}
        <fieldset disabled={!editable || pending} className="space-y-5">
          {credits && (
            <details>
              <summary className="cursor-pointer text-sm font-medium">Perfil editorial</summary>
              <p className="my-3 text-sm">
                Guarda editorial, dirección, correo, lugar de impresión y aviso en tu cuenta para
                este espacio. El depósito legal y la edición son propios de cada libro.
              </p>
              <div className="flex flex-wrap gap-4 text-sm underline">
                <button type="button" onClick={() => imprint("save")}>
                  Guardar perfil
                </button>
                <button type="button" onClick={() => imprint("apply")}>
                  Aplicar perfil
                </button>
                <button type="button" onClick={() => imprint("clear")}>
                  Eliminar perfil
                </button>
              </div>
            </details>
          )}
          {credits && (
            <div className="part-credit-fields">
              {creditFields.map((label, i) =>
                i === 4 ? (
                  <EditionFields
                    key={label}
                    value={values[i] ?? ""}
                    onChange={(value) => setValues(values.map((v, j) => (i === j ? value : v)))}
                  />
                ) : (
                  <label className="text-sm font-medium" key={label}>
                    {label}
                    <input
                      className={field}
                      value={values[i]}
                      required={i < 2}
                      onChange={(e) =>
                        setValues(values.map((v, j) => (i === j ? e.target.value : v)))
                      }
                    />
                  </label>
                ),
              )}
            </div>
          )}
          <label className="block text-sm font-medium">
            {part === "dedication"
              ? "Tu dedicatoria"
              : credits
                ? "Aviso de derechos"
                : part === "legal"
                  ? "Texto original de la página legal"
                  : partLabels[part]}
            <textarea
              required
              rows={part === "dedication" ? 8 : 6}
              className={
                field +
                (part === "dedication"
                  ? " font-serif text-center italic text-xl leading-loose"
                  : " leading-relaxed")
              }
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={include}
              onChange={(e) => setInclude(e.target.checked)}
            />
            Incluir en la exportación
          </label>
          {editable && (
            <button className="btn btn-primary" type="submit">
              {pending
                ? "Guardando…"
                : part === "legal"
                  ? include
                    ? "Guardar y usar esta página"
                    : "Guardar sin exportar"
                  : part === "dedication"
                    ? "Guardar dedicatoria"
                    : "Guardar cambios"}
            </button>
          )}
        </fieldset>
        <p role="status" className="text-sm">
          {message}
        </p>
      </div>
      {paper && (
        <PartPreview paper={paper} lines={content} legal={part === "legal"} include={include} />
      )}
    </form>
  );
}
