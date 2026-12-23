"use client";

import { useState, type CSSProperties } from "react";
import { coverSheet } from "@/lib/export/cover-placement";
import { ChapterOrnament } from "./ornament";
import { PreviewImage } from "./preview-image";
import type { LayoutProfileSummary } from "@/lib/layout/profiles";
import type { PreviewCover, PreviewPage } from "@/lib/layout/preview";
import {
  baselineCorrectionPt,
  dropCapCorrectionPt,
  extractDropCapGrapheme,
  isHeadingKind,
  type InlineRun,
  type LaidOutBlock,
  type TypographyConfig,
} from "@escribiendo/editorial-engine";

/**
 * Vista previa paginada.
 *
 * Las páginas se dibujan a escala real: un milímetro del perfil es un
 * milímetro en pantalla, de modo que lo que se ve aquí es lo que saldrá en
 * papel. La composición no se recalcula en el navegador: se usan las líneas
 * que ya decidió el motor, para que la vista previa y el diagnóstico
 * hablen siempre de lo mismo.
 */

/** Píxeles por milímetro a 96 dpi, la resolución de referencia del CSS. */
const PX_PER_MM = 96 / 25.4;

/** El pie de cada hoja compensa el zoom: al 50 % no se podía leer. */
const SHEET_CAPTION =
  "text-center text-[length:calc(0.75rem/var(--sheet-zoom,1))] leading-normal text-ink-muted";

const FAMILIAS: Record<string, string> = {
  serif: 'var(--preview-serif, "Liberation Serif")',
  "sans-serif": '"Liberation Sans"',
  monospace: '"Liberation Mono"',
};

interface PaginatedPreviewProps {
  pages: PreviewPage[];
  serifStrokeEm?: number;
  profile: LayoutProfileSummary;
  typography: TypographyConfig;
  /** Portada que abre el archivo, si el libro tiene una. */
  cover?: PreviewCover | null;
  coverOffset?: number;
  eager?: boolean;
}

