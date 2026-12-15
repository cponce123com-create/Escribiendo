"use client";
import { coverSize, type TitleDesign } from "@/lib/editorial/cover-design";
/* eslint-disable @next/next/no-img-element -- Vista local de archivos blob y JPEG incrustados, sin peticiones al optimizador. */
import { useRef, useState } from "react";
import type { TiptapNode } from "@escribiendo/book-schema";
import { LOGO_ALT, logoFormats, MAX_LOGO_BYTES, titlePageModel } from "@/lib/editorial/title-page";
import { simpleParagraphs } from "@/lib/editorial/simple-parts";
import { editorialImageFromNode } from "@/lib/layout/image";
import { savePart } from "@/lib/editorial/part-action";
import { readDraftLogo, usePartGuard } from "./use-part-guard";

export function TitleEditor({
  part,
  legacyHalf,
  margins,
  design: initial,
  pageWidth,
  pageHeight,
  imprint,
  defaultSeal,
  defaultWidth,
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
  legacyHalf: boolean;
  margins: { top: number; bottom: number; inner: number; outer: number };
  part: "title" | "half";
  design: TitleDesign;
  pageWidth: number;
  pageHeight: number;
  imprint: string;
  defaultSeal: string;
  defaultWidth: number;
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
  const half = part === "half" || legacyHalf;
  const [design, setDesign] = useState(initial);
  const [remember, setRemember] = useState(false);
  const [model] = useState(() => titlePageModel(nodes, title, half ? "" : author));
  const artwork =
    !model.simple &&
    model.body.filter((n) => n.type === "image").length === 1 &&
    model.body.every((n) => n.type === "image" || simpleParagraphs([n])) &&
    model.body.length <= 3;
  const [values, setValues] = useState(() =>
    model.fields.map((f, i) => (!id && i === 2 ? imprint : f.value)),
  );
  const [include, setInclude] = useState(included);
  const [saved, setSaved] = useState({ id, version });
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [dirty, setDirty] = useState(false);
  const logoInput = useRef<HTMLInputElement>(null);
  const initialLogo = model.logo ? editorialImageFromNode(model.logo) : null;
  const [logo, setLogo] = useState<{ src: string; file?: File | null }>({
    src: initialLogo?.src ?? defaultSeal,
    ...(defaultSeal ? { file: readDraftLogo(defaultSeal) } : {}),
  });
  const [width, setWidth] = useState(initialLogo?.widthPercent ?? defaultWidth);
  const { clear, warning } = usePartGuard({
    ownerKey,
    bookId,
    part,
    ...saved,
    editable,
    dirty,
    pending,
    data: { design, values, include, width, logo: logo.file ? logo.src : logo.file },
    restore(copy) {
      if (copy.design) setDesign(copy.design);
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
  const displayTitle = design.artTitle ?? values[0] ?? "";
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
            part,
            ...saved,
            include,
            lines: values,
            ...(model.simple || artwork ? { design, remember } : {}),
            logoFile: half ? undefined : logo.file,
            logoWidth: !half && logo.src ? width : undefined,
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
            <p className="part-hint">
              {half
                ? "Título arriba y sello editorial al pie."
                : "Título y autor arriba. Logotipo al pie."}
            </p>
          ) : (
            <p className="part-hint">
              Se conserva la composición importada. Para editar las ilustraciones, usa el editor
              completo.
            </p>
          )}
          {artwork && (
            <>
              <label>
                Título de portada
                <select
                  className="field-input"
                  value={design.artTitle !== undefined ? "text" : "art"}
                  onChange={(e) => {
                    setDesign({
                      ...design,
                      artTitle: e.target.value === "text" ? title.slice(0, 300) : undefined,
                    });
                    change();
                  }}
                >
                  <option value="art">Ilustración original</option>
                  <option value="text">Título tipográfico</option>
                </select>
              </label>
              {design.artTitle !== undefined && (
                <label>
                  Título
                  <input
                    className="field-input"
                    value={design.artTitle}
                    required
                    maxLength={300}
                    onChange={(e) => {
                      setDesign({ ...design, artTitle: e.target.value });
                      change();
                    }}
                  />
                </label>
              )}
            </>
          )}
          {model.fields.map((field, i) =>
            half && model.simple && i === 1 && !values[i] ? null : (
              <label key={i}>
                {half && model.simple && i === 2 ? "Editorial · Ciudad y año" : field.label}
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
            ),
          )}
          {(model.simple || design.artTitle !== undefined) && (
            <details>
              <summary className="cursor-pointer font-medium">Tipografía del título</summary>
              <label>
                Familia
                <select
                  className="field-input"
                  value={design.family}
                  onChange={(e) => {
                    setDesign({ ...design, family: e.target.value as TitleDesign["family"] });
                    change();
                  }}
                >
                  <option value="serif">Serif de la plantilla</option>
                  <option value="sans-serif">Sin remates</option>
                  <option value="monospace">Monoespaciada</option>
                </select>
              </label>
              <label>
                Estilo del título
                <select
                  className="field-input"
                  value={design.weight}
                  onChange={(e) => {
                    setDesign({ ...design, weight: e.target.value as TitleDesign["weight"] });
                    change();
                  }}
                >
                  <option value="original">Original</option>
                  <option value="normal">Normal</option>
                  <option value="bold">Negrita</option>
                  <option value="italic">Cursiva</option>
                  <option value="boldItalic">Negrita cursiva</option>
                </select>
              </label>
              <label>
                Tamaño del título
                <select
                  className="field-input"
                  value={design.size}
                  onChange={(e) => {
                    setDesign({ ...design, size: Number(e.target.value) });
                    change();
                  }}
                >
                  {[14, 16, 18, 20, 22, 24, 28, 32, 36].map((n) => (
                    <option key={n} value={n}>
                      {n} pt
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={design.uppercase}
                  onChange={(e) => {
                    setDesign({ ...design, uppercase: e.target.checked });
                    change();
                  }}
                />{" "}
                Mayúsculas
              </label>
            </details>
          )}
          {!half && (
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
          )}
          {!half && model.simple && (
            <label className="part-include">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />{" "}
              Usar este diseño, sello y logotipo en mis nuevas portadas
            </label>
          )}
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
              {pending ? "Procesando…" : half ? "Guardar portadilla" : "Guardar portada interior"}
            </button>
          )}
        </fieldset>
        {warning && <p role="alert">{warning}</p>}
        <p role="status">{message}</p>
      </div>
      <figure
        className="title-sample"
        aria-label={half ? "Muestra de portadilla editorial" : "Muestra de portada interior"}
      >
        <div
          className="title-paper"
          style={{
            aspectRatio: pageWidth + "/" + pageHeight,
            containerType: "inline-size",
            padding: 0,
          }}
        >
          <div
            className="title-paper-content"
            style={{
              paddingTop:
                ((margins.top +
                  (model.simple || design.artTitle !== undefined
                    ? ((half ? 80 : 50) * 25.4) / 72
                    : 0)) /
                  pageWidth) *
                  100 +
                "cqw",
              paddingBottom: (margins.bottom / pageWidth) * 100 + "cqw",
              paddingLeft: (margins.inner / pageWidth) * 100 + "cqw",
              paddingRight: (margins.outer / pageWidth) * 100 + "cqw",
              fontSize: ((13 * 25.4) / 72 / pageWidth) * 100 + "cqw",
              gap: ((16 * 25.4) / 72 / pageWidth) * 100 + "cqw",
            }}
          >
            {(model.simple || design.artTitle !== undefined) && (
              <strong
                style={{
                  overflowWrap: "anywhere",
                  fontFamily: design.family === "serif" ? "var(--font-display)" : design.family,
                  fontSize:
                    ((coverSize(displayTitle, design.size) * 25.4) / 72 / pageWidth) * 100 + "cqw",
                  textTransform: design.uppercase ? "uppercase" : "none",
                  fontWeight:
                    design.weight.includes("bold") ||
                    (design.weight === "original" &&
                      nodes[0]?.content?.[0]?.marks?.some((m) => m.type === "bold"))
                      ? 700
                      : 400,
                  fontStyle:
                    design.weight.toLowerCase().includes("italic") ||
                    (design.weight === "original" &&
                      nodes[0]?.content?.[0]?.marks?.some((m) => m.type === "italic"))
                      ? "italic"
                      : "normal",
                }}
              >
                {displayTitle}
              </strong>
            )}
            {model.simple ? (
              <>
                {values[1] && <p>{values[1]}</p>}
                {values[2] && (
                  <small style={half ? { marginTop: "auto", marginBottom: 0 } : undefined}>
                    {values[2]}
                  </small>
                )}
              </>
            ) : (
              model.body.map((node, i) => {
                if (node.type === "image") {
                  if (design.artTitle !== undefined) return null;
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
                  <p
                    key={i}
                    style={
                      half && i === model.body.length - 1 && i > 0
                        ? { marginTop: "auto", fontSize: "0.75em" }
                        : undefined
                    }
                  >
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
        </div>
        <figcaption>
          {half ? "Portadilla editorial" : "Portada interior"} · {pageWidth} × {pageHeight} mm
        </figcaption>
      </figure>
    </form>
  );
}
