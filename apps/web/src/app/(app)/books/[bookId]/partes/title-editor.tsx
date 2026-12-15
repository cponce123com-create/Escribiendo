"use client";
/* eslint-disable @next/next/no-img-element -- Vista local de archivos blob y JPEG incrustados, sin peticiones al optimizador. */
import { useRef, useState } from "react";
import type { TiptapNode } from "@escribiendo/book-schema";
import { LOGO_ALT, logoFormats, MAX_LOGO_BYTES, titlePageModel } from "@/lib/editorial/title-page";
import { simpleParagraphs } from "@/lib/editorial/simple-parts";
import { editorialImageFromNode } from "@/lib/layout/image";
import { savePart } from "@/lib/editorial/part-action";
import { readDraftLogo, usePartGuard } from "./use-part-guard";

export function TitleEditor({
  ownerKey,
  nodes,
  title,
  author,
  editable,
  included,
  version,
  id,
  bookId,
}: {
  ownerKey: string;
  nodes: TiptapNode[];
  title: string;
  author: string;
  editable: boolean;
  included: boolean;
  version: number;
  id: string | null;
  bookId: string;
}) {
  const [model] = useState(() => titlePageModel(nodes, title, author));
  const [values, setValues] = useState(() => model.fields.map((f) => f.value));
  const [include, setInclude] = useState(included);
  const [saved, setSaved] = useState({ id, version });
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [dirty, setDirty] = useState(false);
  const logoInput = useRef<HTMLInputElement>(null);
  const initialLogo = model.logo ? editorialImageFromNode(model.logo) : null;
  const [logo, setLogo] = useState<{ src: string; file?: File | null }>({
    src: initialLogo?.src ?? "",
  });
  const [width, setWidth] = useState(initialLogo?.widthPercent ?? 24);
  const { clear, warning } = usePartGuard({
    ownerKey,
    bookId,
    part: "title",
    ...saved,
    editable,
    dirty,
    pending,
    data: { values, include, width, logo: logo.file ? logo.src : logo.file },
    restore(copy) {
      if (copy.logo) setLogo({ src: copy.logo, file: readDraftLogo(copy.logo) });
      else if (copy.logo === null) setLogo({ src: "", file: null });
      setValues(copy.values);
      setInclude(copy.include);
      if (copy.width) setWidth(copy.width);
      setDirty(true);
      setMessage("Borrador recuperado. Cambios sin guardar.");
    },
  });
  function change() {
    setDirty(true);
    setMessage("Cambios sin guardar");
  }
  function selectFile(file: File) {
    if (!logoFormats.includes(file.type) || !file.size || file.size > MAX_LOGO_BYTES) {
      setMessage("Usa PNG, JPG o WebP de hasta 4 MB.");
      return;
    }
    const reader = new FileReader();
    const image = new Image();
    setPending(true);
    image.onload = () => {
      setPending(false);
      if (image.naturalWidth * image.naturalHeight > 16000000) {
        setMessage("Reduce el logotipo a 16 megapíxeles como máximo.");
        return;
      }
      setLogo({ src: image.src, file });
      change();
    };
    image.onerror = reader.onerror = () => {
      setPending(false);
      setMessage("No se pudo leer el logotipo.");
    };
    reader.onload = () => {
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }
  let line = 0;
  return (
    <form
      className="title-editor"
      onSubmit={async (event) => {
        event.preventDefault();
        if (pending || !editable) return;
        setPending(true);
        try {
          const result = await savePart({
            bookId,
            part: "title",
            ...saved,
            include,
            lines: values,
            logoFile: logo.file,
            logoWidth: logo.src ? width : undefined,
          });
          if ("error" in result) setMessage(result.error);
          else {
            clear();
            setSaved(result);
            setLogo({ src: logo.src });
            setDirty(false);
            setMessage("Guardado");
          }
        } catch {
          setMessage("No se pudo confirmar el guardado. Revisa tu conexión.");
        } finally {
          setPending(false);
        }
      }}
    >
      <div className="part-controls">
        <fieldset disabled={!editable || pending}>
          {model.simple ? (
            <p className="part-hint">Estos datos solo se muestran en la portada interior.</p>
          ) : (
            <p className="part-hint">
              Se conserva la composición importada. Para editar las ilustraciones, usa el editor
              completo.
            </p>
          )}
          {model.fields.map((field, i) => (
            <label key={i}>
              {field.label}
              <input
                className="field-input"
                required={model.simple && i === 0}
                value={values[i]}
                onChange={(event) => {
                  setValues(values.map((v, j) => (i === j ? event.target.value : v)));
                  change();
                }}
              />
            </label>
          ))}
          <div className="part-logo">
            <strong>{LOGO_ALT}</strong>
            <input
              hidden
              type="file"
              aria-label="Archivo del logotipo"
              accept={logoFormats.join(",")}
              ref={logoInput}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) selectFile(file);
              }}
            />
            <div className="part-logo-file">
              {logo.src && <img src={logo.src} alt="Logotipo seleccionado" />}
              <div>
                {editable && (
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={() => logoInput.current?.click()}
                  >
                    {logo.src ? "Cambiar logotipo" : "Subir logotipo"}
                  </button>
                )}
                {logo.src ? (
                  editable && (
                    <button
                      className="part-remove"
                      type="button"
                      onClick={() => {
                        setLogo({ src: "", file: null });
                        change();
                      }}
                    >
                      Quitar logotipo
                    </button>
                  )
                ) : (
                  <p className="part-hint">
                    {editable ? "PNG, JPG o WebP · Hasta 4 MB" : "Sin logotipo"}
                  </p>
                )}
              </div>
            </div>
            {logo.src && (
              <label>
                Tamaño del logotipo
                <select
                  className="field-input"
                  value={width}
                  onChange={(event) => {
                    setWidth(Number(event.target.value));
                    change();
                  }}
                >
                  {initialLogo?.widthPercent !== undefined &&
                    ![16, 24, 36].includes(initialLogo.widthPercent) && (
                      <option value={initialLogo.widthPercent}>
                        Original · {initialLogo.widthPercent} %
                      </option>
                    )}
                  <option value={16}>Pequeño · 16 %</option>
                  <option value={24}>Mediano · 24 %</option>
                  <option value={36}>Grande · 36 %</option>
                </select>
              </label>
            )}
          </div>
          <label className="part-include">
            <input
              type="checkbox"
              checked={include}
              onChange={(e) => {
                setInclude(e.target.checked);
                change();
              }}
            />
            Incluir en la exportación
          </label>
          {editable && (
            <button className="btn btn-primary" type="submit">
              {pending ? "Procesando…" : "Guardar portada interior"}
            </button>
          )}
        </fieldset>
        {warning && <p role="alert">{warning}</p>}
        <p role="status">{message}</p>
      </div>
      <figure className="title-sample" aria-label="Muestra de portada interior">
        <div className="title-paper">
          {model.simple ? (
            <>
              <strong>{values[0]}</strong>
              <p>{values[1]}</p>
              {values[2] && <small>{values[2]}</small>}
            </>
          ) : (
            model.body.map((node, i) => {
              if (node.type === "image") {
                const image = editorialImageFromNode(node);
                return image.src ? (
                  <img
                    key={i}
                    src={image.src}
                    alt={image.alt || "Ilustración"}
                    width={image.widthPercent + "%"}
                  />
                ) : null;
              }
              return (
                <p key={i}>
                  {simpleParagraphs([node])
                    ? values[line++]
                    : node.content?.map((t) => t.text).join("")}
                </p>
              );
            })
          )}
          {logo.src && (
            <img className="title-logo" src={logo.src} width={width + "%"} alt={LOGO_ALT} />
          )}
        </div>
        <figcaption>Muestra orientativa · Portada interior</figcaption>
      </figure>
    </form>
  );
}
