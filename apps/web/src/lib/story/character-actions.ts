"use server";

import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/auth/audit";
import { errorState, formValue, successState } from "@/lib/form-helpers";
import type { ActionState } from "@/lib/action-state";
import {
  beginStoryAction,
  fieldErrorsFrom,
  logStoryError,
  revalidateStoryPaths,
  storyBookExists,
} from "./action-helpers";
import { personalIdentity } from "./personal-name";
import { characterFormSchema, storyIdSchema, storyVersionSchema } from "./validation";

/** Fichas de personaje de la biblia de la historia. */

function characterFields(formData: FormData) {
  return {
    bookId: formValue(formData, "bookId"),
    name: formValue(formData, "name"),
    aliases: formValue(formData, "aliases"),
    role: formValue(formData, "role"),
    age: formValue(formData, "age"),
    occupation: formValue(formData, "occupation"),
    summary: formValue(formData, "summary"),
    description: formValue(formData, "description"),
    personality: formValue(formData, "personality"),
    motivation: formValue(formData, "motivation"),
    conflict: formValue(formData, "conflict"),
    arc: formValue(formData, "arc"),
    notes: formValue(formData, "notes"),
  };
}

export async function createCharacterAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const start = await beginStoryAction();

  if (!start.ok) {
    return start.state;
  }

  const { session, context } = start;
  const parsed = characterFormSchema.safeParse(characterFields(formData));

  if (!parsed.success) {
    return errorState(
      parsed.error.issues[0]?.message ?? "La ficha no es válida.",
      fieldErrorsFrom(parsed.error),
    );
  }

  if (!(await storyBookExists(session, parsed.data.bookId))) {
    return errorState("El libro no existe en este espacio de trabajo.");
  }

  try {
    const character = await prisma.storyCharacter.create({
      data: {
        workspaceId: session.workspace.id,
        createdById: session.user.id,
        ...parsed.data,
      },
      select: { id: true },
    });

    await writeAuditLog(
      {
        action: "STORY_CHARACTER_CREATED",
        entityType: "StoryCharacter",
        entityId: character.id,
        workspaceId: session.workspace.id,
        actorId: session.user.id,
        metadata: { bookId: parsed.data.bookId, role: parsed.data.role },
      },
      context,
    );
  } catch (error) {
    logStoryError("story.character_create_error", context, error);
    return errorState("No se ha podido crear el personaje. Inténtalo de nuevo.");
  }

  revalidateStoryPaths("/characters", [parsed.data.bookId]);

  return successState("Personaje creado.");
}

export async function updateCharacterAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const start = await beginStoryAction();

  if (!start.ok) {
    return start.state;
  }

  const { session, context } = start;
  const characterId = storyIdSchema.safeParse(formValue(formData, "characterId"));
  const version = storyVersionSchema.safeParse(formValue(formData, "version"));

  if (!characterId.success || !version.success) {
    return errorState("El personaje no es válido.");
  }

  const parsed = characterFormSchema.safeParse(characterFields(formData));

  if (!parsed.success) {
    return errorState(
      parsed.error.issues[0]?.message ?? "La ficha no es válida.",
      fieldErrorsFrom(parsed.error),
    );
  }

  const existing = await prisma.storyCharacter.findFirst({
    where: {
      id: characterId.data,
      workspaceId: session.workspace.id,
      deletedAt: null,
    },
    select: { id: true, bookId: true },
  });

  if (!existing) {
    return errorState("El personaje no existe en este espacio de trabajo.");
  }

  if (!(await storyBookExists(session, parsed.data.bookId))) {
    return errorState("El libro no existe en este espacio de trabajo.");
  }

  try {
    const changed = await prisma.storyCharacter.updateMany({
      where: {
        id: existing.id,
        workspaceId: session.workspace.id,
        deletedAt: null,
        version: version.data,
      },
      data: { ...parsed.data, version: { increment: 1 } },
    });
    if (changed.count !== 1)
      return errorState(
        "Esta ficha cambió en otra sesión. Copia tus cambios y recarga antes de volver a guardar.",
      );

    await writeAuditLog(
      {
        action: "STORY_CHARACTER_UPDATED",
        entityType: "StoryCharacter",
        entityId: existing.id,
        workspaceId: session.workspace.id,
        actorId: session.user.id,
        metadata: { bookId: parsed.data.bookId, role: parsed.data.role },
      },
      context,
    );
  } catch (error) {
    logStoryError("story.character_update_error", context, error);
    return errorState("No se ha podido guardar el personaje. Inténtalo de nuevo.");
  }

  revalidateStoryPaths("/characters", [existing.bookId, parsed.data.bookId]);

  return {
    ...successState("Personaje actualizado."),
    entityVersion: { id: existing.id, version: version.data + 1 },
  };
}

