import { expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/auth/session";
import { getBookEdition, listTemplates } from "./profiles";

const stored = vi.hoisted(() => ({
  id: "original",
  slug: "novela-auvernia",
  name: "Novela clásica · Auvernia",
  isSystem: true,
  config: {},
  description: null,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  prisma: {
    bookEdition: { findFirst: async () => ({ editorialTemplate: stored, settings: {} }) },
    editorialTemplate: {
      findMany: async () => [
        stored,
        { ...stored, id: "custom", isSystem: false, name: "Mi edición" },
      ],
    },
  },
}));
it("actualiza la etiqueta en ediciones existentes y respeta los nombres personalizados", async () => {
  const session = { workspace: { id: "studio" } } as SessionContext;
  const edition = await getBookEdition(session, "book");
  expect(edition?.template).toMatchObject({
    id: "original",
    slug: "novela-auvernia",
    name: "Novela (versión moderna)",
    config: { serifFace: "garamond" },
    page: { pageWidthMm: 150, pageHeightMm: 210 },
  });
  expect((await listTemplates(session)).map((t) => t.name)).toEqual([
    "Novela (versión moderna)",
    "Mi edición",
  ]);
});
