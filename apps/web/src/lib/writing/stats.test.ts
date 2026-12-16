import { describe, expect, it } from "vitest";
import {
  computeGoalProgress,
  computeWordsPerDay,
  dayKey,
  describeGoalProgress,
  summarizePeriod,
  type RevisionSample,
} from "./stats";

function sample(
  sectionId: string,
  version: number,
  wordCount: number,
  createdAt: string,
): RevisionSample {
  return { sectionId, version, wordCount, createdAt: new Date(createdAt) };
}

describe("dayKey", () => {
  it("agrupa por día en la zona horaria de Perú", () => {
    expect(dayKey(new Date("2026-10-20T08:00:00.000Z"))).toBe("2026-10-20");
  });

  it("no cambia de día una revisión nocturna tardía", () => {
    // 23:30 en Perú (04:30 UTC del día siguiente) sigue siendo el mismo día.
    expect(dayKey(new Date("2026-10-21T04:30:00.000Z"))).toBe("2026-10-20");
  });

  it("usa la fecha peruana antes de la medianoche local aunque UTC ya haya avanzado", () => {
    expect(dayKey(new Date("2026-10-24T04:59:00.000Z"))).toBe("2026-10-23");
  });

  it("cambia de fecha al pasar la medianoche peruana", () => {
    expect(dayKey(new Date("2026-10-24T05:00:00.000Z"))).toBe("2026-10-24");
  });
});

describe("computeWordsPerDay", () => {
  it("cuenta la diferencia entre revisiones de una misma sección", () => {
    const days = computeWordsPerDay([
      sample("s1", 2, 300, "2026-10-20T10:00:00.000Z"),
      sample("s1", 3, 500, "2026-10-20T12:00:00.000Z"),
    ]);

    expect(days).toEqual([{ date: "2026-10-20", words: 500 }]);
  });

  it("no cuenta palabras cuando una revisión las reduce", () => {
    const days = computeWordsPerDay([
      sample("s1", 2, 400, "2026-10-20T10:00:00.000Z"),
      sample("s1", 3, 200, "2026-10-21T10:00:00.000Z"),
    ]);

    expect(days).toEqual([{ date: "2026-10-20", words: 400 }]);
  });

  it("suma las secciones independientes del mismo día", () => {
    const days = computeWordsPerDay([
      sample("s1", 2, 100, "2026-10-20T10:00:00.000Z"),
      sample("s2", 2, 250, "2026-10-20T15:00:00.000Z"),
    ]);

    expect(days).toEqual([{ date: "2026-10-20", words: 350 }]);
  });

  it("cuenta solo la diferencia cuando la sección ya tenía texto antes del periodo", () => {
    // La revisión anterior al periodo se carga como referencia: sin ella, las
    // 900 palabras de la sección se contarían como escritas dentro del
    // periodo.
    const days = computeWordsPerDay([
      sample("s1", 2, 900, "2026-10-01T10:00:00.000Z"),
      sample("s1", 3, 950, "2026-10-20T10:00:00.000Z"),
    ]);

    expect(days).toEqual([
      { date: "2026-10-01", words: 900 },
      { date: "2026-10-20", words: 50 },
    ]);
  });

  it("devuelve días ordenados", () => {
    const days = computeWordsPerDay([
      sample("s1", 2, 100, "2026-10-22T10:00:00.000Z"),
      sample("s1", 3, 300, "2026-10-20T10:00:00.000Z"),
    ]);

    expect(days.map((day) => day.date)).toEqual(["2026-10-20", "2026-10-22"]);
  });

  it("devuelve una lista vacía sin revisiones", () => {
    expect(computeWordsPerDay([])).toEqual([]);
  });

  it("ignora la primera revisión si no tiene palabras", () => {
    const days = computeWordsPerDay([sample("s1", 2, 0, "2026-10-20T10:00:00.000Z")]);

    expect(days).toEqual([]);
  });
});

describe("summarizePeriod", () => {
  it("resume el total, los días activos y la media", () => {
    const summary = summarizePeriod([
      { date: "2026-10-20", words: 300 },
      { date: "2026-10-21", words: 100 },
      { date: "2026-10-22", words: 0 },
    ]);

    expect(summary.total).toBe(400);
    expect(summary.activeDays).toBe(2);
    expect(summary.averagePerDay).toBe(200);
  });

  it("no divide por cero sin días activos", () => {
    const summary = summarizePeriod([]);

    expect(summary.total).toBe(0);
    expect(summary.averagePerDay).toBe(0);
  });
});

describe("computeGoalProgress", () => {
  it("calcula el porcentaje sobre el objetivo", () => {
    expect(computeGoalProgress(500, 1_000)).toBe(50);
  });

  it("nunca supera el 100 %", () => {
    expect(computeGoalProgress(2_000, 1_000)).toBe(100);
  });

  it("devuelve cero sin objetivo válido", () => {
    expect(computeGoalProgress(500, 0)).toBe(0);
  });
});

describe("describeGoalProgress", () => {
  it("indica las palabras que faltan", () => {
    expect(describeGoalProgress(300, 1_000)).toContain("Faltan 700");
  });

  it("indica cuando el objetivo está superado", () => {
    expect(describeGoalProgress(1_200, 1_000)).toContain("Objetivo superado");
  });
});

describe("lo que no es escribir", () => {
  const change = (
    sectionId: string,
    version: number,
    wordCount: number,
    time: string,
    extra: Partial<RevisionSample> = {},
  ): RevisionSample => ({
    ...sample(sectionId, version, wordCount, `2026-12-16T${time}:00Z`),
    bookId: "libro",
    authorId: "ana",
    reason: "MANUAL",
    ...extra,
  });
  const total = (samples: RevisionSample[]) =>
    computeWordsPerDay(samples).reduce((sum, day) => sum + day.words, 0);

  it("no cuenta importar ni restaurar, pero sí lo que se añade después", () => {
    expect(
      total([
        change("a", 1, 50_000, "12:00", { reason: "IMPORT" }),
        change("a", 2, 50_100, "13:00"),
        change("a", 3, 10, "14:00"),
        change("a", 4, 50_100, "15:00", { reason: "RESTORE" }),
        change("a", 5, 50_105, "16:00"),
      ]),
    ).toBe(105);
  });

  it("descuenta el texto que pasa de un capítulo a otro, en cualquier orden", () => {
    const cut = [change("a", 1, 500, "12:00"), change("a", 2, 0, "12:20")];
    expect(total([...cut, change("b", 1, 505, "12:21")])).toBe(505);
    expect(total([...cut, change("b", 1, 500, "12:19")])).toBe(500);
  });

  it("no confunde con un traslado lo escrito en otro libro, por otra persona o más tarde", () => {
    const cut = [change("a", 1, 500, "12:00"), change("a", 2, 0, "12:20")];
    for (const other of [
      change("b", 1, 500, "12:21", { bookId: "otro" }),
      change("b", 1, 500, "12:21", { authorId: "beto" }),
      change("b", 1, 500, "13:21"),
      change("b", 1, 60, "12:21"),
    ])
      expect(total([...cut, other])).toBe(500 + other.wordCount);
  });

  it("usa la revisión anterior al periodo solo como punto de partida", () => {
    expect(
      total([change("a", 1, 900, "12:00", { baseline: true }), change("a", 2, 950, "13:00")]),
    ).toBe(50);
  });
});
