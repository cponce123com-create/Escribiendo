import { EXPORT_ENGINE_VERSION } from "./engine-version";

/**
 * Enlaces de descarga.
 *
 * El botón apunta a una dirección fija que, al pulsarla, comprueba la sesión y
 * redirige a la descarga firmada. Así el botón no caduca, aunque la firma dure
 * minutos, y el teléfono recibe una descarga normal: las que se montan en
 * JavaScript con `blob:` no funcionan en la app ni en muchos navegadores móviles.
 */
export function exportDownloadPath(jobId: string): string {
  return `/api/exports/${jobId}`;
}

/** Motivos por los que una descarga no llegó a empezar. */
export const DOWNLOAD_PROBLEMS = {
  caducada: "El enlace había caducado. Pulsa «Descargar» otra vez.",
  limite: "Has hecho muchas descargas seguidas. Espera un poco antes de repetir.",
  ocupada: "Hay otra exportación en marcha. Espera a que termine y vuelve a intentarlo.",
  antigua: "Ese archivo es de una versión anterior y ya no se puede repetir. Genera uno nuevo.",
  error: "No se ha podido preparar el archivo. Vuelve a intentarlo o genera uno nuevo.",
} as const;

export type DownloadProblem = keyof typeof DOWNLOAD_PROBLEMS;

export function downloadProblemMessage(code: unknown): string | null {
  return typeof code === "string" && Object.hasOwn(DOWNLOAD_PROBLEMS, code)
    ? DOWNLOAD_PROBLEMS[code as DownloadProblem]
    : null;
}

/** Un trabajo de otra versión del motor daría un archivo distinto y se rechazaría. */
export function isRepeatableExport(options: unknown): boolean {
  const layout =
    options && typeof options === "object" && "layout" in options ? options.layout : null;

  return (
    layout !== null &&
    typeof layout === "object" &&
    "engine" in layout &&
    layout.engine === EXPORT_ENGINE_VERSION
  );
}

/** Añade la fecha de creación (hora de Perú) para no confundir versiones. */
export function datedFileName(fileName: string, createdAt: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Lima",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(createdAt)
      .map(({ type, value }) => [type, value]),
  );
  const stamp = `${parts.year}-${parts.month}-${parts.day}_${parts.hour}-${parts.minute}`;

  return fileName.replace(/(\.[a-z0-9]+)$/iu, `_${stamp}$1`);
}
