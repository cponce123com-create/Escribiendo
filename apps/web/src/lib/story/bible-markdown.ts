import { escapeMarkdownText } from "@escribiendo/export-engine";

/**
 * Markdown de la biblia de la historia.
 *
 * Es un documento aparte del manuscrito: no pasa por el motor de exportación
 * del libro ni genera un trabajo de exportación. Se construye con datos ya
 * traducidos para que sea puro y verificable. Los personajes van por papel y
 * presencia, y la trama en orden de lectura: el alfabético ponía el capítulo 10
 * delante del 2.
 */

export interface BibleEntry {
  name: string;
  aliases: readonly string[];
  /** Nombre del campo que describe la entrada: «Papel» o «Tipo». */
  labelTitle: string;
  /** Valor ya traducido de ese campo. */
  label: string;
  summary: string | null;
}

export interface BibleCharacter {
  name: string;
  aliases: readonly string[];
  /** Título del grupo del reparto: «Protagonistas», «Secundarios»… */
  group: string;
  /** El papel lo propone la presencia en el libro; el autor aún no lo ha fijado. */
  proposed: boolean;
  /** Campos rellenos de la ficha, en orden. */
  details: ReadonlyArray<{ label: string; value: string }>;
  mentions: number;
  speaks: number;
  chapters: number;
  first: string | null;
  last: string | null;
  together: readonly string[];
}

export interface BibleRelation {
  from: string;
  to: string;
  label: string;
  description: string | null;
}

/** Vínculo leído en el manuscrito que el autor todavía no ha confirmado. */
export interface BibleFoundRelation {
  from: string;
  to: string;
  label: string;
  chapter: string;
  excerpt: string;
}

export interface BiblePlanItem {
  title: string;
  kindLabel: string;
  statusLabel: string;
  summary: string | null;
}

/** Parte o capítulo, en orden de lectura. */
export interface BibleChapter {
  title: string;
  isPart: boolean;
  words: number;
  statusLabel: string | null;
  notes: ReadonlyArray<{ label: string; value: string }>;
  cast: readonly string[];
}

export interface StoryBibleInput {
  bookTitle: string;
  /** Ya ordenados: por grupo y, dentro, de más a menos presentes. */
  characters: readonly BibleCharacter[];
  chapters: readonly BibleChapter[];
  worlds: readonly BibleEntry[];
  /** Ideas del plan sin capítulo en el manuscrito, en el orden del plan. */
  planItems: readonly BiblePlanItem[];
  relations: readonly BibleRelation[];
  foundRelations: readonly BibleFoundRelation[];
  duplicates: ReadonlyArray<{ keep: string; join: string; reason: string }>;
  /** Fichas que no aparecen en ninguna sección con texto. */
  missing: readonly string[];
  firstPerson: boolean;
}

/** Salto de línea, sin depender de secuencias de escape en el código fuente. */
const NEWLINE = String.fromCharCode(10);

/** Tres o más saltos seguidos se colapsan en una sola línea en blanco. */
const EMPTY_LINE_RUN = new RegExp(`${NEWLINE}{3}`, "gu");

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "es");

function entryLines(entry: BibleEntry): string[] {
  const lines = [`### ${escapeMarkdownText(entry.name)}`, ""];

  lines.push(`- ${entry.labelTitle}: ${escapeMarkdownText(entry.label)}`);

  if (entry.aliases.length > 0) {
    lines.push(`- Alias: ${entry.aliases.map(escapeMarkdownText).join(", ")}`);
  }

  if (entry.summary) {
    lines.push(`- ${escapeMarkdownText(entry.summary)}`);
  }

  lines.push("");
  return lines;
}

function section(title: string, body: string[]): string[] {
  return [`## ${title}`, "", ...body];
}

const count = (value: number, one: string, many: string) =>
  `${value.toLocaleString("es")} ${value === 1 ? one : many}`;

/** Texto libre en una línea: un salto dentro de una lista rompería la lista. */
const inline = (value: string) => escapeMarkdownText(value.replace(/\s+/gu, " ").trim());

function characterLines(character: BibleCharacter): string[] {
  const lines = [`#### ${escapeMarkdownText(character.name)}`, ""];
  if (character.aliases.length)
    lines.push(`- También: ${character.aliases.map(escapeMarkdownText).join(", ")}`);
  if (character.mentions) {
    const parts = [
      `${count(character.mentions, "mención", "menciones")} en ${count(character.chapters, "capítulo", "capítulos")}`,
    ];
    if (character.speaks) parts.push(`habla ${count(character.speaks, "vez", "veces")}`);
    lines.push(`- Presencia: ${parts.join("; ")}`);
    if (character.first)
      lines.push(
        character.last && character.last !== character.first
          ? `- Entra en «${inline(character.first)}» y se le ve por última vez en «${inline(character.last)}»`
          : `- Solo aparece en «${inline(character.first)}»`,
      );
  }
  if (character.together.length)
    lines.push(
      `- Comparte más capítulos con ${character.together.map(escapeMarkdownText).join(", ")}`,
    );
  for (const { label, value } of character.details) lines.push(`- ${label}: ${inline(value)}`);
  lines.push("");
  return lines;
}

