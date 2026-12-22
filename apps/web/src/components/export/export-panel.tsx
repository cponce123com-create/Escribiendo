"use client";

import Link from "next/link";
import { useState, useActionState } from "react";
import { ImageProblemsNotice } from "@/components/books/image-problems-notice";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormMessage } from "@/components/forms/form-message";
import { requestExportAction, type ExportActionState } from "@/lib/export/actions";
import { initialActionState } from "@/lib/action-state";
import { formatDateTime } from "@/lib/ui/format";
import type { ExportFormat } from "@escribiendo/database";

interface ExportPanelProps {
  bookId: string;
  /** Si el libro tiene maquetación, el PDF se puede componer. */
  hasLayout: boolean;
}

const FORMATOS: Array<{
  id: ExportFormat;
  label: string;
  description: string;
  guarantee: string;
}> = [
  {
    id: "PDF_DIGITAL",
    label: "PDF digital",
    description: "Para leer y distribuir. Sin marcas de corte.",
    guarantee:
      "Equivalencia exacta con la vista previa: misma paginación, cortes de línea, folios, encabezados e iniciales.",
  },
  {
    id: "PDF_PRINT",
    label: "PDF de imprenta",
    description: "El interior del libro, a tamaño final y sin la portada.",
    guarantee:
      "Misma tipografía y cortes de línea que el PDF digital. La portada no se incluye porque se imprime aparte: el interior empieza en página derecha y los números pueden variar respecto al PDF digital.",
  },
  {
    id: "EPUB3",
    label: "EPUB 3",
    description: "Para lectores y tiendas. Texto adaptable.",
    guarantee:
      "Equivalencia de contenido, jerarquía y estilos. El texto refluye: la paginación y los folios dependen del lector.",
  },
  {
    id: "DOCX",
    label: "DOCX",
    description: "Para revisión y maquetación en Word.",
    guarantee:
      "Equivalencia de contenido, jerarquía y estilos. La paginación depende de Word y de las fuentes instaladas.",
  },
  {
    id: "MARKDOWN",
    label: "Markdown",
    description: "Para editar en cualquier herramienta de texto y versionar en Git.",
    guarantee:
      "Títulos, párrafos, citas, separadores, imágenes por referencia y notas al pie. Sin paginación.",
  },
  {
    id: "HTML",
    label: "HTML",
    description: "Para publicar en web o revisar en el navegador.",
    guarantee:
      "Documento HTML5 autónomo, con estilos incrustados, jerarquía semántica y notas enlazadas.",
  },
  {
    id: "TXT",
    label: "Texto plano",
    description: "Para corrección, lectores antiguos o procesado externo.",
    guarantee:
      "Solo el texto: títulos subrayados, párrafos separados, citas sangradas y notas numeradas.",
  },
];

/**
 * Panel de exportación.
 *
 * Cada formato genera su archivo en el momento. La descarga va firmada y
 * caduca a los pocos minutos: si caduca, se vuelve a pedir.
 */
