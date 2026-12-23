import Link from "next/link";
import { StudioIcon } from "@/components/books/studio-icon";
import {
  ArrowRightIcon,
  BookIcon,
  PenIcon,
  UsersIcon,
  NoteIcon,
  ChartIcon,
  LayoutIcon,
} from "@/components/icons";
import { formatNumber } from "@/lib/ui/format";
import { coverObjectPosition, type BookCoverSummary } from "@/lib/books/cover-shared";
import type { DashboardWritingActivity, DashboardYearProgress } from "@/lib/ui/dashboard";

export interface DashboardProps {
  /** Herramientas que se enseñan en este navegador. */
  mode: { advanced: boolean; team: boolean };
  name: string;
  canCreate: boolean;
  canEdit: boolean;
  continueSection: { id: string; title: string } | null;
  totals: { books: number; words: number; chapters: number; members: number };
  books: {
    id: string;
    title: string;
    subtitle: string | null;
    description: string | null;
    status: string;
    wordCount: number;
    chapterCount: number;
    targetWordCount: number | null;
    cover: BookCoverSummary | null;
    updated: string;
  }[];
  activity: { id: string; label: string; detail: string }[];
  week: { date: string; label: string; words: number }[];
  writingActivity: DashboardWritingActivity;
  yearProgress: DashboardYearProgress;
}

