import type { CharacterCandidate, CharacterEvidence, NarrativeSection } from "./character-analysis";
import {
  ACTION_VERBS,
  extractNameOccurrences,
  KNOWN_PLACES,
  PERSON_TITLES,
  SPEECH_VERBS,
} from "./engine/names";
import { splitSentences } from "./engine/text";
import type { NameOccurrence } from "./engine/types";
import { presenceRole } from "./presence-role";
import { DECLARED_ALIAS, diminutiveBases, readNameContext } from "./personal-context";
import {
  AMBIGUOUS_GIVEN,
  CHARACTER_NAME_VERIFICATION_VERSION,
  GIVEN_NAMES,
  isGivenName,
  lexicalName,
  NAME_PARTICLES,
  NON_PERSON_WORDS,
  personalIdentity,
  personalNameParts,
  SURNAMES,
} from "./personal-name";

export const CHARACTER_NAME_LIMITS = {
  sections: 200,
  totalCharacters: 8_000_000,
  sectionCharacters: 1_000_000,
  occurrences: 30_000,
  candidates: 500,
} as const;
interface VerifiedOccurrence {
  occurrence: NameOccurrence;
  identity: string;
  strong: boolean;
  /** Peso de las pistas personales que rodean a esta aparición. */
  weight: number;
  needsContext: boolean;
  establishesIdentity: boolean;
  reason: string;
}
function inspect(
  occurrence: NameOccurrence,
  declared: ReadonlySet<string>,
): VerifiedOccurrence | null {
  const name = occurrence.text.normalize("NFC"),
    parts = name.split(/\s+/u),
    lexical = parts.map(lexicalName);
  if (
    name.length > 160 ||
    parts.length > 7 ||
    !parts.every(
      (part, index) =>
        (index > 0 && NAME_PARTICLES.has(lexical[index]!)) ||
        /^(?:\p{Lu}[\p{L}\p{M}]*|\p{Lu}{2,})(?:[-'’]\p{L}[\p{L}\p{M}]*)?$/u.test(part),
    )
  )
    return null;
  if (
    lexical.some(
      (part) =>
        (NON_PERSON_WORDS.has(part) && !GIVEN_NAMES.has(part)) ||
        ACTION_VERBS.has(part) ||
        SPEECH_VERBS.has(part),
    )
  )
    return null;
  const start = occurrence.start - occurrence.sentenceStart,
    end = occurrence.end - occurrence.sentenceStart;
  const before = occurrence.sentenceText.slice(0, start),
    after = occurrence.sentenceText.slice(end);
  const beforeWords = lexicalName(before).match(/[\p{L}]+/gu) ?? [],
    afterWords = lexicalName(after).match(/[\p{L}]+/gu) ?? [];
  // «—Espera —dijo Ana» atribuye la voz a Ana, no a la última palabra del diálogo.
  const context = readNameContext(before, after),
    speech = context.speech;
  const titled =
    (PERSON_TITLES.has(beforeWords.at(-1) ?? "") &&
      !["san", "santa"].includes(beforeWords.at(-1) ?? "")) ||
    /(?:^|[^\p{L}])(?:el|la|al|del|don|doña)\s+(?:tío|tía|abuelo|abuela|hermano|hermana|primo|prima|maestro|maestra|compadre|comadre|niño|niña|cura|inspector|inspectora|comisario|comisaria|detective|agente|ingeniero|ingeniera|abogado|abogada|juez|jueza|enfermero|enfermera|cabo)\s+$/iu.test(
      before,
    );
  const named =
    /(?:se llamaba|se llama|se va a llamar|me llamo|su nombre era|su nombre es|llamado|llamada|apodado|apodada|le decían)\s*$/iu.test(
      before,
    );
  const kin =
    /(?:^|\s)(?:mi|tu|su|nuestro|nuestra)\s+(?:tío|tía|hermano|hermana|primo|prima|abuelo|abuela|hijo|hija)\s+$/iu.test(
      before,
    );
  if (
    named &&
    /(?:ciudad|pueblo|distrito|provincia|barrio|empresa|colegio|universidad|calle|avenida|lugar|cueva|río|plaza)\s+(?:se llama(?:ba)?|llamad[oa])\s*$/iu.test(
      before,
    )
  )
    return null;
  const strong = speech || titled || named || kin;
  // El tratamiento de santo forma parte de un topónimo con cualquier preposición.
  if (["san", "santa"].includes(beforeWords.at(-1) ?? "") && !speech) return null;
  if (
    /(?:empresa|banco|universidad|hospital|ministerio|municipalidad|editorial|organización|organizacion|colegio)\s+(?:de\s+)?$/iu.test(
      before,
    )
  )
    return null;
  if (
    !speech &&
    !named &&
    (/^\s+(?:(?:es|era|fue)\s+(?:un|una|el|la)\s+(?:ciudad|pueblo|país|pais|distrito|provincia|localidad|barrio)|(?:queda|quedaba|se encuentra|está situado|esta situado)\s+en)\b/iu.test(
      after,
    ) ||
      /(?:\b(?:a|en|desde|hacia)\s+(?:san|santa)|\b(?:iglesia|hospital|colegio|plaza|universidad)\s+(?:(?:de|del)\s+)?(?:san|santa))\s*$/iu.test(
        before,
      ))
  )
    return null;

  // «El Chino», si el texto ya declaró que así llaman a alguien, sí es una persona.
  const nickname = declared.has(personalIdentity(name));
  // «La Luz» y «Banco Central» no adquieren identidad humana por estar capitalizados.
  if (/(?:^|\s)(?:el|la|los|las|un|una|unos|unas)\s*$/iu.test(before) && !strong && !nickname)
    return null;
  if (occurrence.negativeCue && !strong) return null;
  const namedParts = personalNameParts(name),
    first = lexical[0]!;
  const knownGiven = isGivenName(first),
    surnameOnly = lexical.length === 1 && SURNAMES.has(first);
  const action = afterWords.slice(0, 2).some((word) => ACTION_VERBS.has(word));
  const knownSurname = lexical.some((part, index) => index > 0 && SURNAMES.has(part));
  // Conservar provisionalmente el nombre exacto. Solo se contará si otras frases
  // aportan pruebas personales independientes, incluso en capítulos posteriores.
  const needsContext =
    !strong &&
    ((!knownGiven && !(surnameOnly && action) && !(knownSurname && action)) ||
      (AMBIGUOUS_GIVEN.has(first) && !knownSurname));
  if (!strong && !/[\p{L}\p{N}]/u.test(after + before)) return null;
  return {
    occurrence,
    identity: personalIdentity(name),
    strong,
    weight: strong
      ? 1
      : context.subject
        ? 0.6
        : context.possession || context.object || context.vocative || context.epithet
          ? 0.5
          : 0,
    needsContext,
    establishesIdentity: named || kin || (strong && (isGivenName(name) || titled)),
    reason: needsContext
      ? "Mención de una identidad confirmada en otros pasajes"
      : kin
        ? "Vínculo familiar explícito"
        : named
          ? "Declaración explícita de nombre"
          : speech
            ? "Atribución de habla adyacente"
            : titled
              ? "Tratamiento de persona"
              : namedParts.surnames
                ? "Nombre y posible apellido en contexto narrativo"
                : "Nombre del léxico personal en contexto narrativo",
  };
}

const LOWERCASE_WORD = /(?<![\p{L}\p{M}])\p{Ll}[\p{L}\p{M}]+/gu;
/** Invocaciones y figuras religiosas: aparecen en boca de todos sin ser personajes. */
const INVOCATIONS = new Set(
  "jesus jesucristo cristo jehova virgen satan satanas lucifer luzbel belcebu".split(" "),
);
const DEVOTIONAL = new Set("santisima santisimo crucificado inmaculada nazareno".split(" "));

interface DeclaredAlias {
  owner: string;
  alias: string;
}
interface FormContext {
  total: number;
  /** Apariciones que no abren frase: ahí la mayúscula sí distingue un nombre propio. */
  inner: number;
  place: number;
  article: number;
  /** «el cura de Naya», «los pazos de Ulloa»: procedencia, no persona. */
  origin: number;
  speech: number;
}

const particleIndex = (parts: string[]) =>
  parts.findIndex((part, index) => index > 0 && NAME_PARTICLES.has(lexicalName(part)));

/**
 * «la casa de Beatriz de Félix» o «Batiste de Valencia» no son nombres completos.
 * Tampoco «Álvaro Visita», dos personajes que coinciden una vez en la misma línea.
 * Cada parte vuelve a contarse por separado, con su posición exacta en el texto.
 */
function splitFalseCompounds(occurrences: NameOccurrence[]): NameOccurrence[] {
  const counts = new Map<string, number>(),
    completed = new Map<string, number>();
  for (const { text } of occurrences) {
    const key = personalIdentity(text);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const [key, count] of counts) {
    const [first, ...rest] = key.split(" ");
    if (rest.length) completed.set(first!, Math.max(completed.get(first!) ?? 0, count));
  }
  const count = (parts: string[]) => counts.get(personalIdentity(parts.join(" "))) ?? 0;
  const verdicts = new Map<string, number>();
  const boundary = (text: string): number => {
    const key = personalIdentity(text),
      cached = verdicts.get(key);
    if (cached !== undefined) return cached;
    const parts = text.split(/\s+/u);
    let cut = -1;
    const at = particleIndex(parts);
    if (at > 0) {
      let next = at;
      while (next < parts.length && NAME_PARTICLES.has(lexicalName(parts[next]!))) next++;
      const tail = parts.slice(next),
        head = lexicalName(tail[0] ?? "");
      const surname = SURNAMES.has(head),
        article = next - at > 1;
      if (
        !article &&
        tail.length &&
        ((KNOWN_PLACES.has(head) && (!surname || count(parts) < 3)) ||
          (isGivenName(head) && !surname && count(tail) >= 2) ||
          (!surname && count(parts) < 3 && count(tail) >= 5))
      )
        cut = next;
    } else if (parts.length === 2 && count(parts) === 1) {
      const tail = lexicalName(parts[1]!);
      const [a, b] = [count([parts[0]!]), count([parts[1]!])];
      if (
        !SURNAMES.has(tail) &&
        a >= 5 &&
        b >= 5 &&
        (isGivenName(tail) || (completed.get(personalIdentity(parts[0]!)) ?? 0) >= 3)
      )
        cut = 1;
    }
    verdicts.set(key, cut);
    return cut;
  };
  return occurrences.flatMap((occurrence) => {
    const cut = occurrence.text.includes(" ") ? boundary(occurrence.text) : -1;
    if (cut < 0) return [occurrence];
    const pieces = [...occurrence.text.matchAll(/\S+/gu)];
    let headEnd = cut;
    while (headEnd > 1 && NAME_PARTICLES.has(lexicalName(pieces[headEnd - 1]![0]))) headEnd--;
    const slice = (from: number, to: number): NameOccurrence => {
      const start = pieces[from]!.index,
        end = pieces[to - 1]!.index + pieces[to - 1]![0].length,
        text = occurrence.text.slice(start, end);
      return {
        ...occurrence,
        text,
        normalized: lexicalName(text),
        tokens: lexicalName(text).split(/\s+/u),
        start: occurrence.start + start,
        end: occurrence.start + end,
        negativeCue: from === 0 ? occurrence.negativeCue : null,
      };
    };
    return [slice(0, headEnd), slice(cut, pieces.length)];
  });
}

/** Cómo aparece cada forma en todo el libro, incluidas las menciones que se descartarán. */
function formContexts(occurrences: NameOccurrence[]): Map<string, FormContext> {
  const forms = new Map<string, FormContext>();
  for (const occurrence of occurrences) {
    const key = personalIdentity(occurrence.text),
      form = forms.get(key) ?? { total: 0, inner: 0, place: 0, article: 0, origin: 0, speech: 0 };
    const context = readNameContext(
      occurrence.sentenceText.slice(0, occurrence.start - occurrence.sentenceStart),
      occurrence.sentenceText.slice(occurrence.end - occurrence.sentenceStart),
    );
    form.total++;
    if (!context.initial) form.inner++;
    if (context.place) form.place++;
    if (context.article) form.article++;
    if (context.origin) form.origin++;
    if (context.speech) form.speech++;
    forms.set(key, form);
  }
  return forms;
}

function isPlausibleForm(
  text: string,
  form: FormContext | undefined,
  commonWords: Map<string, number>,
): boolean {
  if (!form) return true;
  const parts = text.split(/\s+/u).map(lexicalName);
  if (parts.some((part) => DEVOTIONAL.has(part))) return false;
  // «Carlos II» o «Fernando VII» son referencias históricas, no fichas de la novela.
  if (parts.length > 1 && /^[IVX]{1,5}$/u.test(text.split(/\s+/u).at(-1)!)) return false;
  if (parts.length > 1) return true;
  // «Verá» abre frase con mayúscula, y sin tilde es un apellido.
  if (/rá$/u.test(text) && form.speech < 2) return false;
  if (INVOCATIONS.has(parts[0]!)) return form.speech >= 2;
  const given = isGivenName(parts[0]!),
    known = given || SURNAMES.has(parts[0]!);
  const origin = known && !KNOWN_PLACES.has(parts[0]!) ? 0.7 : 0.5;
  if (!given && form.total >= 4 && form.origin / form.total > origin && form.speech < 3)
    return false;
  // Se comporta como lugar: «en Vetusta», «hacia Vetusta», «la ciudad de Vetusta».
  const limit = given ? 0.45 : KNOWN_PLACES.has(parts[0]!) ? 0.15 : known ? 0.35 : 0.25;
  if (form.total >= 4 && form.place / form.total > limit && form.speech < 3) return false;
  if (known) return true;
  // Una palabra corriente que solo abre frases no es un nombre propio.
  const common = commonWords.get(parts[0]!) ?? 0;
  return !(common > 3 && common > form.inner * 2 && form.speech < 2);
}

function hasNarrativeAgency(
  list: VerifiedOccurrence[],
  form: FormContext | undefined,
  commonWords: Map<string, number>,
): boolean {
  if (!form || !form.inner) return false;
  const text = list[0]!.occurrence.text;
  const active = list.filter((item) => item.weight > 0),
    weight = active.reduce((sum, item) => sum + item.weight, 0);
  // Dos pasajes, no dos palabras de la misma frase.
  const passages = new Set(active.map(({ occurrence: o }) => `${o.sectionId}:${o.sentenceStart}`))
    .size;
  if (passages < 3 || weight < 1.8 || weight / form.total < 0.12) return false;
  if (form.place / form.total > 0.2 || form.article / form.total > 0.5) return false;
  return text.includes(" ") || (commonWords.get(lexicalName(text)) ?? 0) <= form.inner * 0.3;
}

/** «Lucía, a quien todos llamaban Lucha»: el texto une las dos formas, no una conjetura. */
function declaredAliases(text: string, occurrences: NameOccurrence[]): DeclaredAlias[] {
  const found: DeclaredAlias[] = [];
  for (const match of text.matchAll(DECLARED_ALIAS)) {
    const owner = occurrences.find(
      (item) => item.end <= match.index && /^\s*[,(]?\s*$/u.test(text.slice(item.end, match.index)),
    );
    if (owner && personalIdentity(owner.text) !== personalIdentity(match[1]!))
      found.push({ owner: owner.text, alias: match[1]! });
  }
  return found;
}

/** Une formas de la misma persona y deja separadas las que podrían ser de varias. */
function resolveIdentities(
  reverse: Map<string, VerifiedOccurrence[]>,
  declared: DeclaredAlias[],
  confirmed: Set<string>,
) {
  const surface = (key: string) => reverse.get(key)![0]!.occurrence.text;
  const size = (key: string) => reverse.get(key)?.length ?? 0;
  const parent = new Map([...reverse.keys()].map((key) => [key, key]));
  const root = (key: string): string => {
    let current = key;
    while (parent.get(current) !== current) current = parent.get(current)!;
    return current;
  };
  // «Pompeyo Guimarán»: aunque el léxico no conozca el apellido, si ambas partes
  // andan sueltas por el libro son el nombre y el apellido de la misma persona.
  const nameParts = (key: string) => {
    const parts = personalNameParts(surface(key));
    if (parts.surnames) return parts;
    const [given, ...rest] = surface(key).split(/\s+/u);
    return rest.length === 1 && reverse.has(personalIdentity(rest[0]!)) && !isGivenName(rest[0]!)
      ? { givenNames: given!, surnames: rest[0]! }
      : parts;
  };
  const complete = [...reverse.keys()].filter((key) => {
    const parts = nameParts(key);
    return parts.givenNames && parts.surnames;
  });
  // «Ana Ozores» y «Ana Ozores de Quintanar»: la forma larga prolonga a la corta.
  for (const short of complete) {
    const longer = complete.filter((key) => key !== short && key.startsWith(`${short} `));
    const tops = longer.filter((key) => !longer.some((o) => o !== key && key.startsWith(`${o} `)));
    if (tops.length !== 1) continue;
    const [keep, join] = size(short) > size(tops[0]!) * 2 ? [short, tops[0]!] : [tops[0]!, short];
    if (root(keep) !== root(join)) parent.set(root(join), root(keep));
  }
  const owners = new Map<string, Set<string>>();
  for (const identity of complete) {
    const parts = nameParts(identity);
    const variants = [
      parts.givenNames,
      parts.givenNames.split(" ")[0]!,
      parts.surnames,
      parts.surnames.split(" ").find((part) => !NAME_PARTICLES.has(lexicalName(part))) ??
        parts.surnames,
    ];
    for (const variant of variants) {
      const key = personalIdentity(variant);
      if (!key || key === identity || !reverse.has(key) || root(key) === root(identity)) continue;
      // Una sola coincidencia no convierte en apellido a alguien con vida propia en el libro.
      if (
        key === personalIdentity(parts.surnames) &&
        size(identity) === 1 &&
        size(key) >= 5 &&
        !SURNAMES.has(key) &&
        isGivenName(variant)
      )
        continue;
      const roots = owners.get(key) ?? new Set<string>();
      roots.add(root(identity));
      owners.set(key, roots);
    }
  }
  const ambiguous = new Map<string, string[]>(),
    discarded = new Set<string>();
  for (const [variant, roots] of owners) {
    if (parent.get(variant) !== variant) continue;
    const ranked = [...roots].map(root).sort((a, b) => size(b) - size(a));
    if (new Set(ranked).size === 1) {
      parent.set(variant, ranked[0]!);
      continue;
    }
    const [first, second] = ranked as [string, string];
    // Un homónimo citado de pasada no impide reconocer al personaje habitual.
    if (size(first) >= 5 && size(first) >= size(second) * 5) {
      parent.set(variant, first);
      continue;
    }
    for (const owner of ranked)
      ambiguous.set(owner, [...new Set([...(ambiguous.get(owner) ?? []), surface(variant)])]);
    // Si la forma corta domina el libro, se propone sola y el autor decide de quién es.
    const total = ranked.reduce((sum, key) => sum + size(key), 0);
    if (size(variant) <= total || !confirmed.has(variant)) discarded.add(variant);
  }
  for (const { owner, alias } of declared) {
    const from = personalIdentity(alias),
      to = personalIdentity(owner);
    if (!reverse.has(from) || !reverse.has(to) || root(from) === root(to)) continue;
    parent.set(root(from), root(to));
  }
  const resolved = new Map<string, VerifiedOccurrence[]>(),
    aliases = new Map<string, string[]>();
  for (const [key, list] of reverse) {
    if (discarded.has(key)) continue;
    const owner = root(key);
    resolved.set(owner, [...(resolved.get(owner) ?? []), ...list]);
    if (owner !== key) aliases.set(owner, [...(aliases.get(owner) ?? []), surface(key)]);
  }
  for (const list of aliases.values())
    list.sort(
      (a, b) => size(personalIdentity(b)) - size(personalIdentity(a)) || a.length - b.length,
    );
  return { resolved, aliases, ambiguous };
}

/** Presencia, no importancia literaria: el autor confirma o cambia el papel en la ficha. */
function suggestRoles(
  results: CharacterCandidate[],
  resolved: Map<string, VerifiedOccurrence[]>,
  sections: readonly NarrativeSection[],
) {
  const totalSections = sections.filter((section) => section.text.trim()).length,
    ranked = [...results].sort((a, b) => b.mentions - a.mentions);
  for (const [rank, item] of ranked.entries()) {
    const mentions = resolved.get(personalIdentity(item.name)) ?? [];
    item.nameVerification!.suggestedRole =
      presenceRole({
        mentions: item.mentions,
        sections: new Set(mentions.map((m) => m.occurrence.sectionId)).size,
        totalSections,
        topMentions: ranked[0]!.mentions,
        rank,
      }) ?? "OTHER";
  }
}

/** Avisa de posibles diminutivos sin unirlos: Abelín puede ser el nieto de Abel. */
function relateDiminutives(results: CharacterCandidate[]) {
  const byName = new Map<string, CharacterCandidate[]>();
  for (const item of results)
    for (const form of new Set([item.name, ...item.aliases].map((name) => lexicalName(name)))) {
      const first = form.split(" ")[0]!;
      byName.set(first, [...new Set([...(byName.get(first) ?? []), item])]);
    }
  for (const item of results) {
    if (item.name.includes(" ")) continue;
    for (const base of diminutiveBases(item.name))
      for (const other of byName.get(base) ?? []) {
        if (other === item) continue;
        for (const [a, b] of [
          [item, other],
          [other, item],
        ] as const) {
          const list = (a.nameVerification!.possibleSameAs ??= []);
          if (!list.includes(b.name) && list.length < 5) list.push(b.name);
        }
      }
  }
}

/** Cita alrededor del nombre, sin empezar ni acabar a media palabra. */
function excerptOf(o: NameOccurrence): string {
  const text = o.sentenceText;
  let start = Math.max(0, o.start - o.sentenceStart - 80),
    end = Math.min(text.length, o.end - o.sentenceStart + 180);
  if (start > 0) start += Math.max(0, text.slice(start).search(/\s/u));
  if (end < text.length) end = Math.max(o.end - o.sentenceStart, text.lastIndexOf(" ", end));
  return `${start > 0 ? "… " : ""}${text.slice(start, end).trim()}${end < text.length ? " …" : ""}`;
}

/** Ida: formas/contexto. Vuelta: revisar cada aparición desde el final y contrastar identidad. */
export function verifyCharacterNamesResult(sections: readonly NarrativeSection[]): {
  candidates: CharacterCandidate[];
  limitsHit: string[];
} {
  const limitsHit = new Set<string>();
  if (sections.length > CHARACTER_NAME_LIMITS.sections) limitsHit.add("secciones");
  let forward: NameOccurrence[] = [];
  const commonWords = new Map<string, number>(),
    declared: DeclaredAlias[] = [];
  let characters = 0;
  for (const [index, section] of sections.slice(0, CHARACTER_NAME_LIMITS.sections).entries()) {
    const text = section.text.slice(
      0,
      Math.min(
        CHARACTER_NAME_LIMITS.sectionCharacters,
        CHARACTER_NAME_LIMITS.totalCharacters - characters,
      ),
    );
    characters += text.length;
    if (text.length < section.text.length) limitsHit.add("caracteres");
    if (!text.trim()) {
      if (characters >= CHARACTER_NAME_LIMITS.totalCharacters) break;
      continue;
    }
    const sentences = splitSentences(text);
    for (const word of text.match(LOWERCASE_WORD) ?? []) {
      const key = lexicalName(word);
      commonWords.set(key, (commonWords.get(key) ?? 0) + 1);
    }
    const firstOfSection = forward.length;
    forward.push(
      ...extractNameOccurrences(
        { id: section.id ?? `section-${index}`, title: section.title, order: index, content: text },
        sentences,
        { includeWeakCandidates: true },
      ).slice(0, CHARACTER_NAME_LIMITS.occurrences - forward.length),
    );
    declared.push(...declaredAliases(text, forward.slice(firstOfSection)));
    if (forward.length >= CHARACTER_NAME_LIMITS.occurrences) {
      limitsHit.add("apariciones candidatas");
      break;
    }
  }
  forward = splitFalseCompounds(forward);
  const rawCounts = new Map<string, number>(),
    rawSeen = new Set<string>();
  const sentenceNames = new Map<string, Set<string>>();
  for (const occurrence of forward) {
    const key = `${occurrence.sectionId}:${occurrence.start}:${occurrence.end}`;
    if (rawSeen.has(key)) continue;
    rawSeen.add(key);
    const identity = personalIdentity(occurrence.text);
    rawCounts.set(identity, (rawCounts.get(identity) ?? 0) + 1);
    const sentenceKey = `${occurrence.sectionId}:${occurrence.sentenceStart}`,
      names = sentenceNames.get(sentenceKey) ?? new Set<string>();
    names.add(identity);
    sentenceNames.set(sentenceKey, names);
  }
  const forms = formContexts(forward);
  const declaredForms = new Set(declared.map(({ alias }) => personalIdentity(alias)));
  const reverse = new Map<string, VerifiedOccurrence[]>(),
    seen = new Set<string>();
  for (let i = forward.length - 1; i >= 0; i--) {
    const verified = inspect(forward[i]!, declaredForms);
    if (!verified) continue;
    if (
      !declaredForms.has(verified.identity) &&
      !isPlausibleForm(verified.occurrence.text, forms.get(verified.identity), commonWords)
    )
      continue;
    const key = `${verified.occurrence.sectionId}:${verified.occurrence.start}:${verified.occurrence.end}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const list = reverse.get(verified.identity) ?? [];
    list.push(verified);
    reverse.set(verified.identity, list);
  }
  // Ni la frecuencia sola ni las mayúsculas crean una ficha. Una declaración
  // explícita, dos atribuciones o un nombre conocido con trato personal sí
  // permiten contrastar las menciones narrativas de esa misma forma.
  const confirmed = new Set<string>([...declaredForms].filter((key) => reverse.has(key)));
  for (const [key, list] of reverse) {
    const anchors = list.filter((item) => item.strong);
    if (anchors.length >= 2 || anchors.some((item) => item.establishesIdentity)) confirmed.add(key);
    // Un nombre inventado también se delata por lo que hace: varias acciones,
    // rasgos y tratos distintos, repartidos por el libro, valen como habla.
    if (hasNarrativeAgency(list, forms.get(key), commonWords)) confirmed.add(key);
    // Un apellido que figura solo puede no estar en el léxico. Se contrasta
    // con una forma completa observada y se resuelve su ambigüedad más abajo.
    const first = list[0]!.occurrence;
    if (first.text.includes(" ") && list.some((item) => !item.needsContext)) {
      const parts = personalNameParts(first.text);
      if (parts.givenNames && parts.surnames && !isGivenName(parts.surnames)) {
        confirmed.add(personalIdentity(parts.surnames));
      }
    }
  }
  for (const [key, list] of reverse) {
    if (confirmed.has(key)) continue;
    const form = personalNameParts(list[0]!.occurrence.text);
    const fullName =
      form.givenNames &&
      form.surnames &&
      confirmed.has(personalIdentity(form.givenNames)) &&
      form.surnames.split(" ").some((word) => SURNAMES.has(lexicalName(word)));
    if (fullName) continue;
    const valid = list.filter((item) => !item.needsContext);
    if (valid.length) reverse.set(key, valid);
    else reverse.delete(key);
  }
  const { resolved, aliases, ambiguous } = resolveIdentities(reverse, declared, confirmed);
  const results: CharacterCandidate[] = [];
  for (const [identity, mentions] of resolved) {
    if (mentions.length < 2) continue;
    // Quien solo es citado (un autor, un personaje histórico) no actúa ni recibe trato.
    // Un nombre de pila que se repite se conserva: puede ser el gran ausente del libro.
    const cited = !mentions.some((item) => item.weight > 0);
    if (cited && (mentions.length < 3 || !isGivenName(mentions[0]!.occurrence.text))) continue;
    const original = reverse.get(identity)!;
    const preferred = [...original].sort(
      (a, b) =>
        Number(b.strong) - Number(a.strong) ||
        a.occurrence.sectionOrder - b.occurrence.sectionOrder ||
        a.occurrence.start - b.occurrence.start,
    )[0]!;
    const name = preferred.occurrence.text.normalize("NFC"),
      parts = personalNameParts(name);
    // La vuelta debe encontrar dos apariciones distintas; no se cuentan tokens interiores como alias.
    const strongMentions = mentions.filter((item) => item.strong).length;
    const confidence = Math.min(
      0.96,
      0.72 +
        Math.min(0.08, (mentions.length - 2) * 0.02) +
        (strongMentions ? 0.08 : 0) +
        (parts.surnames ? 0.04 : 0),
    );
    const ordered = [
      preferred,
      ...mentions
        .filter((m) => m !== preferred)
        .sort(
          (a, b) =>
            a.occurrence.sectionOrder - b.occurrence.sectionOrder ||
            a.occurrence.start - b.occurrence.start,
        ),
    ];
    const evidence: CharacterEvidence[] = ordered.slice(0, 5).map(({ occurrence: o, strong }) => ({
      section: o.sectionTitle,
      sectionId: o.sectionId,
      nameUsed: o.text,
      excerpt: excerptOf(o),
      confidence,
      kind: strong && o.hasSpeechCue ? "dialogue" : "entity",
    }));
    let age: string | undefined, description: string | undefined;
    for (const { occurrence: o } of ordered) {
      const tail = o.sentenceText.slice(o.end - o.sentenceStart);
      const ageMatch = /^\s*,?\s*(?:a sus|de|tenía|tiene|cumplió)\s+(\d{1,3})\s+años/iu.exec(tail);
      if (ageMatch && Number(ageMatch[1]) <= 125) age = ageMatch[1];
      if (
        /^\s+(?:tenía|tiene|era|es)\s+(?:(?![.!?]).){0,50}(?:ojos|cabello|pelo)\s+/iu.test(tail) &&
        ![...(sentenceNames.get(`${o.sectionId}:${o.sentenceStart}`) ?? [])].some(
          (key) =>
            key !== identity &&
            !(aliases.get(identity) ?? []).some((alias) => personalIdentity(alias) === key),
        )
      )
        description = o.sentenceText.slice(0, 500);
    }
    results.push({
      name,
      mentions: mentions.length,
      role: "SECONDARY",
      confidence,
      evidence,
      aliases: aliases.get(identity) ?? [],
      ...(age ? { age } : {}),
      ...(description ? { description } : {}),
      nameVerification: {
        ...parts,
        algorithm: CHARACTER_NAME_VERIFICATION_VERSION,
        forwardMentions: [identity, ...(aliases.get(identity) ?? []).map(personalIdentity)].reduce(
          (count, key) => count + (rawCounts.get(key) ?? 0),
          0,
        ),
        reverseMentions: mentions.length,
        strongPersonalMentions: strongMentions,
        ambiguousVariants: ambiguous.get(identity) ?? [],
        reasons: [...new Set(mentions.map((item) => item.reason))].slice(0, 5),
      },
    });
  }
  suggestRoles(results, resolved, sections);
  relateDiminutives(results);
  if (results.length > CHARACTER_NAME_LIMITS.candidates) limitsHit.add("personajes");
  return {
    limitsHit: [...limitsHit],
    candidates: results
      .sort((a, b) => b.mentions - a.mentions || a.name.localeCompare(b.name, "es"))
      .slice(0, CHARACTER_NAME_LIMITS.candidates),
  };
}

export function verifyCharacterNames(sections: readonly NarrativeSection[]): CharacterCandidate[] {
  return verifyCharacterNamesResult(sections).candidates;
}
