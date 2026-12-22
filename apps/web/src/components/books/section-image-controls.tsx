"use client";

import { IllustrationTools } from "./illustration-tools";
import type { Transaction } from "@tiptap/pm/state";
import { useEffect, type RefObject, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import type { BookAssetSummary } from "@/lib/books/assets";
import { registerBookAssetAction } from "@/lib/books/asset-actions";
import { bookAssetThumbnailUrl } from "@/lib/books/asset-thumbnail";
import { normalizeImagePlacement, type ImagePlacement } from "@escribiendo/editorial-engine";
import { dataUrlToFile } from "@/lib/editor/pasted-images";
import { brokenImages, ImageRepairNotice } from "./image-repair-notice";
import type { EditorialImageAlignment } from "@/components/editor/editorial-image";

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];

interface SectionImageControlsProps {
  picker: RefObject<HTMLInputElement | null>;
  open: boolean;
  close: () => void;
  show: () => void;
  editor: Editor | null;
  bookId: string;
  assets: readonly BookAssetSummary[];
  onAssetRegistered: (asset: BookAssetSummary) => void;
  /** Recibe las imágenes que venían dentro de un texto pegado. */
  pastedRef: RefObject<((files: readonly File[], rejected: number) => void) | null>;
}

interface SelectedImage {
  src: string;
  pos: number;
  alt: string;
  caption: string;
  widthPercent: number;
  alignment: EditorialImageAlignment;
  placement: ImagePlacement;
}

interface SignatureResponse {
  apiKey: string;
  uploadUrl: string;
  signature: string;
  params: Record<string, string>;
}

interface CloudinaryUpload {
  secure_url: string;
  public_id: string;
  format: string;
  width: number;
  height: number;
  bytes: number;
  original_filename?: string;
}

function fileError(file: File): string | null {
  if (!ACCEPTED_TYPES.includes(file.type)) {
    return "Usa una imagen JPEG, PNG, WebP o AVIF.";
  }

  if (file.size > MAX_FILE_BYTES) {
    return "La imagen supera los 15 MB permitidos.";
  }

  return null;
}

async function readJson<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

const PLACEMENT_HELP: Record<ImagePlacement, string> = {
  auto: "Sigue al texto. Si no cabe y queda sola en una página, se centra.",
  page: "Empieza página, aunque la anterior quede a medias, y el texto sigue en la siguiente.",
  flow: "Sigue al texto. Si queda sola en una página, se mantiene arriba.",
};

