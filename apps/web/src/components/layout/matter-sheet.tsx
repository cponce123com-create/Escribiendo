"use client";
import type { MatterPreview } from "@/lib/layout/preview";
import { PaginatedPreview } from "./paginated-preview";

/** Escala solo la hoja ya compuesta; no vuelve a medir ni a maquetar. */
export function MatterSheet({
  preview,
  limit,
}: {
  preview: MatterPreview | null;
  /** Hojas que se dibujan; las demás se cuentan debajo. */
  limit?: number;
}) {
  if (!preview) {
    return (
      <p className="text-sm text-ink-muted">
        Aplica una maqueta y completa los datos del libro para ver la hoja.
      </p>
    );
  }

  const width = (preview.profile.pageWidthMm * 96) / 25.4;
  const hidden = limit === undefined ? 0 : Math.max(0, preview.pages.length - limit);
  const height = (preview.profile.pageHeightMm * 96) / 25.4;
  return (
    <div className={`${preview.garamond ? "preview-garamond " : ""}w-full`}>
      {preview.pages.slice(0, limit).map((page) => (
        <svg
          key={page.index}
          viewBox={`0 0 ${width} ${height}`}
          className="block w-full shadow-sm"
          role="img"
          aria-label={`Hoja compuesta, folio ${page.folio}`}
        >
          <foreignObject width={width} height={height}>
            <div>
              <PaginatedPreview
                eager
                pages={[page]}
                profile={preview.profile}
                typography={preview.typography}
              />
            </div>
          </foreignObject>
        </svg>
      ))}
      {hidden > 0 ? (
        <p className="mt-2 text-xs text-ink-muted">
          {hidden === 1 ? "Y una hoja más" : `Y ${hidden} hojas más`} en la vista previa del libro.
        </p>
      ) : null}
    </div>
  );
}
