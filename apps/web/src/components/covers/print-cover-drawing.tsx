"use client";
import { useId } from "react";
import type { CoverDrawing } from "@/lib/covers/print-cover-data";

const POINT_MM = 25.4 / 72;
const FAMILIES = {
  serif: 'var(--preview-serif, "Liberation Serif")',
  "sans-serif": '"Liberation Sans"',
  monospace: '"Liberation Mono"',
} as const;

const paint = (color: readonly [number, number, number] | undefined): string =>
  `rgb(${(color ?? [0, 0, 0]).map((channel) => Math.round(channel * 255)).join(" ")})`;

/**
 * La cubierta tal como sale en el PDF: dibuja la misma página que compone el
 * motor, con el corte y los dobleces marcados encima.
 */
export function PrintCoverDrawing({
  drawing,
  pictures,
  garamond,
}: {
  drawing: CoverDrawing;
  pictures: { front: string | null; logo: string | null; photo: string | null };
  garamond: boolean;
}) {
  const id = useId();
  const { widthMm, heightMm, bleedMm, trimWidthMm, spineMm, flapMm } = drawing;
  const folds = [
    ...(flapMm > 0 ? [flapMm, widthMm - flapMm] : []),
    flapMm + trimWidthMm,
    flapMm + trimWidthMm + spineMm,
  ];
  const rects = (fills: CoverDrawing["fills"]) =>
    fills?.map((fill, index) => (
      <rect
        key={index}
        x={fill.xMm}
        y={fill.topMm}
        width={fill.widthMm}
        height={fill.heightMm}
        fill={paint(fill.color)}
      />
    ));

  return (
    <svg
      viewBox={`${-bleedMm} ${-bleedMm} ${widthMm + bleedMm * 2} ${heightMm + bleedMm * 2}`}
      className={`block w-full border border-line ${garamond ? "preview-garamond" : ""}`}
      role="img"
      aria-label="Muestra de la cubierta: contraportada, lomo y portada"
    >
      {rects(drawing.fills)}
      {drawing.images.map((image, index) => {
        const href = pictures[image.role];
        const box = image.clip ?? image;
        return (
          <g key={index}>
            <clipPath id={`${id}-${index}`}>
              <rect x={box.xMm} y={box.topMm} width={box.widthMm} height={box.heightMm} />
            </clipPath>
            {href ? (
              <image
                href={href}
                x={image.xMm}
                y={image.topMm}
                width={image.widthMm}
                height={image.heightMm}
                preserveAspectRatio="none"
                clipPath={`url(#${id}-${index})`}
              />
            ) : (
              <rect
                x={box.xMm}
                y={box.topMm}
                width={box.widthMm}
                height={box.heightMm}
                fill="#d4d4d4"
              />
            )}
          </g>
        );
      })}
      {rects(drawing.overlayFills)}
      {drawing.runs.map((run, index) => (
        <text
          key={index}
          transform={`translate(${run.xMm} ${run.baselineMm})${run.sideways ? " rotate(90)" : ""}`}
          fontFamily={FAMILIES[run.family ?? "serif"]}
          fontSize={run.sizePt * POINT_MM}
          fontWeight={run.font === "bold" ? 700 : 400}
          fontStyle={run.font === "italic" ? "italic" : "normal"}
          fill={paint(run.color)}
        >
          {run.text}
        </text>
      ))}
      <g aria-hidden="true" fill="none" stroke="#7a7a7a" strokeWidth={0.4} strokeDasharray="2 1.6">
        <rect width={widthMm} height={heightMm} />
        {/* El recuadro del código es blanco: sobre papel blanco no se vería. */}
        {drawing.overlayFills?.[0] ? (
          <rect
            x={drawing.overlayFills[0].xMm}
            y={drawing.overlayFills[0].topMm}
            width={drawing.overlayFills[0].widthMm}
            height={drawing.overlayFills[0].heightMm}
          />
        ) : null}
        {folds.map((x) => (
          <path key={x} d={`M${x} 0V${heightMm}`} />
        ))}
      </g>
    </svg>
  );
}
