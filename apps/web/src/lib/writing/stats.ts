/**
 * Estadísticas de escritura derivadas del historial de revisiones.
 *
 * No hay tabla de actividad: las palabras escritas en un periodo se
 * calculan a partir de las revisiones, comparando el recuento de cada
 * revisión con el de la anterior de la misma sección. Así las estadísticas
 * nunca pueden divergir del contenido real.
 */

export interface RevisionSample {
  sectionId: string;
  version: number;
  wordCount: number;
  createdAt: Date;
  bookId?: string;
  authorId?: string;
  reason?: string;
  /** Última revisión anterior al periodo: solo sirve de punto de partida. */
  baseline?: boolean;
}

export interface DailyStat {
  /** Clave de día en formato `AAAA-MM-DD`. */
  date: string;
  words: number;
}

export interface PeriodStat {
  total: number;
  averagePerDay: number;
  activeDays: number;
  days: DailyStat[];
}

/** Zona horaria en la que el estudio agrupa sus días. */
const TIME_ZONE = "America/Lima";

const DAY_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: TIME_ZONE,
});

/** Clave ISO de día en la zona horaria del estudio, independiente del locale ICU. */
export function dayKey(date: Date): string {
  const parts = DAY_FORMATTER.formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  if (!year || !month || !day) {
    throw new RangeError("No se pudo determinar la fecha local del estudio.");
  }

  return `${year}-${month}-${day}`;
}

/** Instante en que empieza un día del estudio. Perú no cambia de hora. */
export function dayStart(key: string): Date {
  return new Date(`${key}T00:00:00-05:00`);
}

/**
 * Día elegido en un formulario, en formato `AAAA-MM-DD`.
 *
 * Se guarda en hora UTC. Leerlo en la de Perú adelantaría al día anterior la
 * medianoche con la que empieza.
 */
export function calendarKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Traer un libro o volver a una versión anterior cambia el texto sin escribirlo. */
const NOT_WRITTEN = new Set(["IMPORT", "RESTORE"]);

/** Margen para reconocer que un texto se cortó de un capítulo y se pegó en otro. */
const MOVE_WINDOW_MS = 15 * 60 * 1_000;
/** Por debajo de esto no se distingue mover un párrafo de seguir escribiendo. */
const MOVE_MIN_WORDS = 40;

interface WordChange {
  sectionId: string;
  bookId: string | undefined;
  authorId: string | undefined;
  at: Date;
  words: number;
}

/** Palabras que cambió cada revisión respecto a la anterior de su sección. */
function wordChanges(samples: readonly RevisionSample[]): WordChange[] {
  const bySection = new Map<string, RevisionSample[]>();

  for (const sample of samples) {
    const list = bySection.get(sample.sectionId) ?? [];
    list.push(sample);
    bySection.set(sample.sectionId, list);
  }

  const changes: WordChange[] = [];

  for (const list of bySection.values()) {
    let previous = 0;

    for (const sample of [...list].sort((left, right) => left.version - right.version)) {
      const words = sample.wordCount - previous;
      previous = sample.wordCount;

      if (words === 0 || sample.baseline || NOT_WRITTEN.has(sample.reason ?? "")) continue;

      changes.push({
        sectionId: sample.sectionId,
        bookId: sample.bookId,
        authorId: sample.authorId,
        at: sample.createdAt,
        words,
      });
    }
  }

  return changes;
}

/**
 * Descuenta el texto movido de un capítulo a otro.
 *
 * Una misma persona quita de una sección casi las mismas palabras que añade en
 * otra del mismo libro, con pocos minutos de diferencia: es el mismo texto.
 */
function withoutMovedText(changes: readonly WordChange[]): WordChange[] {
  const removed = changes
    .filter((change) => change.words <= -MOVE_MIN_WORDS)
    .sort((left, right) => left.at.getTime() - right.at.getTime());
  const used = new Set<WordChange>();

  return changes.map((change) => {
    if (change.words < MOVE_MIN_WORDS || change.bookId === undefined) return change;

    const source = removed.find(
      (candidate) =>
        !used.has(candidate) &&
        candidate.sectionId !== change.sectionId &&
        candidate.bookId === change.bookId &&
        candidate.authorId === change.authorId &&
        Math.abs(candidate.at.getTime() - change.at.getTime()) <= MOVE_WINDOW_MS &&
        Math.abs(change.words + candidate.words) <= Math.max(20, -candidate.words * 0.2),
    );

    if (!source) return change;
    used.add(source);

    return { ...change, words: Math.max(0, change.words + source.words) };
  });
}

/**
 * Calcula las palabras escritas por día, de todos o de una sola persona.
 *
 * Solo se cuentan las palabras añadidas: cuando una revisión reduce el
 * recuento, la diferencia es negativa y no se compensa con días anteriores.
 * Editar no es escribir. Tampoco lo es importar, restaurar o mover texto.
 */
export function computeWordsPerDay(
  samples: readonly RevisionSample[],
  authorId?: string,
): DailyStat[] {
  const totals = new Map<string, number>();

  for (const change of withoutMovedText(wordChanges(samples))) {
    if (change.words <= 0) continue;
    if (authorId !== undefined && change.authorId !== authorId) continue;

    const key = dayKey(change.at);
    totals.set(key, (totals.get(key) ?? 0) + change.words);
  }

  return [...totals.entries()]
    .map(([date, words]) => ({ date, words }))
    .sort((left, right) => left.date.localeCompare(right.date));
}

/** Resume un periodo de escritura. */
export function summarizePeriod(days: DailyStat[]): PeriodStat {
  const total = days.reduce((sum, day) => sum + day.words, 0);
  const activeDays = days.filter((day) => day.words > 0).length;

  return {
    total,
    activeDays,
    averagePerDay: activeDays > 0 ? Math.round((total / activeDays) * 100) / 100 : 0,
    days,
  };
}

/**
 * Progreso de un objetivo de palabras.
 *
 * El progreso se limita al 100 %: un objetivo superado no da más de lo
 * mismo, y un objetivo caducado no resta progreso.
 */
export function computeGoalProgress(wordsWritten: number, targetWords: number): number {
  if (targetWords <= 0) {
    return 0;
  }

  return Math.min(100, Math.round((wordsWritten / targetWords) * 10000) / 100);
}

/** Texto legible del estado de un objetivo. */
export function describeGoalProgress(wordsWritten: number, targetWords: number): string {
  if (targetWords <= 0) {
    return "Sin objetivo";
  }

  const progress = computeGoalProgress(wordsWritten, targetWords);
  const remaining = Math.max(0, targetWords - wordsWritten);

  if (remaining === 0) {
    return `Objetivo superado (${progress} %).`;
  }

  return `${wordsWritten} de ${targetWords} palabras (${progress} %). Faltan ${remaining}.`;
}
