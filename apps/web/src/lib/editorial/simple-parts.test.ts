import { expect, it } from "vitest";
import { creditLines, readCredits } from "./simple-parts";
it("los créditos se pueden editar por campos sin cambiar el texto ni el orden", () => {
  const notice = "© Aviso del autor\nSegunda línea";
  for (const values of [
    ["Obra", "Autora", "Sello", "Lima", "2a. edición", "0000-12345", "mail@example.org", "Perú"],
    ["Obra", "Autor", "", "", "", "", "", ""],
  ]) {
    expect(readCredits(creditLines(notice, values))).toEqual({ notice, values });
  }
  expect(readCredits(["Aviso libre", "Título: Obra", "Autor: Nombre", "A", "B", "C"])).toBeNull();
});