export async function deleteCharacterAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const start = await beginStoryAction();

  if (!start.ok) {
    return start.state;
  }

  const { session, context } = start;
  const characterId = storyIdSchema.safeParse(formValue(formData, "characterId"));
  const version = storyVersionSchema.safeParse(formValue(formData, "version"));

  if (!characterId.success || !version.success) {
    return errorState("El personaje no es válido.");
  }

  const existing = await prisma.storyCharacter.findFirst({
    where: {
      id: characterId.data,
      workspaceId: session.workspace.id,
      deletedAt: null,
    },
    select: { id: true, bookId: true, name: true, aliases: true },
  });

  if (!existing) {
    return errorState("El personaje no existe en este espacio de trabajo.");
  }

  try {
    const changed = await prisma.storyCharacter.updateMany({
      where: {
        id: existing.id,
        workspaceId: session.workspace.id,
        deletedAt: null,
        version: version.data,
      },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    if (changed.count !== 1)
      return errorState("Esta ficha cambió en otra sesión. Recarga antes de eliminarla.");

    // Las propuestas pendientes con ese nombre se van con la ficha.
    if (existing.bookId) {
      const names = new Set([existing.name, ...existing.aliases].map(personalIdentity));
      const pending = await prisma.storyCharacterSuggestion.findMany({
        where: { workspaceId: session.workspace.id, bookId: existing.bookId, status: "PENDING" },
        select: { id: true, suggestedName: true },
      });
      const ids = pending
        .filter((item) => names.has(personalIdentity(item.suggestedName)))
        .map((item) => item.id);
      if (ids.length)
        await prisma.storyCharacterSuggestion.deleteMany({
          where: { id: { in: ids }, workspaceId: session.workspace.id, status: "PENDING" },
        });
    }

    await writeAuditLog(
      {
        action: "STORY_CHARACTER_DELETED",
        entityType: "StoryCharacter",
        entityId: existing.id,
        workspaceId: session.workspace.id,
        actorId: session.user.id,
        metadata: { name: existing.name },
      },
      context,
    );
  } catch (error) {
    logStoryError("story.character_delete_error", context, error);
    return errorState("No se ha podido eliminar el personaje. Inténtalo de nuevo.");
  }

  revalidateStoryPaths("/characters", [existing.bookId]);

  return successState("Personaje eliminado.");
}

/** Devuelve una ficha eliminada, con sus relaciones y acontecimientos intactos. */
export async function restoreCharacterAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const start = await beginStoryAction();
  if (!start.ok) return start.state;
  const { session, context } = start;
  const id = storyIdSchema.safeParse(formValue(formData, "characterId"));
  if (!id.success) return errorState("El personaje no es válido.");

  const removed = await prisma.storyCharacter.findFirst({
    where: { id: id.data, workspaceId: session.workspace.id, deletedAt: { not: null } },
    select: { id: true, bookId: true, name: true },
  });
  if (!removed || !(await storyBookExists(session, removed.bookId)))
    return errorState("Esa ficha ya no se puede recuperar.");

  const twins = await prisma.storyCharacter.findMany({
    where: { workspaceId: session.workspace.id, bookId: removed.bookId, deletedAt: null },
    select: { name: true },
  });
  if (twins.some((item) => personalIdentity(item.name) === personalIdentity(removed.name)))
    return errorState("Ya hay otra ficha con ese nombre en el libro.");

  try {
    const changed = await prisma.storyCharacter.updateMany({
      where: { id: removed.id, workspaceId: session.workspace.id, deletedAt: { not: null } },
      data: { deletedAt: null, version: { increment: 1 } },
    });
    if (changed.count !== 1) return errorState("La ficha ya se había recuperado.");
    await writeAuditLog(
      {
        action: "STORY_CHARACTER_RESTORED",
        entityType: "StoryCharacter",
        entityId: removed.id,
        workspaceId: session.workspace.id,
        actorId: session.user.id,
        metadata: { name: removed.name },
      },
      context,
    );
  } catch (error) {
    logStoryError("story.character_restore_error", context, error);
    return errorState("No se ha podido recuperar el personaje. Inténtalo de nuevo.");
  }

  revalidateStoryPaths("/characters", [removed.bookId]);
  return successState(`«${removed.name}» vuelve a estar en el libro.`);
}
