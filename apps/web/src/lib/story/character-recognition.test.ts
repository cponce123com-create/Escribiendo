import { describe, expect, it } from "vitest";
import { verifyCharacterNames } from "./character-name-verifier";
import { diminutiveBases, readNameContext } from "./personal-context";

const read = (...chapters: string[]) =>
  verifyCharacterNames(
    chapters.map((text, index) => ({ id: `s${index}`, title: `Capítulo ${index + 1}`, text })),
  );
const names = (...chapters: string[]) => read(...chapters).map((item) => item.name);

const NOVELA = [
  `Lucía Arnao bajó del bus en San Ramón cuando todavía no amanecía. Nadie la esperaba.

—¿Señorita? —preguntó un hombre desde la penumbra—. ¿Busca taxi?

—Busco la casa de mi abuela Teresa —respondió Lucía.

Sebastián guardó el periódico. Conocía a doña Teresa desde niño. Quizás por eso no quiso cobrarle.

—Suba, pues. Yo soy Sebastián.

Lucía miró por la ventana. Chanchamayo dormía. En Lima, a esa hora, Daniel ya estaría furioso.

—Buenos días, Lucía —dijo Teresa al abrir la puerta—. Gracias a Dios que llegaste.`,
  `Daniel no contestó el teléfono. Había manejado toda la noche desde Lima hasta La Merced.

—Hola —dijo al fin—. ¿Quién habla?

Killari cerró la libreta. Le gustaba escuchar conversaciones ajenas. Los ojos de Killari brillaban.

—Déjalo, Killari —murmuró el viejo Eusebio—. No es asunto nuestro.

Pero Killari sonrió y se acercó a Daniel. Eusebio negó con la cabeza.

—¿Usted es Daniel Robles? —preguntó Killari.

El inspector Robles levantó la vista. Navidad estaba cerca y las calles de San Ramón olían a panetón.`,
  `—¿Quién era Andrés? —preguntó Lucía.

Teresa no respondió. Miró el río. Luego dijo:

—Andrés era tu abuelo.

Sebastián dejó la taza. Quizás mañana. Tal vez nunca. En Huancayo llovía. Andrés había vuelto una vez.

—Tranquila —susurró Sebastián—. Daniel viene en camino.

—Google Maps falla, WhatsApp falla. Facebook también —dijo Lucía. En diciembre Killari se fue a Huancayo con Eusebio.`,
];

describe("reparto de una novela contemporánea", () => {
  it("encuentra a todos y a nadie más", () => {
    expect(names(...NOVELA).sort()).toEqual([
      "Andrés",
      "Daniel Robles",
      "Eusebio",
      "Killari",
      "Lucía Arnao",
      "Sebastián",
      "Teresa",
    ]);
  });

  it("reúne el nombre completo con las formas cortas", () => {
    const people = read(...NOVELA);
    expect(people.find((item) => item.name === "Lucía Arnao")?.aliases).toEqual(["Lucía"]);
    expect(people.find((item) => item.name === "Daniel Robles")?.aliases.sort()).toEqual([
      "Daniel",
      "Robles",
    ]);
  });
});

describe("nombres que ningún diccionario conoce", () => {
  it("los reconoce por lo que hacen, no por la mayúscula", () => {
    expect(
      names(
        "La casa olía a leña. Al fondo, Yurak abrió la puerta. Nadie miró a Yurak. La voz de Yurak temblaba. Entonces Yurak se marchó.",
      ),
    ).toEqual(["Yurak"]);
  });

  it("no confunde con personas los lugares y las marcas que se repiten", () => {
    expect(
      names(
        "Vivían en Vetusta. Hacia Vetusta iba el tren. Nadie salía de Vetusta. Desde Vetusta se veía el mar. Vetusta dormía. Vetusta despertó. Vetusta callaba.",
      ),
    ).toEqual([]);
  });

  it("entiende el sujeto pospuesto, el trato familiar y el vocativo", () => {
    expect(
      names(
        "El tío Tomba cuidaba ovejas. Al anochecer volvió el tío Tomba. Más tarde llegó Monote con el caballo. —Ven acá, Monote, no te escondas. Y sonrió Monote. Todos querían al pobre Monote.",
      ).sort(),
    ).toEqual(["Monote", "Tomba"]);
  });
});

