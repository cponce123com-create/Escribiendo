import { expect, it } from "vitest";
import { redactPath } from "./instrumentation";

it("no deja en el registro el token de una invitación ni la consulta", () => {
  expect(redactPath("/invitacion/abc123?x=1")).toBe("/invitacion/[oculto]");
  expect(redactPath("/books/1/export?token=secreto")).toBe("/books/1/export");
});
