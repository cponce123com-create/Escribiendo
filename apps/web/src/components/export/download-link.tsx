"use client";

import { useState } from "react";

/**
 * Descarga con un enlace normal, que gestiona el propio navegador o la app.
 *
 * Si el archivo ya no está en el disco temporal, el servidor lo compone otra
 * vez y la descarga tarda en empezar: por eso se avisa al pulsar.
 */
export function DownloadLink({
  href,
  label,
  className = "btn btn-primary",
}: {
  href: string;
  /** Nombre completo para lectores de pantalla cuando hay varios botones. */
  label?: string;
  className?: string;
}) {
  const [started, setStarted] = useState(false);

  return (
    <>
      <a className={className} href={href} aria-label={label} onClick={() => setStarted(true)}>
        Descargar
      </a>
      <span className="mt-2 block text-xs text-ink-muted" role="status">
        {started
          ? "Descarga pedida. Puede tardar un minuto en empezar; mírala en las notificaciones o en Descargas."
          : ""}
      </span>
    </>
  );
}
