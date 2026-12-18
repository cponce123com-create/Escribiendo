import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { BookFlowNav } from "./book-flow-nav";

vi.mock("@/lib/books/resume", () => ({ resumeBook: vi.fn() }));

const stages = ["draft", "edit", "layout", "preview", "export"] as const;
it.each(stages)("mantiene el recorrido y marca solo la etapa %s", (current) => {
  const html = renderToStaticMarkup(<BookFlowNav bookId="book" current={current} />);
  expect(html).toContain('aria-label="Etapas del libro"');
  expect(html).toMatch(
    /Borrador[\s\S]*Editar y revisar[\s\S]*Maquetación[\s\S]*Vista previa[\s\S]*Exportación/,
  );
  const links = html.match(/<a\s[^>]*>/gu) ?? [];
  expect(links.map((tag) => tag.match(/href="([^"]+)"/u)?.[1])).toEqual(
    ["", "/laboratorio", "/layout", "/preview", "/export"].map((path) => "/books/book" + path),
  );
  expect(links.map((tag) => tag.includes('aria-current="step"'))).toEqual(
    stages.map((stage) => stage === current),
  );
});