function overviewLines(input: StoryBibleInput): string[] {
  const chapters = input.chapters.filter((chapter) => !chapter.isPart),
    parts = input.chapters.length - chapters.length,
    words = input.chapters.reduce((sum, chapter) => sum + chapter.words, 0);
  const groups = new Map<string, number>();
  for (const { group } of input.characters) groups.set(group, (groups.get(group) ?? 0) + 1);
  const lines = [
    `- Manuscrito: ${parts ? `${count(parts, "parte", "partes")}, ` : ""}${count(chapters.length, "capítulo", "capítulos")} y ${count(words, "palabra", "palabras")}`,
  ];
  if (groups.size)
    lines.push(
      `- Reparto: ${count(input.characters.length, "personaje", "personajes")} (${[...groups]
        .map(([group, total]) => `${group.toLocaleLowerCase("es")}: ${total}`)
        .join("; ")})`,
    );
  if (input.firstPerson)
    lines.push(
      "- El libro parece narrado en primera persona: quien narra se nombra poco, así que su papel propuesto puede quedarse corto.",
    );
  return [...lines, ""];
}

function chapterLines(chapters: readonly BibleChapter[]): string[] {
  return chapters.flatMap((chapter) => {
    const facts = [
      ...(chapter.words ? [count(chapter.words, "palabra", "palabras")] : []),
      ...(chapter.statusLabel ? [escapeMarkdownText(chapter.statusLabel)] : []),
    ].join(" · ");
    if (chapter.isPart)
      return [`### ${escapeMarkdownText(chapter.title)}`, "", ...chapterNotes(chapter, ""), ""];
    return [
      `- **${escapeMarkdownText(chapter.title)}**${facts ? ` · ${facts}` : ""}`,
      ...(chapter.cast.length
        ? [`  - Aparecen: ${chapter.cast.map(escapeMarkdownText).join(", ")}`]
        : []),
      ...chapterNotes(chapter, "  "),
    ];
  });
}

const chapterNotes = (chapter: BibleChapter, indent: string) =>
  chapter.notes.map(({ label, value }) => `${indent}- ${label}: ${inline(value)}`);

export function buildStoryBibleMarkdown(input: StoryBibleInput): string {
  const lines: string[] = [`# Biblia de la historia — ${escapeMarkdownText(input.bookTitle)}`, ""];

  lines.push(...section("De un vistazo", overviewLines(input)));

  const cast: string[] = [];
  let group = "";
  for (const character of input.characters) {
    if (character.group !== group) {
      group = character.group;
      cast.push(`### ${group}`, "");
    }
    cast.push(...characterLines(character));
  }
  if (input.characters.some((character) => character.proposed))
    cast.unshift(
      "_Los papeles sin fijar se proponen según la presencia de cada personaje. Confírmalos en Personajes › Repasar el reparto._",
      "",
    );
  lines.push(...section("Personajes", cast.length ? cast : ["_Sin fichas de personaje._", ""]));

  if (input.duplicates.length)
    lines.push(
      ...section("Fichas que podrían ser la misma persona", [
        ...input.duplicates.map(
          ({ keep, join, reason }) =>
            `- **${escapeMarkdownText(join)}** y **${escapeMarkdownText(keep)}**. ${escapeMarkdownText(reason)}`,
        ),
        "",
      ]),
    );

  const worlds = [...input.worlds].sort(byName);
  lines.push(
    ...section(
      "Mundos y objetos",
      worlds.length === 0 ? ["_Sin fichas de mundo._", ""] : worlds.flatMap(entryLines),
    ),
  );

  const outline = [
    ...chapterLines(input.chapters),
    ...(input.chapters.length ? [""] : []),
    ...(input.planItems.length
      ? [
          "### Ideas sin capítulo todavía",
          "",
          ...input.planItems.map(
            (item) =>
              `- **${escapeMarkdownText(item.title)}** · ${escapeMarkdownText(item.kindLabel)} · ${escapeMarkdownText(item.statusLabel)}${item.summary ? ` — ${inline(item.summary)}` : ""}`,
          ),
          "",
        ]
      : []),
  ];
  lines.push(
    ...section(
      "Trama",
      outline.length ? outline : ["_Sin capítulos ni escenas planificadas._", ""],
    ),
  );

  const relations = [...input.relations].sort(
    (a, b) => a.from.localeCompare(b.from, "es") || a.to.localeCompare(b.to, "es"),
  );
  lines.push(
    ...section(
      "Relaciones",
      relations.length === 0
        ? ["_Sin relaciones registradas._", ""]
        : relations.flatMap((relation) => [
            `- **${escapeMarkdownText(relation.from)}** — **${escapeMarkdownText(
              relation.to,
            )}**: ${escapeMarkdownText(relation.label)}${
              relation.description ? `. ${escapeMarkdownText(relation.description)}` : ""
            }`,
          ]),
    ),
  );

  if (relations.length > 0) lines.push("");
  if (input.foundRelations.length)
    lines.push(
      "### Leídas en el manuscrito, por confirmar",
      "",
      ...input.foundRelations.map(
        (item) =>
          `- **${escapeMarkdownText(item.from)}** es ${escapeMarkdownText(item.label)} de **${escapeMarkdownText(item.to)}** — ${inline(item.chapter)}: «${inline(item.excerpt)}»`,
      ),
      "",
    );

  lines.push(
    ...section(
      "Sin menciones",
      input.missing.length === 0
        ? ["Todas las fichas aparecen al menos una vez en el manuscrito.", ""]
        : [
            "Estas fichas no se mencionan en ninguna sección con texto. Puede que todavía no hayan entrado en el libro o que se nombren con una variante que no está registrada:",
            "",
            ...input.missing
              .map((name) => `- ${escapeMarkdownText(name)}`)
              .sort((a, b) => a.localeCompare(b, "es")),
            "",
          ],
    ),
  );

  const text = lines
    .join(NEWLINE)
    .replace(EMPTY_LINE_RUN, NEWLINE + NEWLINE)
    .trimEnd();

  return `${text}${NEWLINE}`;
}
