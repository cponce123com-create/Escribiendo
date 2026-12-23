import { escapeMarkdownText } from "@escribiendo/export-engine";
import { describe, expect, it } from "vitest";
import {
  buildStoryBibleMarkdown,
  type BibleCharacter,
  type StoryBibleInput,
} from "./bible-markdown";

const NEWLINE = String.fromCharCode(10);

const emptyBook: StoryBibleInput = {
  bookTitle: "El velo de la tarde",
  characters: [],
  chapters: [],
  worlds: [],
  planItems: [],
  relations: [],
  foundRelations: [],
  duplicates: [],
  missing: [],
  firstPerson: false,
};
const character = (name: string, extra: Partial<BibleCharacter> = {}): BibleCharacter => ({
  name,
  aliases: [],
  group: "Protagonistas",
  proposed: false,
  details: [],
  mentions: 0,
  speaks: 0,
  chapters: 0,
  first: null,
  last: null,
  together: [],
  ...extra,
});

describe("buildStoryBibleMarkdown", () => {
  it("incluye las cinco secciones aunque el libro esté vacío", () => {
    const markdown = buildStoryBibleMarkdown(emptyBook);

    expect(markdown).toContain("# Biblia de la historia — El velo de la tarde");
    expect(markdown).toContain("## Personajes");
    expect(markdown).toContain("## Mundos y objetos");
    expect(markdown).toContain("## Trama");
    expect(markdown).toContain("## Relaciones");
    expect(markdown).toContain("## Sin menciones");
  });

  it("termina en un único salto de línea y no deja huecos triples", () => {
    const markdown = buildStoryBibleMarkdown(emptyBook);

    expect(markdown.endsWith(NEWLINE)).toBe(true);
    expect(markdown.endsWith(NEWLINE.repeat(2))).toBe(false);
    expect(markdown).not.toContain(NEWLINE.repeat(3));
  });

  it("escapa los caracteres que Markdown interpretaría como estructura", () => {
    const markdown = buildStoryBibleMarkdown({
      ...emptyBook,
      characters: [
        character("Ana *la* [roja]", {
          aliases: ["Ana_2"],
          details: [{ label: "En una línea", value: "Una mujer con <prisa>" }],
        }),
      ],
    });

    expect(markdown).toContain(escapeMarkdownText("Ana *la* [roja]"));
    expect(markdown).toContain(escapeMarkdownText("Ana_2"));
    expect(markdown).toContain(escapeMarkdownText("Una mujer con <prisa>"));
  });

  it("agrupa el reparto por papel y respeta el orden de presencia", () => {
    const markdown = buildStoryBibleMarkdown({
      ...emptyBook,
      characters: [
        character("Bruno", { mentions: 90, chapters: 4, speaks: 1, first: "Uno", last: "Nueve" }),
        character("Ana"),
        character("Zoe", { group: "Incidentales", proposed: true, mentions: 1, chapters: 1 }),
      ],
    });
    const at = (text: string) => markdown.indexOf(text);

    expect(markdown.split("### Protagonistas").length - 1).toBe(1);
    expect(at("#### Bruno")).toBeLessThan(at("#### Ana"));
    expect(at("### Incidentales")).toBeLessThan(at("#### Zoe"));
    expect(markdown).toContain("90 menciones en 4 capítulos; habla 1 vez");
    expect(markdown).toContain("Entra en «Uno» y se le ve por última vez en «Nueve»");
    expect(markdown).toContain("Los papeles sin fijar se proponen");
  });

  it("cuenta la trama en orden de lectura, con quién aparece en cada capítulo", () => {
    const chapter = (title: string, cast: string[] = []) => ({
      title,
      isPart: false,
      words: 1200,
      statusLabel: "En escritura",
      notes: [],
      cast,
    });
    const markdown = buildStoryBibleMarkdown({
      ...emptyBook,
      chapters: [
        { ...chapter("PARTE I"), isPart: true },
        chapter("Capítulo 2", ["Ana"]),
        chapter("Capítulo 10"),
      ],
      planItems: [{ title: "Final", kindLabel: "Escena", statusLabel: "Idea", summary: null }],
    });

    expect(markdown.indexOf("Capítulo 2")).toBeLessThan(markdown.indexOf("Capítulo 10"));
    expect(markdown).toContain("  - Aparecen: Ana");
    expect(markdown).toContain("### Ideas sin capítulo todavía");
    expect(markdown).toContain("1 parte, 2 capítulos");
  });

  it("separa lo confirmado de lo leído y avisa de fichas repetidas", () => {
    const markdown = buildStoryBibleMarkdown({
      ...emptyBook,
      foundRelations: [
        { from: "Ana", to: "Eva", label: "hija", chapter: "Uno", excerpt: "Ana, hija\n de Eva" },
      ],
      duplicates: [{ keep: "Sebastián", join: "Sebas", reason: "Forma corta." }],
    });

    expect(markdown).toContain("### Leídas en el manuscrito, por confirmar");
    expect(markdown).toContain("- **Ana** es hija de **Eva** — Uno: «Ana, hija de Eva»");
    expect(markdown).toContain("- **Sebas** y **Sebastián**. Forma corta.");
  });

  it("lista los vínculos una sola vez y con su etiqueta", () => {
    const markdown = buildStoryBibleMarkdown({
      ...emptyBook,
      relations: [
        { from: "Ana", to: "Bruno", label: "Rivalidad", description: "Se odian desde el puerto." },
      ],
    });

    expect(markdown).toContain("- **Ana** — **Bruno**: Rivalidad. Se odian desde el puerto.");
    expect(markdown.split("**Ana**").length - 1).toBe(1);
  });

  it("menciona las fichas que no aparecen en el manuscrito", () => {
    const markdown = buildStoryBibleMarkdown({ ...emptyBook, missing: ["El faro", "La ciudad"] });

    expect(markdown).toContain("- El faro");
    expect(markdown).toContain("- La ciudad");
  });

  it("avisa cuando todas las fichas aparecen", () => {
    const markdown = buildStoryBibleMarkdown(emptyBook);

    expect(markdown).toContain("Todas las fichas aparecen al menos una vez");
  });
});
