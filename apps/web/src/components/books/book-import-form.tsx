"use client";
import { useActionState, useRef, useState, useTransition } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { TextField } from "@/components/forms/text-field";
import { analyzeBookImportAction, importBookAction } from "@/lib/books/import-actions";
import { SESSION_REQUIRED_MESSAGE } from "@/lib/security/body-guard";
import { initialLibraryActionState } from "@/lib/books/action-state";
import {
  IMPORT_SECTION_TYPES,
  type ImportSectionChoice,
  type ImportPreview,
  type ImportSectionType,
} from "@/lib/books/import-types";
export function BookImportForm({ ocr = null }: { ocr?: "spa" | "eng" | null }) {
  const [state, formAction] = useActionState(importBookAction, initialLibraryActionState);
  const [busy, startTransition] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [choices, setChoices] = useState<ImportSectionChoice[]>([]);
  const [sampleIndex, setSampleIndex] = useState(0);
  const sample = preview?.pdfReview?.samples[sampleIndex];
  const [isPdf, setIsPdf] = useState(false);
  const manualToc = choices.some((c) => c.include && c.type === "TABLE_OF_CONTENTS");
  const [error, setError] = useState("");
  function analyze() {
    if (!form.current) return;
    const data = new FormData(form.current);
    startTransition(async () => {
      try {
        const result = await analyzeBookImportAction(data);
        if (result.preview) {
          setSampleIndex(0);
          setPreview(result.preview);
          setChoices(
            result.preview.sections.map((section) => ({
              index: section.index,
              title: section.title,
              type: section.type,
              showInToc: section.showInToc,
              include: !(
                result.preview?.format === "pdf" &&
                section.type === "TABLE_OF_CONTENTS" &&
                result.preview.sections.some((s) => s.type === "CHAPTER")
              ),
            })),
          );
          setError("");
        } else {
          setPreview(null);
          setChoices([]);
          setError(result.message ?? "No se pudo analizar el archivo.");
        }
      } catch (error) {
        setPreview(null);
        setError(
          error instanceof Error && error.message === SESSION_REQUIRED_MESSAGE
            ? SESSION_REQUIRED_MESSAGE
            : "No se pudo analizar el archivo. Vuelve a intentarlo.",
        );
      }
    });
  }
  function change(index: number, patch: Partial<ImportSectionChoice>) {
    setChoices((previous) =>
      previous.map((choice) => (choice.index === index ? { ...choice, ...patch } : choice)),
    );
  }
  return (
    <form ref={form} action={formAction} encType="multipart/form-data" className="space-y-6">
      <FormMessage state={state} />
      {error ? (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      ) : null}
      <div>
        <label className="field-label" htmlFor="import-file">
          Archivo del libro
        </label>
        <input
          id="import-file"
          name="file"
          type="file"
          accept=".epub,.docx,.pdf,application/epub+zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf"
          required
          disabled={busy}
          className="field-input"
          onChange={(e) => {
            setIsPdf(/\.pdf$/iu.test(e.target.files?.[0]?.name ?? ""));
            setPreview(null);
            setChoices([]);
            setError("");
          }}
          aria-describedby="import-file-hint"
        />
        <p className="field-hint" id="import-file-hint">
          EPUB, DOCX o PDF · máximo 15 MB. Primero se analiza; el libro se crea solo cuando
          confirmas. Se importa el texto y formato básico, no una copia idéntica del diseño.
        </p>
      </div>
      {ocr && isPdf && (
        <label className="block text-sm">
          <input
            type="checkbox"
            name="ocr"
            value="yes"
            disabled={busy}
            onChange={() => setPreview(null)}
          />{" "}
          Leer PDF escaneado en {ocr === "spa" ? "español" : "inglés"} · OCR local, hasta 12 páginas
        </label>
      )}
      <button type="button" className="btn btn-secondary" onClick={analyze} disabled={busy}>
        {busy ? "Analizando estructura…" : "Analizar archivo"}
      </button>
      {busy ? (
        <p role="status">
          Leyendo el archivo y detectando secciones. Todavía no se ha creado ningún libro.
        </p>
      ) : null}
      {preview ? (
        <div key={preview.fingerprint} className="space-y-5">
          <h2 className="font-serif text-xl">Revisar importación</h2>
          <p className="text-sm" role="status">
            {preview.sections.length} secciones detectadas ·{" "}
            {preview.sections.reduce((sum, section) => sum + section.words, 0).toLocaleString("es")}{" "}
            palabras aproximadas · {preview.format.toUpperCase()}
          </p>
          {preview.pdfReview && (
            <div className="rounded-xl bg-accent/5 p-4 text-sm">
              <p className="font-medium">{preview.pdfReview.geometry}</p>
              {preview.pdfReview.fonts.length > 0 && (
                <p className="mt-1 break-words text-ink-soft">
                  {preview.pdfReview.fonts.join(" · ")}
                  {preview.pdfReview.fonts.some((f) => /Garamond/iu.test(f))
                    ? " · Estilo sugerido: Novela (versión moderna)"
                    : ""}
                </p>
              )}
              {preview.pdfReview.dialogues?.length ? (
                <details key={preview.requestId}>
                  <summary className="cursor-pointer font-medium">
                    Diálogos unidos ({preview.pdfReview.dialogues.length})
                  </summary>
                  <div
                    className="max-h-72 overflow-auto"
                    tabIndex={0}
                    role="region"
                    aria-label="Revisar diálogos"
                  >
                    {preview.pdfReview.dialogues.map((d) => (
                      <label key={d.id} className="block border-b border-line py-3">
                        <span className="block font-serif">
                          {d.before} <strong>{d.after}</strong>
                        </span>
                        <input type="checkbox" name="separateDialogue" value={d.id} /> Mantener el
                        salto de párrafo · Pág. {d.page}
                      </label>
                    ))}
                  </div>
                </details>
              ) : null}
              {sample && (
                <details className="mt-3">
                  <summary className="cursor-pointer font-medium">
                    Comparar con el PDF original
                  </summary>
                  <div className="my-3 flex flex-wrap gap-2">
                    {preview.pdfReview.samples.map((s, i) => (
                      <button
                        type="button"
                        key={s.page}
                        aria-pressed={i === sampleIndex}
                        className={i === sampleIndex ? "btn btn-primary" : "btn btn-secondary"}
                        onClick={() => setSampleIndex(i)}
                      >
                        Página {s.page}
                      </button>
                    ))}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      className="w-full shadow-sm"
                      src={sample.src}
                      alt={"Original, página " + sample.page}
                    />
                    <div className="min-w-0 break-words">
                      <p className="eyebrow">Inicio importado</p>
                      <h3 className="my-3 font-serif text-xl">{choices[sample.section]?.title}</h3>
                      <p className="whitespace-pre-wrap font-serif text-base">
                        {preview.sections[sample.section]?.excerpt}
                      </p>
                      <a className="underline" href={"#section-title-" + sample.section}>
                        Revisar sección
                      </a>
                    </div>
                  </div>
                </details>
              )}
            </div>
          )}
          <ul className="space-y-2">
            {preview.warnings.map((warning, index) => (
              <li key={index} className="alert text-sm">
                {warning}
              </li>
            ))}
          </ul>
          {preview.coverUrl && (
            <label className="panel flex items-center gap-4 p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={preview.coverUrl}
                alt="Primera página del PDF"
                className="w-20 rounded shadow-sm"
              />
              <input name="includeCover" type="checkbox" value="yes" defaultChecked />
              Usar la primera página como portada
            </label>
          )}
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              name="title"
              label="Título del libro"
              defaultValue={preview.title}
              required
              error={state.fieldErrors?.title}
            />
            <TextField
              name="authorName"
              label="Autoría"
              defaultValue={preview.authorName}
              required
              error={state.fieldErrors?.authorName}
            />
          </div>
          <input type="hidden" name="fingerprint" value={preview.fingerprint} />
          <input type="hidden" name="importRequestId" value={preview.requestId} />
          <input type="hidden" name="sectionChoices" value={JSON.stringify(choices)} />
          <ol
            className="max-h-[36rem] space-y-4 overflow-y-auto p-1"
            aria-label="Secciones detectadas"
          >
            {preview.sections.map((section) => {
              const choice = choices[section.index];
              if (!choice) return null;
              return (
                <li key={section.index} className="panel space-y-3 p-4">
                  {section.detection ? (
                    <p className="text-xs text-ink-soft">
                      Detección {section.detection.confidence} ({section.detection.score}/100)
                      {section.detection.signals.length
                        ? ` · ${section.detection.signals.join(" · ")}`
                        : " · Sin señales estructurales; revisa este límite"}
                    </p>
                  ) : null}
                  <label className="flex gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={choice.include}
                      onChange={(event) => change(section.index, { include: event.target.checked })}
                    />
                    Importar sección {section.index + 1} · {section.words} palabras
                  </label>
                  {choice.include &&
                    choice.type === section.type &&
                    choice.showInToc !== undefined &&
                    !manualToc && (
                      <label className="flex gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={choice.showInToc}
                          onChange={(event) =>
                            change(section.index, { showInToc: event.target.checked })
                          }
                        />
                        Mostrar en el índice automático
                      </label>
                    )}
                  <label className="block text-sm" htmlFor={`section-title-${section.index}`}>
                    Título de sección {section.index + 1}
                    <input
                      id={`section-title-${section.index}`}
                      className="field-input"
                      value={choice.title}
                      maxLength={300}
                      required={choice.include}
                      disabled={!choice.include}
                      onChange={(event) => change(section.index, { title: event.target.value })}
                    />
                  </label>
                  <div>
                    <label className="block text-sm" htmlFor={`section-type-${section.index}`}>
                      Tipo de sección {section.index + 1}
                    </label>
                    <select
                      id={`section-type-${section.index}`}
                      className="field-input"
                      value={choice.type}
                      disabled={!choice.include}
                      onChange={(event) =>
                        change(section.index, { type: event.target.value as ImportSectionType })
                      }
                    >
                      {Object.entries(IMPORT_SECTION_TYPES).map(([type, label]) => (
                        <option key={type} value={type}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <details className="text-sm">
                    <summary className="cursor-pointer underline">Ver inicio del contenido</summary>
                    <p className="mt-2 whitespace-pre-wrap text-ink-soft">
                      {section.excerpt || "Esta sección contiene solo un título."}
                    </p>
                  </details>
                </li>
              );
            })}
          </ol>
          <p className="text-xs text-ink-muted">
            Desmarca únicamente las secciones que quieras omitir. Un índice o página legal
            originales se conservan en modo manual; podrás cambiarlos por plantillas después. Los
            PDF escaneados necesitan OCR.
          </p>
          <SubmitButton
            label="Confirmar e importar libro"
            pendingLabel="Guardando libro…"
            disabled={busy || !choices.some((choice) => choice.include)}
          />
        </div>
      ) : null}
    </form>
  );
}
