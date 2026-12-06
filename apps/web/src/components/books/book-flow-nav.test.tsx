import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { BookFlowNav } from "./book-flow-nav";

it("mantiene el recorrido borrador → edición → maquetación → exportación", () => {
  const html = renderToStaticMarkup(<BookFlowNav bookId="book" current="layout" />);
  expect(html).toContain('aria-label="Etapas del libro"');
  expect(html).toMatch(/Borrador[\s\S]*Editar y revisar[\s\S]*Maquetación[\s\S]*Exportación/);
  expect(html).toContain('href="/books/book/laboratorio"');
  expect(html).toContain('href="/books/book/layout" aria-current="step"');
  expect(html).toContain('href="/books/book/export"');
});
