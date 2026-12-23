/**
 * Pistas de que una forma con mayúscula nombra a una persona.
 *
 * Son reglas locales y explicables: nada sale del servidor. Se separan en
 * «fuertes» (habla, tratamiento, parentesco, declaración de nombre) y «débiles»
 * (sujeto de una acción, rasgo o posesión, complemento de persona, vocativo).
 * Una pista débil nunca basta: el verificador exige que se repitan en el libro.
 */
import { ACTION_VERBS, SPEECH_VERBS } from "./engine/names";
import { lexicalName } from "./personal-name";

/** Verbos de habla en pasado: tras o ante un nombre atribuyen la voz sin ambigüedad. */
const SPEECH_PAST = `dijo decía preguntó preguntaba respondió respondía contestó contestaba susurró susurraba gritó gritaba murmuró murmuraba replicó replicaba exclamó exclamaba añadió añadía agregó agregaba repuso reponía insistió insistía continuó prosiguió interrumpió explicó explicaba comentó comentaba aseguró afirmó afirmaba aclaró advirtió confesó admitió reconoció sentenció bromeó musitó balbuceó tartamudeó protestó ordenó suplicó rogó pidió propuso sugirió sollozó gimió gruñó bufó resopló rió intervino objetó concluyó reclamó soltó espetó masculló chilló vociferó articuló corrigió repitió observó apuntó indicó anunció prometió juró mintió ironizó inquirió interrogó saludó llamó quiso`;
/** En presente coinciden con sustantivos y otros usos: solo cuentan pegados al guion. */
const SPEECH_PRESENT = `dice pregunta responde contesta susurra grita murmura replica exclama añade agrega repone insiste explica comenta asegura afirma aclara advierte confiesa admite protesta ordena suplica ruega pide propone sugiere solloza gruñe interviene concluye repite`;
const alternatives = (value: string) => value.trim().split(/\s+/u).join("|");
const PAST = alternatives(SPEECH_PAST);
const PRESENT = alternatives(SPEECH_PRESENT);
const DASH = '[—–―\\-»”"]';
const CLITICS =
  "(?:(?:no|ya|también|solo|sólo|apenas|nunca|siempre|ni|me|te|le|les|nos|se|lo|la|los|las)\\s+){0,3}";
const TITLE_BEFORE = "(?:(?:el|la|don|doña|señor|señora|doctor|doctora|padre|tío|tía)\\s+){0,2}";

const SPEECH_BEFORE = new RegExp(
  `(?<![\\p{L}])(?:${PAST})(?:le|les|me|se|nos)?(?:\\s*,?\\s+(?:entonces|al fin|por fin|de nuevo|también)\\s*,?)?\\s+${TITLE_BEFORE}$`,
  "iu",
);
const PRESENT_BEFORE = new RegExp(
  `${DASH}\\s*(?:(?:me|te|le|les|nos|se)\\s+)?(?:${PRESENT}|dice)\\s+${TITLE_BEFORE}$`,
  "iu",
);
const SPEECH_AFTER = new RegExp(`^\\s*(?:${PAST}|dice|pregunta|responde)(?![\\p{L}])`, "iu");
const SPEECH_AFTER_CLITIC = new RegExp(
  `^\\s+(?:no\\s+)?(?:me|te|le|les|nos)\\s+(?:${PAST}|dice|pregunta|responde)(?![\\p{L}])`,
  "iu",
);
const SUBJECT = new RegExp(`^\\s+${CLITICS}(\\p{Ll}[\\p{L}\\p{M}]*)`, "u");

const STATIVE = new Set(
  `fue era es ser estaba estuvo habia hubo tenia tuvo quedaba quedo parecia parecio existia empezo comenzo termino crecio cambio nacio vivia podia debia seria estaria tendria habria podria deberia
  todavia compania policia alegria energia fantasia mayoria poesia filosofia teoria geografia historia dia via tia guia espia melodia armonia mania sabiduria cobardia cercania lejania galeria libreria panaderia carniceria`
    .trim()
    .split(/\s+/u),
);
/** Presentes propios de personas; el presente regular es indistinguible de un sustantivo. */
const PRESENT_HUMAN = new Set(
  `mira sonrie camina corre llora rie asiente niega suspira abraza besa piensa recuerda siente cree sabe quiere escucha observa duda entra sale llega vuelve sube baja abre cierra toma deja espera sigue levanta sienta calla habla coge agarra`.split(
    /\s+/u,
  ),
);

/** «Ana cerró», «Ana no lo sabía», «Ana sonríe». Los verbos de estado no humanizan. */
export function isPersonalSubject(after: string): boolean {
  const verb = SUBJECT.exec(after)?.[1]?.toLocaleLowerCase("es");
  if (!verb) return false;
  const plain = lexicalName(verb);
  if (STATIVE.has(plain)) return false;
  if (PRESENT_HUMAN.has(plain) || SPEECH_VERBS.has(plain)) return true;
  if (/(?:ó|aba|ía)$/u.test(verb) && verb.length > 3) return true;
  if (
    /^(?:hizo|vino|puso|supo|pudo|trajo|vio|dio|cayó|oyó|leyó|iba|veía|fingió|sintió)$/u.test(verb)
  )
    return true;
  return /(?:ar|er|ir)on$/u.test(verb) ? false : ACTION_VERBS.has(plain) && /[óa]$/u.test(verb);
}