describe("personas distintas que no deben mezclarse", () => {
  it("«la casa de Beatriz de Félix» no es un nombre completo", () => {
    const people = read(
      "Beatriz de Félix no quería saber nada. Beatriz salió. Félix llegó tarde. Félix miró a Beatriz. Félix sonrió.",
    );
    expect(people.map((item) => item.name).sort()).toEqual(["Beatriz", "Félix"]);
    expect(people.every((item) => item.aliases.length === 0)).toBe(true);
  });

  it("la procedencia no se convierte en apellido", () => {
    expect(
      names("Bautista de Valencia era terco. Bautista salió al campo. Bautista gritó."),
    ).toEqual(["Bautista"]);
  });

  it("conserva al protagonista aunque dos nombres completos lo compartan", () => {
    const solo = "Ana cerró la puerta. Ana miró el reloj. —Voy —dijo Ana. Ana lloró. ";
    const people = read(
      `${solo.repeat(3)}Ana Ozores llegó. Ana Ozores salió. Ana Pérez habló. Ana Pérez se marchó.`,
    );
    const ana = people.find((item) => item.name === "Ana");
    expect(ana?.mentions).toBe(12);
    expect(people.find((item) => item.name === "Ana Ozores")?.mentions).toBe(2);
  });

  it("avisa de un posible diminutivo sin unirlo", () => {
    const people = read(
      "Juana salió. —Sí —dijo Juana. Juana rió. Juanita lloró. —No —dijo Juanita. Juanita se durmió.",
    );
    expect(people.map((item) => item.name).sort()).toEqual(["Juana", "Juanita"]);
    expect(people[0]!.nameVerification?.possibleSameAs).toHaveLength(1);
  });

  it("une el apodo solo cuando el propio texto lo declara", () => {
    const [person, ...rest] = read(
      "Andrés, a quien todos llamaban Chino, volvió tarde. —Hola —dijo Andrés. El Chino bebía. Chino lloró esa noche.",
    );
    expect(rest).toEqual([]);
    expect(person).toMatchObject({ name: "Andrés", aliases: ["Chino"] });
  });
});

describe("figuras citadas y exclamaciones", () => {
  it("no propone invocaciones ni reyes con número", () => {
    expect(
      names(
        "—¡Jesús! —gritó Ana. —¡Jesús, qué susto! —dijo Ana. Reinaba Fernando VII. Con Fernando VII todo cambió. Rezaba a María Santísima. ¡María Santísima!",
      ),
    ).toEqual(["Ana"]);
  });
});

describe("papel propuesto", () => {
  it("distingue a quien sostiene el libro de quien pasa por él", () => {
    const people = read(
      "Ana abrió. Ana miró. Ana salió. Ana volvió. Ana cerró. Ana lloró. Pedro habló. Pedro calló.",
      "Ana corrió. Ana gritó. Ana cayó. Ana despertó. Ana sonrió.",
    );
    expect(people.map((item) => [item.name, item.nameVerification?.suggestedRole])).toEqual([
      ["Ana", "PROTAGONIST"],
      ["Pedro", "INCIDENTAL"],
    ]);
  });
});

it("reconoce diminutivos y apodos habituales", () => {
  expect(diminutiveBases("Anita")).toContain("ana");
  expect(diminutiveBases("Lucho")).toContain("luis");
  expect(diminutiveBases("Paquito")).toContain("paco");
  expect(diminutiveBases("Teresa")).toEqual([]);
});

it("lee el contexto sin atribuir el habla a la última palabra del diálogo", () => {
  expect(readNameContext("—Me voy a ", " —dijo Ana.").speech).toBe(false);
  expect(readNameContext("—Me voy —le respondió ", ".").speech).toBe(true);
  expect(readNameContext("Fueron a ", " en tren.").place).toBe(true);
});
