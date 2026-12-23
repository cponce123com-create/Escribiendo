import { layoutChapters, listDesigns, readPreference } from "@/lib/layout/preferences";
import { editionTocDepth } from "@/lib/editorial/book-matter";
import { editionDesign } from "@/lib/layout/edition-merge";
import { EditionTocForm } from "@/components/layout/edition-toc-form";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EditionSelector } from "@/components/layout/edition-selector";
import { BookFlowNav } from "@/components/books/book-flow-nav";
import { ProfileList } from "@/components/layout/profile-list";
import { PageDecorationForm } from "@/components/layout/page-decoration-form";
import { decorationFromSettings } from "@/lib/layout/decoration";
import { requireSession } from "@/lib/auth/session";
import { canPerform } from "@/lib/books/permissions";
import { chapterSample, getBookHeading } from "@/lib/books/queries";
import { getBookEdition, listLayoutProfiles, listTemplates } from "@/lib/layout/profiles";
import { ensureSystemTemplates } from "@/lib/layout/templates";

export const metadata: Metadata = {
  title: "Maquetación",
};

interface BookLayoutPageProps {
  params: Promise<{ bookId: string }>;
  searchParams: Promise<{ aviso?: string }>;
}

const AVISOS: Record<string, string> = {
  creado: "Perfil de página guardado.",
  actualizado: "Perfil de página actualizado.",
};

