import { describe, expect, it } from "vitest";
import { readCast, type CastCharacter } from "./cast";
import { presenceRole } from "./presence-role";

const person = (name: string, aliases: string[] = []): CastCharacter => ({
  id: name,
  name,
  aliases,
  role: "OTHER",
});
const read = (people: CastCharacter[], ...texts: string[]) =>
  readCast(
    people,
    texts.map((text, index) => ({ id: `s${index}`, title: `Capítulo ${index + 1}`, text })),
  );

describe("presencia", () => {
  it("cada mención cuenta para una sola ficha, la del nombre más completo", () => {
    const { members } = read(
      [person("Rojas"), person("Eusebio Rojas Quispe", ["Eusebio Rojas"])],
      "Eusebio Rojas Quispe llegó. Eusebio Rojas saludó. Rojas calló.",
    );
    expect(members.map((m) => [m.name, m.mentions])).toEqual([
      ["Eusebio Rojas Quispe", 2],
      ["Rojas", 1],
    ]);
  });

  it("no confunde a Rosa y Milagros con rosas y milagros", () => {
    const { members } = read(
      [person("Rosa"), person("Milagros")],
      "Una rosa seca. Los milagros no existen. Rosa sonrió.",
    );
    expect(members.map((m) => m.mentions)).toEqual([1, 0]);
    expect(members[1]!.suggestedRole).toBeNull();
  });

  it("admite nombres con guion y otros signos", () => {
    expect(
      read([person("Ana-María O’Connor")], "Ana-María O’Connor llegó.").members[0],
    ).toMatchObject({ mentions: 1 });
  });

  it("reparte los papeles por peso y recorrido en el libro", () => {
    const base = { totalSections: 30, topMentions: 400 };
    expect(presenceRole({ ...base, mentions: 400, sections: 29, rank: 0 })).toBe("PROTAGONIST");
    expect(presenceRole({ ...base, mentions: 230, sections: 22, rank: 2 })).toBe("PROTAGONIST");
    expect(presenceRole({ ...base, mentions: 90, sections: 14, rank: 3 })).toBe("MAIN");
    expect(presenceRole({ ...base, mentions: 20, sections: 5, rank: 9 })).toBe("SECONDARY");
    expect(presenceRole({ ...base, mentions: 3, sections: 1, rank: 20 })).toBe("INCIDENTAL");
    expect(presenceRole({ ...base, mentions: 0, sections: 0, rank: 30 })).toBeNull();
  });
});

describe("fichas repetidas", () => {
  const pairs = (...people: CastCharacter[]) =>
    read(people, "").duplicates.map((pair) => `${pair.joinId}→${pair.keepId}`);

  it("señala apellidos sueltos y formas cortas", () => {
    expect(pairs(person("Rojas"), person("Eusebio Rojas Quispe"))).toEqual([
      "Rojas→Eusebio Rojas Quispe",
    ]);
    expect(pairs(person("Sebas"), person("Sebastián Arnao"))).toEqual(["Sebas→Sebastián Arnao"]);
  });

  it("calla cuando el apellido puede ser de varios o solo se parecen", () => {
    expect(pairs(person("Quispe"), person("Brayan Quispe"), person("Eusebio Quispe"))).toEqual([]);
    expect(pairs(person("María"), person("José María Malespina"))).toEqual([]);
    expect(pairs(person("Paquita"), person("Paco"))).toEqual([]);
    expect(pairs(person("Mariana"), person("Mario"), person("Lucía"))).toEqual([]);
  });
});

describe("vínculos escritos en el texto", () => {
  const people = [person("Mariana"), person("Valentina"), person("Daniel"), person("Lucía")];
  const links = (text: string) =>
    read(people, text).relations.map(
      (item) => `${item.fromId} ${item.label} ${item.toId}${item.certain ? "" : "?"}`,
    );

  it("lee quién es qué de quién", () => {
    expect(links("Valentina era la hija de Mariana.")).toEqual(["Valentina hija Mariana"]);
    expect(
      read([person("Rocío"), person("Daniel")], "Rocío era la hermana de Daniel.").relations,
    ).toHaveLength(1);
    expect(links("Daniel, hermano de Lucía, no contestó.")).toEqual(["Daniel hermano Lucía"]);
    expect(links("La hermana de Daniel, Lucía, no contestó.")).toEqual(["Lucía hermana Daniel"]);
    expect(links("—Ella es mi hija Valentina —dijo Mariana.")).toEqual(["Valentina hija Mariana"]);
  });

  it("marca como dudoso lo que depende de un «su»", () => {
    expect(links("Mariana abrazó a su hija Valentina.")).toEqual(["Valentina hija Mariana?"]);
  });

  it("no inventa cuando no se sabe de quién se habla", () => {
    expect(links("Mariana y Daniel miraban a su hija Valentina.")).toEqual([]);
    expect(links("—Es mi hija Valentina.")).toEqual([]);
    expect(links("Entraron Daniel, la hija de Mariana y Lucía.")).toEqual([]);
  });

  it("propone una sola lectura por pareja y tipo", () => {
    expect(
      links(
        "Valentina era la hija de Mariana. Mariana, madre de Valentina, calló. Valentina, hija de Mariana, rio.",
      ),
    ).toEqual(["Valentina hija Mariana"]);
  });
});

it("reconoce un libro contado en primera persona", () => {
  const yo = "Me levanté tarde y mi madre me miró sin decirme nada. Yo no supe qué responder. ";
  const ella = "Se levantó tarde y su madre la miró sin decir nada. Ella no supo qué responder. ";
  expect(read([person("Ana")], yo.repeat(30)).firstPerson).toBe(true);
  expect(read([person("Ana")], ella.repeat(30)).firstPerson).toBe(false);
});
