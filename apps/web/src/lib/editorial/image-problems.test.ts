import { describe, expect, it } from "vitest";
import { imageProblems } from "./image-problems";

const LIBRARY = "https://res.cloudinary.com/demo/image/upload/v1/a.jpg";
const image = (src: unknown, alt = "Plaza") => ({ type: "image", attrs: { src, alt } });
const section = (...content: unknown[]) => ({
  id: "s1",
  title: "Capítulo 1",
  content: { type: "doc", content },
});

describe("imageProblems", () => {
  it("acepta la biblioteca y los JPEG pequeños del importador", () => {
    expect(
      imageProblems([section(image(LIBRARY), image("data:image/jpeg;base64,/9j/AAAA"))]),
    ).toEqual([]);
  });

  it("explica por qué falta cada imagen, también dentro de una cita", () => {
    const problems = imageProblems([
      section(
        image("data:image/png;base64,AAAA"),
        { type: "blockquote", content: [image("https://otra.test/a.png")] },
        image(null, ""),
      ),
    ]);

    expect(problems.map((problem) => problem.reason)).toEqual(["incrustada", "externa", "vacia"]);
    expect(problems[0]).toMatchObject({ sectionTitle: "Capítulo 1", label: "Plaza" });
    expect(problems[2]?.label).toBe("Imagen sin descripción");
  });

  it("añade las que fallaron al descargarse", () => {
    expect(
      imageProblems([section(image(LIBRARY))], new Map([[LIBRARY, "descarga" as const]])),
    ).toMatchObject([{ reason: "descarga" }]);
  });
});
