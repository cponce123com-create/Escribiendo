import Link from "next/link";
import { analyzeBookEditorially } from "@/lib/books/editorial-analysis";
import { loadNarrativeContinuity } from "@/lib/books/narrative-continuity";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { getBook, getSectionTree } from "@/lib/books/queries";
import { flattenSectionTree } from "@/lib/books/section-tree";
import { laboratoryTools } from "@/lib/books/laboratory-navigation";
import { prisma } from "@/lib/db";
import { canPerform } from "@/lib/books/permissions";
import { SimpleReview } from "@/components/books/simple-review";
import { isAdvancedMode } from "@/lib/studio-mode/cookie";
import { BookFlowNav } from "@/components/books/book-flow-nav";

export const metadata = { title: "Revisar mi libro" };
const REVIEWABLE_TYPES = [
  "CHAPTER",
  "SUBCHAPTER",
  "PROLOGUE",
  "INTRODUCTION",
  "INTERLUDE",
  "EPILOGUE",
];

export default async function LaboratoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ bookId: string }>;
  searchParams?: Promise<{ resumen?: string }>;
}) {
  const session = await requireSession();
  const { bookId } = await params;
  const book = await getBook(session, bookId);
  if (!book) notFound();
  if (!(await isAdvancedMode())) {
    const chapters = flattenSectionTree(await getSectionTree(session, bookId))
      .filter((node) => REVIEWABLE_TYPES.includes(node.type))
      .map(({ id, title }) => ({ id, title }));
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="space-y-2">
          <p className="eyebrow">
            <Link className="underline" href={`/books/${bookId}`}>
              {book.title}
            </Link>
          </p>
          <h1 className="font-serif text-3xl text-ink sm:text-4xl">Revisar mi libro</h1>
          <p className="max-w-3xl text-sm leading-relaxed text-ink-soft">
            Tres pasadas antes de maquetar. Nada se cambia sin que tú lo decidas.
          </p>
        </header>
        <BookFlowNav bookId={bookId} current="edit" />
        <SimpleReview
          bookId={bookId}
          sections={chapters}
          canShare={canPerform(session.workspace.role, "export:create")}
        />
        <Link className="btn btn-primary" href={`/books/${bookId}/layout`}>
          Siguiente: maquetación →
        </Link>
      </div>
    );
  }
  const [tree, characterCount] = await Promise.all([
    getSectionTree(session, bookId),
    prisma.storyCharacter.count({
      where: { bookId, workspaceId: session.workspace.id, deletedAt: null },
    }),
  ]);
  const sections = flattenSectionTree(tree);
  const first = sections.find((node) => REVIEWABLE_TYPES.includes(node.type));
  const tools = laboratoryTools(bookId, first?.id);
  const groups = [
    { title: "Corrección y estilo", ids: ["ortografia", "estilo", "repeticiones", "legibilidad"] },
    { title: "Narración y estructura", ids: ["ritmo", "dialogos", "estructura"] },
    { title: "Personajes y continuidad", ids: ["personajes", "inconsistencias", "cronologia"] },
  ];
  const showSummary = (await searchParams)?.resumen === "1";
  const [analysis, continuity] = showSummary
    ? await Promise.all([
        analyzeBookEditorially(session, bookId),
        loadNarrativeContinuity(session, bookId),
      ])
    : [null, null];
  const format = (value: number) => new Intl.NumberFormat("es-ES").format(value);
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <Link className="btn btn-ghost btn-sm" href={`/books/${bookId}`}>
        ← Volver al libro
      </Link>
      <header className="panel space-y-3 p-6 sm:p-8">
        <p className="eyebrow">{book.title}</p>
        <h1 className="font-serif text-3xl text-ink sm:text-4xl">Laboratorio Editorial</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-ink-soft">
          Análisis local. Tú decides qué cambios aplicar.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link className="btn btn-primary" prefetch={false} href={`/books/${bookId}/analysis`}>
            Analizar manuscrito
          </Link>
          <Link
            className="btn btn-secondary"
            prefetch={false}
            href={`/books/${bookId}/analysis#analysis-options`}
          >
            Elegir capítulo y reglas
          </Link>
        </div>
      </header>
      <BookFlowNav bookId={bookId} current="edit" />
      <Link className="btn btn-primary" href={`/books/${bookId}/layout`}>
        Siguiente: maquetación →
      </Link>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Resumen del manuscrito">
        {[
          ["Palabras guardadas", book.wordCount],
          ["Capítulos", sections.filter((node) => node.type === "CHAPTER").length],
          ["Secciones", sections.length],
          ["Personajes registrados", characterCount],
        ].map(([label, value]) => (
          <div key={String(label)} className="panel p-4">
            <dt className="meta-label">{label}</dt>
            <dd className="mt-2 font-serif text-3xl text-ink">{format(Number(value))}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-ink-muted">
        Las observaciones y métricas se calculan al abrir su análisis. Los recuentos de esta
        pantalla corresponden al contenido guardado; no incluyen cambios pendientes del editor.
      </p>
      <section className="panel space-y-4 p-5" aria-labelledby="laboratory-summary-title">
        <h2 id="laboratory-summary-title" className="font-serif text-2xl text-ink">
          Resumen de revisión
        </h2>
        <form method="get">
          <button className="btn btn-secondary" name="resumen" value="1">
            Actualizar resumen del manuscrito
          </button>
        </form>
        {analysis && continuity ? (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Estilo pendiente", analysis.openStyleFindings ?? 0],
                ["Repeticiones pendientes", analysis.openRepetitionFindings ?? 0],
                ["Posibles inconsistencias", continuity.counts.open],
                ["Secciones analizadas", analysis.sectionsAnalyzed],
              ].map(([label, count]) => (
                <div key={String(label)}>
                  <dt className="meta-label">{label}</dt>
                  <dd className="font-serif text-2xl text-ink">{format(Number(count))}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-ink-muted">
              Continuidad vigente: {continuity.counts.chaptersAnalyzed} de{" "}
              {continuity.counts.totalChapters} secciones. Reanaliza las pendientes desde
              Inconsistencias. Las decisiones de estilo son privadas de tu cuenta; las de
              continuidad se comparten con el equipo.
            </p>
            {analysis.omittedSections || analysis.analysisWarning ? (
              <p className="alert" role="status">
                El resumen está limitado: {analysis.omittedSections} secciones omitidas.{" "}
                {analysis.analysisWarning}
              </p>
            ) : null}
            <Link className="btn btn-ghost btn-sm" href={`/books/${bookId}/analysis`}>
              Ver hallazgos y métricas de legibilidad y diálogo
            </Link>
          </>
        ) : (
          <p className="text-sm text-ink-muted">
            Calcula el resumen sobre las versiones guardadas. No se presentan como cero los
            capítulos que aún requieren análisis de continuidad.
          </p>
        )}
      </section>
      <nav className="space-y-3" aria-label="Categorías del Laboratorio Editorial">
        {groups.map((group, index) => (
          <details className="panel p-4" key={group.title} open={index === 0}>
            <summary className="cursor-pointer py-2 font-semibold">
              {group.title} · {group.ids.length}
            </summary>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {tools
                .filter((tool) => group.ids.includes(tool.id))
                .map((tool) => (
                  <article
                    key={tool.id}
                    className="flex min-w-0 flex-col border-t border-line py-3"
                  >
                    <h2 className="font-serif text-xl text-ink">{tool.name}</h2>
                    <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-soft">
                      {tool.description}
                    </p>
                    <Link
                      className="btn btn-secondary btn-sm mt-4 self-start"
                      href={tool.href}
                      prefetch={false}
                    >
                      {tool.action}
                    </Link>
                  </article>
                ))}
            </div>
          </details>
        ))}
      </nav>
    </div>
  );
}
