import { preload } from "react-dom";

/** Adelanta las dos caras que usa casi cualquier página compuesta con Garamond. */
export function preloadGaramond(): void {
  for (const face of ["Regular", "Italic"]) {
    preload(`/fonts/garamond/CormorantGaramond-${face}.ttf`, {
      as: "font",
      type: "font/ttf",
      crossOrigin: "anonymous",
    });
  }
}
