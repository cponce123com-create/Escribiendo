import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AUDIT_ACTION_LABELS, formatDate, formatDateTime, formatPercent, plural } from "./format";

describe("formatPercent", () => {
  it("usa la coma decimal española y dos decimales", () => {
    expect(formatPercent(83.333)).toBe("83,33%");
    expect(formatPercent(50)).toBe("50,00%");
    expect(formatPercent(100)).toBe("100,00%");
  });
});

describe("formatDateTime en Perú", () => {
  it("muestra la fecha y hora local al cruzar la medianoche UTC", () => {
    const instant = new Date("2026-10-24T04:30:00.000Z");
    expect(formatDateTime(instant)).toContain("23 oct 2026");
    expect(formatDateTime(instant)).toContain("23:30");
    expect(formatDate(instant)).toContain("23 de octubre de 2026");
  });
});

describe("actividad reciente", () => {
  it("toda acción registrada tiene un texto para la persona que escribe", () => {
    const root = join(import.meta.dirname, "../..");
    const actions = new Set<string>();
    for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
      if (!/\.tsx?$/u.test(file) || file.includes(".test.")) continue;
      const source = readFileSync(join(root, file), "utf8");
      for (const match of source.matchAll(/action: "([A-Z]+(?:_[A-Z]+)+)"/gu))
        actions.add(match[1]!);
    }
    expect(actions.size).toBeGreaterThan(40);
    expect([...actions].filter((action) => !(action in AUDIT_ACTION_LABELS))).toEqual([]);
  });

  it("concuerda la cuenta con su nombre", () => {
    expect(plural(1, "sección", "secciones")).toBe("1 sección");
    expect(plural(2, "sección", "secciones")).toBe("2 secciones");
  });
});
