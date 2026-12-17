"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { savePrintCoverPicture, updatePrintCover } from "@/lib/covers/print-cover-actions";
import type { CoverPictureRef, PrintCoverView } from "@/lib/covers/print-cover-data";
import type { PrintCoverSettings } from "@/lib/covers/print-cover-settings";
import { PAPER_STOCKS } from "@/lib/covers/print-layout";
import { coverFieldId as fieldId, PrintCoverChecklist } from "./print-cover-checklist";
import { PrintCoverDrawing } from "./print-cover-drawing";

type Role = "logo" | "photo";
type TextKey =
  | "spineTitle"
  | "spineAuthor"
  | "headline"
  | "backText"
  | "quote"
  | "quoteSource"
  | "bio"
  | "flapText"
  | "publisher"
  | "collection"
  | "website"
  | "price";

function Group({
  title,
  open = false,
  children,
}: {
  title: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="panel p-5" open={open}>
      <summary className="cursor-pointer font-serif text-xl text-ink">{title}</summary>
      <div className="mt-5 space-y-5">{children}</div>
    </details>
  );
}

/** Etiqueta, control y ayuda, unidos para el lector de pantalla. */
function Field({
  name,
  label,
  hint,
  children,
}: {
  name: string;
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label className="field-label block" htmlFor={fieldId(name)}>
        {label}
      </label>
      {children}
      {hint ? (
        <p id={`${fieldId(name)}-ayuda`} className="field-hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Todos los datos de la cubierta, su aspecto real y la descarga. */
export function PrintCoverStudio({
  bookId,
  coverUrl,
  garamond,
  initialSettings,
  initialIsbn,
  initialPictures,
  initialView,
  canSave,
}: {
  bookId: string;
  coverUrl: string | null;
  garamond: boolean;
  initialSettings: PrintCoverSettings;
  initialIsbn: string;
  initialPictures: Record<Role, CoverPictureRef | null>;
  initialView: PrintCoverView;
  canSave: boolean;
}) {
  const [settings, setSettings] = useState(initialSettings);
  const [isbn, setIsbn] = useState(initialIsbn);
  const [pictures, setPictures] = useState(initialPictures);
  const [view, setView] = useState(initialView);
  const [revision, setRevision] = useState(0);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [uploading, setUploading] = useState<Role | null>(null);
  const latest = useRef({ revision: 0, settings: initialSettings, isbn: initialIsbn });
  const stored = useRef(0);
  // Los guardados van en fila: el último en salir es siempre el último escrito.
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));
  const [retry, setRetry] = useState(0);

  const save = useCallback((): Promise<boolean> => {
    queue.current = queue.current.then(async () => {
      const sent = latest.current;
      if (sent.revision === stored.current) return true;
      setStatus("saving");
      const result = await updatePrintCover({
        bookId,
        settings: sent.settings,
        isbn: sent.isbn,
      }).catch(() => null);
      if (!result?.ok) {
        setStatus("idle");
        setError(result?.error ?? "No hay conexión. Se guardará cuando vuelva.");
        if (!result || result.retry) setRetry((current) => current + 1);
        return false;
      }
      stored.current = sent.revision;
      setError("");
      setView(result.view);
      setStatus(result.saved ? "saved" : "idle");
      return true;
    });
    return queue.current;
  }, [bookId]);

  useEffect(() => {
    if (revision === 0) return;
    latest.current = { revision, settings, isbn };
    const timer = setTimeout(() => void save(), 700);
    return () => clearTimeout(timer);
  }, [revision, settings, isbn, save]);

  useEffect(() => {
    if (retry === 0) return;
    const timer = setTimeout(() => void save(), 5_000);
    return () => clearTimeout(timer);
  }, [retry, save]);

  useEffect(() => {
    if (!canSave) return;
    const pending = () => latest.current.revision !== stored.current;
    const warn = (event: BeforeUnloadEvent) => {
      if (pending()) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      // Al pasar a otra pantalla, lo último escrito también se guarda.
      if (pending()) void save();
    };
  }, [canSave, save]);

  const touch = () => {
    setRevision((current) => current + 1);
    setNotice(null);
  };

  function change<Key extends keyof PrintCoverSettings>(
    key: Key,
    value: PrintCoverSettings[Key],
  ): void {
    setSettings((current) => ({ ...current, [key]: value }));
    touch();
  }

  async function upload(role: Role, file: File | null): Promise<void> {
    const form = new FormData();
    form.set("bookId", bookId);
    form.set("role", role);
    if (file) form.set("file", file);
    setUploading(role);
    const result = await savePrintCoverPicture(form).catch(() => null);
    setUploading(null);
    if (!result?.ok) {
      setError(result?.error ?? "No hay conexión. Inténtalo de nuevo.");
      return;
    }
    setError("");
    setPictures((current) => ({ ...current, [role]: result.picture }));
    touch();
  }

  async function download(): Promise<void> {
    setGenerating(true);
    setNotice(null);

    try {
      if (!(await save())) return;
      const response = await fetch(`/api/books/${bookId}/cover-print`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(latest.current.settings),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setNotice({ ok: false, text: body?.error ?? "No se ha podido generar la cubierta." });
        return;
      }

      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download =
        /filename="([^"]+)"/u.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ??
        "cubierta.pdf";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setNotice({ ok: true, text: "Cubierta generada." });
    } catch {
      setNotice({ ok: false, text: "No hay conexión. Inténtalo de nuevo." });
    } finally {
      setGenerating(false);
    }
  }

  const control = (name: string, hint?: string) => ({
    id: fieldId(name),
    className: "field-input mt-2",
    ...(hint ? { "aria-describedby": `${fieldId(name)}-ayuda` } : {}),
  });

  const textField = (
    key: TextKey,
    label: string,
    max: number,
    options: { hint?: string; rows?: number; placeholder?: string } = {},
  ) => {
    const props = {
      ...control(key, options.hint),
      maxLength: max,
      placeholder: options.placeholder,
      value: settings[key],
      onChange: (event: { target: { value: string } }) => change(key, event.target.value),
    };
    return (
      <Field name={key} label={label} {...(options.hint ? { hint: options.hint } : {})}>
        {options.rows ? <textarea rows={options.rows} {...props} /> : <input {...props} />}
      </Field>
    );
  };

  const numberField = (key: "pages" | "spineMm", label: string, hint: string) => (
    <Field name={key} label={label} hint={hint}>
      <input
        {...control(key, hint)}
        type="number"
        step={key === "pages" ? 1 : "any"}
        min={key === "pages" ? 24 : 1}
        placeholder="Automático"
        defaultValue={settings[key] ?? ""}
        onChange={(event) => {
          const value = event.target.valueAsNumber;
          change(key, Number.isFinite(value) ? value : null);
        }}
      />
    </Field>
  );

  const pictureField = (role: Role, label: string, hint: string) => (
    <Field name={role} label={label} hint={uploading === role ? "Guardando…" : hint}>
      {pictures[role] ? (
        // eslint-disable-next-line @next/next/no-img-element -- imagen incrustada como datos
        <img
          src={pictures[role].url}
          alt=""
          className="mt-2 max-h-24 w-auto border border-line object-contain"
        />
      ) : null}
      <input
        {...control(role, hint)}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={!canSave || uploading !== null}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(role, file);
          event.target.value = "";
        }}
      />
      {pictures[role] ? (
        <button
          type="button"
          className="btn btn-secondary btn-sm mt-2"
          disabled={!canSave || uploading !== null}
          onClick={() => void upload(role, null)}
        >
          Quitar {role === "logo" ? "logotipo" : "foto"}
        </button>
      ) : null}
    </Field>
  );

  const selectField = (
    key: "ink" | "family" | "barcode" | "paper" | "flapMm" | "bleedMm",
    label: string,
    options: ReadonlyArray<readonly [string | number, string]>,
  ) => (
    <Field name={key} label={label}>
      <select
        {...control(key)}
        value={settings[key]}
        onChange={(event) => {
          // La opción elegida conserva su tipo: texto o número.
          const value = options.find(([option]) => String(option) === event.target.value)?.[0];
          if (value !== undefined) change(key, value as PrintCoverSettings[typeof key]);
        }}
      >
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );

  const check = (key: "showSpineText" | "marks", label: string) => (
    <label className="flex items-start gap-2 text-sm text-ink">
      <input
        id={fieldId(key)}
        type="checkbox"
        className="mt-1"
        checked={settings[key]}
        onChange={(event) => change(key, event.target.checked)}
      />
      <span>{label}</span>
    </label>
  );

  const number = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 1 });
  const { drawing } = view;
  const isbnHint = "Es el mismo de la página legal. Cuando es válido se guarda en los dos sitios.";

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-5 xl:sticky xl:top-24">
        <figure className="panel p-4">
          <PrintCoverDrawing
            drawing={drawing}
            garamond={garamond}
            pictures={{
              front: coverUrl,
              logo: pictures.logo?.url ?? null,
              photo: pictures.photo?.url ?? null,
            }}
          />
          <figcaption className="mt-3 text-sm text-ink-soft">
            Hoja de {number.format(drawing.widthMm + drawing.bleedMm * 2)} ×{" "}
            {number.format(drawing.heightMm + drawing.bleedMm * 2)} mm con sangrado; lomo de{" "}
            {number.format(drawing.spineMm)} mm. La línea discontinua es el corte y los dobleces.
          </figcaption>
        </figure>

        {error ? (
          <p className="alert alert-error" role="alert">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p
            className={`alert ${notice.ok ? "alert-success" : "alert-error"}`}
            role={notice.ok ? "status" : "alert"}
          >
            {notice.text}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button
            type="button"
            className="btn btn-primary"
            disabled={generating || view.blocked !== null}
            onClick={() => void download()}
          >
            {generating ? "Generando…" : "Descargar cubierta en PDF"}
          </button>
          <p className="text-sm text-ink-muted" role="status">
            {status === "saving"
              ? canSave
                ? "Guardando…"
                : "Actualizando…"
              : (view.blocked ??
                (status === "saved"
                  ? "Cambios guardados."
                  : canSave
                    ? "Se guarda solo."
                    : "Puedes descargarla; tus cambios no se guardan."))}
          </p>
        </div>
      </div>

      <div className="min-w-0 space-y-5">
        <PrintCoverChecklist bookId={bookId} items={view.items} />

        <Group title="Contraportada" open>
          {textField("headline", "Frase de entrada", 200, {
            hint: "Una línea que atrape. Sale en grande, sobre la sinopsis.",
          })}
          {textField("backText", "Sinopsis", 4000, {
            rows: 8,
            hint: "Cambia solo la cubierta, no la ficha del libro.",
          })}
          {textField("quote", "Cita o reseña", 600, { rows: 3 })}
          {textField("quoteSource", "Quién lo dice", 200)}
        </Group>

        <Group title="Autor y solapas">
          {textField("bio", "Biografía del autor", 2000, {
            rows: 5,
            hint: "Con solapas va en la de la portada; sin ellas, bajo la sinopsis.",
          })}
          {pictureField("photo", "Foto del autor", "PNG, JPG o WebP de hasta 4 MB.")}
          {selectField("flapMm", "Solapas", [
            [0, "Sin solapas"],
            ...[60, 70, 80, 90, 100, 110, 120].map((mm) => [mm, `De ${mm} mm`] as const),
          ])}
          {settings.flapMm > 0
            ? textField("flapText", "Solapa de la contraportada", 2500, {
                rows: 4,
                placeholder: "Otros títulos, la colección…",
              })
            : null}
        </Group>

        <Group title="ISBN y datos editoriales">
          <Field name="isbn" label="ISBN" hint={isbnHint}>
            <input
              {...control("isbn", isbnHint)}
              maxLength={40}
              placeholder="978-…"
              value={isbn}
              disabled={!canSave}
              onChange={(event) => {
                setIsbn(event.target.value);
                touch();
              }}
            />
          </Field>
          {selectField("barcode", "Código de barras", [
            ["isbn", "Dibujarlo con el ISBN"],
            ["reserve", "Dejar un recuadro blanco"],
            ["none", "Sin código"],
          ])}
          {textField("publisher", "Editorial o sello", 200)}
          {pictureField("logo", "Logotipo", "Mejor sobre fondo blanco. Hasta 4 MB.")}
          {textField("collection", "Colección o género", 120)}
          {textField("website", "Web o redes", 200)}
          {textField("price", "Precio", 40, { placeholder: "S/ 45.00" })}
        </Group>

        <Group title="Lomo y colores">
          {check("showSpineText", "Poner título y autor en el lomo")}
          {textField("spineTitle", "Título en el lomo", 300)}
          {textField("spineAuthor", "Autor en el lomo", 200)}
          <div className="grid gap-5 sm:grid-cols-3">
            <Field name="background" label="Color de fondo">
              <input
                id={fieldId("background")}
                className="field-input mt-2 h-11"
                type="color"
                value={settings.background}
                onChange={(event) => change("background", event.target.value)}
              />
            </Field>
            {selectField("ink", "Color del texto", [
              ["auto", "Automático"],
              ["dark", "Negro"],
              ["light", "Blanco"],
            ])}
            {selectField("family", "Letra", [
              ["serif", "Con remates"],
              ["sans-serif", "Sin remates"],
            ])}
          </div>
        </Group>

        <Group title="Papel e imprenta">
          {selectField(
            "paper",
            "Papel del interior",
            PAPER_STOCKS.map((stock) => [stock.id, stock.label] as const),
          )}
          <div className="grid gap-5 sm:grid-cols-2">
            {numberField(
              "pages",
              "Páginas del interior",
              view.bookPages === null
                ? "No se pudieron contar las del libro."
                : `Vacío usa las ${view.bookPages} que tiene ahora el libro.`,
            )}
            {numberField(
              "spineMm",
              "Lomo según la imprenta (mm)",
              `Vacío usa el calculado: ${number.format(view.calculatedSpineMm)} mm.`,
            )}
          </div>
          {selectField("bleedMm", "Sangrado", [
            [3.175, "3,2 mm · Amazon KDP e IngramSpark"],
            [3, "3 mm"],
            [5, "5 mm"],
          ])}
          {check("marks", "Añadir marcas de corte y doblez")}
        </Group>
      </div>
    </div>
  );
}