export function SectionImageControls({
  picker: insertInput,
  close,
  open,
  show,
  editor,
  bookId,
  assets,
  onAssetRegistered,
  pastedRef,
}: SectionImageControlsProps) {
  const busy = useRef<AbortController | null>(null);
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("");
  const [retry, setRetry] = useState<File | null>(null);
  useEffect(() => () => busy.current?.abort(), [editor]);

  const replaceInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [chapterOnly, setChapterOnly] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);

  const selected = useEditorState({
    editor,
    selector: ({ editor: current }): SelectedImage | null => {
      if (!current || !current.isActive("image")) {
        return null;
      }

      const attrs = current.getAttributes("image");
      const widthPercent = Number(attrs.widthPercent);
      const alignment =
        attrs.alignment === "left" || attrs.alignment === "right" ? attrs.alignment : "center";

      return {
        src: String(attrs.src ?? ""),
        pos: current.state.selection.from,
        alt: typeof attrs.alt === "string" ? attrs.alt : "",
        caption: typeof attrs.caption === "string" ? attrs.caption : "",
        widthPercent: Number.isFinite(widthPercent) ? widthPercent : 100,
        alignment,
        placement: normalizeImagePlacement(attrs.placement),
      };
    },
  });

  const updateSelected = (attrs: Partial<SelectedImage>): void => {
    editor?.chain().updateEditorialImage(attrs).run();
  };

  const upload = async (
    file: File,
    mode: "insert" | "replace",
    position?: number,
  ): Promise<boolean> => {
    show();
    if (busy.current) {
      setError("Espera a que termine la subida actual.");
      return false;
    }
    setMessage(null);
    setRetry(null);
    const validation = fileError(file);

    if (validation) {
      setError(validation);
      return false;
    }

    if (!editor) {
      setError("El editor todavía no está listo.");
      return false;
    }

    if (!editor.isEditable) {
      setError("Espera a que se habilite la edición.");
      return false;
    }
    let at = position ?? editor.state.selection.from;
    const target = mode === "replace" ? editor.state.doc.nodeAt(at) : null;
    if (mode === "replace" && target?.type.name !== "image") {
      setError("Selecciona la imagen para reemplazarla.");
      return false;
    }
    let lost = false;
    const follow = ({ transaction }: { transaction: Transaction }) => {
      const point = transaction.mapping.mapResult(at, target ? 1 : -1);
      lost ||= point.deletedAcross || (!!target && point.deleted);
      at = point.pos;
    };
    editor.on("transaction", follow);
    const controller = new AbortController();
    busy.current = controller;
    const signal = controller.signal;
    const timer = setTimeout(() => controller.abort(), 90000);
    setStage("Preparando imagen…");
    setUploading(true);
    setError(null);
    setMessage(null);

    try {
      if (typeof createImageBitmap === "function") {
        const bitmap = await createImageBitmap(file).catch(() => null);
        if (bitmap) {
          const large = Math.max(bitmap.width, bitmap.height) > 12000;
          bitmap.close();
          if (large) {
            setError("Reduce la imagen a 12 000 píxeles por lado como máximo.");
            return false;
          }
        }
      }
      const signatureResponse = await fetch("/api/cloudinary/signature", {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purpose: "interior", bookId }),
      });
      const signature = await readJson<SignatureResponse & { error?: string }>(signatureResponse);

      if (!signatureResponse.ok || !signature) {
        if (mode === "insert") setRetry(file);
        setError(signature?.error ?? "No se ha podido preparar la subida de la imagen.");
        return false;
      }

      const form = new FormData();
      form.append("file", file);
      form.append("api_key", signature.apiKey);
      // Se envían los mismos parámetros que el servidor firmó: si falta uno,
      // Cloudinary reconstruye otra cadena y responde «Invalid Signature».
      for (const [key, value] of Object.entries(signature.params)) {
        form.append(key, value);
      }
      form.append("signature", signature.signature);

      setStage("Subiendo imagen…");
      const uploadResponse = await fetch(signature.uploadUrl, {
        method: "POST",
        signal,
        body: form,
      });
      const uploaded = await readJson<CloudinaryUpload & { error?: { message?: string } }>(
        uploadResponse,
      );

      if (!uploadResponse.ok || !uploaded?.secure_url) {
        if (mode === "insert") setRetry(file);
        setError(uploaded?.error?.message ?? "Cloudinary no ha aceptado la imagen.");
        return false;
      }

      const previous = target?.attrs;
      const alt =
        (typeof previous?.alt === "string" && previous.alt) || file.name.replace(/\.[^.]+$/u, "");
      setStage("Guardando en la biblioteca…");
      const registered = await registerBookAssetAction({
        bookId,
        publicId: uploaded.public_id,
        secureUrl: uploaded.secure_url,
        format: uploaded.format,
        width: uploaded.width,
        height: uploaded.height,
        bytes: uploaded.bytes,
        ...(alt ? { alt } : {}),
        ...(uploaded.original_filename ? { originalFilename: uploaded.original_filename } : {}),
      });

      if (!registered.ok) {
        if (mode === "insert") setRetry(file);
        setError(registered.message);
        return false;
      }

      const attrs = {
        src: registered.asset.url,
        alt,
        widthPx: registered.asset.width,
        heightPx: registered.asset.height,
        widthPercent: previous?.widthPercent ?? 100,
        alignment: previous?.alignment ?? "center",
        placement: normalizeImagePlacement(previous?.placement),
        publicId: registered.asset.publicId,
      };

      if (signal.aborted || editor.isDestroyed) return false;
      onAssetRegistered(registered.asset);
      if (lost || !editor.isEditable || (target && editor.state.doc.nodeAt(at) !== target)) {
        setError("El destino cambió. La imagen está disponible en Biblioteca.");
        return false;
      }
      const ok = target
        ? editor
            .chain()
            .command(({ tr }) => {
              tr.setNodeMarkup(at, undefined, { ...target.attrs, ...attrs });
              return true;
            })
            .run()
        : editor.commands.insertContentAt(at, { type: "image", attrs }, { updateSelection: false });
      if (!ok) {
        setError("No se pudo insertar aquí. Elige otro párrafo y usa Biblioteca.");
        return false;
      }
      setMessage(target ? "Imagen reemplazada." : "Imagen insertada.");
      return true;
    } catch {
      if (mode === "insert") setRetry(file);
      setError(
        signal.aborted
          ? "Se agotó el tiempo de subida."
          : "No se pudo subir la imagen. Comprueba tu conexión.",
      );
      return false;
    } finally {
      clearTimeout(timer);
      editor.off("transaction", follow);
      busy.current = null;
      setUploading(false);

      if (insertInput.current) {
        insertInput.current.value = "";
      }

      if (replaceInput.current) {
        replaceInput.current.value = "";
      }
    }
  };

  /** Sube a la biblioteca las imágenes que llegaron dentro del texto pegado. */
  const insertPasted = async (files: readonly File[], rejected: number): Promise<void> => {
    show();
    let done = 0;
    for (const file of files) {
      if (!(await upload(file, "insert"))) break;
      done += 1;
    }
    const notes = [
      done < files.length
        ? `Quedaron sin subir ${files.length - done} de ${files.length} imágenes pegadas. Insértalas desde tu equipo.`
        : "",
      rejected > 0
        ? rejected === 1
          ? "Una imagen de otra web no se pegó. Descárgala e insértala desde tu equipo."
          : `${rejected} imágenes de otra web no se pegaron. Descárgalas e insértalas desde tu equipo.`
        : "",
    ].filter(Boolean);
    if (notes.length > 0) setError(notes.join(" "));
  };
  useEffect(() => {
    pastedRef.current = (files, rejected) => void insertPasted(files, rejected);
    return () => {
      pastedRef.current = null;
    };
  });

  /** Sustituye cada imagen incrustada por su copia en la biblioteca. */
  const repairEmbedded = async (): Promise<void> => {
    if (!editor) return;
    const total = brokenImages(editor).embedded.length;
    let skipped = 0;

    for (let done = 0; done < total; done += 1) {
      // Las posiciones cambian con cada sustitución: se busca la siguiente cada vez.
      const next = brokenImages(editor).embedded[skipped];
      if (!next) break;
      const file = dataUrlToFile(next.src, next.alt.trim().slice(0, 80) || undefined);

      if (!file) {
        skipped += 1;
        continue;
      }
      if (!(await upload(file, "replace", next.pos))) return;
    }

    if (skipped > 0)
      setError(
        `${skipped === 1 ? "Una imagen tiene" : `${skipped} imágenes tienen`} un formato que no se admite. Reemplázalas por un JPG o PNG.`,
      );
    else setMessage("Imágenes subidas a la biblioteca. El capítulo ya se puede guardar.");
  };

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const root = editor.view.dom;
    const receive = (event: ClipboardEvent | DragEvent) => {
      const transfer = "clipboardData" in event ? event.clipboardData : event.dataTransfer;
      if (!transfer?.files.length || !editor.isEditable) return;
      event.preventDefault();
      event.stopPropagation();
      show();
      if (transfer.files.length !== 1) {
        setError("Inserta una imagen por vez.");
        return;
      }
      const pos =
        "clientX" in event
          ? editor.view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
          : undefined;
      void upload(transfer.files[0]!, "insert", pos);
    };
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    };
    root.addEventListener("dragover", over, true);
    root.addEventListener("drop", receive, true);
    root.addEventListener("paste", receive, true);
    return () => {
      root.removeEventListener("drop", receive, true);
      root.removeEventListener("paste", receive, true);
      root.removeEventListener("dragover", over, true);
    };
  });
  const insertFromLibrary = (asset: BookAssetSummary): void => {
    if (!editor) {
      return;
    }

    const inserted = editor
      .chain()
      .focus()
      .insertEditorialImage({
        src: asset.url,
        alt: asset.caption ?? asset.originalFilename ?? "Imagen del libro",
        widthPx: asset.width,
        heightPx: asset.height,
        widthPercent: 100,
        alignment: "center",
        publicId: asset.publicId,
      })
      .run();
    if (!inserted) {
      setError("Elige otro párrafo para insertar.");
      return;
    }
    setError(null);
    setRetry(null);
    setLibraryOpen(false);
    setMessage("Imagen insertada desde la biblioteca.");
  };

  const used = new Set<string>();
  if (libraryOpen && chapterOnly)
    editor?.state.doc.descendants((node) => {
      if (node.type.name === "image") used.add(String(node.attrs.src));
    });
  const filtered = libraryOpen
    ? assets
        .filter((a) =>
          [a.caption, a.originalFilename, a.publicId]
            .join(" ")
            .toLowerCase()
            .includes(search.trim().toLowerCase()),
        )
        .filter((a) => !chapterOnly || used.has(a.url))
    : [];
  return (
    <>
      <ImageRepairNotice
        editor={editor}
        busy={uploading}
        upload={() => void repairEmbedded()}
        select={(pos) => {
          editor?.chain().focus().setNodeSelection(pos).scrollIntoView().run();
          show();
        }}
      />
      <div
        hidden={!open && !uploading && !error}
        className="space-y-3 rounded-lg border border-ink/15 p-3"
      >
        {uploading && (
          <div role="status">
            <progress aria-label="Subida de imagen" /> {stage}
          </div>
        )}
        {retry && (
          <button
            type="button"
            className="btn btn-secondary btn-sm min-h-10"
            onClick={() => void upload(retry, "insert")}
          >
            Reintentar aquí
          </button>
        )}
        <p className="text-xs">
          Arrastra o pega una imagen · JPG, PNG, WebP o AVIF · Hasta 15 MB y 12 000 px por lado
        </p>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Imágenes">
          <input
            ref={insertInput}
            type="file"
            accept={ACCEPTED_TYPES.join(",")}
            className="sr-only"
            aria-label="Elegir una imagen de la biblioteca para insertarla"
            onChange={(event) => {
              const file = event.target.files?.[0];

              if (file) {
                void upload(file, "insert");
              }
            }}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm min-h-10"
            disabled={uploading}
            onClick={() => insertInput.current?.click()}
          >
            {uploading ? "Subiendo…" : "Insertar imagen"}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm min-h-10"
            aria-expanded={libraryOpen}
            onClick={() => setLibraryOpen((open) => !open)}
          >
            Biblioteca ({assets.length})
          </button>
          {!uploading && (
            <button
              type="button"
              className="ml-auto text-sm underline"
              onClick={() => {
                setMessage(null);
                setError(null);
                setRetry(null);
                setLibraryOpen(false);
                editor?.commands.blur();
                if (selected && editor) editor.commands.setTextSelection(editor.state.selection.to);
                close();
              }}
            >
              Cerrar
            </button>
          )}
        </div>

        {libraryOpen ? (
          <div
            className="rounded border border-ink/15 bg-paper/60 p-3"
            role="region"
            aria-label="Biblioteca de imágenes"
          >
            <input
              className="field-input"
              type="search"
              placeholder="Buscar imágenes"
              aria-label="Buscar imágenes"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <label>
              <input
                type="checkbox"
                checked={chapterOnly}
                onChange={(e) => setChapterOnly(e.target.checked)}
              />{" "}
              Solo de esta sección · {filtered.length}
            </label>
            {assets.length > 0 && !filtered.length && <p>Sin coincidencias.</p>}
            {assets.length === 0 ? (
              <p className="text-sm text-ink/70">Todavía no hay imágenes en este libro.</p>
            ) : (
              <ul className="grid max-h-72 grid-cols-2 gap-3 overflow-auto sm:grid-cols-3">
                {filtered.map((asset) => (
                  <li key={asset.id}>
                    <button
                      type="button"
                      className="block w-full rounded border border-ink/15 p-2 text-left hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      onClick={() => insertFromLibrary(asset)}
                    >
                      {/* Cloudinary entrega la miniatura recortada al vuelo; la
                        URL original del documento no se toca para que la
                        exportación incruste la imagen completa. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={bookAssetThumbnailUrl(asset.url)}
                        alt={asset.caption ?? asset.originalFilename ?? "Imagen del libro"}
                        className="h-20 w-full rounded object-cover"
                        loading="lazy"
                        decoding="async"
                      />
                      <span className="mt-1 block truncate text-xs text-ink/70">
                        {asset.caption ?? asset.originalFilename ?? asset.format}
                        {asset.width && asset.height ? (
                          <small className="block">
                            {asset.width} × {asset.height} px{" "}
                            {asset.bytes ? Math.ceil(asset.bytes / 1024) + " KB" : ""}
                          </small>
                        ) : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        {selected ? (
          <fieldset className="space-y-3 rounded border border-ink/15 p-3">
            <legend className="px-1 text-sm font-medium">Imagen seleccionada</legend>

            <IllustrationTools
              key={selected.pos + selected.src}
              widthPercent={selected.widthPercent}
              src={selected.src}
              disabled={uploading}
              apply={(file) => void upload(file, "replace")}
            />
            <label className="block text-sm">
              Texto alternativo
              <input
                className="field-input mt-1 w-full"
                value={selected.alt}
                maxLength={500}
                onChange={(event) => updateSelected({ alt: event.target.value })}
              />
            </label>

            <label className="block text-sm">
              Pie de imagen
              <input
                className="field-input mt-1 w-full"
                value={selected.caption}
                maxLength={300}
                onChange={(event) => updateSelected({ caption: event.target.value })}
              />
            </label>

            <div className="flex flex-wrap items-end gap-3">
              <label className="text-sm">
                Tamaño: {selected.widthPercent} %{" "}
                <input
                  type="range"
                  aria-label="Ancho de imagen"
                  min="10"
                  max="100"
                  value={selected.widthPercent}
                  onChange={(e) => updateSelected({ widthPercent: Number(e.target.value) })}
                />
              </label>

              <div className="flex gap-1" role="group" aria-label="Alineación de la imagen">
                {(["left", "center", "right"] as const).map((alignment) => (
                  <button
                    key={alignment}
                    type="button"
                    className={`icon-button ${selected.alignment === alignment ? "border-accent text-accent" : ""}`}
                    aria-label={`Alinear a la ${alignment === "left" ? "izquierda" : alignment === "right" ? "derecha" : "centro"}`}
                    aria-pressed={selected.alignment === alignment}
                    onClick={() => updateSelected({ alignment })}
                  >
                    {alignment === "left" ? "⇤" : alignment === "right" ? "⇥" : "↔"}
                  </button>
                ))}
              </div>
            </div>

            <label className="block text-sm">
              Colocación en el libro
              <select
                className="field-input mt-1 w-full"
                value={selected.placement}
                onChange={(event) =>
                  updateSelected({ placement: normalizeImagePlacement(event.target.value) })
                }
              >
                <option value="auto">Automática (recomendada)</option>
                <option value="page">En una página propia, centrada</option>
                <option value="flow">Siempre junto al texto, sin centrar</option>
              </select>
              <span className="mt-1 block text-xs text-ink/70">
                {PLACEMENT_HELP[selected.placement]}
              </span>
            </label>

            <details className="text-xs text-ink/80">
              <summary className="cursor-pointer font-medium">
                Normas para las ilustraciones
              </summary>
              <ul className="mt-2 list-disc space-y-1 pl-4">
                <li>Una ilustración sola en la página va centrada, sin número ni encabezado.</li>
                <li>Junto al texto lleva una línea en blanco antes y otra después.</li>
                <li>
                  Las que cumplen la misma función, como los cierres, comparten ancho y proporción.
                </li>
                <li>
                  Para imprimir hacen falta 300 ppp: unos 1300 px de ancho en una novela de 15 × 21
                  cm. La vista previa avisa si no llega.
                </li>
                <li>
                  El pie es opcional. El texto alternativo describe la imagen y no se imprime.
                </li>
              </ul>
            </details>

            <div className="flex flex-wrap gap-2">
              <input
                ref={replaceInput}
                type="file"
                accept={ACCEPTED_TYPES.join(",")}
                className="sr-only"
                aria-label="Elegir una imagen para sustituir la actual"
                onChange={(event) => {
                  const file = event.target.files?.[0];

                  if (file) {
                    void upload(file, "replace");
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm min-h-10"
                disabled={uploading}
                onClick={() => replaceInput.current?.click()}
              >
                Reemplazar
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm min-h-10"
                onClick={() => editor?.chain().focus().deleteNode("image").run()}
              >
                Quitar imagen
              </button>
            </div>
          </fieldset>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}
        {message ? (
          <p role="status" className="text-sm text-ink/70">
            {message}
          </p>
        ) : null}
      </div>
    </>
  );
}