export function Dashboard({
  name,
  canCreate,
  canEdit,
  continueSection,
  totals,
  mode,
  books,
  activity,
  week,
  writingActivity,
  yearProgress,
}: DashboardProps) {
  const activeDays = week.filter((day) => day.words > 0).length;
  const featured = books[0];
  const continueHref = featured
    ? continueSection
      ? `/books/${featured.id}/sections/${continueSection.id}`
      : `/books/${featured.id}`
    : "/books";
  const progress = featured?.targetWordCount
    ? Math.min(100, Math.round((featured.wordCount / featured.targetWordCount) * 100))
    : null;
  const yearPercent = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 }).format(
    yearProgress.percent,
  );
  const stats = [
    {
      label: "Libros",
      value: totals.books,
      detail: "Ver biblioteca",
      icon: BookIcon,
      href: "/books",
    },
    {
      label: "Palabras",
      value: totals.words,
      detail: "Ver estadísticas",
      icon: PenIcon,
      href: "/stats",
    },
    {
      label: "Capítulos",
      value: totals.chapters,
      detail: "Ver manuscritos",
      icon: LayoutIcon,
      href: "/books",
    },
    ...(mode.team
      ? [
          {
            label: "Equipo",
            value: totals.members,
            detail: "Ver equipo",
            icon: UsersIcon,
            href: "/team",
          },
        ]
      : []),
  ];
  return (
    <div className="dashboard-grid">
      <div className="dashboard-primary">
        <section className={`panel dashboard-hero ${featured ? "dashboard-hero--active" : ""}`}>
          <div className="dashboard-hero-copy">
            <p className="eyebrow">{name}</p>
            <h1>{featured ? "Continúa tu obra" : "Tu historia empieza aquí"}</h1>
            {featured ? (
              <>
                <h2 className="dashboard-featured-title">{featured.title}</h2>
                <p className="dashboard-featured-chapter">
                  {continueSection
                    ? `Última sección: ${continueSection.title}`
                    : "Prepara tu primer capítulo"}
                </p>
                <p className="dashboard-featured-meta">
                  {formatNumber(featured.wordCount)} palabras · {featured.chapterCount}{" "}
                  {featured.chapterCount === 1 ? "capítulo" : "capítulos"}
                </p>
                {progress !== null && (
                  <div className="dashboard-featured-progress">
                    <div className="dashboard-featured-progress-label">
                      <span>Objetivo de escritura</span>
                      <span>{progress}%</span>
                    </div>
                    <progress
                      max={100}
                      value={progress}
                      aria-label={`Progreso de ${featured.title}`}
                    >
                      {progress}%
                    </progress>
                  </div>
                )}
              </>
            ) : (
              <p>
                {canCreate
                  ? "Crea un libro o importa tu manuscrito."
                  : "Consulta los libros de tu estudio."}
              </p>
            )}
            <div className="dashboard-hero-actions">
              {featured ? (
                <Link href={continueHref} className="btn btn-primary">
                  <PenIcon className="size-4" />
                  {continueSection
                    ? canEdit
                      ? "Continuar escribiendo"
                      : "Abrir sección"
                    : "Abrir libro"}
                </Link>
              ) : canCreate ? (
                <Link href="/books/new" className="btn btn-primary">
                  <StudioIcon name="plus" className="size-4" /> Crear mi primer libro
                </Link>
              ) : (
                <Link href="/books" className="btn btn-primary">
                  Explorar biblioteca
                </Link>
              )}
              {featured && continueSection && (
                <Link href={`/books/${featured.id}`} className="btn btn-secondary">
                  Ver libro
                </Link>
              )}
              {!featured && canCreate && (
                <Link href="/books/import" className="btn btn-secondary">
                  Importar libro
                </Link>
              )}
              {featured && canCreate && (
                <Link href="/books/new" className="dashboard-hero-new">
                  Nuevo libro <ArrowRightIcon />
                </Link>
              )}
            </div>
          </div>
          {featured && (
            <div className="dashboard-featured-cover" aria-hidden="true">
              {featured.cover ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={featured.cover.url}
                  alt=""
                  style={{ objectPosition: coverObjectPosition(featured.cover.crop) }}
                />
              ) : (
                <>
                  <BookIcon />
                  <span>{featured.title}</span>
                  <small>ESCRIBIENDO</small>
                </>
              )}
            </div>
          )}
        </section>
        <section className="panel dashboard-books" aria-labelledby="recent-books">
          <div className="dashboard-panel-heading">
            <h2 id="recent-books">
              <BookIcon /> Manuscritos recientes
            </h2>
            <Link href="/books">
              Ver biblioteca <ArrowRightIcon />
            </Link>
          </div>
          {books.length === 0 ? (
            <div className="dashboard-empty">
              <BookIcon className="mx-auto size-9 text-accent" />
              <h3>Tu próxima historia empieza aquí.</h3>
              <p>Crea tu primer libro para reunir capítulos, notas e ideas.</p>
            </div>
          ) : (
            books.map((book, index) => (
              <Link
                key={book.id}
                href={`/books/${book.id}`}
                className="dashboard-book"
                aria-label={`Abrir ${book.title}`}
              >
                <span className={`dashboard-book-cover dashboard-book-cover-${index}`}>
                  {book.cover ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={book.cover.url}
                      alt=""
                      style={{ objectPosition: coverObjectPosition(book.cover.crop) }}
                    />
                  ) : (
                    <>
                      <BookIcon />
                      <span>{book.title}</span>
                    </>
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="dashboard-book-title">{book.title}</h3>
                    <span className="dashboard-badge">{book.status}</span>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">{book.subtitle ?? "Manuscrito"}</p>
                  {book.description && (
                    <p className="mt-2 line-clamp-2 text-sm text-ink-soft">{book.description}</p>
                  )}
                  <p className="mt-3 text-xs text-ink-muted">
                    {formatNumber(book.wordCount)} palabras · {book.chapterCount}{" "}
                    {book.chapterCount === 1 ? "capítulo" : "capítulos"}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">Actualizado: {book.updated}</p>
                </div>
                <span className="btn btn-secondary btn-sm dashboard-book-cta" aria-hidden="true">
                  Continuar <ArrowRightIcon className="size-3.5" />
                </span>
              </Link>
            ))
          )}
          {canCreate && (
            <Link href="/books/new" className="dashboard-create">
              <StudioIcon name="plus" className="size-4" /> Crear un nuevo libro
            </Link>
          )}
        </section>
        <section className="panel dashboard-mobile-actions p-5" aria-label="Accesos rápidos">
          <h2 className="dashboard-small-title">¿Qué quieres hacer?</h2>
          <div className="dashboard-actions">
            <Link href="/planning">
              <LayoutIcon /> Planificación
            </Link>
            <Link href="/characters">
              <UsersIcon /> Personajes
            </Link>
            <Link href="/notes">
              <NoteIcon /> Mis notas
            </Link>
            <Link href="/stats">
              <ChartIcon /> Estadísticas
            </Link>
          </div>
          {(mode.advanced || mode.team) && (
            <details className="dashboard-more">
              <summary>Más herramientas</summary>
              <div className="dashboard-actions">
                {mode.advanced && (
                  <Link href="/worlds">
                    <BookIcon /> Mundos
                  </Link>
                )}
                {mode.team && (
                  <Link href="/team">
                    <UsersIcon /> Equipo
                  </Link>
                )}
              </div>
            </details>
          )}
        </section>
        <section className="dashboard-stats" aria-label="Resumen del estudio">
          {stats.map(({ label, value, detail, icon: Icon, href }) => (
            <Link
              className="stat-card dashboard-stat-link"
              href={href}
              key={label}
              aria-label={`Ver ${label.toLowerCase()}: ${formatNumber(value)}`}
            >
              <span className="dashboard-icon">
                <Icon />
              </span>
              <div>
                <p className="meta-label">{label}</p>
                <p className="dashboard-value">{formatNumber(value)}</p>
                <p className="dashboard-stat-detail">
                  {detail} <ArrowRightIcon aria-hidden="true" />
                </p>
              </div>
            </Link>
          ))}
        </section>
        <details className="panel dashboard-year" open>
          <summary className="dashboard-year-summary">
            <span>
              <span className="meta-label">Progreso del año</span>
              <span className="dashboard-year-date">
                {formatNumber(yearProgress.year)} · Día {formatNumber(yearProgress.dayNumber)} de{" "}
                {formatNumber(yearProgress.daysInYear)}
              </span>
            </span>
            <span className="dashboard-year-value">
              <strong>{yearPercent}%</strong>
              <span className="dashboard-year-chevron" aria-hidden="true" />
            </span>
          </summary>
          <div className="dashboard-year-content">
            <progress
              className="dashboard-year-track"
              max={100}
              value={yearProgress.percent}
              aria-label={`Porcentaje transcurrido del año ${yearProgress.year}`}
              aria-valuetext={`${yearPercent}% del año; día ${yearProgress.dayNumber} de ${yearProgress.daysInYear}`}
            >
              {yearPercent}%
            </progress>
            <p>
              {yearPercent}% del año ·{" "}
              {yearProgress.daysRemaining === 1
                ? "queda 1 día"
                : `quedan ${formatNumber(yearProgress.daysRemaining)} días`}
            </p>
          </div>
        </details>
        <details className="panel dashboard-year dashboard-writing-panel" open>
          <summary className="dashboard-year-summary">
            <span>
              <span className="meta-label">Tu actividad de escritura</span>
              <span className="dashboard-year-date">Hoy y tu constancia</span>
            </span>
            <span className="dashboard-year-chevron" aria-hidden="true" />
          </summary>
          <div className="dashboard-writing-content">
            <div className="dashboard-writing-stat">
              <span className="meta-label">Palabras escritas hoy</span>
              <strong>{formatNumber(writingActivity.wordsToday)}</strong>
            </div>
            <div className="dashboard-writing-stat">
              <span className="meta-label">Racha activa</span>
              <strong>
                {formatNumber(writingActivity.activeStreakDays)}{" "}
                <span>{writingActivity.activeStreakDays === 1 ? "día" : "días"}</span>
              </strong>
            </div>
            <p>
              {writingActivity.wroteToday
                ? "¡Hoy cuenta! Sigue sumando palabras."
                : writingActivity.activeStreakDays > 0
                  ? "Escribe hoy para sumar un día más a tu racha."
                  : "Empieza una racha con tu próxima sesión de escritura."}
            </p>
          </div>
        </details>
      </div>
      <div className="dashboard-secondary">
        <section className="panel dashboard-week">
          <p className="meta-label">Tu ritmo de escritura</p>
          <h2>
            {activeDays} <span>{activeDays === 1 ? "día escribiendo" : "días escribiendo"}</span>
          </h2>
          <p className="text-sm text-ink-soft">
            Cada palabra cuenta. Sigue dando vida a tus ideas.
          </p>
          <div className="dashboard-landscape" aria-hidden="true" />
          <ul aria-label="Actividad de los últimos siete días">
            {week.map((day) => (
              <li key={day.date}>
                <span>{day.label}</span>
                <span
                  className={day.words > 0 ? "day-active" : ""}
                  title={`${day.date}: ${day.words} palabras`}
                  aria-label={`${day.date}: ${day.words} palabras`}
                >
                  {day.words > 0 ? "✓" : "·"}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-ink-muted">Últimos 7 días · hora de Perú</p>
        </section>
        <section className="panel p-5 dashboard-desktop-actions">
          <h2 className="dashboard-small-title">Acciones rápidas</h2>
          <div className="dashboard-actions">
            <Link href="/planning">
              <LayoutIcon />
              Planificación
            </Link>
            <Link href="/characters">
              <UsersIcon />
              Personajes
            </Link>
            {mode.advanced && (
              <Link href="/worlds">
                <BookIcon />
                Mundos
              </Link>
            )}
            {canCreate && (
              <Link href="/books/new">
                <BookIcon />
                Nuevo libro
              </Link>
            )}
            <Link href="/notes">
              <NoteIcon />
              Mis notas
            </Link>
            <Link href="/stats">
              <ChartIcon />
              Ver estadísticas
            </Link>
            {mode.team && (
              <Link href="/team">
                <UsersIcon />
                Ver equipo
              </Link>
            )}
          </div>
        </section>
        <section className="panel p-5" aria-labelledby="recent-activity">
          <h2 id="recent-activity" className="dashboard-small-title">
            Actividad reciente
          </h2>
          <div className="mt-3">
            {activity.length ? (
              activity.map((entry) => (
                <div className="activity-row" key={entry.id}>
                  <span className="dashboard-icon">
                    <PenIcon />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink">{entry.label}</p>
                    <p className="mt-1 text-xs text-ink-muted">{entry.detail}</p>
                  </div>
                </div>
              ))
            ) : (
              <p className="py-5 text-sm text-ink-muted">
                La actividad del estudio aparecerá aquí cuando empieces a trabajar.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