export default async function BookLayoutPage({ params, searchParams }: BookLayoutPageProps) {
  const session = await requireSession();
  const { bookId } = await params;
  const { aviso } = await searchParams;

  const book = await getBookHeading(session, bookId);

  if (!book) {
    notFound();
  }

  // Las plantillas de sistema se instalan la primera vez que se abre la
  // maquetación; la operación es idempotente.
  await ensureSystemTemplates();

  const [profiles, templates, edition, sample, favorite, chapters, designs] = await Promise.all([
    listLayoutProfiles(session),
    listTemplates(session),
    getBookEdition(session, book.id),
    chapterSample(session, book.id),
    readPreference("favorite"),
    layoutChapters(book.id),
    listDesigns(),
  ]);

  const canManage = canPerform(session.workspace.role, "layout:manage");
  const mensaje = aviso ? (AVISOS[aviso] ?? null) : null;
  const currentProfile = edition?.profile ?? null;

  return (
    <div className="mx-auto min-w-0 max-w-[96rem] space-y-5 [overflow-wrap:anywhere]">
      <header className="space-y-3">
        <p className="eyebrow">
          <Link className="underline" href={`/books/${book.id}`}>
            {book.title}
          </Link>
        </p>
        <h1 className="font-serif text-[clamp(1.8rem,3.5vw,2.6rem)] leading-[1.05] text-ink">
          Maquetación
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-soft">
          El tamaño se aplica al PDF. El EPUB se adapta a la pantalla.
        </p>
      </header>

      <BookFlowNav userId={session.user.id} bookId={book.id} current="layout" />

      {mensaje ? (
        <p className="alert alert-success" role="status">
          {mensaje}
        </p>
      ) : null}

      {Object.values(decorationFromSettings(edition?.settings).pageMasters ?? {}).some(
        (m) =>
          (m.pageWidthMm && m.pageWidthMm !== currentProfile?.pageWidthMm) ||
          (m.pageHeightMm && m.pageHeightMm !== currentProfile?.pageHeightMm),
      ) && (
        <p role="status" className="panel p-4 text-sm">
          Hay páginas maestras con otro tamaño de corte. Revisa las medidas por sección en
          Numeración antes de imprimir.
        </p>
      )}
      <section className="panel p-4 sm:p-6" aria-label="plantilla del libro">
        <h2 className="mt-1.5 font-serif text-2xl text-ink">Elige una plantilla</h2>

        <div className="mt-5">
          {canManage ? (
            <EditionSelector
              sample={sample}
              chapters={chapters.filter((row) => row.type === "CHAPTER")}
              parts={chapters.filter((row) => row.type === "PART")}
              designs={designs}
              initial={editionDesign(edition, templates[0]?.id ?? "")}
              bookId={book.id}
              userId={session.user.id}
              accountFavorite={favorite ?? null}
              templates={templates.map(({ id, name, page, description, config, slug }) => ({
                slug,
                garamond: config.serifFace === "garamond",
                serifStrokeEm: config.serifStrokeEm ?? 0,
                body: config.typography.body,
                heading: config.typography.heading1,
                id,
                name,
                page,
                description,
              }))}
              profiles={profiles.map(({ typography: _typography, ...rest }) => rest)}
              profileId={currentProfile?.id}
            />
          ) : (
            <p className="text-sm leading-relaxed text-ink-muted">
              No tienes permisos para cambiar la maquetación de este estudio.
            </p>
          )}
        </div>

        {edition ? (
          <p className="mt-5 text-xs text-ink-muted">
            {edition.template
              ? `La edición actual usa la plantilla «${edition.template.name}»`
              : "La edición actual no tiene plantilla"}
            {currentProfile
              ? ` con página ${currentProfile.pageWidthMm} × ${currentProfile.pageHeightMm} mm y márgenes ${currentProfile.marginTopMm}/${currentProfile.marginBottomMm}/${currentProfile.marginInnerMm}/${currentProfile.marginOuterMm} mm.`
              : "."}
          </p>
        ) : (
          <p className="mt-5 text-xs text-ink-muted">
            Este libro todavía no tiene plantilla aplicada. Elige una para definir la geometría y la
            tipografía.
          </p>
        )}

        {!canManage && (
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {currentProfile && (
              <Link className="btn btn-secondary" href={`/books/${book.id}/preview`}>
                Ver la vista previa paginada
              </Link>
            )}
            <Link className="btn btn-secondary" href={`/books/${book.id}/export`}>
              Siguiente: exportar →
            </Link>
          </div>
        )}
      </section>
      <details className="panel space-y-4 p-4 sm:p-6">
        <summary className="cursor-pointer font-semibold">
          Preliminares, índice y capitulares
        </summary>
        <div className="flex flex-wrap gap-2">
          {chapters
            .filter((row) => row.type === "TITLE_PAGE")
            .slice(0, 2)
            .map((row, i) => (
              <Link
                className="btn btn-secondary"
                key={row.id}
                href={`/books/${book.id}/sections/${row.id}`}
              >
                {i ? "Portadilla editorial" : "Portada interior"}
              </Link>
            ))}
          <Link className="btn btn-secondary" href={`/books/${book.id}/edicion#drop-cap-title`}>
            Letra capitular
          </Link>
          <Link className="btn btn-secondary" href={`/books/${book.id}/edicion`}>
            Página legal e índice
          </Link>
        </div>
        {canManage && edition ? (
          <EditionTocForm
            bookId={book.id}
            depth={editionTocDepth(
              edition,
              chapters.some((chapter) => chapter.type === "PART" && chapter.showInToc),
            )}
            front={edition.tocIncludeFrontMatter}
            back={edition.tocIncludeBackMatter}
          />
        ) : null}
      </details>
      {canManage && edition && (
        <details className="panel space-y-4 p-4 sm:p-6">
          <summary className="cursor-pointer font-semibold">
            Numeración, encabezados y pies de página
          </summary>
          <PageDecorationForm
            bookId={book.id}
            decoration={decorationFromSettings(edition.settings)}
          />
        </details>
      )}
      <details className="panel p-4 sm:p-6">
        <summary className="cursor-pointer">
          <span className="meta-label">Ajustes avanzados</span>
          <h2 className="mt-1.5 font-serif text-xl text-ink">Perfiles de página</h2>
          <span className="mt-1 block text-sm leading-relaxed text-ink-muted">
            Personaliza las medidas, los márgenes y el sangrado.
          </span>
        </summary>

        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="max-w-xl text-sm leading-relaxed text-ink-muted">
              Para usar un perfil, selecciónalo en Tamaño de página y aplica la plantilla. Editar un
              perfil compartido afecta a todas las ediciones que lo usan.
            </p>
            {canManage ? (
              <Link className="btn btn-secondary" href={`/books/${book.id}/layout/profiles/new`}>
                Nuevo perfil
              </Link>
            ) : null}
          </div>

          <ProfileList
            bookId={book.id}
            profiles={profiles}
            activeProfileId={edition?.profile?.id ?? null}
          />
        </div>
      </details>
    </div>
  );
}
