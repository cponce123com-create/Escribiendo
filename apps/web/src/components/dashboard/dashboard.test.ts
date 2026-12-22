import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Dashboard, type DashboardProps } from "./dashboard";

const empty: DashboardProps = {
  name: "Autora",
  canCreate: false,
  canEdit: false,
  continueSection: null,
  mode: { advanced: true, team: true },
  totals: { books: 0, words: 0, chapters: 0, members: 1 },
  books: [],
  activity: [],
  week: [],
  writingActivity: { wordsToday: 120, activeStreakDays: 3, wroteToday: true },
  yearProgress: { year: 2026, dayNumber: 296, daysInYear: 365, daysRemaining: 69, percent: 81.1 },
};

describe("panel editorial", () => {
  it("presenta el estado vacío sin inventar manuscritos ni habilitar creación sin permiso", () => {
    const html = renderToStaticMarkup(createElement(Dashboard, empty));
    expect(html).toContain("Tu próxima historia empieza aquí.");
    expect(html).not.toContain('href="/books/new"');
    expect(html).toContain('href="/books"');
  });
  it("muestra la barra anual visible al inicio y accesible como progreso plegable", () => {
    const html = renderToStaticMarkup(createElement(Dashboard, empty));
    expect(html).toContain('class="panel dashboard-year" open=""');
    expect(html).toContain('class="dashboard-year-track"');
    expect(html).toContain('max="100"');
    expect(html).toContain('value="81.1"');
    expect(html).toContain('aria-valuetext="81,1% del año; día 296 de 365"');
    expect(html).not.toContain("style=");
    expect(html).toContain("Día 296 de 365");
    expect(html).toContain("quedan 69 días");
  });
  it("muestra palabras escritas hoy y la racha activa en una sección plegable", () => {
    const html = renderToStaticMarkup(createElement(Dashboard, empty));
    expect(html).toContain("Tu actividad de escritura");
    expect(html).toContain("Palabras escritas hoy");
    expect(html).toContain("120");
    expect(html).toContain("Racha activa");
    expect(html).toContain("3 <span>días</span>");
    expect(html).toContain("¡Hoy cuenta! Sigue sumando palabras.");
    expect(html).toContain('class="panel dashboard-year dashboard-writing-panel" open=""');
  });
  it("enlaza los manuscritos reales y permite crear cuando el rol lo autoriza", () => {
    const html = renderToStaticMarkup(
      createElement(Dashboard, {
        ...empty,
        canCreate: true,
        canEdit: true,
        continueSection: { id: "capitulo-real", title: "El inicio" },
        books: [
          {
            id: "libro-real",
            title: "Historia real",
            subtitle: null,
            description: null,
            status: "Borrador",
            wordCount: 200,
            chapterCount: 1,
            targetWordCount: 1000,
            cover: null,
            updated: "23 oct 2026",
          },
        ],
      }),
    );
    expect(html).toContain('href="/books/libro-real"');
    expect(html).toContain('href="/books/libro-real/sections/capitulo-real"');
    expect(html).toContain('href="/books/new"');
    expect(html).toContain("Historia real");
    expect(html).toContain("200 palabras");
    expect(html).toContain("Última sección: El inicio");
    expect(html).toContain('aria-label="Progreso de Historia real"');
    expect(html).toContain('value="20"');
    expect(html.match(/href="\/books\/libro-real"/gu)).toHaveLength(2);
    expect(html).toContain('aria-label="Abrir Historia real"');
  });
  it("hace navegables las cuatro tarjetas de resumen con destinos existentes", () => {
    const html = renderToStaticMarkup(createElement(Dashboard, empty));
    expect(html).toContain('aria-label="Ver libros: 0"');
    expect(html).toContain('aria-label="Ver palabras: 0"');
    expect(html).toContain('aria-label="Ver capítulos: 0"');
    expect(html).toContain('aria-label="Ver equipo: 1"');
    const statLinks = [...html.matchAll(/<a\s+[^>]*class="stat-card dashboard-stat-link"[^>]*>/gu)];
    for (const [href, count] of [
      ["/books", 2],
      ["/stats", 1],
      ["/team", 1],
    ] as const) {
      expect(statLinks.filter(([tag]) => tag.includes(`href="${href}"`))).toHaveLength(count);
    }
  });
  it("sin modo avanzado ni equipo deja solo los accesos esenciales", () => {
    const html = renderToStaticMarkup(
      createElement(Dashboard, { ...empty, mode: { advanced: false, team: false } }),
    );
    expect(html).toContain('href="/planning"');
    expect(html).toContain('href="/characters"');
    expect(html).not.toContain('href="/worlds"');
    expect(html).not.toContain('href="/team"');
    expect(html).not.toContain("Más herramientas");
  });
  it("ofrece accesos móviles reales y despliega las opciones avanzadas", () => {
    const html = renderToStaticMarkup(createElement(Dashboard, empty));
    expect(html).toContain('class="panel dashboard-mobile-actions p-5"');
    expect(html).toContain("¿Qué quieres hacer?");
    expect(html).toContain("Más herramientas");
    expect(html).toContain('href="/planning"');
    expect(html).toContain('href="/characters"');
    expect(html).toContain('href="/worlds"');
  });
});
