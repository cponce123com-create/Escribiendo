"use client";
import { useState } from "react";
import { creditFields, creditLines, readCredits } from "@/lib/editorial/simple-parts";
import { savePart } from "@/lib/editorial/part-action";

export function PartEditor({
  bookId,
  part,
  id,
  version,
  lines,
  title,
  author,
  editable,
}: {
  bookId: string;
  part: "legal" | "dedication";
  id: string | null;
  version: number;
  lines: string[];
  title: string;
  author: string;
  editable: boolean;
}) {
  const credits =
    part === "legal"
      ? lines.length
        ? readCredits(lines)
        : {
            notice: "© Reservados todos los derechos.",
            values: [title, author, "", "", "", "", "", ""],
          }
      : null;
  const [draft, setDraft] = useState(credits?.notice ?? lines.join("\n"));
  const [values, setValues] = useState(credits?.values ?? []);
  const [saved, setSaved] = useState({ id, version });
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const content = credits ? creditLines(draft, values) : draft.split(/\r?\n/u);
  const field =
    "block mt-2 w-full rounded-lg border border-current/20 bg-transparent px-3 py-2 font-normal focus:ring-2 focus:ring-teal-600";
  return (
    <form
      className="space-y-6"
      onChange={() => setMessage("Cambios sin guardar")}
      onSubmit={async (event) => {
        event.preventDefault();
        setPending(true);
        try {
          const result = await savePart({ bookId, part, ...saved, lines: content });
          if ("error" in result) setMessage(result.error);
          else {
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
      <fieldset disabled={!editable || pending} className="space-y-5">
        {credits && (
          <div className="grid gap-4 sm:grid-cols-2">
            {creditFields.map((label, i) => (
              <label className="text-sm font-medium" key={label}>
                {label}
                <input
                  className={field}
                  value={values[i]}
                  required={i < 2}
                  onChange={(e) => setValues(values.map((v, j) => (i === j ? e.target.value : v)))}
                />
              </label>
            ))}
          </div>
        )}
        <label className="block text-sm font-medium">
          {part === "dedication"
            ? "Tu dedicatoria"
            : credits
              ? "Aviso de derechos"
              : "Texto original de la página legal"}
          <textarea
            required
            rows={part === "dedication" ? 12 : 7}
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
        {credits && (
          <details>
            <summary className="cursor-pointer text-sm">Revisar créditos</summary>
            <div className="my-4 whitespace-pre-wrap break-words bg-white text-black shadow-sm p-8 font-serif">
              {content.join("\n\n")}
            </div>
          </details>
        )}
        {editable && (
          <button className="btn btn-primary" type="submit">
            {pending
              ? "Guardando…"
              : part === "legal"
                ? "Guardar y usar esta página"
                : "Guardar dedicatoria"}
          </button>
        )}
      </fieldset>
      <p role="status" className="text-sm">
        {message}
      </p>
    </form>
  );
}
