/**
 * Lectura del reparto: quién sostiene el libro, quién se repite y quién es qué de quién.
 *
 * Todo sale de contar y citar el manuscrito. Nada se guarda aquí: son propuestas
 * con su prueba delante, y el autor decide.
 */
import { flexibleTerm } from "./entity-mentions";
import { diminutiveBases, readNameContext } from "./personal-context";
import { isGivenName, lexicalName } from "./personal-name";
import { presenceRole, type PresenceRole } from "./presence-role";
import type { CharacterRelationValue, CharacterRoleValue } from "./labels";

export interface CastCharacter {
  id: string;
  name: string;
  aliases: readonly string[];
  role: CharacterRoleValue;
}
export interface CastSection {
  id: string;
  title: string;
  text: string;
}
export interface CastMember {
  id: string;
  name: string;
  role: CharacterRoleValue;
  /** Papel por presencia; nulo si el libro todavía no lo nombra. */
  suggestedRole: PresenceRole | null;
  mentions: number;
  /** Veces que el texto le atribuye la palabra. */
  speaks: number;
  sectionIds: string[];
  /** Con quién comparte más capítulos, de más a menos. */
  together: { id: string; sections: number }[];
}
export interface CastDuplicate {
  keepId: string;
  joinId: string;
  reason: string;
}
export interface CastRelation {
  fromId: string;
  toId: string;
  kind: CharacterRelationValue;
  /** «hermano»: el primero es esto del segundo. */
  label: string;
  excerpt: string;
  sectionId: string;
  sectionTitle: string;
  /** El texto lo dice de los dos; si no, se dedujo de un «su» que puede ser de otro. */
  certain: boolean;
}
export interface CastReading {
  sections: number;
  members: CastMember[];
  duplicates: CastDuplicate[];
  relations: CastRelation[];
  /** Quien narra se nombra poco: contar menciones lo deja por debajo de su peso real. */
  firstPerson: boolean;
}

interface Hit {
  id: string;
  start: number;
  end: number;
}

