import { previewWindow, previewGroup } from "@/lib/layout/studio";
import { PreviewScale } from "@/components/layout/preview-scale";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DiagnosticsPanel } from "@/components/layout/diagnostics-panel";
import { PaginatedPreview } from "@/components/layout/paginated-preview";
import { BookFlowNav } from "@/components/books/book-flow-nav";
import { requireSession } from "@/lib/auth/session";
import { getBookHeading } from "@/lib/books/queries";
import { buildPreview } from "@/lib/layout/preview";
import { formatNumber } from "@/lib/ui/format";

export const metadata: Metadata = {
  title: "Vista previa paginada",
};

interface BookPreviewPageProps {
  searchParams: Promise<{ grupo?: string }>;
  params: Promise<{ bookId: string }>;
}

export default async function BookPreviewPage({ params, searchParams }: BookPreviewPageProps) {
  const session = await requireSession();
  const { bookId } = await params;

  const book = await getBookHeading(session, bookId);

  if (!book) {
    notFound();
  }

  const group = (await searchParams).grupo ?? "1";
  const preview = await buildPreview(session, book.id, { group, bookTitle: book.title });

  if (!preview) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <BookFlowNav bookId={book.id} current="preview" />
        <h1 className="font-serif text-3xl text-ink">Todavía no hay maqueta</h1>
        <p className="text-sm leading-relaxed text-ink-soft">
          Para ver la vista previa paginada hace falta elegir una plantilla en la maquetación. La
          plantilla define el tamaño de la hoja, los márgenes y la tipografía.
        </p>
        <Link className="btn btn-secondary" href={`/books/${book.id}/layout`}>
          Ir a la maquetación
        </Link>
      </div>
    );
  }

  const { pages, diagnostics, profile, template } = preview;
  const offset = preview.cover ? 1 : 0;
  const pageCount = preview.pageCount;
  const { current, last, start, end } = previewWindow(pageCount, group);

  const controls =
    last > 1 ? (
      <div className="flex flex-wrap items-center justify-between gap-3">
        {current > 1 && (
          <Link
            className="btn btn-secondary"
            prefetch={false}
            href={`?grupo=${current - 1}#lectura`}
          >
            ← Anteriores
          </Link>
        )}
        <span className="text-sm">
          Páginas {start + 1}–{end} de {pageCount}
        </span>
        {current < last && (
          <Link
            className="btn btn-secondary"
            prefetch={false}
            href={`?grupo=${current + 1}#lectura`}
          >
            Siguientes →
          </Link>
        )}
      </div>
    ) : null;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <header className="space-y-2">
        <p className="eyebrow">
          <Link className="underline" href={`/books/${book.id}`}>
            {book.title}
          </Link>
        </p>
        <h1 className="font-serif text-[clamp(1.8rem,3.5vw,2.6rem)] leading-[1.05] text-ink">
          Vista previa paginada
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-soft">
          {pageCount} {pageCount === 1 ? "página" : "páginas"}
          {preview.cover ? " (portada incluida)" : ""}
          {template ? ` con la plantilla «${template.name}»` : ` con el perfil «${profile.name}»`} (
          {profile.pageWidthMm} × {profile.pageHeightMm} mm) y {formatNumber(preview.wordCount)}{" "}
          palabras en {preview.sectionCount} {preview.sectionCount === 1 ? "sección" : "secciones"}.
        </p>
        <p className="text-xs text-ink-muted">
          {preview.realMetrics
            ? "Composición con métricas reales de la fuente del PDF."
            : "Vista aproximada. Las fuentes del PDF no están disponibles."}{" "}
          <Link className="underline" href={`/books/${book.id}/edicion`}>
            Inicial capitular {preview.dropCaps ? "activada" : "desactivada"}
          </Link>
        </p>
        <div className="flex flex-wrap gap-2 pt-2">
          <Link className="btn btn-secondary" href={`/books/${book.id}/layout`}>
            Ajustar maquetación
          </Link>
          <Link className="btn btn-primary" href={`/books/${book.id}/export`}>
            Siguiente: exportar →
          </Link>
        </div>
      </header>

      <BookFlowNav bookId={book.id} current="preview" />

      <section className="panel px-4 py-3" aria-label="diagnóstico de composición">
        <DiagnosticsPanel diagnostics={diagnostics} />
      </section>

      {preview.outline.length > 0 ? (
        <section className="panel px-4 py-3" aria-label="índice">
          <details>
            <summary className="cursor-pointer font-semibold text-sm">
              Índice · {preview.outline.length} secciones
            </summary>
            <ol className="mt-5 space-y-2 text-sm text-ink-soft">
              {preview.outline.map((item) => (
                <li key={`${item.pageIndex}-${item.title}`} className="flex gap-4">
                  <span className="w-10 shrink-0 text-right font-mono text-xs text-ink-muted">
                    {item.pageIndex + 1}
                  </span>
                  <Link
                    prefetch={false}
                    className="underline"
                    href={`${previewGroup(item.pageIndex + 1) === current ? "" : "?grupo=" + previewGroup(item.pageIndex + 1)}#hoja-${item.pageIndex + 1}`}
                  >
                    {item.title}
                  </Link>
                </li>
              ))}
            </ol>
          </details>
        </section>
      ) : null}

      {controls}
      <div className={template?.config.serifFace === "garamond" ? "preview-garamond" : undefined}>
        <PreviewScale
          start={start}
          count={pageCount}
          thumbnails={
            <>
              {preview.cover && start === 0 && (
                <a className="shrink-0 p-2 text-xs underline" href="#hoja-1">
                  Portada
                </a>
              )}
              {pages.map((page) => {
                const n = page.index + offset;
                const frame = page.frame ?? profile;
                const left =
                  profile.mirrorMargins && page.side === "verso"
                    ? frame.marginOuterMm
                    : frame.marginInnerMm + frame.gutterMm;
                return (
                  <a
                    key={n}
                    aria-label={"Página " + n}
                    className="shrink-0 text-center text-xs"
                    href={"#hoja-" + n}
                  >
                    <svg
                      aria-hidden="true"
                      className="w-14 mx-auto bg-white border border-line hover:border-accent"
                      viewBox={`0 0 ${frame.pageWidthMm} ${frame.pageHeightMm}`}
                    >
                      <path
                        stroke="#47585a"
                        strokeWidth="1.4"
                        d={page.drawnLines
                          .map(
                            (line) => `M${left + line.leftMm} ${line.baselineMm}h${line.widthMm}`,
                          )
                          .join(" ")}
                      />
                      {page.blocks.some((b) => b.image) && (
                        <rect x="28%" y="25%" width="44%" height="28%" fill="#8ba5a1" />
                      )}
                    </svg>
                    {n}
                  </a>
                );
              })}
            </>
          }
          first={start === 0}
          widthMm={pages.reduce(
            (max, p) => Math.max(max, p.frame?.pageWidthMm ?? 0),
            profile.pageWidthMm,
          )}
        >
          <PaginatedPreview
            pages={pages}
            coverOffset={offset}
            profile={profile}
            typography={preview.typography}
            serifStrokeEm={template?.config.serifStrokeEm}
            cover={start === 0 ? preview.cover : null}
          />
        </PreviewScale>
      </div>
      {controls}
    </div>
  );
}
