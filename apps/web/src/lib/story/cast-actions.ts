"use server";

import { z } from "zod";
import type { ActionState } from "@/lib/action-state";
import { writeAuditLog } from "@/lib/auth/audit";
import { getSession } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { errorState, successState } from "@/lib/form-helpers";
import {
  beginStoryAction,
  logStoryError,
  revalidateStoryPaths,
  storyBookExists,
} from "./action-helpers";
import type { CastReading } from "./cast";
import { loadCast } from "./cast-query";
import {
  CHARACTER_RELATION_VALUES,
  CHARACTER_ROLE_VALUES,
  type CharacterRoleValue,
} from "./labels";
import { MAX_ALIASES, storyIdSchema } from "./validation";

const pairKey = (a: string, b: string, kind: string) => `${[a, b].sort().join("|")}|${kind}`;

export async function reviewCast(
  bookId: string,
): Promise<{ ok: true; cast: CastReading } | { ok: false; error: string }> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Inicia sesión para continuar." };
  if (!storyIdSchema.safeParse(bookId).success || !(await storyBookExists(session, bookId)))
    return { ok: false, error: "Libro no disponible." };
  try {
    const [{ reading }, relations] = await Promise.all([
      loadCast(session.workspace.id, bookId),
      prisma.storyCharacterRelation.findMany({
        where: { workspaceId: session.workspace.id, bookId },
        select: { sourceCharacterId: true, targetCharacterId: true, kind: true },
      }),
    ]);
    const known = new Set(
      relations.map((r) => pairKey(r.sourceCharacterId, r.targetCharacterId, r.kind)),
    );
    return {
      ok: true,
      cast: {
        ...reading,
        relations: reading.relations.filter(
          (item) => !known.has(pairKey(item.fromId, item.toId, item.kind)),
        ),
      },
    };
  } catch (error) {
    console.error("story.cast_review_error", error instanceof Error ? error.name : "UnknownError");
    return { ok: false, error: "No se pudo leer el reparto. Inténtalo de nuevo." };
  }
}

const rolesSchema = z
  .array(z.object({ id: z.string().uuid(), role: z.enum(CHARACTER_ROLE_VALUES) }))
  .min(1)
  .max(500);

export async function applyCastRoles(
  bookId: string,
  changes: { id: string; role: string }[],
): Promise<ActionState> {
  const start = await beginStoryAction();
  if (!start.ok) return start.state;
  const { session, context } = start;
  const parsed = rolesSchema.safeParse(changes);
  if (!parsed.success || !storyIdSchema.safeParse(bookId).success)
    return errorState("Elige al menos un papel.");
  if (!(await storyBookExists(session, bookId))) return errorState("Libro no disponible.");
  try {
    const byRole = new Map<CharacterRoleValue, string[]>();
    for (const { id, role } of parsed.data) byRole.set(role, [...(byRole.get(role) ?? []), id]);
    const results = await prisma.$transaction(
      [...byRole].map(([role, ids]) =>
        prisma.storyCharacter.updateMany({
          where: {
            id: { in: ids },
            workspaceId: session.workspace.id,
            bookId,
            deletedAt: null,
          },
          data: { role, version: { increment: 1 } },
        }),
      ),
    );
    const count = results.reduce((sum, item) => sum + item.count, 0);
    await writeAuditLog(
      {
        action: "STORY_CAST_ROLES_APPLIED",
        entityType: "Book",
        entityId: bookId,
        workspaceId: session.workspace.id,
        actorId: session.user.id,
        metadata: { characters: count },
      },
      context,
    );
    revalidateStoryPaths("/characters", [bookId]);
    return successState(`${count} ${count === 1 ? "papel actualizado" : "papeles actualizados"}.`);
  } catch (error) {
    logStoryError("story.cast_roles_error", context, error);
    return errorState("No se pudieron guardar los papeles.");
  }
}

const relationsSchema = z
  .array(
    z.object({
      fromId: z.string().uuid(),
      toId: z.string().uuid(),
      kind: z.enum(CHARACTER_RELATION_VALUES),
      label: z.string().trim().min(1).max(40),
    }),
  )
  .min(1)
  .max(100);

export async function addCastRelations(
  bookId: string,
  relations: { fromId: string; toId: string; kind: string; label: string }[],
): Promise<ActionState> {
  const start = await beginStoryAction();
  if (!start.ok) return start.state;
  const { session, context } = start;
  const parsed = relationsSchema.safeParse(relations);
  if (!parsed.success || !storyIdSchema.safeParse(bookId).success)
    return errorState("Elige al menos una relación.");
  if (!(await storyBookExists(session, bookId))) return errorState("Libro no disponible.");
  const people = new Map(
    (
      await prisma.storyCharacter.findMany({
        where: { workspaceId: session.workspace.id, bookId, deletedAt: null },
        select: { id: true, name: true },
      })
    ).map((item) => [item.id, item.name]),
  );
  const valid = parsed.data.filter(
    (item) => item.fromId !== item.toId && people.has(item.fromId) && people.has(item.toId),
  );
  if (!valid.length) return errorState("Esos personajes ya no están en el libro.");
  try {
    const { count } = await prisma.storyCharacterRelation.createMany({
      data: valid.map((item) => ({
        workspaceId: session.workspace.id,
        bookId,
        sourceCharacterId: item.fromId,
        targetCharacterId: item.toId,
        kind: item.kind,
        description:
          `${people.get(item.fromId)} es ${item.label} de ${people.get(item.toId)}`.slice(0, 300),
      })),
      skipDuplicates: true,
    });
    await writeAuditLog(
      {
        action: "STORY_CHARACTER_RELATION_SAVED",
        entityType: "Book",
        entityId: bookId,
        workspaceId: session.workspace.id,
        actorId: session.user.id,
        metadata: { relations: count },
      },
      context,
    );
    revalidateStoryPaths("/characters", [bookId]);
    return successState(`${count} ${count === 1 ? "relación añadida" : "relaciones añadidas"}.`);
  } catch (error) {
    logStoryError("story.cast_relations_error", context, error);
    return errorState("No se pudieron guardar las relaciones.");
  }
}

