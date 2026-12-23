"use server";
import { scanBookCharacters } from "./book-character-scan";
import { prisma } from "@/lib/db";
import { storyIdSchema } from "./validation";
import { beginStoryAction } from "./action-helpers";
import { persistVerifiedCharacters } from "./verified-character-storage";
import { writeAuditLog } from "@/lib/auth/audit";
import { assertCanPerform } from "@/lib/books/permissions";
import { revalidatePath } from "next/cache";
/** Revisión explícita global: ida y vuelta comparten el contexto de los capítulos leídos. */
export async function analyzeBookCharacters(bookId: string) {
  const start = await beginStoryAction();
  if (!start.ok)
    return { ok: false as const, error: start.state.message ?? "No se pudo validar la sesión." };
  assertCanPerform(start.session.workspace.role, "story:manage");
  if (!storyIdSchema.safeParse(bookId).success)
    return { ok: false as const, error: "Identificador de libro no válido." };
  const book = await prisma.book.findFirst({
    where: { id: bookId, workspaceId: start.session.workspace.id, deletedAt: null },
    select: { title: true },
  });
  if (!book) return { ok: false as const, error: "El libro no existe en este espacio de trabajo." };
  try {
    const { sources, candidates, limited } = await scanBookCharacters(
      start.session.workspace.id,
      bookId,
      book.title,
    );
    const saved = sources.length
      ? await persistVerifiedCharacters(
          start.session,
          bookId,
          sources,
          candidates,
          undefined,
          undefined,
          undefined,
          !limited && candidates.length <= 100,
        )
      : 0;
    await writeAuditLog(
      {
        action: "CHARACTER_NAMES_VERIFIED_BIDIRECTIONALLY",
        entityType: "Book",
        entityId: bookId,
        workspaceId: start.session.workspace.id,
        actorId: start.session.user.id,
        metadata: { sections: sources.length, suggestions: saved, limited },
      },
      start.context,
    );
    revalidatePath("/characters");
    return {
      ok: true as const,
      candidates,
      sections: sources.length,
      notice: `Libro releído: ${sources.length} ${sources.length === 1 ? "sección" : "secciones"} y ${saved} ${saved === 1 ? "personaje nuevo" : "personajes nuevos"} por revisar.${limited || candidates.length > 100 ? " El libro es muy extenso y el resultado puede ser parcial." : ""}`,
    };
  } catch (error) {
    return {
      ok: false as const,
      error:
        error instanceof Error && error.message === "CHARACTER_SOURCE_CHANGED"
          ? "El manuscrito cambió durante el análisis. Vuelve a analizarlo."
          : "No se pudo completar la verificación de personajes.",
    };
  }
}