export function PaginatedPreview({
  pages,
  serifStrokeEm,
  profile,
  typography,
  cover = null,
  coverOffset,
  eager = false,
}: PaginatedPreviewProps) {
  const pageWidth = profile.pageWidthMm * PX_PER_MM;
  const pageHeight = profile.pageHeightMm * PX_PER_MM;
  // La portada es la página 1 del archivo: las páginas compuestas se numeran
  // a continuación, igual que en el PDF.
  const pageOffset = coverOffset ?? (cover ? 1 : 0);

  return (
    // PreviewScale monta las hojas después de medir el ancho en el cliente.
    // El contenedor del servidor no admite estilos en línea por la CSP.
    <div
      className="space-y-10"
      style={
        serifStrokeEm ? ({ "--preview-stroke": serifStrokeEm + "em" } as CSSProperties) : undefined
      }
    >
      {cover ? (
        <figure id="hoja-1" className="space-y-2">
          <CoverSheet cover={cover} profile={profile} />
          <figcaption className={SHEET_CAPTION}>Portada</figcaption>
        </figure>
      ) : null}
      {pages.map((page) => (
        <figure
          id={`hoja-${page.index + pageOffset}`}
          key={page.index}
          className="relative space-y-2"
        >
          {profile.bleedMm > 0 && (
            <span
              aria-hidden="true"
              data-proof-guide=""
              className="pointer-events-none absolute hidden z-[3] border border-dashed border-red-600"
              style={{
                left: -profile.bleedMm * PX_PER_MM,
                top: -profile.bleedMm * PX_PER_MM,
                width:
                  ((page.frame?.pageWidthMm ?? profile.pageWidthMm) + 2 * profile.bleedMm) *
                  PX_PER_MM,
                height:
                  ((page.frame?.pageHeightMm ?? profile.pageHeightMm) + 2 * profile.bleedMm) *
                  PX_PER_MM,
                margin: 0,
              }}
            />
          )}
          <PageSheet
            page={page}
            profile={profile}
            typography={typography}
            pageWidth={pageWidth}
            pageHeight={pageHeight}
            eager={eager}
            displayIndex={page.index + pageOffset}
          />
          <figcaption className={SHEET_CAPTION}>
            Página {page.index + pageOffset} · folio {page.folio} ·{" "}
            {page.side === "recto" ? "impar" : "par"}
            {page.blank ? " · en blanco" : ""}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

/**
 * Página de cubierta.
 *
 * Usa `coverSheet`, la misma geometría que el PDF digital: la portada se ve
 * entera salvo que la persona haya elegido un encuadre.
 */
function CoverSheet({ cover, profile }: { cover: PreviewCover; profile: LayoutProfileSummary }) {
  // El tamaño guardado puede faltar en portadas antiguas: se lee de la imagen.
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const width = natural?.width ?? cover.width ?? profile.pageWidthMm;
  const height = natural?.height ?? cover.height ?? profile.pageHeightMm;
  const sheet = coverSheet(profile.pageWidthMm, profile.pageHeightMm, width, height, cover.crop);

  return (
    <div
      // El borde va por fuera: por dentro taparía el filo de la portada.
      className="relative mx-auto overflow-hidden bg-white text-black shadow-sm outline outline-1 outline-ink/15 dark:bg-white"
      style={{
        width: `${sheet.widthMm * PX_PER_MM}px`,
        height: `${sheet.heightMm * PX_PER_MM}px`,
      }}
      aria-label="Portada"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={cover.url}
        alt={cover.alt}
        onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
          if (naturalWidth > 0 && naturalHeight > 0)
            setNatural({ width: naturalWidth, height: naturalHeight });
        }}
        style={{
          position: "absolute",
          maxWidth: "none",
          left: `${sheet.image.xMm * PX_PER_MM}px`,
          top: `${sheet.image.topMm * PX_PER_MM}px`,
          width: `${sheet.image.widthMm * PX_PER_MM}px`,
          height: `${sheet.image.heightMm * PX_PER_MM}px`,
        }}
      />
    </div>
  );
}

interface PageSheetProps {
  eager?: boolean;
  page: PreviewPage;
  profile: LayoutProfileSummary;
  typography: TypographyConfig;
  pageWidth: number;
  pageHeight: number;
  /** Número de página física, contando la portada. */
  displayIndex?: number;
}

function PageSheet({
  page,
  profile,
  typography,
  pageWidth,
  pageHeight,
  displayIndex = page.index,
  eager = false,
}: PageSheetProps) {
  const mirror = profile.mirrorMargins;
  const frame = page.frame;
  const pageWidthMm = frame?.pageWidthMm ?? profile.pageWidthMm;
  const pageHeightMm = frame?.pageHeightMm ?? profile.pageHeightMm;
  const marginTopMm = frame?.marginTopMm ?? profile.marginTopMm;
  const marginBottomMm = frame?.marginBottomMm ?? profile.marginBottomMm;
  const marginInnerMm = frame?.marginInnerMm ?? profile.marginInnerMm;
  const marginOuterMm = frame?.marginOuterMm ?? profile.marginOuterMm;
  const gutterMm = frame?.gutterMm ?? profile.gutterMm;
  const headerDistanceMm = frame?.headerDistanceMm ?? profile.headerDistanceMm;
  const footerDistanceMm = frame?.footerDistanceMm ?? profile.footerDistanceMm;
  const widthPx = frame ? pageWidthMm * PX_PER_MM : pageWidth;
  const heightPx = frame ? pageHeightMm * PX_PER_MM : pageHeight;
  // En una página impar (la derecha) el margen interior queda a la izquierda;
  // en una par, a la derecha.
  const innerOnLeft = mirror ? page.side === "recto" : true;

  const leftMarginMm = innerOnLeft ? marginInnerMm + gutterMm : marginOuterMm;
  const rightMarginMm = innerOnLeft ? marginOuterMm : marginInnerMm + gutterMm;

  const textWidthMm = pageWidthMm - leftMarginMm - rightMarginMm;

  return (
    <div
      className="relative overflow-hidden border border-ink/15 bg-white text-black shadow-sm dark:bg-white"
      style={{
        width: `${widthPx}px`,
        height: `${heightPx}px`,
        // En un libro largo, el navegador no dibuja las páginas que no se
        // ven: el tamaño se reserva para que el salto de página siga siendo
        // exacto.
        contentVisibility: eager ? "visible" : "auto",
        containIntrinsicSize: `${heightPx}px`,
        color: "#000000",
        fontKerning: "none",
        fontVariantLigatures: "none",
        fontSynthesis: "none",
        // Avances exactos de cada letra a cualquier zoom, sin redondear a píxeles.
        textRendering: "geometricPrecision",
      }}
      role="group"
      aria-label={`Página ${displayIndex}`}
    >
      <span
        data-proof-guide=""
        aria-hidden="true"
        className="pointer-events-none absolute hidden z-[3] border border-dashed border-teal-600"
        style={{
          inset: [marginTopMm, rightMarginMm, marginBottomMm, leftMarginMm]
            .map((v) => v * PX_PER_MM + "px")
            .join(" "),
        }}
      />
      {(page.marginBoxes ?? []).map((box) => {
        const pageFolio =
          box.position === "bottom-center" &&
          box.text === page.folioLabel &&
          box.align === "center";
        const isTop = box.position.startsWith("top");
        const isCorner = box.position.endsWith("-corner");
        const isLeftCorner =
          box.position.startsWith("top-left") || box.position.startsWith("bottom-left");
        const boxLeftMm = pageFolio
          ? 0
          : isCorner
            ? isLeftCorner
              ? 0
              : pageWidthMm - rightMarginMm
            : leftMarginMm;
        const boxWidthMm = pageFolio
          ? pageWidthMm
          : isCorner
            ? isLeftCorner
              ? leftMarginMm
              : rightMarginMm
            : textWidthMm;
        const fontSizePt = isTop ? 8 : pageFolio ? 10 : 9;
        const lineMm = (fontSizePt * 25.4) / 72;

        return (
          <div
            key={box.position}
            data-page-margin-box={box.position}
            data-page-running-head={box.position === "top-center" ? "" : undefined}
            className="absolute tabular-nums"
            style={{
              top: `${
                (isTop
                  ? headerDistanceMm + 2.5 - lineMm * 0.8
                  : pageHeightMm - Math.max(footerDistanceMm, 4) - lineMm * 0.8) * PX_PER_MM
              }px`,
              left: `${boxLeftMm * PX_PER_MM}px`,
              width: `${boxWidthMm * PX_PER_MM}px`,
              textAlign: box.align,
              fontSize: `${fontSizePt}pt`,
              lineHeight: `${fontSizePt}pt`,
              fontFamily: FAMILIAS[typography.body.fontFamily],
              color: "#000000",
              fontKerning: "none",
              fontVariantLigatures: "none",
              fontSynthesis: "none",
            }}
          >
            <span
              style={{
                position: "relative",
                top: `${baselineCorrectionPt(
                  typography.body.fontFamily,
                  fontSizePt,
                  fontSizePt,
                )}pt`,
              }}
            >
              {box.text}
            </span>
          </div>
        );
      })}

      {(page.marginNotes ?? []).map((note, index) => {
        const noteWidthMm = Math.max(16, marginOuterMm - 4);
        const noteX = page.side === "recto" ? pageWidthMm - marginOuterMm + 2 : 2;

        return (
          <div
            key={`margin-note-${index}`}
            data-page-margin-note
            className="absolute"
            style={{
              top: `${(marginTopMm + note.yMm) * PX_PER_MM}px`,
              left: `${noteX * PX_PER_MM}px`,
              width: `${noteWidthMm * PX_PER_MM}px`,
              fontSize: "8pt",
              lineHeight: 1.25,
              fontFamily: FAMILIAS[typography.body.fontFamily],
              color: "#000000",
              whiteSpace: "pre-line",
            }}
          >
            {note.lines.join("\n")}
          </div>
        );
      })}

      {page.blank ? null : (
        <div
          data-page-text
          className="absolute"
          style={{
            top: `${marginTopMm * PX_PER_MM}px`,
            left: `${leftMarginMm * PX_PER_MM}px`,
            width: `${textWidthMm * PX_PER_MM}px`,
          }}
        >
          {page.blocks.map((block, blockIndex) => (
            <PreviewBlock
              key={`${block.id}-${page.index}`}
              block={block}
              drawnLines={page.drawnLines.filter((drawing) => drawing.blockIndex === blockIndex)}
            />
          ))}
        </div>
      )}

      {page.footnotes.length > 0 ? (
        <FootnoteArea
          page={page}
          typography={typography}
          topMm={pageHeightMm - marginBottomMm - page.footnotesHeightMm}
          leftMm={leftMarginMm}
          widthMm={textWidthMm}
        />
      ) : null}
    </div>
  );
}

interface FootnoteAreaProps {
  page: PreviewPage;
  typography: TypographyConfig;
  topMm: number;
  leftMm: number;
  widthMm: number;
}

function FootnoteArea({ page, typography, topMm, leftMm, widthMm }: FootnoteAreaProps) {
  const fontSizePt = typography.body.fontSizePt * 0.78;
  const lineHeightPt = fontSizePt * 1.3;
  const family = typography.body.fontFamily;

  return (
    <div
      className="absolute text-ink"
      aria-label="Notas al pie"
      style={{
        top: `${topMm * PX_PER_MM}px`,
        left: `${leftMm * PX_PER_MM}px`,
        width: `${widthMm * PX_PER_MM}px`,
        paddingTop: `${3 * PX_PER_MM}px`,
        fontFamily: FAMILIAS[typography.body.fontFamily] ?? FAMILIAS.serif,
        fontSize: `${fontSizePt}pt`,
        lineHeight: `${lineHeightPt}pt`,
        color: "#000000",
        WebkitTextStrokeWidth:
          fontSizePt > 10 && family === "serif" ? "var(--preview-stroke, 0px)" : undefined,
        fontKerning: "none",
        fontVariantLigatures: "none",
        fontSynthesis: "none",
      }}
    >
      <div
        aria-hidden="true"
        style={{
          width: "35%",
          borderTop: "0.5px solid #777",
          position: "absolute",
          top: `${1 * PX_PER_MM}px`,
        }}
      />
      {page.footnotes.map((note) => (
        <div key={note.id} style={{ marginBottom: `${1.5 * PX_PER_MM}px` }}>
          {note.lines.map((line, index) => (
            <div
              key={`${note.id}-${index}`}
              style={{ height: `${lineHeightPt}pt`, whiteSpace: "nowrap" }}
            >
              <span
                style={{
                  position: "relative",
                  top: `${baselineCorrectionPt(family, fontSizePt, lineHeightPt)}pt`,
                }}
              >
                {line}
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function PreviewBlock({
  block,
  drawnLines,
}: {
  block: LaidOutBlock;
  drawnLines: Array<{
    lineIndex: number;
    leftMm: number;
    widthMm: number;
    wordSpacingPt: number;
    justifiedMm?: number;
  }>;
}) {
  const { style } = block;
  const lineHeight = style.fontSizePt * style.lineHeight;
  // La hoja de estilos hace de cada imagen un bloque: `text-align` no la mueve.
  // Con márgenes queda donde la pone el PDF.
  const alignment = block.image?.alignment ?? "center";
  const imageMargins: CSSProperties = {
    marginLeft: alignment === "left" ? 0 : "auto",
    marginRight: alignment === "right" ? 0 : "auto",
  };
  const firstLine = block.lines[0];
  const firstLineSegments: InlineRun[] = firstLine
    ? firstLine.segments && firstLine.segments.length > 0
      ? firstLine.segments
      : [{ text: firstLine.text }]
    : [];
  const dropCap =
    block.dropCapCharacter && firstLineSegments.length > 0
      ? extractDropCapGrapheme(firstLineSegments, block.dropCapCharacter)
      : null;

  return (
    <div
      data-block-kind={block.kind}
      style={{
        position: "relative",
        fontFamily: FAMILIAS[style.fontFamily] ?? FAMILIAS.serif,
        fontSize: `${style.fontSizePt}pt`,
        lineHeight: `${lineHeight}pt`,
        letterSpacing: `${style.letterSpacingPt}pt`,
        textAlign: "left",
        textTransform: style.uppercase ? "uppercase" : undefined,
        fontVariantCaps: style.smallCaps ? "small-caps" : undefined,
        paddingTop: `${block.spaceBeforeMm * PX_PER_MM}px`,
        paddingBottom: `${block.spaceAfterMm * PX_PER_MM}px`,
        color: "#000000",
        fontWeight: isHeadingKind(block.kind) ? 700 : undefined,
        WebkitTextStrokeWidth:
          style.fontSizePt > 10 && style.fontFamily === "serif" && !isHeadingKind(block.kind)
            ? "var(--preview-stroke, 0px)"
            : undefined,
        fontKerning: "none",
        fontVariantLigatures: "none",
        fontSynthesis: "none",
        fontStyle: block.kind === "blockquote" ? "italic" : undefined,
      }}
    >
      {block.ornament && <ChapterOrnament kind={block.ornament} top={block.spaceBeforeMm - 10} />}
      {dropCap?.removed ? (
        // La inicial se dibuja aparte, como en el PDF: el texto de la primera
        // línea ya no la contiene y las tres primeras líneas están sangradas
        // por el motor para dejarle el hueco.
        <span
          aria-hidden="true"
          style={{
            position: "absolute",
            left: 0,
            top: `calc(${dropCapCorrectionPt(style.fontFamily, style.fontSizePt, lineHeight, block.dropCapLines ?? 3)}pt + ${block.spaceBeforeMm * PX_PER_MM}px)`,
            fontSize: `${block.dropCapSizePt ?? style.fontSizePt * 3}pt`,
            lineHeight: `${lineHeight}pt`,
            fontFamily: FAMILIAS[style.fontFamily] ?? FAMILIAS.serif,
            fontWeight: isHeadingKind(block.kind) ? 700 : undefined,
            textTransform: style.uppercase ? "uppercase" : undefined,
            fontVariantCaps: style.smallCaps ? "small-caps" : undefined,
            color: "#000000",
            fontKerning: "none",
            fontVariantLigatures: "none",
            fontSynthesis: "none",
          }}
        >
          {block.dropCapCharacter}
        </span>
      ) : null}
      {block.kind === "rule" ? (
        <div style={{ textAlign: "center", whiteSpace: "pre" }}>{block.sceneMark ?? "* * *"}</div>
      ) : block.kind === "image" ? (
        <figure style={{ margin: 0 }}>
          {block.image?.src ? (
            /*
             * La vista previa es un lienzo de impresión: la imagen se dibuja
             * con su tamaño exacto en milímetros y con su alineación, como en
             * el PDF. El optimizador de imágenes de Next redimensionaría y
             * recortaría, que aquí no es lo que se quiere.
             */
            <PreviewImage
              src={block.image.src}
              alt={block.image.alt ?? ""}
              style={{
                width: block.imageLayout ? `${block.imageLayout.widthMm * PX_PER_MM}px` : "100%",
                height: block.imageLayout ? `${block.imageLayout.heightMm * PX_PER_MM}px` : "auto",
                objectFit: "contain",
                ...imageMargins,
              }}
            />
          ) : (
            <div
              style={{
                width: block.imageLayout ? `${block.imageLayout.widthMm * PX_PER_MM}px` : "100%",
                height: block.imageLayout ? `${block.imageLayout.heightMm * PX_PER_MM}px` : "auto",
                border: "1px dashed var(--color-ink-muted, #888)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontStyle: "italic",
                opacity: 0.7,
                ...imageMargins,
              }}
            >
              {block.image?.alt ?? "Imagen"}
            </div>
          )}
          {block.imageLayout && block.imageLayout.captionLines.length > 0 ? (
            <figcaption
              style={{
                fontSize: `${block.imageLayout.captionFontSizePt}pt`,
                lineHeight: `${block.imageLayout.captionLineHeightMm * PX_PER_MM}px`,
                marginTop: `${block.imageLayout.captionGapMm * PX_PER_MM}px`,
                fontStyle: "italic",
                textAlign: "center",
              }}
            >
              {block.imageLayout.captionLines.join(" ")}
            </figcaption>
          ) : null}
        </figure>
      ) : (
        block.lines.map((line, index) => {
          const placement = drawnLines[index];
          if (line.tableStrip) {
            const { values, first, last } = line.tableStrip;
            return (
              <div
                key={index}
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(" + values.length + ",minmax(0,1fr))",
                  height: lineHeight + "pt",
                  lineHeight: lineHeight + "pt",
                  borderTop: first || index === 0 ? "0.4pt solid" : undefined,
                  borderBottom:
                    last || index === block.lines.length - 1 ? "0.4pt solid" : undefined,
                  borderRight: "0.4pt solid",
                  textAlign: "left",
                  textIndent: 0,
                }}
              >
                {values.map((value, i) => (
                  <span
                    key={i}
                    style={{
                      borderLeft: "0.4pt solid",
                      paddingLeft: PX_PER_MM,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {value}
                  </span>
                ))}
              </div>
            );
          }
          // El motor reserva el hueco de la inicial pero deja la letra en el
          // texto; aquí se quita exactamente el grafema que se dibuja aparte,
          // conservando comillas, rayas y signos de apertura.
          const segments: InlineRun[] =
            index === 0 && dropCap
              ? dropCap.segments
              : line.segments && line.segments.length > 0
                ? line.segments
                : [{ text: line.text }];

          // El navegador reparte el espacio hasta el margen exacto. Así el borde
          // derecho queda parejo aunque el sistema redondee el ancho de las
          // letras, como hace Windows. La primera línea con capitular conserva
          // el reparto del motor, que cuenta con la letra grande.
          const justified = index === 0 && dropCap?.removed ? undefined : placement?.justifiedMm;

          return (
            <div
              key={`${block.id}-${index}`}
              style={{
                height: `${lineHeight}pt`,
                lineHeight: `${lineHeight}pt`,
                whiteSpace: "nowrap",
                textAlign: justified ? "justify" : "left",
                textAlignLast: justified ? "justify" : undefined,
                position: "relative",
                left: `${(placement?.leftMm ?? 0) * PX_PER_MM}px`,
                width: `${(justified ?? placement?.widthMm ?? 0) * PX_PER_MM}px`,
                wordSpacing: justified ? undefined : `${placement?.wordSpacingPt ?? 0}pt`,
              }}
            >
              <span
                style={{
                  position: "relative",
                  top: `${baselineCorrectionPt(style.fontFamily, style.fontSizePt, lineHeight)}pt`,
                }}
              >
                {segments.map((segment, segmentIndex) => {
                  const text = segment.text;

                  if (text.length === 0) {
                    return null;
                  }

                  const marks = segment.marks;

                  if (!marks) {
                    return <span key={segmentIndex}>{text}</span>;
                  }

                  const decorations = [
                    marks.underline ? "underline" : null,
                    marks.strike ? "line-through" : null,
                  ].filter(Boolean);

                  return (
                    <span
                      key={segmentIndex}
                      title={
                        segment.footnote
                          ? `Nota ${segment.footnote.number}: ${segment.footnote.note}`
                          : undefined
                      }
                      style={{
                        fontWeight: marks.bold ? 700 : undefined,
                        WebkitTextStrokeWidth: marks.bold || marks.code ? 0 : undefined,
                        fontStyle: marks.italic ? "italic" : undefined,
                        textDecoration: decorations.length > 0 ? decorations.join(" ") : undefined,
                        position: marks.superscript || marks.subscript ? "relative" : undefined,
                        top: marks.superscript
                          ? `${-style.fontSizePt * 0.38}pt`
                          : marks.subscript
                            ? `${style.fontSizePt * 0.18}pt`
                            : undefined,
                        lineHeight: marks.superscript || marks.subscript ? 0 : undefined,
                        fontSize: marks.superscript || marks.subscript ? "0.72em" : undefined,
                        fontFamily: marks.code ? FAMILIAS.monospace : undefined,
                        ...(marks.link ? { textDecoration: "underline" } : {}),
                      }}
                    >
                      {text}
                    </span>
                  );
                })}
              </span>
              {line.toc ? (
                <>
                  {line.toc.leaderStartMm !== null && line.toc.leaderEndMm !== null ? (
                    <span
                      aria-hidden="true"
                      style={{
                        position: "absolute",
                        left: `${line.toc.leaderStartMm * PX_PER_MM}px`,
                        width: `${(line.toc.leaderEndMm - line.toc.leaderStartMm) * PX_PER_MM}px`,
                        top: "0.62em",
                        height: "0.5pt",
                        // El mismo trazo que el PDF: puntos de 0,5 mm cada 1,6 mm.
                        background: line.toc.dotted
                          ? `repeating-linear-gradient(to right, #000 0 ${0.5 * PX_PER_MM}px, transparent ${0.5 * PX_PER_MM}px ${1.6 * PX_PER_MM}px)`
                          : "#000",
                      }}
                    />
                  ) : null}
                  <span
                    style={{
                      position: "absolute",
                      left: `${line.toc.xMm * PX_PER_MM}px`,
                      top: 0,
                    }}
                  >
                    {line.toc.text}
                  </span>
                </>
              ) : null}
            </div>
          );
        })
      )}
    </div>
  );
}
