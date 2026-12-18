import { it, expect } from "vitest";
import { Schema } from "@tiptap/pm/model";
import { complete, move, scenes, reviewStyle } from "./author";
const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { content: "text*", group: "block" },
    horizontalRule: { group: "block", attrs: { sceneMark: { default: "*" } } },
    text: {},
  },
});
const p = (s: string) => schema.node("paragraph", null, s ? [schema.text(s)] : []);
const rule = schema.node("horizontalRule");
const doc = schema.node("doc", null, [p("—Uno"), rule, p("Dos"), p("Texto"), rule, p("Tres")]);
it("conserva los separadores y el contenido al mover una escena", () => {
  const step = move(doc, 1, 0)!;
  const next = doc.copy(
    doc.content.cut(0, step.from).append(step.content).append(doc.content.cut(step.to)),
  );
  expect(scenes(next).map((s) => s.title)).toEqual(["Dos", "—Uno", "Tres"]);
  expect(next.child(2).eq(rule)).toBe(true);
  expect(next.child(1).textContent).toBe("Texto");
  expect(move(doc, -1, 0)).toBeNull();
  expect(move(schema.node("doc", null, [rule, p("Texto")]), 1, 0)).toBeNull();
});
it("sugiere nombres y atajos sin aceptar coincidencias parciales de macros", () => {
  expect(complete("—Luc", ["Lucía"], "")?.options).toEqual(["Lucía"]);
  expect(complete(";se", [], ";seb=Sebastián")).toBeNull();
  expect(complete(";seb", [], ";seb=Sebastián")?.options).toEqual(["Sebastián"]);
});
it("marca repeticiones y expresiones literales con posiciones exactas", () => {
  const chapter = schema.node("doc", null, [
    p("De pronto la ventana y la ventana."),
    p("A+B y AAB"),
  ]);
  const { hits } = reviewStyle(chapter, "de pronto\nA+B", 20, true);
  expect(hits.map((h) => chapter.textBetween(h.pos, h.end))).toEqual([
    "De pronto",
    "ventana",
    "A+B",
  ]);
});
import { heightCm } from "../story/engine/continuity";
it("compara estaturas sin confundir metros y centímetros", () => {
  expect(heightCm("1,75 metros")).toBe(175);
  expect(heightCm("175 cm")).toBe(175);
  expect(heightCm("alto")).toBeNull();
});
it("marca turnos seguidos y evita asignar voces ambiguas", () => {
  const chapter = schema.node("doc", null, [
    p("—Hola —dijo Ana."),
    p("—Sí —dijo Ana."),
    p("—Adiós —dijo Juan."),
  ]);
  const people = ["Ana", "Juan Paz", "Juan Sol"].map((name) => ({ name, aliases: [] }));
  const { voices } = reviewStyle(chapter, "", 20, false, people);
  expect(voices.map((v) => v.speaker)).toEqual(["Ana", "Ana", null]);
  expect(voices[1]?.repeat).toBe(true);
});