/** Una sola búsqueda para todos: «Eusebio Rojas» no cuenta además como «Rojas». */
function buildMatcher(characters: readonly CastCharacter[]) {
  const owners = new Map<string, Set<string>>();
  for (const character of characters)
    for (const form of [character.name, ...character.aliases]) {
      const key = lexicalName(form).replace(/\s+/gu, " ").trim();
      if (key.length < 2) continue;
      owners.set(key, (owners.get(key) ?? new Set()).add(character.id));
    }
  const forms = [...owners.keys()].sort((a, b) => b.length - a.length);
  if (!forms.length) return () => [];
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${forms.map(flexibleTerm).join("|")})(?![\\p{L}\\p{N}])`,
    "giu",
  );
  const names = new Map(characters.map((c) => [c.id, lexicalName(c.name)]));
  return (text: string): Hit[] => {
    const hits: Hit[] = [];
    for (const match of text.matchAll(pattern)) {
      // «una rosa» y «los milagros» no son Rosa ni Milagros.
      if (!/^\p{Lu}/u.test(match[0])) continue;
      const key = lexicalName(match[0]).replace(/\s+/gu, " ");
      const found = [...(owners.get(key) ?? [])];
      // Si dos fichas comparten la forma, gana la que se llama exactamente así.
      const id =
        found.length === 1 ? found[0] : found.find((candidate) => names.get(candidate) === key);
      if (id) hits.push({ id, start: match.index, end: match.index + match[0].length });
    }
    return hits;
  };
}

const KIN: Record<string, CharacterRelationValue> = Object.fromEntries([
  ..."madre padre mamá papá hermano hermana hijo hija primo prima tío tía abuelo abuela bisabuelo bisabuela nieto nieta sobrino sobrina suegro suegra yerno nuera cuñado cuñada padrastro madrastra hijastro hijastra ahijado ahijada padrino madrina"
    .split(" ")
    .map((word) => [word, "FAMILY"]),
  ..."esposo esposa marido mujer novio novia prometido prometida pareja viudo viuda exesposo exesposa exmarido exnovio exnovia"
    .split(" ")
    .map((word) => [word, "ROMANCE"]),
  ..."amigo amiga compañero compañera vecino vecina".split(" ").map((word) => [word, "FRIENDSHIP"]),
  ..."socio socia aliado aliada".split(" ").map((word) => [word, "ALLIANCE"]),
  ..."rival".split(" ").map((word) => [word, "RIVALRY"]),
  ..."enemigo enemiga".split(" ").map((word) => [word, "CONFLICT"]),
]) as Record<string, CharacterRelationValue>;
const KIN_WORD = `(${Object.keys(KIN).join("|")})`;
const ADJECTIVE = "(?:\\s+(?:mayor|menor|pequeñ[oa]|único|única|difunt[oa]|mejor|gemel[oa]))?";
/** Entre A y B: «era la hermana de», «, hijo de», «, el mejor amigo de». */
const IS_KIN_OF = new RegExp(
  `^\\s*(?:,\\s*(?:que\\s+)?)?(?:(?:es|era|fue|había sido|sería)\\s+)?(?:(?:el|la|un|una)\\s+)?(?:mejor\\s+|gran\\s+|únic[oa]\\s+)?${KIN_WORD}${ADJECTIVE}\\s+de\\s+(?:don\\s+|doña\\s+)?$`,
  "iu",
);
/** Justo antes de A: «su hermano», «mi hija», con coma opcional. */
const POSSESSED_KIN = new RegExp(
  `(?<![\\p{L}])(su|mi)\\s+(?:mejor\\s+|difunt[oa]\\s+|querid[oa]\\s+|únic[oa]\\s+)?${KIN_WORD}${ADJECTIVE}\\s*,?\\s+$`,
  "iu",
);
/** Tras «la hermana de Lucía, »: el nombre que sigue es ese familiar. */
const KIN_OF_BEFORE = new RegExp(
  `(?<![\\p{L}])(?:el|la)\\s+(?:mejor\\s+|difunt[oa]\\s+|únic[oa]\\s+)?${KIN_WORD}${ADJECTIVE}\\s+de\\s+(?:don\\s+|doña\\s+)?$`,
  "iu",
);
const COUPLED =
  /^\s*,?\s*(?:se\s+(?:casó|casaría|comprometió)|(?:estaba|estuvo)\s+casad[oa])\s+con\s+$/iu;

interface Sighting extends CastRelation {
  strength: number;
}

/** Nombres cuyo género no se ve en la terminación, o que la contradicen. */
const FEMININE = new Set(
  "rocio rosario consuelo amparo socorro charo chelo isabel maribel raquel carmen belen ines mercedes milagros dolores remedios angeles nieves lourdes pilar luz paz sol soledad esther ester ruth abigail judith edith beatriz inmaculada marisol yamileth nicole irene".split(
    " ",
  ),
);
const MASCULINE = new Set(
  "luca borja andrea daniel gabriel rafael miguel manuel samuel joel abel ismael misael ezequiel leonel joaquin martin agustin benjamin fermin valentin andres moises tomas nicolas matias elias isaias jesus luis carlos marcos lucas sebastian julian adrian fabian ivan juan hernan german cristian christian damian esteban simon ramon ruben kevin edwin brayan bryan victor hector oscar cesar omar edgar javier david raul saul jose felipe jorge enrique vicente jaime".split(
    " ",
  ),
);
function gender(word: string): "f" | "m" | null {
  if (FEMININE.has(word)) return "f";
  if (MASCULINE.has(word)) return "m";
  return word.endsWith("a") ? "f" : word.endsWith("o") ? "m" : null;
}
const KIN_GENDER: Record<string, "f" | "m" | null> = {
  madre: "f",
  mama: "f",
  mujer: "f",
  nuera: "f",
  padre: "m",
  papa: "m",
  yerno: "m",
  pareja: null,
  rival: null,
};

/** «Daniel, la hija de…» habla de otra persona de la enumeración. */
function agrees(name: string, label: string): boolean {
  const person = gender(lexicalName(name).split(" ")[0] ?? ""),
    word = lexicalName(label),
    kin = word in KIN_GENDER ? KIN_GENDER[word] : gender(word);
  return !person || !kin || person === kin;
}

function readRelations(
  text: string,
  hits: Hit[],
  section: CastSection,
  names: Map<string, string>,
  out: Sighting[],
) {
  for (const paragraph of text.matchAll(/[^\n]+/gu)) {
    const from = paragraph.index,
      to = from + paragraph[0].length;
    const inside = hits.filter((hit) => hit.start >= from && hit.end <= to);
    const people = new Set(inside.map((hit) => hit.id));
    if (!people.size) continue;
    const isDialogue = /^\s*[—–―-]/u.test(paragraph[0]);
    const speakers = new Set(
      inside
        .filter(
          (hit) => readNameContext(text.slice(from, hit.start), text.slice(hit.end, to)).speech,
        )
        .map((hit) => hit.id),
    );
    const add = (a: string, b: string, word: string, at: Hit, strength: number) => {
      const label = word.toLocaleLowerCase("es");
      if (a === b || !agrees(names.get(a) ?? "", label)) return;
      out.push({
        fromId: a,
        toId: b,
        kind: KIN[label] ?? "OTHER",
        label,
        excerpt: quote(text, at.start, at.end, from, to),
        sectionId: section.id,
        sectionTitle: section.title,
        certain: strength >= 2,
        strength,
      });
    };
    for (const [index, hit] of inside.entries()) {
      const next = inside[index + 1];
      if (next) {
        const between = text.slice(hit.end, next.start);
        const kin = IS_KIN_OF.exec(between);
        if (kin) add(hit.id, next.id, kin[1]!, hit, 3);
        if (COUPLED.test(between)) add(hit.id, next.id, "pareja", hit, 3);
        // «la hermana de Lucía, Mercedes,»
        const apposition = KIN_OF_BEFORE.exec(text.slice(from, hit.start));
        if (apposition && /^\s*,\s+$/u.test(between) && /^\s*[,.]/u.test(text.slice(next.end, to)))
          add(next.id, hit.id, apposition[1]!, hit, 2);
      }
      const owned = POSSESSED_KIN.exec(text.slice(from, hit.start));
      if (!owned) continue;
      const [, whose, word] = owned;
      if (whose!.toLowerCase() === "mi") {
        // Solo si el parlamento dice de quién es la voz.
        const [speaker] = speakers;
        if (isDialogue && speakers.size === 1 && speaker !== hit.id)
          add(hit.id, speaker!, word!, hit, 2);
        continue;
      }
      // «Mariana abrazó a su hija Valentina»: vale si en la frase no hay nadie más.
      const opening = Math.max(
        from,
        ...[...text.slice(from, hit.start).matchAll(/[.!?…]\s+/gu)].map(
          (m) => from + m.index + m[0].length,
        ),
      );
      const before = new Set(
        inside.filter((o) => o.start >= opening && o.end <= hit.start).map((o) => o.id),
      );
      before.delete(hit.id);
      if (before.size === 1) add(hit.id, [...before][0]!, word!, hit, 1);
    }
  }
}

function quote(text: string, start: number, end: number, from: number, to: number): string {
  let a = Math.max(from, start - 90),
    b = Math.min(to, end + 110);
  if (a > from) a += Math.max(0, text.slice(a, start).search(/\s/u));
  if (b < to) b = Math.max(end, text.lastIndexOf(" ", b));
  return `${a > from ? "… " : ""}${text.slice(a, b).trim()}${b < to ? " …" : ""}`;
}

/** Nombre de pila o apellido; «María» no es la «José María» de otra ficha. */
function sharesName(form: string, name: string): boolean {
  const at = form.split(" ").indexOf(name);
  return form === name || at === 0 || (at > 0 && !isGivenName(name));
}

function findDuplicates(
  characters: readonly CastCharacter[],
  mentions: Map<string, number>,
): CastDuplicate[] {
  const found: CastDuplicate[] = [];
  const forms = new Map(
    characters.map((c) => [c.id, [c.name, ...c.aliases].map((form) => lexicalName(form))]),
  );
  for (const character of characters) {
    const name = lexicalName(character.name);
    const others = characters.filter((other) => other.id !== character.id);
    const single = !name.includes(" ");
    const sharing = others.filter((other) =>
      forms.get(other.id)!.some((form) => sharesName(form, name)),
    );
    const push = (other: CastCharacter, reason: string) => {
      // Se conserva la ficha con el nombre más completo; a igualdad, la más nombrada.
      const [keep, join] =
        other.name.split(" ").length > character.name.split(" ").length ||
        (other.name.split(" ").length === character.name.split(" ").length &&
          (mentions.get(other.id) ?? 0) >= (mentions.get(character.id) ?? 0))
          ? [other, character]
          : [character, other];
      const known = found.some(
        (pair) =>
          (pair.keepId === keep.id && pair.joinId === join.id) ||
          (pair.keepId === join.id && pair.joinId === keep.id),
      );
      if (!known) found.push({ keepId: keep.id, joinId: join.id, reason });
    };
    if (single && sharing.length === 1) {
      const other = sharing[0]!;
      push(
        other,
        lexicalName(other.name) === name
          ? "Las dos fichas tienen el mismo nombre."
          : `«${character.name}» también forma parte del nombre de ${other.name}.`,
      );
      continue;
    }
    if (!single || sharing.length) continue;
    const bases = new Set(diminutiveBases(character.name));
    const related = others.filter((other) => {
      const first = forms.get(other.id)!.map((form) => form.split(" ")[0]!);
      return first.some(
        (form) =>
          form !== name &&
          (bases.has(form) ||
            // «Sebas» recorta «Sebastián»; «Mari» recortaría a media docena.
            (name.length >= 4 && form.length >= name.length + 2 && form.startsWith(name))),
      );
    });
    if (related.length === 1)
      push(
        related[0]!,
        `«${character.name}» suele ser la forma corta o cariñosa de ${related[0]!.name.split(" ")[0]}.`,
      );
  }
  return found;
}

/** «Me», «mi» y «yo» fuera de los diálogos delatan a quien cuenta la historia. */
function readsInFirstPerson(sections: readonly CastSection[]): boolean {
  let words = 0,
    own = 0;
  for (const { text } of sections)
    for (const paragraph of text.split("\n")) {
      if (/^\s*[—–―\-«“"]/u.test(paragraph)) continue;
      const found = paragraph.toLocaleLowerCase("es").match(/\p{L}+/gu) ?? [];
      words += found.length;
      own += found.filter((word) => /^(?:yo|me|mi|mis|mí|conmigo)$/u.test(word)).length;
    }
  return words >= 300 && own / words > 0.025;
}

const MAX_RELATIONS = 60;

export function readCast(
  characters: readonly CastCharacter[],
  sections: readonly CastSection[],
): CastReading {
  const chapters = sections.filter((section) => section.text.trim());
  const match = buildMatcher(characters);
  const names = new Map(characters.map((character) => [character.id, character.name]));
  const mentions = new Map<string, number>(),
    speaks = new Map<string, number>(),
    presence = new Map<string, Set<string>>(),
    sightings: Sighting[] = [];
  for (const section of chapters) {
    const hits = match(section.text);
    for (const hit of hits) {
      mentions.set(hit.id, (mentions.get(hit.id) ?? 0) + 1);
      presence.set(hit.id, (presence.get(hit.id) ?? new Set()).add(section.id));
      const start = section.text.lastIndexOf("\n", hit.start) + 1,
        end = section.text.indexOf("\n", hit.end);
      const context = readNameContext(
        section.text.slice(start, hit.start),
        section.text.slice(hit.end, end < 0 ? undefined : end),
      );
      if (context.speech) speaks.set(hit.id, (speaks.get(hit.id) ?? 0) + 1);
    }
    readRelations(section.text, hits, section, names, sightings);
  }

  const order = [...characters].sort(
    (a, b) =>
      (mentions.get(b.id) ?? 0) - (mentions.get(a.id) ?? 0) || a.name.localeCompare(b.name, "es"),
  );
  const topMentions = mentions.get(order[0]?.id ?? "") ?? 0;
  const members = order.map((character, rank): CastMember => {
    const own = presence.get(character.id) ?? new Set<string>();
    return {
      id: character.id,
      name: character.name,
      role: character.role,
      suggestedRole: presenceRole({
        mentions: mentions.get(character.id) ?? 0,
        sections: own.size,
        totalSections: chapters.length,
        topMentions,
        rank,
      }),
      mentions: mentions.get(character.id) ?? 0,
      speaks: speaks.get(character.id) ?? 0,
      sectionIds: chapters.filter((section) => own.has(section.id)).map((section) => section.id),
      together: order
        .filter((other) => other.id !== character.id)
        .map((other) => ({
          id: other.id,
          sections: [...(presence.get(other.id) ?? [])].filter((id) => own.has(id)).length,
        }))
        .filter((other) => other.sections > 0)
        .sort((a, b) => b.sections - a.sections)
        .slice(0, 4),
    };
  });

  // Una pareja puede leerse de los dos lados («hija de», «madre de»): se queda la
  // lectura más repetida y mejor probada, y nunca dos del mismo tipo.
  const totals = new Map<string, { best: Sighting; score: number }>();
  for (const item of sightings) {
    const key = `${item.fromId}|${item.toId}|${item.label}`,
      current = totals.get(key);
    if (!current) totals.set(key, { best: item, score: item.strength });
    else {
      current.score += item.strength;
      if (item.strength > current.best.strength) current.best = item;
      // Un «su» repetido en varios pasajes deja de ser casualidad.
      if (current.score >= 3) current.best = { ...current.best, certain: true };
    }
  }
  const seen = new Set<string>();
  const relations: CastRelation[] = [];
  for (const { best } of [...totals.values()].sort((a, b) => b.score - a.score)) {
    const pair = `${[best.fromId, best.toId].sort().join("|")}|${best.kind}`;
    if (seen.has(pair) || relations.length >= MAX_RELATIONS) continue;
    seen.add(pair);
    const { strength: _strength, ...relation } = best;
    relations.push(relation);
  }

  return {
    sections: chapters.length,
    members,
    duplicates: findDuplicates(characters, mentions),
    relations,
    firstPerson: readsInFirstPerson(chapters),
  };
}
