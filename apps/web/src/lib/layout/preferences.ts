"use server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { assertServerActionOrigin } from "@/lib/security/request-context";
import { chapterSchema, sceneSchema, ornamentSchema } from "./studio";

const preference = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("favorite"),
    value: z
      .object({
        style: z.string().max(128),
        size: z.string().max(128),
        scene: sceneSchema,
        chapter: chapterSchema,
        ornament: ornamentSchema,
      })
      .nullable(),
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
