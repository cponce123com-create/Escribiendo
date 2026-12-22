import { expect, it } from "vitest";
import { groupProfiles, profileLabel } from "./profile-names";

const profiles = [
  { id: "actual", name: "Plantilla: Novela clásica · Auvernia" },
  { id: "otro", name: "Maqueta · Los Guardianes · 2da edición · e8b7b7b5" },
  { id: "propio", name: "Maqueta · Mi formato" },
];

it("aparta los perfiles automáticos y conserva los propios y el que está en uso", () => {
  const { shown, automatic } = groupProfiles(profiles, ["actual", undefined]);

  expect(shown.map(({ id }) => id)).toEqual(["actual", "propio"]);
  expect(automatic.map(({ id }) => id)).toEqual(["otro"]);
});

it("quita el prefijo y el código interno del nombre", () => {
  expect(profiles.map(({ name }) => profileLabel(name))).toEqual([
    "Novela clásica · Auvernia",
    "Los Guardianes · 2da edición",
    "Maqueta · Mi formato",
  ]);
  expect(profileLabel("Copia · Maqueta · Mi novela · 1390accf · ec81ad0f")).toBe("Mi novela");
});
