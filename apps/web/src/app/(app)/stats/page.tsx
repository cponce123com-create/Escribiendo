import type { Metadata } from "next";
import { GoalsPanel } from "@/components/writing/goals-panel";
import { WritingPreferencesPanel } from "@/components/writing/writing-preferences";
import { requireSession } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getWorkspaceStats, listGoals } from "@/lib/writing/goals";
import { calendarKey, dayKey } from "@/lib/writing/stats";
import { formatNumber } from "@/lib/ui/format";

export const metadata: Metadata = {
  title: "Estadísticas de escritura",
};

const PERIOD_DAYS = 30;

export default async function StatsPage() {
  const session = await requireSession();

  const [goals, stats, books] = await Promise.all([
    listGoals(session),
    getWorkspaceStats(session, PERIOD_DAYS),
    prisma.book.findMany({
      where: { workspaceId: session.workspace.id, deletedAt: null },
      orderBy: { title: "asc" },
      select: { id: true, title: true },
    }),
  ]);

  const today = dayKey(new Date());
  const activeGoals = goals.filter(
    (goal) => calendarKey(goal.periodStart) <= today && calendarKey(goal.periodEnd) >= today,
  ).length;
  const maxWords = stats.days.reduce((max, day) => Math.max(max, day.words), 0);

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <header className="space-y-3">
        <h1 className="font-serif text-[clamp(1.8rem,3.5vw,2.6rem)] leading-[1.05] text-ink">
          Estadísticas y objetivos
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-soft">
          Aquí suma todo el estudio. Importar, restaurar o mover texto no cuenta como escribir.
        </p>
      </header>

      <section className="grid gap-3 sm:grid-cols-3" aria-label="resumen del periodo">
        <div className="stat-card">
          <p className="meta-label">Palabras escritas</p>
          <p className="mt-4 font-serif text-3xl tabular-nums text-ink">
            {formatNumber(stats.total)}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Últimos {PERIOD_DAYS} días</p>
        </div>
        <div className="stat-card">
          <p className="meta-label">Días con escritura</p>
          <p className="mt-4 font-serif text-3xl tabular-nums text-ink">
            {formatNumber(stats.activeDays)}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Media: {formatNumber(stats.averagePerDay)} / día
          </p>
        </div>
        <div className="stat-card">
          <p className="meta-label">Objetivos activos</p>
          <p className="mt-4 font-serif text-3xl tabular-nums text-ink">
            {formatNumber(activeGoals)}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Propios de tu cuenta</p>
        </div>
      </section>

      {stats.days.length > 0 ? (
        <section className="panel p-6" aria-label="palabras por día">
          <p className="meta-label">Actividad diaria</p>
          <h2 className="mt-1.5 font-serif text-2xl text-ink">Palabras por día</h2>

          <ul className="mt-5 space-y-1.5">
            {stats.days.map((day) => (
              <li key={day.date} className="writing-activity-row text-xs">
                <time dateTime={day.date} className="font-mono text-ink-muted">
                  {day.date}
                </time>
                <span className="writing-activity-track" aria-hidden="true">
                  <span
                    className="writing-activity-bar"
                    style={{
                      width: `${maxWords > 0 ? Math.min(100, Math.max(0, (day.words / maxWords) * 100)) : 0}%`,
                    }}
                  />
                </span>
                <span className="writing-activity-value tabular-nums text-ink-soft">
                  {formatNumber(day.words)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="panel p-6" aria-label="objetivos de escritura">
        <p className="meta-label">Objetivos</p>
        <h2 className="mt-1.5 font-serif text-2xl text-ink">Palabras por periodo</h2>
        <div className="mt-5">
          <GoalsPanel books={books} goals={goals} />
        </div>
      </section>

      <WritingPreferencesPanel />
    </div>
  );
}
