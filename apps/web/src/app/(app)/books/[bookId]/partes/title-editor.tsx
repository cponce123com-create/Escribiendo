"use client";
import { SealShelf } from "./seal-shelf";
import { coverSize, type TitleDesign } from "@/lib/editorial/cover-design";
/* eslint-disable @next/next/no-img-element -- Vista local de archivos blob y JPEG incrustados, sin peticiones al optimizador. */
import { useRef, useState } from "react";
import type { TiptapNode } from "@escribiendo/book-schema";
import {
  letteringInset,
  LETTERING_ALT,
  LOGO_ALT,
  logoFormats,
  MAX_LOGO_BYTES,
  halfTitleSlots,
  titlePageModel,
} from "@/lib/editorial/title-page";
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
  const slots = half ? halfTitleSlots(model.body) : null;
  const guided = model.simple || (!!slots && !slots.art);
  const artwork =
    !!slots?.art ||
    (!model.simple &&
      model.body.filter((n) => n.type === "image").length === 1 &&
      model.body.every((n) => n.type === "image" || simpleParagraphs([n])) &&
      model.body.length <= 3);
  const [values, setValues] = useState(() =>
    model.fields.map((f, i) => (!id && i === 2 ? imprint : f.value)),
  );
  const [include, setInclude] = useState(included);
  const [saved, setSaved] = useState({ id, version });
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [dirty, setDirty] = useState(false);
  const logoInput = useRef<HTMLInputElement>(null);
  const canLetter =
    !!slots && !slots.art && (!model.logo || model.logo.attrs?.alt === LETTERING_ALT);
  const initialLogo =
    model.logo && (!half || canLetter) ? editorialImageFromNode(model.logo) : null;
  const [logo, setLogo] = useState<{ src: string; file?: File | null }>({
    src: initialLogo?.src ?? (half ? "" : defaultSeal),
    ...(!half && defaultSeal ? { file: readDraftLogo(defaultSeal) } : {}),
  });
  const [ratio, setRatio] = useState(
    initialLogo?.widthPx ? (initialLogo.heightPx ?? 0) / initialLogo.widthPx : 9 / 16,
  );
  const [width, setWidth] = useState(initialLogo?.widthPercent ?? (half ? 100 : defaultWidth));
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
  function selectFile(file: File, savedWidth?: number) {
    if (!logoFormats.includes(file.type) || !file.size || file.size > MAX_LOGO_BYTES) {
      setMessage("Usa PNG, JPG o WebP de hasta 4 MB.");
      return;
    }
    const reader = new FileReader();
    const image = new Image();
    setPending(true);
    image.onload = () => {
      setPending(false);
      if (half && image.naturalHeight > image.naturalWidth) {
        setMessage("Elige un rótulo horizontal.");
        return;
      }
      if (image.naturalWidth * image.naturalHeight > 16000000) {
        setMessage("Reduce el logotipo a 16 megapíxeles como máximo.");
        return;
      }
      if (savedWidth !== undefined) setWidth(savedWidth);
      setRatio(image.naturalHeight / image.naturalWidth);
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
  const displayTitle = design.artTitle ?? values[slots?.title ?? 0] ?? "";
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
            ...(guided || artwork ? { design, remember } : {}),
            lettering: canLetter,
            logoFile: half && !canLetter ? undefined : logo.file,
            logoWidth: (!half || canLetter) && logo.src ? width : undefined,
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
          {guided ? (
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
            slots && i !== slots.title && i !== slots.imprint ? null : (
              <label key={i}>
                {slots
                  ? i === slots.imprint
                    ? "Editorial · Ciudad y año"
                    : "Título"
                  : field.label}
                <input
                  className="field-input"
                  required={guided && i === (slots?.title ?? 0)}
                  value={values[i]}
                  onChange={(event) => {
                    setValues(values.map((v, j) => (i === j ? event.target.value : v)));
                    change();
                  }}
                />
              </label>
            ),
          )}
          {!(half && logo.src) && (guided || design.artTitle !== undefined) && (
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
          {(!half || canLetter) && (
            <div className="part-logo">
              <strong>{half ? "Rótulo ilustrado del título" : LOGO_ALT}</strong>
              <input
                hidden
                type="file"
                aria-label={half ? "Archivo del rótulo" : "Archivo del logotipo"}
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
                      {half
                        ? logo.src
                          ? "Cambiar rótulo"
                          : "Subir rótulo"
                        : logo.src
                          ? "Cambiar logotipo"
                          : "Subir logotipo"}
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
                        {half ? "Quitar rótulo" : "Quitar logotipo"}
                      </button>
                    )
                  ) : (
                    <p className="part-hint">
                      {editable ? "PNG, JPG o WebP · Hasta 4 MB" : "Sin logotipo"}
                    </p>
                  )}
                </div>
              </div>
              {!half && editable && (
                <SealShelf
                  key={ownerKey}
                  owner={ownerKey}
                  source={logo.src ? () => logo.file || readDraftLogo(logo.src) : undefined}
                  width={width}
                  apply={selectFile}
                />
              )}
              {!half && logo.src && (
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
                    {width !== initialLogo?.widthPercent && ![16, 24, 36].includes(width) && (
                      <option value={width}>Sello · {width} %</option>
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
                  ((half && logo.src
                    ? letteringInset(1, ratio)
                    : guided || design.artTitle !== undefined
                      ? half
                        ? 92
                        : 50
                      : slots?.art
                        ? letteringInset(
                            Number(slots.art.attrs?.widthPx ?? 16),
                            Number(slots.art.attrs?.heightPx ?? 9),
                          )
                        : 0) *
                    25.4) /
                    72) /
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
            {!(half && logo.src) && (guided || design.artTitle !== undefined) && (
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
            {slots ? (
              <>
                {logo.src && <img alt="Rótulo de portadilla" src={logo.src} width={width + "%"} />}
                {slots.art && !design.artTitle && (
                  <img
                    alt="Título ilustrado"
                    src={editorialImageFromNode(slots.art).src}
                    width={editorialImageFromNode(slots.art).widthPercent + "%"}
                  />
                )}
                {values[slots.imprint] && (
                  <small
                    style={{
                      marginTop: "auto",
                      marginBottom: ((36 * 25.4) / 72 / pageWidth) * 100 + "cqw",
                      fontSize: "0.74em",
                    }}
                  >
                    {values[slots.imprint]}
                  </small>
                )}
              </>
            ) : guided ? (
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
            {!half && logo.src && (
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
