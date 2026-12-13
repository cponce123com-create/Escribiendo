import { previewWindow } from "@/lib/layout/studio";
import { PreviewScale } from "@/components/layout/preview-scale";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DiagnosticsPanel } from "@/components/layout/diagnostics-panel";
import { PaginatedPreview } from "@/components/layout/paginated-preview";
import { BookFlowNav } from "@/components/books/book-flow-nav";
import { requireSession } from "@/lib/auth/session";
import { getBook } from "@/lib/books/queries";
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

  const book = await getBook(session, bookId);

  if (!book) {
    notFound();
  }

  const preview = await buildPreview(session, book.id);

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
  const pageCount = pages.length + offset;
  const { current, last, start, end } = previewWindow(pageCount, (await searchParams).grupo);
  const visible = pages.slice(Math.max(0, start - offset), end - offset);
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
    <div className="mx-auto max-w-5xl space-y-8">
      <header className="space-y-3">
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
        <p className="max-w-2xl text-xs leading-relaxed text-ink-muted">
          {preview.realMetrics
            ? "La composición usa las métricas reales de la fuente que se incrusta en el PDF: los cortes de línea de esta vista previa son los mismos que los del archivo exportado."
            : "La composición se estima con un modelo de anchos medios de carácter, porque no se han podido cargar las fuentes: sirve para ver la estructura y detectar problemas, pero la paginación definitiva se calcula al exportar."}
        </p>
        <p className="text-xs leading-relaxed text-ink-muted">
          Inicial capitular:{" "}
          {preview.dropCaps ? `activada (${preview.dropCapLines} líneas)` : "desactivada"}.{" "}
          <Link className="underline" href={`/books/${book.id}/edicion`}>
            Configurar en Páginas de la edición
          </Link>
          .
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

      <section className="panel p-6" aria-label="diagnóstico de composición">
        <p className="meta-label">Diagnóstico</p>
        <h2 className="mt-1.5 font-serif text-2xl text-ink">Problemas de composición</h2>
        <div className="mt-5">
          <DiagnosticsPanel diagnostics={diagnostics} />
        </div>
      </section>

      {preview.outline.length > 0 ? (
        <section className="panel p-6" aria-label="índice">
          <p className="meta-label">Índice</p>
          <h2 className="mt-1.5 font-serif text-2xl text-ink">Secciones del libro</h2>
          <ol className="mt-5 space-y-2 text-sm text-ink-soft">
            {preview.outline.map((item) => (
              <li key={`${item.pageIndex}-${item.title}`} className="flex gap-4">
                <span className="w-10 shrink-0 text-right font-mono text-xs text-ink-muted">
                  {item.pageIndex + 1}
                </span>
                <Link
                  prefetch={false}
                  className="underline"
                  href={`?grupo=${Math.floor((item.pageIndex + 1) / 40) + 1}#hoja-${item.pageIndex + 1}`}
                >
                  {item.title}
                </Link>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-xs leading-relaxed text-ink-muted">
            Los números remiten a la página física de esta vista previa
            {preview.cover ? ", contando la portada" : ""}. El PDF exportado lleva los mismos
            marcadores y el EPUB reproduce esta jerarquía en su índice.
          </p>
        </section>
      ) : null}

      {controls}
      <PreviewScale
        first={start === 0}
        widthMm={pages.reduce(
          (max, p) => Math.max(max, p.frame?.pageWidthMm ?? 0),
          profile.pageWidthMm,
        )}
      >
        <PaginatedPreview
          pages={visible}
          coverOffset={offset}
          profile={profile}
          typography={preview.typography}
          cover={start === 0 ? preview.cover : null}
        />
      </PreviewScale>
      {controls}
    </div>
  );
}