export function ExportPanel({ bookId, hasLayout }: ExportPanelProps) {
  const [downloading, setDownloading] = useState(false);
  const [failed, setFailed] = useState<{ url: string; message: string } | null>(null);
  async function download(url: string, filename: string) {
    if (downloading) return;
    setFailed(null);
    setDownloading(true);
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok || response.redirected) {
        setFailed({
          url,
          message:
            response.status === 409
              ? "Esta edición ya no se puede reproducir. Genera una copia nueva."
              : response.status === 403
                ? "El enlace venció o no está disponible. Genera una copia nueva."
                : "No se pudo descargar. Revisa la conexión y vuelve a intentarlo.",
        });
        return;
      }
      const href = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = href;
      a.download = filename;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(href), 60000);
    } catch {
      setFailed({
        url,
        message: "Descarga interrumpida. Comprueba tu conexión y vuelve a intentarlo.",
      });
    } finally {
      setDownloading(false);
    }
  }
  const [marks, setMarks] = useState(false);
  const [format, setFormat] = useState<ExportFormat>(hasLayout ? "PDF_DIGITAL" : "EPUB3");
  const [state, formAction, pending] = useActionState<ExportActionState, FormData>(
    requestExportAction,
    initialActionState,
  );

  return (
    <div className="space-y-6">
      {pending ? (
        <p role="status">Generando el archivo…</p>
      ) : !state.format || state.format === format ? (
        <FormMessage state={state} />
      ) : null}

      <label className="field-label block">
        Formato de salida
        <select
          disabled={pending}
          className="field-input mt-2 min-h-11 w-full"
          value={format}
          onChange={(e) => setFormat(e.target.value as ExportFormat)}
        >
          {FORMATOS.map((f) => (
            <option value={f.id} key={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </label>
      {format === "PDF_PRINT" ? (
        <fieldset disabled={pending} className="space-y-2 text-sm">
          <legend className="field-label">Dónde vas a imprimir</legend>
          <label className="flex items-start gap-2">
            <input
              type="radio"
              name="print-target"
              className="mt-1"
              checked={!marks}
              onChange={() => setMarks(false)}
            />
            <span>Impresión bajo demanda (KDP, IngramSpark): hoja a tamaño final.</span>
          </label>
          <label className="flex items-start gap-2">
            <input
              type="radio"
              name="print-target"
              className="mt-1"
              checked={marks}
              onChange={() => setMarks(true)}
            />
            <span>Imprenta tradicional: con 3 mm de sangrado y marcas de corte.</span>
          </label>
        </fieldset>
      ) : null}
      <p className="text-sm text-ink-soft">
        Puedes{" "}
        <Link href={`/books/${bookId}/layout`} className="underline">
          ajustar la maqueta
        </Link>{" "}
        o{" "}
        <Link href={`/books/${bookId}/edicion`} className="underline">
          revisar las páginas preliminares
        </Link>{" "}
        antes de generar el archivo.
      </p>
      {!pending && state.status === "success" && state.format === format && state.downloadUrl ? (
        <section className="panel p-5" aria-label="descarga">
          <h3 className="font-serif text-lg text-ink">Archivo listo</h3>
          {state.requestedAt ? (
            <p className="mt-1 text-sm text-ink-soft">
              Contiene lo guardado hasta el {formatDateTime(new Date(state.requestedAt))}. Si sigues
              escribiendo, vuelve a generarlo.
            </p>
          ) : null}

          {state.metadata ? (
            <dl className="mt-3 grid gap-1 text-sm text-ink-soft sm:grid-cols-2">
              {state.metadata.fileName ? (
                <div className="flex gap-2">
                  <dt className="text-ink-muted">Archivo:</dt>
                  <dd className="truncate">{state.metadata.fileName}</dd>
                </div>
              ) : null}
              <div className="flex gap-2">
                <dt className="text-ink-muted">Tamaño:</dt>
                <dd>{formatBytes(state.metadata.bytes)}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="text-ink-muted">Palabras:</dt>
                <dd>{new Intl.NumberFormat("es-ES").format(state.metadata.wordCount)}</dd>
              </div>
              {state.metadata.pageCount !== null && state.metadata.pageCount !== undefined ? (
                <div className="flex gap-2">
                  <dt className="text-ink-muted">Páginas:</dt>
                  <dd>{state.metadata.pageCount}</dd>
                </div>
              ) : null}
              {state.metadata.imagenesIncrustadas > 0 ? (
                <div className="flex gap-2">
                  <dt className="text-ink-muted">Imágenes:</dt>
                  <dd>{state.metadata.imagenesIncrustadas}</dd>
                </div>
              ) : null}
              {state.metadata.fuentesIncrustadas > 0 ? (
                <div className="flex gap-2">
                  <dt className="text-ink-muted">Fuentes:</dt>
                  <dd>{state.metadata.fuentesIncrustadas} incrustadas</dd>
                </div>
              ) : null}
              <div className="flex gap-2">
                <dt className="text-ink-muted">Huella:</dt>
                <dd className="truncate font-mono text-xs">
                  {state.metadata.sha256.slice(0, 16)}…
                </dd>
              </div>
            </dl>
          ) : null}

          <div className="mt-4">
            <a
              className="btn btn-primary"
              href={state.downloadUrl}
              download
              aria-busy={downloading}
              onClick={(e) => {
                if (
                  !state.downloadUrl ||
                  !state.metadata?.fileName ||
                  e.ctrlKey ||
                  e.metaKey ||
                  e.shiftKey
                )
                  return;
                e.preventDefault();
                void download(
                  state.downloadUrl,
                  datedFileName(state.metadata.fileName, state.requestedAt),
                );
              }}
            >
              {downloading ? "Descargando…" : "Descargar"}
            </a>
            {failed?.url === state.downloadUrl && <p role="alert">{failed.message}</p>}
            {state.format ? (
              <form action={formAction} className="mt-3">
                <input type="hidden" name="bookId" value={bookId} />
                <input type="hidden" name="format" value={state.format} />
                <input type="hidden" name="newCopy" value="1" />
                {marks ? <input type="hidden" name="printMarks" value="1" /> : null}
                <SubmitButton
                  label="Generar copia nueva"
                  pendingLabel="Generando…"
                  className="btn btn-secondary min-h-11 w-full sm:w-auto"
                  disabled={pending}
                />
                <p className="mt-2 text-xs text-ink-muted">
                  Crea una nueva exportación si el archivo anterior ya no se puede reproducir.
                </p>
              </form>
            ) : null}
          </div>

          {state.metadata &&
          state.metadata.imagenesOmitidas > 0 &&
          state.format !== "MARKDOWN" &&
          state.format !== "HTML" ? (
            <p className="alert alert-error mt-4" role="alert">
              {state.format === "TXT"
                ? "El texto plano representa las imágenes mediante marcadores de texto."
                : `${state.metadata.imagenesOmitidas === 1 ? "Una imagen no se ha podido incorporar" : `${state.metadata.imagenesOmitidas} imágenes no se han podido incorporar`}. El archivo deja un marcador visible en su lugar. Corrígelo y vuelve a pulsar «Generar».`}
            </p>
          ) : null}
          {state.format !== "TXT" ? (
            <div className="mt-3">
              <ImageProblemsNotice
                bookId={bookId}
                problems={state.metadata?.imagenesConProblema ?? []}
              />
            </div>
          ) : null}

          {state.metadata && state.metadata.caracteresPerdidos.length > 0 ? (
            <p className="alert alert-error mt-4" role="alert">
              El archivo no ha podido representar{" "}
              {state.metadata.caracteresPerdidos.length === 1
                ? "un carácter"
                : "algunos caracteres"}{" "}
              ({state.metadata.caracteresPerdidos.join(" ")}). En el PDF aparecen como un signo
              vacío, porque la fuente usada en el PDF no los incluye; en el EPUB y el DOCX se
              conservan sin cambio.
            </p>
          ) : null}

          {state.metadata && state.metadata.estimatedPagination ? (
            <p className="alert alert-error mt-4" role="alert">
              La paginación es estimada: no se han podido cargar las fuentes tipográficas. El PDF
              usa una alternativa y puede no coincidir exactamente con la vista previa.
            </p>
          ) : null}

          <p className="mt-3 text-xs leading-relaxed text-ink-muted">
            La dirección caduca en unos minutos. Si deja de funcionar, vuelve a generar el archivo.
          </p>
        </section>
      ) : null}
      <ul className="space-y-3">
        {FORMATOS.filter((f) => f.id === format).map((formato) => {
          const sinMaqueta = formato.id.startsWith("PDF") && !hasLayout;

          return (
            <li key={formato.id} className="border-b border-line py-3">
              <div className="grid items-start gap-3 sm:grid-cols-[1fr_auto]">
                <div className="min-w-0">
                  <h3 className="font-serif text-lg text-ink">{formato.label}</h3>
                  <p className="mt-1 text-sm text-ink-muted">
                    {sinMaqueta
                      ? "El libro necesita una plantilla de maquetación para componer el PDF. Elígela en Maquetación."
                      : formato.description}
                  </p>
                  <details className="mt-1 text-xs leading-relaxed text-ink-muted">
                    <summary className="cursor-pointer">Detalles de {formato.label}</summary>
                    {formato.guarantee}
                  </details>
                </div>

                <form action={formAction}>
                  <input type="hidden" name="bookId" value={bookId} />
                  <input type="hidden" name="format" value={formato.id} />
                  {marks && formato.id === "PDF_PRINT" ? (
                    <input type="hidden" name="printMarks" value="1" />
                  ) : null}
                  <SubmitButton
                    label="Generar"
                    pendingLabel="Generando…"
                    className="btn btn-primary min-h-11 w-full sm:w-auto"
                    disabled={sinMaqueta || pending}
                  />
                </form>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Añade la fecha al nombre. Con el mismo nombre siempre, el navegador guardaba
 * «libro (3).md» y era fácil abrir una exportación antigua.
 */
function datedFileName(fileName: string, requestedAt: string | undefined): string {
  if (!requestedAt) return fileName;
  const date = new Date(requestedAt);
  const pad = (value: number): string => String(value).padStart(2, "0");
  const stamp =
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `_${pad(date.getHours())}-${pad(date.getMinutes())}`;
  return fileName.replace(/(\.[a-z0-9]+)$/iu, `_${stamp}$1`);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} kB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
