"use client";

import { useState, type CSSProperties } from "react";
import { withCloudinaryTransformation } from "@/lib/covers/cloudinary-url";
import { imageSourceProblem } from "@/lib/layout/image";

/** Suficiente para una hoja ampliada al 200 % sin bajar el original de 10 MB. */
const SCREEN = "c_limit,w_1600,h_1600/f_auto,q_auto:good";

/**
 * Imagen de la hoja.
 *
 * Pide una copia ligera; si Cloudinary no la sirve, prueba con el original, y
 * si tampoco carga deja en su lugar un hueco del mismo tamaño que explica qué
 * pasa, en vez de una imagen rota.
 */
export function PreviewImage({
  src,
  alt,
  style,
}: {
  src: string;
  alt: string;
  style: CSSProperties;
}) {
  const light = withCloudinaryTransformation(src, SCREEN);
  const [failed, setFailed] = useState({ src, step: 0 });
  const step = failed.src === src ? failed.step : 0;
  const missing = imageSourceProblem(src) !== null || step >= (light === src ? 1 : 2);

  if (missing)
    return (
      <div
        role="img"
        aria-label={`Imagen no disponible: ${alt || "sin descripción"}`}
        style={{
          ...style,
          border: "1px dashed #888",
          boxSizing: "border-box",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontStyle: "italic",
          fontSize: "9pt",
          lineHeight: "12pt",
          color: "#555",
        }}
      >
        Imagen no disponible{alt ? ` · ${alt}` : ""}
      </div>
    );

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={step}
      loading="lazy"
      decoding="async"
      src={step === 0 ? light : src}
      alt={alt}
      style={style}
      onError={() => setFailed({ src, step: step + 1 })}
    />
  );
}