function isInvertedSubject(before: string): boolean {
  const verb = INVERTED.exec(before)?.[1]?.toLocaleLowerCase("es");
  return !!verb && verb.length > 3 && !STATIVE.has(lexicalName(verb));
}

const POSSESSED =
  /(?:^|\s)(?:ojos|mano|manos|voz|cara|rostro|mirada|cabeza|boca|labios|cuello|hombro|hombros|brazo|brazos|dedos|pecho|espalda|pelo|cabello|cuerpo|corazón|sonrisa|lágrimas|frente|mejilla|mejillas|oído|regazo|cama|cuarto|habitación|dormitorio|vestido|madre|padre|hermano|hermana|hijo|hija|hijos|esposo|esposa|marido|mujer|novio|novia|abuelo|abuela|tío|tía|primo|prima|amigo|amiga|muerte|vida|nombre|respuesta|palabras|silencio|risa|llanto|presencia|ausencia|figura|paciencia|carácter)\s+de\s+$/iu;

/** «Volvió Monote», «cogía Nelet»: sujeto pospuesto, muy común en la narración. */
const INVERTED = /(?:^|[^\p{L}])(\p{Ll}[\p{L}\p{M}]*(?:ó|aba|ía))\s+$/u;
/** «el pobre Pascual», «la pequeña Inés»: el adjetivo humaniza sin ser un tratamiento. */
const EPITHET =
  /(?:^|[^\p{L}])(?:el|la|mi|tu|su|al|del|querid[oa]|aquel|aquella)\s+(?:pobre|joven|viej[oa]|pequeñ[oa]|buen|buena|infeliz|querid[oa]|dulce|valiente|difunt[oa]|bella|hermos[oa]|testarud[oa]|tímid[oa]|ingenu[oa]|terco|terca)\s+$/iu;
const PERSON_OBJECT =
  /(?:^|\s)(?:(?:mir|abraz|bes|llam|salud|escuch|observ|esper|busc|encontr|contempl|ayud|acompañ|consol|acarici|am|odi|bast|pregunt|entreg|cont|golpe|mat|despert|cuid|visit|detest|respet|perdon|record|extrañ|siguió|vio|veía|conoc|quer|quis|dijo|decía|dio|pidi|respondi|contest|sonri)[\p{L}\p{M}]*)\s+a\s+$/iu;
const MOTION =
  /(?:^|\s)(?:fue|fueron|fui|ir|iba|iban|vamos|viaj\p{L}*|lleg\p{L}*|volv\p{L}*|vuelta|regres\p{L}*|march\p{L}*|vino|vine|venir|mud\p{L}*|camino|rumbo|viaje|traslad\p{L}*|bajó|subió)\s+a\s+$/iu;
const LOCATIVE = /(?:^|[^\p{L}])(?:en|hacia|desde|hasta)\s+$/iu;
const LANDMARK =
  /(?:^|\s)(?:ciudad|pueblo|distrito|provincia|región|departamento|barrio|calle|avenida|plaza|río|valle|isla|puerto|playa|cerro|hacienda|estación|país|hotel|bar|café|teatro|cine|iglesia|parque|universidad|colegio|hospital|banco|empresa)\s+(?:de\s+|del\s+)?$/iu;

export interface NameContext {
  speech: boolean;
  subject: boolean;
  possession: boolean;
  object: boolean;
  vocative: boolean;
  epithet: boolean;
  place: boolean;
  article: boolean;
  origin: boolean;
  initial: boolean;
}