const TEXT_FIELDS = [
  "age",
  "occupation",
  "summary",
  "description",
  "personality",
  "motivation",
  "conflict",
  "arc",
  "notes",
] as const;

/**
 * Une dos fichas de la misma persona.
 *
 * La que se queda no pierde nada: recibe los nombres de la otra como alias, los
 * campos que tenía vacíos, sus vínculos y sus acontecimientos. La absorbida se
 * elimina como cualquier ficha y se puede recuperar.
 */
export async function mergeCharacters(keepId: string, joinId: string): Promise<ActionState> {
  const start = await beginStoryAction();
  if (!start.ok) return start.state;
  const { session, context } = start;
  if (
    !storyIdSchema.safeParse(keepId).success ||
    !storyIdSchema.safeParse(joinId).success ||
    keepId === joinId
  )
    return errorState("Elige dos fichas distintas.");
  const workspaceId = session.workspace.id;
  const found = await prisma.storyCharacter.findMany({
    where: { id: { in: [keepId, joinId] }, workspaceId, deletedAt: null },
  });
  const keep = found.find((item) => item.id === keepId),
    join = found.find((item) => item.id === joinId);
  if (!keep || !join || !keep.bookId || keep.bookId !== join.bookId)
    return errorState("Las dos fichas deben ser del mismo libro.");
  const bookId = keep.bookId;
  if (!(await storyBookExists(session, bookId))) return errorState("Libro no disponible.");

  const fold = (value: string) =>
    value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");
  const seen = new Set([fold(keep.name)]),
    aliases: string[] = [];
  for (const alias of [...keep.aliases, join.name, ...join.aliases]) {
    if (seen.has(fold(alias)) || aliases.length >= MAX_ALIASES) continue;
    seen.add(fold(alias));
    aliases.push(alias);
  }
  const filled: Partial<Record<(typeof TEXT_FIELDS)[number], string>> = {};
  for (const field of TEXT_FIELDS) {
    const value = join[field];
    if (value && !keep[field]) filled[field] = value;
  }

  try {
    await prisma.$transaction(async (tx) => {
      // La versión impide pisar lo que se esté editando en otra pestaña.
      const kept = await tx.storyCharacter.updateMany({
        where: { id: keep.id, workspaceId, deletedAt: null, version: keep.version },
        data: {
          ...filled,
          aliases,
          ...(keep.role === "OTHER" ? { role: join.role } : {}),
          version: { increment: 1 },
        },
      });
      const joined = await tx.storyCharacter.updateMany({
        where: { id: join.id, workspaceId, deletedAt: null, version: join.version },
        data: { deletedAt: new Date(), version: { increment: 1 } },
      });
      if (kept.count !== 1 || joined.count !== 1) throw new Error("CHARACTER_CHANGED");

      const relations = await tx.storyCharacterRelation.findMany({
        where: {
          workspaceId,
          OR: [
            { sourceCharacterId: { in: [keep.id, join.id] } },
            { targetCharacterId: { in: [keep.id, join.id] } },
          ],
        },
      });
      const key = (source: string, target: string, kind: string) => `${source}|${target}|${kind}`;
      const taken = new Set(
        relations.map((r) => key(r.sourceCharacterId, r.targetCharacterId, r.kind)),
      );
      for (const relation of relations) {
        const source =
            relation.sourceCharacterId === join.id ? keep.id : relation.sourceCharacterId,
          target = relation.targetCharacterId === join.id ? keep.id : relation.targetCharacterId;
        if (source === relation.sourceCharacterId && target === relation.targetCharacterId)
          continue;
        // Un vínculo repetido o consigo mismo se queda con la ficha absorbida.
        if (source === target || taken.has(key(source, target, relation.kind))) continue;
        taken.add(key(source, target, relation.kind));
        await tx.storyCharacterRelation.update({
          where: { id: relation.id },
          data: { sourceCharacterId: source, targetCharacterId: target },
        });
      }
      await tx.storyCharacterEvent.updateMany({
        where: { workspaceId, characterId: join.id },
        data: { characterId: keep.id },
      });
      await tx.storyCharacterSuggestion.updateMany({
        where: { workspaceId, characterId: join.id },
        data: { characterId: keep.id },
      });
    });
    await writeAuditLog(
      {
        action: "STORY_CHARACTERS_MERGED",
        entityType: "StoryCharacter",
        entityId: keep.id,
        workspaceId,
        actorId: session.user.id,
        metadata: { bookId, joined: join.name },
      },
      context,
    );
  } catch (error) {
    if (error instanceof Error && error.message === "CHARACTER_CHANGED")
      return errorState("Una de las fichas cambió en otra sesión. Recarga antes de unirlas.");
    logStoryError("story.character_merge_error", context, error);
    return errorState("No se pudieron unir las fichas.");
  }
  revalidateStoryPaths("/characters", [bookId]);
  return successState(`«${join.name}» queda dentro de la ficha de ${keep.name}.`);
}
