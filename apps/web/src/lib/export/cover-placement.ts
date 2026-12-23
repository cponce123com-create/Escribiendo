/**
 * Geometría de la portada dentro de la página.
 *
 * En pantalla, la portada se enseña entera y centrada sobre la hoja del
 * libro (`coverSheet`). Solo se recorta si la persona ha elegido un encuadre.
 * La cubierta impresa sí debe llenar su cara: usa `coverPlacement`, que escala
 * la imagen hasta cubrirla sin deformarla.
 */
export interface CoverPlacement {
  xMm: number;
  topMm: number;
  widthMm: number;
  heightMm: number;
}

export interface CoverCropGeometry {
  /** Centro horizontal, de 0 a 100. */
  x: number;
  /** Centro vertical, de 0 a 100. */
  y: number;
  /** Ampliación, de 1 a 3. */
  zoom: number;
}

const DEFAULT_CROP: CoverCropGeometry = { x: 50, y: 50, zoom: 1 };

/** Calcula el rectángulo que ocupa la portada dentro de la página. */
export function coverPlacement(
  pageWidthMm: number,
  pageHeightMm: number,
  imageWidthPx: number,
  imageHeightPx: number,
  crop: CoverCropGeometry = DEFAULT_CROP,
): CoverPlacement {
  const imageWidth = Math.max(1, imageWidthPx);
  const imageHeight = Math.max(1, imageHeightPx);
  const pageWidth = Math.max(1, pageWidthMm);
  const pageHeight = Math.max(1, pageHeightMm);
  const zoom = Math.min(3, Math.max(1, crop.zoom));
  // `cover`: la imagen cubre la página por el lado que más se estrecha.
  const baseScale =
    imageWidth / imageHeight > pageWidth / pageHeight
      ? pageHeight / imageHeight
      : pageWidth / imageWidth;
  const widthMm = imageWidth * baseScale * zoom;
  const heightMm = imageHeight * baseScale * zoom;
  const focusX = Math.min(100, Math.max(0, crop.x)) / 100;
  const focusY = Math.min(100, Math.max(0, crop.y)) / 100;

  return {
    // El punto focal de la imagen queda sobre el mismo punto de la página.
    xMm: focusX * (pageWidth - widthMm),
    topMm: focusY * (pageHeight - heightMm),
    widthMm,
    heightMm,
  };
}

export interface CoverSheet {
  widthMm: number;
  heightMm: number;
  image: CoverPlacement;
}

/** Nadie ha movido ni ampliado la imagen. */
export function isDefaultCrop(crop: CoverCropGeometry): boolean {
  return crop.x === DEFAULT_CROP.x && crop.y === DEFAULT_CROP.y && crop.zoom === DEFAULT_CROP.zoom;
}

/**
 * Hoja de portada del PDF digital y de la vista previa.
 *
 * Sin encuadre elegido, ajustar la imagen a la hoja sin perder el título ni
 * el nombre. Solo el espacio sobrante queda en blanco.
 */
export function coverSheet(
  pageWidthMm: number,
  pageHeightMm: number,
  imageWidthPx: number,
  imageHeightPx: number,
  crop: CoverCropGeometry = DEFAULT_CROP,
): CoverSheet {
  if (!isDefaultCrop(crop))
    return {
      widthMm: pageWidthMm,
      heightMm: pageHeightMm,
      image: coverPlacement(pageWidthMm, pageHeightMm, imageWidthPx, imageHeightPx, crop),
    };

  const ratio = Math.max(1, imageWidthPx) / Math.max(1, imageHeightPx);
  const widthMm = Math.min(pageWidthMm, pageHeightMm * ratio);
  const heightMm = widthMm / ratio;

  return {
    widthMm: pageWidthMm,
    heightMm: pageHeightMm,
    image: {
      xMm: (pageWidthMm - widthMm) / 2,
      topMm: (pageHeightMm - heightMm) / 2,
      widthMm,
      heightMm,
    },
  };
}
