"use server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { assertServerActionOrigin } from "@/lib/security/request-context";
import { controlSchema, readingSchema, chapterSchema, sceneSchema, ornamentSchema } from "./studio";

import { chapterSample } from "@/lib/books/queries";
import { editorialOrder } from "@/lib/books/reading-order";
const design = z.object({
  control: controlSchema.optional(),
  reading: readingSchema.optional(),
  omitRepeatedChapters: z.boolean().optional(),
  balanced: z.boolean().optional(),
  style: z.string().max(128),
  size: z.string().max(128),
  scene: sceneSchema,
  chapter: chapterSchema,
  ornament: ornamentSchema,
});
const preference = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("favorite"),
    value: design.nullable(),
  }),
  z.object({
    kind: z.literal("imprint"),
    value: z.array(z.string().max(10000)).length(5).nullable(),
  }),
]);
async function identity() {
  const { user, workspace } = await requireSession();
  return { workspaceId: workspace.id, userId: user.id };
}
export async function readPreference(kind: "favorite" | "imprint") {
  const row = await prisma.editorialPreference.findUnique({
    where: { workspaceId_userId: await identity() },
    select: { favorite: true, imprint: true },
  });
  return kind === "favorite" ? row?.favorite : row?.imprint;
}
export async function writePreference(input: unknown) {
  await assertServerActionOrigin();
  const id = await identity();
  const { kind, value } = preference.parse(input);
  const raw = value === null ? null : JSON.stringify(value);
  const patch = kind === "favorite" ? { favorite: raw } : { imprint: raw };
  await prisma.editorialPreference.upsert({
    where: { workspaceId_userId: id },
    create: { ...id, ...patch },
    update: patch,
  });
  return raw;
}

export async function selectSample(bookId: string, id: string) {
  const session = await requireSession();
  return chapterSample(session, z.string().uuid().parse(bookId), z.string().uuid().parse(id));
}
export async function layoutChapters(bookId: string) {
  const { workspaceId } = await identity();
  const rows = await prisma.bookSection.findMany({
    where: { bookId, book: { workspaceId, deletedAt: null }, deletedAt: null },
    select: {
      id: true,
      title: true,
      type: true,
      parentId: true,
      sortOrder: true,
      showInToc: true,
      includeInExport: true,
    },
  });
  // `sortOrder` solo ordena entre hermanas: con capítulos dentro de partes hay
  // que recorrer el árbol, y para eso hacen falta también las secciones madre.
  return editorialOrder(rows, false)
    .filter(
      (row) =>
        row.type === "TITLE_PAGE" ||
        ((row.type === "CHAPTER" || row.type === "PART") && row.includeInExport),
    )
    .map(({ id, title, type, showInToc }) => ({ id, title, type, showInToc }));
}
const savedSchema = z
  .array(z.object({ name: z.string().trim().min(1).max(50), choice: design }))
  .max(20);
export async function listDesigns() {
  const row = await prisma.editorialPreference.findUnique({
    where: { workspaceId_userId: await identity() },
    select: { designs: true },
  });
  return savedSchema.parse(JSON.parse(row?.designs ?? "[]"));
}
export async function saveDesign(label: string, value: unknown) {
  await assertServerActionOrigin();
  const id = await identity();
  const name = z.string().trim().min(1).max(50).parse(label);
  const choice = value === null ? null : design.parse(value);
  return prisma.$transaction(
    async (tx) => {
      const where = { workspaceId_userId: id };
      const row = await tx.editorialPreference.findUnique({ where, select: { designs: true } });
      const saved = savedSchema
        .parse(JSON.parse(row?.designs ?? "[]"))
        .filter((d) => d.name !== name);
      if (choice) saved.push({ name, choice });
      const designs = JSON.stringify(savedSchema.parse(saved));
      await tx.editorialPreference.upsert({
        where,
        create: { ...id, designs },
        update: { designs },
      });
      return saved;
    },
    { isolationLevel: "Serializable" },
  );
}