/** Lee lo que rodea a una aparición; no decide, solo describe. */
export function readNameContext(before: string, after: string): NameContext {
  const opening = !/[\p{L}\p{N}]/u.test(before);
  // «—Ven, Ana.» y «—Ana, ven.»: trato directo dentro de un parlamento.
  const dialogue = /[—–―«“"¡¿]/u.test(before) || /^\s*-/u.test(before);
  const lead = before.slice(-60);
  return {
    speech:
      SPEECH_BEFORE.test(lead) ||
      PRESENT_BEFORE.test(lead) ||
      SPEECH_AFTER.test(after) ||
      SPEECH_AFTER_CLITIC.test(after),
    subject: isPersonalSubject(after) || isInvertedSubject(lead),
    epithet: EPITHET.test(lead),
    possession: POSSESSED.test(lead),
    object: PERSON_OBJECT.test(lead) && !MOTION.test(lead),
    vocative:
      dialogue &&
      ((/,\s*$/u.test(before) && /^\s*[,.!?…—–-]/u.test(after)) ||
        (/[—–―\-«“"¡¿]\s*$/u.test(before) && /^\s*[,!?]/u.test(after))),
    place: LOCATIVE.test(lead) || LANDMARK.test(lead) || MOTION.test(lead),
    article: /(?:^|[^\p{L}])(?:el|la|los|las|un|una|unos|unas|al|del)\s*$/iu.test(lead),
    origin: /(?:^|\s)de\s+$/iu.test(lead) && !POSSESSED.test(lead),
    initial: opening || /[—–―\-«“"¡¿:.!?]\s*$/u.test(before),
  };
}

const HYPOCORISTICS: Record<string, string[]> = {
  pepe: ["jose"],
  pepa: ["josefa"],
  pepito: ["jose"],
  paco: ["francisco"],
  pancho: ["francisco"],
  curro: ["francisco"],
  kiko: ["francisco"],
  fran: ["francisco"],
  paca: ["francisca"],
  pacha: ["francisca"],
  lola: ["dolores"],
  loli: ["dolores"],
  nacho: ["ignacio"],
  beto: ["alberto", "roberto", "gilberto", "heriberto"],
  tito: ["alberto", "roberto"],
  lucho: ["luis"],
  lucha: ["lucia", "luisa"],
  charo: ["rosario"],
  chayo: ["rosario"],
  chela: ["graciela"],
  chelo: ["consuelo"],
  conchita: ["concepcion"],
  concha: ["concepcion"],
  cuca: ["maria"],
  toño: ["antonio"],
  tono: ["antonio"],
  tonio: ["antonio"],
  nando: ["fernando"],
  fer: ["fernando", "fernanda"],
  chucho: ["jesus"],
  chuy: ["jesus"],
  memo: ["guillermo"],
  guille: ["guillermo"],
  willy: ["guillermo"],
  lalo: ["eduardo"],
  edu: ["eduardo"],
  quique: ["enrique"],
  kike: ["enrique"],
  perico: ["pedro"],
  pili: ["pilar"],
  mili: ["milagros"],
  meche: ["mercedes"],
  merche: ["mercedes"],
  tere: ["teresa"],
  maite: ["maria"],
  maruja: ["maria"],
  mari: ["maria"],
  javi: ["javier"],
  dani: ["daniel", "daniela"],
  santi: ["santiago"],
  seba: ["sebastian"],
  andy: ["andres", "andrea"],
  gabi: ["gabriel", "gabriela"],
  gaby: ["gabriela", "gabriel"],
  vale: ["valeria", "valentina"],
  nati: ["natalia"],
  cata: ["catalina"],
  caro: ["carolina"],
  isa: ["isabel"],
  chabela: ["isabel"],
  susi: ["susana"],
  vane: ["vanessa"],
  mati: ["matias", "matilde"],
  rafa: ["rafael"],
  manu: ["manuel", "manuela"],
  manolo: ["manuel"],
  manolito: ["manuel"],
  juancho: ["juan"],
  nico: ["nicolas"],
  alex: ["alejandro", "alejandra"],
  sandro: ["alejandro"],
  goyo: ["gregorio"],
  chema: ["jose"],
  bea: ["beatriz"],
  betty: ["beatriz"],
  nena: ["elena"],
  lena: ["elena", "magdalena"],
  malena: ["magdalena"],
  lupe: ["guadalupe"],
  polo: ["leopoldo"],
  neto: ["ernesto"],
  quico: ["francisco"],
  cris: ["cristina", "cristian"],
};

/** Nombres de los que esta forma podría ser diminutivo o apodo habitual. */
export function diminutiveBases(value: string): string[] {
  const word = lexicalName(value),
    bases = new Set(HYPOCORISTICS[word] ?? []);
  const stem = /^(\p{L}{2,}?)(?:c|z)?(?:it|ill|ic)([oa])s?$/u.exec(word);
  if (stem) {
    const [, root, vowel] = stem;
    for (const base of [`${root}${vowel}`, root!, `${root}e`, `${root}o`, `${root}a`])
      bases.add(base.replace(/gu([oa])$/u, "g$1").replace(/qu([oa])$/u, "c$1"));
    if (/qu$/u.test(root!)) bases.add(`${root!.slice(0, -2)}co`);
  }
  bases.delete(word);
  return [...bases].filter((base) => base.length >= 3);
}

/**
 * «Lucía, a quien todos llamaban Lucha»: el propio texto declara el sobrenombre.
 * El nombre y la fórmula deben ir seguidos; «Pedro reina y otro, al que llaman Trampas»
 * habla de dos personas.
 */
export const DECLARED_ALIAS =
  /(?:apodad[oa]|alias|(?:más\s+|mejor\s+)?conocid[oa]\s+(?:por todos\s+)?como|(?:a|al|a la)\s+(?:quien|que)\s+(?:todos\s+|todo el mundo\s+|sus amigos\s+)?(?:llamaban|llaman|decían|dicen)|se hacía llamar)\s+(?:(?:el|la)\s+)?[«“"']?(\p{Lu}[\p{L}\p{M}]+(?:\s\p{Lu}[\p{L}\p{M}]+)?)/gu;
